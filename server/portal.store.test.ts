import { beforeEach, describe, expect, it, vi } from "vitest";
import * as portal from "./portal.store";
import { portalDatabase } from "./portal.test-db";
import { workspaceFixture } from "./teamraum.test-fixtures";
import {
  hrWorkspace,
  HR_ACTOR,
  HR_CONVERSATION,
  HR_NOW,
  reviewInput,
} from "./hr.test-fixtures";
import { hashShareToken } from "./teamraum.logic";
import { defaultCompanySettings } from "../shared/collaboration";
import { saveWorkspace } from "./teamraum.store";

vi.mock("./db", () => ({ getDb: vi.fn() }));
const actor = {
  id: 91,
  name: "Angemeldetes Konto",
  email: "person@example.invalid",
};
const owner = { id: 73, name: HR_ACTOR, email: "manager@example.invalid" };
const token = "a".repeat(43);
function grant(changes: Record<string, unknown> = {}) {
  return {
    id: "membership-a",
    ownerId: 73,
    userId: 91,
    role: "employee",
    personId: "person-a",
    email: actor.email,
    status: "active",
    applicantName: actor.name,
    applicantEmail: actor.email,
    createdAt: new Date(HR_NOW),
    expiresAt: new Date(Date.now() + 604800000),
    ...changes,
  };
}
const row = (data = workspaceFixture(), revision = 4) => ({ data, revision });
const membershipRows = (
  data = workspaceFixture(),
  changes: Record<string, unknown> = {}
) => [[{ ownerId: 73 }], [row(data)], [grant(changes)]];
const writes = (records: { type: string }[]) =>
  records.filter(item => ["insert", "update", "delete"].includes(item.type));
beforeEach(() => vi.resetAllMocks());

