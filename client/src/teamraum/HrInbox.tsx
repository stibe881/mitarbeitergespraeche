import { useState } from "react";
import { Link } from "wouter";
import {
  ArrowRight,
  FileCheck2,
  FileText,
  Search,
  ShieldCheck,
  Clock3,
  Send,
} from "lucide-react";
import { requiresHr } from "@shared/reminders";
import { formatDate } from "@shared/teamraum";
import { hrStatusLabel, hrStatusTone, type HrStatus } from "@shared/hr";
import { trpc } from "@/lib/trpc";
import { useApp } from "./store";
import { Avatar, Badge, Empty, PageHeading } from "./ui";
import "./hr.css";
export default function HrInbox() {
  const { workspace: w, isDemo, auth } = useApp();
  const deliveries = trpc.portal.submissions.useQuery(undefined, {
    enabled: !isDemo && !!auth.user,
    retry: false,
  });
  const [filter, setFilter] = useState("pending"),
    [search, setSearch] = useState("");
  const completed = w.conversations.filter(
    c => c.status === "completed" && !c.archivedAt
  );
  const required = completed.filter(c => requiresHr(w, c));
  const pending = required.filter(c => c.hr?.status !== "submitted");
  const reviews = required.filter(c => c.hr?.status === "review");
  const ready = required.filter(c => c.hr?.status === "finalized");
  const submitted = required.filter(c => c.hr?.status === "submitted");
  const rows = completed
    .filter(
      c =>
        filter === "all" ||
        (filter === "submitted"
          ? c.hr?.status === "submitted"
          : filter === "review"
            ? c.hr?.status === "review"
            : filter === "notRequired"
              ? !requiresHr(w, c)
              : requiresHr(w, c) && c.hr?.status !== "submitted")
    )
    .filter(c =>
      `${w.people.find(p => p.id === c.personId)?.name} ${c.type}`
        .toLowerCase()
        .includes(search.toLowerCase())
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="hr-inbox page-enter">
      <PageHeading
        eyebrow="VERBINDLICH FESTHALTEN"
        title="HR-Protokolle"
        description="Von der Gesprächszusammenfassung bis zur dokumentierten Übergabe."
      />
      <div className="hr-inbox-stats">
        {[
          {
            label: "Noch abzuschliessen",
            count: pending.length,
            icon: FileText,
            tone: "amber",
          },
          {
            label: "Zur Mitarbeitendenprüfung",
            count: reviews.length,
            icon: Clock3,
            tone: "blue",
          },
          {
            label: "Bereit für HR",
            count: ready.length,
            icon: FileCheck2,
            tone: "purple",
          },
          {
            label: "Übergabe dokumentiert",
            count: submitted.length,
            icon: ShieldCheck,
            tone: "sage",
          },
        ].map(stat => (
          <div className="panel hr-inbox-stat" key={stat.label}>
            <span className={`round-icon ${stat.tone}`}>
              <stat.icon size={19} />
            </span>
            <div>
              <span>{stat.label}</span>
              <strong>{stat.count}</strong>
            </div>
          </div>
        ))}
      </div>
      <section className="panel hr-inbox-list">
        <div className="hr-inbox-toolbar">
          <div className="tab-group">
            {[
              ["pending", "Offen"],
              ["review", "Zur Prüfung"],
              ["submitted", "Übergeben"],
              ["notRequired", "Nicht erforderlich"],
              ["all", "Alle"],
            ].map(([value, label]) => (
              <button
                className={filter === value ? "active" : ""}
                onClick={() => setFilter(value)}
                key={value}
              >
                {label}
                {value === "pending" && <span>{pending.length}</span>}
              </button>
            ))}
          </div>
          <label className="search-input">
            <Search size={15} />
            <input
              aria-label="HR-Protokolle durchsuchen"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Person oder Gespräch …"
            />
          </label>
        </div>
        {rows.map(c => {
          const p = w.people.find(p => p.id === c.personId);
          if (!p) return null;
          const status = c.hr?.status || "draft";
          const latestVersion = c.hr?.versions.at(-1)?.version;
          const delivery = deliveries.data?.find(
            d => d.conversationId === c.id && d.version === latestVersion
          );
          return (
            <Link
              className="hr-inbox-row"
              href={`/hr-protokoll/${c.id}`}
              key={c.id}
            >
              <Avatar person={p} />
              <div className="hr-inbox-person">
                <strong>{p.name}</strong>
                <span>
                  {c.type} ·{" "}
                  {formatDate(c.date, {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </span>
              </div>
              <Badge
                tone={!requiresHr(w, c) ? "neutral" : hrStatusTone[status]}
              >
                {!requiresHr(w, c)
                  ? "Nicht erforderlich"
                  : hrStatusLabel[status]}
              </Badge>
              <div className="hr-inbox-version">
                {c.hr?.versions.length
                  ? `Version ${c.hr.versions.at(-1)?.version}`
                  : "Noch kein finales Dokument"}
                {delivery && (
                  <small className="collab-receipt-label">
                    {delivery.status === "received"
                      ? "Eingang durch HR bestätigt"
                      : delivery.status === "needs_changes"
                        ? "HR bittet um Korrektur"
                        : "HR-Empfang noch offen"}
                  </small>
                )}
              </div>
              <ArrowRight size={16} />
            </Link>
          );
        })}
        {rows.length === 0 && (
          <Empty
            title={
              filter === "pending"
                ? "Alle vorgesehenen Protokolle sind abgeschlossen."
                : "Keine Protokolle für diese Auswahl."
            }
            text="Passe die Suche an oder wähle einen anderen Status."
          />
        )}
        <div className="hr-inbox-footer">
          <LockIcon />
          <span>
            Private Notizen bleiben ausgeschlossen. Ein Download ist keine
            Übergabe.
          </span>
          <span>{rows.length} Protokolle</span>
        </div>
      </section>
    </div>
  );
}
function LockIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}
