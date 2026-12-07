import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { teamraumShares, teamraumWorkspaces } from "../drizzle/schema";
import type { SharedConversation, Workspace } from "../shared/teamraum";
import { getDb } from "./db";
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
import { workspaceSchema } from "./teamraum.schema";

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type WorkspaceRow = { data: Workspace; revision: number };
const MAX_REVISION = 2_147_483_646;

function conflict(): never {
  throw new TRPCError({
    code: "CONFLICT",
    message: "Workspace wurde zwischenzeitlich geändert. Bitte neu laden.",
  });
}

/** Never expose SQL, JSON payloads, token hashes or driver errors to clients or logs. */
async function safeOperation<T>(run: (db: Database) => Promise<T>): Promise<T> {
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

function errorCode(error: unknown): unknown {
  const failure = error as {
    code?: unknown;
    cause?: { code?: unknown };
  } | null;
  return failure?.code ?? failure?.cause?.code;
}

async function lockWorkspace(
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

async function updateWorkspace(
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
  ownerId: number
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
    return row
      ? { data: parseStoredWorkspace(row.data), revision: row.revision }
      : { data: null, revision: 0 };
  });
}

export async function saveWorkspace(
  ownerId: number,
  data: Workspace,
  revision: number
): Promise<{ revision: number }> {
  return safeOperation(async db => {
    // A plain INSERT with the owner's primary key is the atomic initial CAS (0 -> 1).
    // No upsert: it must never overwrite another initial save.
    if (revision === 0) {
      try {
        await db
          .insert(teamraumWorkspaces)
          .values({ ownerId, data, revision: 1 });
      } catch (error) {
        if (errorCode(error) === "ER_DUP_ENTRY") conflict();
        throw error;
      }
      return { revision: 1 };
    }
    return db.transaction(async tx => {
      const current = await lockWorkspace(tx, ownerId);
      if (!current || current.revision !== revision) conflict();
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
      return { revision: nextRevision };
    });
  });
}

export async function createShare(
  ownerId: number,
  conversationId: string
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
      if (mutate) await updateWorkspace(tx, candidate.ownerId, row);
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

export async function revokeShares(ownerId: number, conversationId: string) {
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
      return { success: true } as const;
    })
  );
}
