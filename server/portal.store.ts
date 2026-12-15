import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import {
  teamraumAccess,
  teamraumAudit,
  teamraumEmployeeInput,
  teamraumMeetingNotes,
  teamraumParticipantInput,
  teamraumShares,
  teamraumSubmissions,
  teamraumWorkspaces,
  users,
} from "../drizzle/schema";
import type { User } from "../drizzle/schema";
import type { AccessRole, ActionProgress } from "../shared/collaboration";
import { companySettings } from "../shared/collaboration";
import type { HrReviewInput } from "../shared/hr";
import { hrVersionSchema } from "../shared/hrSchema";
import { applyHrCommand, applyHrReview } from "../shared/hrLogic";
import {
  emptyEmployeeInput,
  emptyParticipantInput,
  type EmployeeInput,
  type ParticipantInput,
} from "../shared/mag";
import type { Workspace } from "../shared/teamraum";
import { getDb } from "./db";
import { appendAudit } from "./portal.audit";
import {
  archiveEligible,
  cleanEmployeeInput,
  employeeAction,
  employeeConversation,
  employeeView,
  INVITATION_LIFETIME_MS,
  invalidInput,
  requireClaim,
  requireMembership,
  unavailable,
} from "./portal.logic";
import {
  addEmployeeAgenda,
  generateShareToken,
  hashShareToken,
} from "./teamraum.logic";
import {
  conflict,
  lockWorkspace,
  runHr,
  safeOperation,
  updateWorkspace,
} from "./teamraum.store";
import {
  employeeInputSchema,
  participantInputSchema,
  workspaceSchema,
} from "./teamraum.schema";
import { proposeTeamAgenda } from "./teamMeeting.logic";
import {
  cleanParticipantInput,
  writableConversation,
} from "./participant.logic";

type Actor = Pick<User, "id" | "name" | "email">;
type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type Grant = typeof teamraumAccess.$inferSelect;
const grantFields = {
  id: teamraumAccess.id,
  ownerId: teamraumAccess.ownerId,
  role: teamraumAccess.role,
  personId: teamraumAccess.personId,
  email: teamraumAccess.email,
  status: teamraumAccess.status,
  userId: teamraumAccess.userId,
  applicantName: teamraumAccess.applicantName,
  applicantEmail: teamraumAccess.applicantEmail,
  createdAt: teamraumAccess.createdAt,
  expiresAt: teamraumAccess.expiresAt,
};
const submissionFields = {
  id: teamraumSubmissions.id,
  conversationId: teamraumSubmissions.conversationId,
  version: teamraumSubmissions.versionNumber,
  employeeName: teamraumSubmissions.employeeName,
  status: teamraumSubmissions.status,
  submittedAt: teamraumSubmissions.submittedAt,
  respondedAt: teamraumSubmissions.respondedAt,
  response: teamraumSubmissions.response,
  respondedBy: teamraumSubmissions.respondedBy,
};
const iso = (date: Date | null) => (date ? new Date(date).toISOString() : null);
const actorName = (actor: Actor) =>
  (actor.name?.trim() || "Angemeldete Person").slice(0, 200);
function publicSubmission(row: {
  id: string;
  conversationId: string;
  version: number;
  employeeName: string;
  status: "pending" | "received" | "needs_changes";
  submittedAt: Date;
  respondedAt: Date | null;
  response: string;
  respondedBy: string;
}) {
  return {
    id: row.id,
    conversationId: row.conversationId,
    version: row.version,
    employeeName: row.employeeName,
    status: row.status,
    submittedAt: iso(row.submittedAt)!,
    respondedAt: iso(row.respondedAt),
    response: row.response,
    respondedBy: row.respondedBy,
  };
}
async function readWorkspace(
  db: Database | Transaction,
  ownerId: number
): Promise<Workspace | undefined> {
  const [row] = await db
    .select({ data: teamraumWorkspaces.data })
    .from(teamraumWorkspaces)
    .where(eq(teamraumWorkspaces.ownerId, ownerId))
    .limit(1);
  if (!row) return undefined;
  const parsed = workspaceSchema.safeParse(row.data);
  if (!parsed.success) unavailable();
  return parsed.data;
}

