import { beforeEach, describe, expect, it, vi } from "vitest";
import { portalDatabase } from "./portal.test-db";
import { workspaceFixture } from "./teamraum.test-fixtures";
import { cleanEmployeeInput } from "./portal.logic";
import { employeeInputSchema } from "./teamraum.schema";
import { employeeIntroFor } from "./teamraum.store";
import { emptyEmployeeInput, type EmployeeInput } from "../shared/mag";
import type { Workspace } from "../shared/teamraum";

vi.mock("./db", () => ({ getDb: vi.fn() }));

const SECRET_OTHER = "PRIVATER-ANDERER-TEXT";
const SECRET_NOTE = "PRIVATE-PUNKT-NOTIZ";
const storedInput = (): EmployeeInput => ({
  general: { wellbeing: "ALTE-PRIVATE-NOTIZ", other: SECRET_OTHER },
  intro: { feeling: "Mir geht es gut.", formative: "Der Wechsel ins Team." },
  items: { a1: { rating: 3, note: SECRET_NOTE } },
});
const withStatus = (status: "planned" | "active" | "completed"): Workspace => {
  const data = workspaceFixture();
  data.conversations[0].status = status;
  return data;
};
const idOf = (data: Workspace) => data.conversations[0].id;

beforeEach(() => vi.clearAllMocks());

describe("the employee's Einstieg in the stored input", () => {
  it("still accepts input written before the Einstieg existed", () => {
    expect(employeeInputSchema.safeParse(emptyEmployeeInput()).success).toBe(
      true
    );
  });
  it("accepts the two answers and refuses unknown fields", () => {
    expect(employeeInputSchema.safeParse(storedInput()).success).toBe(true);
    const bad = {
      ...storedInput(),
      intro: { feeling: "a", formative: "b", extra: "c" },
    };
    expect(employeeInputSchema.safeParse(bad).success).toBe(false);
  });
  it("trims the answers and leaves them out when both are empty", () => {
    const data = workspaceFixture();
    const conversation = data.conversations[0];
    const input = {
      ...emptyEmployeeInput(),
      intro: { feeling: "  gut  ", formative: " Jahr " },
    };
    expect(cleanEmployeeInput(conversation, input).intro).toEqual({
      feeling: "gut",
      formative: "Jahr",
    });
    const empty = {
      ...emptyEmployeeInput(),
      intro: { feeling: " ", formative: "" },
    };
    expect(cleanEmployeeInput(conversation, empty).intro).toBeUndefined();
  });
});

describe("what the manager gets of the Einstieg", () => {
  it("releases nothing while the conversation is planned, without reading the input", async () => {
    const data = withStatus("planned");
    const { records } = portalDatabase([[{ data }]]);
    const result = await employeeIntroFor(73, idOf(data));
    expect(result).toEqual({ released: false, intro: null });
    expect(
      records.filter(r => r.type === "select").map(r => r.table)
    ).not.toContain("teamraum_employee_input");
  });
  it.each(["active", "completed"] as const)(
    "releases only the two answers once the conversation is %s",
    async status => {
      const data = withStatus(status);
      portalDatabase([[{ data }], [{ data: storedInput() }]]);
      const result = await employeeIntroFor(73, idOf(data));
      expect(result).toEqual({
        released: true,
        intro: {
          feeling: "Mir geht es gut.",
          formative: "Der Wechsel ins Team.",
        },
      });
      const text = JSON.stringify(result);
      expect(text).not.toContain(SECRET_OTHER);
      expect(text).not.toContain(SECRET_NOTE);
      expect(text).not.toContain("ALTE-PRIVATE-NOTIZ");
    }
  );
  it("returns an empty Einstieg when the employee wrote nothing yet", async () => {
    const data = withStatus("active");
    portalDatabase([[{ data }], []]);
    expect(await employeeIntroFor(73, idOf(data))).toEqual({
      released: true,
      intro: null,
    });
  });
  it("releases nothing for unknown or archived conversations", async () => {
    const data = withStatus("active");
    portalDatabase([[{ data }]]);
    expect((await employeeIntroFor(73, "gibt-es-nicht")).released).toBe(false);
    data.conversations[0].archivedAt = "2026-01-01T00:00:00.000Z";
    portalDatabase([[{ data }]]);
    expect((await employeeIntroFor(73, idOf(data))).released).toBe(false);
  });
});