describe("seven-day hashed invitations and explicit account activation", () => {
  it("stores only a random hash for exactly seven days and exposes the secret only on create", async () => {
    const { records } = portalDatabase([[row()]]);
    const before = Date.now();
    const result = await portal.invite(owner, {
      role: "employee",
      personId: "person-a",
      email: "PERSON@example.invalid",
    });
    expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Date.parse(result.expiresAt) - before).toBeGreaterThanOrEqual(
      604800000
    );
    expect(Date.parse(result.expiresAt) - before).toBeLessThan(604801000);
    const insert = records.find(
      record => record.table === "teamraum_access" && record.type === "insert"
    )!;
    expect(insert.values).toMatchObject({
      ownerId: 73,
      role: "employee",
      personId: "person-a",
      email: actor.email,
      tokenHash: hashShareToken(result.token),
    });
    expect(
      JSON.stringify(
        records.map(({ table, type, where, values }) => ({
          table,
          type,
          where,
          values,
        }))
      )
    ).not.toContain(result.token);
    expect(records.at(-1)?.type).toBe("commit");
  });
  it.each([
    { role: "employee", personId: "foreign", email: actor.email },
    { role: "employee", email: actor.email },
    { role: "hr", personId: "person-a", email: actor.email },
  ] as const)(
    "rejects invalid invitation/person combinations without writes: %j",
    async input => {
      const { records } = portalDatabase([[row()]]);
      await expect(portal.invite(owner, input)).rejects.toBeTruthy();
      expect(writes(records)).toHaveLength(0);
    }
  );
  it("claims the signed user once as pending, never active, after workspace lock and current grant read", async () => {
    const { records } = portalDatabase([
      [{ ownerId: 73 }],
      [row()],
      [grant({ status: "invited", userId: null })],
      [],
    ]);
    expect(await portal.accept(actor, token)).toEqual({ status: "pending" });
    const selects = records.filter(record => record.type === "select");
    expect(selects[0].where?.params).toEqual([hashShareToken(token)]);
    expect(selects[1]).toMatchObject({
      table: "teamraum_workspaces",
      locked: "update",
      where: { params: [73] },
    });
    expect(selects[2]).toMatchObject({
      locked: "update",
      where: { params: [hashShareToken(token), 73] },
    });
    const update = records.find(record => record.type === "update")!;
    expect(update.values).toMatchObject({
      status: "pending",
      userId: 91,
      applicantName: actor.name,
      applicantEmail: actor.email,
      bindingKey: "73:91:employee:person-a",
    });
    expect(update.where?.params).toEqual(["membership-a", 73, "invited"]);
    expect(
      JSON.stringify(
        records.map(({ table, type, where, values }) => ({
          table,
          type,
          where,
          values,
        }))
      )
    ).not.toContain(token);
  });
  it.each([
    { status: "pending" },
    { status: "active" },
    { status: "revoked" },
    { expiresAt: new Date(0) },
    { email: "other@example.invalid" },
    { personId: "deleted-person" },
  ])(
    "rejects expired, reused, revoked, wrong-email and deleted-person claims: %j",
    async changes => {
      const { records } = portalDatabase([
        [{ ownerId: 73 }],
        [row()],
        [grant({ status: "invited", userId: null, ...changes })],
      ]);
      await expect(portal.accept(actor, token)).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: "Der Zugriff ist nicht verfügbar.",
      });
      expect(writes(records)).toHaveLength(0);
    }
  );
  it("rejects a duplicate live user/owner/role/person binding", async () => {
    const { records } = portalDatabase([
      [{ ownerId: 73 }],
      [row()],
      [grant({ status: "invited", userId: null })],
      [{ id: "other-live-grant" }],
    ]);
    await expect(portal.accept(actor, token)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(writes(records)).toHaveLength(0);
  });
  it("rejects a failed single-use claim CAS and rolls back", async () => {
    const { records } = portalDatabase(
      [
        [{ ownerId: 73 }],
        [row()],
        [grant({ status: "invited", userId: null })],
        [],
      ],
      [{ affectedRows: 0 }]
    );
    await expect(portal.accept(actor, token)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(records.at(-1)?.type).toBe("rollback");
    expect(records.some(record => record.table === "teamraum_audit")).toBe(
      false
    );
  });
  it("requires an actual pending signed account and derives activation owner only from the session", async () => {
    const { records } = portalDatabase([
      [row()],
      [grant({ status: "pending" })],
    ]);
    expect(await portal.activate(owner, "membership-a")).toEqual({
      success: true,
    });
    expect(records.filter(record => record.type === "select")[1]).toMatchObject(
      { locked: "update", where: { params: [73, "membership-a"] } }
    );
    expect(records.find(record => record.type === "update")?.values).toEqual({
      status: "active",
    });
    for (const changes of [
      { status: "invited" },
      { status: "revoked" },
      { status: "pending", userId: null },
    ]) {
      const mock = portalDatabase([[row()], [grant(changes)]]);
      await expect(
        portal.activate(owner, "membership-a")
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(writes(mock.records)).toHaveLength(0);
    }
  });
  it("revokes invitation and membership in one row under the workspace lock and releases its unique live binding", async () => {
    const { records } = portalDatabase([[row()], [grant()]]);
    await portal.revoke(owner, "membership-a");
    expect(records.find(record => record.type === "update")).toMatchObject({
      table: "teamraum_access",
      values: { status: "revoked", bindingKey: null },
      where: { params: [73, "membership-a"] },
    });
    expect(records.at(-1)?.type).toBe("commit");
  });
  it("never lists token hashes, raw tokens or other owners' account mappings", async () => {
    const { records } = portalDatabase([[row()], [grant()]]);
    const result = await portal.invitations(owner);
    expect(result[0]).toMatchObject({
      id: "membership-a",
      personName: "Testperson A",
      applicantName: actor.name,
    });
    expect(JSON.stringify(result)).not.toMatch(/token|Hash|bindingKey|userId/);
    expect(
      records.filter(record => record.type === "select")[1].where?.params
    ).toEqual([73]);
  });
  it("queries memberships for the signed user only and returns minimal metadata", async () => {
    const { records } = portalDatabase([
      [grant({ status: "pending" })],
      [{ data: workspaceFixture() }],
    ]);
    const result = await portal.access(actor);
    expect(result.memberships[0]).toMatchObject({
      id: "membership-a",
      status: "pending",
      role: "employee",
    });
    expect(records[0].where?.params).toEqual([91, "pending", "active"]);
    expect(JSON.stringify(result)).not.toMatch(
      /TOP-SECRET|private-focus|token|applicantEmail/
    );
  });
});

describe("employee portal lock/revocation recheck and exact person ownership", () => {
  it.each([
    undefined,
    grant({ status: "revoked" }),
    grant({ status: "pending" }),
    grant({ userId: 92 }),
    grant({ role: "hr", personId: "" }),
    grant({ ownerId: 74 }),
  ])(
    "denies revoked, pending, cross-account, cross-owner or wrong-role grants after locking: %j",
    async denied => {
      const { records } = portalDatabase([
        [{ ownerId: 73 }],
        [row()],
        denied ? [denied] : [],
      ]);
      await expect(
        portal.employeeAgenda(actor, {
          membershipId: "membership-a",
          conversationId: HR_CONVERSATION,
          text: "Thema",
          priority: "high",
        })
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      const selects = records.filter(record => record.type === "select");
      expect(selects[1].locked).toBe("update");
      expect(selects[2]).toMatchObject({
        locked: "update",
        where: { params: ["membership-a", 73, 91] },
      });
      expect(writes(records)).toHaveLength(0);
      expect(records.at(-1)?.type).toBe("rollback");
    }
  );
  it("returns safe employee conversations, with manager name from a server lookup", async () => {
    const { records } = portalDatabase([
      ...membershipRows(hrWorkspace("submitted")),
      [{ name: HR_ACTOR }],
    ]);
    const result = await portal.employee(actor, "membership-a");
    expect(result.managerName).toBe(HR_ACTOR);
    expect(result.conversations).toHaveLength(1);
    expect(JSON.stringify(result)).not.toMatch(
      /TOP-SECRET|HR-PRIVATE-REFERENCE|Other-|private-focus/
    );
    expect(records.find(record => record.type === "update")).toBeUndefined();
  });
  it("adds only employee agenda data and uses workspace revision CAS", async () => {
    const { records } = portalDatabase(membershipRows());
    expect(
      await portal.employeeAgenda(actor, {
        membershipId: "membership-a",
        conversationId: HR_CONVERSATION,
        text: "Thema",
        priority: "normal",
      })
    ).toEqual({ success: true });
    const update = records.find(record => record.type === "update")!;
    expect(update.where?.params).toEqual([73, 4]);
    expect(
      (
        update.values as { data: ReturnType<typeof workspaceFixture> }
      ).data.conversations[0].agenda.at(-1)
    ).toMatchObject({ text: "Thema", author: "employee" });
    const audit = records.find(record => record.table === "teamraum_audit")!;
    expect(audit.values).toMatchObject({
      actorUserId: 91,
      actorName: actor.name,
      action: "employee.agenda",
    });
    expect(JSON.stringify(audit.values)).not.toContain("Thema");
  });
  it("cannot add agenda to a different person's conversation or update manager actions", async () => {
    const input = {
      membershipId: "membership-a",
      conversationId: "conversation-b",
      text: "Thema",
      priority: "normal" as const,
    };
    let mock = portalDatabase(membershipRows());
    await expect(portal.employeeAgenda(actor, input)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(writes(mock.records)).toHaveLength(0);
    mock = portalDatabase(membershipRows());
    await expect(
      portal.updateEmployeeAction(actor, {
        membershipId: "membership-a",
        actionId: "action-manager-a",
        progress: "done",
        progressNote: "",
        support: "",
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(writes(mock.records)).toHaveLength(0);
  });
  it("records membership-bound account review and authenticated actor audit without finalising", async () => {
    const data = hrWorkspace("review");
    const { records } = portalDatabase(membershipRows(data));
    await portal.employeeReview(actor, {
      membershipId: "membership-a",
      conversationId: HR_CONVERSATION,
      review: reviewInput(data),
    });
    const saved = (
      records.find(record => record.type === "update")!.values as {
        data: typeof data;
      }
    ).data;
    expect(saved.conversations[0].hr!.review).toMatchObject({
      method: "account",
      reviewerName: "Testperson A",
    });
    expect(saved.conversations[0].hr!.versions).toHaveLength(0);
    expect(
      records.find(record => record.table === "teamraum_audit")?.values
    ).toMatchObject({ actorUserId: 91, actorName: actor.name });
  });
  it("rejects stale official review and failed workspace CAS", async () => {
    const data = hrWorkspace("review");
    let mock = portalDatabase(membershipRows(data));
    await expect(
      portal.employeeReview(actor, {
        membershipId: "membership-a",
        conversationId: HR_CONVERSATION,
        review: { ...reviewInput(data), draftRevision: 99 },
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(writes(mock.records)).toHaveLength(0);
    mock = portalDatabase(membershipRows(), [{ affectedRows: 0 }]);
    await expect(
      portal.updateEmployeeAction(actor, {
        membershipId: "membership-a",
        actionId: "action-employee-a",
        progress: "done",
        progressNote: "",
        support: "",
      })
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mock.records.at(-1)?.type).toBe("rollback");
  });
  it("revokes employee grants on deleted person IDs within the ordinary manager save transaction", async () => {
    const old = workspaceFixture();
    const next = workspaceFixture();
    next.people = next.people.filter(person => person.id !== "person-b");
    next.conversations = next.conversations.filter(
      conversation => conversation.personId !== "person-b"
    );
    next.actions = next.actions.filter(
      action => action.personId !== "person-b"
    );
    const { records } = portalDatabase([[row(old)]]);
    await saveWorkspace(73, next, 4, owner.name);
    expect(
      records.find(record => record.table === "teamraum_access")
    ).toMatchObject({
      type: "update",
      values: { status: "revoked", bindingKey: null },
      where: { params: [73, "employee", "person-b"] },
    });
    expect(records.at(-1)?.type).toBe("commit");
  });
});

describe("official snapshot digital submission and in-transaction handover", () => {
  it("copies only the exact immutable official version, creates actual handover and CAS in the same transaction", async () => {
    const data = hrWorkspace("finalized");
    const before = structuredClone(data.conversations[0].hr!.versions[0]);
    const { records } = portalDatabase([
      [row(data)],
      [{ id: "hr-active" }],
      [],
    ]);
    const result = await portal.submit(owner, {
      revision: 4,
      conversationId: HR_CONVERSATION,
      version: 1,
    });
    expect(result.revision).toBe(5);
    expect(result.data.conversations[0].hr).toMatchObject({
      status: "submitted",
      handovers: [
        {
          version: 1,
          recipient: "Teamraum HR-Eingang",
          channel: "hr_system",
          reference: `Teamraum:${result.submissionId}`,
        },
      ],
    });
    const snapshot = records.find(
      record =>
        record.table === "teamraum_submissions" && record.type === "insert"
    )!;
    expect(snapshot.values).toMatchObject({
      ownerId: 73,
      versionNumber: 1,
      snapshotKey: "73:conversation-a:1",
      version: before,
    });
    expect(JSON.stringify(snapshot.values)).not.toMatch(
      /TOP-SECRET|handovers|notes|private-focus/
    );
    const recipient = records.filter(record => record.type === "select")[1];
    expect(recipient).toMatchObject({
      locked: "update",
      where: { params: [73, "hr", "", "active"] },
    });
    expect(
      records.find(record => record.type === "update")?.where?.params
    ).toEqual([73, 4]);
    expect(records.at(-1)?.type).toBe("commit");
  });
  it("permits a digital submission after manual handover without replacing existing proof or status", async () => {
    const data = hrWorkspace("submitted");
    const before = structuredClone(data.conversations[0].hr!);
    portalDatabase([[row(data)], [{ id: "hr-active" }], []]);
    const result = await portal.submit(owner, {
      revision: 4,
      conversationId: HR_CONVERSATION,
      version: 1,
    });
    expect(result.data.conversations[0].hr).toEqual(before);
  });
  it("refuses drafts, nonexistent official versions, stale CAS, absent HR and duplicates without transmission", async () => {
    const cases = [
      {
        selections: [[row(hrWorkspace("draft"))]],
        input: { revision: 4, version: 1 },
        code: "NOT_FOUND",
      },
      {
        selections: [[row(hrWorkspace("finalized"))]],
        input: { revision: 4, version: 2 },
        code: "NOT_FOUND",
      },
      {
        selections: [[row(hrWorkspace("finalized"))]],
        input: { revision: 3, version: 1 },
        code: "CONFLICT",
      },
      {
        selections: [[row(hrWorkspace("finalized"))], []],
        input: { revision: 4, version: 1 },
        code: "BAD_REQUEST",
      },
      {
        selections: [
          [row(hrWorkspace("finalized"))],
          [{ id: "hr-active" }],
          [{ id: "existing-submission" }],
        ],
        input: { revision: 4, version: 1 },
        code: "CONFLICT",
      },
    ];
    for (const item of cases) {
      const { records } = portalDatabase(item.selections);
      await expect(
        portal.submit(owner, { ...item.input, conversationId: HR_CONVERSATION })
      ).rejects.toMatchObject({ code: item.code });
      expect(writes(records)).toHaveLength(0);
    }
  });
  it("rolls back snapshot insertion and handover if workspace CAS fails", async () => {
    const { records } = portalDatabase(
      [[row(hrWorkspace("finalized"))], [{ id: "hr-active" }], []],
      [{ affectedRows: 0 }]
    );
    await expect(
      portal.submit(owner, {
        revision: 4,
        conversationId: HR_CONVERSATION,
        version: 1,
      })
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(records.at(-1)?.type).toBe("rollback");
    expect(records.some(record => record.table === "teamraum_audit")).toBe(
      false
    );
  });
  it("rolls back all mutation work and returns a neutral error when audit persistence fails", async () => {
    const { records } = portalDatabase(
      [[row(hrWorkspace("finalized"))], [{ id: "hr-active" }], []],
      [],
      "teamraum_audit"
    );
    await expect(
      portal.submit(owner, {
        revision: 4,
        conversationId: HR_CONVERSATION,
        version: 1,
      })
    ).rejects.toMatchObject({
      code: "INTERNAL_SERVER_ERROR",
      message: "Daten konnten nicht verarbeitet werden.",
    });
    expect(records.at(-1)?.type).toBe("rollback");
  });
});

describe("HR inbox and immutable receipt/correction response", () => {
  it("reads detached versions using both same-owner and submission-ID predicates", async () => {
    const version = hrWorkspace("finalized").conversations[0].hr!.versions[0];
    const { records } = portalDatabase([
      ...membershipRows(workspaceFixture(), { role: "hr", personId: "" }),
      [
        {
          id: "submission-a",
          version,
          status: "pending",
          submittedAt: new Date(HR_NOW),
          respondedAt: null,
          response: "",
          respondedBy: "",
        },
      ],
    ]);
    const result = await portal.hrDocument(
      actor,
      "membership-a",
      "submission-a"
    );
    expect(result.version).toEqual(version);
    expect(
      records.filter(record => record.type === "select").at(-1)?.where?.params
    ).toEqual(["submission-a", 73]);
    expect(records.some(record => record.type === "update")).toBe(false);
  });
  it("cannot read or respond to another owner's submission", async () => {
    let mock = portalDatabase([
      ...membershipRows(workspaceFixture(), { role: "hr", personId: "" }),
      [],
    ]);
    await expect(
      portal.hrDocument(actor, "membership-a", "foreign-submission")
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(writes(mock.records)).toHaveLength(0);
    mock = portalDatabase([
      ...membershipRows(workspaceFixture(), { role: "hr", personId: "" }),
      [],
    ]);
    await expect(
      portal.hrRespond(actor, {
        membershipId: "membership-a",
        submissionId: "foreign-submission",
        status: "received",
        response: "",
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(writes(mock.records)).toHaveLength(0);
  });
  it("requires a change reason and rechecks membership revocation before any HR response", async () => {
    let mock = portalDatabase();
    await expect(
      portal.hrRespond(actor, {
        membershipId: "membership-a",
        submissionId: "submission-a",
        status: "needs_changes",
        response: " ",
      })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mock.records).toHaveLength(0);
    mock = portalDatabase(
      membershipRows(workspaceFixture(), {
        role: "hr",
        personId: "",
        status: "revoked",
      })
    );
    await expect(
      portal.hrRespond(actor, {
        membershipId: "membership-a",
        submissionId: "submission-a",
        status: "received",
        response: "",
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(writes(mock.records)).toHaveLength(0);
  });
  it.each(["received", "needs_changes"] as const)(
    "persists %s with server account identity but never writes the snapshot or manager workspace",
    async status => {
      const { records } = portalDatabase([
        ...membershipRows(workspaceFixture(), { role: "hr", personId: "" }),
        [{ id: "submission-a" }],
      ]);
      expect(
        await portal.hrRespond(actor, {
          membershipId: "membership-a",
          submissionId: "submission-a",
          status,
          response: "Bitte ergänzen",
        })
      ).toEqual({ success: true });
      const update = records.find(record => record.type === "update")!;
      expect(update).toMatchObject({
        table: "teamraum_submissions",
        where: { params: ["submission-a", 73] },
        values: {
          status,
          respondedBy: actor.name,
          respondedAt: expect.any(Date),
          response: "Bitte ergänzen",
        },
      });
      expect(Object.keys(update.values as object).sort()).toEqual([
        "respondedAt",
        "respondedBy",
        "response",
        "status",
      ]);
      expect(records.filter(record => record.type === "update")).toHaveLength(
        1
      );
      const audit = records.find(record => record.table === "teamraum_audit")!;
      expect(JSON.stringify(audit.values)).not.toContain("Bitte ergänzen");
    }
  );
  it("lists only owner-scoped metadata and omits official content on manager and HR inbox lists", async () => {
    const summary = {
      id: "submission-a",
      conversationId: HR_CONVERSATION,
      version: 1,
      employeeName: "Testperson A",
      status: "pending",
      submittedAt: new Date(HR_NOW),
      respondedAt: null,
      response: "",
      respondedBy: "",
    };
    const { records } = portalDatabase([[summary]]);
    expect((await portal.submissions(owner))[0].version).toBe(1);
    expect(Object.keys(records[0].fields as object)).not.toContain("content");
    expect(records[0].where?.params).toEqual([73]);
    const mock = portalDatabase([
      ...membershipRows(workspaceFixture(), { role: "hr", personId: "" }),
      [summary],
    ]);
    expect(
      (await portal.hrInbox(actor, "membership-a")).submissions
    ).toHaveLength(1);
    expect(
      mock.records.filter(record => record.type === "select").at(-1)?.where
        ?.params
    ).toEqual([73]);
  });
});

describe("retention archive, old capability invalidation and content-free audit", () => {
  it("marks archive server-side, revokes shares atomically, preserves official snapshots, then CAS", async () => {
    const data = hrWorkspace("submitted");
    data.company = { ...defaultCompanySettings(), retentionMonths: 12 };
    data.conversations[0].completedAt = "2020-01-01T00:00:00.000Z";
    const version = structuredClone(data.conversations[0].hr!.versions[0]);
    const { records } = portalDatabase([[row(data)]]);
    const result = await portal.archive(owner, {
      revision: 4,
      conversationId: HR_CONVERSATION,
    });
    expect(result.data.conversations[0].archivedAt).toMatch(/^\d{4}-/);
    expect(result.data.conversations[0].hr!.versions[0]).toEqual(version);
    expect(records.find(record => record.type === "delete")).toMatchObject({
      table: "teamraum_shares",
      where: { params: [73, HR_CONVERSATION] },
    });
    expect(
      records.some(record => record.table === "teamraum_submissions")
    ).toBe(false);
    expect(result.revision).toBe(5);
    expect(records.at(-1)?.type).toBe("commit");
  });
  it("denies archive for recent, active, already archived, foreign or stale records without writes", async () => {
    const data = hrWorkspace("submitted");
    for (const input of [
      { revision: 3, conversationId: HR_CONVERSATION },
      { revision: 4, conversationId: HR_CONVERSATION },
      { revision: 4, conversationId: "foreign" },
    ]) {
      const { records } = portalDatabase([[row(structuredClone(data))]]);
      await expect(portal.archive(owner, input)).rejects.toBeTruthy();
      expect(writes(records)).toHaveLength(0);
    }
  });
  it("paginates 50 owner-only audit rows and never selects note, email, payload or token columns", async () => {
    const rows = Array.from({ length: 51 }, (_, i) => ({
      id: `audit-${i}`,
      at: new Date(HR_NOW),
      actorName: actor.name,
      action: "workspace.read",
      resource: "workspace",
    }));
    const { records } = portalDatabase([rows]);
    const result = await portal.audit(owner, 100);
    expect(result.items).toHaveLength(50);
    expect(result.hasMore).toBe(true);
    expect(records[0]).toMatchObject({
      limit: 51,
      offset: 100,
      where: { params: [73] },
    });
    expect(Object.keys(records[0].fields as object).sort()).toEqual([
      "action",
      "actorName",
      "at",
      "id",
      "resource",
    ]);
  });
});
