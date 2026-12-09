import { describe, expect, it } from "vitest";
import { hrMissingFields, initialHr, syncHrTopics } from "../shared/hr";
import { hrContentSchema } from "../shared/hrSchema";
import { hrDocumentSections } from "../client/src/teamraum/HrDocument";
import { workspaceFixture } from "./teamraum.test-fixtures";
import { completeHrContent } from "./hr.test-fixtures";

const agenda = (...texts: string[]) =>
  texts.map((text, i) => ({
    id: `p${i}`,
    text,
    author: "manager" as const,
    priority: "normal" as const,
    done: false,
  }));

describe("HR protocol follows the agenda", () => {
  it("creates one field per agenda point, in agenda order", () => {
    expect(syncHrTopics(agenda("A", "B"))).toEqual([
      { id: "p0", title: "A", text: "" },
      { id: "p1", title: "B", text: "" },
    ]);
  });
  it("keeps written text, follows renamed titles and drops empty orphans", () => {
    const written = [
      { id: "p0", title: "alt", text: "Ergebnis A" },
      { id: "gone", title: "weg", text: "" },
    ];
    expect(syncHrTopics(agenda("A neu", "B"), written)).toEqual([
      { id: "p0", title: "A neu", text: "Ergebnis A" },
      { id: "p1", title: "B", text: "" },
    ]);
  });
  it("keeps text of removed points instead of losing it", () => {
    const written = [{ id: "gone", title: "weg", text: "wichtig" }];
    expect(syncHrTopics(agenda("A"), written).map(t => t.id)).toEqual([
      "p0",
      "gone",
    ]);
  });
  it("starts a new record with the agenda points", () => {
    const workspace = workspaceFixture();
    const conversation = workspace.conversations[0];
    conversation.agenda = agenda("A", "B");
    const record = initialHr(workspace, conversation, "Leitung");
    expect(record.draft.topics?.map(t => t.title)).toEqual(["A", "B"]);
  });
  it("does not demand the summary when points carry the result", () => {
    const content = { ...completeHrContent(), summary: "" };
    expect(hrMissingFields(content).includes("Gesprächsergebnisse")).toBe(true);
    content.topics = [{ id: "p0", title: "A", text: "Ergebnis" }];
    expect(hrMissingFields(content).includes("Gesprächsergebnisse")).toBe(
      false
    );
  });
  it("validates topics and refuses duplicate ids or unknown fields", () => {
    const content = completeHrContent();
    const topic = { id: "p0", title: "A", text: "x" };
    expect(
      hrContentSchema.safeParse({ ...content, topics: [topic] }).success
    ).toBe(true);
    expect(hrContentSchema.safeParse(content).success).toBe(true);
    expect(
      hrContentSchema.safeParse({ ...content, topics: [topic, topic] }).success
    ).toBe(false);
    expect(
      hrContentSchema.safeParse({
        ...content,
        topics: [{ ...topic, rating: 3 }],
      }).success
    ).toBe(false);
    expect(
      hrContentSchema.safeParse({
        ...content,
        topics: [{ ...topic, text: "x".repeat(10_001) }],
      }).success
    ).toBe(false);
  });
  it("prints the points in the official document", () => {
    const content = {
      ...completeHrContent(),
      topics: [{ id: "p0", title: "Zusammenarbeit", text: "Läuft gut." }],
    };
    const text = JSON.stringify(hrDocumentSections(content));
    expect(text).toContain("Zusammenarbeit");
    expect(text).toContain("Läuft gut.");
  });
});
