import { beforeEach, describe, expect, it, vi } from "vitest";
import * as portal from "./portal.store";
import { portalDatabase } from "./portal.test-db";
import { workspaceFixture } from "./teamraum.test-fixtures";
import { cleanEmployeeInput, employeeView } from "./portal.logic";
import { sanitizeSharedConversation } from "./teamraum.logic";
import { agendaSchema, employeeInputSchema } from "./teamraum.schema";
import { getWorkspace } from "./teamraum.store";
import {
  MAG_SCALE,
  MAG_SECTIONS,
  MAG_TOPICS,
  currentAgendaText,
  isEmployeeOnlyTopic,
  isRatedTopic,
  magTopic,
  nextMagNumber,
  emptyEmployeeInput,
  isMagTopicId,
  magAgendaText,
  type EmployeeInput,
} from "../shared/mag";
import type { Workspace } from "../shared/teamraum";

vi.mock("./db", () => ({ getDb: vi.fn() }));
const actor = {
  id: 91,
  name: "Angemeldetes Konto",
  email: "person@example.invalid",
};
const grant = (changes: Record<string, unknown> = {}) => ({
  id: "membership-a",
  ownerId: 73,
  userId: 91,
  role: "employee",
  personId: "person-a",
  email: actor.email,
  status: "active",
  applicantName: actor.name,
  applicantEmail: actor.email,
  createdAt: new Date(),
  expiresAt: new Date(Date.now() + 604800000),
  ...changes,
});
const membershipRows = (
  data: Workspace,
  changes: Record<string, unknown> = {}
) => [[{ ownerId: 73 }], [{ data, revision: 4 }], [grant(changes)]];
const writes = (records: { type: string }[]) =>
  records.filter(item => ["insert", "update", "delete"].includes(item.type));

const MANAGER_SECRET = "MANAGER-PRIVATE-NOTE";
const EMPLOYEE_SECRET = "EMPLOYEE-PRIVATE-NOTE";

/** Conversation A with one catalogue point (5.1), one free point, and manager notes on both. */
function workspace(): Workspace {
  const data = workspaceFixture();
  data.conversations[0].agenda = [
    {
      id: "point-topic",
      text: "5.1 Fachwissen",
      author: "manager",
      priority: "normal",
      done: false,
      topic: "mag-5-1",
      managerRating: 2,
      managerNote: MANAGER_SECRET,
    },
    {
      id: "point-free",
      text: "Freies Thema",
      author: "employee",
      priority: "normal",
      done: false,
      managerNote: MANAGER_SECRET,
    },
    {
      id: "point-feedback",
      text: "9 Rückmeldung an die vorgesetzte Person",
      author: "manager",
      priority: "normal",
      done: false,
      topic: "mag-9",
    },
  ];
  return data;
}
const input = (
  items: EmployeeInput["items"] = {},
  general = { wellbeing: "", other: "" }
): EmployeeInput => ({ general, items });
beforeEach(() => vi.resetAllMocks());

describe("MAG catalogue", () => {
  it("has unique ids, readable agenda texts and criteria for every point", () => {
    const ids = MAG_TOPICS.map(item => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(MAG_TOPICS).toHaveLength(22);
    for (const item of MAG_TOPICS) {
      expect(item.criteria.length).toBeGreaterThan(0);
      expect(isMagTopicId(item.id)).toBe(true);
      expect(magAgendaText(item)).toMatch(/^\d(\.\d)? \S/);
    }
    expect(MAG_SCALE).toHaveLength(5);
  });
  it("numbers the points from 1 and keeps the stored ids", () => {
    expect(MAG_SECTIONS.map(section => section.id)).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
    ]);
    expect(magTopic("mag-5-1")?.number).toBe("1.1");
    expect(magTopic("mag-9")?.number).toBe("5");
    for (const item of MAG_TOPICS)
      expect(MAG_SECTIONS.some(section => section.id === item.section)).toBe(
        true
      );
  });
  it("updates the old number in the text of a stored agenda point, and only that", () => {
    expect(currentAgendaText("mag-5-1", "5.1 Fachwissen")).toBe(
      "1.1 Fachwissen"
    );
    expect(
      currentAgendaText("mag-9", "9 Rückmeldung an die vorgesetzte Person")
    ).toBe("5 Rückmeldung an die vorgesetzte Person");
    expect(currentAgendaText("mag-5-1", "Fachwissen vertiefen")).toBe(
      "Fachwissen vertiefen"
    );
    expect(currentAgendaText(undefined, "5.1 Fachwissen")).toBe(
      "5.1 Fachwissen"
    );
    const parsed = agendaSchema.parse({
      id: "a",
      text: "6.2 Arbeitstempo",
      author: "manager",
      priority: "normal",
      done: false,
      topic: "mag-6-2",
    });
    expect(parsed.text).toBe("2.2 Arbeitstempo");
  });
  it("accepts own points by id pattern and treats them as rated", () => {
    expect(isMagTopicId("custom-abc12345")).toBe(true);
    expect(isMagTopicId("custom-")).toBe(false);
    expect(isRatedTopic("custom-abc12345")).toBe(true);
    expect(isRatedTopic("mag-9")).toBe(false);
    expect(isEmployeeOnlyTopic("custom-abc12345")).toBe(false);
    expect(nextMagNumber("1")).toBe("1.8");
    expect(
      nextMagNumber("1", {
        custom: [
          {
            id: "custom-abc12345",
            number: "1.8",
            section: "1",
            title: "X",
            criteria: ["y"],
            rated: true,
            employeeOnly: false,
          },
        ],
        hidden: [],
      })
    ).toBe("1.9");
  });
  it("only the feedback to the manager takes a note without a scale", () => {
    expect(MAG_TOPICS.filter(item => !item.rated).map(item => item.id)).toEqual(
      ["mag-9"]
    );
  });
  it("accepts a catalogue point on the agenda and rejects unknown ones", () => {
    const base = {
      id: "a",
      text: "5.1 Fachwissen",
      author: "manager",
      priority: "normal",
      done: false,
    };
    expect(agendaSchema.safeParse({ ...base, topic: "mag-5-1" }).success).toBe(
      true
    );
    expect(agendaSchema.safeParse({ ...base, topic: "mag-99" }).success).toBe(
      false
    );
    expect(agendaSchema.safeParse({ ...base, managerRating: 6 }).success).toBe(
      false
    );
  });
});

