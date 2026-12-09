import { useState, type FormEvent } from "react";
import { CalendarDays, Clock3, Flag, MapPin, Plus, Users } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { formatDate } from "@shared/teamraum";
import type { SharedTeamMeeting } from "../../../server/teamMeeting.logic";
import { Badge, Button } from "./ui";
import "./teammeeting.css";

/** The team meetings a participant is invited to: agenda, shared notes, and own proposals. */
export default function PortalTeamMeetings({
  meetings,
  membershipId,
  refresh,
}: {
  meetings: SharedTeamMeeting[];
  membershipId: string;
  refresh: () => void;
}) {
  const sorted = [...meetings].sort((a, b) =>
    a.status === b.status
      ? a.status === "planned"
        ? a.date.localeCompare(b.date)
        : b.date.localeCompare(a.date)
      : a.status === "planned"
        ? -1
        : 1
  );
  if (!sorted.length) return null;
  return (
    <section className="portal-team" aria-label="Teammeetings">
      <h2>
        <Users size={18} />
        Teammeetings
      </h2>
      {sorted.map(meeting => (
        <Meeting
          key={meeting.id}
          meeting={meeting}
          membershipId={membershipId}
          refresh={refresh}
        />
      ))}
    </section>
  );
}

function Meeting({
  meeting,
  membershipId,
  refresh,
}: {
  meeting: SharedTeamMeeting;
  membershipId: string;
  refresh: () => void;
}) {
  const utils = trpc.useUtils();
  const [text, setText] = useState("");
  const [priority, setPriority] = useState<"normal" | "high">("normal");
  const propose = trpc.portal.employeeTeamAgenda.useMutation({
    onSuccess: () => {
      setText("");
      setPriority("normal");
      refresh();
      toast.success("Dein Thema wurde vorgeschlagen.");
    },
    onError: () => {
      void utils.portal.access.invalidate();
      refresh();
    },
  });
  const planned = meeting.status === "planned";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim() && planned && !propose.isPending)
      propose.mutate({
        membershipId,
        meetingId: meeting.id,
        text: text.trim(),
        priority,
      });
  };
  return (
    <article className="panel portal-team-meeting">
      <header>
        <div>
          <h3>{meeting.title}</h3>
          <p>
            <span>
              <CalendarDays size={13} />
              {formatDate(meeting.date, {
                weekday: "long",
                day: "numeric",
                month: "long",
              })}
            </span>
            <span>
              <Clock3 size={13} />
              {formatDate(meeting.date, {
                hour: "2-digit",
                minute: "2-digit",
              })}{" "}
              · {meeting.duration} Min.
            </span>
            {meeting.location && (
              <span>
                <MapPin size={13} />
                {meeting.location}
              </span>
            )}
            <span>
              <Users size={13} />
              {meeting.participantCount} Teilnehmende
            </span>
          </p>
        </div>
        <Badge tone={planned ? "blue" : "sage"}>
          {planned ? "Geplant" : "Abgeschlossen"}
        </Badge>
      </header>
      <h4>Agenda</h4>
      {meeting.agenda.length ? (
        <ul className="portal-team-agenda">
          {meeting.agenda.map(item => (
            <li key={item.id} className={item.done ? "done" : ""}>
              <span>{item.text}</span>
              <small>
                {item.mine
                  ? "Dein Vorschlag"
                  : item.author === "employee"
                    ? "Aus dem Team"
                    : "Von deiner vorgesetzten Person"}
                {item.priority === "high" && (
                  <span className="priority-label">
                    <Flag size={10} />
                    Priorität
                  </span>
                )}
              </small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tm-hint">Noch keine Agendapunkte.</p>
      )}
      {planned && (
        <form className="portal-team-form" onSubmit={submit}>
          <input
            maxLength={500}
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder="Thema für das Teammeeting vorschlagen …"
            aria-label="Thema vorschlagen"
          />
          <select
            value={priority}
            onChange={e => setPriority(e.target.value as "normal" | "high")}
            aria-label="Priorität"
          >
            <option value="normal">Normal</option>
            <option value="high">Wichtig</option>
          </select>
          <Button type="submit" disabled={!text.trim() || propose.isPending}>
            <Plus size={14} />
            Vorschlagen
          </Button>
        </form>
      )}
      {meeting.notes.length > 0 && (
        <>
          <h4>Notizen &amp; Beschlüsse</h4>
          {meeting.notes.map(note => (
            <p key={note.id} className="portal-team-note">
              {note.text}
            </p>
          ))}
        </>
      )}
    </article>
  );
}
