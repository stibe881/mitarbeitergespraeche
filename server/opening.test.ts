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
