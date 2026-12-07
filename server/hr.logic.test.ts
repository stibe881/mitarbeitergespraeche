import { describe, expect, it } from "vitest";
import type { HrCommand, HrContent, HrRecord } from "../shared/hr";
import { applyHrCommand, applyHrReview } from "../shared/hrLogic";
import {
  hrCommandSchema,
  hrContentSchema,
  hrRecordSchema,
  hrReviewInputSchema,
  HR_LIMITS,
} from "../shared/hrSchema";
import { workspaceSchema } from "./teamraum.schema";
import {
  confirmEmployeeConversation,
  sanitizeSharedConversation,
} from "./teamraum.logic";
import { workspaceFixture } from "./teamraum.test-fixtures";
import {
  completeHrContent,
  hrCommand,
  hrWorkspace,
  HR_ACTOR,
  HR_CONVERSATION,
  HR_NOW,
  reviewInput,
} from "./hr.test-fixtures";

const statuses: HrRecord["status"][] = [
  "draft",
  "review",
  "changes_requested",
  "reviewed",
  "finalized",
  "submitted",
];
const command = (
  workspace: ReturnType<typeof hrWorkspace>,
  input: Omit<HrCommand, "conversationId">
) =>
  applyHrCommand(
    workspace,
    { ...input, conversationId: HR_CONVERSATION } as HrCommand,
    HR_ACTOR,
    HR_NOW
  );

