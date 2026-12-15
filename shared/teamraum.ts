import type { HrRecord } from "./hr";
import type { MagTemplate, MagTopic } from "./mag";
import type { ActionProgress, CompanySettings } from "./collaboration";

export type ConversationType =
  | "Weekly 1-on-1"
  | "Entwicklungsgespräch"
  | "Jahresgespräch"
  | "Onboarding";
export const CONVERSATION_TYPES: readonly ConversationType[] = [
  "Weekly 1-on-1",
  "Entwicklungsgespräch",
  "Jahresgespräch",
  "Onboarding",
];
export type Person = {
  id: string;
  name: string;
  role: string;
  email: string;
  employeeNumber?: string;
  department?: string;
  initials: string;
  color: string;
  focus: string;
  lastMeeting: string | null;
};
export type AgendaItem = {
  id: string;
  text: string;
  author: "manager" | "employee";
  priority: "normal" | "high";
  done: boolean;
  /** Catalogue point of the MAG template (shared/mag.ts); the text stays editable. */
  topic?: string;
  /** The manager's own assessment of this point. Never leaves the manager's workspace. */
  managerRating?: number;
  managerNote?: string;
};
export type Note = {
  id: string;
  text: string;
  visibility: "shared" | "private";
  tag: "feedback" | "entwicklung" | "massnahme" | "hr";
  createdAt: string;
};
/** How far an additional person may take part in a conversation. */
export type ParticipantAccess = "present" | "view" | "write";
export const participantAccessLabels: Record<ParticipantAccess, string> = {
  present: "Nur anwesend",
  view: "Agenda einsehen",
  write: "Agenda ergänzen",
};
/** An additional person (besides the one the conversation is with). */
export type Participant = { personId: string; access: ParticipantAccess };
export type Conversation = {
  id: string;
  personId: string;
  /** Further people taking part; see ParticipantAccess for what each may see or write. */
  participants?: Participant[];
  type: ConversationType;
  title: string;
  date: string;
  duration: number;
  location: string;
  status: "planned" | "active" | "completed";
  agenda: AgendaItem[];
  notes: Note[];
  /** The manager's planned opening. Never shared with the employee; prefilled into the HR record. */
  opening?: string;
  /** What the manager noted under the two Einstieg questions while talking. Private; prefilled into the HR record. */
  introNotes?: { feeling?: string; formative?: string };
  /** The manager's private notes during the conversation; never part of a share or the HR record. */
  meetingNote?: string;
  /**
   * This conversation's own wording of the two Einstieg questions. Only set while the employee has
   * not answered; absent means the workspace's wording applies.
   */
  introQuestions?: { feeling: string; formative: string };
  preparationDeadline?: string;
  /** Set by the manager when the preparation is done; see shared/preparation.ts. */
  preparedAt?: string;
  /** The manager removed the HR protocol; the conversation no longer counts as pending for HR. */
  hrRemovedAt?: string;
  energy?: number;
  workload?: string;
  blocker?: string;
  confirmedAt?: string;
  completedAt?: string;
  archivedAt?: string;
  hr?: HrRecord;
};
export type ActionItem = {
  id: string;
  personId: string;
  conversationId: string;
  title: string;
  owner: "manager" | "employee";
  due: string;
  done: boolean;
  progress?: ActionProgress;
  progressNote?: string;
  support?: string;
};
export type Template = {
  id: string;
  name: ConversationType;
  description: string;
  duration: number;
  topics: string[];
  color: string;
};
/** A point on a team meeting's agenda; `proposedBy` is the person who put it forward. */
export type TeamAgendaItem = {
  id: string;
  text: string;
  author: "manager" | "employee";
  proposedBy?: string;
  priority: "normal" | "high";
  done: boolean;
};
/** A meeting of the whole team (or part of it). Not bound to a single person. */
export type TeamMeeting = {
  id: string;
  title: string;
  date: string;
  duration: number;
  location: string;
  status: "planned" | "completed";
  participantIds: string[];
  agenda: TeamAgendaItem[];
  notes: Note[];
  completedAt?: string;
  archivedAt?: string;
};
/** Frame for team meetings; unlike the conversation templates it has no fixed type name. */
export type TeamMeetingTemplate = {
  description: string;
  duration: number;
  topics: string[];
};
export const defaultTeamMeetingTemplate = (): TeamMeetingTemplate => ({
  description:
    "Gemeinsam als Team: Prioritäten klären, Hindernisse sehen, Beschlüsse festhalten.",
  duration: 45,
  topics: [
    "Rückblick auf die letzte Zeit",
    "Aktuelle Prioritäten",
    "Hindernisse & Unterstützung",
    "Neuigkeiten aus dem Unternehmen",
    "Verschiedenes",
  ],
});
export type Workspace = {
  people: Person[];
  conversations: Conversation[];
  actions: ActionItem[];
  templates: Template[];
  teamMeetings?: TeamMeeting[];
  teamMeetingTemplate?: TeamMeetingTemplate;
  /** The manager's wording of the two Einstieg questions; the standard applies where absent. */
  introQuestions?: { feeling: string; formative: string };
  /** Own points of the MAG template and standard points hidden from the picker. */
  magTemplate?: MagTemplate;
  company?: CompanySettings;
};
export type SharedConversation = {
  conversation: Conversation;
  person: Pick<Person, "name" | "initials" | "role" | "color">;
  actions: ActionItem[];
  hrReviewPending?: boolean;
  /** The Einstieg questions in force, so the employee sees the manager's wording. */
  introQuestions?: { feeling: string; formative: string };
  /** Definitions of own MAG points that are on this agenda, so the employee sees their wording. */
  magCustom?: MagTopic[];
};
/** Length limit of the manager's opening (Conversation.opening and HrContent.opening). */
export const OPENING_MAX_LENGTH = 2000;
export const uid = () => crypto.randomUUID();
/**
 * A new conversation is titled with its type. When the type is changed later, a title that names
 * the old type (or is just a type name) follows it; a title the manager wrote freely stays.
 */
