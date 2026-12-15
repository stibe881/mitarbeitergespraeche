import { useId, useState, useEffect, type KeyboardEvent } from "react";
import { Link, useLocation, useSearch } from "wouter";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock3,
  FileText,
  ListChecks,
  Undo2,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Sprout,
  Target,
  Trash2,
  Users,
} from "lucide-react";
import type {
  ActionItem,
  Conversation,
  Person,
  Template,
} from "@shared/teamraum";
import {
  defaultTeamMeetingTemplate,
  formatDate,
  isOverdue,
  withActionProgress,
} from "@shared/teamraum";
import GoalProgress from "./GoalProgress";
import NotFound from "@/pages/NotFound";
import IntroQuestionsCard from "./IntroQuestionsCard";
import MagTemplateCard from "./MagTemplateCard";
import { useApp } from "./store";
import { useUndoStart } from "./useUndoStart";
import { useDeleteConversation } from "./useDeleteConversation";
import {
  Avatar,
  Badge,
  Button,
  Empty,
  Modal,
  PageHeading,
  SectionTitle,
} from "./ui";
import "./Secondary.css";

const dateValue = (value: string) =>
  new Date(value.length === 10 ? `${value}T12:00:00` : value).getTime();
const displayDate = (value: string, options?: Intl.DateTimeFormatOptions) =>
  Number.isFinite(dateValue(value))
    ? formatDate(value.length === 10 ? `${value}T12:00:00` : value, options)
    : "Datum offen";
const fullDate = (value: string) =>
  displayDate(value, { day: "numeric", month: "long", year: "numeric" });
const normalize = (value: string) => value.toLocaleLowerCase("de-CH").trim();
const today = () => new Date().toLocaleDateString("sv-SE");
const conversationTime = (conversation: Conversation) =>
  dateValue(conversation.completedAt || conversation.date);
const byMostRecent = (a: Conversation, b: Conversation) =>
  conversationTime(b) - conversationTime(a);

function SearchField({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className="sec-search">
      <Search size={17} aria-hidden="true" />
      <span className="sec-sr-only">{placeholder}</span>
      <input
        className="search-input"
        type="search"
        value={value}
        onChange={event => onChange(event.target.value)}
        placeholder={placeholder}
      />
    </label>
  );
}

