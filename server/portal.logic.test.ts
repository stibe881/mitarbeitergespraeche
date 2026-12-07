import { describe, expect, it } from "vitest";
import { applyHrCommand, applyHrReview } from "../shared/hrLogic";
import { defaultCompanySettings } from "../shared/collaboration";
import {
  hrWorkspace,
  HR_CONVERSATION,
  HR_ACTOR,
  HR_NOW,
  reviewInput,
} from "./hr.test-fixtures";
import { workspaceFixture } from "./teamraum.test-fixtures";
import {
  archiveEligible,
  employeeAction,
  employeeConversation,
  employeeView,
  INVITATION_LIFETIME_MS,
  requireClaim,
  requireMembership,
} from "./portal.logic";
import { protectHrOnWorkspaceSave } from "./teamraum.store";
import {
  sanitizeSharedConversation,
  setEmployeeAction,
} from "./teamraum.logic";

const scope = {
  ownerId: 73,
  userId: 91,
  role: "employee" as const,
  personId: "person-a",
  status: "active",
};
const now = new Date(HR_NOW);
describe("server-only membership and single-use identity claim", () => {
  it("allows only the exact active account, owner and role tuple", () => {
    expect(requireMembership(scope, 91, 73, "employee")).toEqual(scope);
  });
  it.each([
    { userId: 92 },
    { ownerId: 74 },
    { role: "hr" },
    { status: "pending" },
    { status: "revoked" },
    { status: "invited" },
    { personId: "" },
  ])("denies scope mismatch without revealing the resource: %j", changes => {
    expect(() =>
      requireMembership(
        { ...scope, ...changes } as typeof scope,
        91,
        73,
        "employee"
      )
    ).toThrow("Der Zugriff ist nicht verfügbar.");
  });
  it("does not equate HR membership with employee or global admin access", () => {
    expect(() =>
      requireMembership(
        { ...scope, role: "hr", personId: "" },
        91,
        73,
        "employee"
      )
    ).toThrow();
    expect(() =>
      requireMembership({ ...scope, role: "hr" }, 91, 73, "hr")
    ).toThrow();
    expect(() => requireMembership(undefined, 73, 73, "hr")).toThrow();
  });
  it("checks provider email case-insensitively and permits an identity with no provider email only as a pending claim", () => {
    const grant = {
      ownerId: 73,
      email: "person@example.invalid",
      status: "invited",
      expiresAt: new Date(now.getTime() + INVITATION_LIFETIME_MS),
    };
    expect(() =>
      requireClaim(grant, { id: 91, email: " PERSON@example.invalid " }, now)
    ).not.toThrow();
    expect(() =>
      requireClaim(grant, { id: 91, email: null }, now)
    ).not.toThrow();
    expect(() =>
      requireClaim(grant, { id: 91, email: "other@example.invalid" }, now)
    ).toThrow();
    expect(() =>
      requireClaim(grant, { id: 73, email: grant.email }, now)
    ).toThrow();
  });
  it.each(["pending", "active", "revoked"])(
    "does not permit re-claiming a %s invitation",
    status => {
      expect(() =>
        requireClaim(
          {
            ownerId: 73,
            email: "a@b.invalid",
            expiresAt: new Date(now.getTime() + 1000),
            status,
          },
          { id: 91, email: null },
          now
        )
      ).toThrow();
    }
  );
  it("expires at the exact seven-day boundary", () => {
    expect(INVITATION_LIFETIME_MS).toBe(604800000);
    expect(() =>
      requireClaim(
        {
          ownerId: 73,
          email: "a@b.invalid",
          expiresAt: now,
          status: "invited",
        },
        { id: 91, email: null },
        now
      )
    ).toThrow();
  });
});
describe("employee person scope, whitelist and immutable HR proof", () => {
  it("never exposes other employees, private notes, contact data, manager focus or handover references", () => {
    const view = employeeView(hrWorkspace("submitted"), "person-a");
    expect(view.conversations).toHaveLength(1);
    expect(Object.keys(view.person).sort()).toEqual([
      "color",
      "initials",
      "name",
      "role",
    ]);
    for (const secret of [
      "TOP-SECRET",
      "private-focus",
      "@example",
      "person-b",
      "Other-",
      "HR intern",
      "HR-PRIVATE-REFERENCE",
    ])
      expect(JSON.stringify(view)).not.toContain(secret);
  });
  it("does not show unpublished correction content but keeps the final snapshot", () => {
    const correction = applyHrCommand(
      hrWorkspace("submitted"),
      {
        type: "correct",
        conversationId: HR_CONVERSATION,
        reason: "UNPUBLISHED-REASON",
      },
      HR_ACTOR,
      HR_NOW
    );
    correction.conversations[0].hr!.draft.summary = "UNPUBLISHED-CONTENT";
    expect(JSON.stringify(employeeView(correction, "person-a"))).not.toContain(
      "UNPUBLISHED"
    );
  });
  it("publishes safe logo, revision request time and progress fields explicitly", () => {
    const data = hrWorkspace("review");
    data.conversations[0].hr!.draft.companyLogo =
      "data:image/png;base64,aGVsbG8=";
    Object.assign(data.actions[0], {
      progress: "blocked",
      progressNote: "Abhängigkeit",
      support: "Zeit",
      secret: "NOT-ALLOWED",
    });
    const shared = sanitizeSharedConversation(data, HR_CONVERSATION);
    expect(shared.conversation.hr!.draft.companyLogo).toBe(
      data.conversations[0].hr!.draft.companyLogo
    );
    expect(shared.conversation.hr!.reviewRequestedAt).toBe(HR_NOW);
    expect(shared.actions[0]).toMatchObject({
      progress: "blocked",
      progressNote: "Abhängigkeit",
      support: "Zeit",
    });
    expect(JSON.stringify(shared)).not.toContain("NOT-ALLOWED");
  });
  it("binds account review to mapped employee and exact draft revision without finalisation", () => {
    const data = hrWorkspace("review");
    const reviewed = applyHrReview(
      data,
      HR_CONVERSATION,
      reviewInput(data),
      "Testperson A",
      "account",
      HR_NOW
    );
    expect(reviewed.conversations[0].hr!.review!.method).toBe("account");
    expect(reviewed.conversations[0].hr!.versions).toHaveLength(0);
    expect(() =>
      applyHrReview(
        data,
        HR_CONVERSATION,
        { ...reviewInput(data), draftRevision: 999 },
        "Testperson A",
        "account",
        HR_NOW
      )
    ).toThrow();
    expect(() =>
      applyHrReview(
        data,
        HR_CONVERSATION,
        reviewInput(data),
        "Other Account",
        "account",
        HR_NOW
      )
    ).toThrow();
  });
  it("clears the review request timer when a draft is reopened", () => {
    const data = applyHrCommand(
      hrWorkspace("review"),
      { type: "reopen", conversationId: HR_CONVERSATION },
      HR_ACTOR,
      HR_NOW
    );
    expect(data.conversations[0].hr!.reviewRequestedAt).toBeUndefined();
  });
  it("permits progress only on that employee's own employee-owned action", () => {
    const data = workspaceFixture();
    employeeAction(
      data,
      "person-a",
      "action-employee-a",
      "done",
      "Erledigt",
      "Keine"
    );
    expect(data.actions[0]).toMatchObject({
      done: true,
      progress: "done",
      progressNote: "Erledigt",
      support: "Keine",
    });
    employeeAction(
      data,
      "person-a",
      "action-employee-a",
      "blocked",
      "Wartet",
      "Zeit"
    );
    expect(data.actions[0].done).toBe(false);
    for (const id of ["action-employee-b", "action-manager-a", "missing"])
      expect(() =>
        employeeAction(data, "person-a", id, "done", "", "")
      ).toThrow();
    expect(() =>
      employeeAction(
        data,
        "person-a",
        "action-employee-a",
        "done",
        "x".repeat(2001),
        ""
      )
    ).toThrow();
  });
  it("synchronises the old share checkbox without forcing new fields into legacy records", () => {
    const data = workspaceFixture();
    setEmployeeAction(data, HR_CONVERSATION, "action-employee-a", true);
    expect(data.actions[0].progress).toBeUndefined();
    data.actions[0].progress = "blocked";
    setEmployeeAction(data, HR_CONVERSATION, "action-employee-a", true);
    expect(data.actions[0].progress).toBe("done");
    setEmployeeAction(data, HR_CONVERSATION, "action-employee-a", false);
    expect(data.actions[0].progress).toBe("open");
  });
  it("blocks foreign conversations, archived actions and every old shared capability after archive", () => {
    const data = workspaceFixture();
    expect(() =>
      employeeConversation(data, "person-a", "conversation-b")
    ).toThrow();
    data.conversations[0].archivedAt = HR_NOW;
    expect(employeeView(data, "person-a").conversations).toHaveLength(0);
    expect(() =>
      employeeAction(data, "person-a", "action-employee-a", "done", "", "")
    ).toThrow();
    expect(() => sanitizeSharedConversation(data, HR_CONVERSATION)).toThrow();
  });
});
describe("retention and server-controlled archive flag", () => {
  it("uses configured calendar months and requires completed, older records", () => {
    const data = workspaceFixture();
    data.company = { ...defaultCompanySettings(), retentionMonths: 12 };
    data.conversations[0].status = "completed";
    data.conversations[0].completedAt = "2025-12-07T08:59:59.000Z";
    expect(archiveEligible(data, HR_CONVERSATION, now).id).toBe(
      HR_CONVERSATION
    );
    data.conversations[0].completedAt = HR_NOW;
    expect(() => archiveEligible(data, HR_CONVERSATION, now)).toThrow();
    data.conversations[0].status = "active";
    data.conversations[0].completedAt = "2020-01-01T00:00:00.000Z";
    expect(() => archiveEligible(data, HR_CONVERSATION, now)).toThrow();
  });
  it("clamps end-of-month retention dates rather than rolling forward", () => {
    const data = workspaceFixture();
    data.company = { ...defaultCompanySettings(), retentionMonths: 12 };
    data.conversations[0].status = "completed";
    data.conversations[0].completedAt = "2023-02-28T10:00:00.000Z";
    expect(
      archiveEligible(
        data,
        HR_CONVERSATION,
        new Date("2024-02-29T11:00:00.000Z")
      )
    ).toBeTruthy();
    data.conversations[0].completedAt = "2023-03-01T00:00:00.000Z";
    expect(() =>
      archiveEligible(
        data,
        HR_CONVERSATION,
        new Date("2024-02-29T11:00:00.000Z")
      )
    ).toThrow();
  });
  it.each(["set", "remove", "delete", "reopen", "edit"])(
    "rejects ordinary save archive tampering: %s",
    kind => {
      const old = workspaceFixture();
      old.conversations[0].status = "completed";
      if (kind !== "set") old.conversations[0].archivedAt = HR_NOW;
      const next = structuredClone(old);
      if (kind === "set") next.conversations[0].archivedAt = HR_NOW;
      if (kind === "remove") delete next.conversations[0].archivedAt;
      if (kind === "delete") next.conversations.shift();
      if (kind === "reopen") next.conversations[0].status = "planned";
      if (kind === "edit") next.conversations[0].title = "Rewritten";
      expect(() => protectHrOnWorkspaceSave(old, next)).toThrow();
    }
  );
});
