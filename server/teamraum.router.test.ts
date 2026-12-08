import { beforeEach, describe, expect, it, vi } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";
import * as store from "./teamraum.store";
import { workspaceFixture } from "./teamraum.test-fixtures";
import { sanitizeSharedConversation } from "./teamraum.logic";
import { hrWorkspace, reviewInput } from "./hr.test-fixtures";

vi.mock("./teamraum.store", () => ({
  getWorkspace: vi.fn(),
  saveWorkspace: vi.fn(),
  createShare: vi.fn(),
  revokeShares: vi.fn(),
  getSharedConversation: vi.fn(),
  addSharedAgenda: vi.fn(),
  confirmSharedConversation: vi.fn(),
  setSharedAction: vi.fn(),
  commandHr: vi.fn(),
  reviewSharedHr: vi.fn(),
}));

function context(ownerId: number | null): TrpcContext {
  return {
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
    user:
      ownerId === null
        ? null
        : {
            id: ownerId,
            openId: `test-user-${ownerId}`,
            name: "Test User",
            email: null,
            role: "user",
            loginMethod: "microsoft",
            createdAt: new Date(),
            updatedAt: new Date(),
            lastSignedIn: new Date(),
          },
  };
}

beforeEach(() => vi.clearAllMocks());

describe("real protectedProcedure enforcement", () => {
  it("rejects all owner endpoints anonymously before accessing persistence", async () => {
    const caller = appRouter.createCaller(context(null));
    const calls = [
      caller.workspace.get(),
      caller.workspace.save({ data: workspaceFixture(), revision: 0 }),
      caller.shares.create({ conversationId: "conversation-a" }),
      caller.shares.revoke({ conversationId: "conversation-a" }),
    ];
    for (const call of calls)
      await expect(call).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    for (const method of [
      store.getWorkspace,
      store.saveWorkspace,
      store.createShare,
      store.revokeShares,
    ])
      expect(method).not.toHaveBeenCalled();
  });

  it("always derives ownership from ctx.user.id, never from workspace data", async () => {
    const caller = appRouter.createCaller(context(73));
    const data = workspaceFixture();
    vi.mocked(store.getWorkspace).mockResolvedValue({
      data: null,
      revision: 0,
    });
    vi.mocked(store.saveWorkspace).mockResolvedValue({ revision: 1 });
    vi.mocked(store.createShare).mockResolvedValue({ token: "a".repeat(43) });
    vi.mocked(store.revokeShares).mockResolvedValue({ success: true });
    expect(await caller.workspace.get()).toEqual({ data: null, revision: 0 });
    expect(await caller.workspace.save({ data, revision: 0 })).toEqual({
      revision: 1,
    });
    await caller.shares.create({ conversationId: "conversation-a" });
    await caller.shares.revoke({ conversationId: "conversation-a" });
    expect(store.getWorkspace).toHaveBeenCalledWith(73, "Test User");
    expect(store.saveWorkspace).toHaveBeenCalledWith(73, data, 0, "Test User");
    expect(store.createShare).toHaveBeenCalledWith(
      73,
      "conversation-a",
      "Test User"
    );
    expect(store.revokeShares).toHaveBeenCalledWith(
      73,
      "conversation-a",
      "Test User"
    );
  });

  it("rejects client-supplied ownership and appointment-change parameters", async () => {
    const caller = appRouter.createCaller(context(73));
    await expect(
      caller.shares.create({
        conversationId: "conversation-a",
        ownerId: 999,
      } as never)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller.workspace.save({
        data: workspaceFixture(),
        revision: 0,
        ownerId: 999,
      } as never)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(store.createShare).not.toHaveBeenCalled();
    expect(store.saveWorkspace).not.toHaveBeenCalled();
  });
});

describe("anonymous bounded capability procedures", () => {
  it("allows only the specified token operations without an authenticated user", async () => {
    const caller = appRouter.createCaller(context(null));
    const token = "a".repeat(43);
    const shared = sanitizeSharedConversation(
      workspaceFixture(),
      "conversation-a"
    );
    vi.mocked(store.getSharedConversation).mockResolvedValue(shared);
    vi.mocked(store.addSharedAgenda).mockResolvedValue({ success: true });
    vi.mocked(store.confirmSharedConversation).mockResolvedValue({
      success: true,
    });
    vi.mocked(store.setSharedAction).mockResolvedValue({ success: true });
    expect(await caller.shares.get({ token })).toEqual(shared);
    expect(
      await caller.shares.addAgenda({
        token,
        text: "  Mitarbeiter-Thema  ",
        priority: "high",
      })
    ).toEqual({ success: true });
    expect(await caller.shares.confirm({ token })).toEqual({ success: true });
    expect(
      await caller.shares.setAction({
        token,
        actionId: "action-employee-a",
        done: true,
      })
    ).toEqual({ success: true });
    expect(store.getSharedConversation).toHaveBeenCalledWith(token);
    expect(store.addSharedAgenda).toHaveBeenCalledWith(
      token,
      "Mitarbeiter-Thema",
      "high"
    );
    expect(store.confirmSharedConversation).toHaveBeenCalledWith(token);
    expect(store.setSharedAction).toHaveBeenCalledWith(
      token,
      "action-employee-a",
      true
    );
  });

  it("rejects malformed tokens, oversized text, author escalation and appointment fields", async () => {
    const caller = appRouter.createCaller(context(null));
    const token = "a".repeat(43);
    const calls = [
      caller.shares.get({ token: "invalid" }),
      caller.shares.addAgenda({
        token,
        text: "x".repeat(501),
        priority: "normal",
      }),
      caller.shares.addAgenda({
        token,
        text: "Topic",
        priority: "normal",
        author: "manager",
      } as never),
      caller.shares.confirm({ token, date: "2027-01-01" } as never),
      caller.shares.setAction({
        token,
        actionId: "a",
        done: true,
        conversationId: "b",
      } as never),
    ];
    for (const call of calls)
      await expect(call).rejects.toMatchObject({ code: "BAD_REQUEST" });
    for (const method of [
      store.getSharedConversation,
      store.addSharedAgenda,
      store.confirmSharedConversation,
      store.setSharedAction,
    ])
      expect(method).not.toHaveBeenCalled();
  });
});

describe("dedicated HR API permissions and trusted metadata", () => {
  it("requires real login for hr.command and derives owner/name from ctx.user", async () => {
    const input = {
      revision: 4,
      command: { type: "create", conversationId: "conversation-a" },
    } as const;
    await expect(
      appRouter.createCaller(context(null)).hr.command(input)
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    expect(store.commandHr).not.toHaveBeenCalled();
    const data = hrWorkspace();
    vi.mocked(store.commandHr).mockResolvedValue({ data, revision: 5 });
    expect(await appRouter.createCaller(context(73)).hr.command(input)).toEqual(
      { data, revision: 5 }
    );
    expect(store.commandHr).toHaveBeenCalledWith(
      73,
      input.command,
      4,
      "Test User"
    );
  });

  it("permits anonymous token review with no client-selected person, method, time or conversation", async () => {
    const token = "a".repeat(43);
    const review = reviewInput(hrWorkspace("review"), "disagreed");
    vi.mocked(store.reviewSharedHr).mockResolvedValue({ success: true });
    expect(
      await appRouter
        .createCaller(context(null))
        .shares.reviewHr({ token, review })
    ).toEqual({ success: true });
    expect(store.reviewSharedHr).toHaveBeenCalledWith(token, review);
  });

  it("rejects manager ownership/actor escalation and employee token permission escalation before storage", async () => {
    const owner = appRouter.createCaller(context(73));
    const employee = appRouter.createCaller(context(null));
    const token = "a".repeat(43);
    const review = reviewInput(hrWorkspace("review"));
    const command = { type: "create", conversationId: "conversation-a" };
    const invalid = [
      owner.hr.command({ revision: 4, command, actorName: "Forged" } as never),
      owner.hr.command({
        revision: 4,
        command: { ...command, finalizedBy: "Forged" },
      } as never),
      owner.hr.command({ revision: 4, command, ownerId: 99 } as never),
      owner.hr.command({ revision: -1, command } as never),
      employee.shares.reviewHr({ token: "invalid", review }),
      employee.shares.reviewHr({
        token,
        review,
        conversationId: "conversation-b",
      } as never),
      employee.shares.reviewHr({
        token,
        review: { ...review, reviewerName: "Forged" },
      } as never),
      employee.shares.reviewHr({
        token,
        review: { ...review, method: "demo" },
      } as never),
      employee.shares.reviewHr({
        token,
        review: { ...review, reviewedAt: HR_TIME },
      } as never),
      employee.shares.reviewHr({
        token,
        review: { ...review, outcome: "changes_requested", changeRequest: " " },
      }),
      employee.shares.reviewHr({
        token,
        review: { ...review, statement: "x".repeat(10_001) },
      }),
    ];
    for (const call of invalid)
      await expect(call).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(store.commandHr).not.toHaveBeenCalled();
    expect(store.reviewSharedHr).not.toHaveBeenCalled();
  });
});

const HR_TIME = "2026-12-07T09:00:00.000Z";
