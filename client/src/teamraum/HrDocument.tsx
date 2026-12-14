import {
  Check,
  FileCheck2,
  LockKeyhole,
  MessageSquare,
  ShieldCheck,
} from "lucide-react";
import { formatDate } from "@shared/teamraum";
import type { HrContent, HrVersion, HrReview } from "@shared/hr";
import {
  hrReviewMethodLabel,
  hrTopicText,
  isEmbeddedCompanyLogo,
} from "@shared/hr";
import { Badge } from "./ui";
/**
 * With agenda points the record reads point by point; the fixed headings only appear when they
 * carry text. Records without points (written earlier) keep all six headings as before.
 */
export function hrDocumentSections(data: HrContent): [string, string][] {
  const fixed: [string, string][] = [
    ["Rückblick & Gesprächsergebnisse", data.summary],
    ["Erfolge & Stärken", data.achievements],
    ["Herausforderungen", data.challenges],
    ["Feedback der vorgesetzten Person", data.managerFeedback],
    ["Feedback der Mitarbeitenden", data.employeeFeedback],
    ["Entwicklung & Unterstützung", data.development],
  ];
  const opening: [string, string][] = data.opening?.trim()
    ? [["Einstieg", data.opening]]
    : [];
  const topics = data.topics ?? [];
  if (!topics.length) return [...opening, ...fixed];
  const [summary, ...rest] = fixed;
  return [
    ...opening,
    ...(summary[1].trim() ? [summary] : []),
    ...topics.map(
      topic =>
        [topic.title, hrTopicText(topic, data.employeeName)] as [string, string]
    ),
    ...rest.filter(([, value]) => value.trim()),
  ];
}
const displayDate = (value: string) =>
  value
    ? formatDate(value, { day: "2-digit", month: "2-digit", year: "numeric" })
    : "Nicht festgehalten";