/** Only the signed session user is queried; owner or global admin roles never grant membership. */
export async function access(actor: Actor) {
  return safeOperation(async db => {
    const memberships: {
      id: string;
      ownerId: number;
      role: AccessRole;
      personId: string;
      personName: string;
      companyName: string;
      status: "pending" | "active";
    }[] = [];
    for (let offset = 0; ; offset += 500) {
      const rows = await db
        .select(grantFields)
        .from(teamraumAccess)
        .where(
          and(
            eq(teamraumAccess.userId, actor.id),
            inArray(teamraumAccess.status, ["pending", "active"])
          )
        )
        .orderBy(teamraumAccess.id)
        .limit(500)
        .offset(offset);
      for (const grant of rows) {
        const workspace = await readWorkspace(db, grant.ownerId);
        if (
          !workspace ||
          (grant.role === "employee" &&
            !workspace.people.some(person => person.id === grant.personId))
        )
          continue;
        memberships.push({
          id: grant.id,
          ownerId: grant.ownerId,
          role: grant.role,
          personId: grant.personId,
          personName:
            workspace.people.find(person => person.id === grant.personId)
              ?.name ?? "",
          companyName: companySettings(workspace).name,
          status: grant.status as "pending" | "active",
        });
      }
      if (rows.length < 500) break;
    }
    return { memberships };
  });
}
/**
 * Whether this account belongs only in «Mein Bereich»: it holds an employee access and has
 * nothing of its own in a manager workspace (no team, no conversation, no team meeting). Anyone
 * who leads people keeps the workspace, even when they are invited as an employee elsewhere.
 */
