import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import { Link, useLocation } from "wouter";
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronRight,
  Users,
  Clock3,
  Copy,
  FileCheck2,
  Inbox,
  KeyRound,
  LockKeyhole,
  LogIn,
  LogOut,
  MapPin,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sprout,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { startLogin } from "@/const";
import { trpc } from "@/lib/trpc";
import {
  formatDate,
  participantAccessLabels,
  type SharedConversation,
} from "@shared/teamraum";
import {
  introQuestionsOf,
  emptyEmployeeInput,
  isEmployeeOnlyTopic,
  isRatedTopic,
  findMagTopic,
  type EmployeeInput,
  employeeProgress,
} from "@shared/mag";
import { AssessmentPanel, PrivateHint } from "./MagAssessment";
import type { AccessRole, SubmissionStatus } from "@shared/collaboration";
import { useApp } from "./store";
import { Avatar, Badge, Button, Modal, PageHeading } from "./ui";
import HrDocument from "./HrDocument";
import PortalReview, { PortalPdfButton } from "./PortalReview";
import PortalGoals from "./PortalGoals";
import ParticipationCard from "./PortalParticipations";
import PortalTeamMeetings from "./PortalTeamMeetings";
import MeetingNotes from "./MeetingNotes";
import { MagCatalogProvider } from "./MagCatalog";
import "./hr.css";
import "./portal.css";

type Membership = {
  id: string;
  role: AccessRole;
  personName: string;
  companyName: string;
  status: "pending" | "active";
};
type Invitation = {
  id: string;
  role: AccessRole;
  personId?: string | null;
  personName: string;
  email: string;
  status: "invited" | "pending" | "active" | "revoked";
  applicantName?: string | null;
  applicantEmail?: string | null;
  createdAt: string;
  expiresAt: string;
};
const fullDate = (value: string) =>
  value && Number.isFinite(Date.parse(value))
    ? formatDate(value, { day: "numeric", month: "long", year: "numeric" })
    : "Datum offen";
const time = (value: string) =>
  value && Number.isFinite(Date.parse(value))
    ? formatDate(value, { hour: "2-digit", minute: "2-digit" })
    : "Zeit offen";
const accessLabels: Record<Invitation["status"], string> = {
  invited: "Eingeladen",
  pending: "Bestätigung ausstehend",
  active: "Aktiv",
  revoked: "Widerrufen",
};
const submissionLabels: Record<SubmissionStatus, string> = {
  pending: "Neu im Eingang",
  received: "Eingang bestätigt",
  needs_changes: "Korrektur angefordert",
};
const submissionTone = (status: SubmissionStatus) =>
  status === "received"
    ? "sage"
    : status === "needs_changes"
      ? "amber"
      : "blue";
const roleName = (role: AccessRole) => (role === "hr" ? "HR" : "Mitarbeitende");
// Portal query keys intentionally contain only server-approved inputs. Clear their
// cache before enabling a new account so a prior session never flashes on screen.
function usePortalAccount(auth: ReturnType<typeof useAuth>) {
  const client = useQueryClient();
  const userId = auth.user?.id ?? null;
  const [readyFor, setReadyFor] = useState<number | null | undefined>(
    undefined
  );
  useEffect(() => {
    if (auth.loading) return;
    client.removeQueries({ queryKey: getQueryKey(trpc.portal) });
    setReadyFor(userId);
  }, [client, userId, auth.loading]);
  return !auth.loading && readyFor === userId;
}

function login(invitation?: string) {
  try {
    if (invitation) sessionStorage.setItem("teamraum.invitation", invitation);
    startLogin();
  } catch (error) {
    toast.error(
      error instanceof Error
        ? error.message
        : "Die Anmeldung konnte nicht gestartet werden."
    );
  }
}

function PortalShell({
  children,
  auth,
  title,
  description,
  eyebrow,
}: {
  children: ReactNode;
  auth: ReturnType<typeof useAuth>;
  title: string;
  description: string;
  eyebrow: string;
}) {
  const [location] = useLocation();
  const landing = trpc.portal.landing.useQuery(undefined, {
    enabled: !!auth.user,
    retry: false,
  });
  const employeeOnly = !!landing.data?.employeeOnly;
  return (
    <div className="portal-page">
      <a href="#portal-main" className="portal-skip">
        Zum Inhalt
      </a>
      <header className="portal-topbar">
        <Link href={employeeOnly ? "/mein-bereich" : "/"} className="brand">
          <img
            className="brand-logo"
            src="/sonnenberg-logo.webp"
            alt="SONNENBERG"
          />
        </Link>
        <nav aria-label="Portalbereiche">
          {!employeeOnly && (
            <Link href="/" className={location === "/" ? "active" : ""}>
              Arbeitsbereich
            </Link>
          )}
          <Link
            href="/mein-bereich"
            aria-current={location === "/mein-bereich" ? "page" : undefined}
            className={location === "/mein-bereich" ? "active" : ""}
          >
            Mein Bereich
          </Link>
          <Link
            href="/hr-eingang"
            aria-current={location === "/hr-eingang" ? "page" : undefined}
            className={location === "/hr-eingang" ? "active" : ""}
          >
            HR-Eingang
          </Link>
        </nav>
        {auth.user && (
          <div className="portal-account">
            <span>
              <UserCheck size={15} />
              {auth.user.name || auth.user.email || "Angemeldetes Konto"}
            </span>
            <button
              type="button"
              className="icon-button"
              aria-label="Abmelden"
              title="Abmelden"
              disabled={auth.loading}
              onClick={() => {
                void auth
                  .logout()
                  .catch(error =>
                    toast.error(
                      error instanceof Error
                        ? error.message
                        : "Abmelden fehlgeschlagen."
                    )
                  );
              }}
            >
              <LogOut size={17} />
            </button>
          </div>
        )}
      </header>
      <main id="portal-main" className="portal-content">
        <div className="portal-intro">
          <div className="portal-intro-copy">
            <div className="eyebrow">{eyebrow}</div>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
          <div className="portal-intro-mark" aria-hidden="true">
            <Sprout size={43} strokeWidth={1.4} />
          </div>
        </div>
        {children}
      </main>
      <footer className="portal-footer">
        <span>
          <LockKeyhole size={13} />
          Nur für berechtigte Konten.
        </span>
        <span>Gute Gespräche. Gemeinsame Entwicklung.</span>
        <Link href="/datenschutz">Datenschutz</Link>
      </footer>
    </div>
  );
}

function PortalState({
  title,
  children,
  icon = "lock",
  action,
}: {
  title: string;
  children: ReactNode;
  icon?: "lock" | "loading" | "error" | "inbox" | "check";
  action?: ReactNode;
}) {
  const Icon =
    icon === "loading"
      ? RefreshCw
      : icon === "error"
        ? AlertCircle
        : icon === "inbox"
          ? Inbox
          : icon === "check"
            ? Check
            : LockKeyhole;
  return (
    <section
      className={`portal-card portal-state ${icon === "loading" ? "portal-loading" : ""}`}
      aria-busy={icon === "loading"}
    >
      <div className="portal-state-icon">
        <Icon size={27} strokeWidth={1.5} />
      </div>
      <h2>{title}</h2>
      <div className="portal-state-copy">{children}</div>
      {action && <div className="portal-state-actions">{action}</div>}
    </section>
  );
}
function LoginState({ invitation }: { invitation?: string }) {
  return (
    <PortalState title="Dein persönlicher Zugang.">
      <p>
        Melde dich mit deinem Microsoft-Geschäftskonto an. Sichtbar sind nur die
        Bereiche, die deiner Anmeldung ausdrücklich zugewiesen und freigegeben
        wurden.
      </p>
      <Button onClick={() => login(invitation)}>
        <LogIn size={16} />
        Mit Microsoft anmelden
        <ArrowRight size={15} />
      </Button>
    </PortalState>
  );
}
function AuthFailure({ auth }: { auth: ReturnType<typeof useAuth> }) {
  return (
    <PortalState
      title="Anmeldung konnte nicht geprüft werden."
      icon="error"
      action={
        <Button variant="secondary" onClick={() => void auth.refresh()}>
          Erneut versuchen
        </Button>
      }
    >
      <p>{auth.error?.message || "Bitte versuche es nochmals."}</p>
    </PortalState>
  );
}

