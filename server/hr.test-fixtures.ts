import type { Workspace } from "../shared/teamraum";
import type { HrContent, HrRecord, HrReviewInput } from "../shared/hr";
import { applyHrCommand, applyHrReview } from "../shared/hrLogic";
import { workspaceFixture } from "./teamraum.test-fixtures";

export const HR_NOW = "2026-12-07T09:00:00.000Z";
export const HR_ACTOR = "Vorgesetzte Testperson";
export const HR_CONVERSATION = "conversation-a";
export function hrCommand(
  workspace: Workspace,
  type: "create" | "requestReview" | "reopen" | "finalize"
) {
  return applyHrCommand(
    workspace,
    { type, conversationId: HR_CONVERSATION },
    HR_ACTOR,
    HR_NOW
  );
}
export function completeHrContent(): HrContent {
  return {
    companyName: "Fiktive Firma AG",
    employeeName: "Testperson A",
    employeeNumber: "TEST-1",
    department: "Produkt",
    role: "Entwicklung",
    managerName: HR_ACTOR,
    conversationDate: "2026-12-01",
    conversationType: "Weekly 1-on-1",
    periodStart: "2026-01-01",
    periodEnd: "2026-12-01",
    summary: "Gemeinsam besprochene Ergebnisse.",
    achievements: "Erfolge",
    challenges: "Herausforderungen",
    managerFeedback: "Sachliche Rückmeldung",
    employeeFeedback: "Rückmeldung der Mitarbeitenden",
    development: "Weiterentwicklung",
    employeeStatement: "",
    goals: [
      {
        id: "goal-a",
        title: "Nächster Entwicklungsschritt",
        successCriteria: "Messbares Ergebnis",
        owner: "employee",
        due: "2026-12-20",
        support: "Zeit und Begleitung",
      },
    ],
  };
}
export function reviewInput(
  workspace: Workspace,
  outcome: HrReviewInput["outcome"] = "acknowledged"
): HrReviewInput {
  return {
    draftRevision: workspace.conversations[0].hr!.draftRevision,
    outcome,
    statement:
      outcome === "disagreed"
        ? "Ich sehe die Bewertung anders."
        : "Gelesen und besprochen.",
    changeRequest:
      outcome === "changes_requested" ? "Bitte das Ziel präzisieren." : "",
  };
}
export function hrWorkspace(status: HrRecord["status"] = "draft"): Workspace {
  const workspace = workspaceFixture();
  workspace.conversations[0].status = "completed";
  workspace.conversations[0].date = "2026-12-01";
  let next = hrCommand(workspace, "create");
  next = applyHrCommand(
    next,
    {
      type: "save",
      conversationId: HR_CONVERSATION,
      content: completeHrContent(),
    },
    HR_ACTOR,
    HR_NOW
  );
  if (status === "draft") return next;
  next = hrCommand(next, "requestReview");
  if (status === "review") return next;
  next = applyHrReview(
    next,
    HR_CONVERSATION,
    reviewInput(
      next,
      status === "changes_requested" ? "changes_requested" : "acknowledged"
    ),
    "Testperson A",
    "personal_link",
    HR_NOW
  );
  if (status === "reviewed" || status === "changes_requested") return next;
  next = hrCommand(next, "finalize");
  if (status === "finalized") return next;
  return applyHrCommand(
    next,
    {
      type: "handover",
      conversationId: HR_CONVERSATION,
      version: 1,
      recipient: "HR intern",
      handedOverAt: "2026-12-07",
      channel: "email",
      reference: "HR-PRIVATE-REFERENCE",
    },
    HR_ACTOR,
    HR_NOW
  );
}
