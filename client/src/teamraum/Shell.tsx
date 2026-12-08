import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import {
  ArrowDownToLine,
  ArrowRight,
  Bell,
  Check,
  ChevronDown,
  CircleHelp,
  Command,
  FileText,
  LayoutDashboard,
  LockKeyhole,
  LogIn,
  Menu,
  MessageSquare,
  MoreHorizontal,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Users,
  X,
  CheckCheck,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { nextSteps, requiresHr } from "@shared/reminders";
import { companySettings } from "@shared/collaboration";
import "./collaboration.css";
import { startLogin } from "@/const";
import { useApp } from "./store";
import { Avatar, Badge, Button, Modal, PageHeading } from "./ui";
const navigation = [
  { href: "/", label: "Team-Cockpit", icon: LayoutDashboard },
  { href: "/naechste-schritte", label: "Nächste Schritte", icon: Bell },
  { href: "/gespraeche", label: "Gespräche", icon: MessageSquare },
  { href: "/massnahmen", label: "Massnahmen", icon: CheckCheck },
  { href: "/vorlagen", label: "Vorlagen", icon: FileText },
  { href: "/verlauf", label: "Gesprächsverlauf", icon: ClockIcon },
  { href: "/hr-protokolle", label: "HR-Protokolle", icon: ShieldCheck },
  { href: "/firma", label: "Firma & Regeln", icon: SlidersHorizontal },
  { href: "/zugriffe", label: "Zugriffe verwalten", icon: Users },
  { href: "/datenschutz", label: "Datenschutz & Verlauf", icon: LockKeyhole },
];
function ClockIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 11a9 9 0 1 1 2 7M3 4v7h7M12 7v5l3 2" />
    </svg>
  );
}
export default function Shell({ children }: { children: ReactNode }) {
  const {
    workspace: w,
    auth,
    isDemo,
    setDemo,
    saveStatus,
    syncError,
    serverChanged,
    submissions,
    hrBusy,
    reloadWorkspace,
    loading,
  } = useApp();
  const [location, navigate] = useLocation();
  const [mobile, setMobile] = useState(false),
    [searchOpen, setSearchOpen] = useState(false),
    [query, setQuery] = useState(""),
    [notifications, setNotifications] = useState(false),
    [help, setHelp] = useState(false),
    [reloadOpen, setReloadOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const hrPending = w.conversations.filter(
    c =>
      c.status === "completed" &&
      !c.archivedAt &&
      requiresHr(w, c) &&
      c.hr?.status !== "submitted"
  ).length;
  const reminders = companySettings(w).reminders.enabled
    ? nextSteps(w, submissions)
    : [];
  const archivedIds = new Set(
    w.conversations.filter(c => c.archivedAt).map(c => c.id)
  );
  const overdue = w.actions.filter(
    a =>
      !a.done &&
      !archivedIds.has(a.conversationId) &&
      a.due < new Date().toLocaleDateString("sv-SE")
  );
  useEffect(() => {
    setMobile(false);
  }, [location]);
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
      if (e.key === "Escape") {
        setMobile(false);
        setNotifications(false);
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  const active = navigation.find(n =>
    n.href === "/" ? location === "/" : location.startsWith(n.href)
  );
  return (
    <div
      className={`app-shell ${location.startsWith("/fokus/") ? "shell-focus" : ""}`}
    >
      {mobile && (
        <button
          className="sidebar-scrim"
          aria-label="Menü schliessen"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className={`sidebar ${mobile ? "mobile-open" : ""}`}>
        <Link href="/" className="brand">
          <img src="/logo.svg" alt="" />
          <span>
            teamraum<span className="brand-dot">.</span>
          </span>
        </Link>
        <button
          className="workspace-switch"
          onClick={() => navigate("/einstellungen")}
        >
          <span className="workspace-avatar">
            S<span />
          </span>
          <div>
            <strong>Dein Arbeitsbereich</strong>
            <span>People & Development</span>
          </div>
          <ChevronDown size={14} />
        </button>
        <div className="nav-label">DEIN ÜBERBLICK</div>
        <nav>
          {navigation.map(n => (
            <Link
              key={n.href}
              href={n.href}
              className={`nav-item ${active?.href === n.href ? "active" : ""}`}
            >
              <n.icon size={18} />
              <span>{n.label}</span>
              {n.href === "/massnahmen" && overdue.length > 0 && (
                <span className="nav-count">{overdue.length}</span>
              )}
              {n.href === "/hr-protokolle" && hrPending > 0 && (
                <span className="nav-count">{hrPending}</span>
              )}
              {active?.href === n.href && <span className="nav-active-dot" />}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="collab-role-links">
            <Link href="/mein-bereich">Mein Bereich</Link>
            <Link href="/hr-eingang">HR-Eingang</Link>
          </div>
          <div className="sidebar-note">
            <span className="sidebar-note-mark">
              <MessageSquare size={20} />
              <span className="note-spark">+</span>
            </span>
            <strong>
              Gute Führung beginnt
              <br />
              mit einem Gespräch.
            </strong>
            <p>Wir schaffen Raum dafür.</p>
            <button onClick={() => setHelp(true)}>
              Teamraum kennenlernen
              <ArrowRight size={13} />
            </button>
          </div>
          <Link
            href="/einstellungen"
            className={`nav-item ${location === "/einstellungen" ? "active" : ""}`}
          >
            <Settings2 size={18} />
            Einstellungen
          </Link>
          <button className="nav-item" onClick={() => setHelp(true)}>
            <CircleHelp size={18} />
            Hilfe & Tastenkürzel
          </button>
          <div className="sidebar-profile">
            <span className="profile-avatar">
              {isDemo
                ? "SG"
                : auth.user?.name
                    ?.split(" ")
                    .map(s => s[0])
                    .slice(0, 2)
                    .join("") || "DU"}
            </span>
            <div>
              <strong>
                {isDemo ? "Stibe Gross" : auth.user?.name || "Dein Profil"}
              </strong>
              <span>Vorgesetzte Person</span>
            </div>
            <button
              className="icon-button"
              aria-label="Profileinstellungen"
              onClick={() => navigate("/einstellungen")}
            >
              <MoreHorizontal size={18} />
            </button>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="icon-button mobile-menu"
              aria-label="Navigation öffnen"
              onClick={() => setMobile(true)}
            >
              <Menu size={22} />
            </button>
            <span className="breadcrumb-root">Arbeitsbereich</span>
            <span className="breadcrumb-slash">/</span>
            <strong>
              {active?.label ||
                (location.startsWith("/team/")
                  ? "Teammitglied"
                  : location === "/einstellungen"
                    ? "Einstellungen"
                    : location.startsWith("/protokoll/")
                      ? "Protokoll"
                      : "Gesprächsraum")}
            </strong>
          </div>
          <div className="topbar-actions">
            <span className="live-save">
              <span className={syncError ? "error-dot" : "tiny-dot sage"} />
              {saveStatus}
            </span>
            {!isDemo && auth.user && (
              <button
                className="icon-button"
                aria-label="Aktuellen Serverstand laden"
                title="Änderungen von Mitarbeitenden laden"
                disabled={loading || hrBusy}
                onClick={() => setReloadOpen(true)}
              >
                <RefreshCw size={17} />
              </button>
            )}
            <button
              className="topbar-search"
              onClick={() => setSearchOpen(true)}
              aria-label="Suche öffnen"
            >
              <Search size={17} />
              <kbd>⌘ K</kbd>
            </button>
            <span className="topbar-divider" />
            <div className="notification-wrap">
              <button
                className="icon-button"
                aria-label="Benachrichtigungen"
                onClick={() => setNotifications(!notifications)}
              >
                <Bell size={19} />
                {reminders.length > 0 && <i className="notification-dot" />}
              </button>
              {notifications && (
                <div className="notification-popover">
                  <h3>Im Blick behalten</h3>
                  <Link
                    href="/naechste-schritte"
                    className="collab-text-link"
                    onClick={() => setNotifications(false)}
                  >
                    {reminders.length} nächste Schritte ansehen
                    <ArrowRight size={13} />
                  </Link>
                  {reminders.length === 0 ? (
                    <p>Keine aktuellen In-App-Erinnerungen.</p>
                  ) : (
                    reminders.slice(0, 5).map(a => (
                      <button
                        key={a.id}
                        onClick={() => {
                          setNotifications(false);
                          navigate(a.href);
                        }}
                      >
                        <span className="tiny-dot amber" />
                        <div>
                          <strong>{a.title}</strong>
                          <small>
                            {a.personName} ·{" "}
                            {a.who === "manager"
                              ? "Du bist am Zug"
                              : a.who === "hr"
                                ? "HR ist am Zug"
                                : "Mitarbeitende sind am Zug"}
                          </small>
                        </div>
                        <ArrowRight size={13} />
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
            <button
              className="topbar-profile"
              onClick={() => navigate("/einstellungen")}
              aria-label="Profil öffnen"
            >
              {isDemo
                ? "SG"
                : auth.user?.name
                    ?.split(" ")
                    .map(s => s[0])
                    .slice(0, 2)
                    .join("") || "DU"}
            </button>
          </div>
        </header>
        <div className="mode-banner">
          {isDemo ? (
            <>
              <span>
                <span className="demo-dot" />
                <strong>Dein Raum zum Ausprobieren.</strong>
                <span className="banner-extra">
                  Fiktives Team, echte Möglichkeiten. Änderungen bleiben in
                  diesem Browser.
                </span>
              </span>
              <button onClick={() => setDemo(false)}>
                {auth.user
                  ? "Zum Arbeitsbereich"
                  : "Anmelden & eigenen Raum öffnen"}
                <ArrowRight size={13} />
              </button>
            </>
          ) : (
            <>
              <span>
                <ShieldCheck size={13} />
                <strong>Dein persönlicher Arbeitsbereich.</strong>
                <span className="banner-extra">
                  Gespräche und Notizen werden geschützt gespeichert.
                </span>
              </span>
              <button onClick={() => setDemo(true)}>
                Demo ansehen
                <ArrowRight size={13} />
              </button>
            </>
          )}
        </div>
        {serverChanged && !syncError && (
          <div className="collab-sync-update" role="status">
            <RefreshCw size={16} />
            <p>
              Es gibt neue Mitarbeitenden- oder Gesprächsänderungen. Deine
              lokalen Eingaben bleiben unberührt, bis du den Serverstand
              übernimmst.
            </p>
            <Button
              variant="secondary"
              disabled={loading || hrBusy}
              onClick={() => setReloadOpen(true)}
            >
              Änderungen übernehmen
            </Button>
          </div>
        )}
        {syncError && (
          <div className="sync-error">
            <AlertTriangle size={16} />
            <p>{syncError}</p>
            <Button variant="secondary" onClick={() => setReloadOpen(true)}>
              Serverstand neu laden
            </Button>
          </div>
        )}
        <main className="main-content">
          {loading ? (
            <div className="app-loading">
              <div className="loading-orbit" />
              <h2>Ein Moment für deinen Überblick.</h2>
              <p>Dein Arbeitsbereich wird geladen.</p>
            </div>
          ) : !isDemo && !auth.user ? (
            <div className="panel login-required">
              <LockKeyhole size={35} />
              <h1>Dein Gesprächsraum bleibt privat.</h1>
              <p>
                Melde dich an, um deinen persönlichen Arbeitsbereich zu öffnen.
              </p>
              <Button onClick={startLogin}>
                Mit Microsoft anmelden
                <LogIn size={16} />
              </Button>
              <Button variant="ghost" onClick={() => setDemo(true)}>
                Demo ausprobieren
              </Button>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
      <Modal
        open={reloadOpen}
        onClose={() => setReloadOpen(false)}
        title="Aktuellen Serverstand übernehmen?"
        description="Noch nicht gespeicherte Änderungen in diesem Fenster werden ersetzt. Sichere wichtige Inhalte vorher. Der Export in den Einstellungen enthält keine privaten Notizen."
      >
        <div className="modal-actions">
          <Button variant="secondary" onClick={() => setReloadOpen(false)}>
            Abbrechen
          </Button>
          <Button
            onClick={() => {
              setReloadOpen(false);
              void reloadWorkspace();
            }}
          >
            Serverstand übernehmen
          </Button>
        </div>
      </Modal>
      <Modal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        title="Was möchtest du finden?"
        description="Suche nach Teammitgliedern, Gesprächen oder Massnahmen."
      >
        <label className="search-input global-search">
          <Search size={18} />
          <input
            autoFocus
            ref={searchRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Name, Thema oder nächster Schritt …"
          />
        </label>
        <div className="global-results">
          {(query
            ? w.people.filter(p =>
                `${p.name} ${p.role}`
                  .toLowerCase()
                  .includes(query.toLowerCase())
              )
            : w.people.slice(0, 4)
          ).map(p => (
            <button
              key={p.id}
              onClick={() => {
                navigate(`/team/${p.id}`);
                setSearchOpen(false);
              }}
            >
              <Avatar person={p} />
              <div>
                <strong>{p.name}</strong>
                <small>{p.role}</small>
              </div>
              <ArrowRight size={15} />
            </button>
          ))}
          {query &&
            w.actions
              .filter(a => a.title.toLowerCase().includes(query.toLowerCase()))
              .slice(0, 5)
              .map(a => (
                <button
                  key={a.id}
                  onClick={() => {
                    navigate(`/team/${a.personId}`);
                    setSearchOpen(false);
                  }}
                >
                  <span className="round-icon purple">
                    <CheckCheck size={17} />
                  </span>
                  <div>
                    <strong>{a.title}</strong>
                    <small>
                      Massnahme ·{" "}
                      {w.people.find(p => p.id === a.personId)?.name}
                    </small>
                  </div>
                  <ArrowRight size={15} />
                </button>
              ))}
          {query &&
            !w.people.some(p =>
              `${p.name} ${p.role}`.toLowerCase().includes(query.toLowerCase())
            ) &&
            !w.actions.some(a =>
              a.title.toLowerCase().includes(query.toLowerCase())
            ) && (
              <p className="muted padding-20">Keine passenden Ergebnisse.</p>
            )}
        </div>
      </Modal>
      <Modal
        open={help}
        onClose={() => setHelp(false)}
        title="Mehr Raum. Weniger Klicks."
        description="So begleitet dich Teamraum durch gute Gespräche."
      >
        <div className="help-content">
          <h3>1. Gemeinsam vorbereiten</h3>
          <p>
            Du planst den Termin und wählst eine Vorlage. Über den freigegebenen
            Kontozugang oder einen persönlichen Freigabelink können
            Mitarbeitende eigene Themen ergänzen – ohne Selbstbuchung.
          </p>
          <h3>2. Im Gespräch präsent bleiben</h3>
          <p>
            Die Fokus-Ansicht bündelt Agenda, Notizen und nächste Schritte.
            Markiere private Gedanken mit «Nur für mich».
          </p>
          <h3>3. Gemeinsam dranbleiben</h3>
          <p>
            Das Protokoll enthält nur geteilte Inhalte. Mitarbeitende können es
            prüfen und eigene Ziele aktualisieren. Finale offizielle Versionen
            übergibst du ausdrücklich an den geschützten HR-Eingang. Unter
            «Nächste Schritte» siehst du, wer gerade am Zug ist.
          </p>
          <div className="keyboard-help">
            <span>Suche öffnen</span>
            <kbd>⌘ / Ctrl + K</kbd>
            <span>Thema hinzufügen</span>
            <kbd>Enter</kbd>
            <span>Notiz speichern</span>
            <kbd>⌘ / Ctrl + Enter</kbd>
            <span>Dialog schliessen</span>
            <kbd>Esc</kbd>
          </div>
        </div>
      </Modal>
    </div>
  );
}
export function SettingsPage() {
  const {
    auth,
    isDemo,
    setDemo,
    resetDemo,
    workspace: w,
    saveStatus,
  } = useApp();
  const [reset, setReset] = useState(false);
  const exportData = () => {
    const data = {
      ...w,
      conversations: w.conversations.map(c => ({
        ...c,
        notes: c.notes.filter(n => n.visibility === "shared"),
      })),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "teamraum-arbeitsbereich.json";
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Arbeitsbereich exportiert – ohne private Notizen");
  };
  return (
    <div className="page-enter settings-page">
      <PageHeading
        eyebrow="DEIN GESPRÄCHSRAUM"
        title="Einstellungen"
        description="Ein klarer Rahmen für vertrauliche Gespräche."
      />
      <section className="panel settings-card">
        <h2>Dein Arbeitsbereich</h2>
        <div className="settings-row">
          <div>
            <strong>
              {isDemo ? "Demo-Arbeitsbereich" : "Persönlicher Arbeitsbereich"}
            </strong>
            <p>
              {isDemo
                ? "Fiktive Beispieldaten. Speicherung nur in diesem Browser."
                : `${auth.user?.name || "Angemeldet"} · ${saveStatus}`}
            </p>
          </div>
          <Badge tone={isDemo ? "amber" : "sage"}>
            {isDemo ? "Demo" : "Geschützt"}
          </Badge>
        </div>
        <div className="settings-buttons">
          <Button onClick={() => setDemo(!isDemo)}>
            {isDemo
              ? auth.user
                ? "Meinen Arbeitsbereich öffnen"
                : "Sicher anmelden"
              : "Demo ansehen"}
            <ArrowRight size={15} />
          </Button>
          {auth.user && (
            <Button
              variant="secondary"
              onClick={() => {
                void auth.logout().then(() => setDemo(true));
              }}
            >
              Abmelden
            </Button>
          )}
        </div>
      </section>
      <section className="panel settings-card">
        <h2>
          <ShieldCheck size={20} />
          Vertraulichkeit & Berechtigungen
        </h2>
        <div className="privacy-rows">
          <div>
            <Users size={18} />
            <div>
              <strong>Gemeinsam sichtbar</strong>
              <p>
                Agenda, geteilte Notizen, Protokoll und gemeinsame Massnahmen.
                Nur über ausdrücklich freigegebene Mitarbeitendenkonten oder den
                persönlichen Freigabelink des jeweiligen Gesprächs erreichbar.
                HR sieht ausschliesslich übergebene finale offizielle
                Protokolle.
              </p>
            </div>
          </div>
          <div>
            <LockKeyhole size={18} />
            <div>
              <strong>Nur für dich</strong>
              <p>
                Private Notizen werden nie in Freigabelinks,
                Gesprächsprotokollen oder Datenexporten ausgeliefert. Sie
                bleiben ausschliesslich in deinem persönlichen Arbeitsbereich.
              </p>
            </div>
          </div>
          <div>
            <CalendarIcon />
            <div>
              <strong>Du behältst die Terminplanung</strong>
              <p>
                Nur du kannst Gespräche anlegen, terminieren und verschieben.
                Mitarbeitende können Themen beitragen, aber keine Termine
                buchen.
              </p>
            </div>
          </div>
        </div>
        <div className="info-box">
          Keine automatische E-Mail-/Push-Zustellung oder Kalenderintegration.
          Erinnerungen erscheinen in der App. Kontoeinladungen werden manuell
          geteilt und sind 7 Tage gültig; neue persönliche Gesprächslinks
          ebenso. Bestehende Links behalten ihre ursprüngliche Frist. Vor dem
          Einsatz mit echten HR-Daten sind Datenschutz-, Aufbewahrungs- und
          Organisationsvorgaben zu prüfen.
        </div>
      </section>
      <section className="panel settings-card">
        <h2>Daten & Demo</h2>
        <div className="settings-row">
          <div>
            <strong>Geteilte Inhalte exportieren</strong>
            <p>
              {isDemo
                ? "Beispieldaten als JSON herunterladen."
                : "Exportiert den Arbeitsbereich als JSON. Private Notizen bleiben ausgeschlossen."}
            </p>
          </div>
          <Button variant="secondary" onClick={exportData}>
            <ArrowDownToLine size={15} />
            Exportieren
          </Button>
        </div>
        {isDemo && (
          <div className="settings-row">
            <div>
              <strong>Demo zurücksetzen</strong>
              <p>
                Stellt die fiktiven Beispieldaten wieder her. Eigene
                Demo-Änderungen werden entfernt.
              </p>
            </div>
            <Button variant="secondary" onClick={() => setReset(true)}>
              Zurücksetzen
            </Button>
          </div>
        )}
      </section>
      <Modal
        open={reset}
        onClose={() => setReset(false)}
        title="Demo wirklich zurücksetzen?"
        description="Alle Änderungen an den lokalen Demo-Daten werden durch die Beispieldaten ersetzt. Dein angemeldeter Arbeitsbereich bleibt unverändert."
      >
        <div className="modal-actions">
          <Button variant="secondary" onClick={() => setReset(false)}>
            Abbrechen
          </Button>
          <Button
            onClick={() => {
              resetDemo();
              setReset(false);
            }}
          >
            Demo zurücksetzen
          </Button>
        </div>
      </Modal>
    </div>
  );
}
function CalendarIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
    >
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 2v6M16 2v6" />
    </svg>
  );
}