export function InvitationPage({ token }: { token: string }) {
  const auth = useAuth();
  return (
    <InvitationAccount
      key={auth.user?.id ?? "guest"}
      token={token}
      auth={auth}
    />
  );
}

function InvitationAccount({
  token,
  auth,
}: {
  token: string;
  auth: ReturnType<typeof useAuth>;
}) {
  const utils = trpc.useUtils();
  const accept = trpc.portal.accept.useMutation({
    onSuccess: () => {
      try {
        sessionStorage.removeItem("teamraum.invitation");
      } catch {
        /* Storage can be blocked. */
      }
      void utils.portal.access.invalidate();
    },
  });
  return (
    <PortalShell
      auth={auth}
      eyebrow="PERSÖNLICHE EINLADUNG"
      title="Ein guter Austausch beginnt mit Vertrauen."
      description="Dein Zugang zu den Gesprächen und Dokumenten, die für dich bestimmt sind."
    >
      {auth.loading ? (
        <PortalState title="Anmeldung wird geprüft …" icon="loading">
          <p>Einen Moment bitte.</p>
        </PortalState>
      ) : auth.error && !auth.user ? (
        <AuthFailure auth={auth} />
      ) : !auth.user ? (
        <LoginState invitation={token} />
      ) : accept.isSuccess ? (
        <PortalState
          title="Deine Anfrage ist angekommen."
          icon="check"
          action={
            <>
              <Link href="/mein-bereich" className="btn primary">
                Mein Bereich
                <ArrowRight size={15} />
              </Link>
              <Link href="/hr-eingang" className="btn secondary">
                HR-Eingang
              </Link>
            </>
          }
        >
          <p>
            Die einladende Person muss dein angemeldetes Konto noch bestätigen.
            Bis zur Aktivierung erhältst du keinen Zugriff auf Gesprächs- oder
            Personaldaten.
          </p>
          <p>
            Nach der Bestätigung erscheint dein Zugang im passenden Bereich.
          </p>
        </PortalState>
      ) : (
        <section className="portal-card portal-invitation">
          <div className="portal-state-icon">
            <KeyRound size={28} strokeWidth={1.4} />
          </div>
          <div className="eyebrow">EINLADUNG ANNEHMEN</div>
          <h2>Mit deinem Konto verbinden.</h2>
          <p>
            Du bist als{" "}
            <strong>
              {auth.user.name || auth.user.email || "angemeldete Person"}
            </strong>
            {auth.user.email && auth.user.name ? ` (${auth.user.email})` : ""}{" "}
            angemeldet. Nimm die Einladung nur an, wenn sie für dich bestimmt
            ist.
          </p>
          <div className="portal-notice">
            <ShieldCheck size={20} />
            <p>
              Nach der Annahme prüft die einladende Person deinen Namen und
              deine Konto-E-Mail und aktiviert den Zugang. Eine Einladung allein
              gibt noch keine Daten frei.
            </p>
          </div>
          {accept.error && (
            <div className="portal-error" role="alert">
              <AlertCircle size={18} />
              <div>
                <strong>Die Einladung konnte nicht angenommen werden.</strong>
                <p>{accept.error.message}</p>
                <p>
                  Der Link kann abgelaufen, bereits verwendet oder widerrufen
                  sein. Nutze bei bestehendem Zugang deinen Bereich oder frage
                  nach einer neuen Einladung.
                </p>
              </div>
            </div>
          )}
          <Button
            disabled={!token || accept.isPending}
            onClick={() => accept.mutate({ token })}
          >
            <UserCheck size={16} />
            {accept.isPending ? "Wird angenommen …" : "Einladung annehmen"}
          </Button>
          <div className="portal-text-links">
            <Link href="/mein-bereich">
              Bereits verbunden? Zu meinem Bereich
              <ChevronRight size={14} />
            </Link>
            <Link href="/hr-eingang">
              Zum HR-Eingang
              <ChevronRight size={14} />
            </Link>
          </div>
        </section>
      )}
    </PortalShell>
  );
}

function MemberPortal({
  role,
  children,
}: {
  role: AccessRole;
  children: (membership: Membership) => ReactNode;
}) {
  const auth = useAuth();
  const accountReady = usePortalAccount(auth);
  const [selected, setSelected] = useState("");
  const access = trpc.portal.access.useQuery(undefined, {
    enabled: !!auth.user && accountReady,
    retry: false,
  });
  const memberships = (access.data?.memberships || []).filter(
    item => item.role === role
  );
  const active = memberships.filter(item => item.status === "active");
  const pending = memberships.filter(item => item.status === "pending");
  const membership = active.find(item => item.id === selected) || active[0];
  let content: ReactNode;
  if (auth.loading || (!!auth.user && !accountReady))
    content = (
      <PortalState title="Anmeldung wird geprüft …" icon="loading">
        <p>Einen Moment bitte.</p>
      </PortalState>
    );
  else if (auth.error && !auth.user) content = <AuthFailure auth={auth} />;
  else if (!auth.user) content = <LoginState />;
  else if (access.isLoading)
    content = (
      <PortalState title="Deine Zugänge werden geladen …" icon="loading">
        <p>Wir prüfen die freigegebenen Bereiche für dein Konto.</p>
      </PortalState>
    );
  else if (access.error)
    content = (
      <PortalState
        title="Zugänge konnten nicht geladen werden."
        icon="error"
        action={
          <Button variant="secondary" onClick={() => void access.refetch()}>
            <RefreshCw size={15} />
            Erneut versuchen
          </Button>
        }
      >
        <p>{access.error.message}</p>
      </PortalState>
    );
  else if (!membership)
    content = (
      <PortalState
        title={
          pending.length
            ? "Dein Zugang wartet auf Bestätigung."
            : "Noch kein Zugang in diesem Bereich."
        }
        icon={pending.length ? "loading" : "lock"}
        action={
          <Button
            variant="secondary"
            disabled={access.isFetching}
            onClick={() => void access.refetch()}
          >
            <RefreshCw size={15} />
            Status aktualisieren
          </Button>
        }
      >
        <p>
          {pending.length
            ? "Die einladende Person muss dein angemeldetes Konto noch bestätigen. Bis dahin werden keine Gesprächs- oder Personaldaten angezeigt."
            : `Für dieses Konto ist kein aktiver ${role === "hr" ? "HR-Zugang" : "Mitarbeitendenzugang"} vorhanden. Bitte frage deine vorgesetzte Person nach einer persönlichen Einladung.`}
        </p>
        {role === "hr" ? (
          <Link href="/mein-bereich" className="portal-inline-link">
            Zu meinem Mitarbeitendenbereich
            <ArrowRight size={14} />
          </Link>
        ) : (
          <Link href="/hr-eingang" className="portal-inline-link">
            Zum HR-Eingang
            <ArrowRight size={14} />
          </Link>
        )}
      </PortalState>
    );
  else
    content = (
      <>
        <div className="portal-membership-bar">
          <div>
            <ShieldCheck size={19} />
            <span>
              <strong>
                {membership.companyName || "Freigegebener Arbeitsbereich"}
              </strong>
              <small>
                {roleName(role)}
                {membership.personName ? ` · ${membership.personName}` : ""}
              </small>
            </span>
          </div>
          <label className="field">
            <span>
              {active.length > 1 ? "Arbeitsbereich wählen" : "Aktiver Zugang"}
            </span>
            <select
              aria-label="Aktiven freigegebenen Arbeitsbereich wählen"
              value={membership.id}
              onChange={event => setSelected(event.target.value)}
            >
              {active.map((item, index) => (
                <option key={item.id} value={item.id}>
                  {item.companyName || "Arbeitsbereich"}
                  {item.personName ? ` · ${item.personName}` : ""}
                  {active.length > 1 ? ` · Zugang ${index + 1}` : ""}
                </option>
              ))}
            </select>
          </label>
          <button
            className="icon-button"
            type="button"
            title="Zugänge aktualisieren"
            aria-label="Zugänge aktualisieren"
            disabled={access.isFetching}
            onClick={() => void access.refetch()}
          >
            <RefreshCw size={16} />
          </button>
        </div>
        {pending.length > 0 && (
          <p className="portal-inline-note">
            {pending.length} weitere{" "}
            {pending.length === 1 ? "Einladung wartet" : "Einladungen warten"}{" "}
            noch auf Bestätigung.
          </p>
        )}
        <div key={membership.id}>{children(membership)}</div>
      </>
    );
  return (
    <PortalShell
      auth={auth}
      eyebrow={
        role === "hr" ? "PERSONAL & VERTRAUEN" : "DEINE PERSPEKTIVE ZÄHLT"
      }
      title={
        role === "hr"
          ? "Ein klarer Eingang. Verbindliche Protokolle."
          : "Deine Gespräche. Deine Entwicklung."
      }
      description={
        role === "hr"
          ? "Nur finalisierte, ausdrücklich an HR übergebene Fassungen – ohne interne Gesprächsnotizen."
          : "Bringe deine Themen ein, prüfe eure Vereinbarungen und halte deine nächsten Schritte fest."
      }
    >
      {content}
    </PortalShell>
  );
}

