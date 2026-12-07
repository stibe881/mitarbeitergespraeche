import { useState, type FormEvent } from "react";
import {
  Check,
  Clock3,
  CalendarDays,
  LockKeyhole,
  MessageSquare,
  Plus,
  ShieldCheck,
  Users,
  ArrowRight,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Avatar, Badge, Button, Empty } from "./ui";
import { formatDate } from "@shared/teamraum";
import HrSharedReview from "./HrSharedReview";
export default function SharedPage({ token }: { token: string }) {
  const [text, setText] = useState(""),
    [priority, setPriority] = useState<"normal" | "high">("normal");
  const utils = trpc.useUtils();
  const query = trpc.shares.get.useQuery({ token }, { retry: false });
  const refreshed = () => {
    void utils.shares.get.invalidate({ token });
  };
  const add = trpc.shares.addAgenda.useMutation({
    onSuccess: () => {
      setText("");
      refreshed();
      toast.success("Dein Thema wurde zur Agenda hinzugefügt");
    },
    onError: () => toast.error("Thema konnte nicht gespeichert werden."),
  });
  const confirm = trpc.shares.confirm.useMutation({
    onSuccess: () => {
      refreshed();
      toast.success("Protokoll bestätigt");
    },
    onError: () => toast.error("Bestätigung fehlgeschlagen."),
  });
  const action = trpc.shares.setAction.useMutation({
    onSuccess: refreshed,
    onError: () => toast.error("Massnahme konnte nicht aktualisiert werden."),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) add.mutate({ token, text: text.trim(), priority });
  };
  return (
    <div className="shared-page">
      <header className="shared-topbar">
        <a href="/" className="brand">
          <img src="/logo.svg" alt="" />
          <span>
            teamraum<span className="brand-dot">.</span>
          </span>
        </a>
        <span>
          <ShieldCheck size={15} />
          Geschützter Gesprächsraum
        </span>
      </header>
      <main className="shared-content">
        {query.isLoading ? (
          <div className="panel">
            <Empty
              title="Euer Gespräch wird geladen"
              text="Einen Moment bitte."
            />
          </div>
        ) : query.error || !query.data ? (
          <div className="panel">
            <Empty
              title="Dieser Gesprächsraum ist nicht verfügbar."
              text="Der Link ist abgelaufen, wurde widerrufen oder ist ungültig. Bitte frage deine vorgesetzte Person nach einem neuen Link."
              action={
                <Button
                  variant="secondary"
                  onClick={() => void query.refetch()}
                >
                  Erneut versuchen
                </Button>
              }
            />
          </div>
        ) : (
          (() => {
            const { conversation: c, person: p, actions } = query.data;
            const completed = c.status === "completed";
            return (
              <>
                <div className="shared-intro">
                  <div className="eyebrow">
                    {completed
                      ? "GEMEINSAM FESTGEHALTEN"
                      : "DEINE PERSPEKTIVE ZÄHLT"}
                  </div>
                  <Avatar person={p} size="lg" />
                  <h1>
                    {completed
                      ? "Euer Gespräch. Eure nächsten Schritte."
                      : "Gut vorbereitet ins Gespräch."}
                  </h1>
                  <p>
                    {p.name} · {c.type}
                  </p>
                  <div className="shared-meeting-meta">
                    <span>
                      <CalendarDays size={14} />
                      {formatDate(c.date, {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </span>
                    <span>
                      <Clock3 size={14} />
                      {formatDate(c.date, {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}{" "}
                      · {c.duration} Min.
                    </span>
                  </div>
                  {c.location && <p className="muted">{c.location}</p>}
                </div>
                <section className="panel shared-section">
                  <div className="section-title">
                    <h2>Unsere Agenda</h2>
                    <Badge tone={completed ? "sage" : "neutral"}>
                      {completed ? "Abgeschlossen" : "Gemeinsam vorbereiten"}
                    </Badge>
                  </div>
                  {c.preparationDeadline && !completed && (
                    <div className="info-box">
                      Bitte ergänze deine Themen bis{" "}
                      {formatDate(c.preparationDeadline, {
                        day: "numeric",
                        month: "long",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      .
                    </div>
                  )}
                  {c.agenda.map(a => (
                    <div className="shared-agenda-item" key={a.id}>
                      <span className={`task-check ${a.done ? "checked" : ""}`}>
                        {a.done && <Check size={12} />}
                      </span>
                      <div>
                        <strong>{a.text}</strong>
                        <small>
                          {a.author === "employee"
                            ? "Von dir"
                            : "Von deiner vorgesetzten Person"}
                          {a.priority === "high" ? " · Priorität" : ""}
                        </small>
                      </div>
                    </div>
                  ))}
                  {!completed && (
                    <form onSubmit={submit} className="shared-agenda-form">
                      <label className="field">
                        Was möchtest du besprechen?
                        <input
                          maxLength={500}
                          required
                          value={text}
                          onChange={e => setText(e.target.value)}
                          placeholder="Dein Thema für unser Gespräch …"
                        />
                      </label>
                      <div>
                        <label>
                          <input
                            type="checkbox"
                            checked={priority === "high"}
                            onChange={e =>
                              setPriority(e.target.checked ? "high" : "normal")
                            }
                          />
                          Ist mir besonders wichtig
                        </label>
                        <Button
                          type="submit"
                          disabled={add.isPending || !text.trim()}
                        >
                          <Plus size={15} />
                          Thema hinzufügen
                        </Button>
                      </div>
                    </form>
                  )}
                </section>
                <section className="panel shared-section">
                  <h2>Notizen & Erkenntnisse</h2>
                  {c.notes.length ? (
                    c.notes.map(n => (
                      <article className="protocol-note" key={n.id}>
                        <span className="tag-chip">#{n.tag}</span>
                        <p>{n.text}</p>
                      </article>
                    ))
                  ) : (
                    <p className="muted">
                      Hier erscheinen eure gemeinsam geteilten Notizen.
                    </p>
                  )}
                </section>
                <section className="panel shared-section">
                  <h2>Verbindliche nächste Schritte</h2>
                  {actions.map(a => (
                    <div className="protocol-action" key={a.id}>
                      <button
                        disabled={a.owner !== "employee" || action.isPending}
                        title={
                          a.owner === "manager"
                            ? "Aufgabe der vorgesetzten Person"
                            : "Status deiner Massnahme ändern"
                        }
                        className={`task-check ${a.done ? "checked" : ""}`}
                        aria-label={`${a.title} ${a.done ? "wieder öffnen" : "erledigen"}`}
                        onClick={() =>
                          action.mutate({
                            token,
                            actionId: a.id,
                            done: !a.done,
                          })
                        }
                      >
                        {a.done && <Check size={12} />}
                      </button>
                      <div>
                        <strong>{a.title}</strong>
                        <p>
                          {a.owner === "employee" ? "Du" : "Vorgesetzte Person"}{" "}
                          · bis{" "}
                          {formatDate(a.due, { day: "numeric", month: "long" })}
                        </p>
                      </div>
                      <Badge tone={a.done ? "sage" : "neutral"}>
                        {a.done ? "Erledigt" : "Offen"}
                      </Badge>
                    </div>
                  ))}
                  {actions.length === 0 && (
                    <p className="muted">Noch keine Massnahmen festgehalten.</p>
                  )}
                </section>
                {c.hr && <HrSharedReview conversation={c} token={token} />}
                {query.data.hrReviewPending && !c.hr && (
                  <div className="info-box">
                    Das offizielle HR-Protokoll ist noch in Vorbereitung. Du
                    erhältst den Entwurf zur Prüfung, sobald er freigegeben ist.
                  </div>
                )}
                {completed && !c.hr && !query.data.hrReviewPending && (
                  <section className="shared-confirm panel">
                    <ShieldCheck size={26} />
                    <div>
                      <h3>
                        {c.confirmedAt
                          ? "Gemeinsam bestätigt."
                          : "Passt das für dich?"}
                      </h3>
                      <p>
                        {c.confirmedAt
                          ? "Du hast dieses Protokoll bestätigt."
                          : "Mit deiner Bestätigung hältst du fest, dass das Protokoll euer Gespräch richtig wiedergibt."}
                      </p>
                    </div>
                    <Button
                      disabled={!!c.confirmedAt || confirm.isPending}
                      onClick={() => confirm.mutate({ token })}
                    >
                      <Check size={16} />
                      {c.confirmedAt ? "Bestätigt" : "Protokoll bestätigen"}
                    </Button>
                  </section>
                )}
                <p className="shared-privacy">
                  <LockKeyhole size={13} />
                  Dieser persönliche Link ermöglicht nur Zugriff auf dieses
                  Gespräch. Termine legt deine vorgesetzte Person fest. Bitte
                  gib den Link nicht weiter.
                </p>
              </>
            );
          })()
        )}
      </main>
      <footer className="shared-footer">
        teamraum. · Mehr Raum für gute Gespräche.
      </footer>
    </div>
  );
}
