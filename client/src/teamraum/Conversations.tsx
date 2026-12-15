import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation } from "wouter";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock3,
  FileText,
  Flag,
  LockKeyhole,
  MessageSquare,
  MoreHorizontal,
  Play,
  Plus,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Smile,
  Sparkles,
  Tag,
  Trash2,
  Pencil,
  Undo2,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useDeleteConversation } from "./useDeleteConversation";
import { useUndoStart } from "./useUndoStart";
import NotFound from "@/pages/NotFound";
import { hrStatusLabel, hrStatusTone } from "@shared/hr";
import { preparationOf } from "@shared/preparation";
import {
  AGENDA_LIMIT,
  isEmployeeOnlyTopic,
  magAgendaText,
  findMagTopic,
  type MagTopic,
} from "@shared/mag";
import {
  DraftAssessmentPanel,
  EmployeeOnlyNotice,
  MagPicker,
  type Assessment,
} from "./MagAssessment";
import "./hr.css";
import { useApp } from "./store";
import GoalProgress from "./GoalProgress";
import ManagerMeetingNote from "./ManagerMeetingNote";
import EmployeeIntroPanel from "./EmployeeIntroPanel";
import ParticipantChips from "./ParticipantChips";
import { Avatar, Badge, Button, Empty, PageHeading, SectionTitle } from "./ui";
import {
  formatDate,
  uid,
  isOverdue,
  OPENING_MAX_LENGTH,
  previousOpenActions,
  withActionProgress,
  type ActionProgressUpdate,
  type Conversation,
  type Note,
} from "@shared/teamraum";
export function ConversationsPage() {
  const { workspace: w, openPlan } = useApp();
  const { remove, busy: hrBusy } = useDeleteConversation();
  const undoStart = useUndoStart();
  const [filter, setFilter] = useState("planned"),
    [search, setSearch] = useState("");
  const conversations = w.conversations
    .filter(c => !c.archivedAt)
    .filter(c =>
      filter === "completed"
        ? c.status === "completed"
        : c.status !== "completed"
    )
    .filter(c =>
      `${c.title} ${w.people.find(p => p.id === c.personId)?.name}`
        .toLowerCase()
        .includes(search.toLowerCase())
    )
    .sort((a, b) =>
      filter === "completed"
        ? b.date.localeCompare(a.date)
        : a.date.localeCompare(b.date)
    );
  return (
    <div className="page-enter">
      <PageHeading
        eyebrow="ZEIT FÜR AUSTAUSCH"
        title="Gespräche"
        description="Gut vorbereitet. Ganz im Moment. Gemeinsam weiter."
        action={
          <Button onClick={() => openPlan()}>
            <Plus size={16} />
            Gespräch planen
          </Button>
        }
      />
      <div className="list-toolbar">
        <div className="tab-group">
          <button
            className={filter === "planned" ? "active" : ""}
            onClick={() => setFilter("planned")}
          >
            Anstehend
            <span>
              {
                w.conversations.filter(
                  c => !c.archivedAt && c.status !== "completed"
                ).length
              }
            </span>
          </button>
          <button
            className={filter === "completed" ? "active" : ""}
            onClick={() => setFilter("completed")}
          >
            Abgeschlossen
          </button>
        </div>
        <label className="search-input">
          <Search size={16} />
          <input
            placeholder="Gespräche durchsuchen …"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </label>
      </div>
      <div className="conversation-list">
        {conversations.map(c => {
          const p = w.people.find(p => p.id === c.personId);
          if (!p) return null;
          const prep = preparationOf(c);
          const ready = c.status === "planned" && prep.prepared;
          const today =
            c.date.slice(0, 10) === new Date().toLocaleDateString("sv-SE");
          return (
            <article className="panel conversation-row" key={c.id}>
              <div className={`date-block ${today ? "today" : ""}`}>
                <span>{formatDate(c.date, { month: "short" })}</span>
                <strong>{formatDate(c.date, { day: "2-digit" })}</strong>
              </div>
              <Avatar person={p} size="lg" />
              <div className="conversation-person">
                <Link href={`/team/${p.id}`}>
                  <h3>{p.name}</h3>
                </Link>
                <p>{c.type}</p>
                <ParticipantChips conversation={c} people={w.people} />
              </div>
              <div className="conversation-details">
                <span>
                  <Clock3 size={14} />
                  {formatDate(c.date, {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}{" "}
                  · {c.duration} Min.
                </span>
                <span>
                  <MessageSquare size={14} />
                  {c.agenda.length}{" "}
                  {c.agenda.length === 1 ? "Agendapunkt" : "Agendapunkte"}
                </span>
                {c.status === "planned" &&
                  prep.hints.map((hint, index) => (
                    <span
                      key={hint}
                      className={`prep-hint ${
                        index === 0 && prep.byAssessment ? prep.assessment : ""
                      }`}
                    >
                      {index === 0 && prep.assessment === "ok" && (
                        <Check size={12} />
                      )}
                      {hint}
                    </span>
                  ))}
              </div>
              {c.status === "planned" ? (
                <Badge tone={prep.tone}>{prep.label}</Badge>
              ) : (
                <Badge tone={c.status === "completed" ? "sage" : "blue"}>
                  {c.status === "completed" ? "Abgeschlossen" : "Läuft"}
                </Badge>
              )}
              {c.status === "completed" ? (
                <Link className="btn secondary" href={`/protokoll/${c.id}`}>
                  Protokoll ansehen
                  <ArrowRight size={15} />
                </Link>
              ) : c.status === "active" || ready ? (
                <Link className="btn primary" href={`/fokus/${c.id}`}>
                  <Play size={13} fill="currentColor" />
                  {c.status === "active"
                    ? "Gespräch fortsetzen"
                    : "Gespräch starten"}
                </Link>
              ) : (
                <Link className="btn secondary" href={`/gespraech/${c.id}`}>
                  Vorbereiten
                  <ArrowRight size={15} />
                </Link>
              )}
              <div className="row-tools">
                {c.status === "active" && (
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Start des Gesprächs mit ${p.name} rückgängig machen`}
                    title="Start rückgängig machen"
                    onClick={() => undoStart(c, p.name)}
                  >
                    <Undo2 size={15} />
                  </button>
                )}
                {(ready || c.status === "active") && (
                  <Link
                    className="icon-button"
                    href={`/gespraech/${c.id}`}
                    aria-label={`Vorbereitung für ${p.name} öffnen`}
                    title="Vorbereitung öffnen"
                  >
                    <ClipboardList size={15} />
                  </Link>
                )}
                {c.status !== "completed" && (
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Gespräch mit ${p.name} bearbeiten`}
                    title="Termin und Art bearbeiten"
                    onClick={() => openPlan(p.id, undefined, c.id)}
                  >
                    <Pencil size={15} />
                  </button>
                )}
                <button
                  type="button"
                  className="icon-button danger"
                  aria-label={`Gespräch mit ${p.name} löschen`}
                  title="Gespräch löschen"
                  disabled={hrBusy}
                  onClick={() => void remove(c, p.name)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </article>
          );
        })}
        {conversations.length === 0 && (
          <div className="panel">
            <Empty
              title="Raum für das nächste Gespräch"
              text="Hier findest du deine geplanten und abgeschlossenen Gespräche."
              action={
                <Button onClick={() => openPlan()}>
                  <Plus size={15} />
                  Gespräch planen
                </Button>
              }
            />
          </div>
        )}
      </div>
    </div>
  );
}
export function ConversationPage({
  id,
  mode = "prepare",
}: {
  id: string;
  mode?: "prepare" | "focus" | "protocol";
}) {
  const {
    workspace: w,
    setWorkspace,
    updateConversation,
    openPlan,
    openAction,
    toggleAction,
    shareConversation,
    saveStatus,
  } = useApp();
  const undoStart = useUndoStart();
  const [, navigate] = useLocation();
  const c = w.conversations.find(c => c.id === id);
  const p = w.people.find(p => p.id === c?.personId);
  const [agendaText, setAgendaText] = useState(""),
    [noteText, setNoteText] = useState(""),
    [visibility, setVisibility] = useState<"shared" | "private">("shared"),
    [tag, setTag] = useState<Note["tag"]>("feedback"),
    [tagFilter, setTagFilter] = useState("all"),
    [magOpen, setMagOpen] = useState(false),
    [addingAuthor, setAddingAuthor] = useState<"manager" | "employee">(
      "manager"
    );
  useEffect(() => {
    if (mode === "focus" && c?.status === "planned" && !c.archivedAt)
      updateConversation(id, { status: "active" });
  }, [id, mode]);
  const hasWriters = !!c?.participants?.some(x => x.access === "write");
  const contributions = trpc.conversations.participantInputs.useQuery(
    { conversationId: id },
    { enabled: hasWriters, refetchOnWindowFocus: true }
  );
  // Remarks the employee chose to share; the server gives them out only once the conversation
  // has started, and asks again until it knows about the start.
  const remarksQuery = trpc.conversations.sharedRemarks.useQuery(
    { conversationId: id },
    {
      enabled: Boolean(c) && c?.status !== "planned" && !c?.archivedAt,
      refetchOnWindowFocus: true,
      refetchInterval: current => (current.state.data?.released ? false : 2000),
    }
  );
  if (!c || !p) return <NotFound />;
  const sharedRemarks: Record<string, string> = remarksQuery.data?.released
    ? remarksQuery.data.remarks
    : {};
  const writerInputs = (c.participants ?? [])
    .filter(x => x.access === "write")
    .map(x => ({
      personId: x.personId,
      name:
        w.people.find(q => q.id === x.personId)?.name ?? "Teilnehmende Person",
      items: contributions.data?.[x.personId]?.items ?? {},
    }));
  const currentActions = w.actions.filter(a => a.conversationId === c.id);
  const openActions = previousOpenActions(w, c);
  const changeActionProgress = (
    actionId: string,
    update: ActionProgressUpdate
  ) =>
    setWorkspace(current => ({
      ...current,
      actions: current.actions.map(action =>
        action.id === actionId ? withActionProgress(action, update) : action
      ),
    }));
  const previous = w.conversations
    .filter(
      m =>
        m.personId === p.id &&
        m.status === "completed" &&
        m.id !== c.id &&
        !m.archivedAt &&
        m.date < c.date
    )
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const addAgenda = (e: FormEvent) => {
    e.preventDefault();
    if (!agendaText.trim()) return;
    updateConversation(c.id, {
      agenda: [
        ...c.agenda,
        {
          id: uid(),
          text: agendaText.trim(),
          author: addingAuthor,
          priority: "normal",
          done: false,
        },
      ],
    });
    setAgendaText("");
    toast.success("Thema zur Agenda hinzugefügt");
  };
  const moveBlockerToAgenda = () => {
    const text = c.blocker?.trim().slice(0, 500);
    if (!text) return;
    updateConversation(c.id, {
      agenda: [
        ...c.agenda,
        {
          id: uid(),
          text,
          author: "manager",
          priority: "high",
          done: false,
        },
      ],
      blocker: undefined,
    });
    toast.success("Blocker als Thema zur Agenda hinzugefügt");
  };
  const addMagTopics = (topics: MagTopic[]) => {
    updateConversation(c.id, {
      agenda: [
        ...c.agenda,
        ...topics.map(topic => ({
          id: uid(),
          text: magAgendaText(topic),
          author: "manager" as const,
          priority: "normal" as const,
          done: false,
          topic: topic.id,
        })),
      ],
    });
    toast.success(
      topics.length === 1
        ? "Punkt zur Agenda hinzugefügt"
        : `${topics.length} Punkte zur Agenda hinzugefügt`
    );
  };
  /** The manager's own rating and note on a point; empty values are removed, not stored. */
  const saveAssessment = (pointId: string, next: Assessment) => {
    const point = c.agenda.find(item => item.id === pointId);
    const note = next.note.trim();
    if (
      !point ||
      ((point.managerRating ?? null) === next.rating &&
        (point.managerNote ?? "") === note)
    )
      return;
    updateConversation(c.id, {
      agenda: c.agenda.map(item => {
        if (item.id !== pointId) return item;
        const { managerRating: _r, managerNote: _n, ...rest } = item;
        return {
          ...rest,
          ...(next.rating !== null ? { managerRating: next.rating } : {}),
          ...(note ? { managerNote: note } : {}),
        };
      }),
    });
  };
  const addNote = () => {
    if (!noteText.trim()) return;
    updateConversation(c.id, {
      notes: [
        ...c.notes,
        {
          id: uid(),
          text: noteText.trim(),
          visibility,
          tag,
          createdAt: new Date().toISOString(),
        },
      ],
    });
    setNoteText("");
    toast.success(
      visibility === "private"
        ? "Private Notiz gespeichert"
        : "Geteilte Notiz gespeichert"
    );
  };
  const finish = () => {
    if (noteText.trim()) {
      toast.info("Bitte die aktuelle Notiz zuerst speichern.");
      return;
    }
    const now = new Date().toISOString();
    setWorkspace(w => ({
      ...w,
      conversations: w.conversations.map(m =>
        m.id === id ? { ...m, status: "completed", completedAt: now } : m
      ),
      people: w.people.map(person =>
        person.id === p.id
          ? { ...person, lastMeeting: c.date.slice(0, 10) }
          : person
      ),
    }));
    navigate(`/protokoll/${id}`);
    toast.success("Gespräch abgeschlossen. Euer Protokoll ist bereit.");
  };
  const moveAgenda = (index: number, delta: number) => {
    const agenda = [...c.agenda];
    [agenda[index], agenda[index + delta]] = [
      agenda[index + delta],
      agenda[index],
    ];
    updateConversation(c.id, { agenda });
  };
  const notes = c.notes.filter(n => tagFilter === "all" || n.tag === tagFilter);
  const readOnly =
    mode === "protocol" || c.status === "completed" || Boolean(c.archivedAt);
  return (
    <div
      className={`conversation-page page-enter ${mode === "focus" ? "focus-view" : ""}`}
    >
      <div className="conversation-breadcrumb">
        <Link href="/gespraeche">
          <ArrowLeft size={15} />
          {mode === "focus" ? "Fokus verlassen" : "Alle Gespräche"}
        </Link>
        <span>
          <ShieldCheck size={13} />
          {saveStatus}
        </span>
      </div>
      <div className="conversation-heading">
        <div className="conversation-heading-person">
          <Avatar person={p} size="lg" />
          <div>
            <div className="eyebrow">
              {mode === "protocol"
                ? "GEMEINSAM FESTGEHALTEN"
                : mode === "focus"
                  ? "RAUM FÜR EIN GUTES GESPRÄCH"
                  : "GEMEINSAM VORBEREITEN"}
            </div>
            <h1>
              {mode === "protocol" ? "Gesprächszusammenfassung" : c.type}
              <span className="heading-separator">/</span>
              {p.name}
            </h1>
            <div className="conversation-subline">
              <span>
                <CalendarDays size={14} />
                {formatDate(c.date, {
                  weekday: "short",
                  day: "numeric",
                  month: "long",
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
              {c.location && <span>{c.location}</span>}
              {c.archivedAt && (
                <Badge tone="neutral">Archiviert · nur lesbar</Badge>
              )}
            </div>
          </div>
        </div>
        <div className="conversation-heading-actions">
          {!readOnly && mode === "prepare" && (
            <>
              <Button
                variant="secondary"
                onClick={() => openPlan(p.id, undefined, c.id)}
              >
                Termin ändern
              </Button>
              {preparationOf(c).byAssessment ? null : c.preparedAt ? (
                <Button
                  variant="ghost"
                  onClick={() =>
                    updateConversation(c.id, { preparedAt: undefined })
                  }
                >
                  <Check size={14} />
                  Vorbereitet · Rückgängig
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  onClick={() => {
                    updateConversation(c.id, {
                      preparedAt: new Date().toISOString(),
                    });
                    toast.success("Vorbereitung abgeschlossen");
                  }}
                >
                  <Check size={14} />
                  Vorbereitung abschliessen
                </Button>
              )}
              <Link className="btn primary" href={`/fokus/${id}`}>
                <Play size={14} fill="currentColor" />
                Gespräch starten
              </Link>
            </>
          )}
          {mode === "focus" && !readOnly && (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  if (undoStart(c, p.name)) navigate(`/gespraech/${c.id}`);
                }}
              >
                <Undo2 size={15} />
                Start rückgängig
              </Button>
              <Button onClick={finish}>
                <Check size={16} />
                Gespräch abschliessen
              </Button>
            </>
          )}
          {readOnly && !c.archivedAt && (
            <Button onClick={() => void shareConversation(c.id)}>
              <Share2 size={15} />
              Protokoll teilen
            </Button>
          )}
        </div>
      </div>
      {mode !== "focus" && (
        <div className="conversation-steps">
          <Link
            href={`/gespraech/${id}`}
            className={mode === "prepare" && !readOnly ? "active" : ""}
          >
            <span>1</span>Vorbereiten
          </Link>
          <div />
          <Link href={readOnly ? `/protokoll/${id}` : `/fokus/${id}`}>
            <span>2</span>Gespräch führen
          </Link>
          <div />
          <Link
            href={`/protokoll/${id}`}
            className={mode === "protocol" ? "active" : ""}
          >
            <span>3</span>Festhalten & dranbleiben
          </Link>
        </div>
      )}
      {mode === "protocol" && c.status === "completed" && (
        <div className="hr-summary-callout">
          <span className="round-icon sage">
            <ShieldCheck size={20} />
          </span>
          <div>
            <h3>Ein offizielles Protokoll für HR.</h3>
            <p>
              Separater Entwurf, Mitarbeitendenprüfung und unveränderliche
              finale PDF – ohne private Notizen.
            </p>
          </div>
          {c.hr && (
            <Badge tone={hrStatusTone[c.hr.status]}>
              {c.hr.required
                ? hrStatusLabel[c.hr.status]
                : "Nicht erforderlich"}
            </Badge>
          )}
          <Link href={`/hr-protokoll/${id}`} className="btn primary">
            {c.hr ? "HR-Protokoll öffnen" : "HR-Protokoll aufbereiten"}
            <ArrowRight size={14} />
          </Link>
        </div>
      )}
      {mode === "protocol" ? (
        <div className="protocol-layout">
          <article className="panel protocol-document">
            <div className="protocol-document-head">
              <div className="protocol-mark">
                <MessageSquare size={20} />
                <span>teamraum</span>
              </div>
              <Badge tone={c.status === "completed" ? "sage" : "neutral"}>
                {c.status === "completed" ? "Abgeschlossen" : "Entwurf"}
              </Badge>
            </div>
            <div className="eyebrow">{c.type.toUpperCase()}</div>
            <h2>Was wir gemeinsam mitnehmen.</h2>
            <p className="protocol-participants">
              {p.name} & vorgesetzte Person ·{" "}
              {formatDate(c.date, {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </p>
            <section>
              <h3>Unsere Themen</h3>
              {c.agenda.length ? (
                c.agenda.map(a => (
                  <div key={a.id} className="protocol-agenda">
                    <Check size={15} />
                    {a.text}
                  </div>
                ))
              ) : (
                <p className="muted">Keine Agendapunkte erfasst.</p>
              )}
            </section>
            <section>
              <h3>Notizen & Erkenntnisse</h3>
              {c.notes.filter(n => n.visibility === "shared").length ? (
                c.notes
                  .filter(n => n.visibility === "shared")
                  .map(n => (
                    <div className="protocol-note" key={n.id}>
                      <span className="tag-chip">#{n.tag}</span>
                      <p>{n.text}</p>
                    </div>
                  ))
              ) : (
                <p className="muted">
                  Noch keine geteilten Notizen festgehalten.
                </p>
              )}
            </section>
            <section>
              <h3>Verbindliche nächste Schritte</h3>
              {currentActions.length ? (
                currentActions.map(a => (
                  <div className="protocol-action" key={a.id}>
                    <button
                      className={`task-check ${a.done ? "checked" : ""}`}
                      onClick={() => toggleAction(a.id)}
                      disabled={Boolean(c.archivedAt)}
                      aria-label={`${a.title} ${a.done ? "wieder öffnen" : "erledigen"}`}
                    >
                      {a.done && <Check size={12} />}
                    </button>
                    <div>
                      <strong>{a.title}</strong>
                      <p>
                        {a.owner === "manager" ? "Vorgesetzte Person" : p.name}{" "}
                        · bis{" "}
                        {formatDate(a.due, { day: "numeric", month: "long" })}
                      </p>
                      <GoalProgress
                        action={a}
                        onChange={
                          c.archivedAt
                            ? undefined
                            : update => changeActionProgress(a.id, update)
                        }
                      />
                    </div>
                  </div>
                ))
              ) : (
                <p className="muted">
                  Keine Massnahmen für dieses Gespräch erfasst.
                </p>
              )}
            </section>
            <div className="protocol-confirmation">
              <ShieldCheck size={18} />
              <div>
                <strong>
                  {c.hr
                    ? "HR-Prüfung im offiziellen Protokoll"
                    : c.confirmedAt
                      ? "Von Mitarbeitenden bestätigt"
                      : "Gemeinsam verbindlich werden"}
                </strong>
                <p>
                  {c.hr
                    ? "Diese Zusammenfassung bleibt getrennt vom HR-Dokument. Prüfung und Finalisierung erfolgen im offiziellen HR-Protokoll."
                    : c.confirmedAt
                      ? `Bestätigt am ${formatDate(c.confirmedAt, { day: "numeric", month: "long", year: "numeric" })}`
                      : "Teile die Zusammenfassung, damit die beteiligte Person sie lesen und zur Kenntnis nehmen kann."}
                </p>
              </div>
              {c.confirmedAt && <Check size={20} />}
            </div>
          </article>
          <aside className="protocol-sidebar">
            <div className="panel side-card">
              <div className="round-icon sage">
                <Share2 size={19} />
              </div>
              <h3>Das Wichtigste bleibt.</h3>
              <p>
                Ein gemeinsames Verständnis für das, was besprochen wurde – und
                was jetzt folgt.
              </p>
              {!c.archivedAt && (
                <Button onClick={() => void shareConversation(c.id)}>
                  <Share2 size={15} />
                  Zusammenfassung teilen
                </Button>
              )}
              <div className="privacy-hint">
                <LockKeyhole size={13} />
                Private Notizen sind nicht enthalten.
              </div>
            </div>
            {c.notes.some(n => n.visibility === "private") && (
              <div className="panel side-card private-summary">
                <h3>
                  <LockKeyhole size={15} />
                  Nur für dich
                </h3>
                <p>
                  {c.notes.filter(n => n.visibility === "private").length}{" "}
                  private Notiz(en) bleiben vertraulich. Sie werden weder im
                  Protokoll noch beim Export geteilt.
                </p>
              </div>
            )}
            <Button variant="secondary" onClick={() => openPlan(p.id)}>
              <Plus size={15} />
              Nächstes Gespräch planen
            </Button>
          </aside>
        </div>
      ) : (
        <div className={`work-layout ${mode === "focus" ? "is-focus" : ""}`}>
          <div className="agenda-column">
            <EmployeeIntroPanel
              conversationId={c.id}
              name={p.name}
              started={c.status !== "planned"}
              ownQuestions={c.introQuestions}
              onQuestions={next =>
                updateConversation(c.id, { introQuestions: next })
              }
              notes={c.introNotes}
              readOnly={readOnly}
              onNotes={(key, value) =>
                updateConversation(c.id, {
                  introNotes: { ...c.introNotes, [key]: value },
                })
              }
            />
            <section className="panel opening-panel">
              <div className="panel-heading">
                <div>
                  <h2>Einstieg</h2>
                  <p>Wie möchtest du ins Gespräch einsteigen?</p>
                </div>
                <Badge tone="neutral">
                  <LockKeyhole size={11} />
                  Nur für dich
                </Badge>
              </div>
              <div className="opening-body">
                {readOnly ? (
                  <p className={c.opening?.trim() ? "" : "muted"}>
                    {c.opening?.trim() || "Kein Einstieg festgehalten."}
                  </p>
                ) : (
                  <textarea
                    aria-label="Einstieg"
                    maxLength={OPENING_MAX_LENGTH}
                    rows={mode === "focus" ? 2 : 3}
                    placeholder="z. B. Dank für das vergangene Jahr, Ziel und Ablauf des Gesprächs, wie es dir gerade geht …"
                    value={c.opening ?? ""}
                    onChange={e =>
                      updateConversation(c.id, { opening: e.target.value })
                    }
                  />
                )}
                {mode === "focus" && !readOnly && (
                  <div className="checkin-fields">
                    <div className="checkin-title">
                      <Smile size={15} />
                      <div>
                        <strong>Wie kommst du heute an?</strong>
                        <span>Ein kurzer Check-in. Ganz ohne Bewertung.</span>
                      </div>
                    </div>
                    <label className="field">
                      Energielevel
                      <div className="energy-levels">
                        {[1, 2, 3, 4, 5].map(n => (
                          <button
                            key={n}
                            type="button"
                            className={c.energy === n ? "active" : ""}
                            onClick={() =>
                              updateConversation(c.id, {
                                energy: c.energy === n ? undefined : n,
                              })
                            }
                          >
                            {n}
                          </button>
                        ))}
                      </div>
                      <small>1 = wenig Energie · 5 = voller Energie</small>
                    </label>
                    <label className="field">
                      Aktuelle Auslastung
                      <select
                        value={c.workload || ""}
                        onChange={e =>
                          updateConversation(c.id, {
                            workload: e.target.value || undefined,
                          })
                        }
                      >
                        <option value="">Optional auswählen</option>
                        <option>Gut im Gleichgewicht</option>
                        <option>Viel zu tun</option>
                        <option>Zu wenig Freiraum</option>
                        <option>Kapazität für Neues</option>
                      </select>
                    </label>
                    <small>
                      Steht gerade etwas im Weg? Nimm es als Thema in die Agenda
                      auf.
                    </small>
                  </div>
                )}
                {readOnly && (c.energy || c.workload) && (
                  <p className="checkin-summary">
                    Check-in:{" "}
                    {[c.energy ? `Energie ${c.energy}/5` : "", c.workload ?? ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
                {c.blocker?.trim() && (
                  <div className="checkin-legacy-blocker">
                    <span>
                      Blocker aus dem früheren Check-in:{" "}
                      <strong>{c.blocker}</strong>
                    </span>
                    {!readOnly && (
                      <Button variant="secondary" onClick={moveBlockerToAgenda}>
                        Als Agenda-Thema übernehmen
                      </Button>
                    )}
                  </div>
                )}
                <div className="privacy-hint">
                  <LockKeyhole size={11} />
                  Nicht in der geteilten Agenda. Wird ins HR-Protokoll
                  übernommen.
                </div>
              </div>
            </section>
            <section className="panel agenda-panel">
              <div className="panel-heading">
                <div>
                  <h2>Unsere Agenda</h2>
                  <p>
                    {c.agenda.filter(a => a.done).length} von {c.agenda.length}{" "}
                    Themen besprochen
                  </p>
                </div>
                <span className="round-icon sage">
                  <ClipboardList size={19} />
                </span>
              </div>
              <div className="agenda-progress">
                <span
                  style={{
                    width: `${c.agenda.length ? (c.agenda.filter(a => a.done).length / c.agenda.length) * 100 : 0}%`,
                  }}
                />
              </div>
              <div className="agenda-items">
                {c.agenda.map((a, i) => (
                  <div
                    key={a.id}
                    className={`agenda-item ${a.done ? "done" : ""}`}
                  >
                    <button
                      className={`task-check ${a.done ? "checked" : ""}`}
                      aria-label={`${a.text} ${a.done ? "wieder öffnen" : "abhaken"}`}
                      disabled={readOnly}
                      onClick={() =>
                        updateConversation(c.id, {
                          agenda: c.agenda.map(item =>
                            item.id === a.id
                              ? { ...item, done: !item.done }
                              : item
                          ),
                        })
                      }
                    >
                      {a.done && <Check size={12} />}
                    </button>
                    <div className="agenda-copy">
                      <span>{a.text}</span>
                      <small>
                        {a.topic && (
                          <span className="mag-badge">
                            MAG{" "}
                            {
                              findMagTopic(a.topic, w.magTemplate?.custom)
                                ?.number
                            }
                          </span>
                        )}
                        {a.author === "employee" ? p.name : "Von dir"}
                        {a.priority === "high" && (
                          <span className="priority-label">
                            <Flag size={10} />
                            Priorität
                          </span>
                        )}
                      </small>
                      {writerInputs
                        .filter(entry => entry.items[a.id])
                        .map(entry => (
                          <p
                            key={entry.personId}
                            className="participant-contribution"
                          >
                            <strong>{entry.name}:</strong> {entry.items[a.id]}
                          </p>
                        ))}
                      {sharedRemarks[a.id] && (
                        <p className="employee-remark">
                          <strong>Bemerkung von {p.name.split(" ")[0]}:</strong>{" "}
                          {sharedRemarks[a.id]}
                        </p>
                      )}
                      {isEmployeeOnlyTopic(a.topic) ? (
                        <EmployeeOnlyNotice />
                      ) : (
                        <DraftAssessmentPanel
                          key={a.id}
                          topicId={a.topic}
                          initial={{
                            rating: a.managerRating ?? null,
                            note: a.managerNote ?? "",
                          }}
                          disabled={readOnly}
                          title="Meine Einschätzung und Bemerkung"
                          privateText="Nur du siehst das. Die Mitarbeiterin oder der Mitarbeiter bekommt es nie zu sehen, auch nicht über die Freigabe."
                          ratingLabel="Meine Einschätzung"
                          noteLabel="Meine Bemerkung"
                          onCommit={next => saveAssessment(a.id, next)}
                        />
                      )}
                    </div>
                    {!readOnly && (
                      <div className="agenda-controls">
                        <button
                          className={`icon-button priority ${a.priority === "high" ? "flagged" : ""}`}
                          aria-label="Priorität ändern"
                          onClick={() =>
                            updateConversation(c.id, {
                              agenda: c.agenda.map(item =>
                                item.id === a.id
                                  ? {
                                      ...item,
                                      priority:
                                        item.priority === "high"
                                          ? "normal"
                                          : "high",
                                    }
                                  : item
                              ),
                            })
                          }
                        >
                          <Flag size={13} />
                        </button>
                        <button
                          className="icon-button"
                          aria-label="Thema nach oben"
                          disabled={i === 0}
                          onClick={() => moveAgenda(i, -1)}
                        >
                          <ChevronUp size={14} />
                        </button>
                        <button
                          className="icon-button"
                          aria-label="Thema nach unten"
                          disabled={i === c.agenda.length - 1}
                          onClick={() => moveAgenda(i, 1)}
                        >
                          <ChevronDown size={14} />
                        </button>
                        <button
                          className="icon-button"
                          aria-label="Agendapunkt entfernen"
                          onClick={() =>
                            updateConversation(c.id, {
                              agenda: c.agenda.filter(item => item.id !== a.id),
                            })
                          }
                        >
                          <X size={13} />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {!readOnly && (
                <form className="add-agenda" onSubmit={addAgenda}>
                  <div>
                    <Plus size={16} />
                    <input
                      maxLength={500}
                      placeholder="Thema hinzufügen …"
                      aria-label="Neuer Agendapunkt"
                      value={agendaText}
                      onChange={e => setAgendaText(e.target.value)}
                    />
                    <button
                      type="submit"
                      className="icon-button"
                      aria-label="Thema hinzufügen"
                      disabled={!agendaText.trim()}
                    >
                      <ArrowRight size={16} />
                    </button>
                  </div>
                  <span>Mit Enter hinzufügen</span>
                </form>
              )}
              {!readOnly && (
                <div className="mag-add-row">
                  <Button variant="secondary" onClick={() => setMagOpen(true)}>
                    <ClipboardList size={15} />
                    Punkte aus der MAG-Vorlage
                  </Button>
                </div>
              )}
              <MagPicker
                template={w.magTemplate}
                open={magOpen}
                onClose={() => setMagOpen(false)}
                existing={
                  new Set(
                    c.agenda.flatMap(item => (item.topic ? [item.topic] : []))
                  )
                }
                room={Math.max(0, AGENDA_LIMIT - c.agenda.length)}
                onAdd={addMagTopics}
              />
              <div className="agenda-footer">
                <Users size={13} />
                Gemeinsame Agenda
                {c.preparationDeadline && (
                  <span>
                    · Vorbereiten bis{" "}
                    {formatDate(c.preparationDeadline, {
                      day: "numeric",
                      month: "short",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                )}
                {!readOnly && (
                  <button
                    className="text-link"
                    onClick={() => void shareConversation(c.id)}
                  >
                    Teilen
                    <Share2 size={12} />
                  </button>
                )}
              </div>
            </section>
            {(mode === "prepare" || mode === "focus") && (
              <section className="panel context-panel">
                <div className="panel-heading">
                  <div>
                    <h2>Den Faden wieder aufnehmen</h2>
                    <p>Was aus dem letzten Gespräch mitkommt.</p>
                  </div>
                  <span className="round-icon amber">
                    <Sparkles size={18} />
                  </span>
                </div>
                <div className="focus-topic">
                  <span className="eyebrow">AKTUELLER SCHWERPUNKT</span>
                  <p>{p.focus || "Noch kein Schwerpunkt festgehalten."}</p>
                </div>
                {previous && (
                  <div className="previous-context">
                    <div>
                      <h3>Letztes Gespräch</h3>
                      <Link
                        className="text-link"
                        href={`/protokoll/${previous.id}`}
                      >
                        {formatDate(previous.date)}
                        <ArrowRight size={13} />
                      </Link>
                    </div>
                    {previous.notes
                      .filter(n => n.visibility === "shared")
                      .slice(0, 2)
                      .map(n => (
                        <p key={n.id}>{n.text}</p>
                      ))}
                  </div>
                )}
                <div className="carry-actions">
                  <h3>
                    Ziele aus früheren Gesprächen{" "}
                    <span>{openActions.length}</span>
                  </h3>
                  <p className="goal-progress-hint">
                    Automatisch wieder vorgelegt. Änderungen gelten für die
                    ursprüngliche Massnahme – es entsteht keine Kopie.
                  </p>
                  {openActions.map(a => (
                    <article className="goal-carry-item" key={a.id}>
                      <strong>{a.title}</strong>
                      <p className={isOverdue(a) ? "overdue-text" : "muted"}>
                        {a.owner === "manager" ? "Du" : p.name.split(" ")[0]} ·
                        fällig am{" "}
                        {formatDate(a.due, {
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })}
                      </p>
                      <Link
                        className="text-link"
                        href={`/protokoll/${encodeURIComponent(a.conversationId)}`}
                      >
                        Ursprüngliches Gespräch <ArrowRight size={12} />
                      </Link>
                      <GoalProgress
                        action={a}
                        onChange={
                          readOnly
                            ? undefined
                            : update => changeActionProgress(a.id, update)
                        }
                      />
                    </article>
                  ))}
                  {openActions.length === 0 && (
                    <p className="muted">
                      Keine offenen Punkte aus früheren Gesprächen.
                    </p>
                  )}
                </div>
              </section>
            )}
          </div>
          <div
            className={`notes-column ${c.status !== "planned" ? "notes-sticky" : ""}`}
          >
            {c.status !== "planned" && (
              <ManagerMeetingNote
                value={c.meetingNote ?? ""}
                readOnly={readOnly}
                onChange={next =>
                  updateConversation(c.id, { meetingNote: next })
                }
              />
            )}
            <section className="panel notes-panel">
              <div className="panel-heading">
                <div>
                  <h2>
                    {mode === "prepare"
                      ? "Gedanken vor dem Gespräch"
                      : "Notizen & Erkenntnisse"}
                  </h2>
                  <p>Festhalten, was wichtig ist. Nicht jedes Wort.</p>
                </div>
                <span className="round-icon purple">
                  <FileText size={19} />
                </span>
              </div>
              {!readOnly && (
                <div className="note-composer">
                  <div className="visibility-switch">
                    <button
                      className={visibility === "shared" ? "active" : ""}
                      onClick={() => setVisibility("shared")}
                    >
                      <Users size={13} />
                      Geteilt
                    </button>
                    <button
                      className={visibility === "private" ? "active" : ""}
                      onClick={() => setVisibility("private")}
                    >
                      <LockKeyhole size={13} />
                      Nur für mich
                    </button>
                  </div>
                  <textarea
                    maxLength={10000}
                    aria-label={
                      visibility === "private"
                        ? "Private Notiz"
                        : "Geteilte Notiz"
                    }
                    placeholder={
                      visibility === "private"
                        ? "Deine persönlichen Gedanken. Nur für dich sichtbar."
                        : "Ein Gedanke, ein Feedback, ein nächster Schritt …"
                    }
                    value={noteText}
                    onChange={e => setNoteText(e.target.value)}
                    onKeyDown={e => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                        e.preventDefault();
                        addNote();
                      }
                    }}
                  />
                  <div className="note-composer-bottom">
                    <select
                      aria-label="Notiz-Tag"
                      value={tag}
                      onChange={e => setTag(e.target.value as Note["tag"])}
                    >
                      {["feedback", "entwicklung", "massnahme", "hr"].map(t => (
                        <option key={t} value={t}>
                          #{t}
                        </option>
                      ))}
                    </select>
                    <button
                      className="save-note"
                      onClick={addNote}
                      disabled={!noteText.trim()}
                    >
                      Notiz speichern
                      <ArrowRight size={14} />
                    </button>
                  </div>
                  <div className="note-hint">
                    {visibility === "private" ? (
                      <>
                        <LockKeyhole size={11} />
                        Wird nicht geteilt und erscheint nicht im Protokoll.
                      </>
                    ) : (
                      <>
                        <Users size={11} />
                        In Agenda-Freigabe und Protokoll sichtbar.
                      </>
                    )}
                    <span>⌘ / Ctrl + Enter</span>
                  </div>
                </div>
              )}
              <div className="note-filters">
                <button
                  className={tagFilter === "all" ? "active" : ""}
                  onClick={() => setTagFilter("all")}
                >
                  Alle Notizen <span>{c.notes.length}</span>
                </button>
                {["feedback", "entwicklung", "massnahme", "hr"].map(t => (
                  <button
                    className={tagFilter === t ? "active" : ""}
                    key={t}
                    onClick={() => setTagFilter(t)}
                  >
                    #{t}
                  </button>
                ))}
              </div>
              <div className="saved-notes">
                {notes.map(n => (
                  <article
                    key={n.id}
                    className={`saved-note ${n.visibility === "private" ? "private" : ""}`}
                  >
                    <div>
                      <span className="tag-chip">#{n.tag}</span>
                      <span className="note-visibility">
                        {n.visibility === "private" ? (
                          <>
                            <LockKeyhole size={11} />
                            Nur für mich
                          </>
                        ) : (
                          <>
                            <Users size={11} />
                            Geteilt
                          </>
                        )}
                      </span>
                      {!readOnly && (
                        <button
                          className="icon-button"
                          aria-label="Notiz löschen"
                          onClick={() =>
                            updateConversation(c.id, {
                              notes: c.notes.filter(note => note.id !== n.id),
                            })
                          }
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                    <p>{n.text}</p>
                  </article>
                ))}
                {notes.length === 0 && (
                  <div className="notes-empty">
                    <MessageSquare size={25} />
                    <p>
                      {tagFilter === "all"
                        ? "Hier entsteht, was bleibt."
                        : "Noch keine Notizen mit diesem Tag."}
                    </p>
                    <span>
                      {tagFilter === "all"
                        ? "Deine Notizen haben hier ihren Platz."
                        : "Wähle einen anderen Filter."}
                    </span>
                  </div>
                )}
              </div>
            </section>
            <section className="panel live-actions">
              <div className="panel-heading">
                <div>
                  <h2>Verbindliche nächste Schritte</h2>
                  <p>Klar, konkret und gemeinsam getragen.</p>
                </div>
                <span className="count-chip">{currentActions.length}</span>
              </div>
              {currentActions.map(a => (
                <div className="live-action-item" key={a.id}>
                  <button
                    className={`task-check ${a.done ? "checked" : ""}`}
                    onClick={() => toggleAction(a.id)}
                    disabled={Boolean(c.archivedAt)}
                    aria-label={`${a.title} ${a.done ? "wieder öffnen" : "erledigen"}`}
                  >
                    {a.done && <Check size={12} />}
                  </button>
                  <div>
                    <strong className={a.done ? "completed-text" : ""}>
                      {a.title}
                    </strong>
                    <p>
                      {a.owner === "manager" ? "Du" : p.name.split(" ")[0]} ·
                      bis{" "}
                      <span className={isOverdue(a) ? "overdue-text" : ""}>
                        {formatDate(a.due)}
                      </span>
                    </p>
                    <GoalProgress
                      action={a}
                      onChange={
                        c.archivedAt
                          ? undefined
                          : update => changeActionProgress(a.id, update)
                      }
                    />
                  </div>
                </div>
              ))}
              {!readOnly && (
                <button
                  className="add-action-button"
                  onClick={() => openAction(c.id, p.id)}
                >
                  <Plus size={16} />
                  Massnahme festhalten
                </button>
              )}
              {currentActions.length === 0 && readOnly && (
                <p className="muted padding-20">
                  Noch keine Massnahmen erfasst.
                </p>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