export function EmployeePortalPage() {
  return (
    <MemberPortal role="employee">
      {membership => <EmployeeWorkspace membership={membership} />}
    </MemberPortal>
  );
}
function EmployeeWorkspace({ membership }: { membership: Membership }) {
  const utils = trpc.useUtils();
  const [selected, setSelected] = useState("");
  const [tab, setTab] = useState<
    "gespraeche" | "massnahmen" | "teammeetings" | "verlauf"
  >("gespraeche");
  // Unsaved self-assessments are kept here, so switching conversations does not lose them.
  const [drafts, setDrafts] = useState<Record<string, EmployeeInput>>({});
  const query = trpc.portal.employee.useQuery(
    { membershipId: membership.id },
    { retry: false }
  );
  const inputs = trpc.portal.employeeInputs.useQuery(
    { membershipId: membership.id },
    { retry: false }
  );
  const [partDrafts, setPartDrafts] = useState<
    Record<string, Record<string, string>>
  >({});
  const partInputs = trpc.portal.participantInputs.useQuery(
    { membershipId: membership.id },
    {
      retry: false,
      enabled: !!query.data?.participations?.some(x => x.access === "write"),
    }
  );
  const refresh = () => {
    void utils.portal.employee.invalidate({ membershipId: membership.id });
  };
  const hasDrafts =
    Object.keys(drafts).length > 0 || Object.keys(partDrafts).length > 0;
  useEffect(() => {
    if (!hasDrafts) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasDrafts]);
  if (query.isLoading)
    return (
      <PortalState title="Deine Gespräche werden geladen …" icon="loading">
        <p>Wir laden nur die für dich freigegebenen Inhalte.</p>
      </PortalState>
    );
  if (query.error || !query.data)
    return (
      <PortalState
        title="Dieser Zugang ist gerade nicht verfügbar."
        icon="error"
        action={
          <Button
            variant="secondary"
            onClick={() => {
              void query.refetch();
              void utils.portal.access.invalidate();
            }}
          >
            Erneut prüfen
          </Button>
        }
      >
        <p>
          {query.error?.message ||
            "Die Gespräche konnten nicht geladen werden."}
        </p>
      </PortalState>
    );
  const data = query.data;
  // Own conversations and conversations the person only attends share one list.
  type Entry =
    | { kind: "own"; id: string; date: string; own: SharedConversation }
    | {
        kind: "part";
        id: string;
        date: string;
        part: (typeof data.participations)[number];
      };
  const entries: Entry[] = [
    ...data.conversations.map(
      (own): Entry => ({
        kind: "own",
        id: own.conversation.id,
        date: own.conversation.date,
        own,
      })
    ),
    ...data.participations.map(
      (part): Entry => ({
        kind: "part",
        id: part.conversationId,
        date: part.date,
        part,
      })
    ),
  ];
  const isDone = (entry: Entry) =>
    (entry.kind === "own"
      ? entry.own.conversation.status
      : entry.part.status) === "completed";
  const upcoming = entries
    .filter(entry => !isDone(entry))
    .sort((a, b) => a.date.localeCompare(b.date));
  const completed = entries
    .filter(isDone)
    .sort((a, b) => b.date.localeCompare(a.date));
  const list = tab === "verlauf" ? completed : upcoming;
  const current = list.find(entry => entry.id === selected) || list[0];
  const teamMeetings = (
    <PortalTeamMeetings
      meetings={data.teamMeetings}
      membershipId={membership.id}
      refresh={refresh}
    />
  );
  // Goals from all own conversations in one list; the same goal is never shown twice.
  const goals = [
    ...new Map(
      data.conversations.flatMap(item => item.actions).map(a => [a.id, a])
    ).values(),
  ];
  // Meeting notes belong to the conversation itself, so they appear once it has started.
  const notesOpen =
    !!current &&
    (current.kind === "own"
      ? current.own.conversation.status
      : current.part.status) !== "planned";
  const strip = (
    <div className="portal-person-strip">
      <Avatar person={data.person} />
      <div>
        <strong>{data.person.name}</strong>
        <span>
          {data.person.role}
          {data.managerName ? ` · Im Austausch mit ${data.managerName}` : ""}
        </span>
      </div>
      <Badge tone="sage">Persönlicher Bereich</Badge>
    </div>
  );
  const tabs = (
    <nav className="portal-tabs" aria-label="Mein Bereich">
      {(
        [
          ["gespraeche", "Gespräche", upcoming.length],
          ["massnahmen", "Massnahmen", goals.length],
          ["teammeetings", "Teammeetings", data.teamMeetings.length],
          ["verlauf", "Gesprächsverlauf", completed.length],
        ] as const
      ).map(([id, label, count]) => (
        <button
          key={id}
          type="button"
          className={tab === id ? "selected" : ""}
          aria-current={tab === id ? "page" : undefined}
          onClick={() => setTab(id)}
        >
          {label}
          <span>{count}</span>
        </button>
      ))}
    </nav>
  );
  if (tab === "massnahmen")
    return (
      <>
        {strip}
        {tabs}
        <PortalGoals
          actions={goals}
          membershipId={membership.id}
          refresh={refresh}
        />
      </>
    );
  if (tab === "teammeetings")
    return (
      <>
        {strip}
        {tabs}
        {data.teamMeetings.length ? (
          teamMeetings
        ) : (
          <PortalState title="Keine Teammeetings." icon="inbox">
            <p>
              Sobald du zu einem Teammeeting eingeladen bist, siehst du es hier.
            </p>
          </PortalState>
        )}
      </>
    );
  if (!current)
    return (
      <>
        {strip}
        {tabs}
        <PortalState
          title={
            tab === "verlauf"
              ? "Noch kein abgeschlossenes Gespräch."
              : "Hier entsteht euer nächstes Gespräch."
          }
          icon="inbox"
        >
          <p>
            {tab === "verlauf"
              ? "Abgeschlossene Gespräche mit Protokoll findest du hier."
              : `Hallo ${data.person.name}. Sobald deine vorgesetzte Person ein Gespräch für dich freigibt, findest du hier die Agenda, geteilte Notizen und eure nächsten Schritte.`}
          </p>
        </PortalState>
      </>
    );
  return (
    <>
      {strip}
      {tabs}
      <div className={`portal-workspace ${notesOpen ? "has-notes" : ""}`}>
        <aside className="portal-conversation-nav" aria-label="Gespräche">
          {(
            [
              tab === "verlauf"
                ? ["Gesprächsverlauf", completed]
                : ["Anstehend & in Arbeit", upcoming],
            ] as [string, Entry[]][]
          ).map(([label, items]) => (
            <section key={label}>
              <h2>
                {label}
                <span>{items.length}</span>
              </h2>
              {items.length ? (
                items.map(entry => {
                  const own = entry.kind === "own" ? entry.own : null;
                  const part = entry.kind === "part" ? entry.part : null;
                  const title = own
                    ? own.conversation.title || own.conversation.type
                    : part!.title;
                  const kind = own ? own.conversation.type : part!.type;
                  const done = isDone(entry);
                  return (
                    <button
                      type="button"
                      key={entry.id}
                      className={current.id === entry.id ? "selected" : ""}
                      aria-pressed={current.id === entry.id}
                      onClick={() => setSelected(entry.id)}
                    >
                      <span className="portal-conversation-icon">
                        {done ? (
                          <CheckCheck size={18} />
                        ) : part ? (
                          <Users size={18} />
                        ) : (
                          <MessageSquare size={18} />
                        )}
                      </span>
                      <span>
                        <strong>{title}</strong>
                        <small>
                          {fullDate(entry.date)} · {kind}
                        </small>
                        {part && (
                          <em>
                            Beteiligt · {participantAccessLabels[part.access]}
                          </em>
                        )}
                        {own?.conversation.hr?.status === "review" && (
                          <em>Protokoll zur Prüfung</em>
                        )}
                        {own && !done && inputs.data && (
                          <em>
                            {
                              {
                                none: "Noch nicht vorbereitet",
                                started: "Selbsteinschätzung begonnen",
                                complete: "Selbsteinschätzung abgeschlossen",
                              }[
                                employeeProgress(
                                  own!.conversation.agenda,
                                  inputs.data[entry.id]
                                )
                              ]
                            }
                          </em>
                        )}
                      </span>
                      <ChevronRight size={14} />
                    </button>
                  );
                })
              ) : (
                <p className="portal-nav-empty">Noch keine Gespräche.</p>
              )}
            </section>
          ))}
        </aside>
        <div className="portal-conversation-content">
          {current.kind === "own" ? (
            <MagCatalogProvider custom={current.own.magCustom}>
              <EmployeeConversation
                key={current.id}
                data={current.own}
                membershipId={membership.id}
                refresh={refresh}
                saved={inputs.data?.[current.id] ?? null}
                inputsLoading={inputs.isLoading}
                inputsFailed={inputs.isError}
                draft={drafts[current.id] ?? null}
                setDraft={next =>
                  setDrafts(all => {
                    const rest = { ...all };
                    if (next) rest[current.id] = next;
                    else delete rest[current.id];
                    return rest;
                  })
                }
              />
            </MagCatalogProvider>
          ) : (
            <ParticipationCard
              key={current.id}
              item={current.part}
              membershipId={membership.id}
              saved={partInputs.data?.[current.id]?.items}
              ready={current.part.access !== "write" || !partInputs.isLoading}
              draft={partDrafts[current.id] ?? null}
              setDraft={next =>
                setPartDrafts(all => {
                  const rest = { ...all };
                  if (next) rest[current.id] = next;
                  else delete rest[current.id];
                  return rest;
                })
              }
              onSaved={() => void partInputs.refetch()}
            />
          )}
        </div>
        {notesOpen && (
          <MeetingNotes
            key={current.id}
            membershipId={membership.id}
            conversationId={current.id}
          />
        )}
      </div>
    </>
  );
}
function EmployeeConversation({
  data,
  membershipId,
  refresh,
  saved,
  inputsLoading,
  inputsFailed,
  draft,
  setDraft,
}: {
  data: SharedConversation;
  membershipId: string;
  refresh: () => void;
  saved: EmployeeInput | null;
  inputsLoading: boolean;
  inputsFailed: boolean;
  draft: EmployeeInput | null;
  setDraft: (next: EmployeeInput | null) => void;
}) {
  const { conversation: c, actions } = data;
  const utils = trpc.useUtils();
  const value = draft ?? saved ?? emptyEmployeeInput();
  const locked = c.status === "completed" || inputsLoading || inputsFailed;
  const saveInput = trpc.portal.employeeInputSave.useMutation({
    onSuccess: async () => {
      await utils.portal.employeeInputs.invalidate({ membershipId });
      setDraft(null);
      toast.success(
        c.status === "planned"
          ? "Gespeichert. Nur du siehst diese Angaben."
          : "Gespeichert."
      );
    },
    onError: () => {
      void utils.portal.access.invalidate();
      refresh();
    },
  });
  const change = (next: EmployeeInput) => setDraft(next);
  const [text, setText] = useState("");
  const [priority, setPriority] = useState<"normal" | "high">("normal");
  const agenda = trpc.portal.employeeAgenda.useMutation({
    onSuccess: () => {
      setText("");
      setPriority("normal");
      refresh();
      toast.success("Dein Thema wurde hinzugefügt.");
    },
    onError: () => {
      void utils.portal.access.invalidate();
      refresh();
    },
  });
  const deadlinePassed =
    !!c.preparationDeadline && Date.parse(c.preparationDeadline) < Date.now();
  const canAdd = c.status !== "completed";
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim() && canAdd && !agenda.isPending)
      agenda.mutate({
        membershipId,
        conversationId: c.id,
        text: text.trim(),
        priority,
      });
  };
  return (
    <>
      <section className="portal-card portal-meeting-heading">
        <div className="portal-section-heading">
          <div>
            <div className="eyebrow">{c.type}</div>
            <h2>{c.title || "Euer Gespräch"}</h2>
          </div>
          <Badge
            tone={
              c.status === "completed"
                ? "sage"
                : c.status === "active"
                  ? "blue"
                  : "neutral"
            }
          >
            {c.status === "completed"
              ? "Abgeschlossen"
              : c.status === "active"
                ? "In Arbeit"
                : "Geplant"}
          </Badge>
        </div>
        <div className="portal-meeting-meta">
          <span>
            <CalendarDays size={15} />
            {fullDate(c.date)}
          </span>
          <span>
            <Clock3 size={15} />
            {time(c.date)} · {c.duration} Min.
          </span>
          {c.location && (
            <span>
              <MapPin size={15} />
              {c.location}
            </span>
          )}
        </div>
      </section>
      <section className="portal-card" aria-label="Einstieg">
        <div className="portal-section-heading">
          <div>
            <div className="eyebrow">
              {c.status === "planned"
                ? "NUR FÜR DICH SICHTBAR"
                : "FÜR EUER GESPRÄCH"}
            </div>
            <h2>Mein Einstieg</h2>
          </div>
          {c.status === "planned" ? (
            <LockKeyhole size={21} />
          ) : (
            <MessageSquare size={21} />
          )}
        </div>
        <PrivateHint>
          {c.status === "planned"
            ? "Das siehst nur du. Sobald euer Gespräch beginnt, sieht deine vorgesetzte Person diese beiden Antworten, damit ihr gemeinsam einsteigen könnt."
            : "Euer Gespräch hat begonnen. Deine vorgesetzte Person sieht diese beiden Antworten. Alles andere in deiner Selbsteinschätzung bleibt bei dir."}
        </PrivateHint>
        <div className="mag-fields">
          {(["feeling", "formative"] as const).map(key => (
            <label className="field" key={key}>
              {introQuestionsOf(data)[key]}
              <textarea
                rows={4}
                maxLength={5000}
                disabled={locked}
                value={value.intro?.[key] ?? ""}
                onChange={event =>
                  change({
                    ...value,
                    intro: {
                      feeling: value.intro?.feeling ?? "",
                      formative: value.intro?.formative ?? "",
                      [key]: event.target.value,
                    },
                  })
                }
              />
            </label>
          ))}
        </div>
      </section>
      <section className="portal-card">
        <div className="portal-section-heading">
          <div>
            <div className="eyebrow">NUR FÜR DICH SICHTBAR</div>
            <h2>Meine Selbsteinschätzung</h2>
          </div>
          <LockKeyhole size={21} />
        </div>
        <PrivateHint>
          Das schreibst nur du. Deine vorgesetzte Person sieht diese Angaben
          nicht, auch nicht nach dem Gespräch. Dein Gespräch kannst du damit gut
          vorbereiten.
        </PrivateHint>
        {inputsFailed && (
          <p className="portal-error-text" role="alert">
            Deine Angaben konnten nicht geladen werden. Bitte lade die Seite
            neu.
          </p>
        )}
        <div className="mag-fields">
          {value.general.wellbeing.trim() !== "" && (
            <label className="field">
              Frühere Notiz: Wie geht es mir in meiner Aufgabe?
              <textarea
                rows={4}
                maxLength={5000}
                disabled={locked}
                value={value.general.wellbeing}
                onChange={event =>
                  change({
                    ...value,
                    general: {
                      ...value.general,
                      wellbeing: event.target.value,
                    },
                  })
                }
              />
            </label>
          )}
          <label className="field">
            Was ich sonst noch sagen möchte
            <textarea
              rows={3}
              maxLength={5000}
              disabled={locked}
              value={value.general.other}
              placeholder="z. B. allgemeine Rückmeldungen, Befindlichkeit, persönliche Veränderungen, Klima, Stimmung"
              onChange={event =>
                change({
                  ...value,
                  general: { ...value.general, other: event.target.value },
                })
              }
            />
          </label>
        </div>
      </section>
      <section className="portal-card">
        <div className="portal-section-heading">
          <div>
            <div className="eyebrow">GEMEINSAM VORBEREITEN</div>
            <h2>Unsere Agenda</h2>
          </div>
          <MessageSquare size={21} />
        </div>
        {c.preparationDeadline && c.status !== "completed" && (
          <p className="portal-inline-note">
            {deadlinePassed
              ? "Die Vorbereitungsfrist ist abgelaufen. Weitere Themen kannst du bis zum Gesprächsabschluss ergänzen."
              : `Bitte ergänze deine Themen bis ${fullDate(c.preparationDeadline)}, ${time(c.preparationDeadline)}.`}
          </p>
        )}
        <ul className="portal-agenda">
          {c.agenda.map(item => (
            <li key={item.id}>
              <span
                className={`portal-agenda-check ${item.done ? "done" : ""}`}
              >
                {item.done && <Check size={12} />}
              </span>
              <div>
                <strong>{item.text}</strong>
                <small>
                  {item.topic && (
                    <span className="mag-badge">
                      MAG {findMagTopic(item.topic, data.magCustom)?.number}
                    </span>
                  )}{" "}
                  {item.author === "employee"
                    ? "Von dir"
                    : "Vorgesetzte Person"}
                  {item.priority === "high" ? " · Besonders wichtig" : ""}
                </small>
                <AssessmentPanel
                  topicId={item.topic}
                  value={value.items[item.id] ?? { rating: null, note: "" }}
                  disabled={locked}
                  title={
                    isEmployeeOnlyTopic(item.topic)
                      ? "Meine Rückmeldung · erscheint im HR-Protokoll"
                      : "Meine Einschätzung und Bemerkung"
                  }
                  privateText={
                    isEmployeeOnlyTopic(item.topic)
                      ? "Diese Rückmeldung füllst nur du aus. Sie wird ins HR-Protokoll übernommen und ist dort für alle sichtbar, auch für deine vorgesetzte Person."
                      : "Das siehst nur du, solange du deine Bemerkung nicht ausdrücklich teilst. Deine Einschätzung bleibt immer privat."
                  }
                  shared={isEmployeeOnlyTopic(item.topic)}
                  shareable={!isEmployeeOnlyTopic(item.topic)}
                  ratingLabel={
                    isRatedTopic(item.topic)
                      ? "Wie schätze ich mich hier ein?"
                      : "Meine Einschätzung"
                  }
                  noteLabel={
                    isEmployeeOnlyTopic(item.topic)
                      ? "Was möchte ich meiner vorgesetzten Person rückmelden?"
                      : "Meine Bemerkung"
                  }
                  onChange={next =>
                    change({
                      ...value,
                      items: { ...value.items, [item.id]: next },
                    })
                  }
                />
              </div>
            </li>
          ))}
        </ul>
        {!c.agenda.length && (
          <p className="portal-inline-note">Noch keine Themen festgehalten.</p>
        )}
        {canAdd && (
          <form className="portal-form portal-agenda-form" onSubmit={submit}>
            <label className="field">
              Was möchtest du besprechen?
              <textarea
                rows={3}
                maxLength={500}
                required
                value={text}
                disabled={agenda.isPending}
                onChange={event => setText(event.target.value)}
                placeholder="Dein Thema für unser Gespräch …"
              />
            </label>
            <div className="portal-form-footer">
              <label className="portal-checkbox">
                <input
                  type="checkbox"
                  checked={priority === "high"}
                  disabled={agenda.isPending}
                  onChange={event =>
                    setPriority(event.target.checked ? "high" : "normal")
                  }
                />
                <span>Ist mir besonders wichtig</span>
              </label>
              <Button type="submit" disabled={!text.trim() || agenda.isPending}>
                <Plus size={15} />
                {agenda.isPending ? "Wird hinzugefügt …" : "Thema hinzufügen"}
              </Button>
            </div>
            {agenda.error && (
              <p className="portal-error-text" role="alert">
                {agenda.error.message}
              </p>
            )}
          </form>
        )}
      </section>
      {c.status !== "completed" && (
        <div className="portal-card portal-mag-save" role="group">
          <span className={`mag-self-status ${draft ? "dirty" : ""}`}>
            {saveInput.isPending
              ? "Wird gespeichert …"
              : draft
                ? "Du hast ungespeicherte Änderungen."
                : "Alle deine Angaben sind gespeichert."}
          </span>
          <Button
            disabled={!draft || locked || saveInput.isPending}
            onClick={() => {
              if (draft)
                saveInput.mutate({
                  membershipId,
                  conversationId: c.id,
                  data: draft,
                });
            }}
          >
            <Check size={15} />
            Meine Angaben speichern
          </Button>
        </div>
      )}
      <section className="portal-card">
        <div className="portal-section-heading">
          <div>
            <div className="eyebrow">GEMEINSAM FESTGEHALTEN</div>
            <h2>Geteilte Notizen & Erkenntnisse</h2>
          </div>
        </div>
        {c.notes.filter(note => note.visibility === "shared").length ? (
          <div className="portal-shared-notes">
            {c.notes
              .filter(note => note.visibility === "shared")
              .map(note => (
                <article key={note.id}>
                  <span className="tag-chip">#{note.tag}</span>
                  <p>{note.text}</p>
                </article>
              ))}
          </div>
        ) : (
          <p className="portal-inline-note">
            Hier erscheinen nur eure gemeinsam geteilten Notizen.
          </p>
        )}
      </section>
      <PortalGoals
        actions={actions}
        membershipId={membershipId}
        refresh={refresh}
      />
      <PortalReview
        membershipId={membershipId}
        conversation={c}
        reviewPending={data.hrReviewPending}
        refresh={refresh}
      />
    </>
  );
}