export function retitleForType(
  title: string,
  previousType: string,
  nextType: string,
  knownTypes: readonly string[] = []
): string {
  if (previousType === nextType && !knownTypes.includes(title)) return title;
  if (knownTypes.includes(title)) return nextType;
  return title.includes(previousType)
    ? title.split(previousType).join(nextType)
    : title;
}
export const isOverdue = (action: ActionItem) =>
  !action.done && action.due < new Date().toLocaleDateString("sv-SE");

/** Legacy actions keep their existing done flag as the source of truth. */
export const actionProgress = (action: ActionItem): ActionProgress =>
  action.done
    ? "done"
    : action.progress === "done"
      ? "open"
      : (action.progress ?? "open");

export type ActionProgressUpdate = {
  progress: ActionProgress;
  progressNote: string;
  support: string;
};

/** Editing progress never changes the action's identity or its original conversation. */
export function withActionProgress(
  action: ActionItem,
  update: ActionProgressUpdate
): ActionItem {
  return { ...action, ...update, done: update.progress === "done" };
}

/** Automatic follow-up is a view of original actions, not a copy into the new agenda. */
export function previousOpenActions(
  workspace: Workspace,
  conversation: Conversation
): ActionItem[] {
  const previous = new Set(
    workspace.conversations
      .filter(
        item =>
          item.id !== conversation.id &&
          item.personId === conversation.personId &&
          !item.archivedAt &&
          item.date < conversation.date
      )
      .map(item => item.id)
  );
  return workspace.actions
    .filter(
      action =>
        action.personId === conversation.personId &&
        !action.done &&
        previous.has(action.conversationId)
    )
    .sort(
      (a, b) =>
        a.due.localeCompare(b.due) || a.title.localeCompare(b.title, "de-CH")
    );
}

export const formatDate = (
  date: string,
  options: Intl.DateTimeFormatOptions = { day: "2-digit", month: "short" }
) =>
  new Intl.DateTimeFormat("de-CH", options).format(
    new Date(date.length === 10 ? `${date}T12:00:00` : date)
  );