describe("pure HR commands", () => {
  it("creates only for completed conversations, with identity metadata and no copied notes or actions", () => {
    const workspace = workspaceFixture();
    for (const status of ["planned", "active"] as const) {
      workspace.conversations[0].status = status;
      expect(() => hrCommand(workspace, "create")).toThrow(
        "zuerst abgeschlossen"
      );
    }
    workspace.conversations[0].status = "completed";
    workspace.conversations[0].confirmedAt = HR_NOW;
    const before = structuredClone(workspace);
    const next = hrCommand(workspace, "create");
    expect(workspace).toEqual(before);
    expect(next).not.toBe(workspace);
    const hr = next.conversations[0].hr!;
    expect(hr).toMatchObject({
      required: true,
      status: "draft",
      draftRevision: 1,
      versions: [],
      handovers: [],
      correctionReason: "",
    });
    expect(hr.draft).toMatchObject({
      employeeName: "Testperson A",
      managerName: HR_ACTOR,
      summary: "",
      achievements: "",
      challenges: "",
      managerFeedback: "",
      employeeFeedback: "",
      development: "",
      employeeStatement: "",
      goals: [],
    });
    expect(JSON.stringify(hr)).not.toContain("TOP-SECRET");
    expect(JSON.stringify(hr)).not.toContain("Freigegebene Notiz");
    expect(JSON.stringify(hr)).not.toContain("Eigene Massnahme");
    expect(next.conversations[0].confirmedAt).toBeUndefined();
    expect(() => hrCommand(next, "create")).toThrow("bereits");
  });

  it("saves detached content, increments the draft revision and discards previous reviews and general confirmation", () => {
    const workspace = hrWorkspace("changes_requested");
    workspace.conversations[0].confirmedAt = HR_NOW;
    const content = completeHrContent();
    const before = structuredClone(workspace);
    const next = command(workspace, { type: "save", content } as HrCommand);
    expect(workspace).toEqual(before);
    expect(next.conversations[0].hr).toMatchObject({
      status: "draft",
      draftRevision: 3,
      draft: content,
    });
    expect(next.conversations[0].hr!.review).toBeUndefined();
    expect(next.conversations[0].confirmedAt).toBeUndefined();
    content.summary = "changed after command";
    expect(next.conversations[0].hr!.draft.summary).not.toBe(content.summary);
  });

  it.each(statuses)("enforces manager transitions from %s", status => {
    const workspace = hrWorkspace(status);
    const cases: [HrCommand, HrRecord["status"][]][] = [
      [
        {
          type: "save",
          conversationId: HR_CONVERSATION,
          content: completeHrContent(),
        },
        ["draft", "changes_requested"],
      ],
      [{ type: "requestReview", conversationId: HR_CONVERSATION }, ["draft"]],
      [
        { type: "reopen", conversationId: HR_CONVERSATION },
        ["review", "reviewed", "changes_requested"],
      ],
      [{ type: "finalize", conversationId: HR_CONVERSATION }, ["reviewed"]],
      [
        {
          type: "correct",
          conversationId: HR_CONVERSATION,
          reason: "Sachliche Korrektur",
        },
        ["finalized", "submitted"],
      ],
    ];
    for (const [input, allowed] of cases) {
      const operation = () =>
        applyHrCommand(workspace, input, HR_ACTOR, HR_NOW);
      if (allowed.includes(status)) expect(operation).not.toThrow();
      else expect(operation).toThrow();
    }
  });

  it("requires complete fields, actual dates, valid periods and complete goals before publication", () => {
    const changes: ((content: HrContent) => void)[] = [
      content => {
        content.companyName = " ";
      },
      content => {
        content.summary = "";
      },
      content => {
        content.employeeNumber = "";
      },
      content => {
        content.conversationDate = "2026-02-30";
      },
      content => {
        content.periodEnd = "2025-01-01";
      },
      content => {
        content.goals[0].title = "";
      },
      content => {
        content.goals[0].successCriteria = "";
      },
      content => {
        content.goals[0].due = "";
      },
      content => {
        content.goals[0].due = "2026-02-30";
      },
      content => {
        content.goals.push(content.goals[0]);
      },
    ];
    for (const change of changes) {
      const workspace = hrWorkspace();
      change(workspace.conversations[0].hr!.draft);
      expect(() => hrCommand(workspace, "requestReview")).toThrow();
    }
    const optional = hrWorkspace();
    optional.conversations[0].hr!.draft.goals = [];
    expect(() => hrCommand(optional, "requestReview")).not.toThrow();
  });

  it("allows a non-required initial draft and reactivates it on requestReview, but never hides final history", () => {
    const disabled = command(hrWorkspace(), {
      type: "setRequired",
      required: false,
    } as HrCommand);
    expect(disabled.conversations[0].hr!.required).toBe(false);
    expect(
      command(disabled, { type: "setRequired", required: true } as HrCommand)
        .conversations[0].hr!.required
    ).toBe(true);
    expect(
      hrCommand(disabled, "requestReview").conversations[0].hr!.required
    ).toBe(true);
    for (const status of [
      "review",
      "reviewed",
      "finalized",
      "submitted",
    ] as const)
      expect(() =>
        command(hrWorkspace(status), {
          type: "setRequired",
          required: false,
        } as HrCommand)
      ).toThrow();
    const correction = command(hrWorkspace("submitted"), {
      type: "correct",
      reason: "Korrektur",
    } as HrCommand);
    expect(() =>
      command(correction, { type: "setRequired", required: false } as HrCommand)
    ).toThrow();
  });

  it("finalizes a deep immutable snapshot and creates/upserts conversation-associated goal actions", () => {
    const workspace = hrWorkspace("reviewed");
    const before = structuredClone(workspace);
    const next = hrCommand(workspace, "finalize");
    const hr = next.conversations[0].hr!;
    expect(workspace).toEqual(before);
    expect(hr.versions[0]).toMatchObject({
      version: 1,
      finalizedAt: HR_NOW,
      finalizedBy: HR_ACTOR,
      review: workspace.conversations[0].hr!.review,
      correctionReason: "",
    });
    expect(hr.versions[0].content).not.toBe(hr.draft);
    expect(hr.versions[0].review).not.toBe(hr.review);
    expect(hr.versions[0].content.goals[0]).not.toBe(hr.draft.goals[0]);
    expect(
      next.actions.find(action => action.id === "hr-goal-a")
    ).toMatchObject({
      conversationId: HR_CONVERSATION,
      personId: "person-a",
      owner: "employee",
      due: "2026-12-20",
      done: false,
    });
    next.actions.find(action => action.id === "hr-goal-a")!.title =
      "Massnahme geändert";
    hr.draft.goals[0].title = "Entwurf geändert";
    expect(hr.versions[0].content.goals[0].title).toBe(
      "Nächster Entwicklungsschritt"
    );
    expect(hr.handovers).toEqual([]); // Finalization/download is never a handover.
  });

  it("rejects goal IDs used by another conversation without mutating the input", () => {
    const workspace = hrWorkspace("reviewed");
    workspace.actions[2].id = "hr-goal-a";
    const before = structuredClone(workspace);
    expect(() => hrCommand(workspace, "finalize")).toThrow("anderen Gespräch");
    expect(workspace).toEqual(before);
  });

  it("updates imported goal actions in place and never reuses a foreign-person action ID", () => {
    const workspace = hrWorkspace("reviewed");
    workspace.conversations[0].hr!.draft.goals[0].id = "action-employee-a";
    const next = hrCommand(workspace, "finalize");
    expect(next.actions).toHaveLength(workspace.actions.length);
    expect(
      next.actions.find(action => action.id === "action-employee-a")
    ).toMatchObject({
      title: "Nächster Entwicklungsschritt",
      conversationId: HR_CONVERSATION,
      personId: "person-a",
    });
    expect(
      next.actions.some(action => action.id === "hr-action-employee-a")
    ).toBe(false);
    workspace.conversations[0].hr!.draft.goals[0].id = "action-employee-b";
    const foreignSafe = hrCommand(workspace, "finalize");
    expect(
      foreignSafe.actions.find(action => action.id === "action-employee-b")
    ).toEqual(workspace.actions[2]);
    expect(
      foreignSafe.actions.find(action => action.id === "hr-action-employee-b")
    ).toMatchObject({ conversationId: HR_CONVERSATION, personId: "person-a" });
  });

  it("creates reasoned corrections, preserves all previous proof/handovers and increments versions", () => {
    const submitted = hrWorkspace("submitted");
    const oldHr = structuredClone(submitted.conversations[0].hr!);
    let next = command(submitted, {
      type: "correct",
      reason: "  Zieltermin präzisiert  ",
    } as HrCommand);
    expect(next.conversations[0].hr).toMatchObject({
      status: "draft",
      draftRevision: 3,
      correctionReason: "Zieltermin präzisiert",
      versions: oldHr.versions,
      handovers: oldHr.handovers,
    });
    expect(next.conversations[0].hr!.review).toBeUndefined();
    const content = structuredClone(next.conversations[0].hr!.draft);
    content.summary = "Korrigiertes Ergebnis";
    content.goals[0].title = "Korrigiertes Ziel";
    content.goals[0].due = "2026-12-30";
    next.actions.find(action => action.id === "hr-goal-a")!.done = true;
    next = command(next, { type: "save", content } as HrCommand);
    next = hrCommand(next, "requestReview");
    next = applyHrReview(
      next,
      HR_CONVERSATION,
      reviewInput(next, "disagreed"),
      "Testperson A",
      "personal_link",
      HR_NOW
    );
    next = hrCommand(next, "finalize");
    const hr = next.conversations[0].hr!;
    expect(hr.status).toBe("finalized");
    expect(hr.versions[0]).toEqual(oldHr.versions[0]);
    expect(hr.handovers).toEqual(oldHr.handovers);
    expect(hr.versions[1]).toMatchObject({
      version: 2,
      correctionReason: "Zieltermin präzisiert",
      content: { summary: "Korrigiertes Ergebnis" },
      review: { outcome: "disagreed" },
    });
    expect(
      next.actions.filter(action => action.id === "hr-goal-a")
    ).toHaveLength(1);
    expect(
      next.actions.find(action => action.id === "hr-goal-a")
    ).toMatchObject({
      title: "Korrigiertes Ziel",
      due: "2026-12-30",
      done: true,
    });
    expect(submitted.conversations[0].hr).toEqual(oldHr);
    expect(() =>
      command(submitted, { type: "correct", reason: " " } as HrCommand)
    ).toThrow();
  });

  it("records each real final-version handover exactly once, never future dates or an internal draft", () => {
    const finalized = hrWorkspace("finalized");
    const base = {
      type: "handover",
      version: 1,
      recipient: "HR intern",
      handedOverAt: "2026-12-07",
      channel: "paper",
      reference: "Ablage",
    } as HrCommand;
    const next = command(finalized, base);
    expect(next.conversations[0].hr).toMatchObject({
      status: "submitted",
      handovers: [
        {
          version: 1,
          recordedAt: HR_NOW,
          recordedBy: HR_ACTOR,
          recipient: "HR intern",
        },
      ],
    });
    expect(() => command(next, base)).toThrow("bereits");
    for (const fields of [
      { version: 2 },
      { handedOverAt: "2026-12-08" },
      { handedOverAt: "2026-02-30" },
      { recipient: " " },
      { channel: "download" },
    ])
      expect(() =>
        command(finalized, { ...base, ...fields } as HrCommand)
      ).toThrow();
    expect(() => command(hrWorkspace("draft"), base)).toThrow("Version fehlt");
    const correction = command(finalized, {
      type: "correct",
      reason: "Präzisierung",
    } as HrCommand);
    const handed = command(correction, base);
    expect(handed.conversations[0].hr!.status).toBe("draft");
    expect(handed.conversations[0].hr!.handovers).toHaveLength(1);
  });
});

