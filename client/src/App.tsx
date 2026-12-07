import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import NotFound from "./pages/NotFound";
import { AppProvider } from "./teamraum/store";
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
import SharedPage from "./teamraum/SharedPage";
import HrPage from "./teamraum/HrPage";
import HrInbox from "./teamraum/HrInbox";
function WorkspaceRoutes() {
  return (
    <AppProvider>
      <Shell>
        <Switch>
          <Route path="/" component={Dashboard} />
          <Route path="/gespraeche" component={ConversationsPage} />
          <Route path="/massnahmen" component={ActionsPage} />
          <Route path="/vorlagen" component={TemplatesPage} />
          <Route path="/verlauf" component={HistoryPage} />
          <Route path="/einstellungen" component={SettingsPage} />
          <Route path="/hr-protokolle" component={HrInbox} />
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
          <Switch>
            <Route path="/geteilt/:token">
              {params => <SharedPage token={params.token} />}
            </Route>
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
