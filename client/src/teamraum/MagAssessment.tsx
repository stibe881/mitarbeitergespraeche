import { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Eye,
  LockKeyhole,
  Plus,
  UserRound,
} from "lucide-react";
import {
  EMPLOYEE_INPUT_LIMITS,
  MAG_SCALE,
  MAG_SCALE_HINT,
  MAG_SECTIONS,
  magTopicsOf,
  type MagTemplate,
  type MagTopic,
} from "@shared/mag";
import { Button, Modal } from "./ui";
import { useMagTopic } from "./MagCatalog";
import "./mag.css";

export type Assessment = {
  rating: number | null;
  note: string;
  /** Employee only: the remark is shared with the manager and goes into the HR record. */
  shared?: boolean;
};

export function PrivateHint({ children }: { children: string }) {
  return (
    <p className="mag-private">
      <LockKeyhole size={12} aria-hidden />
      {children}
    </p>
  );
}

/** Shown to the manager instead of an own assessment on a point only the employee fills in. */
export function EmployeeOnlyNotice({
  detail = "Die Rückmeldung erscheint im HR-Protokoll und ist dort für alle sichtbar.",
}: {
  detail?: string;
}) {
  return (
    <p className="mag-employee-only">
      <UserRound size={13} aria-hidden />
      <span>
        <strong>Nur von Mitarbeitenden auszufüllen.</strong> {detail}
      </span>
    </p>
  );
}

export function MagCriteria({ topic }: { topic: MagTopic }) {
  return (
    <ul className="mag-criteria" aria-label="Kriterien">
      {topic.criteria.map(text => (
        <li key={text}>{text}</li>
      ))}
    </ul>
  );
}

