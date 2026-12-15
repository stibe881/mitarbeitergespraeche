import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { isDeepStrictEqual } from "node:util";
import {
  teamraumEmployeeInput,
  teamraumMeetingNotes,
  teamraumParticipantInput,
  teamraumShares,
  teamraumWorkspaces,
  teamraumAccess,
} from "../drizzle/schema";
import {
  withEmployeeFeedback,
  type HrCommand,
  type HrReviewInput,
} from "../shared/hr";
import { applyHrCommand, applyHrReview } from "../shared/hrLogic";
import type { SharedConversation, Workspace } from "../shared/teamraum";
import { getDb } from "./db";
import { appendAudit } from "./portal.audit";
import {
  addEmployeeAgenda,
  confirmEmployeeConversation,
  generateShareToken,
  hashShareToken,
  invalidShare,
  requireConversation,
  sanitizeSharedConversation,
  setEmployeeAction,
} from "./teamraum.logic";
import {
  employeeInputSchema,
  participantInputSchema,
  workspaceSchema,
} from "./teamraum.schema";
import {
  emptyParticipantInput,
  type EmployeeIntro,
  type ParticipantInput,
} from "../shared/mag";

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type WorkspaceRow = { data: Workspace; revision: number };
const MAX_REVISION = 2_147_483_646;

export function conflict(): never {
  throw new TRPCError({
    code: "CONFLICT",
    message: "Workspace wurde zwischenzeitlich geändert. Bitte neu laden.",
  });
}

/** Never expose SQL, JSON payloads, token hashes or driver errors to clients or logs. */
export async function safeOperation<T>(
  run: (db: Database) => Promise<T>
): Promise<T> {
  try {
    const db = await getDb();
    if (!db) throw new Error("unavailable");
    return await run(db);
  } catch (error) {
    if (error instanceof TRPCError) throw error;
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Daten konnten nicht verarbeitet werden.",
    });
  }
}

function parseStoredWorkspace(data: unknown): Workspace {
  const result = workspaceSchema.safeParse(data);
  if (!result.success)
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Workspace konnte nicht geladen werden.",
    });
  return result.data;
}

function parseInputWorkspace(data: Workspace): Workspace {
  const result = workspaceSchema.safeParse(data);
  if (!result.success)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Workspace ist ungültig oder zu gross.",
    });
  return result.data;
}

function forbiddenHrSave(): never {
  throw new TRPCError({
    code: "FORBIDDEN",
    message:
      "HR-Protokolle und ihre Historie können nur über den separaten HR-Ablauf geändert werden.",
  });
}

/** Ordinary saves may edit the workspace, but never seed, replace, erase or reassign HR proof. */
export function protectHrOnWorkspaceSave(
  current: Workspace | null,
  next: Workspace
): void {
  const old = new Map(
    current?.conversations.map(conversation => [
      conversation.id,
      conversation,
    ]) ?? []
  );
  const incoming = new Map(
    next.conversations.map(conversation => [conversation.id, conversation])
  );
  for (const conversation of next.conversations) {
    const previous = old.get(conversation.id);
    if (conversation.hr && !previous?.hr) forbiddenHrSave();
    if (conversation.archivedAt !== previous?.archivedAt) forbiddenHrSave();
  }
  for (const previous of old.values()) {
    if (
      previous.archivedAt &&
      !isDeepStrictEqual(previous, incoming.get(previous.id))
    )
      forbiddenHrSave();
    if (!previous.hr) continue;
    const conversation = incoming.get(previous.id);
    // Deletion of any HR record is blocked; in particular final history and handovers survive.
    if (
      !conversation ||
      conversation.personId !== previous.personId ||
      conversation.status !== "completed" ||
      !isDeepStrictEqual(previous.hr, conversation.hr) ||
      previous.confirmedAt !== conversation.confirmedAt
    )
      forbiddenHrSave();
  }
}

export function runHr<T>(run: () => T): T {
  try {
    return run();
  } catch (error) {
    // Pure HR functions throw only neutral, fixed messages; no supplied content is interpolated.
    if (error instanceof TRPCError) throw error;
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        error instanceof Error
          ? error.message
          : "Die HR-Änderung ist nicht möglich.",
    });
  }
}

function errorCode(error: unknown): unknown {
  const failure = error as {
    code?: unknown;
    cause?: { code?: unknown };
  } | null;
  return failure?.code ?? failure?.cause?.code;
}

