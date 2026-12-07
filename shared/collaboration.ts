import type { ConversationType, Workspace } from "./teamraum";
export type CompanySettings = {
  name: string;
  logoDataUrl: string;
  defaultDepartment: string;
  hrRequired: Record<ConversationType, boolean>;
  retentionMonths: number;
  reminders: { enabled: boolean; leadDays: number; reviewDays: number };
};
export const defaultCompanySettings = (): CompanySettings => ({
  name: "",
  logoDataUrl: "",
  defaultDepartment: "",
  hrRequired: {
    "Weekly 1-on-1": false,
    Entwicklungsgespräch: true,
    Jahresgespräch: true,
    Onboarding: false,
  },
  retentionMonths: 60,
  reminders: { enabled: true, leadDays: 3, reviewDays: 7 },
});
export const companySettings = (workspace: Workspace): CompanySettings =>
  workspace.company ?? defaultCompanySettings();
export type AccessRole = "employee" | "hr";
export type SubmissionStatus = "pending" | "received" | "needs_changes";
export type ActionProgress = "open" | "in_progress" | "blocked" | "done";
export const actionProgressLabels: Record<ActionProgress, string> = {
  open: "Offen",
  in_progress: "In Arbeit",
  blocked: "Blockiert",
  done: "Erledigt",
};