describe("revision-bound employee review", () => {
  it.each(["acknowledged", "disagreed", "changes_requested"] as const)(
    "records %s with trusted person, statement, time and explicit method",
    outcome => {
      const workspace = hrWorkspace("review");
      const before = structuredClone(workspace);
      const input = reviewInput(workspace, outcome);
      const next = applyHrReview(
        workspace,
        HR_CONVERSATION,
        input,
        "Testperson A",
        "personal_link",
        HR_NOW
      );
      expect(workspace).toEqual(before);
      expect(next.conversations[0].hr).toMatchObject({
        status:
          outcome === "changes_requested" ? "changes_requested" : "reviewed",
        draftRevision: 2,
        draft: { employeeStatement: input.statement },
        review: {
          ...input,
          reviewerName: "Testperson A",
          reviewedAt: HR_NOW,
          method: "personal_link",
        },
      });
      expect(next.conversations[0].confirmedAt).toBeUndefined();
      if (outcome !== "changes_requested")
        expect(() => hrCommand(next, "finalize")).not.toThrow();
      else {
        expect(() => hrCommand(next, "finalize")).toThrow();
        expect(() => hrCommand(next, "requestReview")).toThrow();
        expect(
          hrCommand(next, "reopen").conversations[0].hr!.draftRevision
        ).toBe(3);
      }
    }
  );

  it.each(statuses.filter(status => status !== "review"))(
    "rejects employee reviews in %s",
    status => {
      const workspace = hrWorkspace(status);
      expect(() =>
        applyHrReview(
          workspace,
          HR_CONVERSATION,
          reviewInput(workspace),
          "Testperson A",
          "demo",
          HR_NOW
        )
      ).toThrow();
    }
  );

  it("rejects stale proof, replay, absent change requests and reviewer/method escalation", () => {
    const workspace = hrWorkspace("review");
    const input = reviewInput(workspace);
    let reopened = hrCommand(workspace, "reopen");
    reopened = hrCommand(reopened, "requestReview");
    expect(() =>
      applyHrReview(
        reopened,
        HR_CONVERSATION,
        input,
        "Testperson A",
        "demo",
        HR_NOW
      )
    ).toThrow("Entwurf wurde geändert");
    const reviewed = applyHrReview(
      workspace,
      HR_CONVERSATION,
      input,
      "Testperson A",
      "demo",
      HR_NOW
    );
    expect(reviewed.conversations[0].hr!.review!.method).toBe("demo");
    expect(() =>
      applyHrReview(
        reviewed,
        HR_CONVERSATION,
        input,
        "Testperson A",
        "demo",
        HR_NOW
      )
    ).toThrow();
    expect(() =>
      applyHrReview(
        workspace,
        HR_CONVERSATION,
        { ...input, outcome: "changes_requested", changeRequest: " " },
        "Testperson A",
        "demo",
        HR_NOW
      )
    ).toThrow();
    expect(() =>
      applyHrReview(
        workspace,
        HR_CONVERSATION,
        input,
        "Andere Person",
        "personal_link",
        HR_NOW
      )
    ).toThrow("zugeordneten Person");
    expect(() =>
      applyHrReview(
        workspace,
        HR_CONVERSATION,
        input,
        "Testperson A",
        "signature" as never,
        HR_NOW
      )
    ).toThrow();
    const invalidProof = hrWorkspace("reviewed");
    invalidProof.conversations[0].hr!.review!.draftRevision -= 1;
    expect(() => hrCommand(invalidProof, "finalize")).toThrow();
  });
});

