import { useState } from "react";
import { Link } from "wouter";
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  History,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { formatDate } from "@shared/teamraum";
import { companySettings } from "@shared/collaboration";
import { retentionDue } from "@shared/reminders";
import { useApp } from "./store";
import { Badge, Button, Empty, Modal, PageHeading } from "./ui";
import "./collaboration.css";
export default function PrivacyPage() {
  const { workspace: w, isDemo, auth, archiveConversation, hrBusy } = useApp();
  const [offset, setOffset] = useState(0),
    [selected, setSelected] = useState<string | null>(null),
    [confirmed, setConfirmed] = useState(false);
  const audit = trpc.portal.audit.useQuery(
    { offset },
    { enabled: !isDemo && !!auth.user, retry: false }
  );
  const due = retentionDue(w);
  const archived = w.conversations.filter(c => c.archivedAt);
  const c = w.conversations.find(c => c.id === selected);
  return (
    <div className="collab-page page-enter">
      <PageHeading
        eyebrow="VERTRAUEN BRAUCHT KLARE GRENZEN"
        title="Datenschutz & Nachvollziehbarkeit"
        description="Zugriffe verstehen. Aufbewahrung bewusst prüfen. Nichts automatisch löschen."
      />
      <div className="collab-privacy-principles">
        {[
          [
            "Vorgesetzte",
            "Eigener Arbeitsbereich mit privaten Führungsnotizen.",
          ],
          [
            "Mitarbeitende",
            "Nur eigene geteilte Gespräche, Ziele und freigegebene HR-Inhalte.",
          ],
          ["HR", "Nur ausdrücklich übergebene finale Protokollversionen."],
        ].map(([title, text]) => (
          <section className="panel" key={title}>
            <LockKeyhole size={18} />
            <h3>{title}</h3>
            <p>{text}</p>
          </section>
        ))}
      </div>
      <section className="panel collab-section">
        <div className="collab-section-heading">
          <Archive size={22} />
          <div>
            <h2>Aufbewahrung prüfen</h2>
            <p>
              Aktuelle betriebliche Prüffrist:{" "}
              {companySettings(w).retentionMonths} Monate. Keine rechtliche
              Empfehlung und keine automatische Löschung.
            </p>
          </div>
          <Link href="/firma" className="btn secondary">
            Frist anpassen
          </Link>
        </div>
        {due.map(item => (
          <div className="collab-retention-row" key={item.id}>
            <div>
              <strong>
                {w.people.find(p => p.id === item.personId)?.name} · {item.type}
              </strong>
              <p>
                Abgeschlossen am{" "}
                {formatDate(item.completedAt || item.date, {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </p>
            </div>
            <Button
              variant="secondary"
              disabled={isDemo || hrBusy}
              onClick={() => {
                setSelected(item.id);
                setConfirmed(false);
              }}
            >
              <Archive size={14} />
              Archivierung prüfen
            </Button>
          </div>
        ))}
        {!due.length && (
          <Empty
            title="Aktuell keine fällige Aufbewahrungsprüfung"
            text="Abgeschlossene Unterlagen erscheinen hier, wenn eure eingestellte Prüffrist erreicht ist."
          />
        )}
        <p className="collab-muted">
          Archivierung entfernt Unterlagen aus aktiven Mitarbeitendenansichten
          und widerruft persönliche Freigabelinks. Offizielle Versionen und
          HR-Nachweise bleiben erhalten. Eine endgültige Löschung ist hier
          bewusst nicht automatisiert.
        </p>
        {archived.length > 0 && (
          <details className="collab-archive">
            <summary>{archived.length} archivierte Gespräche</summary>
            {archived.map(item => (
              <Link href={`/protokoll/${item.id}`} key={item.id}>
                {w.people.find(p => p.id === item.personId)?.name} · {item.type}
                <Badge tone="neutral">
                  Archiviert {formatDate(item.archivedAt!)}
                </Badge>
                <ArrowRight size={14} />
              </Link>
            ))}
          </details>
        )}
      </section>
      <section className="panel collab-section">
        <div className="collab-section-heading">
          <History size={21} />
          <div>
            <h2>Änderungs- und Zugriffsprotokoll</h2>
            <p>
              Serverseitige Ereignisse mit Akteur, Zeitpunkt und betroffenem
              Datensatz – ohne private Notiztexte oder Freigabetokens.
            </p>
          </div>
        </div>
        {isDemo ? (
          <div className="info-box">
            Die lokale Demo erzeugt keine echten serverseitigen
            Zugriffsereignisse. Im angemeldeten Arbeitsbereich werden sie hier
            angezeigt.
          </div>
        ) : audit.isLoading ? (
          <p role="status">Ereignisse werden geladen …</p>
        ) : audit.isError ? (
          <div className="info-box">
            Das Zugriffsprotokoll konnte nicht geladen werden.
            <Button variant="ghost" onClick={() => void audit.refetch()}>
              Erneut laden
            </Button>
          </div>
        ) : (
          <>
            <div className="collab-audit-table">
              {audit.data?.items.map(item => (
                <div key={item.id}>
                  <time>
                    {formatDate(item.at, {
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                  <strong>{item.actorName}</strong>
                  <span>{auditAction(item.action)}</span>
                  <small>{item.resource}</small>
                </div>
              ))}
              {!audit.data?.items.length && (
                <Empty
                  title="Noch keine protokollierten Ereignisse"
                  text="Neue Zugriffe und Änderungen werden künftig hier sichtbar."
                />
              )}
            </div>
            <div className="collab-pagination">
              <Button
                variant="secondary"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - 50))}
              >
                <ArrowLeft size={14} />
                Zurück
              </Button>
              <span>Seite {Math.floor(offset / 50) + 1}</span>
              <Button
                variant="secondary"
                disabled={!audit.data?.hasMore}
                onClick={() => setOffset(offset + 50)}
              >
                Weitere
                <ArrowRight size={14} />
              </Button>
            </div>
          </>
        )}
      </section>
      <p className="collab-footnote">
        <ShieldCheck size={14} />
        Rollen werden serverseitig geprüft. Firmeninterne Freigaben,
        Aufbewahrung und Datenschutzverantwortung bleiben bei euch.
      </p>
      <Modal
        open={!!c}
        onClose={() => setSelected(null)}
        title="Unterlagen bewusst archivieren"
        description={`${c ? `${w.people.find(p => p.id === c.personId)?.name} · ${c.type}` : ""}: Dieser Schritt widerruft bestehende Freigabelinks und entfernt das Gespräch aus aktiven Mitarbeitendenansichten. Offizielle finale Versionen bleiben erhalten.`}
      >
        <label className="collab-check">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={e => setConfirmed(e.target.checked)}
          />
          Die betriebliche Aufbewahrungsprüfung ist erfolgt. Ich möchte diese
          Unterlagen archivieren.
        </label>
        <div className="modal-actions">
          <Button variant="secondary" onClick={() => setSelected(null)}>
            Abbrechen
          </Button>
          <Button
            disabled={!confirmed || hrBusy}
            onClick={async () => {
              if (c && (await archiveConversation(c.id))) {
                toast.success(
                  "Gespräch archiviert, persönliche Freigabelinks widerrufen."
                );
                setSelected(null);
                void audit.refetch();
              }
            }}
          >
            <Archive size={14} />
            Archivieren
          </Button>
        </div>
      </Modal>
    </div>
  );
}
function auditAction(action: string) {
  const labels: Record<string, string> = {
    "workspace.create": "Arbeitsbereich erstellt",
    "workspace.read": "Arbeitsbereich gelesen",
    "workspace.save": "Arbeitsbereich gespeichert",
    "audit.read": "Zugriffsprotokoll gelesen",
    "share.create": "Gesprächslink erstellt",
    "share.mutate": "Geteiltes Gespräch aktualisiert",
    "share.revoke": "Gesprächslink widerrufen",
    "hr.command": "HR-Protokoll geändert",
    "access.list": "Zugriffszuordnungen gelesen",
    "access.invite": "Einladung erstellt",
    "access.claim": "Einladung mit Konto angenommen",
    "access.activate": "Zugang freigegeben",
    "access.revoke": "Zugang widerrufen",
    "invitation.list": "Einladungen gelesen",
    "invite.create": "Einladung erstellt",
    "invite.accept": "Einladung angenommen",
    "membership.activate": "Zugang freigegeben",
    "membership.revoke": "Zugang widerrufen",
    "employee.read": "Mitarbeitendenbereich gelesen",
    "employee.review": "HR-Prüfung abgegeben",
    "employee.action": "Zielfortschritt aktualisiert",
    "employee.agenda": "Mitarbeitendenthema ergänzt",
    "submission.create": "Finale Version an HR übergeben",
    "submission.list": "HR-Übergaben gelesen",
    "hr.inbox.read": "HR-Eingang gelesen",
    "hr.document.read": "Finales HR-Dokument geöffnet",
    "hr.submit": "Finale Version an HR übergeben",
    "hr.read": "HR-Dokument geöffnet",
    "hr.respond": "HR-Rückmeldung dokumentiert",
    "conversation.archive": "Unterlagen archiviert",
  };
  return labels[action] || action;
}
