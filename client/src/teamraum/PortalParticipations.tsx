import { useEffect, useState } from "react";
import { CalendarDays, Clock3, Lock, MapPin, Users } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { formatDate, participantAccessLabels } from "@shared/teamraum";
import type { SharedParticipation } from "../../../server/participant.logic";
import { Badge, Button } from "./ui";
import "./mag.css";

/** Conversations the person attends as an additional participant. */
export default function PortalParticipations({
  items,
  membershipId,
}: {
  items: SharedParticipation[];
  membershipId: string;
}) {
  const sorted = [...items].sort((a, b) =>
    a.status === b.status
      ? a.date.localeCompare(b.date)
      : a.status === "completed"
        ? 1
        : -1
  );
  const inputs = trpc.portal.participantInputs.useQuery(
    { membershipId },
    { enabled: items.some(item => item.access === "write") }
  );
  if (!sorted.length) return null;
  return (
    <section className="portal-team" aria-label="Weitere Gespräche">
      <h2>
        <Users size={18} />
        Gespräche, an denen du beteiligt bist
      </h2>
      {sorted.map(item => (
        <Participation
          key={item.conversationId}
          item={item}
          membershipId={membershipId}
          saved={inputs.data?.[item.conversationId]?.items}
          ready={!inputs.isLoading}
          onSaved={() => void inputs.refetch()}
        />
      ))}
    </section>
  );
}

function Participation({
  item,
  membershipId,
  saved,
  ready,
  onSaved,
}: {
  item: SharedParticipation;
  membershipId: string;
  saved?: Record<string, string>;
  ready: boolean;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!touched) setDraft(saved ?? {});
  }, [saved, touched]);
  const save = trpc.portal.participantInputSave.useMutation({
    onSuccess: () => {
      setTouched(false);
      onSaved();
      toast.success("Gespeichert. Nur du und die Führungsperson sehen das.");
    },
    onError: error => toast.error(error.message),
  });
  const writable = item.access === "write" && item.status !== "completed";
  return (
    <article className="panel participation-card">
      <div>
        <h3>
          {item.title} · {item.about}
        </h3>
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
            <>
              <textarea
                aria-label={`Dein Beitrag zu ${point.text}`}
                maxLength={5000}
                disabled={!ready}
                value={draft[point.id] ?? ""}
                onChange={e => {
                  setTouched(true);
                  setDraft(prev => ({ ...prev, [point.id]: e.target.value }));
                }}
                placeholder="Dein Beitrag zu diesem Punkt"
              />
            </>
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
            disabled={!touched || save.isPending}
            onClick={() =>
              save.mutate({
                membershipId,
                conversationId: item.conversationId,
                data: { items: draft },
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
