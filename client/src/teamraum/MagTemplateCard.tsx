import { useId, useState } from "react";
import { ClipboardList, EyeOff, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  MAG_CRITERIA_LIMIT,
  MAG_CUSTOM_LIMIT,
  MAG_SECTIONS,
  magTopicsOf,
  nextMagNumber,
  type MagTemplate,
  type MagTopic,
} from "@shared/mag";
import { useApp } from "./store";
import { Button, Modal } from "./ui";
import "./mag.css";

const EDITABLE_SECTIONS = MAG_SECTIONS.filter(section => section.id !== "5");
type Form = { id?: string; section: string; title: string; criteria: string };
const emptyForm = (section = "1"): Form => ({
  section,
  title: "",
  criteria: "",
});
const criteriaOf = (text: string) =>
  text
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean);

/**
 * The MAG template of the workspace: the standard points can be hidden from the picker, and own
 * points can be added to sections 1 to 4. Own points always carry a scale and are written about
 * by both sides like the standard ones.
 */
export default function MagTemplateCard() {
  const { workspace, setWorkspace } = useApp();
  const template: MagTemplate = workspace.magTemplate ?? {
    custom: [],
    hidden: [],
  };
  const [form, setForm] = useState<Form | null>(null);
  const id = useId();
  const used = new Set(
    workspace.conversations.flatMap(c =>
      c.agenda.flatMap(item => (item.topic ? [item.topic] : []))
    )
  );
  const store = (next: MagTemplate) =>
    setWorkspace(prev => {
      const { magTemplate: _old, ...rest } = prev;
      return next.custom.length || next.hidden.length
        ? { ...rest, magTemplate: next }
        : rest;
    });
  const toggleHidden = (topicId: string) =>
    store({
      ...template,
      hidden: template.hidden.includes(topicId)
        ? template.hidden.filter(item => item !== topicId)
        : [...template.hidden, topicId],
    });
  const criteria = form ? criteriaOf(form.criteria) : [];
  const valid =
    !!form &&
    form.title.trim().length > 0 &&
    criteria.length > 0 &&
    criteria.length <= MAG_CRITERIA_LIMIT &&
    criteria.every(line => line.length <= 200);
  const save = () => {
    if (!form || !valid) return;
    const existing = template.custom.find(item => item.id === form.id);
    // A point that moves to another section gets the next free number there.
    const number =
      existing && existing.section === form.section
        ? existing.number
        : nextMagNumber(form.section, {
            ...template,
            custom: template.custom.filter(item => item.id !== form.id),
          });
    const next: MagTopic = {
      id:
        form.id ??
        `custom-${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
      number,
      section: form.section,
      title: form.title.trim(),
      criteria,
      rated: true,
      employeeOnly: false,
    };
    store({
      ...template,
      custom: existing
        ? template.custom.map(item => (item.id === next.id ? next : item))
        : [...template.custom, next],
    });
    setForm(null);
    toast.success(
      existing ? "Der Punkt wurde angepasst." : `Punkt ${number} hinzugefügt.`
    );
  };
  const remove = (topic: MagTopic) => {
    if (used.has(topic.id)) return;
    if (!window.confirm(`«${topic.number} ${topic.title}» wirklich löschen?`))
      return;
    store({
      custom: template.custom.filter(item => item.id !== topic.id),
      hidden: template.hidden.filter(item => item !== topic.id),
    });
  };
  const atLimit = template.custom.length >= MAG_CUSTOM_LIMIT;
  return (
    <section className="panel mag-template-card" aria-labelledby={`${id}-t`}>
      <div className="panel-heading">
        <div>
          <h2 id={`${id}-t`}>
            <ClipboardList size={18} aria-hidden /> MAG-Vorlage
          </h2>
          <p>
            Die Punkte, aus denen ihr für ein Gespräch wählt. Eigene Punkte
            kommen in die Abschnitte 1 bis 4. Ausgeblendete Punkte erscheinen
            nicht mehr in der Auswahl; Gespräche, die sie schon verwenden,
            behalten sie.
          </p>
        </div>
        <Button disabled={atLimit} onClick={() => setForm(emptyForm())}>
          <Plus size={15} /> Punkt hinzufügen
        </Button>
      </div>
      <div className="mag-template-sections">
        {MAG_SECTIONS.map(section => {
          const items = magTopicsOf(template).filter(
            item => item.section === section.id
          );
          return (
            <div key={section.id}>
              <h3>
                {section.id} {section.title}
              </h3>
              <ul>
                {items.map(item => {
                  const hidden = template.hidden.includes(item.id);
                  const custom = item.id.startsWith("custom-");
                  return (
                    <li key={item.id} className={hidden ? "is-hidden" : ""}>
                      <label>
                        <input
                          type="checkbox"
                          checked={!hidden}
                          disabled={item.employeeOnly}
                          onChange={() => toggleHidden(item.id)}
                          aria-label={`${item.number} ${item.title} in der Auswahl anbieten`}
                        />
                        <span>
                          <strong>
                            {item.number} {item.title}
                          </strong>
                          {custom && <em>Eigener Punkt</em>}
                          {hidden && (
                            <em>
                              <EyeOff size={11} aria-hidden /> ausgeblendet
                            </em>
                          )}
                          <small>{item.criteria.join(" · ")}</small>
                        </span>
                      </label>
                      {custom && (
                        <span className="mag-template-tools">
                          <button
                            type="button"
                            aria-label={`${item.title} bearbeiten`}
                            onClick={() =>
                              setForm({
                                id: item.id,
                                section: item.section,
                                title: item.title,
                                criteria: item.criteria.join("\n"),
                              })
                            }
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            aria-label={`${item.title} löschen`}
                            disabled={used.has(item.id)}
                            title={
                              used.has(item.id)
                                ? "Wird auf einer Agenda verwendet. Blende den Punkt stattdessen aus."
                                : "Löschen"
                            }
                            onClick={() => remove(item)}
                          >
                            <Trash2 size={14} />
                          </button>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      <Modal
        open={!!form}
        title={
          form?.id ? "Eigenen Punkt bearbeiten" : "Eigenen Punkt hinzufügen"
        }
        description="Beide Seiten schätzen den Punkt auf derselben Skala ein und können eine Bemerkung schreiben."
        onClose={() => setForm(null)}
      >
        {form && (
          <>
            <label className="field">
              Abschnitt
              <select
                value={form.section}
                onChange={e => setForm({ ...form, section: e.target.value })}
              >
                {EDITABLE_SECTIONS.map(section => (
                  <option key={section.id} value={section.id}>
                    {section.id} {section.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Titel
              <input
                value={form.title}
                maxLength={120}
                onChange={e => setForm({ ...form, title: e.target.value })}
              />
            </label>
            <label className="field">
              Kriterien (eines pro Zeile, höchstens {MAG_CRITERIA_LIMIT})
              <textarea
                rows={5}
                value={form.criteria}
                onChange={e => setForm({ ...form, criteria: e.target.value })}
              />
            </label>
            {criteria.length > MAG_CRITERIA_LIMIT && (
              <p className="mag-warning" role="alert">
                Es sind höchstens {MAG_CRITERIA_LIMIT} Kriterien möglich.
              </p>
            )}
            <div className="modal-actions">
              <Button variant="secondary" onClick={() => setForm(null)}>
                Abbrechen
              </Button>
              <Button disabled={!valid} onClick={save}>
                {form.id ? "Speichern" : "Punkt hinzufügen"}
              </Button>
            </div>
          </>
        )}
      </Modal>
    </section>
  );
}
