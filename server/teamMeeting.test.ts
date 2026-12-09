import { describe, expect, it } from "vitest";
import {
  PROPOSALS_PER_PERSON,
  proposeTeamAgenda,
  teamMeetingsFor,
} from "./teamMeeting.logic";
import { employeeView } from "./portal.logic";
import { workspaceSchema } from "./teamraum.schema";
import { workspaceFixture } from "./teamraum.test-fixtures";
import type { TeamMeeting, Workspace } from "../shared/teamraum";

const meeting = (extra: Partial<TeamMeeting> = {}): TeamMeeting => ({
  id: "t1",
  title: "Teammeeting",
  date: "2026-12-15T09:00",
  duration: 45,
  location: "Raum Birke",
  status: "planned",
  participantIds: [],
  agenda: [
    {
      id: "a1",
      text: "Prioritäten",
      author: "manager",
      priority: "normal",
      done: false,
    },
  ],
  notes: [
    {
      id: "n1",
      text: "Beschluss für alle",
      visibility: "shared",
      tag: "feedback",
      createdAt: "2026-12-09T10:00:00.000Z",
    },
    {
      id: "n2",
      text: "GEHEIME NOTIZ der Leitung",
      visibility: "private",
      tag: "feedback",
      createdAt: "2026-12-09T10:01:00.000Z",
    },
  ],
  ...extra,
});
const setup = (extra: Partial<TeamMeeting> = {}) => {
  const ws: Workspace = workspaceFixture();
  const [first] = ws.people;
  ws.teamMeetings = [meeting({ participantIds: [first.id], ...extra })];
  return { ws, personId: first.id };
};

describe("team meetings in the workspace", () => {
  it("accepts old workspaces without meetings and valid ones with meetings", () => {
    expect(workspaceSchema.safeParse(workspaceFixture()).success).toBe(true);
    expect(workspaceSchema.safeParse(setup().ws).success).toBe(true);
  });
  it("refuses unknown participants, duplicates and unknown fields", () => {
    const bad = (change: (m: TeamMeeting) => void) => {
      const { ws } = setup();
      change(ws.teamMeetings![0]);
      return workspaceSchema.safeParse(ws).success;
    };
    expect(bad(m => (m.participantIds = ["gibt-es-nicht"]))).toBe(false);
    expect(
      bad(m => (m.participantIds = [m.participantIds[0], m.participantIds[0]]))
    ).toBe(false);
    expect(bad(m => (m.agenda[0].proposedBy = "gibt-es-nicht"))).toBe(false);
    expect(bad(m => ((m as any).extra = 1))).toBe(false);
    expect(bad(m => (m.duration = 2))).toBe(false);
  });
});

describe("team meeting template", () => {
  it("is optional and validated", () => {
    const ws = workspaceFixture();
    ws.teamMeetingTemplate = {
      description: "Rahmen",
      duration: 30,
      topics: ["A", "B"],
    };
    expect(workspaceSchema.safeParse(ws).success).toBe(true);
    for (const bad of [
      { description: "x", duration: 2, topics: [] },
      { description: "x", duration: 30, topics: ["y".repeat(501)] },
      { description: "x", duration: 30, topics: [], extra: 1 },
    ])
      expect(
        workspaceSchema.safeParse({ ...ws, teamMeetingTemplate: bad }).success
      ).toBe(false);
  });
});

describe("what a participant sees", () => {
  it("shows only meetings the person is invited to", () => {
    const { ws, personId } = setup();
    const other = ws.people.find(p => p.id !== personId)!;
    expect(teamMeetingsFor(ws, personId)).toHaveLength(1);
    expect(teamMeetingsFor(ws, other.id)).toHaveLength(0);
    expect(employeeView(ws, other.id).teamMeetings).toHaveLength(0);
  });
  it("hides private notes and everyone's names", () => {
    const { ws, personId } = setup();
    ws.teamMeetings![0].participantIds = ws.people.map(p => p.id);
    const text = JSON.stringify(employeeView(ws, personId).teamMeetings);
    expect(text).not.toContain("GEHEIME NOTIZ");
    expect(text).toContain("Beschluss für alle");
    for (const person of ws.people) expect(text).not.toContain(person.name);
    expect(text).not.toContain("participantIds");
    expect(text).not.toContain("proposedBy");
  });
  it("marks only the person's own proposals as theirs", () => {
    const { ws, personId } = setup();
    proposeTeamAgenda(ws, personId, "t1", "Mein Thema", "high");
    ws.teamMeetings![0].agenda.push({
      id: "x",
      text: "Anderes Thema",
      author: "employee",
      proposedBy: "someone-else",
      priority: "normal",
      done: false,
    });
    const items = teamMeetingsFor(ws, personId)[0].agenda;
    expect(items.find(i => i.text === "Mein Thema")?.mine).toBe(true);
    expect(items.find(i => i.text === "Anderes Thema")?.mine).toBe(false);
  });
  it("leaves archived meetings out", () => {
    const { ws, personId } = setup({ archivedAt: "2026-12-09T10:00:00.000Z" });
    expect(teamMeetingsFor(ws, personId)).toHaveLength(0);
  });
});

describe("proposing agenda points", () => {
  it("adds the point as the person's own, validated by the workspace schema", () => {
    const { ws, personId } = setup();
    proposeTeamAgenda(ws, personId, "t1", "Neues Thema", "normal");
    const added = ws.teamMeetings![0].agenda.at(-1)!;
    expect(added).toMatchObject({
      author: "employee",
      proposedBy: personId,
      text: "Neues Thema",
    });
    expect(workspaceSchema.safeParse(ws).success).toBe(true);
  });
  it("answers the same for a missing and a not invited meeting", () => {
    const { ws, personId } = setup();
    const other = ws.people.find(p => p.id !== personId)!;
    const message = (run: () => void) => {
      try {
        run();
      } catch (e) {
        return (e as Error).message;
      }
      return "no error";
    };
    const notInvited = message(() =>
      proposeTeamAgenda(ws, other.id, "t1", "x", "normal")
    );
    const missing = message(() =>
      proposeTeamAgenda(ws, personId, "nope", "x", "normal")
    );
    expect(notInvited).toBe(missing);
    expect(notInvited).not.toBe("no error");
  });
  it("is closed after the meeting and for archived meetings", () => {
    const done = setup({ status: "completed" });
    expect(() =>
      proposeTeamAgenda(done.ws, done.personId, "t1", "x", "normal")
    ).toThrow();
    const gone = setup({ archivedAt: "2026-12-09T10:00:00.000Z" });
    expect(() =>
      proposeTeamAgenda(gone.ws, gone.personId, "t1", "x", "normal")
    ).toThrow();
  });
  it("limits the proposals per person", () => {
    const { ws, personId } = setup();
    for (let i = 0; i < PROPOSALS_PER_PERSON; i++)
      proposeTeamAgenda(ws, personId, "t1", `Thema ${i}`, "normal");
    expect(() =>
      proposeTeamAgenda(ws, personId, "t1", "zu viel", "normal")
    ).toThrow();
  });
});
