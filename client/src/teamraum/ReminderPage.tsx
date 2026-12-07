import { useState } from "react";
import { Link } from "wouter";
import {
  ArrowRight,
  Bell,
  Check,
  Clock3,
  Users,
  ShieldCheck,
} from "lucide-react";
import { companySettings } from "@shared/collaboration";
import { nextSteps } from "@shared/reminders";
import { formatDate } from "@shared/teamraum";
import { trpc } from "@/lib/trpc";
import { useApp } from "./store";
import { Badge, Empty, PageHeading } from "./ui";
import "./collaboration.css";
const whoLabels = {
  manager: "Vorgesetzte Person",
  employee: "Mitarbeitende",
  hr: "HR",
};
export default function ReminderPage() {
  const { workspace: w, isDemo, auth } = useApp();
  const [filter, setFilter] = useState("all");
  const submissions = trpc.portal.submissions.useQuery(undefined, {
    enabled: !isDemo && !!auth.user,
    retry: false,
    refetchOnWindowFocus: true,
  });
  const steps = nextSteps(w, submissions.data || []);
  const visible = steps.filter(s => filter === "all" || s.who === filter);
  const counts = {
    manager: steps.filter(s => s.who === "manager").length,
    employee: steps.filter(s => s.who === "employee").length,
    hr: steps.filter(s => s.who === "hr").length,
  };
  return (
    <div className="collab-page page-enter">
      <PageHeading
        eyebrow="KLARHEIT STATT NACHFASSEN"
        title="Wer ist am Zug?"
        description="Vorbereiten, prüfen, abschliessen. Der nächste Schritt bleibt sichtbar."
        action={
          <Link href="/firma" className="btn secondary">
            Erinnerungen einstellen
          </Link>
        }
      />
      <div className="collab-step-stats">
        {(["manager", "employee", "hr"] as const).map(role => (
          <button
            className={`panel ${filter === role ? "selected" : ""}`}
            key={role}
            onClick={() => setFilter(filter === role ? "all" : role)}
          >
            <span className="round-icon sage">
              {role === "hr" ? <ShieldCheck size={20} /> : <Users size={20} />}
            </span>
            <span>
              {whoLabels[role]}
              <strong>{counts[role]}</strong>
            </span>
            <ArrowRight size={15} />
          </button>
        ))}
      </div>
      {!companySettings(w).reminders.enabled && (
        <div className="info-box">
          <Bell size={16} />
          Erinnerungshinweise sind ausgeschaltet. Die Übersicht aller nächsten
          Schritte bleibt verfügbar.
        </div>
      )}
      {submissions.isError && (
        <div className="info-box">
          Der Stand des HR-Eingangs konnte nicht geladen werden. Gesprächs- und
          Zielaufgaben werden trotzdem angezeigt.{" "}
          <button onClick={() => void submissions.refetch()}>
            Erneut laden
          </button>
        </div>
      )}
      <section className="panel collab-next-list">
        <div className="collab-list-heading">
          <h2>
            {filter === "all"
              ? "Alle nächsten Schritte"
              : `Am Zug: ${whoLabels[filter as keyof typeof whoLabels]}`}
          </h2>
          <button className="collab-text-link" onClick={() => setFilter("all")}>
            Alle anzeigen
          </button>
        </div>
        {visible.map(s => (
          <Link key={s.id} href={s.href} className="collab-next-row">
            <span className={`round-icon ${s.urgent ? "amber" : "sage"}`}>
              {s.urgent ? <Bell size={18} /> : <Clock3 size={18} />}
            </span>
            <div>
              <strong>{s.title}</strong>
              <p>
                {s.personName} · {s.detail}
              </p>
              <small>
                {s.due
                  ? formatDate(s.due, {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })
                  : "Termin offen"}
              </small>
            </div>
            <Badge tone={s.urgent ? "amber" : "neutral"}>
              {whoLabels[s.who]}
            </Badge>
            <ArrowRight size={16} />
          </Link>
        ))}
        {!visible.length && (
          <Empty
            title="Hier ist gerade nichts offen."
            text="Sobald der nächste Schritt ansteht, erscheint er automatisch in dieser Übersicht."
            action={
              <Link className="btn secondary" href="/gespraeche">
                Gespräche ansehen
              </Link>
            }
          />
        )}
      </section>
      <p className="collab-footnote">
        <Check size={14} />
        Aktualisiert aus gespeicherten Arbeitsständen. In-App-Erinnerungen –
        kein automatischer E-Mail- oder Push-Versand.
      </p>
    </div>
  );
}