function PersonFilter({
  value,
  onChange,
  people,
}: {
  value: string;
  onChange: (value: string) => void;
  people: Person[];
}) {
  return (
    <label className="sec-person-filter">
      <Users size={16} aria-hidden="true" />
      <span className="sec-sr-only">Nach Mitarbeitenden filtern</span>
      <select value={value} onChange={event => onChange(event.target.value)}>
        <option value="all">Alle Mitarbeitenden</option>
        {people.map(person => (
          <option value={person.id} key={person.id}>
            {person.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function ActionStatus({ action }: { action: ActionItem }) {
  return action.done ? (
    <Badge tone="sage">Erledigt</Badge>
  ) : isOverdue(action) ? (
    <Badge tone="rose">Überfällig</Badge>
  ) : (
    <Badge tone="blue">Offen</Badge>
  );
}

function ActionCheckbox({
  action,
  onToggle,
  disabled = false,
}: {
  action: ActionItem;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <input
      className="sec-checkbox"
      type="checkbox"
      checked={action.done}
      onChange={onToggle}
      disabled={disabled}
      aria-label={`${action.title}: als ${action.done ? "offen" : "erledigt"} markieren`}
    />
  );
}

export function ActionsPage() {
  const { workspace, setWorkspace, toggleAction, openAction } = useApp();
  const searchParams = useSearch();
  const [filter, setFilter] = useState<"open" | "overdue" | "done">(() =>
    new URLSearchParams(searchParams).get("filter") === "overdue"
      ? "overdue"
      : "open"
  );
  useEffect(() => {
    const params = new URLSearchParams(searchParams);
    setFilter(params.get("filter") === "overdue" ? "overdue" : "open");
    const person = params.get("person");
    setPersonId(workspace.people.some(p => p.id === person) ? person! : "all");
  }, [searchParams, workspace.people]);
  const [search, setSearch] = useState("");
  const [personId, setPersonId] = useState(() => {
    const person = new URLSearchParams(searchParams).get("person");
    return workspace.people.some(p => p.id === person) ? person! : "all";
  });
  const counts = {
    open: workspace.actions.filter(action => !action.done).length,
    overdue: workspace.actions.filter(isOverdue).length,
    done: workspace.actions.filter(action => action.done).length,
  };
  const people = new Map(workspace.people.map(person => [person.id, person]));
  const query = normalize(search);
  const actions = workspace.actions
    .filter(action => {
      const person = people.get(action.personId);
      const matchesStatus =
        filter === "done"
          ? action.done
          : filter === "overdue"
            ? isOverdue(action)
            : !action.done;
      return (
        matchesStatus &&
        (personId === "all" || action.personId === personId) &&
        (!query ||
          normalize(
            `${action.title} ${person?.name || ""} ${action.owner === "manager" ? "ich" : person?.name || ""}`
          ).includes(query))
      );
    })
    .sort(
      (a, b) =>
        a.due.localeCompare(b.due) || a.title.localeCompare(b.title, "de-CH")
    );
  const tabs = [
    { id: "open", title: "Offen" },
    { id: "overdue", title: "Überfällig" },
    { id: "done", title: "Erledigt" },
  ] as const;
  const resetFilters = () => {
    setSearch("");
    setPersonId("all");
    setFilter("open");
  };

  return (
    <div className="sec-page">
      <PageHeading
        eyebrow="GEMEINSAM DRANBLEIBEN"
        title="Massnahmen"
        description="Aus guten Gesprächen werden konkrete nächste Schritte."
        action={
          <Button onClick={() => openAction()}>
            <Plus size={17} />
            Neue Massnahme
          </Button>
        }
      />
      <div className="sec-summary" aria-label="Massnahmen im Überblick">
        <div className="panel sec-stat">
          <span className="sec-stat-icon sec-tone-sage">
            <ListChecks size={19} />
          </span>
          <div>
            <span className="sec-stat-label">Offene Massnahmen</span>
            <strong>{counts.open}</strong>
          </div>
        </div>
        <div className="panel sec-stat">
          <span className="sec-stat-icon sec-tone-rose">
            <Clock3 size={19} />
          </span>
          <div>
            <span className="sec-stat-label">Davon überfällig</span>
            <strong>{counts.overdue}</strong>
          </div>
        </div>
        <div className="panel sec-stat">
          <span className="sec-stat-icon sec-tone-blue">
            <CheckCheck size={19} />
          </span>
          <div>
            <span className="sec-stat-label">Bereits erledigt</span>
            <strong>{counts.done}</strong>
          </div>
        </div>
      </div>
      <section className="panel sec-actions-panel" aria-label="Massnahmenliste">
        <div className="sec-toolbar">
          <div
            className="tab-group sec-filter-tabs"
            aria-label="Massnahmenstatus"
          >
            {tabs.map(tab => (
              <button
                key={tab.id}
                type="button"
                className={filter === tab.id ? "active" : ""}
                aria-pressed={filter === tab.id}
                onClick={() => setFilter(tab.id)}
              >
                {tab.title}
                <span className="sec-tab-count">{counts[tab.id]}</span>
              </button>
            ))}
          </div>
          <div className="sec-filter-fields">
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="Massnahmen suchen …"
            />
            <PersonFilter
              value={personId}
              onChange={setPersonId}
              people={workspace.people}
            />
          </div>
        </div>
        <p className="sec-result-count" role="status">
          {actions.length} {actions.length === 1 ? "Massnahme" : "Massnahmen"}
          {query || personId !== "all" ? " für diese Auswahl" : ""}
        </p>
        {actions.length ? (
          <div
            className="sec-table-scroll"
            role="region"
            aria-label="Massnahmen, horizontal scrollbar"
            tabIndex={0}
          >
            <table className="sec-action-table">
              <thead>
                <tr>
                  <th scope="col">Massnahme</th>
                  <th scope="col">Mitarbeitende</th>
                  <th scope="col">Verantwortlich</th>
                  <th scope="col">Fällig am</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {actions.map(action => {
                  const person = people.get(action.personId);
                  const archived = Boolean(
                    workspace.conversations.find(
                      item => item.id === action.conversationId
                    )?.archivedAt
                  );
                  return (
                    <tr
                      key={action.id}
                      className={action.done ? "sec-action-completed" : ""}
                    >
                      <td>
                        <div className="sec-action-title">
                          <ActionCheckbox
                            action={action}
                            onToggle={() => toggleAction(action.id)}
                            disabled={archived}
                          />
                          <span>{action.title}</span>
                        </div>
                      </td>
                      <td>
                        {person ? (
                          <Link
                            href={`/team/${encodeURIComponent(person.id)}`}
                            className="sec-person-link"
                          >
                            <Avatar person={person} size="sm" />
                            <span>{person.name}</span>
                          </Link>
                        ) : (
                          <span className="muted">Person nicht verfügbar</span>
                        )}
                      </td>
                      <td>
                        <span className="sec-owner">
                          {action.owner === "manager" ? (
                            <>
                              <span className="sec-owner-me">I</span>Ich
                            </>
                          ) : (
                            person?.name || "Mitarbeitende"
                          )}
                        </span>
                      </td>
                      <td>
                        <time
                          className={
                            !action.done && isOverdue(action)
                              ? "sec-overdue"
                              : ""
                          }
                          dateTime={action.due}
                          title={fullDate(action.due)}
                        >
                          {displayDate(action.due, {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </time>
                      </td>
                      <td>
                        <GoalProgress
                          action={action}
                          onChange={
                            archived
                              ? undefined
                              : update =>
                                  setWorkspace(current => ({
                                    ...current,
                                    actions: current.actions.map(item =>
                                      item.id === action.id
                                        ? withActionProgress(item, update)
                                        : item
                                    ),
                                  }))
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title={
              query || personId !== "all"
                ? "Keine passenden Massnahmen"
                : filter === "done"
                  ? "Noch keine erledigten Massnahmen"
                  : filter === "overdue"
                    ? "Alles im grünen Bereich"
                    : "Keine offenen Massnahmen"
            }
            text={
              query || personId !== "all"
                ? "Passe die Suche oder die Mitarbeitendenauswahl an."
                : filter === "overdue"
                  ? "Aktuell ist keine Massnahme überfällig."
                  : filter === "done"
                    ? "Sobald du eine Massnahme abhäkst, findest du sie hier."
                    : "Halte den nächsten Schritt aus einem Gespräch als Massnahme fest."
            }
            action={
              query || personId !== "all" ? (
                <Button variant="secondary" onClick={resetFilters}>
                  Filter zurücksetzen
                </Button>
              ) : filter === "open" ? (
                <Button onClick={() => openAction()}>
                  <Plus size={16} />
                  Massnahme erstellen
                </Button>
              ) : undefined
            }
          />
        )}
      </section>
      <p className="sec-page-note">
        <CheckCircle2 size={15} />
        Mit einem Häkchen erledigen. Fortschritt, Notiz und Unterstützung direkt
        bearbeiten.
      </p>
    </div>
  );
}

const templateVisuals = {
  "Weekly 1-on-1": {
    icon: MessageCircle,
    tone: "sage",
    label: "Für den regelmässigen Austausch",
  },
  Entwicklungsgespräch: {
    icon: Sprout,
    tone: "purple",
    label: "Für persönliche Entwicklung",
  },
  Jahresgespräch: {
    icon: Target,
    tone: "amber",
    label: "Für Rückblick und Ausblick",
  },
  Onboarding: { icon: Users, tone: "blue", label: "Für einen guten Start" },
  Teammeeting: {
    icon: Users,
    tone: "sage",
    label: "Für das ganze Team",
  },
};
const TEAM_ID = "__teammeeting";

type TemplateDraft = { description: string; duration: string; topics: string };

export function TemplatesPage() {
  const { workspace, setWorkspace, openPlan } = useApp();
  const [, navigate] = useLocation();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<TemplateDraft>({
    description: "",
    duration: "30",
    topics: "",
  });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const formId = useId();
  const teamTemplate =
    workspace.teamMeetingTemplate ?? defaultTeamMeetingTemplate();
  const teamCard = { id: TEAM_ID, name: "Teammeeting", ...teamTemplate };
  const template: { id: string; name: string } | undefined =
    editing === TEAM_ID
      ? teamCard
      : workspace.templates.find(item => item.id === editing);
  const topics = draft.topics
    .split(/\r?\n/)
    .map(topic => topic.trim())
    .filter(Boolean);
  const editTemplate = (item: {
    id: string;
    description: string;
    duration: number;
    topics: string[];
  }) => {
    setDraft({
      description: item.description,
      duration: String(item.duration),
      topics: item.topics.join("\n"),
    });
    setEditing(item.id);
    setError("");
    setNotice("");
  };
  const saveTemplate = () => {
    if (!template) return;
    const duration = Number(draft.duration);
    if (!Number.isInteger(duration) || duration < 5 || duration > 480) {
      setError("Bitte gib eine Dauer zwischen 5 und 480 Minuten ein.");
      return;
    }
    if (topics.length > 100 || topics.some(topic => topic.length > 500)) {
      setError(
        "Bitte verwende höchstens 100 Themen mit je maximal 500 Zeichen."
      );
      return;
    }
    if (draft.description.length > 2000) {
      setError("Die Beschreibung darf maximal 2000 Zeichen lang sein.");
      return;
    }
    const change = { description: draft.description.trim(), duration, topics };
    setWorkspace(current =>
      template.id === TEAM_ID
        ? { ...current, teamMeetingTemplate: change }
        : {
            ...current,
            templates: current.templates.map(item =>
              item.id === template.id ? { ...item, ...change } : item
            ),
          }
    );
    setNotice(`«${template.name}» wurde angepasst.`);
    setEditing(null);
  };

  return (
    <div className="sec-page">
      <PageHeading
        eyebrow="GUT VORBEREITET INS GESPRÄCH"
        title="Vorlagen"
        description="Ein guter Rahmen. Mehr Raum für das Wesentliche."
      />
      <div className="sec-template-intro">
        <span className="sec-intro-icon">
          <Sparkles size={19} />
        </span>
        <div>
          <strong>Gute Gespräche beginnen nicht bei null.</strong>
          <p>
            Wähle einen Rahmen und passe ihn an euch an. Die Agenda bleibt in
            jedem Gespräch flexibel.
          </p>
        </div>
      </div>
      {notice && (
        <p className="sec-save-notice" role="status">
          <CheckCircle2 size={16} />
          {notice}
        </p>
      )}
      <div className="sec-template-grid">
        {[...workspace.templates, teamCard].map(item => {
          const visual =
            templateVisuals[item.name as keyof typeof templateVisuals];
          const Icon = visual.icon;
          return (
            <article className="panel sec-template-card" key={item.id}>
              <div className="sec-template-top">
                <span className={`sec-template-icon sec-tone-${visual.tone}`}>
                  <Icon size={25} strokeWidth={1.7} />
                </span>
                <span className="sec-template-caption">{visual.label}</span>
              </div>
              <h2>{item.name}</h2>
              <p className="sec-template-description">
                {item.description ||
                  "Dein individueller Rahmen für einen wertvollen Austausch."}
              </p>
              <div className="sec-template-meta">
                <span>
                  <Clock3 size={15} />
                  {item.duration} Min.
                </span>
                <span>
                  <ListChecks size={15} />
                  {item.topics.length}{" "}
                  {item.topics.length === 1 ? "Thema" : "Themen"}
                </span>
              </div>
              <div className="sec-template-topics">
                <h3>Darüber sprechen wir</h3>
                {item.topics.length ? (
                  <ol>
                    {item.topics.map((topic, index) => (
                      <li key={`${index}-${topic}`}>
                        <span aria-hidden="true">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                        <span>{topic}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="muted">
                    Noch keine Themen. Ergänze sie unter «Anpassen».
                  </p>
                )}
              </div>
              <div className="sec-template-footer">
                <Button
                  onClick={() =>
                    item.id === TEAM_ID
                      ? navigate("/teammeetings?neu=1")
                      : openPlan(undefined, item.id)
                  }
                >
                  Vorlage verwenden
                  <ArrowRight size={16} />
                </Button>
                <Button variant="ghost" onClick={() => editTemplate(item)}>
                  <Pencil size={15} />
                  Anpassen
                </Button>
              </div>
            </article>
          );
        })}
      </div>
      <IntroQuestionsCard />
      <MagTemplateCard />
      {!workspace.templates.length && (
        <div className="panel">
          <Empty
            title="Noch keine Vorlagen"
            text="In diesem Arbeitsbereich sind noch keine Gesprächsvorlagen hinterlegt."
          />
        </div>
      )}
      <p className="sec-page-note">
        <ShieldCheck size={15} />
        Vorlagen geben Orientierung. Im Mittelpunkt steht immer der Mensch.
      </p>
      <Modal
        title={template ? `${template.name} anpassen` : "Vorlage anpassen"}
        description="Änderungen gelten für neue Gespräche. Bestehende Gesprächsagenden bleiben unverändert."
        open={!!template}
        onClose={() => setEditing(null)}
      >
        <form
          className="sec-template-form"
          onSubmit={event => {
            event.preventDefault();
            saveTemplate();
          }}
        >
          <label className="field" htmlFor={`${formId}-description`}>
            Beschreibung
            <textarea
              id={`${formId}-description`}
              value={draft.description}
              onChange={event =>
                setDraft({ ...draft, description: event.target.value })
              }
              rows={3}
              maxLength={2000}
            />
          </label>
          <label className="field" htmlFor={`${formId}-duration`}>
            Dauer in Minuten
            <input
              id={`${formId}-duration`}
              type="number"
              min={5}
              max={480}
              step={1}
              required
              value={draft.duration}
              onChange={event =>
                setDraft({ ...draft, duration: event.target.value })
              }
            />
          </label>
          <label className="field" htmlFor={`${formId}-topics`}>
            Gesprächsthemen
            <textarea
              id={`${formId}-topics`}
              value={draft.topics}
              onChange={event =>
                setDraft({ ...draft, topics: event.target.value })
              }
              rows={7}
              aria-describedby={`${formId}-help`}
            />
            <span id={`${formId}-help`} className="sec-field-hint">
              Ein Thema pro Zeile. Zum Entfernen einfach die Zeile löschen.{" "}
              {topics.length}/100 Themen.
            </span>
          </label>
          {error && (
            <p className="sec-form-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Abbrechen
            </Button>
            <Button type="submit">
              <Check size={16} />
              Änderungen speichern
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function HistoryCard({
  conversation,
  person,
  actionCount,
  compact = false,
}: {
  conversation: Conversation;
  person?: Person;
  actionCount: number;
  compact?: boolean;
}) {
  const sharedNotes = conversation.notes.filter(
    note => note.visibility === "shared"
  ).length;
  const { remove, busy } = useDeleteConversation();
  return (
    <article
      className={`panel sec-history-card ${compact ? "sec-history-compact" : ""}`}
    >
      <div className="sec-history-date">
        <CalendarDays size={16} />
        <time dateTime={conversation.date}>{fullDate(conversation.date)}</time>
      </div>
      <div className="sec-history-body">
        {!compact && person && (
          <Link
            className="sec-person-link sec-history-person"
            href={`/team/${encodeURIComponent(person.id)}`}
          >
            <Avatar person={person} size="sm" />
            <span>{person.name}</span>
            <span className="sec-history-role">{person.role}</span>
          </Link>
        )}
        <h3>
          <Link href={`/protokoll/${encodeURIComponent(conversation.id)}`}>
            {conversation.title}
          </Link>
        </h3>
        <div className="sec-history-meta">
          <span>
            <MessageSquare size={14} />
            {sharedNotes}{" "}
            {sharedNotes === 1 ? "geteilte Notiz" : "geteilte Notizen"}
          </span>
          <span>
            <ListChecks size={14} />
            {actionCount} {actionCount === 1 ? "Massnahme" : "Massnahmen"}
          </span>
          <span>
            <Clock3 size={14} />
            {conversation.duration} Min.
          </span>
        </div>
      </div>
      <div className="sec-history-end">
        {conversation.archivedAt && <Badge tone="neutral">Archiviert</Badge>}
        <Badge tone={conversation.confirmedAt ? "sage" : "amber"}>
          {conversation.confirmedAt ? "Bestätigt" : "Bestätigung offen"}
        </Badge>
        <Link
          className="sec-protocol-link"
          href={`/protokoll/${encodeURIComponent(conversation.id)}`}
        >
          Protokoll ansehen
          <ArrowRight size={15} />
        </Link>
        {!conversation.archivedAt && (
          <button
            type="button"
            className="sec-history-delete"
            aria-label={`Gespräch «${conversation.title}» löschen`}
            title="Gespräch löschen"
            disabled={busy}
            onClick={() => void remove(conversation, person?.name ?? "")}
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>
    </article>
  );
}

export function HistoryPage() {
  const { workspace } = useApp();
  const [search, setSearch] = useState("");
  const [personId, setPersonId] = useState("all");
  const people = new Map(workspace.people.map(person => [person.id, person]));
  const actionCounts = new Map<string, number>();
  workspace.actions.forEach(action =>
    actionCounts.set(
      action.conversationId,
      (actionCounts.get(action.conversationId) || 0) + 1
    )
  );
  const completed = workspace.conversations.filter(
    conversation => conversation.status === "completed"
  );
  const query = normalize(search);
  const conversations = completed
    .filter(
      conversation =>
        (personId === "all" || conversation.personId === personId) &&
        (!query ||
          normalize(
            `${conversation.title} ${conversation.type} ${people.get(conversation.personId)?.name || ""} ${conversation.notes
              .filter(note => note.visibility === "shared")
              .map(note => note.text)
              .join(" ")}`
          ).includes(query))
    )
    .sort(byMostRecent);
  const groups = new Map<string, Conversation[]>();
  conversations.forEach(conversation => {
    const month = displayDate(conversation.completedAt || conversation.date, {
      month: "long",
      year: "numeric",
    });
    groups.set(month, [...(groups.get(month) || []), conversation]);
  });
  const reset = () => {
    setSearch("");
    setPersonId("all");
  };

  return (
    <div className="sec-page">
      <PageHeading
        eyebrow="FESTGEHALTEN. NICHT VERGESSEN."
        title="Gesprächsverlauf"
        description="Gemeinsame Erkenntnisse, Vereinbarungen und Fortschritte an einem Ort."
      />
      <div className="panel sec-history-filter">
        <div className="sec-history-total">
          <span className="sec-stat-icon sec-tone-sage">
            <FileText size={19} />
          </span>
          <div>
            <strong>
              {completed.length}{" "}
              {completed.length === 1
                ? "abgeschlossenes Gespräch"
                : "abgeschlossene Gespräche"}
            </strong>
            <p>Ein Rückblick auf euren gemeinsamen Weg.</p>
          </div>
        </div>
        <div className="sec-filter-fields">
          <SearchField
            value={search}
            onChange={setSearch}
            placeholder="Gespräche durchsuchen …"
          />
          <PersonFilter
            value={personId}
            onChange={setPersonId}
            people={workspace.people}
          />
        </div>
      </div>
      <div className="sec-history-list-heading">
        <h2>Alle Protokolle</h2>
        <span className="muted" role="status">
          {conversations.length}{" "}
          {conversations.length === 1 ? "Ergebnis" : "Ergebnisse"} · Neueste
          zuerst
        </span>
      </div>
      {conversations.length ? (
        <div className="sec-history-groups">
          {Array.from(groups, ([month, items]) => (
            <section
              className="sec-history-group"
              key={month}
              aria-label={month}
            >
              <h3 className="sec-month-heading">
                {month}
                <span>{items.length}</span>
              </h3>
              <div className="sec-history-cards">
                {items.map(conversation => (
                  <HistoryCard
                    key={conversation.id}
                    conversation={conversation}
                    person={people.get(conversation.personId)}
                    actionCount={actionCounts.get(conversation.id) || 0}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="panel">
          <Empty
            title={
              query || personId !== "all"
                ? "Keine passenden Gespräche"
                : "Euer Verlauf beginnt mit einem Gespräch"
            }
            text={
              query || personId !== "all"
                ? "Versuche einen anderen Suchbegriff oder wähle andere Mitarbeitende aus."
                : "Sobald ein Gespräch abgeschlossen ist, erscheint hier das zugehörige Protokoll."
            }
            action={
              query || personId !== "all" ? (
                <Button variant="secondary" onClick={reset}>
                  Filter zurücksetzen
                </Button>
              ) : undefined
            }
          />
        </div>
      )}
      <p className="sec-page-note">
        <ShieldCheck size={15} />
        Hier zählen nur geteilte Notizen. Private Gedanken bleiben privat.
      </p>
    </div>
  );
}

export function PersonPage({ id }: { id: string }) {
  const { workspace, loading } = useApp();
  const person = workspace.people.find(item => item.id === id);
  if (!person)
    return loading ? (
      <div className="panel sec-loading" role="status">
        Profil wird geladen …
      </div>
    ) : (
      <NotFound />
    );
  return <PersonDetail key={person.id} person={person} />;
}

function PersonDetail({ person }: { person: Person }) {
  const {
    workspace,
    setWorkspace,
    toggleAction,
    openPlan,
    openAction,
    updateConversation,
  } = useApp();
  const [, navigate] = useLocation();
  const [tab, setTab] = useState<"overview" | "history">("overview");
  const [editingFocus, setEditingFocus] = useState(false);
  const [focus, setFocus] = useState(person.focus);
  const [focusSaved, setFocusSaved] = useState(false);
  const profileId = useId();
  const conversations = workspace.conversations.filter(
    conversation => conversation.personId === person.id
  );
  const completed = conversations
    .filter(conversation => conversation.status === "completed")
    .sort(byMostRecent);
  const actions = workspace.actions.filter(
    action => action.personId === person.id
  );
  const openActions = actions
    .filter(action => !action.done)
    .sort((a, b) => a.due.localeCompare(b.due));
  const active = conversations
    .filter(
      conversation =>
        !conversation.archivedAt && conversation.status === "active"
    )
    .sort((a, b) => dateValue(a.date) - dateValue(b.date))[0];
  const next =
    active ||
    conversations
      .filter(
        conversation =>
          !conversation.archivedAt &&
          conversation.status === "planned" &&
          conversation.date.slice(0, 10) >= today()
      )
      .sort((a, b) => dateValue(a.date) - dateValue(b.date))[0];
  const sharedNotes = completed
    .flatMap(conversation =>
      conversation.notes
        .filter(note => note.visibility === "shared")
        .map(note => ({ ...note, conversation }))
    )
    .sort((a, b) => dateValue(b.createdAt) - dateValue(a.createdAt));
  const actionCounts = new Map<string, number>();
  actions.forEach(action =>
    actionCounts.set(
      action.conversationId,
      (actionCounts.get(action.conversationId) || 0) + 1
    )
  );
  const saveFocus = () => {
    setWorkspace(current => ({
      ...current,
      people: current.people.map(item =>
        item.id === person.id ? { ...item, focus: focus.trim() } : item
      ),
    }));
    setEditingFocus(false);
    setFocusSaved(true);
  };
  const undoStart = useUndoStart();
  const openConversation = () => {
    if (!next || next.archivedAt) return;
    if (next.status !== "active")
      updateConversation(next.id, { status: "active" });
    navigate(`/fokus/${encodeURIComponent(next.id)}`);
  };
  const moveTab = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const selected =
        event.key === "Home"
          ? "overview"
          : event.key === "End"
            ? "history"
            : tab === "overview"
              ? "history"
              : "overview";
      setTab(selected);
      document.getElementById(`${profileId}-${selected}-tab`)?.focus();
    }
  };

  return (
    <div className="sec-page">
      <Link href="/" className="sec-back-link">
        <ArrowLeft size={16} />
        Zurück zum Team
      </Link>
      <div className="sec-profile-heading">
        <div className="sec-profile-person">
          <Avatar person={person} size="lg" />
          <div>
            <div className="sec-profile-eyebrow">MITARBEITENDENPROFIL</div>
            <h1>{person.name}</h1>
            <p>{person.role}</p>
          </div>
        </div>
        <Button onClick={() => openPlan(person.id)}>
          <Plus size={17} />
          Gespräch planen
        </Button>
      </div>
      <div className="sec-profile-context">
        <span>
          <Target size={15} />
          {person.focus || "Noch kein gemeinsamer Fokus festgelegt"}
        </span>
        {person.email && (
          <a href={`mailto:${person.email}`}>
            <Mail size={15} />
            {person.email}
          </a>
        )}
        {person.employeeNumber && (
          <span>Personalnummer: {person.employeeNumber}</span>
        )}
        {person.department && <span>Abteilung: {person.department}</span>}
      </div>
      <div
        className="tab-group sec-profile-tabs"
        role="tablist"
        aria-label="Profilbereiche"
      >
        <button
          type="button"
          id={`${profileId}-overview-tab`}
          role="tab"
          aria-selected={tab === "overview"}
          aria-controls={`${profileId}-overview-panel`}
          tabIndex={tab === "overview" ? 0 : -1}
          className={tab === "overview" ? "active" : ""}
          onClick={() => setTab("overview")}
          onKeyDown={moveTab}
        >
          Übersicht
        </button>
        <button
          type="button"
          id={`${profileId}-history-tab`}
          role="tab"
          aria-selected={tab === "history"}
          aria-controls={`${profileId}-history-panel`}
          tabIndex={tab === "history" ? 0 : -1}
          className={tab === "history" ? "active" : ""}
          onClick={() => setTab("history")}
          onKeyDown={moveTab}
        >
          Gesprächsverlauf
          <span className="sec-tab-count">{completed.length}</span>
        </button>
      </div>
      <div
        id={`${profileId}-overview-panel`}
        role="tabpanel"
        aria-labelledby={`${profileId}-overview-tab`}
        hidden={tab !== "overview"}
      >
        <div className="sec-profile-grid">
          <div className="sec-profile-main">
            <section className="panel sec-detail-panel sec-next-meeting">
              <SectionTitle
                title={
                  next?.status === "active"
                    ? "Laufendes Gespräch"
                    : "Nächstes Gespräch"
                }
                action={
                  next ? (
                    <Badge tone={next.status === "active" ? "sage" : "blue"}>
                      {next.status === "active" ? "Im Gespräch" : "Geplant"}
                    </Badge>
                  ) : undefined
                }
              />
              {next ? (
                <>
                  <div className="sec-next-content">
                    <div className="sec-calendar-tile">
                      <span>{displayDate(next.date, { month: "short" })}</span>
                      <strong>
                        {displayDate(next.date, { day: "2-digit" })}
                      </strong>
                    </div>
                    <div>
                      <h3>
                        <Link
                          href={`/gespraech/${encodeURIComponent(next.id)}`}
                        >
                          {next.title}
                        </Link>
                      </h3>
                      <p>
                        {displayDate(next.date, {
                          weekday: "long",
                          day: "numeric",
                          month: "long",
                          year: "numeric",
                        })}
                      </p>
                      <div className="sec-meeting-meta">
                        <span>
                          <Clock3 size={14} />
                          {next.duration} Min.
                        </span>
                        {next.date.includes("T") && (
                          <span>
                            {displayDate(next.date, {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}{" "}
                            Uhr
                          </span>
                        )}
                        {next.location && (
                          <span>
                            <MapPin size={14} />
                            {next.location}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="sec-meeting-footer">
                    <Link
                      className="sec-text-link"
                      href={`/gespraech/${encodeURIComponent(next.id)}`}
                    >
                      Agenda ansehen
                      <ArrowRight size={15} />
                    </Link>
                    {next.status === "active" && !next.archivedAt && (
                      <Button
                        variant="secondary"
                        onClick={() => undoStart(next, person.name)}
                      >
                        <Undo2 size={15} />
                        Start rückgängig
                      </Button>
                    )}
                    <Button onClick={openConversation}>
                      <MessageCircle size={16} />
                      {next.status === "active"
                        ? "Gespräch fortsetzen"
                        : "Gespräch starten"}
                    </Button>
                  </div>
                </>
              ) : (
                <div className="sec-inline-empty">
                  <CalendarDays size={27} />
                  <h3>Zeit für euren nächsten Austausch?</h3>
                  <p>
                    Ein regelmässiges Gespräch schafft Klarheit und Verbindung.
                  </p>
                  <Button
                    variant="secondary"
                    onClick={() => openPlan(person.id)}
                  >
                    <Plus size={16} />
                    Gespräch planen
                  </Button>
                </div>
              )}
            </section>
            <section className="panel sec-detail-panel">
              <SectionTitle
                title="Offene Massnahmen"
                caption={`${openActions.length} ${openActions.length === 1 ? "nächster Schritt" : "nächste Schritte"} für euren gemeinsamen Fortschritt`}
                action={
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => openAction(undefined, person.id)}
                    aria-label={`Neue Massnahme für ${person.name}`}
                  >
                    <Plus size={18} />
                  </button>
                }
              />
              {openActions.length ? (
                <ul className="sec-person-actions">
                  {openActions.map(action => (
                    <li key={action.id}>
                      <ActionCheckbox
                        action={action}
                        onToggle={() => toggleAction(action.id)}
                        disabled={Boolean(
                          workspace.conversations.find(
                            item => item.id === action.conversationId
                          )?.archivedAt
                        )}
                      />
                      <div>
                        <strong>{action.title}</strong>
                        <p>
                          Verantwortlich:{" "}
                          {action.owner === "manager" ? "Ich" : person.name}
                          <span aria-hidden="true"> · </span>
                          <time
                            className={isOverdue(action) ? "sec-overdue" : ""}
                            dateTime={action.due}
                          >
                            {displayDate(action.due, {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })}
                          </time>
                        </p>
                      </div>
                      <ActionStatus action={action} />
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="sec-small-empty">
                  <CheckCircle2 size={23} />
                  <div>
                    <strong>Keine offenen Massnahmen</strong>
                    <p>
                      Alle vereinbarten Schritte sind erledigt. Neue Massnahmen
                      kannst du jederzeit ergänzen.
                    </p>
                  </div>
                </div>
              )}
            </section>
            <section className="panel sec-detail-panel">
              <SectionTitle
                title="Letzte Gespräche"
                action={
                  completed.length > 3 ? (
                    <Button variant="ghost" onClick={() => setTab("history")}>
                      Alle ansehen
                      <ArrowRight size={15} />
                    </Button>
                  ) : undefined
                }
              />
              {completed.length ? (
                <ol className="sec-timeline">
                  {completed.slice(0, 3).map(conversation => (
                    <li key={conversation.id}>
                      <span className="sec-timeline-dot" aria-hidden="true" />
                      <div>
                        <time dateTime={conversation.date}>
                          {fullDate(conversation.date)}
                        </time>
                        <Link
                          href={`/protokoll/${encodeURIComponent(conversation.id)}`}
                        >
                          {conversation.title}
                          <ArrowRight size={15} />
                        </Link>
                        <p>
                          {
                            conversation.notes.filter(
                              note => note.visibility === "shared"
                            ).length
                          }{" "}
                          geteilte Notizen ·{" "}
                          {actionCounts.get(conversation.id) || 0} Massnahmen
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="sec-muted-copy">
                  Nach eurem ersten abgeschlossenen Gespräch findest du hier
                  euren gemeinsamen Verlauf.
                </p>
              )}
            </section>
          </div>
          <aside className="sec-profile-aside" aria-label="Gemeinsamer Kontext">
            <section className="panel sec-detail-panel sec-focus-panel">
              <SectionTitle
                title="Aktueller Fokus"
                action={
                  !editingFocus ? (
                    <button
                      type="button"
                      className="icon-button"
                      aria-label="Aktuellen Fokus bearbeiten"
                      onClick={() => {
                        setFocus(person.focus);
                        setEditingFocus(true);
                        setFocusSaved(false);
                      }}
                    >
                      <Pencil size={16} />
                    </button>
                  ) : undefined
                }
              />
              <span className="sec-focus-symbol">
                <Target size={22} />
              </span>
              {editingFocus ? (
                <form
                  onSubmit={event => {
                    event.preventDefault();
                    saveFocus();
                  }}
                >
                  <label className="field" htmlFor={`${profileId}-focus`}>
                    Was steht gerade im Mittelpunkt?
                    <textarea
                      id={`${profileId}-focus`}
                      value={focus}
                      onChange={event => setFocus(event.target.value)}
                      rows={4}
                      maxLength={2000}
                      autoFocus
                    />
                  </label>
                  <div className="sec-focus-actions">
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setEditingFocus(false);
                        setFocus(person.focus);
                      }}
                    >
                      Abbrechen
                    </Button>
                    <Button type="submit">Speichern</Button>
                  </div>
                </form>
              ) : (
                <>
                  <p className="sec-focus-text">
                    {person.focus || "Was möchtet ihr gemeinsam bewegen?"}
                  </p>
                  <p className="sec-focus-hint">
                    Ein gemeinsamer Schwerpunkt für eure nächsten Gespräche.
                  </p>
                  {focusSaved && (
                    <p className="sec-save-notice" role="status">
                      <Check size={14} />
                      Fokus aktualisiert
                    </p>
                  )}
                </>
              )}
            </section>
            <section className="panel sec-detail-panel sec-shared-notes">
              <SectionTitle
                title="Zuletzt festgehalten"
                caption="Geteilte Notizen aus euren Gesprächen"
              />
              {sharedNotes.length ? (
                <div className="sec-note-list">
                  {sharedNotes.slice(0, 2).map(note => (
                    <article key={`${note.conversation.id}-${note.id}`}>
                      <MessageSquare size={17} />
                      <p>{note.text || "Notiz ohne Text"}</p>
                      <Link
                        href={`/protokoll/${encodeURIComponent(note.conversation.id)}`}
                      >
                        {fullDate(note.conversation.date)}
                        <ArrowRight size={13} />
                      </Link>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="sec-muted-copy">
                  Eure geteilten Erkenntnisse erscheinen hier nach dem Gespräch.
                  Private Notizen bleiben ausgeblendet.
                </p>
              )}
            </section>
            <div className="sec-profile-footnote">
              <ShieldCheck size={16} />
              <p>
                Raum für Vertrauen.
                <br />
                Geteilte Inhalte bleiben von privaten Notizen getrennt.
              </p>
            </div>
          </aside>
        </div>
      </div>
      <div
        id={`${profileId}-history-panel`}
        role="tabpanel"
        aria-labelledby={`${profileId}-history-tab`}
        hidden={tab !== "history"}
      >
        <SectionTitle
          title="Euer Gesprächsverlauf"
          caption={`${completed.length} abgeschlossene ${completed.length === 1 ? "Gespräch" : "Gespräche"} · Neueste zuerst`}
        />
        {completed.length ? (
          <div className="sec-history-cards">
            {completed.map(conversation => (
              <HistoryCard
                compact
                key={conversation.id}
                conversation={conversation}
                actionCount={actionCounts.get(conversation.id) || 0}
              />
            ))}
          </div>
        ) : (
          <div className="panel">
            <Empty
              title="Euer gemeinsamer Weg beginnt hier"
              text="Abgeschlossene Gespräche erscheinen hier mit allen geteilten Notizen und vereinbarten Massnahmen."
              action={
                <Button onClick={() => openPlan(person.id)}>
                  <Plus size={16} />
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
