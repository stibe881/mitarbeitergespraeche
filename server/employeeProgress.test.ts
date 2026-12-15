import { describe, expect, it } from "vitest";
import {
  employeeProgress,
  emptyEmployeeInput,
  type EmployeeInput,
} from "../shared/mag";

const agenda = [
  { id: "a", topic: "mag-5-1" },
  { id: "b", topic: "mag-9" },
  { id: "c" },
];
const input = (changes: Partial<EmployeeInput> = {}): EmployeeInput => ({
  ...emptyEmployeeInput(),
  ...changes,
});
const intro = { feeling: "gut", formative: "viel" };

describe("employeeProgress", () => {
  it("is none without any input or with only empty fields", () => {
    expect(employeeProgress(agenda, undefined)).toBe("none");
    expect(employeeProgress(agenda, input())).toBe("none");
  });
  it("is started once anything is written", () => {
    expect(
      employeeProgress(
        agenda,
        input({ intro: { feeling: "gut", formative: "" } })
      )
    ).toBe("started");
    expect(
      employeeProgress(agenda, input({ items: { a: { rating: 3, note: "" } } }))
    ).toBe("started");
  });
  it("is complete only with both Einstieg answers and every rated point rated", () => {
    expect(
      employeeProgress(
        agenda,
        input({ intro, items: { a: { rating: 4, note: "" } } })
      )
    ).toBe("complete");
    expect(employeeProgress(agenda, input({ intro }))).toBe("started");
    expect(
      employeeProgress(
        agenda,
        input({
          intro: { feeling: "gut", formative: " " },
          items: { a: { rating: 4, note: "" } },
        })
      )
    ).toBe("started");
  });
  it("does not require the feedback point or the free text", () => {
    expect(
      employeeProgress([{ id: "b", topic: "mag-9" }], input({ intro }))
    ).toBe("complete");
  });
});
