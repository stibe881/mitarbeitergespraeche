import { describe, expect, it, vi } from "vitest";
import * as portal from "./portal.store";
import { portalDatabase } from "./portal.test-db";
import { workspaceFixture } from "./teamraum.test-fixtures";

vi.mock("./db", () => ({ getDb: vi.fn() }));
const actor = { id: 91, name: "Konto", email: "p@example.invalid" };
const empty = () => {
  const data = workspaceFixture();
  data.people = [];
  data.conversations = [];
  data.actions = [];
  data.teamMeetings = [];
  return data;
};

describe("who belongs only in «Mein Bereich»", () => {
  it("is an employee without a team of their own", async () => {
    portalDatabase([[{ id: "m1" }], [{ data: empty() }]]);
    expect(await portal.landing(actor)).toEqual({ employeeOnly: true });
  });
  it("is also true when no workspace exists yet", async () => {
    portalDatabase([[{ id: "m1" }], []]);
    expect(await portal.landing(actor)).toEqual({ employeeOnly: true });
  });
  it("keeps the workspace for anyone who has people or conversations", async () => {
    portalDatabase([[{ id: "m1" }], [{ data: workspaceFixture() }]]);
    expect(await portal.landing(actor)).toEqual({ employeeOnly: false });
  });
  it("keeps the workspace for an account without an employee access", async () => {
    portalDatabase([[]]);
    expect(await portal.landing(actor)).toEqual({ employeeOnly: false });
  });
});
