import type { AgendaItem, Conversation, Workspace } from "./teamraum";
import { companySettings } from "./collaboration";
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
/** One agenda point of the conversation and what was officially recorded about it. */
export type HrTopic = { id: string; title: string; text: string };
export type HrContent = {
  companyName: string;
  companyLogo?: string;
  employeeName: string;
  employeeNumber: string;
  department: string;
  role: string;
  managerName: string;
  conversationDate: string;
  conversationType: string;
  periodStart: string;
  periodEnd: string;
  /** The manager's opening, prefilled from the preparation. Absent on older records. */
  opening?: string;
  summary: string;
  achievements: string;
  challenges: string;
  managerFeedback: string;
  employeeFeedback: string;
  development: string;
  /** Per agenda point. Absent on records written before this existed. */
  topics?: HrTopic[];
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
  method: "personal_link" | "demo" | "account";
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
  reviewRequestedAt?: string;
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

export const COMPANY_LOGO_MAX_LENGTH = 350_000;
/** Embedded image data only: never accept URLs, SVG or a misleading image MIME type. */
export function isEmbeddedCompanyLogo(value: unknown): value is string {
  if (typeof value !== "string" || value.length > COMPANY_LOGO_MAX_LENGTH)
    return false;
  const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(
    value
  );
  if (!match || match[2].length % 4 !== 0) return false;
  return match[1] === "png"
    ? match[2].startsWith("iVBORw0KGgo")
    : match[2].startsWith("/9j/");
}

export const hrReviewMethodLabel: Record<HrReview["method"], string> = {
  personal_link: "Persönlicher Freigabelink",
  demo: "Demo-Simulation",
  account: "Angemeldetes Mitarbeitendenkonto",
};

/**
 * The record follows the agenda: one entry per agenda point, in agenda order, keeping the text
 * already written. An entry whose point is gone stays at the end while it has text, so nothing
 * that was written is lost silently.
 */
export function syncHrTopics(
  agenda: readonly AgendaItem[],
  topics: readonly HrTopic[] = []
): HrTopic[] {
  const written = new Map(topics.map(topic => [topic.id, topic]));
  const current = agenda.map(item => ({
    id: item.id,
    title: item.text,
    text: written.get(item.id)?.text ?? "",
  }));
  const known = new Set(agenda.map(item => item.id));
  const orphans = topics.filter(
    topic => !known.has(topic.id) && topic.text.trim() !== ""
  );
  return [...current, ...orphans];
}
export function initialHr(
  workspace: Workspace,
  conversation: Conversation,
  managerName: string
): HrRecord {
  const person = workspace.people.find(p => p.id === conversation.personId)!;
  const company = companySettings(workspace);
  const date = conversation.date.slice(0, 10);
  return {
    // Workspaces without saved company settings preserve the historical HR workflow.
    required: workspace.company ? company.hrRequired[conversation.type] : true,
    status: "draft",
    draftRevision: 1,
    versions: [],
    handovers: [],
    correctionReason: "",
    draft: {
      companyName: company.name,
      ...(isEmbeddedCompanyLogo(company.logoDataUrl)
        ? { companyLogo: company.logoDataUrl }
        : {}),
      employeeName: person.name,
      employeeNumber: person.employeeNumber || "",
      department: person.department || company.defaultDepartment,
      role: person.role,
      managerName,
      conversationDate: date,
      conversationType: conversation.type,
      periodStart: `${date.slice(0, 4)}-01-01`,
      periodEnd: date,
      ...(conversation.opening?.trim()
        ? { opening: conversation.opening.trim() }
        : {}),
      summary: "",
      achievements: "",
      challenges: "",
      managerFeedback: "",
      employeeFeedback: "",
      development: "",
      topics: syncHrTopics(conversation.agenda),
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
  ];
  // The results may be written per agenda point instead of as one summary.
  const hasTopicText = (content.topics ?? []).some(
    topic => topic.text.trim() !== ""
  );
  if (!content.summary.trim() && !hasTopicText)
    fields.push(["", "Gesprächsergebnisse"]);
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
