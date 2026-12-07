import { useEffect, useState } from "react";
import { Check, FileCheck2, ShieldCheck, Send } from "lucide-react";
import { toast } from "sonner";
import type { Conversation } from "@shared/teamraum";
import { latestHrVersion, type HrReviewInput } from "@shared/hr";
import { trpc } from "@/lib/trpc";
import { Button } from "./ui";
import HrDocument from "./HrDocument";
import "./hr.css";
export default function HrSharedReview({
  conversation,
  token,
}: {
  conversation: Conversation;
  token: string;
}) {
  const hr = conversation.hr;
  const utils = trpc.useUtils();
  const [outcome, setOutcome] =
      useState<HrReviewInput["outcome"]>("acknowledged"),
    [statement, setStatement] = useState(hr?.draft.employeeStatement || ""),
    [changeRequest, setChangeRequest] = useState(""),
    [confirmed, setConfirmed] = useState(false);
  const review = trpc.shares.reviewHr.useMutation({
    onSuccess: () => {
      void utils.shares.get.invalidate({ token });
      toast.success(
        outcome === "changes_requested"
          ? "Dein Änderungswunsch wurde festgehalten."
          : "Deine Prüfung und Stellungnahme wurden dokumentiert."
      );
    },
    onError: error =>
      toast.error(
        error.data?.code === "CONFLICT"
          ? "Der Entwurf wurde inzwischen geändert. Bitte die Seite neu laden und die aktuelle Fassung prüfen."
          : "Die Rückmeldung konnte nicht gespeichert werden. Bitte erneut versuchen."
      ),
  });
  useEffect(() => {
    setStatement(hr?.draft.employeeStatement || "");
    setConfirmed(false);
    setChangeRequest("");
  }, [hr?.draftRevision]);
  if (!hr) return null;
  const final = latestHrVersion(hr);
  const useVersion = ["finalized", "submitted"].includes(hr.status)
    ? final
    : undefined;
  return (
    <section className="hr-shared-review">
      <div className="hr-shared-title">
        <span className="round-icon sage">
          <FileCheck2 size={21} />
        </span>
        <div>
          <h2>Das offizielle Protokoll für HR</h2>
          <p>
            {hr.status === "review"
              ? "Bitte prüfe diese Fassung und halte deine Sichtweise fest."
              : "Eure dokumentierten Ergebnisse und Vereinbarungen."}
          </p>
        </div>
      </div>
      <HrDocument content={hr.draft} version={useVersion} review={hr.review} />
      {hr.status === "review" && (
        <form
          className="panel hr-review-form"
          onSubmit={e => {
            e.preventDefault();
            if (confirmed)
              review.mutate({
                token,
                review: {
                  draftRevision: hr.draftRevision,
                  outcome,
                  statement,
                  changeRequest,
                },
              });
          }}
        >
          <h3>Deine Sicht zählt.</h3>
          <p>
            Die Rückmeldung bezieht sich auf genau diesen Entwurf. «Gelesen /
            besprochen» bedeutet nicht automatisch, dass du mit allen
            Bewertungen einverstanden bist.
          </p>
          <fieldset className="hr-review-options">
            <legend>Wie möchtest du Rückmeldung geben?</legend>
            {[
              [
                "acknowledged",
                "Gelesen / besprochen",
                "Ich habe den Inhalt zur Kenntnis genommen.",
              ],
              [
                "disagreed",
                "Gelesen – abweichende Sicht",
                "Ich möchte eine andere Sichtweise festhalten.",
              ],
              [
                "changes_requested",
                "Änderungen vorschlagen",
                "Vor dem Abschluss soll der Entwurf angepasst werden.",
              ],
            ].map(([value, label, description]) => (
              <label key={value} className={outcome === value ? "active" : ""}>
                <input
                  type="radio"
                  name="hr-review-outcome"
                  checked={outcome === value}
                  value={value}
                  onChange={() => setOutcome(value as HrReviewInput["outcome"])}
                />
                <span>
                  <strong>{label}</strong>
                  <small>{description}</small>
                </span>
              </label>
            ))}
          </fieldset>
          <label className="field">
            Stellungnahme / abweichende Sicht
            <textarea
              maxLength={10000}
              rows={5}
              value={statement}
              onChange={e => setStatement(e.target.value)}
              placeholder="Was möchtest du ergänzen oder anders festhalten?"
            />
          </label>
          {outcome === "changes_requested" && (
            <label className="field">
              Gewünschte Änderungen *
              <textarea
                required
                maxLength={10000}
                rows={4}
                value={changeRequest}
                onChange={e => setChangeRequest(e.target.value)}
                placeholder="Welche Punkte sollen geändert werden?"
              />
            </label>
          )}
          <label className="hr-actual-handover">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={e => setConfirmed(e.target.checked)}
            />
            <span>
              Ich habe diese Fassung gelesen. Meine Rückmeldung wird zusammen
              mit diesem Entwurf dokumentiert.
            </span>
          </label>
          <div className="hr-review-submit">
            <span>
              <ShieldCheck size={13} />
              Persönlicher Link – keine verifizierte digitale Unterschrift.
            </span>
            <Button
              type="submit"
              disabled={
                !confirmed ||
                review.isPending ||
                (outcome === "changes_requested" && !changeRequest.trim())
              }
            >
              <Send size={14} />
              {review.isPending ? "Wird gespeichert …" : "Rückmeldung abgeben"}
            </Button>
          </div>
        </form>
      )}
      {hr.status === "reviewed" && (
        <div className="hr-shared-reviewed">
          <Check size={18} />
          <span>
            Deine Prüfung wurde festgehalten. Die vorgesetzte Person kann die
            geprüfte Version nun finalisieren.
          </span>
        </div>
      )}
      {hr.status === "changes_requested" && (
        <div className="hr-shared-reviewed">
          <Check size={18} />
          <span>
            Dein Änderungswunsch ist dokumentiert. Nach der Überarbeitung
            erhältst du eine neue Fassung zur Prüfung.
          </span>
        </div>
      )}
    </section>
  );
}
