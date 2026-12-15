import { isCustomTopicId, magTopic } from "./mag";
import type { Conversation } from "./teamraum";

export type Preparation = {
  /**
   * Ready for the conversation. With MAG points on the agenda this follows the manager's own
   * assessments alone (all of them recorded); without, the manager's explicit confirmation.
   */
  prepared: boolean;
  /** The agenda has MAG points, so readiness follows the assessments, not a confirmation. */
  byAssessment: boolean;
  /** Not prepared although the preparation deadline has passed. */
  overdue: boolean;
  /** Facts worth a glance, e.g. how many MAG points already carry the manager's own rating. */
  hints: string[];
  /** Whether the hints show something done ("ok") or still open ("open"); "none" for no MAG points. */
  assessment: "ok" | "open" | "none";
  tone: "sage" | "amber" | "rose";
  label: string;
};

/**
 * A template fills the agenda on its own, so a full agenda says nothing about preparation.
 * With MAG points, "ready" therefore means every point carries the manager's own assessment;
 * without, it follows the manager's own confirmation.
 */
export function preparationOf(
  conversation: Conversation,
  now: number = Date.now()
): Preparation {
  // The feedback to the manager is the employee's alone, so it is not part of the manager's count.
  const points = conversation.agenda.filter(
    item =>
      (magTopic(item.topic) || isCustomTopicId(item.topic)) &&
      !magTopic(item.topic)?.employeeOnly
  );
  const assessed = points.filter(
    item =>
      item.managerRating !== undefined || (item.managerNote ?? "").trim() !== ""
  ).length;
  const fromEmployee = conversation.agenda.filter(
    item => item.author === "employee"
  ).length;
  const hints: string[] = [];
  if (points.length)
    hints.push(`Eigene MAG-Einschätzung ${assessed} von ${points.length}`);
  if (fromEmployee)
    hints.push(
      fromEmployee === 1
        ? "1 Thema von der Mitarbeitenden Person"
        : `${fromEmployee} Themen von der Mitarbeitenden Person`
    );
  const byAssessment = points.length > 0;
  const prepared = byAssessment
    ? assessed === points.length
    : Boolean(conversation.preparedAt);
  const deadline = conversation.preparationDeadline
    ? Date.parse(conversation.preparationDeadline)
    : NaN;
  const overdue = !prepared && Number.isFinite(deadline) && deadline < now;
  return {
    prepared,
    byAssessment,
    overdue,
    hints,
    assessment: !byAssessment ? "none" : prepared ? "ok" : "open",
    tone: prepared ? "sage" : overdue ? "rose" : "amber",
    label: prepared
      ? "Bereit fürs Gespräch"
      : overdue
        ? "Vorbereitung überfällig"
        : "In Vorbereitung",
  };
}
