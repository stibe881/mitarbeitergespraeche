import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  FileCheck2,
  FileText,
  Flag,
  History,
  LockKeyhole,
  MessageSquare,
  Pencil,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  Users,
  X,
  AlertCircle,
  RotateCcw,
  Building2,
} from "lucide-react";
import { toast } from "sonner";
import NotFound from "@/pages/NotFound";
import { uid, formatDate, OPENING_MAX_LENGTH } from "@shared/teamraum";
import { MAG_SCALE, findMagTopic } from "@shared/mag";
import { useMagCustom } from "./MagCatalog";
import {
  hrMissingFields,
  hrStatusLabel,
  hrStatusTone,
  latestHrVersion,
  syncHrTopics,
  type HrContent,
  type HrHandover,
  type HrVersion,
} from "@shared/hr";
import { useApp } from "./store";
import { Avatar, Badge, Button, Empty, Modal, PageHeading } from "./ui";
import HrDocument from "./HrDocument";
import HrDelivery from "./HrDelivery";
import { importableHrActions } from "./hrEditor";
import "./hr.css";
const summarySection: [keyof HrContent, string, string] = [
  "summary",
  "Rückblick & Gesprächsergebnisse",
  "Was wurde besprochen? Welche wesentlichen Erkenntnisse bleiben?",
];
const extraSections: [keyof HrContent, string, string][] = [
  [
    "achievements",
    "Erfolge & Stärken",
    "Welche Fortschritte und Stärken wurden sichtbar?",
  ],
  [
    "challenges",
    "Herausforderungen",
    "Wo gab es Schwierigkeiten oder unterschiedliche Erwartungen?",
  ],
  [
    "managerFeedback",
    "Feedback der vorgesetzten Person",
    "Konkrete Beobachtungen und konstruktives Feedback.",
  ],
  [
    "employeeFeedback",
    "Feedback der Mitarbeitenden",
    "Feedback zur Zusammenarbeit und zur Führung.",
  ],
  [
    "development",
    "Entwicklung & Unterstützung",
    "Entwicklungsbedarf, Weiterbildung und vereinbarte Unterstützung.",
  ],
];
const resultSections = [summarySection, ...extraSections];
export default function HrPage({ id }: { id: string }) {
  const magCustom = useMagCustom();
  const {
    workspace: w,
    runHr,
    hrBusy: remoteHrBusy,
    shareConversation,
    setWorkspace,
    auth,
  } = useApp();
  const [, navigate] = useLocation();
  const c = w.conversations.find(c => c.id === id),
    p = w.people.find(p => p.id === c?.personId),
    hr = c?.hr;
  const [form, setForm] = useState<HrContent | null>(
      hr?.draft ? structuredClone(hr.draft) : null
    ),
    [tab, setTab] = useState<"edit" | "preview">("edit"),
    [selectedVersion, setSelectedVersion] = useState<number | null>(null),
    [dialog, setDialog] = useState<
      "finalize" | "correct" | "handover" | "import" | null
    >(null),
    [reason, setReason] = useState(""),
    [pdfBusy, setPdfBusy] = useState(false),
    [editorBusy, setEditorBusy] = useState(false),
    [handoverVersion, setHandoverVersion] = useState<number | null>(null),
    [recipient, setRecipient] = useState(""),
    [handoverDate, setHandoverDate] = useState(
      new Date().toLocaleDateString("sv-SE")
    ),
    [channel, setChannel] = useState<HrHandover["channel"]>("hr_system"),
    [reference, setReference] = useState(""),
    [actualHandover, setActualHandover] = useState(false),
    [importTarget, setImportTarget] = useState("summary"),
    [selectedNotes, setSelectedNotes] = useState<string[]>([]);
  const editorLock = useRef(false);
  const hrBusy = remoteHrBusy || editorBusy || !!c?.archivedAt;
  const topics = syncHrTopics(c?.agenda || [], form?.topics);
  const normalized = (content: HrContent): HrContent => ({
    ...content,
    topics: syncHrTopics(c?.agenda || [], content.topics),
  });
  const localDirty = Boolean(
    form &&
      hr &&
      JSON.stringify(normalized(form)) !== JSON.stringify(normalized(hr.draft))
  );
  useEffect(() => {
    if (!localDirty) return;
    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const leave = (event: MouseEvent) => {
      const a =
        event.target instanceof Element
          ? event.target.closest("a[href]")
          : null;
      if (!a) return;
      const url = new URL(a.getAttribute("href") || "", window.location.href);
      if (
        url.origin !== window.location.origin ||
        url.pathname === window.location.pathname
      )
        return;
      if (
        !window.confirm(
          "Dein HR-Entwurf hat ungespeicherte Änderungen. Seite trotzdem verlassen?"
        )
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", leave, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", leave, true);
    };
  }, [localDirty]);
  useEffect(() => {
    if (hr) {
      setForm(structuredClone(hr.draft));
      if (hr.status === "finalized" || hr.status === "submitted") {
        setSelectedVersion(latestHrVersion(hr)?.version || null);
        setTab("preview");
      } else {
        setSelectedVersion(null);
        setTab(
          hr.status === "draft" || hr.status === "changes_requested"
            ? "edit"
            : "preview"
        );
      }
    }
  }, [id, hr?.draftRevision, hr?.status, hr?.versions.length]);
  if (!c || !p) return <NotFound />;
  if (c.status !== "completed")
    return (
      <div className="page-enter">
        <PageHeading
          title="HR-Protokoll"
          description="Das offizielle Protokoll entsteht nach eurem Gespräch."
        />
        <div className="panel">
          <Empty
            title="Zuerst gemeinsam sprechen."
            text="Schliesse das Gespräch ab. Danach kannst du die Ergebnisse für HR aufbereiten."
            action={
              <Link href={`/fokus/${id}`} className="btn primary">
                Gespräch öffnen
                <ArrowRight size={15} />
              </Link>
            }
          />
        </div>
      </div>
    );
  if (!hr || !form)
    return (
      <div className="page-enter">
        <Link href={`/protokoll/${id}`} className="hr-back">
          <ArrowLeft size={15} />
          Zur Gesprächszusammenfassung
        </Link>
        <PageHeading
          eyebrow="VOM GESPRÄCH ZUR VERBINDLICHKEIT"
          title="Ein klares Protokoll für HR."
          description="Bereite die wesentlichen Ergebnisse gezielt auf – ohne private Notizen."
        />
        <div className="hr-create panel">
          <span className="hr-create-icon">
            <FileCheck2 size={32} />
          </span>
          <h2>Was offiziell festgehalten wird, entscheidest du.</h2>
          <p>
            Ein separater Entwurf mit Stammdaten, Ergebnissen und Zielen. Keine
            Gesprächsnotiz wird automatisch übernommen. Mitarbeitende prüfen den
            Entwurf, bevor du eine unveränderliche Version finalisierst.
          </p>
          <div className="hr-create-steps">
            <span>1. Aufbereiten</span>
            <ArrowRight size={14} />
            <span>2. Prüfen lassen</span>
            <ArrowRight size={14} />
            <span>3. Für HR finalisieren</span>
          </div>
          <Button
            disabled={hrBusy}
            onClick={() => void runHr({ type: "create", conversationId: id })}
          >
            <Plus size={16} />
            HR-Protokoll erstellen
          </Button>
          <small>
            Der PDF-Download sendet nichts an HR. Die Übergabe dokumentierst du
            separat.
          </small>
        </div>
      </div>
    );
  const version = selectedVersion
    ? hr.versions.find(v => v.version === selectedVersion)
    : undefined;
  const canEdit =
    !c.archivedAt &&
    !version &&
    (hr.status === "draft" || hr.status === "changes_requested");
  const dirty = JSON.stringify(form) !== JSON.stringify(hr.draft);
  const missing = hrMissingFields(form);
  const latest = latestHrVersion(hr);
  const handedOver =
    version && hr.handovers.find(h => h.version === version.version);
  const sharedNotes = c.notes.filter(n => n.visibility === "shared");
  const setField = (key: keyof HrContent, value: string) =>
    setForm(previous => (previous ? { ...previous, [key]: value } : previous));
  const setTopicText = (topicId: string, text: string) =>
    setForm(previous =>
      previous
        ? {
            ...previous,
            topics: syncHrTopics(c?.agenda || [], previous.topics).map(t =>
              t.id === topicId ? { ...t, text } : t
            ),
          }
        : previous
    );
  const adoptOwnView = (topicId: string, view: string) =>
    setForm(previous =>
      previous
        ? {
            ...previous,
            topics: syncHrTopics(c?.agenda || [], previous.topics).map(t =>
              t.id === topicId
                ? {
                    ...t,
                    text: [t.text.trim(), view].filter(Boolean).join("\n\n"),
                  }
                : t
            ),
          }
        : previous
    );
  const withEditorLock = async (work: () => Promise<boolean>) => {
    if (editorLock.current) return false;
    editorLock.current = true;
    setEditorBusy(true);
    try {
      return await work();
    } finally {
      editorLock.current = false;
      setEditorBusy(false);
    }
  };
  const persistDraft = async () => {
    const ok = await runHr({
      type: "save",
      conversationId: id,
      content: normalized(form),
    });
    if (ok) toast.success("HR-Entwurf gespeichert");
    return ok;
  };
  const saveDraft = () => withEditorLock(persistDraft);
  const requestReview = () =>
    withEditorLock(async () => {
      if (missing.length) {
        toast.error(`Bitte ergänzen: ${missing.join(", ")}`);
        setTab("edit");
        return false;
      }
      if (dirty && !(await persistDraft())) return false;
      const ok = await runHr({ type: "requestReview", conversationId: id });
      if (ok) {
        toast.success("Entwurf wurde zur Mitarbeitendenprüfung freigegeben");
        setTab("preview");
      }
      return ok;
    });
  const openHandover = (target: HrVersion) => {
    setHandoverVersion(target.version);
    setActualHandover(false);
    setRecipient("");
    setReference("");
    setHandoverDate(new Date().toLocaleDateString("sv-SE"));
    setDialog("handover");
  };
  const pdf = async (snapshot: HrVersion | undefined = version) => {
    setPdfBusy(true);
    try {
      const { downloadHrPdf } = await import("./hrPdf");
      await downloadHrPdf(snapshot?.content || form, {
        version: snapshot,
        draft: !snapshot,
      });
      toast.success(
        snapshot
          ? `PDF der finalen Version ${snapshot.version} heruntergeladen`
          : "Entwurfs-PDF heruntergeladen – nicht zur HR-Abgabe"
      );
    } catch {
      toast.error("PDF konnte nicht erstellt werden. Bitte erneut versuchen.");
    } finally {
      setPdfBusy(false);
    }
  };
  const importNotes = () => {
    const text = sharedNotes
      .filter(n => selectedNotes.includes(n.id))
      .map(n => n.text)
      .join("\n\n");
    if (text && importTarget.startsWith("topic:")) {
      adoptOwnView(importTarget.slice(6), text);
      toast.success("Ausgewählte geteilte Notizen übernommen");
    } else if (text) {
      setForm(previous =>
        previous
          ? {
              ...previous,
              [importTarget]: [
                String(previous[importTarget as keyof HrContent] || ""),
                text,
              ]
                .filter(Boolean)
                .join("\n\n"),
            }
          : previous
      );
      toast.success("Ausgewählte geteilte Notizen übernommen");
    }
    setDialog(null);
    setSelectedNotes([]);
  };
  const importActions = () => {
    const actions = importableHrActions(w, c, form.goals);
    const goals = actions
      .slice(0, Math.max(0, 30 - form.goals.length))
      .map(a => ({
        id: a.id,
        title: a.title,
        successCriteria: "",
        owner: a.owner,
        due: a.due,
        support: a.support ?? "",
      }));
    setForm({ ...form, goals: [...form.goals, ...goals] });
    toast.success(
      goals.length
        ? `${goals.length} Vereinbarung(en) übernommen. Bitte Erfolgskriterien ergänzen.`
        : "Keine neuen offenen Massnahmen zum Übernehmen."
    );
  };
  const status = hr.required
    ? hrStatusLabel[hr.status]
    : "Nicht für HR erforderlich";
  return (
    <div className="hr-page page-enter">
      <div className="hr-heading-row">
        <Link href={`/protokoll/${id}`} className="hr-back">
          <ArrowLeft size={15} />
          Gesprächszusammenfassung
        </Link>
        <span className="hr-private">
          <LockKeyhole size={12} />
          Private Notizen ausgeschlossen
        </span>
      </div>
      <PageHeading
        eyebrow="OFFIZIELLES GESPRÄCHSPROTOKOLL"
        title="Ein klarer Abschluss. Ein nächster Schritt."
        description={`${p.name} · ${c.type} · ${formatDate(c.date, { day: "numeric", month: "long", year: "numeric" })}`}
        action={
          <Badge tone={hr.required ? hrStatusTone[hr.status] : "neutral"}>
            {status}
          </Badge>
        }
      />
      {c.archivedAt && (
        <div className="collab-archive-notice">
          Dieses Gespräch ist archiviert. Die finale Historie bleibt lesbar;
          aktive Mitarbeitendenzugriffe sind gesperrt.
        </div>
      )}
      <div className="hr-flow">
        <div className="complete">
          <span>
            <Check size={12} />
          </span>
          Gespräch
        </div>
        <div
          className={
            ["draft", "changes_requested"].includes(hr.status)
              ? "active"
              : "complete"
          }
        >
          <span>2</span>Protokoll
        </div>
        <div
          className={
            hr.status === "review"
              ? "active"
              : ["reviewed", "finalized", "submitted"].includes(hr.status)
                ? "complete"
                : ""
          }
        >
          <span>3</span>Prüfung
        </div>
        <div
          className={
            hr.status === "finalized"
              ? "active"
              : hr.status === "submitted"
                ? "complete"
                : ""
          }
        >
          <span>4</span>Finalisierung
        </div>
        <div className={hr.status === "submitted" ? "complete" : ""}>
          <span>5</span>HR-Übergabe
        </div>
      </div>
      <div className="hr-layout">
        <div className="hr-main">
          {hr.status === "changes_requested" && hr.review && (
            <div className="hr-review-feedback">
              <MessageSquare size={18} />
              <div>
                <strong>{p.name} wünscht Anpassungen</strong>
                <p>{hr.review.changeRequest}</p>
                {hr.review.statement && (
                  <p>Stellungnahme: {hr.review.statement}</p>
                )}
              </div>
            </div>
          )}
          {!hr.required && (
            <div className="info-box">
              Dieses Gespräch ist nicht für eine HR-Abgabe vorgesehen. Die
              gemeinsame Gesprächszusammenfassung bleibt verfügbar.
            </div>
          )}
          {hr.correctionReason && !version && (
            <div className="hr-correction-banner">
              <History size={16} />
              <span>
                Korrektur zu Version {latest?.version}: {hr.correctionReason}.
                Frühere Versionen bleiben unverändert.
              </span>
            </div>
          )}
          <div className="hr-document-toolbar">
            <div className="tab-group">
              <button
                className={tab === "edit" ? "active" : ""}
                disabled={!canEdit}
                onClick={() => setTab("edit")}
              >
                <Pencil size={13} />
                Bearbeiten
              </button>
              <button
                className={tab === "preview" ? "active" : ""}
                onClick={() => setTab("preview")}
              >
                <FileText size={13} />
                {version ? `Version ${version.version}` : "Vorschau"}
              </button>
            </div>
            <span>
              {version
                ? "Unveränderliche finale Version"
                : dirty
                  ? "Ungespeicherte Änderungen"
                  : `Entwurf ${hr.draftRevision}`}
            </span>
          </div>
          {tab === "preview" || !canEdit ? (
            <HrDocument content={form} version={version} review={hr.review} />
          ) : (
            <form
              className="hr-editor"
              noValidate
              onSubmit={event => {
                event.preventDefault();
                void saveDraft();
              }}
            >
              <fieldset className="hr-editor-fields" disabled={hrBusy}>
                <section className="panel hr-edit-section">
                  <div className="hr-edit-section-title">
                    <span className="round-icon sage">
                      <Building2 size={18} />
                    </span>
                    <div>
                      <h2>Ein klarer Rahmen</h2>
                      <p>
                        Die Stammdaten erscheinen im offiziellen HR-Dokument.
                      </p>
                    </div>
                    <span className="hr-required-label">* Pflichtfelder</span>
                  </div>
                  <div className="hr-editor-grid">
                    {[
                      ["companyName", "Unternehmen *"],
                      ["employeeName", "Mitarbeitende Person *"],
                      ["employeeNumber", "Personalnummer *"],
                      ["department", "Abteilung *"],
                      ["role", "Funktion *"],
                      ["managerName", "Vorgesetzte Person *"],
                    ].map(([key, label]) => (
                      <label className="field" key={key}>
                        {label}
                        <input
                          maxLength={200}
                          required
                          value={form[key as keyof HrContent] as string}
                          onChange={e =>
                            setField(key as keyof HrContent, e.target.value)
                          }
                          placeholder={
                            key === "companyName" ? "z. B. Muster AG" : ""
                          }
                        />
                      </label>
                    ))}
                    <label className="field">
                      Gesprächsdatum *
                      <input
                        type="date"
                        required
                        value={form.conversationDate}
                        onChange={e =>
                          setField("conversationDate", e.target.value)
                        }
                      />
                    </label>
                    <label className="field">
                      Gesprächsart
                      <input readOnly value={form.conversationType} />
                    </label>
                    <label className="field">
                      Beurteilungszeitraum von *
                      <input
                        type="date"
                        required
                        value={form.periodStart}
                        onChange={e => setField("periodStart", e.target.value)}
                      />
                    </label>
                    <label className="field">
                      Beurteilungszeitraum bis *
                      <input
                        type="date"
                        required
                        value={form.periodEnd}
                        min={form.periodStart}
                        onChange={e => setField("periodEnd", e.target.value)}
                      />
                    </label>
                  </div>
                </section>
                <section className="panel hr-edit-section">
                  <div className="hr-edit-section-title">
                    <span className="round-icon blue">
                      <MessageSquare size={18} />
                    </span>
                    <div>
                      <h2>Die wesentlichen Ergebnisse</h2>
                      <p>
                        Offizielle Zusammenfassung – nicht jede Gesprächsnotiz.
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      onClick={() => setDialog("import")}
                    >
                      <Plus size={13} />
                      Notizen übernehmen
                    </Button>
                  </div>
                  <div className="hr-editor-results">
                    <div className="field hr-topic">
                      <label htmlFor="hr-opening">Einstieg</label>
                      <textarea
                        id="hr-opening"
                        maxLength={OPENING_MAX_LENGTH}
                        rows={3}
                        value={form.opening ?? ""}
                        onChange={e => setField("opening", e.target.value)}
                        placeholder="Wie das Gespräch eröffnet wurde"
                      />
                      {c.opening?.trim() &&
                        c.opening.trim() !== (form.opening ?? "").trim() && (
                          <div className="hr-topic-own">
                            <span>
                              <LockKeyhole size={11} /> Einstieg aus deiner
                              Vorbereitung
                            </span>
                            <p>{c.opening.trim()}</p>
                            <button
                              type="button"
                              onClick={() =>
                                setField("opening", c.opening!.trim())
                              }
                            >
                              In Protokoll übernehmen
                            </button>
                          </div>
                        )}
                    </div>
                    {topics.map(topic => {
                      const item = c.agenda.find(a => a.id === topic.id);
                      const mag = item
                        ? findMagTopic(item.topic, magCustom)
                        : undefined;
                      const view =
                        item && !mag?.employeeOnly
                          ? [
                              item.managerRating
                                ? `Meine Einschätzung: ${MAG_SCALE[item.managerRating - 1]}`
                                : "",
                              item.managerNote?.trim() || "",
                            ]
                              .filter(Boolean)
                              .join("\n")
                          : "";
                      return (
                        <div className="field hr-topic" key={topic.id}>
                          <label htmlFor={`hr-topic-${topic.id}`}>
                            {mag ? `${mag.number}. ` : ""}
                            {topic.title}
                            {item?.author === "employee" && (
                              <em> · von Mitarbeitenden eingebracht</em>
                            )}
                            {!item && <em> · nicht mehr in der Agenda</em>}
                          </label>
                          {!mag?.employeeOnly && topic.employeeText && (
                            <div className="hr-topic-employee">
                              <span>
                                <Users size={11} /> Bemerkung von{" "}
                                {form.employeeName ||
                                  "der mitarbeitenden Person"}{" "}
                                · von der Person geteilt, im Protokoll für alle
                                sichtbar
                              </span>
                              <p>{topic.employeeText}</p>
                            </div>
                          )}
                          {mag?.employeeOnly && (
                            <div className="hr-topic-employee">
                              <span>
                                <Users size={11} /> Rückmeldung von{" "}
                                {form.employeeName ||
                                  "der mitarbeitenden Person"}{" "}
                                · im Protokoll für alle sichtbar
                              </span>
                              <p>
                                {topic.employeeText ||
                                  "Keine Rückmeldung erfasst."}
                              </p>
                            </div>
                          )}
                          <textarea
                            id={`hr-topic-${topic.id}`}
                            maxLength={10000}
                            rows={3}
                            value={topic.text}
                            onChange={e =>
                              setTopicText(topic.id, e.target.value)
                            }
                            placeholder={
                              mag?.employeeOnly
                                ? "Optional: Was wurde zu dieser Rückmeldung besprochen oder vereinbart?"
                                : "Ergebnis, Vereinbarung oder Einschätzung zu diesem Punkt"
                            }
                          />
                          {view && (
                            <div className="hr-topic-own">
                              <span>
                                <LockKeyhole size={11} /> Nur für dich sichtbar,
                                nicht Teil des Protokolls
                              </span>
                              <p>{view}</p>
                              <button
                                type="button"
                                onClick={() => adoptOwnView(topic.id, view)}
                              >
                                In Protokoll übernehmen
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {topics.length === 0 && (
                      <label className="field">
                        {summarySection[1]}
                        {" *"}
                        <textarea
                          maxLength={10000}
                          required
                          rows={5}
                          value={form.summary}
                          onChange={e => setField("summary", e.target.value)}
                          placeholder={summarySection[2]}
                        />
                      </label>
                    )}
                    {topics.length > 0 && (
                      <label className="field">
                        Gesamtfazit
                        <textarea
                          maxLength={10000}
                          rows={3}
                          value={form.summary}
                          onChange={e => setField("summary", e.target.value)}
                          placeholder="Optional: Was bleibt insgesamt als Ergebnis?"
                        />
                      </label>
                    )}
                    <details
                      className="hr-more"
                      open={extraSections.some(([k]) => String(form[k]).trim())}
                    >
                      <summary>Weitere Rubriken</summary>
                      {extraSections.map(([key, label, placeholder]) => (
                        <label className="field" key={key}>
                          {label}
                          <textarea
                            maxLength={10000}
                            rows={3}
                            value={form[key] as string}
                            onChange={e => setField(key, e.target.value)}
                            placeholder={placeholder}
                          />
                        </label>
                      ))}
                    </details>
                  </div>
                </section>
                <section className="panel hr-edit-section">
                  <div className="hr-edit-section-title">
                    <span className="round-icon purple">
                      <Flag size={18} />
                    </span>
                    <div>
                      <h2>Ziele & Vereinbarungen</h2>
                      <p>Konkret, überprüfbar und mit einem Termin.</p>
                    </div>
                    <Button variant="secondary" onClick={importActions}>
                      Massnahmen übernehmen
                    </Button>
                  </div>
                  <div className="hr-editor-goals">
                    {form.goals.map((g, index) => (
                      <div className="hr-edit-goal" key={g.id}>
                        <div className="hr-goal-title">
                          <span>ZIEL {index + 1}</span>
                          <button
                            className="icon-button"
                            type="button"
                            aria-label={`Ziel ${index + 1} entfernen`}
                            onClick={() =>
                              setForm({
                                ...form,
                                goals: form.goals.filter(
                                  goal => goal.id !== g.id
                                ),
                              })
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <label className="field">
                          Ziel / Vereinbarung *
                          <input
                            required
                            maxLength={500}
                            value={g.title}
                            onChange={e =>
                              setForm({
                                ...form,
                                goals: form.goals.map(goal =>
                                  goal.id === g.id
                                    ? { ...goal, title: e.target.value }
                                    : goal
                                ),
                              })
                            }
                          />
                        </label>
                        <label className="field">
                          Woran erkennen wir den Erfolg? *
                          <textarea
                            required
                            maxLength={2000}
                            rows={2}
                            value={g.successCriteria}
                            onChange={e =>
                              setForm({
                                ...form,
                                goals: form.goals.map(goal =>
                                  goal.id === g.id
                                    ? {
                                        ...goal,
                                        successCriteria: e.target.value,
                                      }
                                    : goal
                                ),
                              })
                            }
                            placeholder="z. B. Dokumentation veröffentlicht und vom Team geprüft"
                          />
                        </label>
                        <div className="form-row">
                          <label className="field">
                            Verantwortlich
                            <select
                              value={g.owner}
                              onChange={e =>
                                setForm({
                                  ...form,
                                  goals: form.goals.map(goal =>
                                    goal.id === g.id
                                      ? {
                                          ...goal,
                                          owner: e.target.value as
                                            | "employee"
                                            | "manager",
                                        }
                                      : goal
                                  ),
                                })
                              }
                            >
                              <option value="employee">
                                {form.employeeName}
                              </option>
                              <option value="manager">
                                {form.managerName || "Vorgesetzte Person"}
                              </option>
                            </select>
                          </label>
                          <label className="field">
                            Fällig am *
                            <input
                              required
                              type="date"
                              value={g.due}
                              onChange={e =>
                                setForm({
                                  ...form,
                                  goals: form.goals.map(goal =>
                                    goal.id === g.id
                                      ? { ...goal, due: e.target.value }
                                      : goal
                                  ),
                                })
                              }
                            />
                          </label>
                        </div>
                        <label className="field">
                          Benötigte Unterstützung
                          <textarea
                            maxLength={2000}
                            rows={2}
                            value={g.support}
                            onChange={e =>
                              setForm({
                                ...form,
                                goals: form.goals.map(goal =>
                                  goal.id === g.id
                                    ? { ...goal, support: e.target.value }
                                    : goal
                                ),
                              })
                            }
                            placeholder="Zeit, Weiterbildung, Ressourcen …"
                          />
                        </label>
                      </div>
                    ))}
                    {form.goals.length === 0 && (
                      <div className="hr-inline-empty">
                        <Flag size={21} />
                        <p>
                          Keine zusätzlichen Ziele festgehalten. Füge bei Bedarf
                          eine konkrete Vereinbarung hinzu.
                        </p>
                      </div>
                    )}
                    <Button
                      variant="secondary"
                      disabled={form.goals.length >= 30}
                      onClick={() =>
                        setForm({
                          ...form,
                          goals: [
                            ...form.goals,
                            {
                              id: uid(),
                              title: "",
                              successCriteria: "",
                              owner: "employee",
                              due: "",
                              support: "",
                            },
                          ],
                        })
                      }
                    >
                      <Plus size={15} />
                      Ziel hinzufügen
                    </Button>
                  </div>
                </section>
                <section className="panel hr-edit-section">
                  <div className="hr-edit-section-title">
                    <span className="round-icon amber">
                      <Users size={18} />
                    </span>
                    <div>
                      <h2>Raum für die andere Perspektive</h2>
                      <p>Stellungnahme oder abweichende Sichtweise.</p>
                    </div>
                  </div>
                  <label className="field hr-statement-field">
                    Bereits gemeinsam festgehaltene Stellungnahme
                    <textarea
                      maxLength={10000}
                      rows={4}
                      value={form.employeeStatement}
                      onChange={e =>
                        setField("employeeStatement", e.target.value)
                      }
                      placeholder="Mitarbeitende können bei der Prüfung eine eigene Stellungnahme ergänzen."
                    />
                  </label>
                </section>
                <div className="hr-editor-save">
                  <span>
                    <LockKeyhole size={13} />
                    Private Notizen werden nicht übernommen.
                  </span>
                  <Button type="submit" disabled={hrBusy || !dirty}>
                    <Check size={15} />
                    Entwurf speichern
                  </Button>
                </div>
              </fieldset>
            </form>
          )}
        </div>
        <aside className="hr-sidebar">
          <section className="panel hr-next-step">
            <span className={`round-icon ${hrStatusTone[hr.status]}`}>
              <FileCheck2 size={20} />
            </span>
            <h3>
              {hr.status === "draft" || hr.status === "changes_requested"
                ? "Bereit für die gemeinsame Prüfung?"
                : hr.status === "review"
                  ? "Die andere Perspektive zählt."
                  : hr.status === "reviewed"
                    ? "Geprüft. Bereit zum Abschluss."
                    : hr.status === "finalized"
                      ? "Jetzt an HR übergeben."
                      : "Die Übergabe ist dokumentiert."}
            </h3>
            <p>
              {hr.status === "draft" || hr.status === "changes_requested"
                ? "Prüfe die Ergebnisse und gib den vollständigen Entwurf für Mitarbeitende frei."
                : hr.status === "review"
                  ? "Teile den persönlichen Link. Mitarbeitende können lesen, eine Stellungnahme abgeben oder Änderungen vorschlagen."
                  : hr.status === "reviewed"
                    ? "Die Prüfung ist dokumentiert. Finalisiere eine unveränderliche Version für HR."
                    : hr.status === "finalized"
                      ? "Lade die finale PDF herunter und gib sie über euren HR-Kanal ab. Dokumentiere die Übergabe danach separat."
                      : "Die abgegebene Version bleibt unverändert. Korrekturen benötigen eine neue Prüfung und Version."}
            </p>
            {(hr.status === "draft" || hr.status === "changes_requested") && (
              <>
                <Button
                  disabled={hrBusy || !hr.required}
                  onClick={() => void requestReview()}
                >
                  <Send size={14} />
                  Zur Prüfung freigeben
                </Button>
                {missing.length > 0 && (
                  <div className="hr-missing">
                    <AlertCircle size={13} />
                    <span>Noch offen: {missing.join(", ")}</span>
                  </div>
                )}
              </>
            )}
            {hr.status === "review" && (
              <>
                <Button
                  disabled={hrBusy}
                  onClick={() => void shareConversation(id)}
                >
                  <Share2Icon /> Prüflink teilen
                </Button>
                <Button
                  variant="ghost"
                  disabled={hrBusy}
                  onClick={() =>
                    void runHr({ type: "reopen", conversationId: id })
                  }
                >
                  Zur Bearbeitung zurücknehmen
                </Button>
              </>
            )}
            {hr.status === "reviewed" && (
              <>
                <div className="hr-reviewed-note">
                  <Check size={13} />
                  {hr.review?.outcome === "disagreed"
                    ? "Gelesen – abweichende Sicht festgehalten"
                    : "Gelesen / besprochen"}
                </div>
                <Button disabled={hrBusy} onClick={() => setDialog("finalize")}>
                  <ShieldCheck size={15} />
                  Version finalisieren
                </Button>
                <Button
                  variant="ghost"
                  onClick={() =>
                    void runHr({ type: "reopen", conversationId: id })
                  }
                >
                  Entwurf nochmals bearbeiten
                </Button>
              </>
            )}
            {(hr.status === "finalized" || hr.status === "submitted") && (
              <>
                <Button disabled={pdfBusy} onClick={() => void pdf(latest)}>
                  <Download size={15} />
                  Finale PDF · Version {latest?.version}
                </Button>
                {hr.status === "finalized" && (
                  <Button
                    variant="secondary"
                    disabled={hrBusy}
                    onClick={() => latest && openHandover(latest)}
                  >
                    <Check size={15} />
                    HR-Übergabe dokumentieren
                  </Button>
                )}
                <Button
                  variant="ghost"
                  onClick={() => {
                    setReason("");
                    setDialog("correct");
                  }}
                >
                  <Pencil size={13} />
                  Neue Korrekturversion
                </Button>
              </>
            )}
            <div className="hr-step-disclaimer">
              Keine automatische Übermittlung. Ein Download gilt nicht als
              Übergabe.
            </div>
          </section>
          {(version || latest) && (
            <HrDelivery
              conversationId={id}
              version={(version || latest)!}
              archived={!!c.archivedAt}
            />
          )}
          <section className="panel hr-export-card">
            <h3>
              <Download size={15} />
              Dokument herunterladen
            </h3>
            <p>
              {version
                ? `Version ${version.version}: exakt der finalisierte Stand.`
                : "Entwurfs-PDF zur Durchsicht. Noch nicht für die HR-Abgabe."}
            </p>
            <Button
              variant="secondary"
              disabled={pdfBusy}
              onClick={() => void pdf()}
            >
              <Download size={14} />
              {pdfBusy
                ? "PDF wird erstellt …"
                : version
                  ? `PDF · Version ${version.version}`
                  : "Entwurfs-PDF"}
            </Button>
            {version && !handedOver && (
              <Button
                variant="secondary"
                disabled={hrBusy}
                onClick={() => openHandover(version)}
              >
                <Check size={14} />
                Übergabe · Version {version.version} dokumentieren
              </Button>
            )}
            {version && handedOver && (
              <div className="hr-handover-receipt">
                <Check size={13} />
                <div>
                  <strong>Übergabe dokumentiert</strong>
                  <p>
                    {handedOver.recipient} ·{" "}
                    {formatDate(handedOver.handedOverAt)}
                    <br />
                    {channelLabel(handedOver.channel)}
                    {handedOver.reference ? ` · ${handedOver.reference}` : ""}
                  </p>
                </div>
              </div>
            )}
          </section>
          {hr.versions.length > 0 && (
            <section className="panel hr-versions">
              <h3>
                <History size={15} />
                Versionsverlauf
              </h3>
              {hr.versions
                .slice()
                .reverse()
                .map(v => (
                  <button
                    className={selectedVersion === v.version ? "active" : ""}
                    key={v.version}
                    onClick={() => {
                      setSelectedVersion(v.version);
                      setTab("preview");
                    }}
                  >
                    <span>
                      <strong>Version {v.version}</strong>
                      <small>
                        {formatDate(v.finalizedAt)} · {v.finalizedBy}
                      </small>
                    </span>
                    <Badge
                      tone={
                        hr.handovers.some(h => h.version === v.version)
                          ? "sage"
                          : "purple"
                      }
                    >
                      {hr.handovers.some(h => h.version === v.version)
                        ? "Übergeben"
                        : "Final"}
                    </Badge>
                  </button>
                ))}
              {!["finalized", "submitted"].includes(hr.status) && (
                <button
                  onClick={() => {
                    setSelectedVersion(null);
                    setTab(
                      ["draft", "changes_requested"].includes(hr.status)
                        ? "edit"
                        : "preview"
                    );
                  }}
                >
                  <span>
                    <strong>Aktueller Korrekturentwurf</strong>
                    <small>
                      Version {(latest?.version || 0) + 1} in Vorbereitung
                    </small>
                  </span>
                  <Pencil size={13} />
                </button>
              )}
            </section>
          )}
          {hr.versions.length === 0 && (
            <section className="panel hr-required-card">
              <label>
                <input
                  type="checkbox"
                  checked={hr.required}
                  disabled={hrBusy || hr.status !== "draft"}
                  onChange={e =>
                    void runHr({
                      type: "setRequired",
                      conversationId: id,
                      required: e.target.checked,
                    })
                  }
                />
                <strong>Für HR erforderlich</strong>
              </label>
              <p>
                Nicht jeder Weekly-Austausch gehört ins Personaldossier. Die
                Gesprächszusammenfassung bleibt in jedem Fall erhalten.
              </p>
            </section>
          )}
          <div className="hr-sidebar-note">
            <LockKeyhole size={14} />
            <p>
              Geteilte Gesprächsinhalte, private Führungsnotizen und offizielles
              HR-Protokoll bleiben getrennte Ebenen.
            </p>
          </div>
        </aside>
      </div>
      <Modal
        open={dialog === "finalize"}
        onClose={() => setDialog(null)}
        title={`Version ${(latest?.version || 0) + 1} verbindlich finalisieren?`}
        description="Der geprüfte Inhalt wird als unveränderliche Version gespeichert. Spätere Korrekturen erzeugen eine neue Version und benötigen erneut eine Mitarbeitendenprüfung."
      >
        <div className="info-box">
          <ShieldCheck size={17} />
          <span>
            Die Bestätigung dokumentiert gelesen/besprochen – nicht automatisch
            Einverständnis. Es wird nichts an HR gesendet.
          </span>
        </div>
        <div className="modal-actions">
          <Button variant="secondary" onClick={() => setDialog(null)}>
            Abbrechen
          </Button>
          <Button
            disabled={hrBusy}
            onClick={async () => {
              if (await runHr({ type: "finalize", conversationId: id })) {
                setDialog(null);
                toast.success(
                  "Finale Version gespeichert. Die PDF ist bereit."
                );
              }
            }}
          >
            Finalisieren
            <Check size={15} />
          </Button>
        </div>
      </Modal>
      <Modal
        open={dialog === "correct"}
        onClose={() => setDialog(null)}
        title="Eine Korrektur. Eine neue Version."
        description="Die abgegebene Version bleibt unverändert. Beschreibe, warum ein neuer Entwurf benötigt wird."
      >
        <label className="field">
          Korrekturgrund *
          <textarea
            maxLength={2000}
            rows={4}
            value={reason}
            onChange={e => setReason(e.target.value)}
            placeholder="Was muss korrigiert oder ergänzt werden?"
          />
        </label>
        <div className="modal-actions">
          <Button variant="secondary" onClick={() => setDialog(null)}>
            Abbrechen
          </Button>
          <Button
            disabled={!reason.trim() || hrBusy}
            onClick={async () => {
              if (
                await runHr({
                  type: "correct",
                  conversationId: id,
                  reason: reason.trim(),
                })
              ) {
                setDialog(null);
                toast.success("Neuer Korrekturentwurf erstellt");
              }
            }}
          >
            Korrekturentwurf erstellen
          </Button>
        </div>
      </Modal>
      <Modal
        open={dialog === "handover"}
        onClose={() => setDialog(null)}
        title="Übergabe an HR dokumentieren"
        description={`Dokumentiere die tatsächlich erfolgte Übergabe der finalen Version ${handoverVersion}. Diese Funktion versendet keine Unterlagen.`}
      >
        <div className="dialog-form">
          <label className="field">
            Empfänger / HR-Stelle *
            <input
              maxLength={200}
              value={recipient}
              onChange={e => setRecipient(e.target.value)}
              placeholder="z. B. Personalabteilung / Anna Meier"
            />
          </label>
          <div className="form-row">
            <label className="field">
              Übergeben am *
              <input
                type="date"
                max={new Date().toLocaleDateString("sv-SE")}
                value={handoverDate}
                onChange={e => setHandoverDate(e.target.value)}
              />
            </label>
            <label className="field">
              Übergabekanal *
              <select
                value={channel}
                onChange={e =>
                  setChannel(e.target.value as HrHandover["channel"])
                }
              >
                {["hr_system", "email", "paper", "other"].map(ch => (
                  <option key={ch} value={ch}>
                    {channelLabel(ch as HrHandover["channel"])}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            Referenz <span className="optional">optional</span>
            <input
              maxLength={500}
              value={reference}
              onChange={e => setReference(e.target.value)}
              placeholder="Dossier, Ticketnummer oder Ablageort"
            />
          </label>
          <label className="hr-actual-handover">
            <input
              type="checkbox"
              checked={actualHandover}
              onChange={e => setActualHandover(e.target.checked)}
            />
            <span>
              Ich habe die finale PDF der Version {handoverVersion} tatsächlich
              an die genannte HR-Stelle übergeben.
            </span>
          </label>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setDialog(null)}>
              Abbrechen
            </Button>
            <Button
              disabled={
                !recipient.trim() ||
                !actualHandover ||
                !handoverDate ||
                !handoverVersion ||
                hrBusy
              }
              onClick={async () => {
                if (
                  handoverVersion &&
                  (await runHr({
                    type: "handover",
                    conversationId: id,
                    version: handoverVersion,
                    recipient: recipient.trim(),
                    handedOverAt: handoverDate,
                    channel,
                    reference: reference.trim(),
                  }))
                ) {
                  setDialog(null);
                  toast.success(
                    "Die tatsächliche HR-Übergabe ist dokumentiert"
                  );
                }
              }}
            >
              <Check size={15} />
              Übergabe festhalten
            </Button>
          </div>
        </div>
      </Modal>
      <Modal
        open={dialog === "import"}
        onClose={() => setDialog(null)}
        title="Gezielt übernehmen. Nicht alles teilen."
        description="Wähle ausschliesslich die geteilten Notizen aus, die im offiziellen HR-Protokoll erscheinen sollen."
      >
        <div className="dialog-form">
          <label className="field">
            Übernehmen in
            <select
              value={importTarget}
              onChange={e => setImportTarget(e.target.value)}
            >
              <option value="summary">Gesamtfazit</option>
              {topics.map(t => (
                <option key={t.id} value={`topic:${t.id}`}>
                  {t.title}
                </option>
              ))}
            </select>
          </label>
          <div className="hr-import-list">
            {sharedNotes.map(note => (
              <label key={note.id}>
                <input
                  type="checkbox"
                  checked={selectedNotes.includes(note.id)}
                  onChange={e =>
                    setSelectedNotes(
                      e.target.checked
                        ? [...selectedNotes, note.id]
                        : selectedNotes.filter(n => n !== note.id)
                    )
                  }
                />
                <div>
                  <span className="tag-chip">#{note.tag}</span>
                  <p>{note.text}</p>
                </div>
              </label>
            ))}
            {sharedNotes.length === 0 && (
              <Empty
                title="Keine geteilten Notizen vorhanden"
                text="Private Notizen werden hier bewusst nicht angeboten."
              />
            )}
          </div>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setDialog(null)}>
              Abbrechen
            </Button>
            <Button disabled={!selectedNotes.length} onClick={importNotes}>
              Auswahl übernehmen
              <Plus size={15} />
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
function Share2Icon() {
  return <Send size={14} />;
}
export function channelLabel(channel: HrHandover["channel"]) {
  return {
    email: "E-Mail",
    hr_system: "HR-System",
    paper: "Papier / persönlich",
    other: "Anderer Kanal",
  }[channel];
}
