import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import type { Workspace } from "../shared/teamraum";
import { LIMITS } from "./teamraum.schema";

/** What one participant may see of a team meeting. Private notes and other people's names stay out. */
export type SharedTeamMeeting = {
  id: string;
  title: string;
  date: string;
  duration: number;
  location: string;
  status: "planned" | "completed";
  participantCount: number;
  agenda: {
    id: string;
    text: string;
    author: "manager" | "employee";
    mine: boolean;
    priority: "normal" | "high";
    done: boolean;
  }[];
  notes: { id: string; text: string; createdAt: string }[];
};

/** A participant may propose at most this many points per meeting. */
export const PROPOSALS_PER_PERSON = 5;

export function teamMeetingsFor(
  data: Workspace,
  personId: string
): SharedTeamMeeting[] {
  return (data.teamMeetings ?? [])
    .filter(
      meeting =>
        !meeting.archivedAt && meeting.participantIds.includes(personId)
    )
    .map(meeting => ({
      id: meeting.id,
      title: meeting.title,
      date: meeting.date,
      duration: meeting.duration,
      location: meeting.location,
      status: meeting.status,
      participantCount: meeting.participantIds.length,
      agenda: meeting.agenda.map(item => ({
        id: item.id,
        text: item.text,
        author: item.author,
        mine: item.proposedBy === personId,
        priority: item.priority,
        done: item.done,
      })),
      notes: meeting.notes
        .filter(note => note.visibility === "shared")
        .map(note => ({
          id: note.id,
          text: note.text,
          createdAt: note.createdAt,
        })),
    }));
}

export function proposeTeamAgenda(
  data: Workspace,
  personId: string,
  meetingId: string,
  text: string,
  priority: "normal" | "high"
): void {
  const meeting = (data.teamMeetings ?? []).find(item => item.id === meetingId);
  // The same answer for "does not exist" and "not invited": nothing about others leaks.
  if (
    !meeting ||
    meeting.archivedAt ||
    !meeting.participantIds.includes(personId)
  )
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Der Zugriff ist nicht verfügbar.",
    });
  if (meeting.status !== "planned")
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Die Agenda kann nach dem Meeting nicht mehr ergänzt werden.",
    });
  if (
    meeting.agenda.length >= LIMITS.agenda ||
    meeting.agenda.filter(item => item.proposedBy === personId).length >=
      PROPOSALS_PER_PERSON
  )
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Agenda-Limit erreicht.",
    });
  meeting.agenda.push({
    id: randomUUID(),
    text,
    author: "employee",
    proposedBy: personId,
    priority,
    done: false,
  });
}
