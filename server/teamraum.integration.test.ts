import { describe, expect, it } from "vitest";
import { workspaceSchema } from "./teamraum.schema";
import { emptyWorkspace } from "../client/src/teamraum/seed";
import { createDemo } from "./teamraum.demo-fixture";
import type { Conversation, Workspace } from "../shared/teamraum";

describe("Teamraum frontend/backend data contract", () => {
  it("accepts the complete interactive demo with all entity references", () => {
    const data = createDemo();
    expect(workspaceSchema.safeParse(data).success).toBe(true);
    expect(data.people).toHaveLength(8);
    expect(
      data.conversations.filter((c: Conversation) => c.status === "planned")
    ).toHaveLength(6);
  });

  it("accepts an empty personal workspace with the four editable templates", () => {
    const data = emptyWorkspace();
    expect(workspaceSchema.safeParse(data).success).toBe(true);
    expect(data.people).toHaveLength(0);
    expect(data.templates).toHaveLength(4);
  });

  it("preserves local planning time, preparation deadline, notes and completion", () => {
    const data: Workspace = emptyWorkspace();
    data.people.push({
      id: "employee",
      name: "Testperson",
      role: "Design",
      email: "",
      initials: "TP",
      color: "sage",
      focus: "",
      lastMeeting: null,
    });
    const conversation: Conversation = {
      id: "meeting",
      personId: "employee",
      title: "Weekly 1-on-1",
      type: "Weekly 1-on-1",
      date: "2026-12-08T14:30",
      duration: 30,
      location: "Birke",
      status: "planned",
      preparationDeadline: "2026-12-07T16:00",
      agenda: [],
      notes: [],
    };
    data.conversations.push(conversation);
    expect(workspaceSchema.safeParse(data).success).toBe(true);
    conversation.status = "active";
    conversation.agenda.push({
      id: "agenda",
      text: "Was brauchst du von mir?",
      author: "manager",
      priority: "high",
      done: false,
    });
    conversation.notes.push({
      id: "private",
      text: "Nur für mich.",
      visibility: "private",
      tag: "hr",
      createdAt: new Date().toISOString(),
    });
    data.actions.push({
      id: "action",
      personId: "employee",
      conversationId: "meeting",
      title: "Nächsten Schritt abstimmen",
      owner: "employee",
      due: "2026-12-10",
      done: false,
    });
    expect(workspaceSchema.safeParse(data).success).toBe(true);
    conversation.status = "completed";
    conversation.completedAt = new Date().toISOString();
    data.people[0].lastMeeting = conversation.date.slice(0, 10);
    expect(workspaceSchema.safeParse(data).success).toBe(true);
  });

  it.each([
    "2026-12-08T24:00",
    "2026-12-08T12:60",
    "2026-02-30T12:30",
    "not-a-date",
  ])("rejects invalid conversation datetime %s", value => {
    const data = createDemo();
    data.conversations[0].date = value;
    expect(workspaceSchema.safeParse(data).success).toBe(false);
  });

  it("accepts ISO timestamps from persisted/imported scheduled conversations", () => {
    const data = createDemo();
    data.conversations[0].date = "2026-12-08T14:30:00+01:00";
    expect(workspaceSchema.safeParse(data).success).toBe(true);
  });

  it("requires a real conversation for every action, never an empty foreign key", () => {
    const data = createDemo();
    data.actions[0].conversationId = "";
    expect(workspaceSchema.safeParse(data).success).toBe(false);
  });
});
