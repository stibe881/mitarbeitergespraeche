import { MySqlDialect, getTableConfig } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "./db";
import * as store from "./teamraum.store";
import { hashShareToken, INVALID_SHARE_MESSAGE } from "./teamraum.logic";
import { workspaceFixture } from "./teamraum.test-fixtures";
import { applyHrCommand } from "../shared/hrLogic";
import { requiresHr } from "../shared/reminders";
import {
  HR_ACTOR,
  HR_CONVERSATION,
  HR_NOW,
  hrWorkspace,
  reviewInput,
} from "./hr.test-fixtures";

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
    expect(
      records.filter(record => record.table === "teamraum_workspaces")
    ).toEqual([
      {
        type: "insert",
        table: "teamraum_workspaces",
        values: { ownerId: 73, data, revision: 1 },
      },
    ]);
    expect(records[0].type).toBe("begin");
    expect(records.at(-1)?.type).toBe("commit");
    expect(
      records.find(record => record.table === "teamraum_audit")?.values
    ).toMatchObject({
      ownerId: 73,
      actorUserId: 73,
      action: "workspace.create",
      resource: "workspace",
    });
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

describe("HR-only persistence and immutable proof", () => {
  it("rejects initial client-seeded HR without any database access or write", async () => {
    const { records } = scriptedDatabase();
    await expect(
      store.saveWorkspace(73, hrWorkspace(), 0)
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(records).toEqual([]);
    expect(getDb).not.toHaveBeenCalled();
  });

  it("rejects adding HR to an existing workspace through ordinary save", async () => {
    const old = workspaceFixture();
    old.conversations[0].status = "completed";
    old.conversations[0].date = "2026-12-01";
    const { records } = scriptedDatabase([[{ data: old, revision: 4 }]]);
    await expect(
      store.saveWorkspace(73, hrWorkspace(), 4)
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(records.some(record => record.type === "update")).toBe(false);
    expect(records.at(-1)?.type).toBe("rollback");
  });

  it.each([
    "deleteHr",
    "draft",
    "review",
    "version",
    "handover",
    "required",
    "deleteConversation",
    "reassign",
    "reopen",
    "fakeConfirmation",
  ] as const)("rejects ordinary save HR tampering: %s", async kind => {
    const old = hrWorkspace("submitted");
    const next = structuredClone(old);
    const conversation = next.conversations[0];
    if (kind === "deleteHr") delete conversation.hr;
    if (kind === "draft") conversation.hr!.draft.summary = "Client rewrite";
    if (kind === "review")
      conversation.hr!.review!.reviewerName = "Forged person";
    if (kind === "version")
      conversation.hr!.versions[0].content.summary = "Client history rewrite";
    if (kind === "handover")
      conversation.hr!.handovers[0].recipient = "Forged recipient";
    if (kind === "required") {
      conversation.hr!.required = false;
      conversation.hr!.status = "draft";
      delete conversation.hr!.review;
    }
    if (kind === "deleteConversation") {
      next.conversations = next.conversations.filter(
        item => item.id !== HR_CONVERSATION
      );
      next.actions = next.actions.filter(
        item => item.conversationId !== HR_CONVERSATION
      );
    }
    if (kind === "reassign") {
      conversation.personId = "person-b";
      next.actions
        .filter(item => item.conversationId === HR_CONVERSATION)
        .forEach(item => {
          item.personId = "person-b";
        });
    }
    if (kind === "reopen") conversation.status = "planned";
    if (kind === "fakeConfirmation") conversation.confirmedAt = HR_NOW;
    const { records } = scriptedDatabase([[{ data: old, revision: 4 }]]);
    await expect(store.saveWorkspace(73, next, 4)).rejects.toMatchObject({
      code: kind === "required" ? "BAD_REQUEST" : "FORBIDDEN",
    });
    expect(
      records.some(record =>
        ["insert", "update", "delete"].includes(record.type)
      )
    ).toBe(false);
  });

  it("preserves unchanged server HR while allowing normal note/action changes", async () => {
    const old = hrWorkspace("submitted");
    const next = structuredClone(old);
    next.conversations[0].notes[0].text = "Changed private manager note";
    next.actions.find(action => action.id === "hr-goal-a")!.done = true;
    const { records } = scriptedDatabase([[{ data: old, revision: 4 }]]);
    expect(await store.saveWorkspace(73, next, 4)).toEqual({ revision: 5 });
    const saved = (
      records.find(record => record.type === "update")!.values as {
        data: typeof next;
      }
    ).data;
    expect(saved.conversations[0].hr).toEqual(old.conversations[0].hr);
  });

  it("runs manager commands under the owner's workspace lock and revision CAS", async () => {
    const data = workspaceFixture();
    data.conversations[0].status = "completed";
    data.conversations[0].date = "2026-12-01";
    const before = structuredClone(data);
    const { records } = scriptedDatabase([[{ data, revision: 4 }], []]);
    const result = await store.commandHr(
      73,
      { type: "create", conversationId: HR_CONVERSATION },
      4,
      HR_ACTOR
    );
    expect(result.revision).toBe(5);
    expect(result.data.conversations[0].hr!.draft.managerName).toBe(HR_ACTOR);
    expect(result.data.conversations[0].hr!.draft.summary).toBe("");
    expect(data).toEqual(before);
    expect(records.find(record => record.type === "select")).toMatchObject({
      locked: "update",
      where: { params: [73] },
    });
    expect(
      records.find(record => record.type === "update")?.where?.params
    ).toEqual([73, 4]);
    expect(records.at(-1)?.type).toBe("commit");
  });

  it("copies only the employee's own MAG 9 feedback into the draft", async () => {
    const data = workspaceFixture();
    const conversation = data.conversations[0];
    conversation.status = "completed";
    conversation.date = "2026-12-01";
    conversation.agenda = [
      {
        id: "p-feedback",
        text: "5 Rückmeldung an die vorgesetzte Person",
        author: "manager",
        priority: "normal",
        done: false,
        topic: "mag-9",
      },
      {
        id: "p-skill",
        text: "5.1 Fachwissen",
        author: "manager",
        priority: "normal",
        done: false,
        topic: "mag-5-1",
      },
    ];
    const input = {
      general: { wellbeing: "", other: "" },
      items: {
        "p-feedback": { rating: null, note: "Mehr Zeit für Rückmeldungen" },
        "p-skill": { rating: 4, note: "Bleibt privat" },
      },
    };
    const { records } = scriptedDatabase([
      [{ data, revision: 4 }],
      [{ data: input }],
    ]);
    const result = await store.commandHr(
      73,
      { type: "create", conversationId: HR_CONVERSATION },
      4,
      HR_ACTOR
    );
    expect(result.data.conversations[0].hr!.draft.topics).toEqual([
      {
        id: "p-feedback",
        title: "5 Rückmeldung an die vorgesetzte Person",
        text: "",
        employeeText: "Mehr Zeit für Rückmeldungen",
      },
      { id: "p-skill", title: "1.1 Fachwissen", text: "" },
    ]);
    const lookup = records.filter(record => record.type === "select")[1];
    expect(lookup.table).toBe("teamraum_employee_input");
    expect(lookup.where?.params).toEqual([
      73,
      HR_CONVERSATION,
      conversation.personId,
    ]);
  });

  it("rejects stale revisions, absent owners, foreign conversations and failed CAS writes", async () => {
    for (const rows of [[{ data: hrWorkspace("reviewed"), revision: 5 }], []]) {
      const { records } = scriptedDatabase([rows]);
      await expect(
        store.commandHr(
          73,
          { type: "finalize", conversationId: HR_CONVERSATION },
          4,
          HR_ACTOR
        )
      ).rejects.toMatchObject({ code: "CONFLICT" });
      expect(records.some(record => record.type === "update")).toBe(false);
    }
    const foreign = scriptedDatabase([
      [{ data: hrWorkspace("reviewed"), revision: 4 }],
    ]);
    await expect(
      store.commandHr(
        99,
        { type: "finalize", conversationId: "foreign-conversation" },
        4,
        HR_ACTOR
      )
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Das Gespräch ist nicht verfügbar.",
    });
    expect(
      foreign.records.find(record => record.type === "select")?.where?.params
    ).toEqual([99]);
    expect(foreign.records.some(record => record.type === "update")).toBe(
      false
    );
    scriptedDatabase(
      [[{ data: hrWorkspace("reviewed"), revision: 4 }]],
      [{ affectedRows: 0 }]
    );
    await expect(
      store.commandHr(
        73,
        { type: "finalize", conversationId: HR_CONVERSATION },
        4,
        HR_ACTOR
      )
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("records trust-bound public review in only the token's conversation with lock/expiry recheck and CAS", async () => {
    const data = hrWorkspace("review");
    const input = reviewInput(data, "disagreed");
    const { records } = scriptedDatabase([
      [{ ownerId: 73 }],
      [{ data, revision: 4 }],
      [{ conversationId: HR_CONVERSATION }],
    ]);
    expect(await store.reviewSharedHr(token, input)).toEqual({ success: true });
    const selects = records.filter(record => record.type === "select");
    expect(selects[1]).toMatchObject({
      locked: "update",
      where: { params: [73] },
    });
    expect(selects[2].where?.params.slice(0, 2)).toEqual([tokenHash, 73]);
    expect(selects[2].where?.sql).toContain("`expiresAt` > ?");
    expect(selects[2].locked).toBe("update");
    const update = records.find(record => record.type === "update")!;
    expect(update.where?.params).toEqual([73, 4]);
    const saved = (update.values as { data: typeof data }).data;
    expect(saved.conversations[0].hr!.review).toMatchObject({
      ...input,
      reviewerName: "Testperson A",
      method: "personal_link",
      reviewedAt: expect.any(String),
    });
    expect(saved.conversations[1]).toEqual(data.conversations[1]);
    expect(saved.conversations[0].confirmedAt).toBeUndefined();
    expect(records.at(-1)?.type).toBe("commit");
  });

  it("rejects HR reviews through absent, expired or revoked tokens without writes", async () => {
    const input = reviewInput(hrWorkspace("review"));
    for (const selections of [
      [[]],
      [[{ ownerId: 73 }], [{ data: hrWorkspace("review"), revision: 4 }], []],
    ]) {
      const { records } = scriptedDatabase(selections);
      await expect(store.reviewSharedHr(token, input)).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: INVALID_SHARE_MESSAGE,
      });
      expect(records.some(record => record.type === "update")).toBe(false);
      for (const query of records.filter(
        record => record.table === "teamraum_shares"
      ))
        expect(query.where?.sql).toContain("`expiresAt` > ?");
    }
  });

  it("rejects foreign-conversation reviews, internal drafts and stale review inputs without writes", async () => {
    for (const [data, grantId, input] of [
      [
        hrWorkspace("review"),
        "conversation-b",
        reviewInput(hrWorkspace("review")),
      ],
      [
        hrWorkspace("draft"),
        HR_CONVERSATION,
        reviewInput(hrWorkspace("draft")),
      ],
      [
        hrWorkspace("review"),
        HR_CONVERSATION,
        { ...reviewInput(hrWorkspace("review")), draftRevision: 1 },
      ],
    ] as const) {
      const { records } = scriptedDatabase([
        [{ ownerId: 73 }],
        [{ data, revision: 4 }],
        [{ conversationId: grantId }],
      ]);
      await expect(store.reviewSharedHr(token, input)).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      expect(records.some(record => record.type === "update")).toBe(false);
      expect(records.at(-1)?.type).toBe("rollback");
    }
  });

  it("forbids bypassing HR review through shares.confirm", async () => {
    const { records } = scriptedDatabase([
      [{ ownerId: 73 }],
      [{ data: hrWorkspace("review"), revision: 4 }],
      [{ conversationId: HR_CONVERSATION }],
    ]);
    await expect(store.confirmSharedConversation(token)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(records.some(record => record.type === "update")).toBe(false);
  });

  it("sanitizes correction drafts to old official snapshots without handover recipients or references", async () => {
    const submitted = hrWorkspace("submitted");
    const correction = applyHrCommand(
      submitted,
      {
        type: "correct",
        conversationId: HR_CONVERSATION,
        reason: "INTERNAL-REASON",
      },
      HR_ACTOR,
      HR_NOW
    );
    correction.conversations[0].hr!.draft.summary = "UNPUBLISHED-SECRET";
    const { records } = scriptedDatabase([
      [{ ownerId: 73 }],
      [{ data: correction, revision: 4 }],
      [{ conversationId: HR_CONVERSATION }],
    ]);
    const shared = await store.getSharedConversation(token);
    expect(shared.hrReviewPending).toBe(true);
    expect(shared.conversation.hr!.draft).toEqual(
      submitted.conversations[0].hr!.versions[0].content
    );
    expect(shared.conversation.hr!.handovers).toEqual([]);
    for (const secret of [
      "HR intern",
      "HR-PRIVATE-REFERENCE",
      "UNPUBLISHED-SECRET",
      "INTERNAL-REASON",
      "TOP-SECRET",
    ])
      expect(JSON.stringify(shared)).not.toContain(secret);
    expect(records.some(record => record.type === "update")).toBe(false);
  });
});

describe("owner-only deletion", () => {
  it("deletes a conversation with its actions, links and employee input in one transaction", async () => {
    const old = workspaceFixture();
    const { records } = scriptedDatabase([[{ data: old, revision: 4 }]]);
    const result = await store.deleteConversation(
      73,
      "conversation-a",
      4,
      "Chef"
    );
    expect(result.revision).toBe(5);
    expect(result.data.conversations.map(c => c.id)).not.toContain(
      "conversation-a"
    );
    expect(
      result.data.actions.every(a => a.conversationId !== "conversation-a")
    ).toBe(true);
    const deleted = records.filter(r => r.type === "delete").map(r => r.table);
    expect(deleted).toEqual(
      expect.arrayContaining(["teamraum_shares", "teamraum_employee_input"])
    );
    for (const record of records.filter(r => r.type === "delete"))
      expect(record.where?.params).toEqual([73, "conversation-a"]);
    expect(records.at(-1)?.type).toBe("commit");
  });
  it("refuses a stale revision and an unknown conversation without writing", async () => {
    const stale = scriptedDatabase([
      [{ data: workspaceFixture(), revision: 9 }],
    ]);
    await expect(
      store.deleteConversation(73, "conversation-a", 4, "Chef")
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(
      stale.records.some(r => r.type === "update" || r.type === "delete")
    ).toBe(false);
    const unknown = scriptedDatabase([
      [{ data: workspaceFixture(), revision: 4 }],
    ]);
    await expect(
      store.deleteConversation(73, "gibt-es-nicht", 4, "Chef")
    ).rejects.toThrow();
    expect(
      unknown.records.some(r => r.type === "update" || r.type === "delete")
    ).toBe(false);
  });
  it("removes only the HR record and keeps the conversation", async () => {
    const { records } = scriptedDatabase([
      [{ data: hrWorkspace("draft"), revision: 2 }],
    ]);
    const result = await store.deleteHrRecord(73, HR_CONVERSATION, 2, "Chef");
    const conversation = result.data.conversations.find(
      c => c.id === HR_CONVERSATION
    )!;
    expect(conversation.hr).toBeUndefined();
    expect(conversation.status).toBe("completed");
    expect(records.some(r => r.type === "delete")).toBe(false);
  });
  it("lets a new HR record be created after deleting the old one", async () => {
    scriptedDatabase([[{ data: hrWorkspace("draft"), revision: 2 }]]);
    const result = await store.deleteHrRecord(73, HR_CONVERSATION, 2, "Chef");
    expect(() =>
      applyHrCommand(
        result.data,
        { type: "create", conversationId: HR_CONVERSATION },
        HR_ACTOR,
        HR_NOW
      )
    ).not.toThrow();
  });
  it("refuses to delete anything that was handed over to HR", async () => {
    for (const run of [
      () => store.deleteHrRecord(73, HR_CONVERSATION, 2, "Chef"),
      () => store.deleteConversation(73, HR_CONVERSATION, 2, "Chef"),
    ]) {
      const { records } = scriptedDatabase([
        [{ data: hrWorkspace("submitted"), revision: 2 }],
      ]);
      await expect(run()).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(
        records.some(r => r.type === "update" || r.type === "delete")
      ).toBe(false);
    }
  });
  it("removes the protocol entry completely, even before a record exists", async () => {
    scriptedDatabase([[{ data: workspaceFixture(), revision: 2 }]]);
    const result = await store.deleteHrRecord(73, "conversation-a", 2, "Chef");
    const conversation = result.data.conversations.find(
      c => c.id === "conversation-a"
    )!;
    expect(conversation.hrRemovedAt).toBeDefined();
    expect(requiresHr(result.data, conversation)).toBe(false);
  });
  it("no longer lists a removed protocol as required, and a new one clears the mark", async () => {
    scriptedDatabase([[{ data: hrWorkspace("draft"), revision: 2 }]]);
    const result = await store.deleteHrRecord(73, HR_CONVERSATION, 2, "Chef");
    const removed = result.data.conversations.find(
      c => c.id === HR_CONVERSATION
    )!;
    expect(requiresHr(result.data, removed)).toBe(false);
    const again = applyHrCommand(
      result.data,
      { type: "create", conversationId: HR_CONVERSATION },
      HR_ACTOR,
      HR_NOW
    );
    expect(
      again.conversations.find(c => c.id === HR_CONVERSATION)?.hrRemovedAt
    ).toBeUndefined();
  });
  it("refuses an unknown conversation", async () => {
    scriptedDatabase([[{ data: workspaceFixture(), revision: 2 }]]);
    await expect(
      store.deleteHrRecord(73, "gibt-es-nicht", 2, "Chef")
    ).rejects.toThrow();
  });
});