export async function lockWorkspace(
  tx: Transaction,
  ownerId: number
): Promise<WorkspaceRow | undefined> {
  const [row] = await tx
    .select({
      data: teamraumWorkspaces.data,
      revision: teamraumWorkspaces.revision,
    })
    .from(teamraumWorkspaces)
    .where(eq(teamraumWorkspaces.ownerId, ownerId))
    .limit(1)
    .for("update");
  return row
    ? { data: parseStoredWorkspace(row.data), revision: row.revision }
    : undefined;
}

export async function updateWorkspace(
  tx: Transaction,
  ownerId: number,
  row: WorkspaceRow
): Promise<number> {
  if (row.revision >= MAX_REVISION) conflict();
  // Validation also caps total bytes after a capability appends to the JSON document.
  const result = workspaceSchema.safeParse(row.data);
  if (!result.success)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Workspace-Limit erreicht.",
    });
  const [updated] = await tx
    .update(teamraumWorkspaces)
    .set({
      data: result.data,
      revision: sql`${teamraumWorkspaces.revision} + 1`,
    })
    .where(
      and(
        eq(teamraumWorkspaces.ownerId, ownerId),
        eq(teamraumWorkspaces.revision, row.revision)
      )
    );
  if (updated.affectedRows !== 1) conflict();
  return row.revision + 1;
}

export async function getWorkspace(
  ownerId: number,
  actorName = "Vorgesetzte Person"
): Promise<{ data: Workspace | null; revision: number }> {
  return safeOperation(async db => {
    const [row] = await db
      .select({
        data: teamraumWorkspaces.data,
        revision: teamraumWorkspaces.revision,
      })
      .from(teamraumWorkspaces)
      .where(eq(teamraumWorkspaces.ownerId, ownerId))
      .limit(1);
    const result = row
      ? { data: parseStoredWorkspace(row.data), revision: row.revision }
      : { data: null, revision: 0 };
    await appendAudit(
      db,
      ownerId,
      { id: ownerId, name: actorName },
      "workspace.read",
      "workspace"
    );
    return result;
  });
}

const sameQuestions = (
  a?: { feeling: string; formative: string },
  b?: { feeling: string; formative: string }
) => a?.feeling === b?.feeling && a?.formative === b?.formative;

/**
 * Which of these conversations the employee has already answered the Einstieg for. Only the fact
 * that an answer exists is read, never its text.
 */
async function answeredIntros(
  tx: Transaction,
  ownerId: number,
  conversationIds: string[]
): Promise<Set<string>> {
  if (!conversationIds.length) return new Set();
  const rows = await tx
    .select({
      conversationId: teamraumEmployeeInput.conversationId,
      data: teamraumEmployeeInput.data,
    })
    .from(teamraumEmployeeInput)
    .where(
      and(
        eq(teamraumEmployeeInput.ownerId, ownerId),
        inArray(teamraumEmployeeInput.conversationId, conversationIds)
      )
    );
  const answered = new Set<string>();
  for (const row of rows) {
    const parsed = employeeInputSchema.safeParse(row.data);
    const intro = parsed.success ? parsed.data.intro : undefined;
    if (intro?.feeling.trim() || intro?.formative.trim())
      answered.add(row.conversationId);
  }
  return answered;
}

/** Whether the employee has answered the Einstieg questions; the answers stay hidden. */
export async function introAnswered(
  ownerId: number,
  conversationId: string
): Promise<{ answered: boolean }> {
  return safeOperation(async db =>
    db.transaction(async tx => ({
      answered: (await answeredIntros(tx, ownerId, [conversationId])).has(
        conversationId
      ),
    }))
  );
}

