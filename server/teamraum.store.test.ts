import { MySqlDialect, getTableConfig } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "./db";
import * as store from "./teamraum.store";
import { hashShareToken, INVALID_SHARE_MESSAGE } from "./teamraum.logic";
import { workspaceFixture } from "./teamraum.test-fixtures";

vi.mock("./db", () => ({ getDb: vi.fn() }));

type QueryRecord = {
  type: string;
  table?: string;
  fields?: unknown;
  where?: { sql: string; params: unknown[] };
  limit?: number;
  locked?: string;
  values?: unknown;
};
const dialect = new MySqlDialect();
const token = "a".repeat(43);
const tokenHash = hashShareToken(token);

/** Scripted SQL adapter: no network, no database writes, assertions inspect actual Drizzle predicates. */
function scriptedDatabase(
  selectRows: unknown[][] = [],
  updateResults: { affectedRows: number }[] = []
) {
  const records: QueryRecord[] = [];
  const queries = [...selectRows];
  const updates = [...updateResults];
  const encode = (condition: SQL) => dialect.sqlToQuery(condition);
  const db = {
    select: vi.fn((fields: unknown) => {
      const record: QueryRecord = { type: "select", fields };
      records.push(record);
      const query = {
        from(table: Parameters<typeof getTableConfig>[0]) {
          record.table = getTableConfig(table).name;
          return query;
        },
        where(condition: SQL) {
          record.where = encode(condition);
          return query;
        },
        limit(limit: number) {
          record.limit = limit;
          return query;
        },
        for(lock: string) {
          record.locked = lock;
          return query;
        },
        then(
          resolve: (value: unknown[]) => unknown,
          reject: (error: unknown) => unknown
        ) {
          if (!queries.length)
            return Promise.reject(new Error("Unexpected mock select")).then(
              resolve,
              reject
            );
          return Promise.resolve(queries.shift()!).then(resolve, reject);
        },
      };
      return query;
    }),
    insert: vi.fn((table: Parameters<typeof getTableConfig>[0]) => ({
      values: vi.fn(async (values: unknown) => {
        records.push({
          type: "insert",
          table: getTableConfig(table).name,
          values,
        });
        return [{ affectedRows: 1 }];
      }),
    })),
    update: vi.fn((table: Parameters<typeof getTableConfig>[0]) => ({
      set(values: unknown) {
        return {
          where: vi.fn(async (condition: SQL) => {
            records.push({
              type: "update",
              table: getTableConfig(table).name,
              where: encode(condition),
              values,
            });
            return [updates.shift() ?? { affectedRows: 1 }];
          }),
        };
      },
    })),
    delete: vi.fn((table: Parameters<typeof getTableConfig>[0]) => ({
      where: vi.fn(async (condition: SQL) => {
        records.push({
          type: "delete",
          table: getTableConfig(table).name,
          where: encode(condition),
        });
        return [{ affectedRows: 1 }];
      }),
    })),
    transaction: vi.fn(async (run: (tx: unknown) => Promise<unknown>) => {
      records.push({ type: "begin" });
      try {
        const result = await run(db);
        records.push({ type: "commit" });
        return result;
      } catch (error) {
        records.push({ type: "rollback" });
        throw error;
      }
    }),
  };
  vi.mocked(getDb).mockResolvedValue(db as never);
  return { db, records };
}

beforeEach(() => vi.resetAllMocks());

