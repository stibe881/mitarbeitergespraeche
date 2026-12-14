import { describe, expect, it } from "vitest";
import { preparationOf } from "../shared/preparation";
import { conversationSchema } from "./teamraum.schema";
import { workspaceFixture } from "./teamraum.test-fixtures";
import type { Conversation } from "../shared/teamraum";

const base = (): Conversation => ({
  ...workspaceFixture().conversations[0],
  preparationDeadline: undefined,
});
const point = (extra: Partial<Conversation["agenda"][number]> = {}) => ({
  id: crypto.randomUUID(),
  text: "Punkt",
  author: "manager" as const,
  priority: "normal" as const,
  done: false,
  ...extra,
});
const NOW = Date.parse("2026-12-10T08:00:00Z");

describe("preparation status of a planned conversation", () => {
  it("is not prepared just because the agenda is full", () => {
    const c = base();
    c.agenda = [point(), point(), point(), point()];
    const result = preparationOf(c, NOW);
    expect(result.prepared).toBe(false);
    expect(result.label).toBe("In Vorbereitung");
    expect(result.tone).toBe("amber");
  });
  it("follows the manager's explicit confirmation", () => {
    const c = { ...base(), preparedAt: "2026-12-09T10:00:00.000Z" };
    expect(preparationOf(c, NOW)).toMatchObject({
      prepared: true,
      label: "Bereit fürs Gespräch",
      tone: "sage",
      overdue: false,
    });
  });
  it("turns overdue after the deadline, but never once prepared", () => {
    const late = { ...base(), preparationDeadline: "2026-12-09" };
    expect(preparationOf(late, NOW)).toMatchObject({
      overdue: true,
      tone: "rose",
      label: "Vorbereitung überfällig",
    });
    expect(
      preparationOf({ ...late, preparedAt: "2026-12-09T10:00:00.000Z" }, NOW)
        .overdue
    ).toBe(false);
    expect(
      preparationOf({ ...base(), preparationDeadline: "2026-12-31" }, NOW)
        .overdue
    ).toBe(false);
  });
  it("counts the manager's own MAG assessments, without the employee-only feedback point", () => {
    const c = base();
    c.agenda = [
      point({ topic: "mag-5-1", managerRating: 3 }),
      point({ topic: "mag-5-4", managerNote: "  " }),
      point({ topic: "mag-9", managerNote: "Offen" }),
      point({ author: "employee" }),
    ];
    expect(preparationOf(c, NOW).hints).toEqual([
      "Eigene MAG-Einschätzung 1 von 2",
      "1 Thema von der Mitarbeitenden Person",
    ]);
  });
  it("is accepted by the schema, and rejects a malformed time", () => {
    const ok = { ...base(), preparedAt: "2026-12-09T10:00:00.000Z" };
    expect(conversationSchema.safeParse(ok).success).toBe(true);
    expect(
      conversationSchema.safeParse({ ...ok, preparedAt: "gestern" }).success
    ).toBe(false);
  });
});

describe("readiness of a conversation with MAG points", () => {
  const mag = () => {
    const c = base();
    c.agenda = [
      point({ topic: "mag-5-1", managerRating: 3 }),
      point({ topic: "mag-5-4" }),
      point({ author: "employee" }),
    ];
    return c;
  };
  it("is in preparation while an own assessment is missing, even when confirmed", () => {
    const c = { ...mag(), preparedAt: "2026-12-09T10:00:00.000Z" };
    expect(preparationOf(c, NOW)).toMatchObject({
      prepared: false,
      byAssessment: true,
      assessment: "open",
      label: "In Vorbereitung",
      tone: "amber",
    });
  });
  it("is ready once every MAG point carries an own assessment", () => {
    const c = mag();
    c.agenda[1] = { ...c.agenda[1], managerNote: "Gut unterwegs" };
    expect(preparationOf(c, NOW)).toMatchObject({
      prepared: true,
      assessment: "ok",
      label: "Bereit fürs Gespräch",
      tone: "sage",
      overdue: false,
    });
  });
  it("still turns overdue after the deadline while assessments are missing", () => {
    const c = { ...mag(), preparationDeadline: "2026-12-09" };
    expect(preparationOf(c, NOW)).toMatchObject({
      overdue: true,
      label: "Vorbereitung überfällig",
    });
  });
});
