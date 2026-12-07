import { useEffect, useRef, useState } from "react";
import { Link } from "wouter";
import {
  Building2,
  Check,
  ImagePlus,
  ShieldCheck,
  Bell,
  Users,
  ArrowRight,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { companySettings, type CompanySettings } from "@shared/collaboration";
import type { ConversationType } from "@shared/teamraum";
import { useApp } from "./store";
import { Button, PageHeading } from "./ui";
import "./collaboration.css";

async function readLogo(file: File): Promise<string> {
  if (
    !["image/png", "image/jpeg"].includes(file.type) ||
    file.size > 8 * 1024 * 1024
  )
    throw new Error("Bitte eine PNG- oder JPEG-Datei bis 8 MB wählen.");
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () =>
        reject(new Error("Die Bilddatei konnte nicht gelesen werden."));
      img.src = url;
    });
    const scale = Math.min(1, 700 / image.width, 240 / image.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Bildverarbeitung nicht verfügbar.");
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    let data = canvas.toDataURL("image/png");
    if (data.length > 340000) data = canvas.toDataURL("image/jpeg", 0.85);
    if (data.length > 350000)
      throw new Error("Bitte ein einfacheres oder kleineres Logo wählen.");
    return data;
  } finally {
    URL.revokeObjectURL(url);
  }
}
export default function CompanyPage() {
  const { workspace: w, setWorkspace, saveStatus } = useApp();
  const [form, setForm] = useState<CompanySettings>(() =>
      structuredClone(companySettings(w))
    ),
    [logoBusy, setLogoBusy] = useState(false),
    [dirty, setDirty] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!dirty) setForm(structuredClone(companySettings(w)));
  }, [w.company, dirty]);
  const change = (patch: Partial<CompanySettings>) => {
    setForm(f => ({ ...f, ...patch }));
    setDirty(true);
  };
  const save = () => {
    if (!form.name.trim()) {
      toast.error("Bitte den Unternehmensnamen ergänzen.");
      return;
    }
    if (
      !Number.isInteger(form.retentionMonths) ||
      !Number.isInteger(form.reminders.leadDays) ||
      !Number.isInteger(form.reminders.reviewDays) ||
      form.retentionMonths < 12 ||
      form.retentionMonths > 120 ||
      form.reminders.leadDays < 0 ||
      form.reminders.leadDays > 30 ||
      form.reminders.reviewDays < 1 ||
      form.reminders.reviewDays > 30
    ) {
      toast.error("Bitte die angegebenen Fristgrenzen beachten.");
      return;
    }
    setWorkspace(current => ({
      ...current,
      company: {
        ...form,
        name: form.name.trim(),
        defaultDepartment: form.defaultDepartment.trim(),
      },
    }));
    setDirty(false);
    toast.success(
      "Firmenvorgaben übernommen. Sie gelten für neue HR-Entwürfe."
    );
  };
  return (
    <div className="collab-page page-enter">
      <PageHeading
        eyebrow="EINMAL KLÄREN. GEMEINSAM NUTZEN."
        title="Firma & Regeln"
        description="Ein einheitlicher Rahmen, ohne eure Gespräche einzuengen."
        action={
          <Button disabled={!dirty || logoBusy} onClick={save}>
            <Check size={15} />
            Vorgaben speichern
          </Button>
        }
      />
      <div className="collab-company-layout">
        <main>
          <section className="panel collab-section">
            <div className="collab-section-heading">
              <Building2 size={21} />
              <div>
                <h2>Euer Unternehmen</h2>
                <p>
                  Stammdaten werden in neue offizielle HR-Entwürfe übernommen.
                </p>
              </div>
            </div>
            <div className="form-row">
              <label className="field">
                Unternehmensname *
                <input
                  maxLength={200}
                  value={form.name}
                  onChange={e => change({ name: e.target.value })}
                  placeholder="z. B. Muster AG"
                />
              </label>
              <label className="field">
                Standardabteilung
                <input
                  maxLength={200}
                  value={form.defaultDepartment}
                  onChange={e => change({ defaultDepartment: e.target.value })}
                  placeholder="Wird verwendet, wenn im Profil nichts steht"
                />
              </label>
            </div>
            <div className="collab-logo-row">
              {form.logoDataUrl ? (
                <img src={form.logoDataUrl} alt="Firmenlogo" />
              ) : (
                <span className="collab-logo-placeholder">
                  <Building2 size={28} />
                </span>
              )}
              <div>
                <strong>Firmenlogo im HR-Protokoll</strong>
                <p>
                  PNG oder JPEG. Das Logo wird verkleinert und im Dokument
                  eingebettet, nicht extern nachgeladen.
                </p>
                <input
                  ref={file}
                  type="file"
                  accept="image/png,image/jpeg"
                  hidden
                  onChange={async e => {
                    const selected = e.target.files?.[0];
                    if (!selected) return;
                    setLogoBusy(true);
                    try {
                      change({ logoDataUrl: await readLogo(selected) });
                    } catch (error) {
                      toast.error(
                        error instanceof Error
                          ? error.message
                          : "Logo konnte nicht geladen werden."
                      );
                    } finally {
                      setLogoBusy(false);
                      e.target.value = "";
                    }
                  }}
                />
                <Button
                  variant="secondary"
                  disabled={logoBusy}
                  onClick={() => file.current?.click()}
                >
                  <ImagePlus size={14} />
                  {logoBusy ? "Logo wird vorbereitet …" : "Logo auswählen"}
                </Button>
                {form.logoDataUrl && (
                  <Button
                    variant="ghost"
                    onClick={() => change({ logoDataUrl: "" })}
                  >
                    <Trash2 size={13} />
                    Entfernen
                  </Button>
                )}
              </div>
            </div>
          </section>
          <section className="panel collab-section">
            <div className="collab-section-heading">
              <ShieldCheck size={21} />
              <div>
                <h2>Wann ist ein HR-Protokoll vorgesehen?</h2>
                <p>
                  Die Voreinstellung gilt für neue Entwürfe. Finale Versionen
                  werden niemals nachträglich verändert.
                </p>
              </div>
            </div>
            <div className="collab-rule-list">
              {(Object.keys(form.hrRequired) as ConversationType[]).map(
                type => (
                  <label key={type}>
                    <span>
                      <strong>{type}</strong>
                      <small>
                        {form.hrRequired[type]
                          ? "HR-Protokoll standardmässig vorgesehen"
                          : "Nur bei Bedarf für HR aufbereiten"}
                      </small>
                    </span>
                    <input
                      type="checkbox"
                      checked={form.hrRequired[type]}
                      onChange={e =>
                        change({
                          hrRequired: {
                            ...form.hrRequired,
                            [type]: e.target.checked,
                          },
                        })
                      }
                    />
                  </label>
                )
              )}
            </div>
            <Link href="/vorlagen" className="collab-text-link">
              Gesprächsinhalte und Vorlagen anpassen
              <ArrowRight size={14} />
            </Link>
          </section>
          <section className="panel collab-section">
            <div className="collab-section-heading">
              <Bell size={21} />
              <div>
                <h2>Zur richtigen Zeit erinnern</h2>
                <p>
                  In-App-Hinweise aus euren gespeicherten Terminen und
                  Bearbeitungsständen.
                </p>
              </div>
            </div>
            <label className="collab-check">
              <input
                type="checkbox"
                checked={form.reminders.enabled}
                onChange={e =>
                  change({
                    reminders: { ...form.reminders, enabled: e.target.checked },
                  })
                }
              />
              Fälligkeitshinweise und Erinnerungen anzeigen
            </label>
            <div className="form-row">
              <label className="field">
                Vorlauf für Termine / Ziele (0–30 Tage)
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={form.reminders.leadDays}
                  onChange={e =>
                    change({
                      reminders: {
                        ...form.reminders,
                        leadDays: Number(e.target.value),
                      },
                    })
                  }
                />
              </label>
              <label className="field">
                Prüffrist nach Freigabe (1–30 Tage)
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={form.reminders.reviewDays}
                  onChange={e =>
                    change({
                      reminders: {
                        ...form.reminders,
                        reviewDays: Number(e.target.value),
                      },
                    })
                  }
                />
              </label>
            </div>
            <p className="collab-muted">
              Die Ansicht «Nächste Schritte» bleibt verfügbar. Keine E-Mails und
              keine Push-Nachrichten werden automatisch versendet.
            </p>
          </section>
          <section className="panel collab-section">
            <div className="collab-section-heading">
              <Users size={21} />
              <div>
                <h2>Personalstammdaten</h2>
                <p>
                  Personalnummer und Abteilung vervollständigen den Rahmen im
                  nächsten HR-Entwurf.
                </p>
              </div>
            </div>
            <div className="collab-person-fields">
              {w.people.map(p => (
                <div key={p.id}>
                  <strong>
                    {p.name}
                    <small>{p.role}</small>
                  </strong>
                  <label className="field">
                    Personalnummer
                    <input
                      maxLength={200}
                      value={p.employeeNumber || ""}
                      onChange={e =>
                        setWorkspace(current => ({
                          ...current,
                          people: current.people.map(person =>
                            person.id === p.id
                              ? { ...person, employeeNumber: e.target.value }
                              : person
                          ),
                        }))
                      }
                    />
                  </label>
                  <label className="field">
                    Abteilung
                    <input
                      maxLength={200}
                      value={p.department || ""}
                      onChange={e =>
                        setWorkspace(current => ({
                          ...current,
                          people: current.people.map(person =>
                            person.id === p.id
                              ? { ...person, department: e.target.value }
                              : person
                          ),
                        }))
                      }
                    />
                  </label>
                </div>
              ))}
            </div>
            <small className="collab-muted">
              Personalstammdaten werden direkt gespeichert · {saveStatus}
            </small>
          </section>
        </main>
        <aside>
          <section className="panel collab-section">
            <ShieldCheck size={23} />
            <h3>Aufbewahrung bewusst festlegen</h3>
            <p>
              Eine betriebliche Frist ist keine automatische rechtliche Freigabe
              zur Löschung.
            </p>
            <label className="field">
              Prüfung nach (12–120 Monaten)
              <input
                type="number"
                min={12}
                max={120}
                value={form.retentionMonths}
                onChange={e =>
                  change({ retentionMonths: Number(e.target.value) })
                }
              />
            </label>
            <p className="collab-muted">
              Voreinstellung: 60 Monate. Bitte mit HR und euren
              Datenschutzvorgaben abstimmen. Nichts wird automatisch gelöscht.
            </p>
            <Link href="/datenschutz" className="btn secondary">
              Aufbewahrung & Zugriffsprotokoll
              <ArrowRight size={14} />
            </Link>
          </section>
          <section className="collab-aside-note">
            <strong>Klare Grenzen schaffen Vertrauen.</strong>
            <p>
              Firmenregeln ändern weder private Notizen noch bereits
              finalisierte Protokolle. Mitarbeitenden- und HR-Zugänge werden
              separat freigegeben.
            </p>
            <Link href="/zugriffe">
              Zugriffe verwalten
              <ArrowRight size={14} />
            </Link>
          </section>
        </aside>
      </div>
    </div>
  );
}
