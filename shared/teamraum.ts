import type { HrRecord } from './hr';

export type ConversationType =
  | "Weekly 1-on-1"
  | "Entwicklungsgespräch"
  | "Jahresgespräch"
  | "Onboarding";
export type Person = {
  id: string;
  name: string;
  role: string;
  email: string;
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
};
export type Note = {
  id: string;
  text: string;
  visibility: "shared" | "private";
  tag: "feedback" | "entwicklung" | "massnahme" | "hr";
  createdAt: string;
};
export type Conversation = {
  id: string;
  personId: string;
  type: ConversationType;
  title: string;
  date: string;
  duration: number;
  location: string;
  status: "planned" | "active" | "completed";
  agenda: AgendaItem[];
  notes: Note[];
  preparationDeadline?: string;
  energy?: number;
  workload?: string;
  blocker?: string;
  confirmedAt?: string;
  completedAt?: string;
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
};
export type Template = {
  id: string;
  name: ConversationType;
  description: string;
  duration: number;
  topics: string[];
  color: string;
};
export type Workspace = {
  people: Person[];
  conversations: Conversation[];
  actions: ActionItem[];
  templates: Template[];
};
export type SharedConversation = {
  conversation: Conversation;
  person: Pick<Person, "name" | "initials" | "role" | "color">;
  actions: ActionItem[];
  hrReviewPending?: boolean;
};
export const uid = () => crypto.randomUUID();
export const isOverdue = (action: ActionItem) =>
  !action.done && action.due < new Date().toLocaleDateString("sv-SE");
export const formatDate = (
  date: string,
  options: Intl.DateTimeFormatOptions = { day: "2-digit", month: "short" }
) =>
  new Intl.DateTimeFormat("de-CH", options).format(
    new Date(date.length === 10 ? `${date}T12:00:00` : date)
  );