describe("what the employee is allowed to see of the manager's assessment", () => {
  it("never carries the manager's rating or note, but keeps the catalogue point", () => {
    const data = workspace();
    for (const view of [
      sanitizeSharedConversation(data, "conversation-a"),
      employeeView(data, "person-a"),
    ]) {
      const text = JSON.stringify(view);
      expect(text).not.toContain(MANAGER_SECRET);
      expect(text).not.toContain("managerRating");
      expect(text).toContain("mag-5-1");
    }
  });
});

describe("cleaning an employee's input on the server", () => {
  const conversation = () => workspace().conversations[0];
  it("keeps notes and ratings of existing points, trimmed", () => {
    const clean = cleanEmployeeInput(
      conversation(),
      input(
        {
          "point-topic": { rating: 4, note: "  Läuft gut  " },
          "point-free": { rating: null, note: "Mein Thema" },
        },
        { wellbeing: "  Gut  ", other: "" }
      )
    );
    expect(clean.items["point-topic"]).toEqual({
      rating: 4,
      note: "Läuft gut",
    });
    expect(clean.items["point-free"]).toEqual({
      rating: null,
      note: "Mein Thema",
    });
    expect(clean.general.wellbeing).toBe("Gut");
  });
  it("drops ratings where the point has no scale and entries for unknown points", () => {
    const clean = cleanEmployeeInput(
      conversation(),
      input({
        "point-free": { rating: 5, note: "" },
        "point-feedback": { rating: 3, note: "Offen im Gespräch" },
        "not-on-the-agenda": { rating: 1, note: "Fremd" },
      })
    );
    expect(clean.items["point-free"]).toBeUndefined();
    expect(clean.items["point-feedback"]).toEqual({
      rating: null,
      note: "Offen im Gespräch",
    });
    expect(clean.items["not-on-the-agenda"]).toBeUndefined();
  });
  it("rejects out-of-range ratings and oversized text at the boundary", () => {
    const bad = (value: unknown) =>
      employeeInputSchema.safeParse(value).success;
    expect(bad(emptyEmployeeInput())).toBe(true);
    expect(bad(input({ a: { rating: 6, note: "" } }))).toBe(false);
    expect(bad(input({ a: { rating: 0, note: "" } }))).toBe(false);
    expect(bad(input({ a: { rating: null, note: "x".repeat(5001) } }))).toBe(
      false
    );
    expect(bad({ ...emptyEmployeeInput(), extra: true })).toBe(false);
  });
});

