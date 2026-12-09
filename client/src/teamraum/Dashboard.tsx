import { requiresHr, nextSteps } from "@shared/reminders";
import { preparationOf } from "@shared/preparation";
import { useState } from "react";
import { Link, useLocation } from "wouter";
import {
  Bell,
  ArrowRight,
  Plus,
  Users,
  MessageSquare,
  CheckCheck,
  AlertCircle,
  Clock3,
  CalendarDays,
  Search,
  ChevronDown,
  ArrowUpRight,
  SlidersHorizontal,
  Play,
  CircleCheck,
  Sparkles,
  MoreHorizontal,
} from "lucide-react";
import { useApp } from "./store";
import { Avatar, Badge, Button, Empty, SectionTitle } from "./ui";
import { isOverdue, formatDate, type Conversation } from "@shared/teamraum";
const localDay = (date: string) => new Date(date).toLocaleDateString("sv-SE");
export default function Dashboard() {
  const {
    workspace: w,
    openPlan,
    openAction,
    setModal,
    toggleAction,
    auth,
    submissions,
  } = useApp();
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all");
  const [, navigate] = useLocation();
  const today = new Date().toLocaleDateString("sv-SE");
  const activeConversationIds = new Set(
    w.conversations.filter(c => !c.archivedAt).map(c => c.id)
  );
  const activeActions = w.actions.filter(a =>
    activeConversationIds.has(a.conversationId)
  );
  const planned = w.conversations
    .filter(c => c.status !== "completed" && !c.archivedAt)
    .sort((a, b) => a.date.localeCompare(b.date));
  const todays = planned.filter(c => localDay(c.date) === today);
  const open = activeActions.filter(a => !a.done),
    overdue = open.filter(isOverdue);
  const weekStart = new Date();
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const thisWeek = w.conversations.filter(
    c =>
      !c.archivedAt &&
      new Date(c.date) >= weekStart &&
      new Date(c.date) < weekEnd
  ).length;
  const people = w.people
    .filter(p =>
      `${p.name} ${p.role}`.toLowerCase().includes(search.toLowerCase())
    )
    .filter(
      p =>
        filter === "all" ||
        (filter === "overdue"
          ? open.some(a => a.personId === p.id && isOverdue(a))
          : planned.some(c => c.personId === p.id))
    );
  const time = new Date().getHours();
  const greeting =
    time < 11 ? "Guten Morgen" : time < 18 ? "Guten Tag" : "Guten Abend";
  const name = auth.user?.name?.split(" ")[0] || "schön, dass du da bist";
  function MeetingCard({ c }: { c: Conversation }) {
    const person = w.people.find(p => p.id === c.personId)!;
    return (
      <article className="meeting-card">
        <div className="meeting-top">
          <span className="meeting-time">
            <Clock3 size={14} />
            {formatDate(c.date, { hour: "2-digit", minute: "2-digit" })}{" "}
            <span>· {c.duration} Min.</span>
          </span>
          <Badge tone={c.status === "active" ? "sage" : preparationOf(c).tone}>
            {c.status === "active" ? "Läuft" : preparationOf(c).label}
          </Badge>
        </div>
        <Link href={`/team/${person.id}`} className="meeting-person">
          <Avatar person={person} size="lg" />
          <div>
            <h3>{person.name}</h3>
            <p>{c.type}</p>
          </div>
        </Link>
        <div className="meeting-meta">
          <span>
            <MessageSquare size={13} />
            {c.agenda.length} Agendapunkte
          </span>
          {preparationOf(c).hints.map(hint => (
            <span key={hint} className="prep-hint">
              {hint}
            </span>
          ))}
        </div>
        <div className="meeting-buttons">
          <Link className="btn secondary" href={`/gespraech/${c.id}`}>
            Vorbereiten
          </Link>
          <Link className="btn primary" href={`/fokus/${c.id}`}>
            <Play size={13} fill="currentColor" />
            Starten
          </Link>
        </div>
      </article>
    );
  }
  return (
    <div className="dashboard page-enter">
      <div className="dashboard-greeting">
        <div>
          <div className="eyebrow">
            <span className="small-green-line" />
            MENSCHEN IM MITTELPUNKT
          </div>
          <h1>
            {greeting}, {name}
            <span className="greeting-dot">.</span>
          </h1>
          <p>Ein klarer Überblick. Mehr Raum für gute Gespräche.</p>
        </div>
        <div className="greeting-actions">
          <span className="date-pill">
            <CalendarDays size={15} />
            {formatDate(new Date().toISOString(), {
              weekday: "short",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </span>
          <Button onClick={() => openPlan()}>
            <Plus size={16} />
            Gespräch planen
          </Button>
        </div>
      </div>
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">
            Dein Team
            <span className="stat-icon sage">
              <Users size={17} />
            </span>
          </div>
          <div className="stat-value">
            {w.people.length}
            <span>Menschen</span>
          </div>
          <div className="stat-footer">
            <span className="tiny-dot sage" />
            Gemeinsam weiterkommen
          </div>
        </div>
        <Link href="/gespraeche" className="stat-card">
          <div className="stat-label">
            Gespräche diese Woche
            <span className="stat-icon blue">
              <MessageSquare size={17} />
            </span>
          </div>
          <div className="stat-value">
            {thisWeek}
            <span>Gespräche</span>
          </div>
          <div className="stat-footer">
            <span className="today-chip">{todays.length} heute</span>
            <span>Raum für Austausch</span>
            <ArrowUpRight size={13} />
          </div>
        </Link>
        <Link href="/massnahmen" className="stat-card">
          <div className="stat-label">
            Offene Massnahmen
            <span className="stat-icon purple">
              <CheckCheck size={17} />
            </span>
          </div>
          <div className="stat-value">
            {open.length}
            <span>nächste Schritte</span>
          </div>
          <div className="stat-footer">
            {activeActions.filter(a => a.done).length} bereits erledigt
            <ArrowUpRight size={13} />
          </div>
        </Link>
        <button
          className="stat-card overdue-stat"
          onClick={() => navigate("/massnahmen?filter=overdue")}
        >
          <div className="stat-label">
            Brauchen Aufmerksamkeit
            <span className="stat-icon amber">
              <AlertCircle size={17} />
            </span>
          </div>
          <div className="stat-value">
            {overdue.length}
            <span>überfällig</span>
          </div>
          <div className="stat-footer">
            <span className="tiny-dot amber" />
            Zeit, kurz nachzufassen
            <ArrowUpRight size={13} />
          </div>
        </button>
      </div>
      <div className="dashboard-middle">
        <section>
          <SectionTitle
            title="Heute im Gespräch"
            caption="Ein guter Moment, um zuzuhören."
            action={
              <Link href="/gespraeche" className="text-link">
                Alle Gespräche
                <ArrowRight size={14} />
              </Link>
            }
          />
          <div className="today-grid">
            {todays.slice(0, 2).map(c => (
              <MeetingCard key={c.id} c={c} />
            ))}
            {todays.length === 0 && (
              <div className="panel today-empty">
                <Empty
                  title="Heute ist Raum für anderes"
                  text="Keine Gespräche für heute geplant."
                  action={
                    <Button variant="secondary" onClick={() => openPlan()}>
                      <Plus size={15} />
                      Gespräch planen
                    </Button>
                  }
                />
              </div>
            )}
          </div>
          {todays.length > 2 && (
            <Link className="text-link" href="/gespraeche">
              + {todays.length - 2} weitere Gespräche heute
              <ArrowRight size={14} />
            </Link>
          )}
        </section>
        <section className="attention-panel">
          <div className="attention-title">
            <span className="attention-dot" />
            <h2>Im Blick behalten</h2>
            <span className="count-chip amber">{overdue.length}</span>
          </div>
          <p className="muted">Kleine Impulse machen einen Unterschied.</p>
          <div className="attention-items">
            {overdue.slice(0, 3).map(a => {
              const p = w.people.find(p => p.id === a.personId)!;
              return (
                <div className="attention-item" key={a.id}>
                  <button
                    className="task-check"
                    aria-label={`${a.title} erledigen`}
                    onClick={() => toggleAction(a.id)}
                  />
                  <div>
                    <Link href={`/team/${p.id}`}>{a.title}</Link>
                    <p>
                      {p.name}
                      <span>·</span>
                      <span className="overdue-text">{formatDate(a.due)}</span>
                    </p>
                  </div>
                  <ArrowUpRight size={14} />
                </div>
              );
            })}
            {overdue.length === 0 && (
              <div className="attention-clear">
                <CircleCheck size={25} />
                <span>Alles im grünen Bereich.</span>
              </div>
            )}
          </div>
          <Link href="/massnahmen?filter=overdue" className="attention-footer">
            Massnahmen ansehen
            <ArrowRight size={14} />
          </Link>
        </section>
      </div>
      <section className="team-section">
        <SectionTitle
          title="Dein Team im Überblick"
          caption="Alles Wichtige für deine nächsten Gespräche."
          action={
            <Button
              variant="secondary"
              onClick={() => setModal({ kind: "person" })}
            >
              <Plus size={15} />
              Teammitglied
            </Button>
          }
        />
        <div className="team-panel panel">
          <div className="table-toolbar">
            <div className="tab-group">
              <button
                className={filter === "all" ? "active" : ""}
                onClick={() => setFilter("all")}
              >
                Alle im Team<span>{w.people.length}</span>
              </button>
              <button
                className={filter === "planned" ? "active" : ""}
                onClick={() => setFilter("planned")}
              >
                Gespräch geplant
              </button>
              <button
                className={filter === "overdue" ? "active" : ""}
                onClick={() => setFilter("overdue")}
              >
                Handlungsbedarf
                {overdue.length > 0 && (
                  <span className="amber-count">
                    {new Set(overdue.map(a => a.personId)).size}
                  </span>
                )}
              </button>
            </div>
            <label className="search-input">
              <Search size={15} />
              <input
                placeholder="Team durchsuchen …"
                aria-label="Team durchsuchen"
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
              <kbd>⌘ K</kbd>
            </label>
          </div>
          <div className="table-scroll">
            <table className="team-table">
              <thead>
                <tr>
                  <th>
                    TEAMMITGLIED <ChevronDown size={12} />
                  </th>
                  <th>NÄCHSTES GESPRÄCH</th>
                  <th>MASSNAHMEN</th>
                  <th>LETZTES GESPRÄCH</th>
                  <th aria-label="Aktionen" />
                </tr>
              </thead>
              <tbody>
                {people.map(p => {
                  const next = planned.find(c => c.personId === p.id),
                    actions = open.filter(a => a.personId === p.id),
                    late = actions.filter(isOverdue),
                    date = next ? localDay(next.date) : "";
                  return (
                    <tr key={p.id}>
                      <td>
                        <Link href={`/team/${p.id}`} className="person-cell">
                          <Avatar person={p} />
                          <div>
                            <strong>{p.name}</strong>
                            <span>{p.role}</span>
                          </div>
                        </Link>
                      </td>
                      <td>
                        {next ? (
                          <Link
                            className="next-meeting"
                            href={`/gespraech/${next.id}`}
                          >
                            <div>
                              <span
                                className={date === today ? "today-label" : ""}
                              >
                                {date === today
                                  ? "Heute"
                                  : formatDate(next.date, {
                                      day: "2-digit",
                                      month: "short",
                                    })}
                              </span>
                              <span className="muted">
                                {formatDate(next.date, {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                              {date === today && (
                                <span className="table-today-dot" />
                              )}
                            </div>
                            <small>{next.type}</small>
                          </Link>
                        ) : (
                          <button
                            className="text-link muted"
                            onClick={() => openPlan(p.id)}
                          >
                            <Plus size={13} />
                            Gespräch planen
                          </button>
                        )}
                      </td>
                      <td>
                        <div className="task-badges">
                          {late.length > 0 && (
                            <Badge tone="amber">{late.length} überfällig</Badge>
                          )}
                          {actions.length - late.length > 0 && (
                            <Badge tone="neutral">
                              {actions.length - late.length} offen
                            </Badge>
                          )}
                          {actions.length === 0 && (
                            <span className="all-done">
                              <CircleCheck size={14} />
                              Alles erledigt
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="last-meeting">
                        {p.lastMeeting
                          ? formatDate(p.lastMeeting, {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })
                          : "Noch kein Gespräch"}
                      </td>
                      <td>
                        <Link
                          href={`/team/${p.id}`}
                          className="table-arrow"
                          aria-label={`${p.name} öffnen`}
                        >
                          <ArrowUpRight size={17} />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {people.length === 0 && (
            <Empty
              title="Keine Teammitglieder gefunden"
              text="Passe die Suche an oder füge eine Person hinzu."
            />
          )}
          <div className="table-bottom">
            <span>
              {people.length} von {w.people.length} Teammitgliedern
            </span>
            <span>
              <span className="tiny-dot sage" />
              Ein Team. Viele Perspektiven.
            </span>
          </div>
        </div>
      </section>
      {w.conversations.some(c => c.status === "completed") && (
        <div className="hr-cockpit-callout">
          <ShieldIcon />
          <span>
            <strong>
              {
                w.conversations.filter(
                  c =>
                    c.status === "completed" &&
                    !c.archivedAt &&
                    requiresHr(w, c) &&
                    c.hr?.status !== "submitted"
                ).length
              }{" "}
              HR-Protokolle
            </strong>{" "}
            warten noch auf Abschluss oder dokumentierte Übergabe.
          </span>
          <Link href="/hr-protokolle">
            Nachbereitung öffnen
            <ArrowRight size={13} />
          </Link>
        </div>
      )}
      <Link href="/naechste-schritte" className="collab-cockpit-link">
        <Bell size={20} />
        <div>
          <h3>Wer ist gerade am Zug?</h3>
          <p>
            {nextSteps(w, submissions).length} nächste Schritte aus Gesprächen,
            HR-Protokollen und Zielen. Zuständigkeiten auf einen Blick.
          </p>
        </div>
        <ArrowRight size={16} />
      </Link>
      <div className="dashboard-footer">
        <span>
          <span className="logo-mini">t.</span>Weniger Administration. Mehr
          Miteinander.
        </span>
        <span>
          <CircleCheck size={13} />
          Dein nächstes gutes Gespräch beginnt hier.
        </span>
      </div>
    </div>
  );
}
function ShieldIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
    >
      <path d="M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6z" />
      <path d="M8 12l3 3 5-6" />
    </svg>
  );
}