export default function HrDocument({
  content,
  version,
  review,
  demo = false,
}: {
  content: HrContent;
  version?: HrVersion;
  review?: HrReview;
  demo?: boolean;
}) {
  const data = version?.content || content;
  const proof = version?.review || review;
  const sections = hrDocumentSections(data);
  const goalsNumber = String(sections.length + 1).padStart(2, "0");
  const statementNumber = String(sections.length + 2).padStart(2, "0");
  return (
    <article className="hr-paper">
      <div className="hr-paper-top">
        <div>
          {isEmbeddedCompanyLogo(data.companyLogo) && (
            <img
              src={data.companyLogo}
              alt={`Logo ${data.companyName || "Unternehmen"}`}
              style={{
                display: "block",
                maxWidth: 160,
                maxHeight: 64,
                objectFit: "contain",
                marginBottom: 12,
              }}
            />
          )}
          <span className="hr-company">
            {data.companyName || "Dein Unternehmen"}
          </span>
          <span className="hr-paper-classification">
            <LockKeyhole size={11} />
            Vertraulich · Personalunterlagen
          </span>
        </div>
        <Badge tone={version ? "sage" : "amber"}>
          {version
            ? `Final · Version ${version.version}`
            : "Entwurf · nicht zur Abgabe"}
        </Badge>
      </div>
      {demo && (
        <div className="hr-demo-watermark">
          DEMO · Fiktive Angaben · Keine echte HR-Abgabe
        </div>
      )}
      <div className="eyebrow">
        {data.conversationType || "MITARBEITERGESPRÄCH"}
      </div>
      <h2>Mitarbeitergespräch</h2>
      <p className="hr-paper-subtitle">Offizielles Gesprächsprotokoll für HR</p>
      <div className="hr-paper-meta">
        {[
          ["Mitarbeitende Person", data.employeeName],
          ["Personalnummer", data.employeeNumber],
          ["Abteilung", data.department],
          ["Funktion", data.role],
          ["Vorgesetzte Person", data.managerName],
          ["Gesprächsdatum", displayDate(data.conversationDate)],
          [
            "Beurteilungszeitraum",
            `${displayDate(data.periodStart)} – ${displayDate(data.periodEnd)}`,
          ],
        ].map(([label, value]) => (
          <div key={label}>
            <span>{label}</span>
            <strong>{value || "Noch nicht erfasst"}</strong>
          </div>
        ))}
      </div>
      {sections.map(([title, value], i) => (
        <section className="hr-paper-section" key={title}>
          <h3>
            <span>{String(i + 1).padStart(2, "0")}</span>
            {title}
          </h3>
          <p className={!value ? "hr-not-recorded" : ""}>
            {value || "Nicht festgehalten."}
          </p>
        </section>
      ))}
      <section className="hr-paper-section">
        <h3>
          <span>{goalsNumber}</span>Ziele & verbindliche Vereinbarungen
        </h3>
        {data.goals.length ? (
          data.goals.map((goal, index) => (
            <div className="hr-paper-goal" key={goal.id}>
              <div>
                <span>ZIEL {index + 1}</span>
                <strong>{goal.title}</strong>
              </div>
              <p>
                <b>Erfolgskriterium</b>
                {goal.successCriteria || "Noch nicht erfasst"}
              </p>
              <div className="hr-goal-meta">
                <span>
                  <b>Verantwortlich</b>
                  {goal.owner === "manager"
                    ? data.managerName
                    : data.employeeName}
                </span>
                <span>
                  <b>Fällig am</b>
                  {displayDate(goal.due)}
                </span>
              </div>
              <p>
                <b>Unterstützung</b>
                {goal.support ||
                  "Keine zusätzliche Unterstützung festgehalten."}
              </p>
            </div>
          ))
        ) : (
          <p className="hr-not-recorded">
            Keine Ziele oder zusätzlichen Vereinbarungen festgehalten.
          </p>
        )}
      </section>
      <section className="hr-paper-section">
        <h3>
          <span>{statementNumber}</span>Stellungnahme & abweichende Sichtweisen
        </h3>
        <p className={!data.employeeStatement ? "hr-not-recorded" : ""}>
          {data.employeeStatement ||
            "Keine zusätzliche Stellungnahme festgehalten."}
        </p>
      </section>
      <section className="hr-paper-proof">
        <ShieldCheck size={20} />
        <div>
          <h3>{proof ? "Prüfung dokumentiert" : "Prüfung noch offen"}</h3>
          {proof ? (
            <>
              <p>
                <strong>
                  {proof.outcome === "disagreed"
                    ? "Gelesen – abweichende Sicht festgehalten"
                    : proof.outcome === "changes_requested"
                      ? "Änderungen gewünscht"
                      : "Gelesen / besprochen"}
                </strong>
              </p>
              <p>
                {proof.reviewerName} · {displayDate(proof.reviewedAt)} ·{" "}
                {hrReviewMethodLabel[proof.method]}
              </p>
            </>
          ) : (
            <p>
              Die Mitarbeitendenprüfung erfolgt nach der Freigabe des Entwurfs.
            </p>
          )}
          <p className="hr-proof-disclaimer">
            Die Bestätigung dokumentiert die Kenntnisnahme, nicht automatisch
            das Einverständnis mit Bewertungen. Ein Freigabelink ersetzt keine
            verifizierte digitale Unterschrift.
          </p>
        </div>
      </section>
      {version && (
        <div className="hr-final-meta">
          <FileCheck2 size={14} />
          <span>
            Finalisiert von {version.finalizedBy} am{" "}
            {displayDate(version.finalizedAt)} · Version {version.version}
          </span>
          {version.correctionReason && (
            <p>Korrekturgrund: {version.correctionReason}</p>
          )}
        </div>
      )}
      <div className="hr-signatures">
        <div>
          <span>Ort / Datum</span>
          <div />
          <strong>Mitarbeitende Person</strong>
          <small>{data.employeeName}</small>
        </div>
        <div>
          <span>Ort / Datum</span>
          <div />
          <strong>Vorgesetzte Person</strong>
          <small>{data.managerName}</small>
        </div>
      </div>
      <footer className="hr-paper-footer">
        <span>Vertraulich · Nur für berechtigte Personen</span>
        <span>
          {version ? `Version ${version.version}` : "Entwurf"} · teamraum
        </span>
      </footer>
    </article>
  );
}