export async function landing(actor: Actor) {
  return safeOperation(async db => {
    const [employee] = await db
      .select({ id: teamraumAccess.id })
      .from(teamraumAccess)
      .where(
        and(
          eq(teamraumAccess.userId, actor.id),
          eq(teamraumAccess.role, "employee"),
          inArray(teamraumAccess.status, ["pending", "active"])
        )
      )
      .limit(1);
    if (!employee) return { employeeOnly: false };
    const own = await readWorkspace(db, actor.id);
    const hasOwnData =
      !!own &&
      (own.people.length > 0 ||
        own.conversations.length > 0 ||
        (own.teamMeetings?.length ?? 0) > 0);
    return { employeeOnly: !hasOwnData };
  });
}
export async function invitations(actor: Actor) {
  return safeOperation(db =>
    db.transaction(async tx => {
      const workspace = await lockWorkspace(tx, actor.id);
      if (!workspace) return [];
      const result: {
        id: string;
        role: AccessRole;
        personId: string;
        personName: string;
        email: string;
        status: Grant["status"];
        applicantName: string;
        applicantEmail: string;
        createdAt: string;
        expiresAt: string;
      }[] = [];
      for (let offset = 0; ; offset += 500) {
        const rows = await tx
          .select(grantFields)
          .from(teamraumAccess)
          .where(eq(teamraumAccess.ownerId, actor.id))
          .orderBy(desc(teamraumAccess.createdAt), teamraumAccess.id)
          .limit(500)
          .offset(offset);
        result.push(
          ...rows.map(grant => ({
            id: grant.id,
            role: grant.role,
            personId: grant.personId,
            personName:
              workspace.data.people.find(person => person.id === grant.personId)
                ?.name ?? "",
            email: grant.email,
            status: grant.status,
            applicantName: grant.applicantName,
            applicantEmail: grant.applicantEmail,
            createdAt: iso(grant.createdAt)!,
            expiresAt: iso(grant.expiresAt)!,
          }))
        );
        if (rows.length < 500) break;
      }
      await appendAudit(tx, actor.id, actor, "access.list", "access");
      return result;
    })
  );
}
export async function invite(
  actor: Actor,
  input: { role: AccessRole; personId?: string; email: string }
) {
  return safeOperation(db =>
    db.transaction(async tx => {
      const row = await lockWorkspace(tx, actor.id);
      if (!row) unavailable();
      if (input.role === "employee") {
        if (
          !input.personId ||
          !row.data.people.some(person => person.id === input.personId)
        )
          unavailable();
      } else if (input.role !== "hr" || input.personId) invalidInput();
      const { token, tokenHash } = generateShareToken();
      const id = randomUUID();
      const expiresAt = new Date(Date.now() + INVITATION_LIFETIME_MS);
      await tx.insert(teamraumAccess).values({
        id,
        ownerId: actor.id,
        role: input.role,
        personId: input.role === "employee" ? input.personId! : "",
        email: input.email.trim().toLowerCase(),
        tokenHash,
        expiresAt,
      });
      await appendAudit(tx, actor.id, actor, "access.invite", `access:${id}`);
      return { token, expiresAt: expiresAt.toISOString(), id };
    })
  );
}
export async function accept(actor: Actor, token: string) {
  return safeOperation(async db => {
    const tokenHash = hashShareToken(token);
    const [candidate] = await db
      .select({ ownerId: teamraumAccess.ownerId })
      .from(teamraumAccess)
      .where(eq(teamraumAccess.tokenHash, tokenHash))
      .limit(1);
    if (!candidate) unavailable();
    return db.transaction(async tx => {
      const row = await lockWorkspace(tx, candidate.ownerId);
      if (!row) unavailable();
      const [grant] = await tx
        .select(grantFields)
        .from(teamraumAccess)
        .where(
          and(
            eq(teamraumAccess.tokenHash, tokenHash),
            eq(teamraumAccess.ownerId, candidate.ownerId)
          )
        )
        .limit(1)
        .for("update");
      if (!grant) unavailable();
      requireClaim(grant, actor);
      if (
        grant.role === "employee" &&
        !row.data.people.some(person => person.id === grant.personId)
      )
        unavailable();
      // Workspace lock plus unique binding key serialises duplicate invitation claims too.
      const bindingKey = `${candidate.ownerId}:${actor.id}:${grant.role}:${grant.personId}`;
      const [duplicate] = await tx
        .select({ id: teamraumAccess.id })
        .from(teamraumAccess)
        .where(eq(teamraumAccess.bindingKey, bindingKey))
        .limit(1)
        .for("update");
      if (duplicate) unavailable();
      const [updated] = await tx
        .update(teamraumAccess)
        .set({
          status: "pending",
          userId: actor.id,
          applicantName: actorName(actor),
          applicantEmail: actor.email?.trim().toLowerCase() ?? "",
          bindingKey,
        })
        .where(
          and(
            eq(teamraumAccess.id, grant.id),
            eq(teamraumAccess.ownerId, candidate.ownerId),
            eq(teamraumAccess.status, "invited")
          )
        );
      if (updated.affectedRows !== 1) unavailable();
      await appendAudit(
        tx,
        candidate.ownerId,
        actor,
        "access.claim",
        `access:${grant.id}`
      );
      return { status: "pending" } as const;
    });
  });
}
async function changeAccess(
  actor: Actor,
  id: string,
  operation: "activate" | "revoke"
) {
  return safeOperation(db =>
    db.transaction(async tx => {
      const row = await lockWorkspace(tx, actor.id);
      if (!row) unavailable();
      const [grant] = await tx
        .select(grantFields)
        .from(teamraumAccess)
        .where(
          and(eq(teamraumAccess.ownerId, actor.id), eq(teamraumAccess.id, id))
        )
        .limit(1)
        .for("update");
      if (
        !grant ||
        (operation === "activate" &&
          (grant.status !== "pending" || !grant.userId))
      )
        unavailable();
      if (
        operation === "activate" &&
        grant.role === "employee" &&
        !row.data.people.some(person => person.id === grant.personId)
      )
        unavailable();
      const [updated] = await tx
        .update(teamraumAccess)
        .set(
          operation === "activate"
            ? { status: "active" }
            : { status: "revoked", bindingKey: null }
        )
        .where(
          and(eq(teamraumAccess.ownerId, actor.id), eq(teamraumAccess.id, id))
        );
      if (updated.affectedRows !== 1) unavailable();
      await appendAudit(
        tx,
        actor.id,
        actor,
        `access.${operation}`,
        `access:${id}`
      );
      return { success: true } as const;
    })
  );
}
export const activate = (actor: Actor, id: string) =>
  changeAccess(actor, id, "activate");
