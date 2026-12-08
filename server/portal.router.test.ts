import { beforeEach, describe, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import * as store from "./portal.store";
import type { TrpcContext } from "./_core/context";
import { hrWorkspace, reviewInput } from "./hr.test-fixtures";
vi.mock("./portal.store", () => ({
  access: vi.fn(),
  invitations: vi.fn(),
  invite: vi.fn(),
  accept: vi.fn(),
  activate: vi.fn(),
  revoke: vi.fn(),
  employee: vi.fn(),
  employeeAgenda: vi.fn(),
  employeeReview: vi.fn(),
  updateEmployeeAction: vi.fn(),
  submissions: vi.fn(),
  submit: vi.fn(),
  hrInbox: vi.fn(),
  hrDocument: vi.fn(),
  hrRespond: vi.fn(),
  audit: vi.fn(),
  archive: vi.fn(),
}));
function context(
  id: number | null,
  role: "user" | "admin" = "user"
): TrpcContext {
  return {
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
    user:
      id === null
        ? null
        : {
            id,
            name: "Signed Account",
            email: "signed@example.invalid",
            openId: `signed-${id}`,
            role,
            loginMethod: "microsoft",
            createdAt: new Date(),
            updatedAt: new Date(),
            lastSignedIn: new Date(),
          },
  };
}
const review = reviewInput(hrWorkspace("review"));
const token = "a".repeat(43);
beforeEach(() => vi.resetAllMocks());

describe("portalRouter mounted on appRouter with genuine protectedProcedure", () => {
  it("requires real authentication on every portal endpoint before DB/service access", async () => {
    const c = appRouter.createCaller(context(null)).portal;
    const operations = [
      c.access(),
      c.invitations(),
      c.invite({ role: "hr", email: "hr@example.invalid" }),
      c.accept({ token }),
      c.activate({ id: "grant" }),
      c.revoke({ id: "grant" }),
      c.employee({ membershipId: "grant" }),
      c.employeeAgenda({
        membershipId: "grant",
        conversationId: "conversation-a",
        text: "Thema",
        priority: "normal",
      }),
      c.employeeReview({
        membershipId: "grant",
        conversationId: "conversation-a",
        review,
      }),
      c.employeeAction({
        membershipId: "grant",
        actionId: "action-a",
        progress: "done",
        progressNote: "",
        support: "",
      }),
      c.submissions(),
      c.submit({ revision: 4, conversationId: "conversation-a", version: 1 }),
      c.hrInbox({ membershipId: "grant" }),
      c.hrDocument({ membershipId: "grant", submissionId: "submission-a" }),
      c.hrRespond({
        membershipId: "grant",
        submissionId: "submission-a",
        status: "received",
        response: "",
      }),
      c.audit({ offset: 0 }),
      c.archive({ revision: 4, conversationId: "conversation-a" }),
    ];
    await Promise.all(
      operations.map(operation =>
        expect(operation).rejects.toMatchObject({ code: "UNAUTHORIZED" })
      )
    );
    for (const method of Object.values(store))
      expect(method).not.toHaveBeenCalled();
  });
  it("passes only signed server actor metadata to services and never treats a global admin as portal HR", async () => {
    const ctx = context(91, "admin");
    const c = appRouter.createCaller(ctx).portal;
    vi.mocked(store.employee).mockResolvedValue({
      companyName: "Firma",
      managerName: "Manager",
      person: { name: "A", initials: "AA", role: "Entwicklung", color: "blue" },
      conversations: [],
    });
    await c.employee({ membershipId: "grant" });
    expect(store.employee).toHaveBeenCalledWith(ctx.user, "grant");
    expect(store.hrInbox).not.toHaveBeenCalled();
    vi.mocked(store.hrRespond).mockResolvedValue({ success: true });
    const response = {
      membershipId: "hr-grant",
      submissionId: "submission-a",
      status: "received" as const,
      response: "",
    };
    await c.hrRespond(response);
    expect(store.hrRespond).toHaveBeenCalledWith(ctx.user, response);
  });
  it("rejects client-selected owner, user, person, role, schedule, review method and responder metadata", async () => {
    const c = appRouter.createCaller(context(91)).portal;
    const validAgenda = {
      membershipId: "grant",
      conversationId: "conversation-a",
      text: "Thema",
      priority: "normal",
    };
    const invalid = [
      c.employee({ membershipId: "grant", ownerId: 73 } as never),
      c.employee({ membershipId: "grant", userId: 999 } as never),
      c.employee({ membershipId: "grant", personId: "other-person" } as never),
      c.employee({ membershipId: "grant", role: "hr" } as never),
      c.accept({ token, userId: 999 } as never),
      c.accept({ token, email: "victim@example.invalid" } as never),
      c.activate({ id: "grant", ownerId: 73 } as never),
      c.invite({ role: "admin", email: "a@example.invalid" } as never),
      c.employeeAgenda({ ...validAgenda, date: "2030-01-01" } as never),
      c.employeeAgenda({ ...validAgenda, author: "manager" } as never),
      c.employeeReview({
        membershipId: "grant",
        conversationId: "conversation-a",
        review: { ...review, method: "account" },
      } as never),
      c.employeeReview({
        membershipId: "grant",
        conversationId: "conversation-a",
        review: { ...review, reviewerName: "Forged" },
      } as never),
      c.employeeAction({
        membershipId: "grant",
        actionId: "action-a",
        progress: "done",
        progressNote: "",
        support: "",
        owner: "employee",
      } as never),
      c.submit({
        revision: 4,
        conversationId: "conversation-a",
        version: 1,
        content: { summary: "Forged official record" },
      } as never),
      c.hrRespond({
        membershipId: "grant",
        submissionId: "submission-a",
        status: "received",
        response: "",
        respondedBy: "Forged",
      } as never),
      c.hrRespond({
        membershipId: "grant",
        submissionId: "submission-a",
        status: "finalized",
        response: "",
      } as never),
      c.archive({
        revision: 4,
        conversationId: "conversation-a",
        archivedAt: "2020-01-01T00:00:00.000Z",
      } as never),
      c.audit({ offset: 0, ownerId: 73 } as never),
    ];
    await Promise.all(
      invalid.map(operation =>
        expect(operation).rejects.toMatchObject({ code: "BAD_REQUEST" })
      )
    );
    for (const method of Object.values(store))
      expect(method).not.toHaveBeenCalled();
  });
  it("bounds tokens, IDs, revisions, version numbers, progress text, agenda and pagination before service access", async () => {
    const c = appRouter.createCaller(context(91)).portal;
    const invalid = [
      c.accept({ token: "invalid" }),
      c.employee({ membershipId: "" }),
      c.employee({ membershipId: "x".repeat(129) }),
      c.invite({ role: "hr", email: "not-an-email" }),
      c.submit({ revision: 0, conversationId: "conversation-a", version: 1 }),
      c.submit({ revision: 4, conversationId: "conversation-a", version: 0 }),
      c.submit({ revision: 4, conversationId: "conversation-a", version: 101 }),
      c.employeeAction({
        membershipId: "grant",
        actionId: "action-a",
        progress: "done",
        progressNote: "x".repeat(2001),
        support: "",
      }),
      c.employeeAction({
        membershipId: "grant",
        actionId: "action-a",
        progress: "done",
        progressNote: "",
        support: "x".repeat(2001),
      }),
      c.employeeAgenda({
        membershipId: "grant",
        conversationId: "conversation-a",
        text: "x".repeat(501),
        priority: "normal",
      }),
      c.audit({ offset: -1 }),
      c.audit({ offset: 1.5 }),
    ];
    await Promise.all(
      invalid.map(operation =>
        expect(operation).rejects.toMatchObject({ code: "BAD_REQUEST" })
      )
    );
    for (const method of Object.values(store))
      expect(method).not.toHaveBeenCalled();
  });
});
