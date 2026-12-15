import { createHash, randomBytes, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import type { HrContent, HrRecord, HrReview, HrVersion } from "../shared/hr";
import type {
  Conversation,
  SharedConversation,
  Workspace,
} from "../shared/teamraum";
import { introQuestionsOf, isCustomTopicId } from "../shared/mag";
import { LIMITS, tokenSchema } from "./teamraum.schema";

export const SHARE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
export const INVALID_SHARE_MESSAGE = "Freigabe ist ungültig oder abgelaufen.";

export function invalidShare(): never {
  throw new TRPCError({ code: "NOT_FOUND", message: INVALID_SHARE_MESSAGE });
}

export function hashShareToken(token: string): string {
  // Validate even when called outside the router. Never include a supplied token in errors.
  if (!tokenSchema.safeParse(token).success) invalidShare();
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function generateShareToken() {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    tokenHash: hashShareToken(token),
    expiresAt: new Date(Date.now() + SHARE_LIFETIME_MS),
  };
}

export function requireConversation(
  data: Workspace,
  conversationId: string
): Conversation {
  const conversation = data.conversations.find(
    item => item.id === conversationId
  );
  if (
    !conversation ||
    conversation.archivedAt ||
    !data.people.some(person => person.id === conversation.personId)
  )
    invalidShare();
  return conversation;
}

/** Official HR fields only, including nested objects. Unknown/private fields are never spread. */
function sharedHrContent(content: HrContent): HrContent {
  return {
    companyName: content.companyName,
    ...(content.companyLogo ? { companyLogo: content.companyLogo } : {}),
    employeeName: content.employeeName,
    employeeNumber: content.employeeNumber,
    department: content.department,
    role: content.role,
    managerName: content.managerName,
    conversationDate: content.conversationDate,
    conversationType: content.conversationType,
    periodStart: content.periodStart,
    periodEnd: content.periodEnd,
    ...(content.opening !== undefined ? { opening: content.opening } : {}),
    summary: content.summary,
    achievements: content.achievements,
    challenges: content.challenges,
    managerFeedback: content.managerFeedback,
    employeeFeedback: content.employeeFeedback,
    development: content.development,
    ...(content.topics
      ? {
          topics: content.topics.map(topic => ({
            id: topic.id,
            title: topic.title,
            text: topic.text,
            ...(topic.employeeText !== undefined
              ? { employeeText: topic.employeeText }
              : {}),
            ...(topic.employeeShared ? { employeeShared: true as const } : {}),
          })),
        }
      : {}),
    employeeStatement: content.employeeStatement,
    goals: content.goals.map(goal => ({
      id: goal.id,
      title: goal.title,
      successCriteria: goal.successCriteria,
      owner: goal.owner,
      due: goal.due,
      support: goal.support,
    })),
  };
}
function sharedHrReview(review: HrReview): HrReview {
  return {
    draftRevision: review.draftRevision,
    outcome: review.outcome,
    statement: review.statement,
    changeRequest: review.changeRequest,
    reviewedAt: review.reviewedAt,
    reviewerName: review.reviewerName,
    method: review.method,
  };
}
function sharedHrVersion(version: HrVersion): HrVersion {
  return {
    version: version.version,
    content: sharedHrContent(version.content),
    finalizedAt: version.finalizedAt,
    finalizedBy: version.finalizedBy,
    review: sharedHrReview(version.review),
    correctionReason: version.correctionReason,
  };
}
export function sanitizeSharedHr(source: HrRecord): HrRecord | undefined {
  const latest = source.versions.at(-1);
  const publishedDraft = ["review", "reviewed", "changes_requested"].includes(
    source.status
  );
  // No internal draft is published before requestReview. During corrections, the old final
  // snapshot remains visible instead of the unapproved replacement or its internal reason.
  if (!publishedDraft && !latest) return undefined;
  const record: HrRecord = {
    required: source.required,
    status: publishedDraft
      ? source.status
      : source.status === "submitted"
        ? "submitted"
        : "finalized",
    draft: sharedHrContent(publishedDraft ? source.draft : latest!.content),
    draftRevision: publishedDraft
      ? source.draftRevision
      : latest!.review.draftRevision,
    versions: source.versions.map(sharedHrVersion),
    handovers: [], // Recipient, channel, references and internal handover metadata are not shared.
    correctionReason: publishedDraft
      ? source.correctionReason
      : latest!.correctionReason,
  };
  const review = publishedDraft ? source.review : latest!.review;
  if (review) record.review = sharedHrReview(review);
  if (publishedDraft && source.reviewRequestedAt)
    record.reviewRequestedAt = source.reviewRequestedAt;
  return record;
}

/** Explicit whitelist, not object spreading: private/unknown fields cannot cross this boundary. */
/** Own MAG points on this agenda: the employee's client needs their wording to show them. */
function usedCustomTopics(data: Workspace, source: Conversation) {
  const used = new Set(
    source.agenda.map(item => item.topic).filter(isCustomTopicId)
  );
  const magCustom = (data.magTemplate?.custom ?? []).filter(item =>
    used.has(item.id)
  );
  return magCustom.length ? { magCustom } : {};
}
export function sanitizeSharedConversation(
  data: Workspace,
  conversationId: string
): SharedConversation {
  const source = requireConversation(data, conversationId);
  const person = data.people.find(item => item.id === source.personId)!;
  const conversation: Conversation = {
    id: source.id,
    personId: source.personId,
    type: source.type,
    title: source.title,
    date: source.date,
    duration: source.duration,
    location: source.location,
    status: source.status,
    // The manager's rating and note on a point are deliberately not copied here.
    agenda: source.agenda.map(item => ({
      id: item.id,
      text: item.text,
      author: item.author,
      priority: item.priority,
      done: item.done,
      ...(item.topic !== undefined ? { topic: item.topic } : {}),
    })),
    notes: source.notes
      .filter(note => note.visibility === "shared")
      .map(note => ({
        id: note.id,
        text: note.text,
        visibility: "shared",
        tag: note.tag,
        createdAt: note.createdAt,
      })),
  };
  if (source.preparationDeadline !== undefined)
    conversation.preparationDeadline = source.preparationDeadline;
  // The check-in (energy, workload, blocker) belongs to the manager's private opening and is not copied.
  if (!source.hr && source.confirmedAt !== undefined)
    conversation.confirmedAt = source.confirmedAt;
  if (source.completedAt !== undefined)
    conversation.completedAt = source.completedAt;
  if (source.hr) {
    const hr = sanitizeSharedHr(source.hr);
    if (hr) conversation.hr = hr;
  }
  return {
    conversation,
    introQuestions: introQuestionsOf(data, source),
    ...usedCustomTopics(data, source),
    person: {
      name: person.name,
      initials: person.initials,
      role: person.role,
      color: person.color,
    },
    ...(source.hr?.status === "draft" ? { hrReviewPending: true } : {}),
    actions: data.actions
      .filter(
        action =>
          action.conversationId === source.id &&
          action.personId === source.personId
      )
      .map(action => ({
        id: action.id,
        personId: action.personId,
        conversationId: action.conversationId,
        title: action.title,
        owner: action.owner,
        due: action.due,
        done: action.done,
        ...(action.progress !== undefined ? { progress: action.progress } : {}),
        ...(action.progressNote !== undefined
          ? { progressNote: action.progressNote }
          : {}),
        ...(action.support !== undefined ? { support: action.support } : {}),
      })),
  };
}

export function addEmployeeAgenda(
  data: Workspace,
  conversationId: string,
  text: string,
  priority: "normal" | "high"
): void {
  const conversation = requireConversation(data, conversationId);
  if (conversation.status !== "planned" && conversation.status !== "active") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Agenda kann nur vor Gesprächsabschluss ergänzt werden.",
    });
  }
  if (conversation.agenda.length >= LIMITS.agenda) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Agenda-Limit erreicht.",
    });
  }
  conversation.agenda.push({
    id: randomUUID(),
    text,
    priority,
    author: "employee",
    done: false,
  });
}

export function confirmEmployeeConversation(
  data: Workspace,
  conversationId: string
): void {
  const conversation = requireConversation(data, conversationId);
  if (conversation.hr) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message:
        "Bitte das HR-Protokoll über die separate Protokollprüfung prüfen. Dies dokumentiert gelesen/besprochen, nicht Einverständnis.",
    });
  }
  if (conversation.status !== "completed") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Nur abgeschlossene Gespräche können bestätigt werden.",
    });
  }
  // Keep the first confirmation timestamp on repeated requests.
  conversation.confirmedAt ??= new Date().toISOString();
}

export function setEmployeeAction(
  data: Workspace,
  conversationId: string,
  actionId: string,
  done: boolean
): void {
  const conversation = requireConversation(data, conversationId);
  const action = data.actions.find(
    item =>
      item.id === actionId &&
      item.conversationId === conversation.id &&
      item.personId === conversation.personId &&
      item.owner === "employee"
  );
  if (!action) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Massnahme kann über diese Freigabe nicht geändert werden.",
    });
  }
  action.done = done;
  if (action.progress !== undefined) action.progress = done ? "done" : "open";
}
