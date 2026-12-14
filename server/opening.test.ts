import { describe, expect, it } from "vitest";
import { initialHr } from "../shared/hr";
import { hrContentSchema } from "../shared/hrSchema";
import { OPENING_MAX_LENGTH } from "../shared/teamraum";
import { hrDocumentSections } from "../client/src/teamraum/HrDocument";
import { conversationSchema } from "./teamraum.schema";
import { sanitizeSharedConversation, sanitizeSharedHr } from "./teamraum.logic";
import { workspaceFixture } from "./teamraum.test-fixtures";
import { completeHrContent } from "./hr.test-fixtures";

const opening = "Dank für das Jahr. Heute: Rückblick und Ziele.";

describe("opening of a conversation (Einstieg)", () => {
  it("is stored with the conversation and limited in length", () => {
    const conversation = workspaceFixture().conversations[0];
    expect(
      conversationSchema.safeParse({ ...conversation, opening }).success
    ).toBe(true);
    expect(
      conversationSchema.safeParse({
        ...conversation,
        opening: "x".repeat(OPENING_MAX_LENGTH + 1),
      }).success
    ).toBe(false);
  });

  it("never reaches the employee or other participants through sharing", () => {
    const workspace = workspaceFixture();
    workspace.conversations[0].opening = opening;
    const shared = sanitizeSharedConversation(
      workspace,
      workspace.conversations[0].id
    );
    expect(shared.conversation).not.toHaveProperty("opening");
    expect(JSON.stringify(shared)).not.toContain(opening);
  });

  it("keeps the check-in (energy, workload, blocker) private as well", () => {
    const workspace = workspaceFixture();
    Object.assign(workspace.conversations[0], {
      energy: 2,
      workload: "Viel zu tun",
      blocker: "Fehlender Zugang zum System",
    });
    const shared = sanitizeSharedConversation(
      workspace,
      workspace.conversations[0].id
    );
    expect(shared.conversation).not.toHaveProperty("energy");
    expect(shared.conversation).not.toHaveProperty("workload");
    expect(shared.conversation).not.toHaveProperty("blocker");
    expect(JSON.stringify(shared)).not.toContain("Fehlender Zugang");
  });

  it("is prefilled into a new HR record", () => {
    const workspace = workspaceFixture();
    const conversation = workspace.conversations[0];
    conversation.opening = `  ${opening}  `;
    expect(initialHr(workspace, conversation, "Leitung").draft.opening).toBe(
      opening
    );
    conversation.opening = "   ";
    expect(
      initialHr(workspace, conversation, "Leitung").draft
    ).not.toHaveProperty("opening");
  });

  it("is part of the HR record, also in the reviewed copy", () => {
    const content = { ...completeHrContent(), opening };
    expect(hrContentSchema.safeParse(content).success).toBe(true);
    expect(hrDocumentSections(content)[0]).toEqual(["Einstieg", opening]);
    const withTopics = {
      ...content,
      topics: [{ id: "p0", title: "A", text: "Ergebnis" }],
    };
    expect(hrDocumentSections(withTopics)[0]).toEqual(["Einstieg", opening]);
    const workspace = workspaceFixture();
    const record = initialHr(workspace, workspace.conversations[0], "Leitung");
    record.status = "review";
    record.draft = content;
    expect(sanitizeSharedHr(record)?.draft.opening).toBe(opening);
  });

  it("leaves records without an opening unchanged", () => {
    const content = completeHrContent();
    expect(hrDocumentSections(content).map(([title]) => title)).not.toContain(
      "Einstieg"
    );
  });
});

describe("notes under the two intro questions", () => {
  const feeling = "Fühlt sich gut eingearbeitet.";
  const formative = "Das neue Projekt, viel gelernt.";

  it("are stored with the conversation and limited in length", () => {
    const conversation = workspaceFixture().conversations[0];
    expect(
      conversationSchema.safeParse({
        ...conversation,
        introNotes: { feeling, formative },
      }).success
    ).toBe(true);
    expect(
      conversationSchema.safeParse({
        ...conversation,
        introNotes: { feeling: "x".repeat(OPENING_MAX_LENGTH + 1) },
      }).success
    ).toBe(false);
    expect(
      conversationSchema.safeParse({
        ...conversation,
        introNotes: { other: "x" },
      }).success
    ).toBe(false);
  });

  it("never reach the employee or other participants through sharing", () => {
    const workspace = workspaceFixture();
    workspace.conversations[0].introNotes = { feeling, formative };
    const shared = sanitizeSharedConversation(
      workspace,
      workspace.conversations[0].id
    );
    expect(shared.conversation).not.toHaveProperty("introNotes");
    expect(JSON.stringify(shared)).not.toContain(feeling);
    expect(JSON.stringify(shared)).not.toContain(formative);
  });

  it("are added to the prefilled HR Einstieg together with the question", () => {
    const workspace = workspaceFixture();
    const conversation = workspace.conversations[0];
    conversation.opening = opening;
    conversation.introNotes = { feeling, formative: "  " };
    const text = initialHr(workspace, conversation, "Leitung").draft.opening!;
    expect(text.startsWith(opening)).toBe(true);
    expect(text).toContain(
      `Wie geht es mir in meiner Aufgabe im SONNENBERG?\n${feeling}`
    );
    expect(text).not.toContain("prägend");
    expect(text.length).toBeLessThanOrEqual(OPENING_MAX_LENGTH);
  });

  it("alone fill the HR Einstieg when there is no own opening", () => {
    const workspace = workspaceFixture();
    const conversation = workspace.conversations[0];
    delete conversation.opening;
    conversation.introNotes = { formative };
    expect(
      initialHr(workspace, conversation, "Leitung").draft.opening
    ).toContain(formative);
    conversation.introNotes = {};
    expect(
      initialHr(workspace, conversation, "Leitung").draft
    ).not.toHaveProperty("opening");
  });
});