export function HrPortalPage() {
  return (
    <MemberPortal role="hr">
      {membership => <HrWorkspace membership={membership} />}
    </MemberPortal>
  );
}
function HrWorkspace({ membership }: { membership: Membership }) {
  const utils = trpc.useUtils();
  const [selected, setSelected] = useState("");
  const query = trpc.portal.hrInbox.useQuery(
    { membershipId: membership.id },
    { retry: false }
  );
  if (query.isLoading)
    return (
      <PortalState title="HR-Eingang wird geladen …" icon="loading">
        <p>
          Finalisierte und an diesen Bereich übergebene Protokolle werden
          geladen.
        </p>
      </PortalState>
    );
  if (query.error || !query.data)
    return (
      <PortalState
        title="HR-Eingang nicht verfügbar."
        icon="error"
        action={
          <Button
            variant="secondary"
            onClick={() => {
              void query.refetch();
              void utils.portal.access.invalidate();
            }}
          >
            Erneut prüfen
          </Button>
        }
      >
        <p>
          {query.error?.message ||
            "Die Übergaben konnten nicht geladen werden."}
        </p>
      </PortalState>
    );
  const submissions = [...query.data.submissions].sort((a, b) =>
    b.submittedAt.localeCompare(a.submittedAt)
  );
  const submission =
    submissions.find(item => item.id === selected) || submissions[0];
  if (!submission)
    return (
      <PortalState
        title="Der Eingang ist noch leer."
        icon="inbox"
        action={
          <Button
            variant="secondary"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            <RefreshCw size={15} />
            Eingang aktualisieren
          </Button>
        }
      >
        <p>
          Hier erscheinen ausschliesslich finalisierte Protokolle, die
          ausdrücklich an deinen HR-Bereich übergeben wurden. Entwürfe und
          interne Notizen bleiben im Gesprächsraum.
        </p>
      </PortalState>
    );
  return (
    <div className="portal-hr-layout">
      <aside className="portal-inbox-nav">
        <div className="portal-section-heading">
          <h2>
            Übergebene Protokolle{" "}
            <span className="portal-count">{submissions.length}</span>
          </h2>
          <button
            className="icon-button"
            type="button"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
            title="Eingang aktualisieren"
            aria-label="Eingang aktualisieren"
          >
            <RefreshCw size={16} />
          </button>
        </div>
        {submissions.map(item => (
          <button
            type="button"
            key={item.id}
            className={submission.id === item.id ? "selected" : ""}
            aria-pressed={submission.id === item.id}
            onClick={() => setSelected(item.id)}
          >
            <div>
              <FileCheck2 size={18} />
              <strong>{item.employeeName}</strong>
            </div>
            <small>
              Version {item.version} · {fullDate(item.submittedAt)}
            </small>
            <Badge tone={submissionTone(item.status)}>
              {submissionLabels[item.status]}
            </Badge>
          </button>
        ))}
      </aside>
      <div className="portal-hr-document">
        <HrSubmission
          key={submission.id}
          membershipId={membership.id}
          submissionId={submission.id}
        />
      </div>
    </div>
  );
}
function HrSubmission({
  membershipId,
  submissionId,
}: {
  membershipId: string;
  submissionId: string;
}) {
  const utils = trpc.useUtils();
  const document = trpc.portal.hrDocument.useQuery(
    { membershipId, submissionId },
    { retry: false }
  );
  const [responseType, setResponseType] = useState<
    "received" | "needs_changes" | null
  >(null);
  const [response, setResponse] = useState("");
  const mutation = trpc.portal.hrRespond.useMutation({
    onSuccess: () => {
      setResponseType(null);
      setResponse("");
      void utils.portal.hrInbox.invalidate({ membershipId });
      void utils.portal.hrDocument.invalidate({ membershipId, submissionId });
      toast.success("Die HR-Rückmeldung wurde dokumentiert.");
    },
    onError: () => {
      void utils.portal.access.invalidate();
      void utils.portal.hrDocument.invalidate({ membershipId, submissionId });
    },
  });
  if (document.isLoading)
    return (
      <PortalState title="Offizielles Protokoll wird geladen …" icon="loading">
        <p>Die übergebene, unveränderliche Fassung wird geladen.</p>
      </PortalState>
    );
  if (document.error || !document.data)
    return (
      <PortalState
        title="Protokoll konnte nicht geladen werden."
        icon="error"
        action={
          <Button variant="secondary" onClick={() => void document.refetch()}>
            Erneut versuchen
          </Button>
        }
      >
        <p>{document.error?.message || "Kein Dokument verfügbar."}</p>
      </PortalState>
    );
  const data = document.data;
  const openResponse = (status: "received" | "needs_changes") => {
    mutation.reset();
    setResponse("");
    setResponseType(status);
  };
  return (
    <>
      <section className="portal-card portal-handover">
        <div className="portal-section-heading">
          <div>
            <div className="eyebrow">DIGITALE ÜBERGABE</div>
            <h2>
              {data.version.content.employeeName} · Version{" "}
              {data.version.version}
            </h2>
          </div>
          <Badge tone={submissionTone(data.status)}>
            {submissionLabels[data.status]}
          </Badge>
        </div>
        <p>
          Übergeben am {fullDate(data.submittedAt)} · {time(data.submittedAt)}.
          Diese Fassung bleibt unverändert.
        </p>
        {data.respondedAt && (
          <div className="portal-recorded-response">
            <strong>
              HR-Rückmeldung · {fullDate(data.respondedAt)}
              {data.respondedBy ? ` · ${data.respondedBy}` : ""}
            </strong>
            {data.response && <p>{data.response}</p>}
          </div>
        )}
        <div className="portal-handover-actions">
          <Button
            variant="secondary"
            disabled={data.status === "received" || mutation.isPending}
            onClick={() => openResponse("received")}
          >
            <Check size={15} />
            Eingang bestätigen
          </Button>
          <Button
            variant="secondary"
            disabled={mutation.isPending}
            onClick={() => openResponse("needs_changes")}
          >
            <MessageSquare size={15} />
            Korrektur anfordern
          </Button>
          <PortalPdfButton version={data.version} />
        </div>
      </section>
      <HrDocument content={data.version.content} version={data.version} />
      <Modal
        open={responseType !== null}
        onClose={() => {
          if (!mutation.isPending) setResponseType(null);
        }}
        title={
          responseType === "needs_changes"
            ? "Korrektur anfordern"
            : "Eingang bestätigen"
        }
        description="Die Rückmeldung wird mit deinem angemeldeten Konto dokumentiert. Die übergebene Protokollfassung wird dadurch nicht verändert."
      >
        <form
          className="portal-modal-form portal-form"
          onSubmit={event => {
            event.preventDefault();
            if (
              !responseType ||
              mutation.isPending ||
              (responseType === "needs_changes" && !response.trim())
            )
              return;
            mutation.mutate({
              membershipId,
              submissionId,
              status: responseType,
              response: response.trim(),
            });
          }}
        >
          <p>
            {data.version.content.employeeName} · Version {data.version.version}
          </p>
          <label className="field">
            {responseType === "needs_changes"
              ? "Was muss korrigiert werden? *"
              : "Rückmeldung (optional)"}
            <textarea
              autoFocus
              rows={4}
              required={responseType === "needs_changes"}
              maxLength={10000}
              disabled={mutation.isPending}
              value={response}
              onChange={event => setResponse(event.target.value)}
              placeholder={
                responseType === "needs_changes"
                  ? "Bitte begründe die gewünschte Korrektur konkret …"
                  : "Optionaler Hinweis an die vorgesetzte Person …"
              }
            />
          </label>
          {mutation.error && (
            <p className="portal-error-text" role="alert">
              {mutation.error.message}
            </p>
          )}
          <div className="modal-actions">
            <Button
              variant="secondary"
              disabled={mutation.isPending}
              onClick={() => setResponseType(null)}
            >
              Abbrechen
            </Button>
            <Button
              type="submit"
              disabled={
                mutation.isPending ||
                (responseType === "needs_changes" && !response.trim())
              }
            >
              <Send size={15} />
              {mutation.isPending
                ? "Wird gespeichert …"
                : "Rückmeldung speichern"}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

export function AccessPage() {
  const { auth } = useApp();
  return <AccessWorkspace key={auth.user?.id ?? "guest"} />;
}

function AccessWorkspace() {
  const { workspace, auth, loading, syncError, saveStatus } = useApp();
  const accountReady = usePortalAccount(auth);
  const utils = trpc.useUtils();
  const [role, setRole] = useState<AccessRole>("employee");
  const [personId, setPersonId] = useState("");
  const [email, setEmail] = useState("");
  const [created, setCreated] = useState<{
    id: string;
    url: string;
    expiresAt: string;
  } | null>(null);
  const [confirm, setConfirm] = useState<{
    kind: "activate" | "revoke";
    invitation: Invitation;
  } | null>(null);
  const enabled = !!auth.user && accountReady;
  const query = trpc.portal.invitations.useQuery(undefined, {
    enabled,
    retry: false,
  });
  const refresh = () => {
    void utils.portal.invitations.invalidate();
  };
  const invite = trpc.portal.invite.useMutation({
    onSuccess: result => {
      setCreated({
        id: result.id,
        url: `${window.location.origin}/einladung/${encodeURIComponent(result.token)}`,
        expiresAt: result.expiresAt,
      });
      refresh();
      toast.success(
        "Einladungslink erstellt. Es wurde keine E-Mail versendet."
      );
    },
  });
  const activate = trpc.portal.activate.useMutation({
    onSuccess: () => {
      setConfirm(null);
      refresh();
      toast.success("Der Zugang ist jetzt aktiv.");
    },
  });
  const revoke = trpc.portal.revoke.useMutation({
    onSuccess: () => {
      if (created?.id === confirm?.invitation.id) setCreated(null);
      setConfirm(null);
      refresh();
      toast.success("Der Zugang wurde widerrufen.");
    },
  });
  const copy = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.url);
      toast.success("Einladungslink kopiert.");
    } catch {
      toast.error(
        "Kopieren ist hier nicht verfügbar. Bitte markiere den angezeigten Link und kopiere ihn manuell."
      );
    }
  };
  const openConfirm = (kind: "activate" | "revoke", invitation: Invitation) => {
    activate.reset();
    revoke.reset();
    setConfirm({ kind, invitation });
  };
  const busy = activate.isPending || revoke.isPending;
  return (
    <div className="portal-access">
      <PageHeading
        eyebrow="KLARE ROLLEN. PERSÖNLICHE ZUGÄNGE."
        title="Zugriffe & Einladungen"
        description="Du entscheidest, wer welche Informationen erhält. Jeder Zugang ist an ein persönliches Konto gebunden."
      />
      {auth.loading || loading || (!!auth.user && !accountReady) ? (
        <PortalState title="Arbeitsbereich wird geladen …" icon="loading">
          <p>Einen Moment bitte.</p>
        </PortalState>
      ) : !auth.user ? (
        <LoginState />
      ) : (
        <>
          <div className="portal-access-principles">
            <div>
              <UserCheck size={20} />
              <strong>Persönliches Konto</strong>
              <p>Eine Einladung verbindet genau eine angemeldete Person.</p>
            </div>
            <div>
              <ShieldCheck size={20} />
              <strong>Du bestätigst den Zugang</strong>
              <p>Erst nach deiner Prüfung werden Daten sichtbar.</p>
            </div>
            <div>
              <LockKeyhole size={20} />
              <strong>Nur die passende Rolle</strong>
              <p>
                Mitarbeitende sehen eigene Gespräche, HR nur übergebene
                Fassungen.
              </p>
            </div>
          </div>
          <section className="portal-card">
            <div className="portal-section-heading">
              <div>
                <div className="eyebrow">GEMEINSAM IM TEAMRAUM</div>
                <h2>Persönliche Einladung erstellen</h2>
              </div>
              <UserPlus size={23} />
            </div>
            <form
              className="portal-form"
              onSubmit={event => {
                event.preventDefault();
                if (
                  invite.isPending ||
                  !email.trim() ||
                  (role === "employee" && !personId) ||
                  syncError ||
                  saveStatus !== "Gespeichert"
                )
                  return;
                invite.mutate({
                  role,
                  ...(role === "employee" ? { personId } : {}),
                  email: email.trim(),
                });
              }}
            >
              <div className="portal-invite-fields">
                <label className="field">
                  Rolle
                  <select
                    value={role}
                    disabled={invite.isPending}
                    onChange={event => {
                      setRole(event.target.value as AccessRole);
                      setPersonId("");
                      setEmail("");
                    }}
                  >
                    <option value="employee">Mitarbeitende</option>
                    <option value="hr">HR</option>
                  </select>
                </label>
                {role === "employee" && (
                  <label className="field">
                    Mitarbeitende Person *
                    <select
                      required
                      value={personId}
                      disabled={invite.isPending}
                      onChange={event => {
                        const person = workspace.people.find(
                          item => item.id === event.target.value
                        );
                        setPersonId(event.target.value);
                        setEmail(person?.email || "");
                      }}
                    >
                      <option value="">Person auswählen</option>
                      {workspace.people.map(person => (
                        <option key={person.id} value={person.id}>
                          {person.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="field">
                  Konto-E-Mail der eingeladenen Person *
                  <input
                    type="email"
                    autoComplete="off"
                    required
                    maxLength={320}
                    value={email}
                    disabled={invite.isPending}
                    onChange={event => setEmail(event.target.value)}
                    placeholder="name@unternehmen.ch"
                  />
                </label>
              </div>
              <div className="portal-notice">
                <LockKeyhole size={18} />
                <p>
                  {role === "employee"
                    ? "Der Zugang gilt ausschliesslich für die ausgewählte Person und ihre eigenen freigegebenen Gespräche."
                    : "Der HR-Zugang erhält ausschliesslich ausdrücklich übergebene, finalisierte Protokolle. Keine internen Notizen, keine Administrationsrechte."}{" "}
                  Die Konto-E-Mail wird bei der Annahme geprüft.
                </p>
              </div>
              {(syncError || saveStatus !== "Gespeichert") && (
                <p className="portal-inline-note">
                  Bitte den Arbeitsbereich zuerst erfolgreich speichern, bevor
                  du eine Einladung erstellst.
                </p>
              )}
              {invite.error && (
                <p className="portal-error-text" role="alert">
                  {invite.error.message}
                </p>
              )}
              <div className="portal-form-footer">
                <span>
                  Kein automatischer E-Mail-Versand. Du teilst den Link selbst.
                </span>
                <Button
                  type="submit"
                  disabled={
                    invite.isPending ||
                    !email.trim() ||
                    (role === "employee" && !personId) ||
                    !!syncError ||
                    saveStatus !== "Gespeichert"
                  }
                >
                  <Plus size={16} />
                  {invite.isPending
                    ? "Wird erstellt …"
                    : "Einladungslink erstellen"}
                </Button>
              </div>
            </form>
            {created && (
              <div className="portal-created-link" role="status">
                <div>
                  <Check size={19} />
                  <strong>Dein Einladungslink ist bereit.</strong>
                </div>
                <p>
                  Gültig bis {fullDate(created.expiresAt)},{" "}
                  {time(created.expiresAt)}. Kopiere ihn jetzt und teile ihn
                  persönlich. Der Link wird später nicht nochmals angezeigt.
                </p>
                <label className="field">
                  Persönlicher Einladungslink
                  <div className="portal-copy-field">
                    <input
                      readOnly
                      value={created.url}
                      onFocus={event => event.currentTarget.select()}
                    />
                    <Button variant="secondary" onClick={() => void copy()}>
                      <Copy size={15} />
                      Kopieren
                    </Button>
                  </div>
                </label>
                <button
                  type="button"
                  className="portal-dismiss-link"
                  onClick={() => setCreated(null)}
                >
                  <X size={14} />
                  Link ausblenden
                </button>
              </div>
            )}
          </section>
          <section className="portal-card portal-invitations">
            <div className="portal-section-heading">
              <div>
                <div className="eyebrow">WER HAT ZUGANG?</div>
                <h2>Einladungen & verbundene Konten</h2>
              </div>
              <Button
                variant="ghost"
                disabled={query.isFetching}
                onClick={() => void query.refetch()}
              >
                <RefreshCw size={15} />
                Aktualisieren
              </Button>
            </div>
            {query.isLoading ? (
              <p className="portal-inline-note" role="status">
                Zugänge werden geladen …
              </p>
            ) : query.error ? (
              <div className="portal-error" role="alert">
                <AlertCircle size={18} />
                <p>{query.error.message}</p>
              </div>
            ) : !query.data?.length ? (
              <div className="portal-access-empty">
                <KeyRound size={25} />
                <h3>Noch keine Einladungen.</h3>
                <p>
                  Erstelle oben einen persönlichen Zugang für Mitarbeitende oder
                  HR.
                </p>
              </div>
            ) : (
              <div className="portal-invitation-list">
                {query.data.map(item => (
                  <article
                    className={`portal-invitation-row ${item.status === "pending" ? "pending" : ""}`}
                    key={item.id}
                  >
                    <div className="portal-invitation-details">
                      <div className="portal-invitation-title">
                        <strong>
                          {item.role === "employee"
                            ? item.personName || "Mitarbeitende Person"
                            : "HR-Zugang"}
                        </strong>
                        <Badge
                          tone={
                            item.status === "active"
                              ? "sage"
                              : item.status === "pending"
                                ? "amber"
                                : "neutral"
                          }
                        >
                          {item.status === "invited" &&
                          Date.parse(item.expiresAt) < Date.now()
                            ? "Abgelaufen"
                            : accessLabels[item.status]}
                        </Badge>
                      </div>
                      <p>
                        {roleName(item.role)} · Eingeladen für{" "}
                        {item.email || "keine E-Mail hinterlegt"}
                      </p>
                      {item.status === "pending" && (
                        <div className="portal-applicant">
                          <UserCheck size={17} />
                          <div>
                            <span>Angemeldete antragstellende Person</span>
                            <strong>
                              {item.applicantName ||
                                "Kein Kontoname hinterlegt"}
                            </strong>
                            <p>
                              {item.applicantEmail ||
                                "Keine Konto-E-Mail hinterlegt"}
                            </p>
                          </div>
                        </div>
                      )}
                      {item.status === "active" && (
                        <p>
                          Verbundenes Konto:{" "}
                          {item.applicantName || "Kein Kontoname hinterlegt"}
                          {item.applicantEmail
                            ? ` · ${item.applicantEmail}`
                            : ""}
                        </p>
                      )}
                      <small>
                        Erstellt {fullDate(item.createdAt)}
                        {item.status === "invited"
                          ? ` · Link gültig bis ${fullDate(item.expiresAt)}`
                          : ""}
                      </small>
                    </div>
                    <div className="portal-invitation-actions">
                      {item.status === "pending" && (
                        <Button
                          disabled={busy}
                          onClick={() => openConfirm("activate", item)}
                        >
                          <UserCheck size={15} />
                          Konto bestätigen
                        </Button>
                      )}
                      {item.status !== "revoked" && (
                        <Button
                          variant="ghost"
                          disabled={busy}
                          onClick={() => openConfirm("revoke", item)}
                        >
                          Widerrufen
                        </Button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}
      <Modal
        open={confirm !== null}
        onClose={() => {
          if (!busy) setConfirm(null);
        }}
        title={
          confirm?.kind === "activate"
            ? "Dieses Konto freischalten?"
            : "Zugang widerrufen?"
        }
        description={
          confirm?.kind === "activate"
            ? "Bitte prüfe die tatsächliche Kontoidentität und die zugewiesene Rolle, bevor du Daten freigibst."
            : "Der Einladungslink und ein bereits aktivierter Zugang werden ungültig. Bestehende offizielle Protokolle bleiben erhalten."
        }
      >
        {confirm && (
          <div className="portal-modal-form portal-form">
            <dl className="portal-confirm-details">
              <div>
                <dt>Rolle</dt>
                <dd>
                  {roleName(confirm.invitation.role)}
                  {confirm.invitation.role === "employee"
                    ? ` · ${confirm.invitation.personName}`
                    : ""}
                </dd>
              </div>
              <div>
                <dt>Einladungsadresse</dt>
                <dd>{confirm.invitation.email}</dd>
              </div>
              {confirm.invitation.applicantName && (
                <div>
                  <dt>Tatsächlicher Kontoname</dt>
                  <dd>{confirm.invitation.applicantName}</dd>
                </div>
              )}
              {confirm.invitation.applicantEmail && (
                <div>
                  <dt>Tatsächliche Konto-E-Mail</dt>
                  <dd>{confirm.invitation.applicantEmail}</dd>
                </div>
              )}
            </dl>
            {confirm.kind === "activate" && (
              <p>
                Ich habe geprüft, dass dieses Konto zur eingeladenen Person
                gehört.{" "}
                {confirm.invitation.role === "employee"
                  ? "Es erhält Zugriff auf deren eigene freigegebene Gespräche."
                  : "Es erhält Zugriff auf die an HR übergebenen finalisierten Protokolle."}
              </p>
            )}
            {(activate.error || revoke.error) && (
              <p className="portal-error-text" role="alert">
                {(activate.error || revoke.error)?.message}
              </p>
            )}
            <div className="modal-actions">
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => setConfirm(null)}
              >
                Abbrechen
              </Button>
              <Button
                variant={confirm.kind === "activate" ? "primary" : "danger"}
                disabled={busy}
                onClick={() =>
                  confirm.kind === "activate"
                    ? activate.mutate({ id: confirm.invitation.id })
                    : revoke.mutate({ id: confirm.invitation.id })
                }
              >
                {busy
                  ? "Wird gespeichert …"
                  : confirm.kind === "activate"
                    ? "Geprüft & Zugang aktivieren"
                    : "Ja, Zugang widerrufen"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
