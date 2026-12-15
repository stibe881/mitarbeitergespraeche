import { describe, expect, it } from "vitest";
import {
  hrMissingFields,
  hrTopicText,
  initialHr,
  syncHrTopics,
  withEmployeeFeedback,
  type HrTopic,
} from "../shared/hr";
import { isEmployeeOnlyTopic } from "../shared/mag";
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

describe("feedback to the manager (MAG 9) is the employee's alone", () => {
  const points = [
    { ...agenda("5.1 Fachwissen")[0], id: "a", topic: "mag-5-1" },
    { ...agenda("9 Rückmeldung")[0], id: "b", topic: "mag-9" },
  ];
  const content = (topics: HrTopic[]) => ({
    ...completeHrContent(),
    employeeName: "Mia Muster",
    topics,
  });

  it("marks only MAG 9 as employee-only", () => {
    expect(isEmployeeOnlyTopic("mag-9")).toBe(true);
    expect(isEmployeeOnlyTopic("mag-5-1")).toBe(false);
    expect(isEmployeeOnlyTopic(undefined)).toBe(false);
  });
  it("takes the employee's note for MAG 9 and nothing for other points", () => {
    const result = withEmployeeFeedback(content(syncHrTopics(points)), points, {
      a: { note: "privat" },
      b: { note: "  Danke für die Unterstützung  " },
    });
    expect(result.topics).toEqual([
      { id: "a", title: "5.1 Fachwissen", text: "" },
      {
        id: "b",
        title: "9 Rückmeldung",
        text: "",
        employeeText: "Danke für die Unterstützung",
      },
    ]);
  });
  it("takes a remark on an ordinary point only when the employee shared it", () => {
    const base = content(syncHrTopics(points));
    const shared = withEmployeeFeedback(base, points, {
      a: { note: " Möchte Datenanalyse vertiefen ", shared: true },
    });
    expect(shared.topics![0]).toEqual({
      id: "a",
      title: "5.1 Fachwissen",
      text: "",
      employeeText: "Möchte Datenanalyse vertiefen",
      employeeShared: true,
    });
    const unshared = withEmployeeFeedback(base, points, {
      a: { note: "Bleibt privat", shared: false },
    });
    expect(JSON.stringify(unshared)).not.toContain("Bleibt privat");
    const noText = withEmployeeFeedback(base, points, {
      a: { note: "  ", shared: true },
    });
    expect(noText.topics![0]).not.toHaveProperty("employeeText");
  });
  it("withdraws a remark again when the employee stops sharing it", () => {
    const withRemark = withEmployeeFeedback(
      content(syncHrTopics(points)),
      points,
      { a: { note: "Teilen", shared: true } }
    );
    const synced = syncHrTopics(points, withRemark.topics);
    expect(synced[0].employeeShared).toBe(true);
    const later = withEmployeeFeedback(
      { ...withRemark, topics: synced },
      points,
      { a: { note: "Teilen", shared: false } }
    );
    expect(later.topics![0]).not.toHaveProperty("employeeText");
    expect(later.topics![0]).not.toHaveProperty("employeeShared");
  });
  it("ignores remarks on points that are no longer on the agenda", () => {
    const result = withEmployeeFeedback(content(syncHrTopics(points)), points, {
      gone: { note: "Weg", shared: true },
    });
    expect(JSON.stringify(result)).not.toContain("Weg");
  });
  it("labels a shared remark differently from the feedback point", () => {
    const remark = hrTopicText(
      {
        id: "a",
        title: "A",
        text: "Besprochen",
        employeeText: "Mein Anliegen",
        employeeShared: true,
      },
      "Erwin Mitarbeiter"
    );
    expect(remark).toBe(
      "Bemerkung von Erwin Mitarbeiter:\nMein Anliegen\n\nBesprochen"
    );
    expect(
      hrTopicText(
        { id: "b", title: "B", text: "", employeeText: "Danke" },
        "Erwin Mitarbeiter"
      )
    ).toContain("Rückmeldung von Erwin Mitarbeiter:");
  });
  it("replaces text the manager tried to put there", () => {
    const forged = content([
      { id: "a", title: "A", text: "", employeeText: "erfunden" },
      { id: "b", title: "B", text: "Besprochen", employeeText: "erfunden" },
    ]);
    expect(withEmployeeFeedback(forged, points, {}).topics).toEqual([
      { id: "a", title: "A", text: "" },
      { id: "b", title: "B", text: "Besprochen" },
    ]);
  });
  it("keeps the employee's text when the editor syncs the agenda", () => {
    const written = [
      { id: "b", title: "9", text: "", employeeText: "Feedback" },
    ];
    expect(syncHrTopics(points, written)[1].employeeText).toBe("Feedback");
  });
  it("shows the feedback in the record for everyone, before the result", () => {
    const record = content([
      {
        id: "b",
        title: "9 Rückmeldung",
        text: "Wir treffen uns monatlich.",
        employeeText: "Mehr Zeit für Rückmeldungen",
      },
    ]);
    expect(hrDocumentSections(record)).toContainEqual([
      "9 Rückmeldung",
      "Rückmeldung von Mia Muster:\nMehr Zeit für Rückmeldungen\n\nWir treffen uns monatlich.",
    ]);
    expect(hrContentSchema.safeParse(record).success).toBe(true);
  });
});
