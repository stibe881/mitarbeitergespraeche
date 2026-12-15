import { describe, expect, it, vi } from "vitest";
import * as portal from "./portal.store";
import { portalDatabase } from "./portal.test-db";
import { workspaceFixture } from "./teamraum.test-fixtures";
import type { Workspace } from "../shared/teamraum";
import { sanitizeSharedConversation } from "./teamraum.logic";
import { workspaceSchema } from "./teamraum.schema";

vi.mock("./db", () => ({ getDb: vi.fn() }));
const actor = {
  id: 91,
  name: "Angemeldetes Konto",
  email: "p@example.invalid",
};
const grant = {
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
};
const rows = (data: Workspace) => [
  [{ ownerId: 73 }],
  [{ data, revision: 4 }],
  [grant],
];
const SECRET = "PRIVATE-MEETING-NOTE";
const save = (conversationId: string, note = SECRET) => ({
  membershipId: "membership-a",
  conversationId,
  note,
});

describe("private meeting notes", () => {
  it("inserts a row for the caller's own conversation and audits without content", async () => {
    const { records } = portalDatabase([...rows(workspaceFixture()), []]);
    await portal.saveMeetingNote(actor, save("conversation-a"));
    const insert = records.find(
      r => r.type === "insert" && r.table === "teamraum_meeting_notes"
    )!;
    expect(insert.values).toMatchObject({
      ownerId: 73,
      personId: "person-a",
      conversationId: "conversation-a",
      note: SECRET,
    });
    expect(
      records.some(
        r => r.type === "update" && r.table === "teamraum_workspaces"
      )
    ).toBe(false);
    const audit = records.find(r => r.table === "teamraum_audit")!;
    expect(audit.values).toMatchObject({ action: "meeting.notes.save" });
    expect(JSON.stringify(audit.values)).not.toContain(SECRET);
  });
  it("updates the existing row instead of adding a second one", async () => {
    const { records } = portalDatabase([
      ...rows(workspaceFixture()),
      [{ id: "note-1" }],
    ]);
    await portal.saveMeetingNote(actor, save("conversation-a", "Neu"));
    expect(
      records.filter(
        r => r.type === "insert" && r.table === "teamraum_meeting_notes"
      )
    ).toHaveLength(0);
    expect(
      records.find(
        r => r.type === "update" && r.table === "teamraum_meeting_notes"
      )!.where?.params
    ).toContain("note-1");
  });
  it("lets a participant, whatever the access level, keep notes", async () => {
    const data = workspaceFixture();
    data.conversations[1].participants = [
      { personId: "person-a", access: "present" },
    ];
    const { records } = portalDatabase([...rows(data), []]);
    await portal.saveMeetingNote(actor, save("conversation-b"));
    expect(
      records.some(
        r => r.type === "insert" && r.table === "teamraum_meeting_notes"
      )
    ).toBe(true);
  });
  it("refuses a conversation the person has nothing to do with", async () => {
    const { records } = portalDatabase(rows(workspaceFixture()));
    await expect(
      portal.saveMeetingNote(actor, save("conversation-b"))
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(
      records.filter(r => ["insert", "update", "delete"].includes(r.type))
    ).toHaveLength(0);
  });
  it("reads only the caller's own rows", async () => {
    const { records } = portalDatabase([
      ...rows(workspaceFixture()),
      [{ conversationId: "conversation-a", note: SECRET }],
    ]);
    expect(await portal.meetingNotes(actor, "membership-a")).toEqual({
      "conversation-a": SECRET,
    });
    const select = records.find(
      r => r.type === "select" && r.table === "teamraum_meeting_notes"
    );
    expect(select?.where?.params).toEqual(
      expect.arrayContaining([73, "person-a"])
    );
  });
  it("keeps the manager's meeting note in the workspace but out of every share", () => {
    const data = workspaceFixture();
    data.conversations[0].meetingNote = SECRET;
    expect(workspaceSchema.safeParse(data).success).toBe(true);
    const shared = sanitizeSharedConversation(data, data.conversations[0].id);
    expect(JSON.stringify(shared)).not.toContain(SECRET);
  });
});
