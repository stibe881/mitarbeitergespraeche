import { useEffect, useState } from "react";
import { Check, Save, Target } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import type { ActionItem } from "@shared/teamraum";
import { formatDate } from "@shared/teamraum";
import {
  actionProgressLabels,
  type ActionProgress,
} from "@shared/collaboration";
import { Badge, Button } from "./ui";

type ProgressAction = ActionItem & {
  progress?: ActionProgress;
  progressNote?: string;
  support?: string;
};
const progressOf = (action: ProgressAction): ActionProgress =>
  action.progress || (action.done ? "done" : "open");
const dueDate = (value: string) =>
  value && Number.isFinite(Date.parse(value))
    ? formatDate(value, { day: "numeric", month: "long", year: "numeric" })
    : "Termin offen";

export default function PortalGoals({
  actions,
  membershipId,
  refresh,
}: {
  actions: ActionItem[];
  membershipId: string;
  refresh: () => void;
}) {
  return (
    <section className="portal-card">
      <div className="portal-section-heading">
        <div>
          <div className="eyebrow">DRANBLEIBEN</div>
          <h2>Ziele & nächste Schritte</h2>
        </div>
        <Target size={22} />
      </div>
      <p className="portal-section-description">
        Bei deinen eigenen Zielen kannst du den Fortschritt und deinen
        Unterstützungsbedarf festhalten.
      </p>
      {actions.length ? (
        <div className="portal-goals">
          {actions.map(action =>
            action.owner === "employee" ? (
              <EmployeeGoal
                key={action.id}
                action={action}
                membershipId={membershipId}
                refresh={refresh}
              />
            ) : (
              <article
                key={action.id}
                className="portal-goal portal-goal-readonly"
              >
                <div className="portal-goal-top">
                  <h3>{action.title}</h3>
                  <Badge tone={action.done ? "sage" : "neutral"}>
                    {actionProgressLabels[progressOf(action)]}
                  </Badge>
                </div>
                <p>Vorgesetzte Person · {dueDate(action.due)}</p>
                <small>Wird von deiner vorgesetzten Person aktualisiert.</small>
              </article>
            )
          )}
        </div>
      ) : (
        <p className="portal-inline-note">
          Für dieses Gespräch sind noch keine Ziele oder Massnahmen
          festgehalten.
        </p>
      )}
    </section>
  );
}

function EmployeeGoal({
  action,
  membershipId,
  refresh,
}: {
  action: ProgressAction;
  membershipId: string;
  refresh: () => void;
}) {
  const utils = trpc.useUtils();
  const [progress, setProgress] = useState<ActionProgress>(progressOf(action));
  const [progressNote, setProgressNote] = useState(action.progressNote || "");
  const [support, setSupport] = useState(action.support || "");
  const mutation = trpc.portal.employeeAction.useMutation({
    onSuccess: () => {
      refresh();
      toast.success("Dein Fortschritt wurde gespeichert.");
    },
    onError: () => {
      void utils.portal.access.invalidate();
      refresh();
    },
  });
  useEffect(() => {
    setProgress(progressOf(action));
    setProgressNote(action.progressNote || "");
    setSupport(action.support || "");
  }, [action.progress, action.done, action.progressNote, action.support]);
  const dirty =
    progress !== progressOf(action) ||
    progressNote !== (action.progressNote || "") ||
    support !== (action.support || "");
  return (
    <form
      className="portal-goal portal-form"
      onSubmit={event => {
        event.preventDefault();
        if (!dirty || mutation.isPending) return;
        mutation.mutate({
          membershipId,
          actionId: action.id,
          progress,
          progressNote: progressNote.trim(),
          support: support.trim(),
        });
      }}
    >
      <div className="portal-goal-top">
        <div>
          <h3>{action.title}</h3>
          <p>Dein Ziel · {dueDate(action.due)}</p>
        </div>
        <Badge
          tone={
            progress === "done"
              ? "sage"
              : progress === "blocked"
                ? "amber"
                : "neutral"
          }
        >
          {actionProgressLabels[progress]}
        </Badge>
      </div>
      <label className="field">
        Fortschritt
        <select
          value={progress}
          disabled={mutation.isPending}
          onChange={event => setProgress(event.target.value as ActionProgress)}
        >
          {Object.entries(actionProgressLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <div className="portal-two-fields">
        <label className="field">
          Stand / Notiz
          <textarea
            rows={3}
            maxLength={2000}
            value={progressNote}
            disabled={mutation.isPending}
            onChange={event => setProgressNote(event.target.value)}
            placeholder="Was ist bereits gelungen? Was ist der nächste Schritt?"
          />
        </label>
        <label className="field">
          Benötigte Unterstützung
          <textarea
            rows={3}
            maxLength={2000}
            value={support}
            disabled={mutation.isPending}
            onChange={event => setSupport(event.target.value)}
            placeholder="Was brauchst du, um weiterzukommen?"
          />
        </label>
      </div>
      {mutation.error && (
        <p className="portal-error-text" role="alert">
          {mutation.error.message}
        </p>
      )}
      <div className="portal-form-footer">
        <span>Für dich und deine vorgesetzte Person sichtbar.</span>
        <Button
          type="submit"
          variant="secondary"
          disabled={!dirty || mutation.isPending}
        >
          {mutation.isSuccess && !dirty ? (
            <Check size={15} />
          ) : (
            <Save size={15} />
          )}
          {mutation.isPending
            ? "Wird gespeichert …"
            : mutation.isSuccess && !dirty
              ? "Gespeichert"
              : "Fortschritt speichern"}
        </Button>
      </div>
    </form>
  );
}
