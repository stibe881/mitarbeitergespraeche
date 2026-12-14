import { useEffect, useState, type FormEvent } from "react";
import { useLocation } from "wouter";
import {
  CalendarDays,
  Check,
  Clipboard,
  ExternalLink,
  LockKeyhole,
  Plus,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useApp } from "./store";
import { Button, Modal } from "./ui";
import {
  CONVERSATION_TYPES,
  participantAccessLabels,
  retitleForType,
  uid,
  type Conversation,
  type ConversationType,
  type ParticipantAccess,
} from "@shared/teamraum";
export default function Dialogs() {
  const {
    modal,
    setModal,
    workspace: w,
    setWorkspace,
    reloadWorkspace,
  } = useApp();
  const [, navigate] = useLocation();
  const [personId, setPersonId] = useState(""),
    [type, setType] = useState<ConversationType>("Weekly 1-on-1"),
    [date, setDate] = useState(""),
    [time, setTime] = useState("10:00"),
    [duration, setDuration] = useState(30),
    [location, setLocation] = useState(""),
    [deadline, setDeadline] = useState(""),
    [title, setTitle] = useState(""),
    [owner, setOwner] = useState<"manager" | "employee">("employee"),
    [due, setDue] = useState(""),
    [name, setName] = useState(""),
    [role, setRole] = useState(""),
    [email, setEmail] = useState(""),
    [employeeNumber, setEmployeeNumber] = useState(""),
    [department, setDepartment] = useState(""),
    [focus, setFocus] = useState(""),
    [actionConversationId, setActionConversationId] = useState(""),
    [participants, setParticipants] = useState<
      Record<string, ParticipantAccess>
    >({});
  const revoke = trpc.shares.revoke.useMutation();
  useEffect(() => {
    if (!modal) return;
    setTitle("");
    if (modal.kind === "plan") {
      const c = modal.conversationId
        ? w.conversations.find(c => c.id === modal.conversationId)
        : null;
      const template =
        w.templates.find(t => t.id === modal.templateId) || w.templates[0];
      setPersonId(c?.personId || modal.personId || w.people[0]?.id || "");
      setType(c?.type || template?.name || "Weekly 1-on-1");
      setDate(c?.date.slice(0, 10) || new Date().toLocaleDateString("sv-SE"));
      setTime(c?.date.slice(11, 16) || "10:00");
      setDuration(c?.duration || template?.duration || 30);
      setLocation(c?.location || "");
      setDeadline(c?.preparationDeadline?.slice(0, 16) || "");
      setParticipants(
        Object.fromEntries(
          (c?.participants ?? []).map(p => [p.personId, p.access])
        )
      );
    }
    if (modal.kind === "action") {
      const defaultPerson =
        modal.personId ||
        w.conversations.find(c => c.id === modal.conversationId)?.personId ||
        w.people[0]?.id ||
        "";
      setActionConversationId(
        modal.conversationId ||
          w.conversations
            .filter(c => c.personId === defaultPerson && !c.archivedAt)
            .sort((a, b) => b.date.localeCompare(a.date))[0]?.id ||
          ""
      );
      setPersonId(
        modal.personId ||
          w.conversations.find(c => c.id === modal.conversationId)?.personId ||
          w.people[0]?.id ||
          ""
      );
      setDue(new Date(Date.now() + 7 * 86400000).toLocaleDateString("sv-SE"));
      setOwner("employee");
    }
    if (modal.kind === "person") {
      setName("");
      setRole("");
      setEmail("");
      setEmployeeNumber("");
      setDepartment(w.company?.defaultDepartment || "");
      setFocus("");
    }
  }, [modal]);
  if (!modal) return null;
  const close = () => setModal(null);
  const savePlan = (e: FormEvent) => {
    e.preventDefault();
    if (!personId) {
      toast.error("Bitte zuerst ein Teammitglied hinzufügen.");
      return;
    }
    const fullDate = `${date}T${time}`;
    if (deadline && new Date(deadline) > new Date(fullDate)) {
      toast.error("Die Vorbereitungsdeadline muss vor dem Gespräch liegen.");
      return;
    }
    const existing =
      modal.kind === "plan"
        ? w.conversations.find(c => c.id === modal.conversationId)
        : null;
    if (existing?.archivedAt) {
      toast.error(
        "Archivierte Gespräche können nicht verschoben oder wieder geöffnet werden."
      );
      return;
    }
    const participantList = w.people
      .filter(p => p.id !== personId && participants[p.id])
      .map(p => ({ personId: p.id, access: participants[p.id] }));
    const template = w.templates.find(t => t.name === type);
    const c: Conversation = existing
      ? {
          ...existing,
          type,
          title: retitleForType(existing.title, existing.type, type, [
            ...w.templates.map(t => t.name),
            ...CONVERSATION_TYPES,
          ]),
          date: fullDate,
          duration,
          location,
          preparationDeadline: deadline || undefined,
          participants: participantList,
        }
      : {
          id: uid(),
          personId,
          type,
          title: type,
          date: fullDate,
          duration,
          location,
          status: "planned",
          agenda: (template?.topics || []).map(text => ({
            id: uid(),
            text,
            author: "manager",
            priority: "normal",
            done: false,
          })),
          notes: [],
          preparationDeadline: deadline || undefined,
          participants: participantList,
        };
    setWorkspace(w => ({
      ...w,
      conversations: existing
        ? w.conversations.map(item => (item.id === c.id ? c : item))
        : [...w.conversations, c],
    }));
    close();
    toast.success(
      existing ? "Termin wurde aktualisiert" : "Gespräch ist geplant"
    );
    navigate(`/gespraech/${c.id}`);
  };
  const saveAction = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !personId) return;
    const cId = actionConversationId;
    if (!cId) {
      toast.error("Bitte zuerst ein Gespräch planen und auswählen.");
      return;
    }
    if (w.conversations.find(c => c.id === cId)?.archivedAt) {
      toast.error(
        "Für archivierte Gespräche können keine Massnahmen ergänzt werden."
      );
      return;
    }
    setWorkspace(w => ({
      ...w,
      actions: [
        ...w.actions,
        {
          id: uid(),
          personId,
          conversationId: cId,
          title: title.trim(),
          owner,
          due,
          done: false,
          progress: "open",
        },
      ],
    }));
    close();
    toast.success("Massnahme hinzugefügt");
  };
  const savePerson = (e: FormEvent) => {
    e.preventDefault();
    const id = uid();
    setWorkspace(w => ({
      ...w,
      people: [
        ...w.people,
        {
          id,
          name: name.trim(),
          role: role.trim(),
          email: email.trim(),
          ...(employeeNumber.trim()
            ? { employeeNumber: employeeNumber.trim() }
            : {}),
          ...(department.trim() ? { department: department.trim() } : {}),
          focus: focus.trim(),
          initials: name
            .trim()
            .split(/\s+/)
            .map(s => s[0])
            .slice(0, 2)
            .join("")
            .toUpperCase(),
          color: ["sage", "blue", "pink", "purple", "amber", "teal"][
            w.people.length % 6
          ],
          lastMeeting: null,
        },
      ],
    }));
    close();
    toast.success("Teammitglied hinzugefügt");
  };
  if (modal.kind === "plan")
    return (
      <Modal
        open
        title={
          modal.conversationId
            ? "Gespräch verschieben"
            : "Ein gutes Gespräch beginnt hier."
        }
        description="Plane den nächsten Austausch. Den Termin bestimmst ausschliesslich du."
        onClose={close}
      >
        <form onSubmit={savePlan} className="dialog-form">
          <label className="field">
            Mit wem möchtest du sprechen?
            <select
              value={personId}
              onChange={e => setPersonId(e.target.value)}
              required
              disabled={!!modal.conversationId}
            >
              <option value="" disabled>
                Teammitglied auswählen
              </option>
              {w.people.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          {w.people.length === 0 && (
            <div className="info-box">
              Füge zuerst über «Teammitglied» eine Person hinzu.
            </div>
          )}
          <label className="field">
            Gesprächsart
            <select
              value={type}
              onChange={e => {
                setType(e.target.value as ConversationType);
                setDuration(
                  w.templates.find(t => t.name === e.target.value)?.duration ||
                    30
                );
              }}
            >
              {w.templates.map(t => (
                <option key={t.id}>{t.name}</option>
              ))}
            </select>
          </label>
          <div className="form-row">
            <label className="field">
              Datum
              <input
                type="date"
                value={date}
                required
                onChange={e => setDate(e.target.value)}
              />
            </label>
            <label className="field">
              Uhrzeit
              <input
                type="time"
                value={time}
                required
                onChange={e => setTime(e.target.value)}
              />
            </label>
            <label className="field">
              Dauer
              <select
                value={duration}
                onChange={e => setDuration(Number(e.target.value))}
              >
                {[15, 30, 45, 60, 90, 120].map(n => (
                  <option key={n} value={n}>
                    {n} Min.
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            Ort oder Video-Link <span className="optional">optional</span>
            <input
              maxLength={500}
              value={location}
              onChange={e => setLocation(e.target.value)}
              placeholder="z. B. Besprechungsraum Birke"
            />
          </label>
          <label className="field">
            Vorbereitung bis <span className="optional">optional</span>
            <input
              type="datetime-local"
              value={deadline}
              onChange={e => setDeadline(e.target.value)}
            />
          </label>
          {w.people.filter(p => p.id !== personId).length > 0 && (
            <fieldset className="participants-field">
              <legend>
                Weitere Personen <span className="optional">optional</span>
              </legend>
              <p className="participants-hint">
                Wer ausser der Hauptperson dabei ist und was diese Person sehen
                oder schreiben darf.
              </p>
              {w.people
                .filter(p => p.id !== personId)
                .map(p => (
                  <label key={p.id} className="participant-row">
                    <span>{p.name}</span>
                    <select
                      aria-label={`Beteiligung von ${p.name}`}
                      value={participants[p.id] ?? ""}
                      onChange={e =>
                        setParticipants(prev => {
                          const next = { ...prev };
                          if (e.target.value)
                            next[p.id] = e.target.value as ParticipantAccess;
                          else delete next[p.id];
                          return next;
                        })
                      }
                    >
                      <option value="">Nicht beteiligt</option>
                      {(
                        Object.keys(
                          participantAccessLabels
                        ) as ParticipantAccess[]
                      ).map(key => (
                        <option key={key} value={key}>
                          {participantAccessLabels[key]}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              <p className="participants-hint">
                «Agenda ergänzen» gibt jeder Person ein eigenes Feld pro
                Agendapunkt. Ihre Beiträge sehen nur sie selbst und du.
              </p>
            </fieldset>
          )}
          <div className="info-box">
            <LockKeyhole size={16} />
            <span>
              Keine Selbstbuchung. Mitarbeitende können die gemeinsame Agenda
              ergänzen, aber keine Termine ändern.
            </span>
          </div>
          <div className="modal-actions">
            <Button variant="secondary" onClick={close}>
              Abbrechen
            </Button>
            <Button type="submit" disabled={!personId}>
              <CalendarDays size={15} />
              {modal.conversationId
                ? "Änderungen speichern"
                : "Gespräch planen"}
            </Button>
          </div>
        </form>
      </Modal>
    );
  if (modal.kind === "action")
    return (
      <Modal
        open
        title="Ein klarer nächster Schritt."
        description="Halte fest, wer sich bis wann um was kümmert."
        onClose={close}
      >
        <form onSubmit={saveAction} className="dialog-form">
          <label className="field">
            Was ist zu tun?
            <input
              autoFocus
              maxLength={500}
              required
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="z. B. Weiterbildungsmöglichkeiten recherchieren"
            />
          </label>
          <label className="field">
            Teammitglied
            <select
              required
              value={personId}
              disabled={!!modal.conversationId}
              onChange={e => {
                setPersonId(e.target.value);
                setActionConversationId(
                  w.conversations
                    .filter(c => c.personId === e.target.value && !c.archivedAt)
                    .sort((a, b) => b.date.localeCompare(a.date))[0]?.id || ""
                );
              }}
            >
              <option value="" disabled>
                Person auswählen
              </option>
              {w.people.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Gehört zu Gespräch
            <select
              required
              value={actionConversationId}
              disabled={!!modal.conversationId}
              onChange={e => setActionConversationId(e.target.value)}
            >
              <option value="" disabled>
                Gespräch auswählen
              </option>
              {w.conversations
                .filter(c => c.personId === personId && !c.archivedAt)
                .sort((a, b) => b.date.localeCompare(a.date))
                .map(c => (
                  <option key={c.id} value={c.id}>
                    {new Date(c.date).toLocaleDateString("de-CH")} · {c.type}
                  </option>
                ))}
            </select>
          </label>
          {!actionConversationId && (
            <div className="info-box">
              Plane zuerst ein Gespräch mit dieser Person, damit die Massnahme
              einen klaren Zusammenhang hat.
            </div>
          )}
          <div className="form-row">
            <label className="field">
              Verantwortlich
              <select
                value={owner}
                onChange={e =>
                  setOwner(e.target.value as "manager" | "employee")
                }
              >
                <option value="employee">
                  {w.people.find(p => p.id === personId)?.name ||
                    "Mitarbeitende Person"}
                </option>
                <option value="manager">Ich (vorgesetzte Person)</option>
              </select>
            </label>
            <label className="field">
              Fällig am
              <input
                type="date"
                required
                value={due}
                onChange={e => setDue(e.target.value)}
              />
            </label>
          </div>
          <div className="modal-actions">
            <Button variant="secondary" onClick={close}>
              Abbrechen
            </Button>
            <Button type="submit" disabled={!personId || !actionConversationId}>
              <Plus size={15} />
              Massnahme hinzufügen
            </Button>
          </div>
        </form>
      </Modal>
    );
  if (modal.kind === "person")
    return (
      <Modal
        open
        title="Dein Team wächst."
        description="Füge ein Teammitglied für eure gemeinsamen Gespräche hinzu."
        onClose={close}
      >
        <form onSubmit={savePerson} className="dialog-form">
          <label className="field">
            Vor- und Nachname
            <input
              autoFocus
              maxLength={150}
              required
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="z. B. Lena Weber"
            />
          </label>
          <label className="field">
            Rolle
            <input
              maxLength={150}
              required
              value={role}
              onChange={e => setRole(e.target.value)}
              placeholder="z. B. Product Designer"
            />
          </label>
          <label className="field">
            E-Mail <span className="optional">optional</span>
            <input
              type="email"
              maxLength={320}
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="name@unternehmen.ch"
            />
          </label>
          <div className="form-row">
            <label className="field">
              Personalnummer <span className="optional">optional</span>
              <input
                maxLength={200}
                value={employeeNumber}
                onChange={e => setEmployeeNumber(e.target.value)}
              />
            </label>
            <label className="field">
              Abteilung <span className="optional">optional</span>
              <input
                maxLength={200}
                value={department}
                onChange={e => setDepartment(e.target.value)}
              />
            </label>
          </div>
          <label className="field">
            Aktueller Schwerpunkt <span className="optional">optional</span>
            <input
              maxLength={500}
              value={focus}
              onChange={e => setFocus(e.target.value)}
              placeholder="Was steht für diese Person gerade im Fokus?"
            />
          </label>
          <div className="modal-actions">
            <Button variant="secondary" onClick={close}>
              Abbrechen
            </Button>
            <Button type="submit">
              <Users size={15} />
              Teammitglied hinzufügen
            </Button>
          </div>
        </form>
      </Modal>
    );
  const sharedConversation = w.conversations.find(
    c => c.id === modal.conversationId
  );
  const exportText = () => {
    if (!sharedConversation) return;
    const p = w.people.find(p => p.id === sharedConversation.personId);
    const text = [
      `Gesprächsprotokoll – ${p?.name}`,
      `${sharedConversation.title} · ${new Date(sharedConversation.date).toLocaleDateString("de-CH")}`,
      "",
      "Agenda",
      ...sharedConversation.agenda.map(a => `- ${a.text}`),
      "",
      "Geteilte Notizen",
      ...sharedConversation.notes
        .filter(n => n.visibility === "shared")
        .map(n => `- ${n.text} #${n.tag}`),
      "",
      "Massnahmen",
      ...w.actions
        .filter(a => a.conversationId === sharedConversation.id)
        .map(
          a =>
            `- ${a.title} | ${a.owner === "manager" ? "Vorgesetzte Person" : p?.name} | ${a.due} | ${a.done ? "Erledigt" : "Offen"}`
        ),
    ].join("\n");
    const url = URL.createObjectURL(
      new Blob([text], { type: "text/plain;charset=utf-8" })
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `Protokoll-${sharedConversation.date.slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <Modal
      open
      title="Gute Gespräche wirken weiter."
      description="Teile die gemeinsame Vorbereitung oder das Protokoll. Private Notizen bleiben bei dir."
      onClose={close}
    >
      <div className="dialog-form">
        <div className="share-security">
          <ShieldCheck size={24} />
          <div>
            <strong>Nur das, was ihr gemeinsam teilt.</strong>
            <p>
              Agenda, geteilte Notizen und Massnahmen. Keine privaten Notizen.
              Neue Freigabelinks sind 7 Tage gültig und sollten nur an die
              beteiligte Person weitergegeben werden. Bestehende Links behalten
              ihre ursprüngliche Ablaufzeit.
            </p>
          </div>
        </div>
        {modal.url && (
          <>
            <label className="field">
              Persönlicher Freigabelink
              <div className="copy-field">
                <input readOnly value={modal.url} />
                <button
                  className="icon-button"
                  aria-label="Link kopieren"
                  onClick={() => {
                    navigator.clipboard
                      .writeText(modal.url!)
                      .then(() => toast.success("Link kopiert"))
                      .catch(() =>
                        toast.error("Bitte den Link manuell kopieren.")
                      );
                  }}
                >
                  <Clipboard size={17} />
                </button>
              </div>
            </label>
            <a
              className="text-link"
              href={modal.url}
              target="_blank"
              rel="noreferrer"
            >
              Freigabe öffnen
              <ExternalLink size={14} />
            </a>
            <Button
              variant="ghost"
              disabled={revoke.isPending}
              onClick={async () => {
                try {
                  await revoke.mutateAsync({
                    conversationId: modal.conversationId,
                  });
                  await reloadWorkspace();
                  toast.success(
                    "Alle Freigabelinks zu diesem Gespräch wurden widerrufen"
                  );
                  close();
                } catch {
                  toast.error("Widerruf fehlgeschlagen");
                }
              }}
            >
              Freigaben widerrufen
            </Button>
          </>
        )}
        <div className="modal-actions">
          <Button variant="secondary" onClick={exportText}>
            Protokoll herunterladen
          </Button>
          <Button onClick={close}>
            Fertig
            <Check size={15} />
          </Button>
        </div>
      </div>
    </Modal>
  );
}
