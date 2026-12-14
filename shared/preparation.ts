import { magTopic } from "./mag";
import type { Conversation } from "./teamraum";

export type Preparation = {
  /** The manager confirmed the preparation (an explicit step, not derived from the agenda). */
  prepared: boolean;
  /** Not prepared although the preparation deadline has passed. */
  overdue: boolean;
  /** Facts worth a glance, e.g. how many MAG points already carry the manager's own rating. */
  hints: string[];
  tone: "sage" | "amber" | "rose";
  label: string;
};

/**
 * A template fills the agenda on its own, so a full agenda says nothing about preparation.
 * "Prepared" therefore only follows the manager's own confirmation; the hints are context.
 */
export function preparationOf(
  conversation: Conversation,
  now: number = Date.now()
): Preparation {
  // The feedback to the manager is the employee's alone, so it is not part of the manager's count.
  const points = conversation.agenda.filter(
    item => magTopic(item.topic) && !magTopic(item.topic)?.employeeOnly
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
  const prepared = Boolean(conversation.preparedAt);
  const deadline = conversation.preparationDeadline
    ? Date.parse(conversation.preparationDeadline)
    : NaN;
  const overdue = !prepared && Number.isFinite(deadline) && deadline < now;
  return {
    prepared,
    overdue,
    hints,
    tone: prepared ? "sage" : overdue ? "rose" : "amber",
    label: prepared
      ? "Vorbereitet"
      : overdue
        ? "Vorbereitung überfällig"
        : "Noch nicht vorbereitet",
  };
}