export const revoke = (actor: Actor, id: string) =>
  changeAccess(actor, id, "revoke");

/** Candidate lookup discloses nothing. The current locking read happens after the owner's
 * workspace lock, exactly like revoke/save/submit, including for reads and HR responses. */
async function withMembership<T>(
  actor: Actor,
  membershipId: string,
  role: AccessRole,
  mutate: boolean,
  action: string,
  resource: string,
  run: (
    tx: Transaction,
    data: Workspace,
    grant: GrantScopeRow
  ) => Promise<T> | T
): Promise<T> {
  return safeOperation(async db => {
    const [candidate] = await db
      .select({ ownerId: teamraumAccess.ownerId })
      .from(teamraumAccess)
      .where(
        and(
          eq(teamraumAccess.id, membershipId),
          eq(teamraumAccess.userId, actor.id)
        )
      )
      .limit(1);
    if (!candidate) unavailable();
    return db.transaction(async tx => {
      const row = await lockWorkspace(tx, candidate.ownerId);
      if (!row) unavailable();
      const [grant] = await tx
        .select(grantFields)
        .from(teamraumAccess)
        .where(
          and(
            eq(teamraumAccess.id, membershipId),
            eq(teamraumAccess.ownerId, candidate.ownerId),
            eq(teamraumAccess.userId, actor.id)
          )
        )
        .limit(1)
        .for("update");
      requireMembership(grant, actor.id, candidate.ownerId, role);
      if (
        !grant ||
        (role === "employee" &&
          !row.data.people.some(person => person.id === grant.personId))
      )
        unavailable();
      const result = await run(tx, row.data, grant);
      if (mutate) await updateWorkspace(tx, candidate.ownerId, row);
      await appendAudit(tx, candidate.ownerId, actor, action, resource);
      return result;
    });
  });
}
type GrantScopeRow = Omit<Grant, "tokenHash" | "bindingKey">;
export function employee(actor: Actor, membershipId: string) {
  return withMembership(
    actor,
    membershipId,
    "employee",
    false,
    "employee.read",
    `access:${membershipId}`,
    async (tx, data, grant) => {
      const [manager] = await tx
        .select({ name: users.name })
        .from(users)
        .where(eq(users.id, grant.ownerId))
        .limit(1);
      return {
        ...employeeView(data, grant.personId),
        managerName: manager?.name?.slice(0, 200) ?? "Vorgesetzte Person",
      };
    }
  );
}
/**
 * The employee's own self-assessment and notes. Both functions go through the employee's active
 * membership and touch only that person's rows; the manager has no route to this table.
 */