describe("HR share privacy", () => {
  it("withholds unpublished drafts and blocks ordinary confirmation whenever HR exists", () => {
    const workspace = hrWorkspace();
    workspace.conversations[0].hr!.draft.summary = "MANAGER-UNPUBLISHED";
    const result = sanitizeSharedConversation(workspace, HR_CONVERSATION);
    expect(result.conversation.hr).toBeUndefined();
    expect(result.hrReviewPending).toBe(true);
    expect(JSON.stringify(result)).not.toContain("MANAGER-UNPUBLISHED");
    for (const status of statuses)
      expect(() =>
        confirmEmployeeConversation(hrWorkspace(status), HR_CONVERSATION)
      ).toThrow("separate Protokollprüfung");
  });

  it.each(["review", "reviewed", "changes_requested"] as const)(
    "publishes official %s content, reviews and detached immutable versions only",
    status => {
      const workspace = hrWorkspace(status);
      const hr = workspace.conversations[0].hr!;
      Object.assign(hr, { privateNotes: "HIDDEN-HR-FIELD" });
      Object.assign(hr.draft, { privateNotes: "HIDDEN-HR-FIELD" });
      Object.assign(hr.draft.goals[0], { privateNotes: "HIDDEN-HR-FIELD" });
      if (hr.review) Object.assign(hr.review, { secret: "HIDDEN-HR-FIELD" });
      const shared = sanitizeSharedConversation(workspace, HR_CONVERSATION);
      expect(shared.conversation.hr!.status).toBe(status);
      expect(shared.conversation.hr!.handovers).toEqual([]);
      expect(shared.hrReviewPending).toBeUndefined();
      const serialized = JSON.stringify(shared);
      expect(serialized).not.toContain("TOP-SECRET");
      expect(serialized).not.toContain("HIDDEN-HR-FIELD");
      shared.conversation.hr!.draft.goals[0].title = "changed";
      expect(hr.draft.goals[0].title).not.toBe("changed");
    }
  );

  it("shows the previous final version during unpublished corrections, without HR recipient/reference or internal reason", () => {
    const submitted = hrWorkspace("submitted");
    let correction = command(submitted, {
      type: "correct",
      reason: "INTERNAL-CORRECTION-REASON",
    } as HrCommand);
    const content = completeHrContent();
    content.summary = "MANAGER-UNPUBLISHED-CORRECTION";
    correction = command(correction, { type: "save", content } as HrCommand);
    correction.conversations[0].confirmedAt = HR_NOW;
    Object.assign(correction.conversations[0].hr!.versions[0], {
      privateNote: "HIDDEN-VERSION-FIELD",
    });
    Object.assign(correction.conversations[0].hr!.versions[0].content, {
      privateNote: "HIDDEN-VERSION-FIELD",
    });
    Object.assign(correction.conversations[0].hr!.versions[0].review, {
      privateNote: "HIDDEN-VERSION-FIELD",
    });
    const shared = sanitizeSharedConversation(correction, HR_CONVERSATION);
    const hr = shared.conversation.hr!;
    expect(shared.hrReviewPending).toBe(true);
    expect(hr.status).toBe("finalized");
    expect(hr.draft.summary).toBe(
      submitted.conversations[0].hr!.versions[0].content.summary
    );
    expect(hr.draftRevision).toBe(hr.versions[0].review.draftRevision);
    expect(hr.handovers).toEqual([]);
    expect(shared.conversation.confirmedAt).toBeUndefined();
    expect(hrRecordSchema.safeParse(hr).success).toBe(true);
    const serialized = JSON.stringify(shared);
    for (const hidden of [
      "HR intern",
      "HR-PRIVATE-REFERENCE",
      "INTERNAL-CORRECTION-REASON",
      "MANAGER-UNPUBLISHED-CORRECTION",
      "HIDDEN-VERSION-FIELD",
      "TOP-SECRET",
    ])
      expect(serialized).not.toContain(hidden);
  });
});

