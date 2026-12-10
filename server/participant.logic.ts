import { TRPCError } from "@trpc/server";
import type { ParticipantInput } from "../shared/mag";
import type {
  Conversation,
  ParticipantAccess,
  Workspace,
} from "../shared/teamraum";

/** What an additional participant may see of a conversation. Never notes, ratings or people. */
export type SharedParticipation = {
  conversationId: string;
  title: string;
  type: Conversation["type"];
  date: string;
  duration: number;
  location: string;
  status: Conversation["status"];
  access: ParticipantAccess;
  /** Name of the person the conversation is with; every attendee knows who it is about. */
  about: string;
  /** Only for "view" and "write"; "present" gets the appointment but no content. */
  agenda?: {
    id: string;
    text: string;
    priority: "normal" | "high";
    done: boolean;
  }[];
};

export function participationsFor(
  data: Workspace,
  personId: string
): SharedParticipation[] {
  const result: SharedParticipation[] = [];
  for (const conversation of data.conversations) {
    if (conversation.archivedAt) continue;
    const entry = conversation.participants?.find(p => p.personId === personId);
    const subject = data.people.find(p => p.id === conversation.personId);
    if (!entry || !subject) continue;
    result.push({
      conversationId: conversation.id,
      title: conversation.title,
      type: conversation.type,
      date: conversation.date,
      duration: conversation.duration,
      location: conversation.location,
      status: conversation.status,
      access: entry.access,
      about: subject.name,
      ...(entry.access === "present"
        ? {}
        : {
            agenda: conversation.agenda.map(item => ({
              id: item.id,
              text: item.text,
              priority: item.priority,
              done: item.done,
            })),
          }),
    });
  }
  return result;
}

/** The conversation, but only for a person with write access; one answer for every refusal. */
export function writableConversation(
  data: Workspace,
  personId: string,
  conversationId: string
): Conversation {
  const conversation = data.conversations.find(
    item => item.id === conversationId
  );
  const entry = conversation?.participants?.find(p => p.personId === personId);
  if (!conversation || conversation.archivedAt || entry?.access !== "write")
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Der Zugriff ist nicht verfügbar.",
    });
  if (conversation.status === "completed")
    throw new TRPCError({
      code: "FORBIDDEN",
      message:
        "Das Gespräch ist abgeschlossen und kann nicht mehr geändert werden.",
    });
  return conversation;
}

/** Keeps only texts for agenda points that exist, trimmed, and nothing that is empty. */
export function cleanParticipantInput(
  conversation: Conversation,
  input: ParticipantInput
): ParticipantInput {
  const items: ParticipantInput["items"] = {};
  for (const point of conversation.agenda) {
    const text = input.items[point.id]?.trim();
    if (text) items[point.id] = text;
  }
  return { items };
}
