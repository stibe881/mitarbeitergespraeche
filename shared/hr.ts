import type { Conversation, Workspace } from "./teamraum";
export type HrStatus =
  | "draft"
  | "review"
  | "changes_requested"
  | "reviewed"
  | "finalized"
  | "submitted";
export type HrGoal = {
  id: string;
  title: string;
  successCriteria: string;
  owner: "manager" | "employee";
  due: string;
  support: string;
};
export type HrContent = {
  companyName: string;
  employeeName: string;
  employeeNumber: string;
  department: string;
  role: string;
  managerName: string;
  conversationDate: string;
  conversationType: string;
  periodStart: string;
  periodEnd: string;
  summary: string;
  achievements: string;
  challenges: string;
  managerFeedback: string;
  employeeFeedback: string;
  development: string;
  goals: HrGoal[];
  employeeStatement: string;
};
export type HrReview = {
  draftRevision: number;
  outcome: "acknowledged" | "disagreed" | "changes_requested";
  statement: string;
  changeRequest: string;
  reviewedAt: string;
  reviewerName: string;
  method: "personal_link" | "demo";
};
export type HrVersion = {
  version: number;
  content: HrContent;
  finalizedAt: string;
  finalizedBy: string;
  review: HrReview;
  correctionReason: string;
};
export type HrHandover = {
  version: number;
  recipient: string;
  handedOverAt: string;
  channel: "email" | "hr_system" | "paper" | "other";
  reference: string;
  recordedAt: string;
  recordedBy: string;
};
export type HrRecord = {
  required: boolean;
  status: HrStatus;
  draft: HrContent;
  draftRevision: number;
  review?: HrReview;
  versions: HrVersion[];
  handovers: HrHandover[];
  correctionReason: string;
};
export type HrCommand =
  | { type: "create"; conversationId: string }
  | { type: "save"; conversationId: string; content: HrContent }
  | { type: "requestReview"; conversationId: string }
  | { type: "reopen"; conversationId: string }
  | { type: "finalize"; conversationId: string }
  | { type: "correct"; conversationId: string; reason: string }
  | { type: "setRequired"; conversationId: string; required: boolean }
  | {
      type: "handover";
      conversationId: string;
      version: number;
      recipient: string;
      handedOverAt: string;
      channel: HrHandover["channel"];
      reference: string;
    };
export type HrReviewInput = {
  draftRevision: number;
  outcome: HrReview["outcome"];
  statement: string;
  changeRequest: string;
};
export const hrStatusLabel: Record<HrStatus, string> = {
  draft: "Protokoll offen",
  review: "Zur Prüfung",
  changes_requested: "Änderungswunsch",
  reviewed: "Geprüft",
  finalized: "Finalisiert",
  submitted: "An HR übergeben",
};
export const hrStatusTone: Record<HrStatus, string> = {
  draft: "neutral",
  review: "blue",
  changes_requested: "amber",
  reviewed: "sage",
  finalized: "purple",
  submitted: "sage",
};
export function initialHr(
  workspace: Workspace,
  conversation: Conversation,
  managerName: string
): HrRecord {
  const person = workspace.people.find(p => p.id === conversation.personId)!;
  const date = conversation.date.slice(0, 10);
  return {
    required: true,
    status: "draft",
    draftRevision: 1,
    versions: [],
    handovers: [],
    correctionReason: "",
    draft: {
      companyName: "",
      employeeName: person.name,
      employeeNumber: "",
      department: "",
      role: person.role,
      managerName,
      conversationDate: date,
      conversationType: conversation.type,
      periodStart: `${date.slice(0, 4)}-01-01`,
      periodEnd: date,
      summary: "",
      achievements: "",
      challenges: "",
      managerFeedback: "",
      employeeFeedback: "",
      development: "",
      employeeStatement: "",
      goals: [],
    },
  };
}
export function hrMissingFields(content: HrContent): string[] {
  const fields: [string, string][] = [
    [content.companyName, "Unternehmen"],
    [content.employeeName, "Name der Mitarbeitenden"],
    [content.employeeNumber, "Personalnummer"],
    [content.department, "Abteilung"],
    [content.role, "Funktion"],
    [content.managerName, "Vorgesetzte Person"],
    [content.conversationDate, "Gesprächsdatum"],
    [content.periodStart, "Zeitraum von"],
    [content.periodEnd, "Zeitraum bis"],
    [content.summary, "Gesprächsergebnisse"],
  ];
  const missing = fields
    .filter(([value]) => !value.trim())
    .map(([, label]) => label);
  if (
    content.periodStart &&
    content.periodEnd &&
    content.periodEnd < content.periodStart
  )
    missing.push("Gültiger Beurteilungszeitraum");
  for (const [i, g] of content.goals.entries()) {
    if (!g.title.trim() || !g.successCriteria.trim() || !g.due)
      missing.push(
        `Vollständiges Ziel ${i + 1} (Titel, Erfolgskriterium, Termin)`
      );
  }
  return missing;
}
export function latestHrVersion(hr?: HrRecord): HrVersion | undefined {
  return hr?.versions.at(-1);
}
export function isHrPending(c: Conversation): boolean {
  return (
    c.status === "completed" &&
    c.hr?.required !== false &&
    !["submitted"].includes(c.hr?.status || "draft")
  );
}
