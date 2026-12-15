import { describe, expect, it } from "vitest";
import { workspaceFixture } from "./teamraum.test-fixtures";
import { workspaceSchema } from "./teamraum.schema";
import { sanitizeSharedConversation } from "./teamraum.logic";
import { cleanEmployeeInput } from "./portal.logic";
import { magTopicsOf, nextMagNumber, type MagTopic } from "../shared/mag";

const own = (changes: Partial<MagTopic> = {}): MagTopic => ({
  id: "custom-abc12345",
  number: "1.8",
  section: "1",
  title: "Eigener Punkt",
  criteria: ["Erstes Kriterium", "Zweites Kriterium"],
  rated: true,
  employeeOnly: false,
  ...changes,
});
const agendaItem = (topic: string) => ({
  id: "point-own",
  text: "1.8 Eigener Punkt",
  author: "manager" as const,
  priority: "normal" as const,
  done: false,
  topic,
});

describe("the workspace's own MAG points", () => {
  it("are valid in the workspace and ordered into their section", () => {
    const data = workspaceFixture();
    data.magTemplate = { custom: [own()], hidden: ["mag-5-1"] };
    expect(workspaceSchema.safeParse(data).success).toBe(true);
    const numbers = magTopicsOf(data.magTemplate)
      .filter(item => item.section === "1")
      .map(item => item.number);
    expect(numbers.at(-1)).toBe("1.8");
    expect(nextMagNumber("1", data.magTemplate)).toBe("1.9");
  });
  it("are refused when malformed", () => {
    for (const bad of [
      own({ id: "mag-5-1" }),
      own({ section: "5", number: "5.1" }),
      own({ number: "2.1" }),
      own({ criteria: [] }),
      own({ criteria: Array(9).fill("x") }),
      own({ title: " " }),
      own({ employeeOnly: true }),
      own({ rated: false }),
    ]) {
      const data = workspaceFixture();
      data.magTemplate = { custom: [bad], hidden: [] };
      expect(workspaceSchema.safeParse(data).success).toBe(false);
    }
  });
  it("go to the employee with the conversation, but only those on its agenda", () => {
    const data = workspaceFixture();
    data.magTemplate = {
      custom: [own(), own({ id: "custom-unused99", number: "1.9" })],
      hidden: [],
    };
    data.conversations[0].agenda = [agendaItem("custom-abc12345")];
    const shared = sanitizeSharedConversation(data, data.conversations[0].id);
    expect(shared.magCustom?.map(item => item.id)).toEqual(["custom-abc12345"]);
    data.conversations[0].agenda = [];
    expect(
      sanitizeSharedConversation(data, data.conversations[0].id).magCustom
    ).toBeUndefined();
  });
  it("take a rating from the employee like the standard points", () => {
    const data = workspaceFixture();
    data.conversations[0].agenda = [agendaItem("custom-abc12345")];
    const clean = cleanEmployeeInput(data.conversations[0], {
      general: { wellbeing: "", other: "" },
      items: { "point-own": { rating: 4, note: "" } },
    });
    expect(clean.items["point-own"].rating).toBe(4);
  });
});
