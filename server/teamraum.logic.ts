import { createHash, randomBytes, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import type {
  Conversation,
  SharedConversation,
  Workspace,
} from "../shared/teamraum";
import { LIMITS, tokenSchema } from "./teamraum.schema";

export const SHARE_LIFETIME_MS = 14 * 24 * 60 * 60 * 1000;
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
    !data.people.some(person => person.id === conversation.personId)
  )
    invalidShare();
  return conversation;
}

/** Explicit whitelist, not object spreading: private/unknown fields cannot cross this boundary. */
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
    agenda: source.agenda.map(item => ({
      id: item.id,
      text: item.text,
      author: item.author,
      priority: item.priority,
      done: item.done,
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
  if (source.energy !== undefined) conversation.energy = source.energy;
  if (source.workload !== undefined) conversation.workload = source.workload;
  if (source.blocker !== undefined) conversation.blocker = source.blocker;
  if (source.confirmedAt !== undefined)
    conversation.confirmedAt = source.confirmedAt;
  if (source.completedAt !== undefined)
    conversation.completedAt = source.completedAt;
  return {
    conversation,
    person: {
      name: person.name,
      initials: person.initials,
      role: person.role,
      color: person.color,
    },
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
}
