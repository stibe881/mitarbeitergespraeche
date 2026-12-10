import { CalendarDays, Clock3, Lock, MapPin } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { formatDate, participantAccessLabels } from "@shared/teamraum";
import type { SharedParticipation } from "../../../server/participant.logic";
import { Badge, Button } from "./ui";
import "./mag.css";

/** One conversation the person attends as an additional participant, with own fields per agenda point. */
export default function ParticipationCard({
  item,
  membershipId,
  saved,
  ready,
  draft,
  setDraft,
  onSaved,
}: {
  item: SharedParticipation;
  membershipId: string;
  saved?: Record<string, string>;
  ready: boolean;
  /** Unsaved text, kept by the parent so switching conversations does not lose it. */
  draft: Record<string, string> | null;
  setDraft: (next: Record<string, string> | null) => void;
  onSaved: () => void;
}) {
  const value = draft ?? saved ?? {};
  const save = trpc.portal.participantInputSave.useMutation({
    onSuccess: () => {
      setDraft(null);
      onSaved();
      toast.success("Gespeichert. Nur du und die Führungsperson sehen das.");
    },
    onError: error => toast.error(error.message),
  });
  const writable = item.access === "write" && item.status !== "completed";
  return (
    <article className="panel participation-card">
      <div>
        <span className="participation-kicker">
          Du bist beteiligt · Gespräch mit {item.about}
        </span>
        <h3>{item.title}</h3>
        <div className="participation-meta">
          <span>
            <CalendarDays size={13} />{" "}
            {formatDate(item.date, {
              weekday: "short",
              day: "numeric",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
          <span>
            <Clock3 size={13} /> {item.duration} Min.
          </span>
          {item.location && (
            <span>
              <MapPin size={13} /> {item.location}
            </span>
          )}
          <Badge tone="sage">{participantAccessLabels[item.access]}</Badge>
        </div>
      </div>
      {item.access === "present" && (
        <p className="tm-hint">Du bist als anwesende Person eingetragen.</p>
      )}
      {item.agenda?.map(point => (
        <div key={point.id} className="participation-point">
          <strong>{point.text}</strong>
          {writable && (
            <textarea
              aria-label={`Dein Beitrag zu ${point.text}`}
              maxLength={5000}
              disabled={!ready}
              value={value[point.id] ?? ""}
              onChange={e => setDraft({ ...value, [point.id]: e.target.value })}
              placeholder="Dein Beitrag zu diesem Punkt"
            />
          )}
        </div>
      ))}
      {item.access !== "present" && !item.agenda?.length && (
        <p className="tm-hint">Noch keine Agendapunkte vorhanden.</p>
      )}
      {writable && !!item.agenda?.length && (
        <div className="form-row">
          <span className="tm-hint">
            <Lock size={12} /> Nur du und die Führungsperson sehen deine
            Beiträge.
          </span>
          <Button
            disabled={!draft || save.isPending}
            onClick={() =>
              save.mutate({
                membershipId,
                conversationId: item.conversationId,
                data: { items: value },
              })
            }
          >
            Beiträge speichern
          </Button>
        </div>
      )}
      {item.access === "write" && item.status === "completed" && (
        <p className="tm-hint">Das Gespräch ist abgeschlossen.</p>
      )}
    </article>
  );
}
