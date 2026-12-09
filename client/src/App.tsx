import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Route, Switch, useLocation } from "wouter";
import { useEffect } from "react";
import { toast } from "sonner";
import { loginFailure } from "./const";
import { useAuth } from "./_core/hooks/useAuth";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import NotFound from "./pages/NotFound";
import { AppProvider, useApp } from "./teamraum/store";
import { trpc } from "@/lib/trpc";
import Shell, { SettingsPage } from "./teamraum/Shell";
import Dashboard from "./teamraum/Dashboard";
import { ConversationsPage, ConversationPage } from "./teamraum/Conversations";
import {
  ActionsPage,
  TemplatesPage,
  HistoryPage,
  PersonPage,
} from "./teamraum/Secondary";
import Dialogs from "./teamraum/Dialogs";
import { TeamMeetingsPage, TeamMeetingPage } from "./teamraum/TeamMeetings";
import SharedPage from "./teamraum/SharedPage";
import HrPage from "./teamraum/HrPage";
import HrInbox from "./teamraum/HrInbox";
import CompanyPage from "./teamraum/CompanyPage";
import ReminderPage from "./teamraum/ReminderPage";
import PrivacyPage from "./teamraum/PrivacyPage";
import {
  InvitationPage,
  EmployeePortalPage,
  HrPortalPage,
  AccessPage,
} from "./teamraum/PortalPages";
/**
 * Someone who was invited as an employee and has no workspace of their own belongs in
 * «Mein Bereich», not in an empty manager cockpit. Happens once per browser session.
 */
function EmployeeLanding() {
  const { auth, loading, workspace } = useApp();
  const [location, navigate] = useLocation();
  const access = trpc.portal.access.useQuery(undefined, {
    enabled: !!auth.user && location === "/",
    retry: false,
  });
  useEffect(() => {
    if (location !== "/" || loading || !access.data) return;
    try {
      if (sessionStorage.getItem("teamraum.landing")) return;
    } catch {}
    const hasOwnData =
      workspace.people.length > 0 ||
      workspace.conversations.length > 0 ||
      (workspace.teamMeetings?.length ?? 0) > 0;
    const invited = access.data.memberships.some(
      item =>
        item.role === "employee" &&
        (item.status === "active" || item.status === "pending")
    );
    if (invited && !hasOwnData) {
      try {
        sessionStorage.setItem("teamraum.landing", "1");
      } catch {}
      navigate("/mein-bereich", { replace: true });
    }
  }, [location, loading, access.data, workspace]);
  return null;
}

function WorkspaceRoutes() {
  return (
    <AppProvider>
      <EmployeeLanding />
      <Shell>
        <Switch>
          <Route path="/" component={Dashboard} />
          <Route path="/gespraeche" component={ConversationsPage} />
          <Route path="/massnahmen" component={ActionsPage} />
          <Route path="/vorlagen" component={TemplatesPage} />
          <Route path="/verlauf" component={HistoryPage} />
          <Route path="/einstellungen" component={SettingsPage} />
          <Route path="/hr-protokolle" component={HrInbox} />
          <Route path="/firma" component={CompanyPage} />
          <Route path="/naechste-schritte" component={ReminderPage} />
          <Route path="/teammeetings" component={TeamMeetingsPage} />
          <Route path="/teammeeting/:id">
            {params => <TeamMeetingPage id={params.id} />}
          </Route>
          <Route path="/datenschutz" component={PrivacyPage} />
          <Route path="/zugriffe" component={AccessPage} />
          <Route path="/hr-protokoll/:id">
            {params => <HrPage id={params.id} />}
          </Route>
          <Route path="/team/:id">
            {params => <PersonPage id={params.id} />}
          </Route>
          <Route path="/gespraech/:id">
            {params => <ConversationPage id={params.id} />}
          </Route>
          <Route path="/fokus/:id">
            {params => <ConversationPage id={params.id} mode="focus" />}
          </Route>
          <Route path="/protokoll/:id">
            {params => <ConversationPage id={params.id} mode="protocol" />}
          </Route>
          <Route component={NotFound} />
        </Switch>
      </Shell>
      <Dialogs />
    </AppProvider>
  );
}
export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <Toaster position="bottom-right" />
          <InvitationResume />
          <LoginFailureNotice />
          <Switch>
            <Route path="/geteilt/:token">
              {params => <SharedPage token={params.token} />}
            </Route>
            <Route path="/einladung/:token">
              {params => <InvitationPage token={params.token} />}
            </Route>
            <Route path="/mein-bereich" component={EmployeePortalPage} />
            <Route path="/hr-eingang" component={HrPortalPage} />
            <Route path="/404" component={NotFound} />
            <Route>
              <WorkspaceRoutes />
            </Route>
          </Switch>
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

function InvitationResume() {
  const auth = useAuth();
  const [location, navigate] = useLocation();
  useEffect(() => {
    if (!auth.user || location !== "/") return;
    try {
      const token = sessionStorage.getItem("teamraum.invitation");
      if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) {
        sessionStorage.removeItem("teamraum.invitation");
        navigate(`/einladung/${token}`);
      }
    } catch {}
  }, [auth.user?.id, location]);
  return null;
}

function LoginFailureNotice() {
  useEffect(() => {
    const message = loginFailure();
    if (message) toast.error(message, { duration: 12_000 });
  }, []);
  return null;
}
