import { Lock, NotebookPen } from "lucide-react";
import "./mag.css";

/**
 * The manager's own meeting notes beside the agenda. They live on the conversation in the
 * manager's workspace, are never part of a share or the HR record, and nobody else reads them.
 */
export default function ManagerMeetingNote({
  value,
  readOnly,
  onChange,
}: {
  value: string;
  readOnly: boolean;
  onChange: (next: string) => void;
}) {
  return (
    <section className="manager-notes" aria-label="Meine Besprechungsnotizen">
      <div className="manager-notes-head">
        <NotebookPen size={15} aria-hidden="true" />
        <h2>Meine Notizen</h2>
      </div>
      <p className="manager-notes-hint">
        <Lock size={12} aria-hidden="true" /> Nur du siehst diese Notizen. Sie
        erscheinen nirgends im Protokoll und werden nie geteilt.
      </p>
      <textarea
        value={value}
        disabled={readOnly}
        maxLength={20000}
        placeholder="Notizen zum Gespräch …"
        aria-label="Besprechungsnotizen"
        onChange={event => onChange(event.target.value)}
      />
    </section>
  );
}
