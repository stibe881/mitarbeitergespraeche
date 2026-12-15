import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Redirect, Route, Switch, useLocation } from "wouter";
import { useEffect, type ReactNode } from "react";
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
import { WorkspaceMagCatalog } from "./teamraum/MagCatalog";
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
 * An employee without a team of their own belongs only in «Mein Bereich». The server decides
 * (`portal.landing`); every workspace route sends such an account there instead of showing an
 * empty manager cockpit, and the manager workspace is not even loaded for them.
 */
function EmployeeOnlyGate({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const landing = trpc.portal.landing.useQuery(undefined, {
    enabled: !!user,
    retry: false,
  });
  if (user && (loading || landing.isLoading)) return null;
  if (user && landing.data?.employeeOnly)
    return <Redirect to="/mein-bereich" />;
  return <>{children}</>;
}

function WorkspaceRoutes() {
  return (
    <EmployeeOnlyGate>
      <AppProvider>
        <WorkspaceMagCatalog>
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
        </WorkspaceMagCatalog>
      </AppProvider>
    </EmployeeOnlyGate>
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
