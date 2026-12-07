import type { Conversation, Workspace } from "@shared/teamraum";
import type { HrGoal } from "@shared/hr";
import { hrGoalActionId } from "@shared/hrLogic";

/** Existing goals, including actions created by an earlier final version, are not imported twice. */
export function importableHrActions(
  workspace: Workspace,
  conversation: Conversation,
  goals: HrGoal[]
) {
  const linkedIds = new Set(
    goals.map(goal => hrGoalActionId(workspace, conversation, goal))
  );
  return workspace.actions.filter(
    action =>
      action.conversationId === conversation.id &&
      action.personId === conversation.personId &&
      !action.done &&
      !linkedIds.has(action.id)
  );
}
