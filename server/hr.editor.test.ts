import { describe, expect, it } from "vitest";
import { importableHrActions } from "../client/src/teamraum/hrEditor";
import { createDemo } from "../client/src/teamraum/seed";
import { applyHrCommand, applyHrReview } from "../shared/hrLogic";
import {
  hrCommand,
  hrWorkspace,
  reviewInput,
  HR_ACTOR,
  HR_CONVERSATION,
  HR_NOW,
} from "./hr.test-fixtures";

describe("HR editor integration regressions", () => {
  it("does not re-import goals created as actions by a previous final version", () => {
    let w = hrWorkspace("finalized");
    const snapshot = structuredClone(w.conversations[0].hr!.versions[0]);
    w = applyHrCommand(
      w,
      {
        type: "correct",
        conversationId: HR_CONVERSATION,
        reason: "Ziel präzisieren",
      },
      HR_ACTOR,
      HR_NOW
    );
    const c = w.conversations[0];
    expect(w.actions.some(a => a.id === "hr-goal-a")).toBe(true);
    expect(
      importableHrActions(w, c, c.hr!.draft.goals).some(
        a => a.id === "hr-goal-a"
      )
    ).toBe(false);
    w = hrCommand(w, "requestReview");
    w = applyHrReview(
      w,
      HR_CONVERSATION,
      reviewInput(w),
      "Testperson A",
      "personal_link",
      HR_NOW
    );
    w = hrCommand(w, "finalize");
    expect(w.conversations[0].hr!.versions).toHaveLength(2);
    expect(w.conversations[0].hr!.versions[0]).toEqual(snapshot);
  });
  it("does not import an existing directly linked action or another persons action", () => {
    const w = hrWorkspace();
    const c = w.conversations[0];
    const g = c.hr!.draft.goals[0];
    w.actions.push({
      id: g.id,
      title: g.title,
      personId: c.personId,
      conversationId: c.id,
      owner: "employee",
      due: g.due,
      done: false,
    });
    w.actions.push({
      id: "other-person",
      title: "Unrelated",
      personId: "someone-else",
      conversationId: c.id,
      owner: "employee",
      due: g.due,
      done: false,
    });
    const ids = importableHrActions(w, c, c.hr!.draft.goals).map(a => a.id);
    expect(ids).not.toContain(g.id);
    expect(ids).not.toContain("other-person");
  });
  it("can record a selected old-version handover during correction without changing its draft status", () => {
    let w = hrWorkspace("finalized");
    const snapshot = structuredClone(w.conversations[0].hr!.versions[0]);
    w = applyHrCommand(
      w,
      {
        type: "correct",
        conversationId: HR_CONVERSATION,
        reason: "Präzisierung",
      },
      HR_ACTOR,
      HR_NOW
    );
    w = applyHrCommand(
      w,
      {
        type: "handover",
        conversationId: HR_CONVERSATION,
        version: 1,
        recipient: "HR intern",
        handedOverAt: "2026-12-06",
        channel: "paper",
        reference: "Nachtrag",
      },
      HR_ACTOR,
      HR_NOW
    );
    expect(w.conversations[0].hr!.status).toBe("draft");
    expect(w.conversations[0].hr!.handovers[0].version).toBe(1);
    expect(w.conversations[0].hr!.versions[0]).toEqual(snapshot);
  });
  it("runs the prepared demo through review and finalisation without duplicate actions", () => {
    let w = createDemo();
    const id = "past1";
    const find = () => w.conversations.find(c => c.id === id)!;
    w = applyHrCommand(
      w,
      { type: "requestReview", conversationId: id },
      "Stibe Gross (Demo)"
    );
    w = applyHrReview(
      w,
      id,
      {
        draftRevision: find().hr!.draftRevision,
        outcome: "disagreed",
        statement: "Mehr Vorbereitungszeit gewünscht",
        changeRequest: "",
      },
      "Jonas Keller",
      "demo"
    );
    w = applyHrCommand(
      w,
      { type: "finalize", conversationId: id },
      "Stibe Gross (Demo)"
    );
    expect(find().hr!.versions[0].review.outcome).toBe("disagreed");
    expect(
      w.actions.filter(a => a.title === "Tech-Talk im Team vorbereiten")
    ).toHaveLength(1);
  });
});