describe("saving the employee's input", () => {
  it("inserts into its own table, never touches the workspace, and audits without content", async () => {
    const { records } = portalDatabase([...membershipRows(workspace()), []]);
    expect(
      await portal.saveEmployeeInput(actor, {
        membershipId: "membership-a",
        conversationId: "conversation-a",
        data: input(
          { "point-topic": { rating: 3, note: EMPLOYEE_SECRET } },
          { wellbeing: EMPLOYEE_SECRET, other: "" }
        ),
      })
    ).toEqual({ success: true });
    const insert = records.find(
      record => record.type === "insert" && record.table !== "teamraum_audit"
    )!;
    expect(insert.table).toBe("teamraum_employee_input");
    expect(insert.values).toMatchObject({
      ownerId: 73,
      personId: "person-a",
      conversationId: "conversation-a",
    });
    expect(
      records.some(
        record =>
          record.type === "update" && record.table === "teamraum_workspaces"
      )
    ).toBe(false);
    const audit = records.find(record => record.table === "teamraum_audit")!;
    expect(audit.values).toMatchObject({
      actorUserId: 91,
      action: "employee.input",
    });
    expect(JSON.stringify(audit.values)).not.toContain(EMPLOYEE_SECRET);
    expect(records.at(-1)?.type).toBe("commit");
  });
  it("updates the existing row for the conversation instead of adding a second one", async () => {
    const { records } = portalDatabase([
      ...membershipRows(workspace()),
      [{ id: "input-1" }],
    ]);
    await portal.saveEmployeeInput(actor, {
      membershipId: "membership-a",
      conversationId: "conversation-a",
      data: input({ "point-free": { rating: null, note: "Neu" } }),
    });
    const update = records.find(
      record =>
        record.type === "update" && record.table === "teamraum_employee_input"
    )!;
    expect(update.where?.params).toContain("input-1");
    expect(
      records.filter(
        record =>
          record.type === "insert" && record.table === "teamraum_employee_input"
      )
    ).toHaveLength(0);
  });
  it("cannot write to another person's conversation", async () => {
    const { records } = portalDatabase(membershipRows(workspace()));
    await expect(
      portal.saveEmployeeInput(actor, {
        membershipId: "membership-a",
        conversationId: "conversation-b",
        data: input(),
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(writes(records)).toHaveLength(0);
  });
  it("is closed once the conversation is completed or archived", async () => {
    for (const change of [
      { status: "completed" as const },
      { archivedAt: "2026-12-01T10:00:00.000Z" },
    ]) {
      const data = workspace();
      Object.assign(data.conversations[0], change);
      const { records } = portalDatabase(membershipRows(data));
      await expect(
        portal.saveEmployeeInput(actor, {
          membershipId: "membership-a",
          conversationId: "conversation-a",
          data: input({ "point-free": { rating: null, note: "Spät" } }),
        })
      ).rejects.toBeTruthy();
      expect(writes(records)).toHaveLength(0);
    }
  });
  it.each([
    ["an HR membership", { role: "hr", personId: "" }],
    ["a revoked membership", { status: "revoked" }],
    ["somebody else's membership", { userId: 5 }],
  ])("is refused for %s", async (_label, changes) => {
    const { records } = portalDatabase(membershipRows(workspace(), changes));
    await expect(
      portal.saveEmployeeInput(actor, {
        membershipId: "membership-a",
        conversationId: "conversation-a",
        data: input(),
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(writes(records)).toHaveLength(0);
  });
});

describe("reading the employee's input", () => {
  it("is scoped to the owner and the person of the signed-in membership", async () => {
    const stored = input({ "point-topic": { rating: 4, note: "Meine Sicht" } });
    const { records } = portalDatabase([
      ...membershipRows(workspace()),
      [{ conversationId: "conversation-a", data: stored }],
    ]);
    const result = await portal.employeeInputs(actor, "membership-a");
    expect(result["conversation-a"].items["point-topic"].note).toBe(
      "Meine Sicht"
    );
    const read = records.find(
      record =>
        record.type === "select" && record.table === "teamraum_employee_input"
    )!;
    expect(read.where?.params).toEqual([73, "person-a"]);
  });
  it("is refused for an HR membership", async () => {
    portalDatabase([
      ...membershipRows(workspace(), { role: "hr", personId: "" }),
    ]);
    await expect(
      portal.employeeInputs(actor, "membership-a")
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("the manager's side", () => {
  it("loads the workspace without ever querying the employee input table", async () => {
    const { records } = portalDatabase([[{ data: workspace(), revision: 4 }]]);
    const loaded = await getWorkspace(73, "Führung");
    expect(JSON.stringify(loaded)).not.toContain(EMPLOYEE_SECRET);
    const tables = records
      .filter(record => record.type === "select")
      .map(record => record.table);
    expect(tables).not.toContain("teamraum_employee_input");
  });
  it("exposes no router procedure that reads the table apart from the employee's own", async () => {
    const { appRouter } = await import("./routers");
    const names = Object.keys(
      (appRouter as unknown as { _def: { procedures: object } })._def.procedures
    ).filter(name => /input/i.test(name));
    // Additional participants write into their own table; the manager is meant to read that one.
    expect(names.filter(name => !/participant/i.test(name)).sort()).toEqual([
      "portal.employeeInputSave",
      "portal.employeeInputs",
    ]);
    expect(names.filter(name => /participant/i.test(name)).sort()).toEqual([
      "conversations.participantInputs",
      "portal.participantInputSave",
      "portal.participantInputs",
    ]);
  });
});
