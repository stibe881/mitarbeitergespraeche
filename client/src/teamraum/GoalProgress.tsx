import { useId, useState } from "react";
import { Pencil } from "lucide-react";
import {
  actionProgressLabels,
  type ActionProgress,
} from "@shared/collaboration";
import {
  actionProgress,
  isOverdue,
  type ActionItem,
  type ActionProgressUpdate,
} from "@shared/teamraum";
import { Badge, Button } from "./ui";
import "./Secondary.css";

/** Works with the original action; callers decide how and where updates are persisted. */
export default function GoalProgress({
  action,
  onChange,
}: {
  action: ActionItem;
  onChange?: (update: ActionProgressUpdate) => void;
}) {
  const id = useId();
  const [editing, setEditing] = useState(false);
  const [progress, setProgress] = useState<ActionProgress>(
    actionProgress(action)
  );
  const [note, setNote] = useState(action.progressNote ?? "");
  const [support, setSupport] = useState(action.support ?? "");
  const current = actionProgress(action);
  const tone =
    current === "done"
      ? "sage"
      : current === "blocked"
        ? "rose"
        : current === "in_progress"
          ? "blue"
          : "neutral";

  const startEditing = () => {
    setProgress(actionProgress(action));
    setNote(action.progressNote ?? "");
    setSupport(action.support ?? "");
    setEditing(true);
  };

  return (
    <div className="goal-progress">
      <div className="goal-progress-heading">
        <Badge tone={tone}>{actionProgressLabels[current]}</Badge>
        {isOverdue(action) && <Badge tone="amber">Überfällig</Badge>}
        {onChange && !editing && (
          <button
            type="button"
            className="goal-progress-edit"
            onClick={startEditing}
            aria-label={`Fortschritt für «${action.title}» bearbeiten`}
          >
            <Pencil size={12} /> Fortschritt
          </button>
        )}
      </div>
      {editing && onChange ? (
        <form
          className="goal-progress-form"
          aria-label={`Fortschritt für ${action.title}`}
          onSubmit={event => {
            event.preventDefault();
            onChange({
              progress,
              progressNote: note.trim(),
              support: support.trim(),
            });
            setEditing(false);
          }}
        >
          <label className="field" htmlFor={`${id}-status`}>
            Fortschritt
            <select
              id={`${id}-status`}
              value={progress}
              onChange={event =>
                setProgress(event.target.value as ActionProgress)
              }
            >
              {(Object.keys(actionProgressLabels) as ActionProgress[]).map(
                value => (
                  <option key={value} value={value}>
                    {actionProgressLabels[value]}
                  </option>
                )
              )}
            </select>
          </label>
          <label className="field" htmlFor={`${id}-note`}>
            Fortschrittsnotiz
            <textarea
              id={`${id}-note`}
              rows={3}
              maxLength={2000}
              value={note}
              placeholder="Was ist bereits gelungen? Was steht noch aus?"
              onChange={event => setNote(event.target.value)}
            />
          </label>
          <label className="field" htmlFor={`${id}-support`}>
            Benötigte Unterstützung
            <textarea
              id={`${id}-support`}
              rows={3}
              maxLength={2000}
              value={support}
              placeholder="Welche Hilfe oder Ressourcen braucht es?"
              onChange={event => setSupport(event.target.value)}
            />
          </label>
          <p className="goal-progress-hint">
            Notiz und Unterstützung sind geteilt, nicht privat.
          </p>
          <div className="goal-progress-buttons">
            <Button variant="secondary" onClick={() => setEditing(false)}>
              Abbrechen
            </Button>
            <Button type="submit">Übernehmen</Button>
          </div>
        </form>
      ) : (
        <>
          {action.progressNote && (
            <p className="goal-progress-copy">
              <b>Fortschritt</b>
              {action.progressNote}
            </p>
          )}
          {action.support && (
            <p className="goal-progress-copy">
              <b>Unterstützung</b>
              {action.support}
            </p>
          )}
        </>
      )}
    </div>
  );
}
