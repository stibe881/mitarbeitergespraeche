import type { Conversation, Workspace } from "./teamraum";
import { companySettings } from "./collaboration";
export type SubmissionSummary = {
  id: string;
  conversationId: string;
  version: number;
  status: "pending" | "received" | "needs_changes";
  submittedAt: string;
  response?: string | null;
};
export type NextStep = {
  id: string;
  title: string;
  detail: string;
  who: "manager" | "employee" | "hr";
  kind:
    | "preparation"
    | "protocol"
    | "review"
    | "finalize"
    | "handover"
    | "receipt"
    | "goal";
  href: string;
  due: string;
  urgent: boolean;
  personName: string;
};
export function requiresHr(workspace: Workspace, conversation: Conversation) {
  if (conversation.hrRemovedAt) return false;
  return (
    conversation.hr?.required ??
    companySettings(workspace).hrRequired[conversation.type]
  );
}
const dateOnly = (now: Date) => now.toLocaleDateString("sv-SE");
const addDays = (base: string, days: number) => {
  const d = new Date(base.length === 10 ? `${base}T12:00:00` : base);
  if (!Number.isFinite(d.getTime())) return "";
  d.setDate(d.getDate() + days);
  return dateOnly(d);
};
export function retentionCutoff(
  workspace: Workspace,
  now = new Date()
): string {
  const months = companySettings(workspace).retentionMonths;
  const date = new Date(now.getFullYear(), now.getMonth() - months, 1, 12);
  date.setDate(
    Math.min(
      now.getDate(),
      new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
    )
  );
  return dateOnly(date);
}
export function retentionDue(workspace: Workspace, now = new Date()) {
  const cutoff = retentionCutoff(workspace, now);
  return workspace.conversations.filter(
    c =>
      c.status === "completed" &&
      !c.archivedAt &&
      (c.completedAt || c.date).slice(0, 10) < cutoff
  );
}
/** Application-owned in-app reminders are derived from persisted state; no background send is implied. */
export function nextSteps(
  workspace: Workspace,
  submissions: SubmissionSummary[] = [],
  now = new Date()
): NextStep[] {
  const settings = companySettings(workspace),
    today = dateOnly(now),
    lead = addDays(today, settings.reminders.leadDays);
  const items: NextStep[] = [];
  const personName = (id: string) =>
    workspace.people.find(p => p.id === id)?.name || "Mitarbeitende";
  for (const c of workspace.conversations) {
    if (c.archivedAt) continue;
    const name = personName(c.personId);
    const add = (step: Omit<NextStep, "personName">) =>
      items.push({ ...step, personName: name });
    if (c.status !== "completed") {
      const due = (c.preparationDeadline || c.date).slice(0, 10);
      if (due <= lead)
        add({
          id: `prep-${c.id}`,
          title: "Gespräch vorbereiten",
          detail: c.type,
          who: "manager",
          kind: "preparation",
          href: `/gespraech/${c.id}`,
          due,
          urgent: due < today,
        });
      continue;
    }
    if (!requiresHr(workspace, c)) continue;
    const h = c.hr,
      href = `/hr-protokoll/${c.id}`,
      base = (c.completedAt || c.date).slice(0, 10);
    if (!h || h.status === "draft" || h.status === "changes_requested")
      add({
        id: `draft-${c.id}`,
        title:
          h?.status === "changes_requested"
            ? "Änderungswunsch bearbeiten"
            : "HR-Protokoll ergänzen",
        detail:
          h?.review?.changeRequest ||
          "Ergebnisse prüfen und Entwurf freigeben.",
        who: "manager",
        kind: "protocol",
        href,
        due: base,
        urgent: h?.status === "changes_requested",
      });
    else if (h.status === "review") {
      const due = addDays(
        h.reviewRequestedAt || c.completedAt || c.date,
        settings.reminders.reviewDays
      );
      add({
        id: `review-${c.id}`,
        title: "Mitarbeitendenprüfung ausstehend",
        detail: "Die beteiligte Person ist am Zug.",
        who: "employee",
        kind: "review",
        href,
        due,
        urgent: due < today,
      });
    } else if (h.status === "reviewed")
      add({
        id: `final-${c.id}`,
        title: "Geprüfte Fassung finalisieren",
        detail: "Die Rückmeldung liegt vor.",
        who: "manager",
        kind: "finalize",
        href,
        due: base,
        urgent: false,
      });
    else if (h.status === "finalized")
      add({
        id: `send-${c.id}`,
        title: "Finale Version an HR übergeben",
        detail: "Geschützter HR-Eingang oder betrieblicher Kanal.",
        who: "manager",
        kind: "handover",
        href,
        due: base,
        urgent: false,
      });
    const latest = h?.versions.at(-1)?.version;
    const s = submissions.find(
      s => s.conversationId === c.id && s.version === latest
    );
    if (s && s.status !== "received")
      add({
        id: `receipt-${s.id}`,
        title:
          s.status === "needs_changes"
            ? "HR-Rückmeldung bearbeiten"
            : "HR-Eingangsbestätigung offen",
        detail: s.response || "Übergeben ist noch nicht durch HR bestätigt.",
        who: s.status === "needs_changes" ? "manager" : "hr",
        kind: "receipt",
        href,
        due: s.submittedAt.slice(0, 10),
        urgent: s.status === "needs_changes",
      });
  }
  for (const a of workspace.actions) {
    if (
      a.done ||
      workspace.conversations.find(c => c.id === a.conversationId)?.archivedAt
    )
      continue;
    if (a.due > lead && a.progress !== "blocked") continue;
    items.push({
      id: `goal-${a.id}`,
      title:
        a.progress === "blocked"
          ? "Blockiertes Ziel klären"
          : a.due < today
            ? "Überfälliges Ziel nachhalten"
            : "Ziel wird fällig",
      detail: a.title,
      who: a.owner,
      kind: "goal",
      href: `/massnahmen?person=${encodeURIComponent(a.personId)}`,
      due: a.due,
      urgent: a.progress === "blocked" || a.due < today,
      personName: personName(a.personId),
    });
  }
  return items.sort(
    (a, b) =>
      Number(b.urgent) - Number(a.urgent) ||
      a.due.localeCompare(b.due) ||
      a.title.localeCompare(b.title)
  );
}