export async function saveWorkspace(
  ownerId: number,
  data: Workspace,
  revision: number,
  actorName = "Vorgesetzte Person"
): Promise<{ revision: number }> {
  data = parseInputWorkspace(data);
  if (revision === 0) protectHrOnWorkspaceSave(null, data);
  return safeOperation(async db => {
    // A plain INSERT with the owner's primary key is the atomic initial CAS (0 -> 1).
    // No upsert: it must never overwrite another initial save.
    if (revision === 0) {
      try {
        await db.transaction(async tx => {
          await tx
            .insert(teamraumWorkspaces)
            .values({ ownerId, data, revision: 1 });
          await appendAudit(
            tx,
            ownerId,
            { id: ownerId, name: actorName },
            "workspace.create",
            "workspace"
          );
        });
      } catch (error) {
        if (errorCode(error) === "ER_DUP_ENTRY") conflict();
        throw error;
      }
      return { revision: 1 };
    }
    return db.transaction(async tx => {
      const current = await lockWorkspace(tx, ownerId);
      if (!current || current.revision !== revision) conflict();
      protectHrOnWorkspaceSave(current.data, data);
      // Once the employee has answered, the questions of that conversation stay as they were. The
      // page already locks them; this also covers an answer arriving while the manager edits.
      const reworded = data.conversations.filter(item => {
        const before = current.data.conversations.find(c => c.id === item.id);
        return (
          before && !sameQuestions(before.introQuestions, item.introQuestions)
        );
      });
      if (reworded.length) {
        const answered = await answeredIntros(
          tx,
          ownerId,
          reworded.map(item => item.id)
        );
        for (const item of reworded) {
          if (!answered.has(item.id)) continue;
          const before = current.data.conversations.find(
            c => c.id === item.id
          )!;
          if (before.introQuestions)
            item.introQuestions = before.introQuestions;
          else delete item.introQuestions;
        }
      }
      const newConversations = new Map(
        data.conversations.map(item => [item.id, item])
      );
      // Deleted/reassigned conversations lose their capabilities permanently; reusing an ID
      // must not silently grant an old link access to a different person's conversation.
      const invalidatedIds = current.data.conversations
        .filter(item => {
          const next = newConversations.get(item.id);
          return !next || next.personId !== item.personId;
        })
        .map(item => item.id);
      const nextRevision = await updateWorkspace(tx, ownerId, {
        data,
        revision,
      });
      if (invalidatedIds.length) {
        await tx
          .delete(teamraumShares)
          .where(
            and(
              eq(teamraumShares.ownerId, ownerId),
              inArray(teamraumShares.conversationId, invalidatedIds)
            )
          );
      }
      const removedPeople = current.data.people
        .filter(person => !data.people.some(next => next.id === person.id))
        .map(person => person.id);
      if (removedPeople.length)
        await tx
          .update(teamraumAccess)
          .set({ status: "revoked", bindingKey: null })
          .where(
            and(
              eq(teamraumAccess.ownerId, ownerId),
              eq(teamraumAccess.role, "employee"),
              inArray(teamraumAccess.personId, removedPeople)
            )
          );
      await appendAudit(
        tx,
        ownerId,
        { id: ownerId, name: actorName },
        "workspace.save",
        "workspace"
      );
      return { revision: nextRevision };
    });
  });
}

/** Copies the employee's notes on employee-only points into the editable HR draft. */
async function fillEmployeeFeedback(
  tx: Transaction,
  ownerId: number,
  data: Workspace,
  conversationId: string
) {
  const conversation = data.conversations.find(
    item => item.id === conversationId
  );
  const record = conversation?.hr;
  if (!conversation || !record) return;
  if (record.status !== "draft" && record.status !== "changes_requested")
    return;
  const [row] = await tx
    .select({ data: teamraumEmployeeInput.data })
    .from(teamraumEmployeeInput)
    .where(
      and(
        eq(teamraumEmployeeInput.ownerId, ownerId),
        eq(teamraumEmployeeInput.conversationId, conversationId),
        eq(teamraumEmployeeInput.personId, conversation.personId)
      )
    )
    .limit(1);
  const parsed = row ? employeeInputSchema.safeParse(row.data) : undefined;
  const items: Record<string, { note: string; shared?: boolean }> = {};
  if (parsed?.success)
    for (const [id, entry] of Object.entries(parsed.data.items))
      items[id] = { note: entry.note, shared: entry.shared };
  record.draft = withEmployeeFeedback(record.draft, conversation.agenda, items);
}

export async function commandHr(
  ownerId: number,
  command: HrCommand,
  revision: number,
  actorName: string
): Promise<{ data: Workspace; revision: number }> {
  return safeOperation(db =>
    db.transaction(async tx => {
      const row = await lockWorkspace(tx, ownerId);
      if (!row || row.revision !== revision) conflict();
      if (
        row.data.conversations.find(item => item.id === command.conversationId)
          ?.archivedAt
      )
        invalidShare();
      // The employee's feedback to the manager enters the record only here, from the employee's
      // own input. Before a review it is refreshed, so the record never misses or alters it.
      if (command.type === "requestReview")
        await fillEmployeeFeedback(
          tx,
          ownerId,
          row.data,
          command.conversationId
        );
      row.data = runHr(() => applyHrCommand(row.data, command, actorName));
      if (command.type === "create" || command.type === "save")
        await fillEmployeeFeedback(
          tx,
          ownerId,
          row.data,
          command.conversationId
        );
      const nextRevision = await updateWorkspace(tx, ownerId, row);
      await appendAudit(
        tx,
        ownerId,
        { id: ownerId, name: actorName },
        `hr.${command.type}`,
        `conversation:${command.conversationId}`
      );
      return { data: row.data, revision: nextRevision };
    })
  );
}