/** Rating (only where the point has a scale) and a free note. Controlled by its parent. */
export function AssessmentFields({
  topic,
  value,
  disabled,
  ratingLabel,
  noteLabel,
  onChange,
  onCommit,
}: {
  topic?: MagTopic;
  value: Assessment;
  disabled?: boolean;
  ratingLabel: string;
  noteLabel: string;
  onChange: (next: Assessment) => void;
  /** Fired when a field loses focus or a rating is picked. */
  onCommit?: (next: Assessment) => void;
}) {
  return (
    <div className="mag-fields">
      {topic && <MagCriteria topic={topic} />}
      {topic?.rated && (
        <label className="field">
          {ratingLabel}
          <select
            value={value.rating ?? ""}
            disabled={disabled}
            onChange={event => {
              const next = {
                ...value,
                rating: event.target.value ? Number(event.target.value) : null,
              };
              onChange(next);
              onCommit?.(next);
            }}
          >
            <option value="">Noch keine Einschätzung</option>
            {MAG_SCALE.map((label, index) => (
              <option key={label} value={index + 1}>
                {label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        {noteLabel}
        <textarea
          rows={3}
          maxLength={EMPLOYEE_INPUT_LIMITS.text}
          disabled={disabled}
          value={value.note}
          onChange={event => onChange({ ...value, note: event.target.value })}
          onBlur={() => onCommit?.(value)}
        />
      </label>
    </div>
  );
}

/** Expandable panel under an agenda point. Collapsed it only says whether something is written. */
export function AssessmentPanel({
  topicId,
  value,
  disabled,
  title,
  privateText,
  ratingLabel,
  noteLabel,
  shared = false,
  shareable = false,
  onChange,
  onCommit,
}: {
  topicId?: string;
  value: Assessment;
  disabled?: boolean;
  title: string;
  privateText: string;
  /** The text is not private (it goes into the HR record): an eye instead of a lock. */
  shared?: boolean;
  /** The employee may choose to share the remark (not the rating) with the manager. */
  shareable?: boolean;
  ratingLabel: string;
  noteLabel: string;
  onChange: (next: Assessment) => void;
  onCommit?: (next: Assessment) => void;
}) {
  const [open, setOpen] = useState(false);
  const topic = useMagTopic(topicId);
  const filled = value.rating !== null || value.note.trim().length > 0;
  return (
    <div className={`mag-panel ${open ? "open" : ""}`}>
      <button
        type="button"
        className="mag-panel-toggle"
        aria-expanded={open}
        onClick={() => setOpen(current => !current)}
      >
        {shared ? (
          <Eye size={13} aria-hidden />
        ) : (
          <LockKeyhole size={13} aria-hidden />
        )}
        <span>{title}</span>
        {shareable && value.shared && value.note.trim() ? (
          <em>Bemerkung geteilt</em>
        ) : (
          filled && <em>Ausgefüllt</em>
        )}
        {open ? (
          <ChevronUp size={14} aria-hidden />
        ) : (
          <ChevronDown size={14} aria-hidden />
        )}
      </button>
      {open && (
        <div className="mag-panel-body">
          {shared ? (
            <p className="mag-private">
              <Eye size={12} aria-hidden />
              {privateText}
            </p>
          ) : (
            <PrivateHint>{privateText}</PrivateHint>
          )}
          <AssessmentFields
            topic={topic}
            value={value}
            disabled={disabled}
            ratingLabel={ratingLabel}
            noteLabel={noteLabel}
            onChange={onChange}
            onCommit={onCommit}
          />
          {shareable && (
            <label className="mag-share">
              <input
                type="checkbox"
                checked={Boolean(value.shared) && value.note.trim() !== ""}
                disabled={disabled || value.note.trim() === ""}
                onChange={event =>
                  onChange({ ...value, shared: event.target.checked })
                }
              />
              <span>
                <strong>Bemerkung mit meiner vorgesetzten Person teilen</strong>
                Sie sieht sie, sobald das Gespräch beginnt, und sie erscheint im
                HR-Protokoll bei diesem Punkt. Deine Einschätzung oben bleibt
                privat.
              </span>
            </label>
          )}
          {topic?.rated && <p className="mag-scale-hint">{MAG_SCALE_HINT}</p>}
        </div>
      )}
    </div>
  );
}

/**
 * Same panel with its own draft: the text is kept while typing and handed over once, when the
 * field loses focus. It stays mounted while the stored value changes, so it keeps its open state.
 */
export function DraftAssessmentPanel({
  initial,
  onCommit,
  ...rest
}: Omit<Parameters<typeof AssessmentPanel>[0], "value" | "onChange"> & {
  initial: Assessment;
}) {
  const [value, setValue] = useState(initial);
  return (
    <AssessmentPanel
      {...rest}
      value={value}
      onChange={setValue}
      onCommit={onCommit}
    />
  );
}

/** The manager picks points of the MAG template onto the shared agenda. */
export function MagPicker({
  open,
  onClose,
  existing,
  room,
  onAdd,
  template,
}: {
  open: boolean;
  /** The workspace's own points and the standard points it hides. */
  template?: MagTemplate;
  onClose: () => void;
  /** Catalogue ids that are already on the agenda. */
  existing: ReadonlySet<string>;
  /** How many more points the agenda can take. */
  room: number;
  onAdd: (topics: MagTopic[]) => void;
}) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  // Standard points the manager hid are not offered, unless they are already on the agenda.
  const offered = magTopicsOf(template).filter(
    item => existing.has(item.id) || !template?.hidden.includes(item.id)
  );
  const close = () => {
    setChosen(new Set());
    onClose();
  };
  const toggle = (id: string) =>
    setChosen(current => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const free = (section: string) =>
    offered.filter(item => item.section === section && !existing.has(item.id));
  const setSection = (section: string, on: boolean) =>
    setChosen(current => {
      const next = new Set(current);
      for (const item of free(section)) {
        if (on) next.add(item.id);
        else next.delete(item.id);
      }
      return next;
    });
  const tooMany = chosen.size > room;
  return (
    <Modal
      open={open}
      wide
      title="Punkte aus der MAG-Vorlage"
      description="Wähle die Punkte, die ihr im Gespräch besprechen wollt. Sie kommen auf eure gemeinsame Agenda. Deine Einschätzung dazu sieht die Mitarbeiterin oder der Mitarbeiter nicht, und umgekehrt."
      onClose={close}
    >
      <div className="mag-picker">
        {MAG_SECTIONS.map(section => {
          const items = offered.filter(item => item.section === section.id);
          if (!items.length) return null;
          const selectable = free(section.id);
          const all =
            selectable.length > 0 &&
            selectable.every(item => chosen.has(item.id));
          return (
            <section key={section.id}>
              <header>
                <div>
                  <h3>
                    {section.id} {section.title}
                  </h3>
                  {section.hint && <small>{section.hint}</small>}
                </div>
                {selectable.length > 1 && (
                  <button
                    type="button"
                    className="mag-link"
                    onClick={() => setSection(section.id, !all)}
                  >
                    {all ? "Keine wählen" : "Alle wählen"}
                  </button>
                )}
              </header>
              {items.map(item => {
                const already = existing.has(item.id);
                return (
                  <label
                    key={item.id}
                    className={`mag-pick ${already ? "already" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={already || chosen.has(item.id)}
                      disabled={already}
                      onChange={() => toggle(item.id)}
                    />
                    <span>
                      <strong>
                        {item.number !== section.id && `${item.number} `}
                        {item.title}
                      </strong>
                      {already && <em>Schon auf der Agenda</em>}
                      <small>{item.criteria.join(" · ")}</small>
                    </span>
                  </label>
                );
              })}
            </section>
          );
        })}
      </div>
      {tooMany && (
        <p className="mag-warning" role="alert">
          Auf der Agenda ist nur noch Platz für {room} weitere Punkte.
        </p>
      )}
      <div className="modal-actions">
        <Button variant="secondary" onClick={close}>
          Abbrechen
        </Button>
        <Button
          disabled={!chosen.size || tooMany}
          onClick={() => {
            onAdd(offered.filter(item => chosen.has(item.id)));
            close();
          }}
        >
          <Plus size={15} />
          {chosen.size === 0
            ? "Punkte zur Agenda"
            : chosen.size === 1
              ? "1 Punkt zur Agenda"
              : `${chosen.size} Punkte zur Agenda`}
        </Button>
      </div>
    </Modal>
  );
}
