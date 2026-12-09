import { useState, type FormEvent } from "react";
import { Link, useLocation } from "wouter";
import {
  ArrowRight,
  CalendarDays,
  Check,
  Clock3,
  Flag,
  LockKeyhole,
  MapPin,
  MessageSquare,
  Pencil,
  Plus,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  defaultTeamMeetingTemplate,
  formatDate,
  uid,
  type TeamMeeting,
} from "@shared/teamraum";
import NotFound from "@/pages/NotFound";
import { useApp } from "./store";
import { Avatar, Badge, Button, Empty, Modal, PageHeading } from "./ui";
import "./teammeeting.css";

function useTeamMeetings() {
  const { workspace, setWorkspace } = useApp();
  const meetings = workspace.teamMeetings ?? [];
  const template =
    workspace.teamMeetingTemplate ?? defaultTeamMeetingTemplate();
  const update = (id: string, change: (m: TeamMeeting) => TeamMeeting) =>
    setWorkspace(prev => ({
      ...prev,
      teamMeetings: (prev.teamMeetings ?? []).map(m =>
        m.id === id ? change(m) : m
      ),
    }));
  return { workspace, setWorkspace, meetings, template, update };
}

function MeetingDialog({
  meeting,
  open,
  onClose,
  onSaved,
}: {
  meeting?: TeamMeeting;
  open: boolean;
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const { workspace: w, setWorkspace, template } = useTeamMeetings();
  const [title, setTitle] = useState(meeting?.title ?? "Teammeeting"),
    [date, setDate] = useState(
      meeting?.date.slice(0, 10) ?? new Date().toLocaleDateString("sv-SE")
    ),
    [time, setTime] = useState(meeting?.date.slice(11, 16) ?? "09:00"),
    [duration, setDuration] = useState(meeting?.duration ?? template.duration),
    [location, setLocation] = useState(meeting?.location ?? ""),
    [participants, setParticipants] = useState<string[]>(
      meeting?.participantIds ?? w.people.map(p => p.id)
    );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!participants.length) {
      toast.error("Bitte mindestens eine teilnehmende Person wählen.");
      return;
    }
    const base = {
      title: title.trim(),
      date: `${date}T${time}`,
      duration,
      location: location.trim(),
      participantIds: w.people
        .map(p => p.id)
        .filter(id => participants.includes(id)),
    };
    const id = meeting?.id ?? uid();
    setWorkspace(prev => ({
      ...prev,
      teamMeetings: meeting
        ? (prev.teamMeetings ?? []).map(m =>
            m.id === id ? { ...m, ...base } : m
          )
        : [
            ...(prev.teamMeetings ?? []),
            {
              id,
              ...base,
              status: "planned",
              agenda: template.topics.map(text => ({
                id: uid(),
                text,
                author: "manager" as const,
                priority: "normal" as const,
                done: false,
              })),
              notes: [],
            },
          ],
    }));
    toast.success(meeting ? "Teammeeting aktualisiert" : "Teammeeting geplant");
    onClose();
    onSaved?.(id);
  };
  const all = participants.length === w.people.length;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={meeting ? "Teammeeting bearbeiten" : "Teammeeting planen"}
      description="Das Team sieht Termin und Agenda in «Mein Bereich» und kann Punkte vorschlagen."
    >
      <form onSubmit={submit} className="dialog-form">
        <label className="field">
          Titel
          <input
            required
            maxLength={200}
            value={title}
            onChange={e => setTitle(e.target.value)}
          />
        </label>
        <div className="form-row">
          <label className="field">
            Datum
            <input
              type="date"
              required
              value={date}
              onChange={e => setDate(e.target.value)}
            />
          </label>
          <label className="field">
            Uhrzeit
            <input
              type="time"
              required
              value={time}
              onChange={e => setTime(e.target.value)}
            />
          </label>
          <label className="field">
            Dauer
            <select
              value={duration}
              onChange={e => setDuration(Number(e.target.value))}
            >
              {[15, 30, 45, 60, 90, 120].map(n => (
                <option key={n} value={n}>
                  {n} Min.
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          Ort oder Video-Link <span className="optional">optional</span>
          <input
            maxLength={500}
            value={location}
            onChange={e => setLocation(e.target.value)}
            placeholder="z. B. Besprechungsraum Birke"
          />
        </label>
        <fieldset className="tm-participants">
          <legend>Teilnehmende</legend>
          <label className="tm-all">
            <input
              type="checkbox"
              checked={all}
              onChange={e =>
                setParticipants(e.target.checked ? w.people.map(p => p.id) : [])
              }
            />
            Ganzes Team
          </label>
          {w.people.map(p => (
            <label key={p.id}>
              <input
                type="checkbox"
                checked={participants.includes(p.id)}
                onChange={e =>
                  setParticipants(
                    e.target.checked
                      ? [...participants, p.id]
                      : participants.filter(id => id !== p.id)
                  )
                }
              />
              {p.name}
            </label>
          ))}
          {w.people.length === 0 && (
            <p>Lege zuerst Teammitglieder an, um sie einzuladen.</p>
          )}
        </fieldset>
        <div className="modal-actions">
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button type="submit" disabled={!w.people.length}>
            <CalendarDays size={15} />
            {meeting ? "Speichern" : "Teammeeting planen"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function TeamMeetingsPage() {
  const { meetings } = useTeamMeetings();
  const [, navigate] = useLocation();
  const [filter, setFilter] = useState<"planned" | "completed">("planned"),
    [planning, setPlanning] = useState(() =>
      new URLSearchParams(window.location.search).has("neu")
    );
  const visible = meetings
    .filter(m => !m.archivedAt && m.status === filter)
    .sort((a, b) =>
      filter === "completed"
        ? b.date.localeCompare(a.date)
        : a.date.localeCompare(b.date)
    );
  const open = meetings.filter(m => !m.archivedAt && m.status === "planned");
  return (
    <div className="page-enter">
      <PageHeading
        eyebrow="GEMEINSAM ALS TEAM"
        title="Teammeetings"
        description="Agenda, Notizen und Beschlüsse für das ganze Team."
        action={
          <Button onClick={() => setPlanning(true)}>
            <Plus size={16} />
            Teammeeting planen
          </Button>
        }
      />
      <div className="list-toolbar">
        <div className="tab-group">
          <button
            className={filter === "planned" ? "active" : ""}
            onClick={() => setFilter("planned")}
          >
            Anstehend<span>{open.length}</span>
          </button>
          <button
            className={filter === "completed" ? "active" : ""}
            onClick={() => setFilter("completed")}
          >
            Abgeschlossen
          </button>
        </div>
      </div>
      <div className="conversation-list">
        {visible.map(m => {
          const proposals = m.agenda.filter(
            a => a.author === "employee"
          ).length;
          return (
            <article className="panel conversation-row" key={m.id}>
              <div className="date-block">
                <span>{formatDate(m.date, { month: "short" })}</span>
                <strong>{formatDate(m.date, { day: "2-digit" })}</strong>
              </div>
              <span className="round-icon blue">
                <Users size={20} />
              </span>
              <div className="conversation-person">
                <Link href={`/teammeeting/${m.id}`}>
                  <h3>{m.title}</h3>
                </Link>
                <p>{m.participantIds.length} Teilnehmende</p>
              </div>
              <div className="conversation-details">
                <span>
                  <Clock3 size={14} />
                  {formatDate(m.date, {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  · {m.duration} Min.
                </span>
                <span>
                  <MessageSquare size={14} />
                  {m.agenda.length}{" "}
                  {m.agenda.length === 1 ? "Agendapunkt" : "Agendapunkte"}
                  {proposals > 0 && ` (${proposals} aus dem Team)`}
                </span>
              </div>
              <Badge tone={m.status === "completed" ? "sage" : "blue"}>
                {m.status === "completed" ? "Abgeschlossen" : "Geplant"}
              </Badge>
              <Link className="btn secondary" href={`/teammeeting/${m.id}`}>
                {m.status === "completed" ? "Ansehen" : "Vorbereiten"}
                <ArrowRight size={15} />
              </Link>
            </article>
          );
        })}
        {visible.length === 0 && (
          <div className="panel">
            <Empty
              title="Raum für das nächste Teammeeting"
              text="Plane ein Meeting für das ganze Team. Es sieht die Agenda und kann eigene Punkte vorschlagen."
              action={
                <Button onClick={() => setPlanning(true)}>
                  <Plus size={15} />
                  Teammeeting planen
                </Button>
              }
            />
          </div>
        )}
      </div>
      {planning && (
        <MeetingDialog
          open
          onClose={() => setPlanning(false)}
          onSaved={id => navigate(`/teammeeting/${id}`)}
        />
      )}
    </div>
  );
}

export function TeamMeetingPage({ id }: { id: string }) {
  const {
    workspace: w,
    setWorkspace,
    meetings,
    template,
    update,
  } = useTeamMeetings();
  const [, navigate] = useLocation();
  const [text, setText] = useState(""),
    [note, setNote] = useState(""),
    [visibility, setVisibility] = useState<"shared" | "private">("shared"),
    [editing, setEditing] = useState(false);
  const m = meetings.find(m => m.id === id && !m.archivedAt);
  if (!m) return <NotFound />;
  const done = m.status === "completed";
  const nameOf = (personId?: string) =>
    w.people.find(p => p.id === personId)?.name ?? "Teammitglied";
  const addPoint = (value: string) => {
    const clean = value.trim();
    if (!clean) return;
    update(m.id, x => ({
      ...x,
      agenda: [
        ...x.agenda,
        {
          id: uid(),
          text: clean,
          author: "manager",
          priority: "normal",
          done: false,
        },
      ],
    }));
  };
  const addNote = (e: FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    update(m.id, x => ({
      ...x,
      notes: [
        ...x.notes,
        {
          id: uid(),
          text: note.trim(),
          visibility,
          tag: "feedback",
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    setNote("");
  };
  const remove = () => {
    if (
      !window.confirm(
        "Dieses Teammeeting mit Agenda und Notizen endgültig löschen?"
      )
    )
      return;
    setWorkspace(prev => ({
      ...prev,
      teamMeetings: (prev.teamMeetings ?? []).filter(x => x.id !== m.id),
    }));
    navigate("/teammeetings");
    toast.success("Teammeeting gelöscht");
  };
  const unused = template.topics.filter(t => !m.agenda.some(a => a.text === t));
  return (
    <div className="page-enter tm-page">
      <Link className="back-link" href="/teammeetings">
        <ArrowRight size={14} style={{ transform: "rotate(180deg)" }} />
        Alle Teammeetings
      </Link>
      <PageHeading
        eyebrow="TEAMMEETING"
        title={m.title}
        description={`${formatDate(m.date, { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} · ${m.duration} Min.`}
        action={
          <div className="tm-actions">
            {!done && (
              <Button variant="secondary" onClick={() => setEditing(true)}>
                <Pencil size={14} />
                Bearbeiten
              </Button>
            )}
            <Button
              onClick={() =>
                update(m.id, x =>
                  done
                    ? { ...x, status: "planned", completedAt: undefined }
                    : {
                        ...x,
                        status: "completed",
                        completedAt: new Date().toISOString(),
                      }
                )
              }
            >
              <Check size={15} />
              {done ? "Wieder öffnen" : "Meeting abschliessen"}
            </Button>
          </div>
        }
      />
      <div className="tm-meta">
        {m.location && (
          <span>
            <MapPin size={14} />
            {m.location}
          </span>
        )}
        <Badge tone={done ? "sage" : "blue"}>
          {done ? "Abgeschlossen" : "Geplant"}
        </Badge>
      </div>
      <div className="tm-grid">
        <section className="panel tm-section">
          <h2>Agenda</h2>
          <p className="tm-hint">
            Das Team sieht die Agenda und kann bis zum Meeting eigene Punkte
            vorschlagen.
          </p>
          <div className="agenda-items">
            {m.agenda.map(a => (
              <div key={a.id} className={`agenda-item ${a.done ? "done" : ""}`}>
                <button
                  className={`task-check ${a.done ? "checked" : ""}`}
                  aria-label={`${a.text} ${a.done ? "wieder öffnen" : "abhaken"}`}
                  onClick={() =>
                    update(m.id, x => ({
                      ...x,
                      agenda: x.agenda.map(i =>
                        i.id === a.id ? { ...i, done: !i.done } : i
                      ),
                    }))
                  }
                >
                  {a.done && <Check size={12} />}
                </button>
                <div className="agenda-copy">
                  <span>{a.text}</span>
                  <small>
                    {a.author === "employee" ? nameOf(a.proposedBy) : "Von dir"}
                    {a.priority === "high" && (
                      <span className="priority-label">
                        <Flag size={10} />
                        Priorität
                      </span>
                    )}
                  </small>
                </div>
                <button
                  className="icon-button"
                  aria-label={`${a.text} entfernen`}
                  onClick={() =>
                    update(m.id, x => ({
                      ...x,
                      agenda: x.agenda.filter(i => i.id !== a.id),
                    }))
                  }
                >
                  <X size={14} />
                </button>
              </div>
            ))}
            {m.agenda.length === 0 && (
              <p className="tm-hint">Noch keine Agendapunkte.</p>
            )}
          </div>
          {!done && (
            <>
              <form
                className="add-agenda"
                onSubmit={e => {
                  e.preventDefault();
                  addPoint(text);
                  setText("");
                }}
              >
                <div>
                  <Plus size={16} />
                  <input
                    maxLength={500}
                    placeholder="Thema hinzufügen …"
                    aria-label="Neuer Agendapunkt"
                    value={text}
                    onChange={e => setText(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="icon-button"
                    aria-label="Thema hinzufügen"
                    disabled={!text.trim()}
                  >
                    <ArrowRight size={16} />
                  </button>
                </div>
              </form>
              {unused.length > 0 && (
                <div className="tm-suggestions">
                  {unused.map(t => (
                    <button key={t} type="button" onClick={() => addPoint(t)}>
                      <Plus size={11} />
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
        <aside className="tm-side">
          <section className="panel tm-section">
            <h2>Teilnehmende</h2>
            <ul className="tm-people">
              {m.participantIds.map(pid => {
                const p = w.people.find(p => p.id === pid);
                return p ? (
                  <li key={pid}>
                    <Avatar person={p} size="sm" />
                    {p.name}
                  </li>
                ) : null;
              })}
            </ul>
          </section>
          <section className="panel tm-section">
            <h2>Notizen &amp; Beschlüsse</h2>
            <div className="tm-notes">
              {m.notes.map(n => (
                <div key={n.id} className="tm-note">
                  <span className="tm-note-kind">
                    {n.visibility === "private" ? (
                      <>
                        <LockKeyhole size={11} />
                        Nur für dich
                      </>
                    ) : (
                      "Für das Team sichtbar"
                    )}
                  </span>
                  <p>{n.text}</p>
                  <button
                    className="icon-button"
                    aria-label="Notiz löschen"
                    onClick={() =>
                      update(m.id, x => ({
                        ...x,
                        notes: x.notes.filter(i => i.id !== n.id),
                      }))
                    }
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
              {m.notes.length === 0 && (
                <p className="tm-hint">Noch keine Notizen.</p>
              )}
            </div>
            <form className="tm-note-form" onSubmit={addNote}>
              <textarea
                rows={3}
                maxLength={10000}
                value={note}
                onChange={e => setNote(e.target.value)}
                placeholder="Notiz oder Beschluss festhalten …"
                aria-label="Neue Notiz"
              />
              <div>
                <select
                  value={visibility}
                  aria-label="Sichtbarkeit"
                  onChange={e =>
                    setVisibility(e.target.value as "shared" | "private")
                  }
                >
                  <option value="shared">Für das Team sichtbar</option>
                  <option value="private">Nur für dich</option>
                </select>
                <Button type="submit" disabled={!note.trim()}>
                  Hinzufügen
                </Button>
              </div>
            </form>
          </section>
          <button className="tm-delete" onClick={remove}>
            <Trash2 size={13} />
            Teammeeting löschen
          </button>
        </aside>
      </div>
      {editing && (
        <MeetingDialog meeting={m} open onClose={() => setEditing(false)} />
      )}
    </div>
  );
}