function deletionBlocked(): never {
  throw new TRPCError({
    code: "FORBIDDEN",
    message:
      "Das HR-Protokoll wurde bereits an HR übergeben und bleibt dort als Kopie bestehen. Es kann deshalb nicht gelöscht werden.",
  });
}

/**
 * Deletes a whole conversation with its agenda, notes, actions, share links, the employee's own
 * input and any HR record that has not been handed over yet. Only the workspace owner reaches this.
 */
/**
 * The employee's two Einstieg answers, for the manager, and only once the conversation has
 * started. Nothing else the employee wrote is read here, whatever the row contains.
 */
export async function employeeIntroFor(
  ownerId: number,
  conversationId: string
): Promise<{ released: boolean; intro: EmployeeIntro | null }> {
  return safeOperation(async db => {
    const [workspace] = await db
      .select({ data: teamraumWorkspaces.data })
      .from(teamraumWorkspaces)
      .where(eq(teamraumWorkspaces.ownerId, ownerId))
      .limit(1);
    const conversation = workspace?.data.conversations.find(
      item => item.id === conversationId
    );
    if (
      !conversation ||
      conversation.archivedAt ||
      conversation.status === "planned"
    )
      return { released: false, intro: null };
    const [row] = await db
      .select({ data: teamraumEmployeeInput.data })
      .from(teamraumEmployeeInput)
      .where(
        and(
          eq(teamraumEmployeeInput.ownerId, ownerId),
          eq(teamraumEmployeeInput.conversationId, conversationId)
        )
      )
      .limit(1);
    const parsed = row ? employeeInputSchema.safeParse(row.data) : null;
    const intro = parsed?.success ? parsed.data.intro : undefined;
    return {
      released: true,
      intro: intro
        ? { feeling: intro.feeling, formative: intro.formative }
        : null,
    };
  });
}

/**
 * The remarks the employee chose to share per agenda point, for the manager, and only once the
 * conversation has started. Unshared remarks, ratings and everything else stay unread.
 */
export async function sharedRemarksFor(
  ownerId: number,
  conversationId: string
): Promise<{ released: boolean; remarks: Record<string, string> }> {
  return safeOperation(async db => {
    const [workspace] = await db
      .select({ data: teamraumWorkspaces.data })
      .from(teamraumWorkspaces)
      .where(eq(teamraumWorkspaces.ownerId, ownerId))
      .limit(1);
    const conversation = workspace?.data.conversations.find(
      item => item.id === conversationId
    );
    if (
      !conversation ||
      conversation.archivedAt ||
      conversation.status === "planned"
    )
      return { released: false, remarks: {} };
    const [row] = await db
      .select({ data: teamraumEmployeeInput.data })
      .from(teamraumEmployeeInput)
      .where(
        and(
          eq(teamraumEmployeeInput.ownerId, ownerId),
          eq(teamraumEmployeeInput.conversationId, conversationId),
          eq(teamraumEmployeeInput.personId, conversation.personId)
        )
      )
      .limit(1);
    const parsed = row ? employeeInputSchema.safeParse(row.data) : null;
    const remarks: Record<string, string> = {};
    if (parsed?.success) {
      const known = new Set(conversation.agenda.map(item => item.id));
      for (const [id, entry] of Object.entries(parsed.data.items)) {
        const note = entry.note.trim();
        if (known.has(id) && entry.shared && note) remarks[id] = note;
      }
    }
    return { released: true, remarks };
  });
}

