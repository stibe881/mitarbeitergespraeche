import { describe, expect, it } from "vitest";
import {
  cleanParticipantInput,
  participationsFor,
  writableConversation,
} from "./participant.logic";
import { employeeView } from "./portal.logic";
import { workspaceSchema } from "./teamraum.schema";
import { workspaceFixture } from "./teamraum.test-fixtures";
import type { ParticipantAccess, Workspace } from "../shared/teamraum";

const setup = (access: ParticipantAccess = "write") => {
  const ws: Workspace = workspaceFixture();
  if (ws.people.length < 3)
    ws.people.push({
      ...ws.people[0],
      id: "dritte-person",
      name: "Dritte Person",
    });
  const [subject, guest, other] = ws.people;
  const conversation = ws.conversations.find(c => c.personId === subject.id)!;
  conversation.agenda = [
    {
      id: "a1",
      text: "Prioritäten",
      author: "manager",
      priority: "normal",
      done: false,
      managerNote: "GEHEIME EINSCHÄTZUNG",
    },
  ];
  conversation.notes = [
    {
      id: "n1",
      text: "GETEILTE NOTIZ",
      visibility: "shared",
      tag: "feedback",
      createdAt: "2026-12-09T10:00:00.000Z",
    },
  ];
  conversation.participants = [{ personId: guest.id, access }];
  return { ws, subject, guest, other, conversation };
};

describe("additional participants", () => {
  it("accepts valid participants and old conversations without them", () => {
    expect(workspaceSchema.safeParse(workspaceFixture()).success).toBe(true);
    expect(workspaceSchema.safeParse(setup().ws).success).toBe(true);
  });
  it("refuses the main person, unknown people, duplicates and unknown levels", () => {
    const bad = (change: (s: ReturnType<typeof setup>) => void) => {
      const s = setup();
      change(s);
      return workspaceSchema.safeParse(s.ws).success;
    };
    expect(
      bad(
        s =>
          (s.conversation.participants = [
            { personId: s.subject.id, access: "view" },
          ])
      )
    ).toBe(false);
    expect(
      bad(
        s =>
          (s.conversation.participants = [
            { personId: "gibt-es-nicht", access: "view" },
          ])
      )
    ).toBe(false);
    expect(
      bad(
        s =>
          (s.conversation.participants = [
            { personId: s.guest.id, access: "view" },
            { personId: s.guest.id, access: "write" },
          ])
      )
    ).toBe(false);
    expect(
      bad(
        s =>
          (s.conversation.participants = [
            { personId: s.guest.id, access: "admin" as ParticipantAccess },
          ])
      )
    ).toBe(false);
  });
});

describe("what a participant sees", () => {
  it("shows the appointment only to a present person, without agenda", () => {
    const { ws, guest } = setup("present");
    const [item] = participationsFor(ws, guest.id);
    expect(item.access).toBe("present");
    expect(item.agenda).toBeUndefined();
    expect(JSON.stringify(item)).not.toContain("Prioritäten");
  });
  it("shows the agenda to viewers and writers but never ratings or notes", () => {
    for (const access of ["view", "write"] as const) {
      const { ws, guest } = setup(access);
      const text = JSON.stringify(participationsFor(ws, guest.id));
      expect(text).toContain("Prioritäten");
      expect(text).not.toContain("GEHEIME EINSCHÄTZUNG");
      expect(text).not.toContain("GETEILTE NOTIZ");
    }
  });
  it("shows nothing to people who are not participants and appears in the portal view", () => {
    const { ws, guest, other } = setup();
    expect(participationsFor(ws, other.id)).toEqual([]);
    expect(employeeView(ws, guest.id).participations).toHaveLength(1);
  });
  it("hides archived conversations", () => {
    const { ws, guest, conversation } = setup();
    conversation.archivedAt = "2026-12-09T10:00:00.000Z";
    expect(participationsFor(ws, guest.id)).toEqual([]);
  });
});

describe("who may write", () => {
  it("allows writers on open conversations", () => {
    const { ws, guest, conversation } = setup("write");
    expect(writableConversation(ws, guest.id, conversation.id).id).toBe(
      conversation.id
    );
  });
  it("refuses viewers, present persons, strangers and unknown conversations", () => {
    for (const access of ["view", "present"] as const) {
      const { ws, guest, conversation } = setup(access);
      expect(() =>
        writableConversation(ws, guest.id, conversation.id)
      ).toThrow();
    }
    const { ws, other, conversation, guest } = setup("write");
    expect(() => writableConversation(ws, other.id, conversation.id)).toThrow();
    expect(() => writableConversation(ws, guest.id, "x")).toThrow();
  });
  it("refuses writing after the conversation is completed", () => {
    const { ws, guest, conversation } = setup("write");
    conversation.status = "completed";
    expect(() => writableConversation(ws, guest.id, conversation.id)).toThrow(
      /abgeschlossen/
    );
  });
  it("keeps only texts for existing agenda points", () => {
    const { conversation } = setup();
    expect(
      cleanParticipantInput(conversation, {
        items: { a1: "  Mein Beitrag ", fremd: "weg", a2: "" },
      })
    ).toEqual({ items: { a1: "Mein Beitrag" } });
  });
});
