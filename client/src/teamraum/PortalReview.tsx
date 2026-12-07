import { useId, useState } from "react";
import { Check, Download, FileCheck2, Send, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import type { Conversation } from "@shared/teamraum";
import {
  hrStatusLabel,
  hrStatusTone,
  latestHrVersion,
  type HrReviewInput,
  type HrVersion,
} from "@shared/hr";
import HrDocument from "./HrDocument";
import { Badge, Button } from "./ui";

export function PortalPdfButton({ version }: { version: HrVersion }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const download = async () => {
    setBusy(true);
    setError("");
    try {
      const { downloadHrPdf } = await import("./hrPdf");
      await downloadHrPdf(version.content, { version });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Das PDF konnte nicht erstellt werden."
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="portal-pdf-action">
      <Button
        variant="secondary"
        disabled={busy}
        onClick={() => void download()}
      >
        <Download size={15} />
        {busy ? "PDF wird erstellt …" : `PDF · Version ${version.version}`}
      </Button>
      {error && (
        <p className="portal-error-text" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export default function PortalReview({
  membershipId,
  conversation,
  reviewPending,
  refresh,
}: {
  membershipId: string;
  conversation: Conversation;
  reviewPending?: boolean;
  refresh: () => void;
}) {
  const hr = conversation.hr;
  if (!hr)
    return reviewPending ? (
      <section className="portal-card portal-notice">
        <FileCheck2 size={22} />
        <div>
          <h2>Ein neues Protokoll wird vorbereitet.</h2>
          <p>
            Die nächste Fassung erscheint hier, sobald sie zur Prüfung
            freigegeben ist.
          </p>
        </div>
      </section>
    ) : null;
  const final = latestHrVersion(hr);
  const version = ["finalized", "submitted"].includes(hr.status)
    ? final
    : undefined;
  return (
    <section className="portal-official">
      <div className="portal-section-heading">
        <div>
          <div className="eyebrow">OFFIZIELLES HR-PROTOKOLL</div>
          <h2>Eure Ergebnisse, verbindlich festgehalten.</h2>
        </div>
        <Badge tone={hrStatusTone[hr.status]}>{hrStatusLabel[hr.status]}</Badge>
      </div>
      {reviewPending && (
        <p className="portal-inline-note">
          Eine weitere Fassung wird vorbereitet. Die bereits finalisierte
          Version bleibt unverändert.
        </p>
      )}
      <HrDocument content={hr.draft} version={version} review={hr.review} />
      {version && <PortalPdfButton version={version} />}
      {hr.status === "review" && (
        <AccountReviewForm
          key={`${conversation.id}-${hr.draftRevision}`}
          membershipId={membershipId}
          conversation={conversation}
          refresh={refresh}
        />
      )}
      {hr.status === "reviewed" && (
        <div className="portal-notice portal-success" role="status">
          <Check size={19} />
          <p>
            Deine Prüfung wurde dokumentiert. Die vorgesetzte Person kann die
            geprüfte Fassung nun finalisieren.
          </p>
        </div>
      )}
      {hr.status === "changes_requested" && (
        <div className="portal-notice">
          <Check size={19} />
          <p>
            Dein Änderungswunsch ist dokumentiert. Nach der Überarbeitung wird
            dir eine neue Fassung zur Prüfung freigegeben.
          </p>
        </div>
      )}
    </section>
  );
}

function AccountReviewForm({
  membershipId,
  conversation,
  refresh,
}: {
  membershipId: string;
  conversation: Conversation;
  refresh: () => void;
}) {
  const hr = conversation.hr!;
  const group = useId();
  const utils = trpc.useUtils();
  const [outcome, setOutcome] =
    useState<HrReviewInput["outcome"]>("acknowledged");
  const [statement, setStatement] = useState(hr.draft.employeeStatement || "");
  const [changeRequest, setChangeRequest] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const review = trpc.portal.employeeReview.useMutation({
    onSuccess: () => {
      refresh();
      toast.success(
        outcome === "changes_requested"
          ? "Dein Änderungswunsch wurde dokumentiert."
          : "Deine Prüfung wurde dokumentiert."
      );
    },
    onError: () => {
      void utils.portal.access.invalidate();
      refresh();
    },
  });
  const options: [HrReviewInput["outcome"], string, string][] = [
    [
      "acknowledged",
      "Gelesen / besprochen",
      "Ich habe diese Fassung zur Kenntnis genommen.",
    ],
    [
      "disagreed",
      "Gelesen – abweichende Sicht",
      "Meine Stellungnahme hält eine andere Sichtweise fest.",
    ],
    [
      "changes_requested",
      "Änderungen wünschen",
      "Vor dem Abschluss soll diese Fassung überarbeitet werden.",
    ],
  ];
  return (
    <form
      className="portal-card portal-form portal-review-form"
      onSubmit={event => {
        event.preventDefault();
        if (
          !confirmed ||
          review.isPending ||
          (outcome === "changes_requested" && !changeRequest.trim())
        )
          return;
        review.mutate({
          membershipId,
          conversationId: conversation.id,
          review: {
            draftRevision: hr.draftRevision,
            outcome,
            statement: statement.trim(),
            changeRequest:
              outcome === "changes_requested" ? changeRequest.trim() : "",
          },
        });
      }}
    >
      <div>
        <h3>Deine Sicht zählt.</h3>
        <p>
          Deine Rückmeldung gilt genau für diesen Entwurf (Fassung{" "}
          {hr.draftRevision}). Kenntnisnahme bedeutet nicht automatisch
          Einverständnis mit den Bewertungen.
        </p>
      </div>
      <fieldset className="portal-review-options">
        <legend>Wie möchtest du Rückmeldung geben?</legend>
        {options.map(([value, title, text]) => (
          <label key={value} className={outcome === value ? "selected" : ""}>
            <input
              type="radio"
              name={group}
              value={value}
              checked={outcome === value}
              onChange={() => setOutcome(value)}
            />
            <span>
              <strong>{title}</strong>
              <small>{text}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <label className="field">
        Stellungnahme / abweichende Sicht
        <textarea
          rows={4}
          maxLength={10000}
          value={statement}
          onChange={event => setStatement(event.target.value)}
          placeholder="Was möchtest du ergänzen oder anders festhalten?"
        />
      </label>
      {outcome === "changes_requested" && (
        <label className="field">
          Gewünschte Änderungen *
          <textarea
            rows={4}
            required
            maxLength={10000}
            value={changeRequest}
            onChange={event => setChangeRequest(event.target.value)}
            placeholder="Welche Punkte sollen überarbeitet werden?"
          />
        </label>
      )}
      <label className="portal-checkbox">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={event => setConfirmed(event.target.checked)}
        />
        <span>
          Ich habe diese Fassung gelesen. Meine Rückmeldung wird mit meinem
          angemeldeten Konto und dieser Fassung dokumentiert.
        </span>
      </label>
      {review.error && (
        <p className="portal-error-text" role="alert">
          {review.error.data?.code === "CONFLICT"
            ? "Der Entwurf wurde inzwischen geändert. Bitte die aktuelle Fassung neu laden und nochmals prüfen."
            : review.error.message}
        </p>
      )}
      <div className="portal-form-footer">
        <span>
          <ShieldCheck size={15} />
          Kontogebundener Nachweis, keine digitale Unterschrift.
        </span>
        <Button
          type="submit"
          disabled={
            !confirmed ||
            review.isPending ||
            review.isSuccess ||
            (outcome === "changes_requested" && !changeRequest.trim())
          }
        >
          <Send size={15} />
          {review.isPending
            ? "Wird gespeichert …"
            : review.isSuccess
              ? "Rückmeldung gespeichert"
              : "Rückmeldung abgeben"}
        </Button>
      </div>
    </form>
  );
}