/** What the additional participants wrote, for the manager only; keyed by person. */
export async function participantInputsFor(
  ownerId: number,
  conversationId: string
): Promise<Record<string, ParticipantInput>> {
  return safeOperation(async db => {
    const [workspace] = await db
      .select({ data: teamraumWorkspaces.data })
      .from(teamraumWorkspaces)
      .where(eq(teamraumWorkspaces.ownerId, ownerId))
      .limit(1);
    const conversation = workspace?.data.conversations.find(
      item => item.id === conversationId
    );
    if (!conversation) return {};
    const writers = new Set(
      (conversation.participants ?? [])
        .filter(entry => entry.access === "write")
        .map(entry => entry.personId)
    );
    const points = new Set(conversation.agenda.map(item => item.id));
    const rows = await db
      .select({
        personId: teamraumParticipantInput.personId,
        data: teamraumParticipantInput.data,
      })
      .from(teamraumParticipantInput)
      .where(
        and(
          eq(teamraumParticipantInput.ownerId, ownerId),
          eq(teamraumParticipantInput.conversationId, conversationId)
        )
      );
    const result: Record<string, ParticipantInput> = {};
    for (const row of rows) {
      if (!writers.has(row.personId)) continue;
      const parsed = participantInputSchema.safeParse(row.data);
      const items = parsed.success ? parsed.data.items : {};
      const shown = Object.fromEntries(
        Object.entries(items).filter(([id]) => points.has(id))
      );
      result[row.personId] = parsed.success
        ? { items: shown }
        : emptyParticipantInput();
    }
    return result;
  });
}

export async function deleteConversation(
  ownerId: number,
  conversationId: string,
  revision: number,
  actorName: string
): Promise<{ data: Workspace; revision: number }> {
  return safeOperation(db =>
    db.transaction(async tx => {
      const row = await lockWorkspace(tx, ownerId);
      if (!row || row.revision !== revision) conflict();
      const conversation = row.data.conversations.find(
        item => item.id === conversationId
      );
      if (!conversation || conversation.archivedAt) invalidShare();
      if (conversation.hr?.status === "submitted") deletionBlocked();
      row.data = {
        ...row.data,
        conversations: row.data.conversations.filter(
          item => item.id !== conversationId
        ),
        actions: row.data.actions.filter(
          action => action.conversationId !== conversationId
        ),
      };
      await tx
        .delete(teamraumShares)
        .where(
          and(
            eq(teamraumShares.ownerId, ownerId),
            eq(teamraumShares.conversationId, conversationId)
          )
        );
      await tx
        .delete(teamraumEmployeeInput)
        .where(
          and(
            eq(teamraumEmployeeInput.ownerId, ownerId),
            eq(teamraumEmployeeInput.conversationId, conversationId)
          )
        );
      await tx
        .delete(teamraumMeetingNotes)
        .where(
          and(
            eq(teamraumMeetingNotes.ownerId, ownerId),
            eq(teamraumMeetingNotes.conversationId, conversationId)
          )
        );
      await tx
        .delete(teamraumParticipantInput)
        .where(
          and(
            eq(teamraumParticipantInput.ownerId, ownerId),
            eq(teamraumParticipantInput.conversationId, conversationId)
          )
        );
      const nextRevision = await updateWorkspace(tx, ownerId, row);
      await appendAudit(
        tx,
        ownerId,
        { id: ownerId, name: actorName },
        "conversation.delete",
        `conversation:${conversationId}`
      );
      return { data: row.data, revision: nextRevision };
    })
  );
}

/** Removes the HR protocol entirely; the conversation stays. Handed-over records are refused. */
export async function deleteHrRecord(
  ownerId: number,
  conversationId: string,
  revision: number,
  actorName: string
): Promise<{ data: Workspace; revision: number }> {
  return safeOperation(db =>
    db.transaction(async tx => {
      const row = await lockWorkspace(tx, ownerId);
      if (!row || row.revision !== revision) conflict();
      const conversation = row.data.conversations.find(
        item => item.id === conversationId
      );
      if (!conversation || conversation.archivedAt) invalidShare();
      if (conversation.hr?.status === "submitted") deletionBlocked();
      delete conversation.hr;
      // The conversation stays, but it no longer shows up as a pending HR protocol.
      conversation.hrRemovedAt = new Date().toISOString();
      const nextRevision = await updateWorkspace(tx, ownerId, row);
      await appendAudit(
        tx,
        ownerId,
        { id: ownerId, name: actorName },
        "hr.delete",
        `conversation:${conversationId}`
      );
      return { data: row.data, revision: nextRevision };
    })
  );
}