describe("strict bounded HR schemas and backward compatibility", () => {
  it.each(statuses)(
    "validates complete canonical %s workspace and shared records",
    status => {
      const workspace = hrWorkspace(status);
      expect(workspaceSchema.safeParse(workspace).success).toBe(true);
      const shared = sanitizeSharedConversation(workspace, HR_CONVERSATION);
      if (shared.conversation.hr)
        expect(hrRecordSchema.safeParse(shared.conversation.hr).success).toBe(
          true
        );
    }
  );
  it("accepts old workspaces without HR and internal empty drafts", () => {
    expect(workspaceSchema.safeParse(workspaceFixture()).success).toBe(true);
    const workspace = workspaceFixture();
    workspace.conversations[0].status = "completed";
    expect(
      workspaceSchema.safeParse(hrCommand(workspace, "create")).success
    ).toBe(true);
  });
  it("rejects unknown command/review/content fields, bad lengths, duplicate goals and invalid dates", () => {
    const content = completeHrContent();
    expect(
      hrContentSchema.safeParse({ ...content, privateNotes: "no" }).success
    ).toBe(false);
    expect(
      hrCommandSchema.safeParse({
        type: "finalize",
        conversationId: HR_CONVERSATION,
        actorName: "forged",
      }).success
    ).toBe(false);
    expect(
      hrReviewInputSchema.safeParse({
        ...reviewInput(hrWorkspace()),
        reviewerName: "forged",
      }).success
    ).toBe(false);
    for (const value of [
      "2026-02-30",
      "2026-13-01",
      "2026-01-00",
      "2026-12-01T12:00:00Z",
    ])
      expect(
        hrContentSchema.safeParse({ ...content, periodStart: value }).success
      ).toBe(false);
    expect(
      hrContentSchema.safeParse({ ...content, summary: "x".repeat(10_001) })
        .success
    ).toBe(false);
    expect(
      hrContentSchema.safeParse({
        ...content,
        goals: [{ ...content.goals[0], support: "x".repeat(2001) }],
      }).success
    ).toBe(false);
    expect(
      hrContentSchema.safeParse({
        ...content,
        goals: Array.from({ length: HR_LIMITS.goals + 1 }, (_, i) => ({
          ...content.goals[0],
          id: String(i),
        })),
      }).success
    ).toBe(false);
    expect(
      hrReviewInputSchema.safeParse({
        ...reviewInput(hrWorkspace()),
        draftRevision: 0,
      }).success
    ).toBe(false);
    expect(
      hrReviewInputSchema.safeParse({
        ...reviewInput(hrWorkspace()),
        outcome: "changes_requested",
        changeRequest: " ",
      }).success
    ).toBe(false);
  });
  it("rejects forged history structure, missing final review and duplicated handovers", () => {
    const mutations: ((record: HrRecord) => void)[] = [
      record => {
        record.versions[0].version = 2;
      },
      record => {
        record.review = undefined;
      },
      record => {
        record.review!.draftRevision += 1;
      },
      record => {
        record.handovers.push(record.handovers[0]);
      },
      record => {
        record.handovers[0].version = 2;
      },
      record => {
        record.required = false;
      },
      record => {
        record.versions[0].content.summary = "";
      },
    ];
    for (const mutate of mutations) {
      const record = hrWorkspace("submitted").conversations[0].hr!;
      mutate(record);
      expect(hrRecordSchema.safeParse(record).success).toBe(false);
    }
  });
});

describe("HR workflow edge protection", () => {
  it("requires an explicit reopen before marking a published change request as unnecessary", () => {
    const requested = hrWorkspace("changes_requested");
    expect(() =>
      command(requested, { type: "setRequired", required: false } as HrCommand)
    ).toThrow();
    const reopened = hrCommand(requested, "reopen");
    expect(
      command(reopened, { type: "setRequired", required: false } as HrCommand)
        .conversations[0].hr!.required
    ).toBe(false);
  });
  it("rejects distinct goal IDs mapping to the same action without modifying the workspace", () => {
    const workspace = hrWorkspace("reviewed");
    const goals = workspace.conversations[0].hr!.draft.goals;
    goals.push({ ...goals[0], id: "hr-goal-a" });
    const before = structuredClone(workspace);
    expect(() => hrCommand(workspace, "finalize")).toThrow(
      "eindeutigen Massnahmen"
    );
    expect(workspace).toEqual(before);
  });
});