describe("private owner-scoped JSON persistence", () => {
  it("returns the explicit uninitialized contract without data fabrication", async () => {
    const { records } = scriptedDatabase([[]]);
    expect(await store.getWorkspace(73)).toEqual({ data: null, revision: 0 });
    expect(records[0]).toMatchObject({
      table: "teamraum_workspaces",
      limit: 1,
      where: { params: [73] },
    });
    expect(records[0].where?.sql).toContain("`ownerId` = ?");
  });

  it("reads only the authenticated owner's row and preserves private notes for that owner", async () => {
    const data = workspaceFixture();
    const { records } = scriptedDatabase([[{ data, revision: 7 }]]);
    expect(await store.getWorkspace(91)).toEqual({ data, revision: 7 });
    expect(records[0].where?.params).toEqual([91]);
    expect(Object.keys(records[0].fields as object)).toEqual([
      "data",
      "revision",
    ]);
  });

  it("uses INSERT rather than an unsafe upsert for the initial 0 -> 1 CAS", async () => {
    const { records, db } = scriptedDatabase();
    const data = workspaceFixture();
    expect(await store.saveWorkspace(73, data, 0)).toEqual({ revision: 1 });
    expect(records).toEqual([
      {
        type: "insert",
        table: "teamraum_workspaces",
        values: { ownerId: 73, data, revision: 1 },
      },
    ]);
    expect(db.select).not.toHaveBeenCalled();
    expect(db.update).not.toHaveBeenCalled();
  });

  it("maps a competing initial insert to CONFLICT without disclosing driver data", async () => {
    const { db } = scriptedDatabase();
    db.insert.mockReturnValueOnce({
      values: vi.fn().mockRejectedValue({
        cause: { code: "ER_DUP_ENTRY" },
        message: "SQL-private-payload",
      }),
    });
    await expect(
      store.saveWorkspace(73, workspaceFixture(), 0)
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("locks and updates using both owner and expected revision", async () => {
    const data = workspaceFixture();
    const { records } = scriptedDatabase([[{ data, revision: 4 }]]);
    expect(await store.saveWorkspace(73, data, 4)).toEqual({ revision: 5 });
    expect(records.find(record => record.type === "select")).toMatchObject({
      locked: "update",
      where: { params: [73] },
    });
    const update = records.find(record => record.type === "update")!;
    expect(update.where?.params).toEqual([73, 4]);
    expect(update.where?.sql).toContain("`revision` = ?");
    expect(
      dialect.sqlToQuery((update.values as { revision: SQL }).revision).sql
    ).toContain("`revision` + 1");
    expect(records.at(-1)?.type).toBe("commit");
  });

  it("rejects stale and nonexistent revisions with no write", async () => {
    for (const rows of [[{ data: workspaceFixture(), revision: 5 }], []]) {
      const { records } = scriptedDatabase([rows]);
      await expect(
        store.saveWorkspace(73, workspaceFixture(), 4)
      ).rejects.toMatchObject({ code: "CONFLICT" });
      expect(records.some(record => record.type === "update")).toBe(false);
      expect(records.at(-1)?.type).toBe("rollback");
    }
  });

  it("checks affectedRows for the atomic CAS instead of assuming a write succeeded", async () => {
    scriptedDatabase(
      [[{ data: workspaceFixture(), revision: 4 }]],
      [{ affectedRows: 0 }]
    );
    await expect(
      store.saveWorkspace(73, workspaceFixture(), 4)
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("revokes deleted and reassigned conversation IDs in the same transaction", async () => {
    const old = workspaceFixture();
    const data = workspaceFixture();
    data.conversations[0].personId = "person-b";
    data.conversations = data.conversations.filter(
      item => item.id !== "conversation-b"
    );
    data.actions = [];
    const { records } = scriptedDatabase([[{ data: old, revision: 4 }]]);
    await store.saveWorkspace(73, data, 4);
    const deletion = records.find(record => record.type === "delete");
    expect(deletion?.where?.params).toEqual([
      73,
      "conversation-a",
      "conversation-b",
    ]);
    expect(records.at(-1)?.type).toBe("commit");
  });

  it("hides stored malformed data and raw DB errors including private SQL parameters", async () => {
    scriptedDatabase([[{ data: { secret: "private-note" }, revision: 2 }]]);
    await expect(store.getWorkspace(73)).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      message: "Workspace konnte nicht geladen werden.",
    });
    vi.mocked(getDb).mockRejectedValueOnce(
      new Error("SQL-private-note-payload")
    );
    try {
      await store.getWorkspace(73);
    } catch (error) {
      expect(String(error)).not.toContain("SQL-private-note-payload");
      expect(error).toMatchObject({ code: "INTERNAL_SERVER_ERROR" });
    }
  });
});

describe("grant ownership, expiry and atomic share mutations", () => {
  it("only creates a token for a conversation in the owner's locked workspace", async () => {
    const { records } = scriptedDatabase([
      [{ data: workspaceFixture(), revision: 4 }],
    ]);
    const result = await store.createShare(73, "conversation-a");
    expect(Object.keys(result)).toEqual(["token"]);
    const inserted = records.find(record => record.type === "insert")!;
    expect(inserted.table).toBe("teamraum_shares");
    expect(inserted.values).toMatchObject({
      ownerId: 73,
      conversationId: "conversation-a",
      tokenHash: hashShareToken(result.token),
      expiresAt: expect.any(Date),
    });
    expect(JSON.stringify(inserted.values)).not.toContain(result.token);
    expect(
      records.find(record => record.type === "update")?.where?.params
    ).toEqual([73, 4]);
    expect(records.at(-1)?.type).toBe("commit");
  });

  it("rejects a foreign conversation and absent owner workspace without inserting a grant", async () => {
    for (const rows of [[{ data: workspaceFixture(), revision: 4 }], []]) {
      const { records } = scriptedDatabase([rows]);
      await expect(
        store.createShare(99, "other-owner-conversation")
      ).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: INVALID_SHARE_MESSAGE,
      });
      expect(
        records.find(record => record.type === "select")?.where?.params
      ).toEqual([99]);
      expect(
        records.some(
          record => record.type === "insert" || record.type === "update"
        )
      ).toBe(false);
    }
  });

  it("rejects an absent or expired token using a hash lookup and server-side expiry filter", async () => {
    const { records } = scriptedDatabase([[]]);
    await expect(store.getSharedConversation(token)).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: INVALID_SHARE_MESSAGE,
    });
    expect(records[0].where?.params[0]).toBe(tokenHash);
    expect(records[0].where?.params[1]).toMatch(
      /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/
    );
    expect(records[0].where?.sql).toContain("`expiresAt` > ?");
    expect(records.some(record => record.type === "begin")).toBe(false);
  });

  it("rechecks revocation and expiry after acquiring the workspace lock", async () => {
    const { records } = scriptedDatabase([
      [{ ownerId: 73 }],
      [{ data: workspaceFixture(), revision: 4 }],
      [],
    ]);
    await expect(
      store.addSharedAgenda(token, "Topic", "normal")
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: INVALID_SHARE_MESSAGE,
    });
    const selects = records.filter(record => record.type === "select");
    expect(selects[1]).toMatchObject({
      locked: "update",
      where: { params: [73] },
    });
    expect(selects[2].locked).toBe("update");
    expect(selects[2].where?.params.slice(0, 2)).toEqual([tokenHash, 73]);
    expect(selects[2].where?.sql).toContain("`expiresAt` > ?");
    expect(records.some(record => record.type === "update")).toBe(false);
    expect(records.at(-1)?.type).toBe("rollback");
  });

  it("returns only sanitized shared data and does not increment revision for a read", async () => {
    const { records } = scriptedDatabase([
      [{ ownerId: 73 }],
      [{ data: workspaceFixture(), revision: 4 }],
      [{ conversationId: "conversation-a" }],
    ]);
    const result = await store.getSharedConversation(token);
    expect(result.conversation.notes).toHaveLength(1);
    expect(JSON.stringify(result)).not.toContain("TOP-SECRET");
    expect(JSON.stringify(result)).not.toContain("tokenHash");
    expect(records.some(record => record.type === "update")).toBe(false);
  });

  it.each(["agenda", "confirm", "action"] as const)(
    "increments workspace revision for the public %s mutation",
    async operation => {
      const data = workspaceFixture();
      if (operation === "confirm") data.conversations[0].status = "completed";
      const { records } = scriptedDatabase([
        [{ ownerId: 73 }],
        [{ data, revision: 4 }],
        [{ conversationId: "conversation-a" }],
      ]);
      const result =
        operation === "agenda"
          ? await store.addSharedAgenda(token, "Topic", "high")
          : operation === "confirm"
            ? await store.confirmSharedConversation(token)
            : await store.setSharedAction(token, "action-employee-a", true);
      expect(result).toEqual({ success: true });
      const update = records.find(record => record.type === "update")!;
      expect(update.where?.params).toEqual([73, 4]);
      expect(records.at(-1)?.type).toBe("commit");
      const saved = (
        update.values as { data: ReturnType<typeof workspaceFixture> }
      ).data;
      if (operation === "agenda")
        expect(saved.conversations[0].agenda.at(-1)?.author).toBe("employee");
      if (operation === "confirm")
        expect(saved.conversations[0].confirmedAt).toBeTruthy();
      if (operation === "action") expect(saved.actions[0].done).toBe(true);
      // Private notes remain in private persistence but are never mutation responses.
      expect(saved.conversations[0].notes[0].text).toBe(
        "TOP-SECRET-PRIVATE-NOTE"
      );
    }
  );

  it("rolls back forbidden public action changes without increasing revision", async () => {
    const { records } = scriptedDatabase([
      [{ ownerId: 73 }],
      [{ data: workspaceFixture(), revision: 4 }],
      [{ conversationId: "conversation-a" }],
    ]);
    await expect(
      store.setSharedAction(token, "action-manager-a", true)
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(records.some(record => record.type === "update")).toBe(false);
    expect(records.at(-1)?.type).toBe("rollback");
  });

  it("revokes all conversation grants scoped to the owner and increments revision atomically", async () => {
    const { records } = scriptedDatabase([
      [{ data: workspaceFixture(), revision: 4 }],
    ]);
    expect(await store.revokeShares(73, "conversation-a")).toEqual({
      success: true,
    });
    expect(
      records.find(record => record.type === "delete")?.where?.params
    ).toEqual([73, "conversation-a"]);
    expect(
      records.find(record => record.type === "update")?.where?.params
    ).toEqual([73, 4]);
    expect(records.at(-1)?.type).toBe("commit");
  });
});