export async function createShare(
  ownerId: number,
  conversationId: string,
  actorName = "Vorgesetzte Person"
): Promise<{ token: string }> {
  return safeOperation(db =>
    db.transaction(async tx => {
      const row = await lockWorkspace(tx, ownerId);
      if (!row) invalidShare();
      requireConversation(row.data, conversationId);
      const { token, tokenHash, expiresAt } = generateShareToken();
      await tx
        .insert(teamraumShares)
        .values({ tokenHash, ownerId, conversationId, expiresAt });
      await updateWorkspace(tx, ownerId, row);
      await appendAudit(
        tx,
        ownerId,
        { id: ownerId, name: actorName },
        "share.create",
        `conversation:${conversationId}`
      );
      return { token };
    })
  );
}

/**
 * All capability operations lock the same owner workspace before rechecking the grant.
 * create/revoke/save use that lock as well, so revocation and employee changes cannot
 * race or overwrite manager changes. The first lookup supplies no response data.
 */
async function withSharedWorkspace<T>(
  token: string,
  mutate: boolean,
  run: (data: Workspace, conversationId: string) => T
): Promise<T> {
  return safeOperation(async db => {
    const tokenHash = hashShareToken(token);
    const [candidate] = await db
      .select({ ownerId: teamraumShares.ownerId })
      .from(teamraumShares)
      .where(
        and(
          eq(teamraumShares.tokenHash, tokenHash),
          gt(teamraumShares.expiresAt, new Date())
        )
      )
      .limit(1);
    if (!candidate) invalidShare();
    return db.transaction(async tx => {
      const row = await lockWorkspace(tx, candidate.ownerId);
      if (!row) invalidShare();
      // A locking current read, including expiry after acquiring the workspace lock.
      const [grant] = await tx
        .select({ conversationId: teamraumShares.conversationId })
        .from(teamraumShares)
        .where(
          and(
            eq(teamraumShares.tokenHash, tokenHash),
            eq(teamraumShares.ownerId, candidate.ownerId),
            gt(teamraumShares.expiresAt, new Date())
          )
        )
        .limit(1)
        .for("update");
      if (!grant) invalidShare();
      requireConversation(row.data, grant.conversationId);
      const result = run(row.data, grant.conversationId);
      if (mutate) {
        await updateWorkspace(tx, candidate.ownerId, row);
        await appendAudit(
          tx,
          candidate.ownerId,
          { id: null, name: "Persönlicher Link" },
          "share.mutate",
          `conversation:${grant.conversationId}`
        );
      }
      return result;
    });
  });
}

export function getSharedConversation(
  token: string
): Promise<SharedConversation> {
  return withSharedWorkspace(token, false, sanitizeSharedConversation);
}

export function addSharedAgenda(
  token: string,
  text: string,
  priority: "normal" | "high"
) {
  return withSharedWorkspace(token, true, (data, conversationId) => {
    addEmployeeAgenda(data, conversationId, text, priority);
    return { success: true } as const;
  });
}

export function confirmSharedConversation(token: string) {
  return withSharedWorkspace(token, true, (data, conversationId) => {
    confirmEmployeeConversation(data, conversationId);
    return { success: true } as const;
  });
}

export function reviewSharedHr(token: string, input: HrReviewInput) {
  return withSharedWorkspace(token, true, (data, conversationId) => {
    const conversation = requireConversation(data, conversationId);
    const person = data.people.find(item => item.id === conversation.personId)!;
    const reviewed = runHr(() =>
      applyHrReview(data, conversationId, input, person.name, "personal_link")
    );
    Object.assign(data, reviewed);
    return { success: true } as const;
  });
}

export function setSharedAction(
  token: string,
  actionId: string,
  done: boolean
) {
  return withSharedWorkspace(token, true, (data, conversationId) => {
    setEmployeeAction(data, conversationId, actionId, done);
    return { success: true } as const;
  });
}

export async function revokeShares(
  ownerId: number,
  conversationId: string,
  actorName = "Vorgesetzte Person"
) {
  return safeOperation(db =>
    db.transaction(async tx => {
      const row = await lockWorkspace(tx, ownerId);
      if (!row) invalidShare();
      requireConversation(row.data, conversationId);
      await tx
        .delete(teamraumShares)
        .where(
          and(
            eq(teamraumShares.ownerId, ownerId),
            eq(teamraumShares.conversationId, conversationId)
          )
        );
      await updateWorkspace(tx, ownerId, row);
      await appendAudit(
        tx,
        ownerId,
        { id: ownerId, name: actorName },
        "share.revoke",
        `conversation:${conversationId}`
      );
      return { success: true } as const;
    })
  );
}
