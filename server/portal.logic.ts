import { TRPCError } from "@trpc/server";
import type { AccessRole, ActionProgress } from "../shared/collaboration";
import { companySettings } from "../shared/collaboration";
import { isRatedTopic, type EmployeeInput } from "../shared/mag";
import type { Conversation, Workspace } from "../shared/teamraum";
import { participationsFor } from "./participant.logic";
import { teamMeetingsFor } from "./teamMeeting.logic";
import {
  requireConversation,
  sanitizeSharedConversation,
} from "./teamraum.logic";

export const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
export function unavailable(): never {
  throw new TRPCError({
    code: "NOT_FOUND",
    message: "Der Zugriff ist nicht verfügbar.",
  });
}
export function invalidInput(): never {
  throw new TRPCError({
    code: "BAD_REQUEST",
    message: "Die Angaben sind ungültig oder unvollständig.",
  });
}
export type GrantScope = {
  ownerId: number;
  userId: number | null;
  role: AccessRole;
  personId: string;
  status: string;
};
export function requireMembership(
  grant: GrantScope | undefined,
  userId: number,
  ownerId: number,
  role: AccessRole
): GrantScope {
  if (
    !grant ||
    grant.userId !== userId ||
    grant.ownerId !== ownerId ||
    grant.status !== "active" ||
    grant.role !== role ||
    (role === "employee" && !grant.personId) ||
    (role === "hr" && grant.personId !== "")
  )
    unavailable();
  return grant;
}
export function requireClaim(
  grant: { status: string; expiresAt: Date; email: string; ownerId: number },
  actor: { id: number; email: string | null },
  now = new Date()
): void {
  if (
    grant.status !== "invited" ||
    grant.expiresAt <= now ||
    actor.id === grant.ownerId
  )
    unavailable();
  // Email comes only from the authenticated server identity. If the identity provider omitted
  // it, explicit owner activation still binds the visible account before any data is released.
  if (
    actor.email &&
    actor.email.trim().toLowerCase() !== grant.email.trim().toLowerCase()
  )
    unavailable();
}
export function employeeView(data: Workspace, personId: string) {
  const person = data.people.find(item => item.id === personId);
  if (!person) unavailable();
  return {
    companyName: companySettings(data).name,
    person: {
      name: person.name,
      role: person.role,
      initials: person.initials,
      color: person.color,
    },
    conversations: data.conversations
      .filter(item => item.personId === personId && !item.archivedAt)
      .map(item => sanitizeSharedConversation(data, item.id)),
    teamMeetings: teamMeetingsFor(data, personId),
    participations: participationsFor(data, personId),
  };
}
export function employeeConversation(
  data: Workspace,
  personId: string,
  conversationId: string
) {
  const conversation = requireConversation(data, conversationId);
  if (conversation.personId !== personId) unavailable();
  return conversation;
}
export function employeeAction(
  data: Workspace,
  personId: string,
  actionId: string,
  progress: ActionProgress,
  progressNote: string,
  support: string
) {
  if (
    !["open", "in_progress", "blocked", "done"].includes(progress) ||
    progressNote.length > 2000 ||
    support.length > 2000
  )
    invalidInput();
  const action = data.actions.find(
    item =>
      item.id === actionId &&
      item.personId === personId &&
      item.owner === "employee"
  );
  if (!action) unavailable();
  employeeConversation(data, personId, action.conversationId);
  Object.assign(action, {
    progress,
    progressNote,
    support,
    done: progress === "done",
  });
}
/**
 * Keeps only what belongs to the conversation: entries for agenda points that exist, a rating
 * only on points that take one, and nothing that is empty. The client is never trusted for this.
 */
export function cleanEmployeeInput(
  conversation: Conversation,
  input: EmployeeInput
): EmployeeInput {
  const items: EmployeeInput["items"] = {};
  for (const point of conversation.agenda) {
    const entry = input.items[point.id];
    if (!entry) continue;
    const rating = isRatedTopic(point.topic) ? entry.rating : null;
    const note = entry.note.trim();
    if (rating === null && !note) continue;
    items[point.id] = {
      rating,
      note,
      ...(entry.shared && note ? { shared: true } : {}),
    };
  }
  const intro = input.intro && {
    feeling: input.intro.feeling.trim(),
    formative: input.intro.formative.trim(),
  };
  return {
    general: {
      wellbeing: input.general.wellbeing.trim(),
      other: input.general.other.trim(),
    },
    ...(intro && (intro.feeling || intro.formative) ? { intro } : {}),
    items,
  };
}
export function archiveEligible(
  data: Workspace,
  conversationId: string,
  now = new Date()
) {
  const conversation = requireConversation(data, conversationId);
  const months = companySettings(data).retentionMonths;
  if (!Number.isInteger(months) || months < 12 || months > 120) invalidInput();
  const target = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months, 1)
  );
  const day = Math.min(
    now.getUTCDate(),
    new Date(
      Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)
    ).getUTCDate()
  );
  target.setUTCDate(day);
  target.setUTCHours(
    now.getUTCHours(),
    now.getUTCMinutes(),
    now.getUTCSeconds(),
    now.getUTCMilliseconds()
  );
  const completedAt = Date.parse(
    conversation.completedAt ??
      `${conversation.date.slice(0, 10)}T23:59:59.999Z`
  );
  if (
    conversation.status !== "completed" ||
    !Number.isFinite(completedAt) ||
    completedAt >= target.getTime()
  ) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "Das Gespräch kann erst nach Ablauf der Aufbewahrungsfrist archiviert werden.",
    });
  }
  return conversation;
}