export function employeeInputs(actor: Actor, membershipId: string) {
  return withMembership(
    actor,
    membershipId,
    "employee",
    false,
    "employee.input.read",
    `access:${membershipId}`,
    async (tx, _data, grant) => {
      const rows = await tx
        .select({
          conversationId: teamraumEmployeeInput.conversationId,
          data: teamraumEmployeeInput.data,
        })
        .from(teamraumEmployeeInput)
        .where(
          and(
            eq(teamraumEmployeeInput.ownerId, grant.ownerId),
            eq(teamraumEmployeeInput.personId, grant.personId)
          )
        );
      const result: Record<string, EmployeeInput> = {};
      for (const row of rows) {
        const parsed = employeeInputSchema.safeParse(row.data);
        result[row.conversationId] = parsed.success
          ? parsed.data
          : emptyEmployeeInput();
      }
      return result;
    }
  );
}
export function saveEmployeeInput(
  actor: Actor,
  input: { membershipId: string; conversationId: string; data: EmployeeInput }
) {
  return withMembership(
    actor,
    input.membershipId,
    "employee",
    false,
    "employee.input",
    `conversation:${input.conversationId}`,
    async (tx, data, grant) => {
      const conversation = employeeConversation(
        data,
        grant.personId,
        input.conversationId
      );
      if (conversation.archivedAt) unavailable();
      if (conversation.status === "completed")
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "Das Gespräch ist abgeschlossen und kann nicht mehr geändert werden.",
        });
      const clean = cleanEmployeeInput(conversation, input.data);
      const [existing] = await tx
        .select({ id: teamraumEmployeeInput.id })
        .from(teamraumEmployeeInput)
        .where(
          and(
            eq(teamraumEmployeeInput.ownerId, grant.ownerId),
            eq(teamraumEmployeeInput.conversationId, conversation.id)
          )
        )
        .limit(1)
        .for("update");
      if (existing)
        await tx
          .update(teamraumEmployeeInput)
          .set({ data: clean, personId: grant.personId, updatedAt: new Date() })
          .where(eq(teamraumEmployeeInput.id, existing.id));
      else
        await tx.insert(teamraumEmployeeInput).values({
          id: randomUUID(),
          ownerId: grant.ownerId,
          personId: grant.personId,
          conversationId: conversation.id,
          data: clean,
        });
      return { success: true } as const;
    }
  );
}
/** What the person wrote as an additional participant, by conversation. */
export function participantInputs(actor: Actor, membershipId: string) {
  return withMembership(
    actor,
    membershipId,
    "employee",
    false,
    "participant.input.read",
    `access:${membershipId}`,
    async (tx, _data, grant) => {
      const rows = await tx
        .select({
          conversationId: teamraumParticipantInput.conversationId,
          data: teamraumParticipantInput.data,
        })
        .from(teamraumParticipantInput)
        .where(
          and(
            eq(teamraumParticipantInput.ownerId, grant.ownerId),
            eq(teamraumParticipantInput.personId, grant.personId)
          )
        );
      const result: Record<string, ParticipantInput> = {};
      for (const row of rows) {
        const parsed = participantInputSchema.safeParse(row.data);
        result[row.conversationId] = parsed.success
          ? parsed.data
          : emptyParticipantInput();
      }
      return result;
    }
  );
}
const MEETING_NOTE_MAX = 20_000;
/** A person may keep notes on their own conversations and on those they take part in. */
function noteConversation(
  data: Workspace,
  personId: string,
  conversationId: string
) {
  const conversation = data.conversations.find(
    item => item.id === conversationId
  );
  if (
    !conversation ||
    conversation.archivedAt ||
    (conversation.personId !== personId &&
      !conversation.participants?.some(entry => entry.personId === personId))
  )
    unavailable();
  return conversation;
}
/** The caller's own private meeting notes: conversation id -> text. */
export function meetingNotes(actor: Actor, membershipId: string) {
  return withMembership(
    actor,
    membershipId,
    "employee",
    false,
    "meeting.notes.read",
    `access:${membershipId}`,
    async (tx, _data, grant) => {
      const rows = await tx
        .select({
          conversationId: teamraumMeetingNotes.conversationId,
          note: teamraumMeetingNotes.note,
        })
        .from(teamraumMeetingNotes)
        .where(
          and(
            eq(teamraumMeetingNotes.ownerId, grant.ownerId),
            eq(teamraumMeetingNotes.personId, grant.personId)
          )
        );
      const result: Record<string, string> = {};
      for (const row of rows) result[row.conversationId] = row.note;
      return result;
    }
  );
}
export function saveMeetingNote(
  actor: Actor,
  input: { membershipId: string; conversationId: string; note: string }
) {
  return withMembership(
    actor,
    input.membershipId,
    "employee",
    false,
    "meeting.notes.save",
    `conversation:${input.conversationId}`,
    async (tx, data, grant) => {
      const conversation = noteConversation(
        data,
        grant.personId,
        input.conversationId
      );
      if (input.note.length > MEETING_NOTE_MAX) unavailable();
      const [existing] = await tx
        .select({ id: teamraumMeetingNotes.id })
        .from(teamraumMeetingNotes)
        .where(
          and(
            eq(teamraumMeetingNotes.ownerId, grant.ownerId),
            eq(teamraumMeetingNotes.conversationId, conversation.id),
            eq(teamraumMeetingNotes.personId, grant.personId)
          )
        )
        .limit(1)
        .for("update");
      if (existing)
        await tx
          .update(teamraumMeetingNotes)
          .set({ note: input.note, updatedAt: new Date() })
          .where(eq(teamraumMeetingNotes.id, existing.id));
      else if (input.note.trim())
        await tx.insert(teamraumMeetingNotes).values({
          id: randomUUID(),
          ownerId: grant.ownerId,
          personId: grant.personId,
          conversationId: conversation.id,
          note: input.note,
        });
      return { success: true } as const;
    }
  );
}
export function saveParticipantInput(
  actor: Actor,
  input: {
    membershipId: string;
    conversationId: string;
    data: ParticipantInput;
  }
) {
  return withMembership(
    actor,
    input.membershipId,
    "employee",
    false,
    "participant.input",
    `conversation:${input.conversationId}`,
    async (tx, data, grant) => {
      const conversation = writableConversation(
        data,
        grant.personId,
        input.conversationId
      );
      const clean = cleanParticipantInput(conversation, input.data);
      const [existing] = await tx
        .select({ id: teamraumParticipantInput.id })
        .from(teamraumParticipantInput)
        .where(
          and(
            eq(teamraumParticipantInput.ownerId, grant.ownerId),
            eq(teamraumParticipantInput.conversationId, conversation.id),
            eq(teamraumParticipantInput.personId, grant.personId)
          )
        )
        .limit(1)
        .for("update");
      if (existing)
        await tx
          .update(teamraumParticipantInput)
          .set({ data: clean, updatedAt: new Date() })
          .where(eq(teamraumParticipantInput.id, existing.id));
      else
        await tx.insert(teamraumParticipantInput).values({
          id: randomUUID(),
          ownerId: grant.ownerId,
          personId: grant.personId,
          conversationId: conversation.id,
          data: clean,
        });
      return { success: true } as const;
    }
  );
}
export function employeeAgenda(
  actor: Actor,
  input: {
    membershipId: string;
    conversationId: string;
    text: string;
    priority: "normal" | "high";
  }
) {
  return withMembership(
    actor,
    input.membershipId,
    "employee",
    true,
    "employee.agenda",
    `conversation:${input.conversationId}`,
    (_tx, data, grant) => {
      employeeConversation(data, grant.personId, input.conversationId);
      addEmployeeAgenda(data, input.conversationId, input.text, input.priority);
      return { success: true } as const;
    }
  );
}
export function employeeTeamAgenda(
  actor: Actor,
  input: {
    membershipId: string;
    meetingId: string;
    text: string;
    priority: "normal" | "high";
  }
) {
  return withMembership(
    actor,
    input.membershipId,
    "employee",
    true,
    "employee.teamAgenda",
    `teamMeeting:${input.meetingId}`,
    (_tx, data, grant) => {
      proposeTeamAgenda(
        data,
        grant.personId,
        input.meetingId,
        input.text,
        input.priority
      );
      return { success: true } as const;
    }
  );
}
export function employeeReview(
  actor: Actor,
  input: { membershipId: string; conversationId: string; review: HrReviewInput }
) {
  return withMembership(
    actor,
    input.membershipId,
    "employee",
    true,
    "employee.review",
    `conversation:${input.conversationId}`,
    (_tx, data, grant) => {
      employeeConversation(data, grant.personId, input.conversationId);
      const person = data.people.find(person => person.id === grant.personId)!;
      Object.assign(
        data,
        runHr(() =>
          applyHrReview(
            data,
            input.conversationId,
            input.review,
            person.name,
            "account"
          )
        )
      );
      return { success: true } as const;
    }
  );
}
export function updateEmployeeAction(
  actor: Actor,
  input: {
    membershipId: string;
    actionId: string;
    progress: ActionProgress;
    progressNote: string;
    support: string;
  }
) {
  return withMembership(
    actor,
    input.membershipId,
    "employee",
    true,
    "employee.action",
    `action:${input.actionId}`,
    (_tx, data, grant) => {
      employeeAction(
        data,
        grant.personId,
        input.actionId,
        input.progress,
        input.progressNote,
        input.support
      );
      return { success: true } as const;
    }
  );
}
async function listSubmissions(db: Database | Transaction, ownerId: number) {
  const result: ReturnType<typeof publicSubmission>[] = [];
  for (let offset = 0; ; offset += 500) {
    const rows = await db
      .select(submissionFields)
      .from(teamraumSubmissions)
      .where(eq(teamraumSubmissions.ownerId, ownerId))
      .orderBy(desc(teamraumSubmissions.submittedAt), teamraumSubmissions.id)
      .limit(500)
      .offset(offset);
    result.push(...rows.map(publicSubmission));
    if (rows.length < 500) break;
  }
  return result;
}
export async function submissions(actor: Actor) {
  return safeOperation(async db => {
    const result = await listSubmissions(db, actor.id);
    await appendAudit(db, actor.id, actor, "submission.list", "submissions");
    return result;
  });
}
export async function submit(
  actor: Actor,
  input: { revision: number; conversationId: string; version: number }
) {
  return safeOperation(db =>
    db.transaction(async tx => {
      const row = await lockWorkspace(tx, actor.id);
      if (!row || row.revision !== input.revision) conflict();
      const conversation = row.data.conversations.find(
        item => item.id === input.conversationId
      );
      if (
        !conversation ||
        conversation.archivedAt ||
        conversation.status !== "completed"
      )
        unavailable();
      const version = conversation.hr?.versions.find(
        version => version.version === input.version
      );
      if (!version) unavailable();
      const parsedVersion = hrVersionSchema.safeParse(version);
      if (!parsedVersion.success) unavailable();
      const [recipient] = await tx
        .select({ id: teamraumAccess.id })
        .from(teamraumAccess)
        .where(
          and(
            eq(teamraumAccess.ownerId, actor.id),
            eq(teamraumAccess.role, "hr"),
            eq(teamraumAccess.personId, ""),
            eq(teamraumAccess.status, "active")
          )
        )
        .limit(1)
        .for("update");
      if (!recipient)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Bitte zuerst einen HR-Kontozugriff aktivieren.",
        });
      const snapshotKey = `${actor.id}:${input.conversationId}:${input.version}`;
      const [duplicate] = await tx
        .select({ id: teamraumSubmissions.id })
        .from(teamraumSubmissions)
        .where(eq(teamraumSubmissions.snapshotKey, snapshotKey))
        .limit(1)
        .for("update");
      if (duplicate)
        throw new TRPCError({
          code: "CONFLICT",
          message: "Diese Version wurde bereits an den HR-Eingang übermittelt.",
        });
      const submissionId = randomUUID();
      const now = new Date().toISOString();
      if (
        !conversation.hr!.handovers.some(
          handover => handover.version === input.version
        )
      ) {
        row.data = runHr(() =>
          applyHrCommand(
            row.data,
            {
              type: "handover",
              conversationId: input.conversationId,
              version: input.version,
              recipient: "Teamraum HR-Eingang",
              handedOverAt: now.slice(0, 10),
              channel: "hr_system",
              reference: `Teamraum:${submissionId}`,
            },
            actorName(actor),
            now
          )
        );
      }
      await tx.insert(teamraumSubmissions).values({
        id: submissionId,
        ownerId: actor.id,
        conversationId: input.conversationId,
        versionNumber: input.version,
        snapshotKey,
        version: structuredClone(parsedVersion.data),
        employeeName: parsedVersion.data.content.employeeName,
        status: "pending",
        response: "",
        submittedAt: new Date(now),
      });
      const revision = await updateWorkspace(tx, actor.id, row);
      await appendAudit(
        tx,
        actor.id,
        actor,
        "submission.create",
        `submission:${submissionId}`
      );
      return { data: row.data, revision, submissionId };
    })
  );
}
export function hrInbox(actor: Actor, membershipId: string) {
  return withMembership(
    actor,
    membershipId,
    "hr",
    false,
    "hr.inbox.read",
    "submissions",
    async (tx, data, grant) => ({
      companyName: companySettings(data).name,
      submissions: await listSubmissions(tx, grant.ownerId),
    })
  );
}
export function hrDocument(
  actor: Actor,
  membershipId: string,
  submissionId: string
) {
  return withMembership(
    actor,
    membershipId,
    "hr",
    false,
    "hr.document.read",
    `submission:${submissionId}`,
    async (tx, _data, grant) => {
      const [row] = await tx
        .select({
          id: teamraumSubmissions.id,
          version: teamraumSubmissions.version,
          status: teamraumSubmissions.status,
          submittedAt: teamraumSubmissions.submittedAt,
          response: teamraumSubmissions.response,
          respondedAt: teamraumSubmissions.respondedAt,
          respondedBy: teamraumSubmissions.respondedBy,
        })
        .from(teamraumSubmissions)
        .where(
          and(
            eq(teamraumSubmissions.id, submissionId),
            eq(teamraumSubmissions.ownerId, grant.ownerId)
          )
        )
        .limit(1);
      if (!row) unavailable();
      const version = hrVersionSchema.safeParse(row.version);
      if (!version.success) unavailable();
      return {
        ...row,
        version: version.data,
        submittedAt: iso(row.submittedAt)!,
        respondedAt: iso(row.respondedAt),
      };
    }
  );
}
export async function hrRespond(
  actor: Actor,
  input: {
    membershipId: string;
    submissionId: string;
    status: "received" | "needs_changes";
    response: string;
  }
) {
  if (
    !["received", "needs_changes"].includes(input.status) ||
    input.response.length > 10000 ||
    (input.status === "needs_changes" && !input.response.trim())
  )
    invalidInput();
  return withMembership(
    actor,
    input.membershipId,
    "hr",
    false,
    "hr.respond",
    `submission:${input.submissionId}`,
    async (tx, _data, grant) => {
      const [submission] = await tx
        .select({ id: teamraumSubmissions.id })
        .from(teamraumSubmissions)
        .where(
          and(
            eq(teamraumSubmissions.id, input.submissionId),
            eq(teamraumSubmissions.ownerId, grant.ownerId)
          )
        )
        .limit(1)
        .for("update");
      if (!submission) unavailable();
      const [updated] = await tx
        .update(teamraumSubmissions)
        .set({
          status: input.status,
          response: input.response.trim(),
          respondedAt: new Date(),
          respondedBy: actorName(actor),
        })
        .where(
          and(
            eq(teamraumSubmissions.id, input.submissionId),
            eq(teamraumSubmissions.ownerId, grant.ownerId)
          )
        );
      if (updated.affectedRows !== 1) unavailable();
      return { success: true } as const;
    }
  );
}
export async function audit(actor: Actor, offset: number) {
  return safeOperation(async db => {
    const rows = await db
      .select({
        id: teamraumAudit.id,
        at: teamraumAudit.at,
        actorName: teamraumAudit.actorName,
        action: teamraumAudit.action,
        resource: teamraumAudit.resource,
      })
      .from(teamraumAudit)
      .where(eq(teamraumAudit.ownerId, actor.id))
      .orderBy(desc(teamraumAudit.at), desc(teamraumAudit.id))
      .limit(51)
      .offset(offset);
    await appendAudit(db, actor.id, actor, "audit.read", "audit");
    return {
      items: rows.slice(0, 50).map(row => ({ ...row, at: iso(row.at)! })),
      hasMore: rows.length > 50,
    };
  });
}
export async function archive(
  actor: Actor,
  input: { revision: number; conversationId: string }
) {
  return safeOperation(db =>
    db.transaction(async tx => {
      const row = await lockWorkspace(tx, actor.id);
      if (!row || row.revision !== input.revision) conflict();
      const conversation = archiveEligible(row.data, input.conversationId);
      conversation.archivedAt = new Date().toISOString();
      await tx
        .delete(teamraumShares)
        .where(
          and(
            eq(teamraumShares.ownerId, actor.id),
            eq(teamraumShares.conversationId, input.conversationId)
          )
        );
      const revision = await updateWorkspace(tx, actor.id, row);
      await appendAudit(
        tx,
        actor.id,
        actor,
        "conversation.archive",
        `conversation:${input.conversationId}`
      );
      return { data: row.data, revision };
    })
  );
}
