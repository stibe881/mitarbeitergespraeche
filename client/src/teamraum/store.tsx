import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { Workspace, Conversation } from "@shared/teamraum";
import { createDemo, emptyWorkspace } from "./seed";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { startLogin } from "@/const";
import type { HrCommand } from "@shared/hr";
import { applyHrCommand } from "@shared/hrLogic";
import type { SubmissionSummary } from "@shared/reminders";
export type ActiveModal =
  | {
      kind: "plan";
      personId?: string;
      templateId?: string;
      conversationId?: string;
    }
  | { kind: "action"; conversationId?: string; personId?: string }
  | { kind: "person" }
  | { kind: "share"; conversationId: string; url?: string }
  | null;
type AppState = {
  workspace: Workspace;
  setWorkspace: Dispatch<SetStateAction<Workspace>>;
  updateConversation: (id: string, patch: Partial<Conversation>) => void;
  toggleAction: (id: string) => void;
  openPlan: (
    personId?: string,
    templateId?: string,
    conversationId?: string
  ) => void;
  openAction: (conversationId?: string, personId?: string) => void;
  modal: ActiveModal;
  setModal: Dispatch<SetStateAction<ActiveModal>>;
  isDemo: boolean;
  setDemo: (demo: boolean) => void;
  resetDemo: () => void;
  saveStatus: string;
  syncError: string | null;
  serverChanged: boolean;
  submissions: SubmissionSummary[];
  reloadWorkspace: () => Promise<void>;
  auth: ReturnType<typeof useAuth>;
  shareConversation: (id: string) => Promise<void>;
  loading: boolean;
  runHr: (command: HrCommand) => Promise<boolean>;
  hrBusy: boolean;
  submitToHr: (id: string, version: number) => Promise<boolean>;
  archiveConversation: (id: string) => Promise<boolean>;
};
const AppContext = createContext<AppState | null>(null);
const DEMO_KEY = "teamraum-demo-v1";
function storageRead(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function initialDemo(): Workspace {
  try {
    const value = storageRead(DEMO_KEY);
    if (value) {
      const parsed = JSON.parse(value);
      if (
        Array.isArray(parsed.people) &&
        Array.isArray(parsed.conversations) &&
        Array.isArray(parsed.actions) &&
        Array.isArray(parsed.templates)
      )
        return parsed as Workspace;
    }
  } catch {}
  return createDemo();
}
export function AppProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const [isDemo, setIsDemo] = useState(
    () => storageRead("teamraum-mode") !== "live"
  );
  const [workspace, setWorkspaceState] = useState<Workspace>(() =>
    storageRead("teamraum-mode") !== "live" ? initialDemo() : emptyWorkspace()
  );
  const [modal, setModal] = useState<ActiveModal>(null);
  const [saveStatus, setSaveStatus] = useState(
    isDemo ? "Lokal gespeichert" : "Arbeitsbereich wird geladen …"
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [serverChanged, setServerChanged] = useState(false);
  const [loadingRemote, setLoadingRemote] = useState(!isDemo);
  const [hrBusy, setHrBusy] = useState(false);
  const revision = useRef(0),
    saving = useRef(false),
    dirty = useRef(false),
    current = useRef(workspace),
    generation = useRef(0),
    loaded = useRef(false),
    blocked = useRef(false),
    sharing = useRef(false),
    demoMode = useRef(isDemo);
  const remote = trpc.workspace.get.useQuery(undefined, {
    enabled: false,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const submissions = trpc.portal.submissions.useQuery(undefined, {
    enabled: !isDemo && !!auth.user,
    retry: false,
    refetchOnWindowFocus: true,
    refetchInterval: 30000,
  });
  const save = trpc.workspace.save.useMutation();
  const createShare = trpc.shares.create.useMutation();
  const hrMutation = trpc.hr.command.useMutation();
  const portalSubmit = trpc.portal.submit.useMutation();
  const portalArchive = trpc.portal.archive.useMutation();
  const remoteRef = useRef(remote);
  remoteRef.current = remote;
  const hydrate = (data: { data: Workspace | null; revision: number }) => {
    revision.current = data.revision;
    const next = data.data || emptyWorkspace();
    current.current = next;
    setWorkspaceState(next);
    loaded.current = true;
    dirty.current = false;
    blocked.current = false;
    setSyncError(null);
    setServerChanged(false);
    setSaveStatus("Gespeichert");
  };
  useEffect(() => {
    const gen = ++generation.current;
    loaded.current = false;
    dirty.current = false;
    blocked.current = false;
    sharing.current = false;
    setSyncError(null);
    setServerChanged(false);
    if (isDemo) {
      setLoadingRemote(false);
      return;
    }
    current.current = emptyWorkspace();
    setWorkspaceState(current.current);
    if (!auth.user) {
      setLoadingRemote(false);
      return;
    }
    setLoadingRemote(true);
    setSaveStatus("Arbeitsbereich wird geladen …");
    void remoteRef.current.refetch().then(result => {
      if (gen !== generation.current) return;
      if (result.data && !result.error) hydrate(result.data);
      else {
        blocked.current = true;
        setSyncError(
          "Arbeitsbereich konnte nicht geladen werden. Bitte erneut versuchen."
        );
        setSaveStatus("Nicht geladen");
      }
      setLoadingRemote(false);
    });
  }, [isDemo, auth.user?.id]);
  const setWorkspace: Dispatch<SetStateAction<Workspace>> = updater => {
    if (sharing.current) {
      toast.info("Einen Moment – die Freigabe wird aktualisiert.");
      return;
    }
    if (!demoMode.current && !loaded.current) {
      toast.info("Bitte den Arbeitsbereich zuerst laden.");
      return;
    }
    const next =
      typeof updater === "function" ? updater(current.current) : updater;
    current.current = next;
    dirty.current = true;
    setWorkspaceState(next);
    setSaveStatus(
      demoMode.current ? "Wird lokal gespeichert …" : "Wird gespeichert …"
    );
  };
  async function flush() {
    if (
      demoMode.current ||
      !auth.user ||
      !loaded.current ||
      saving.current ||
      sharing.current ||
      !dirty.current ||
      blocked.current
    )
      return;
    const gen = generation.current;
    saving.current = true;
    dirty.current = false;
    const snapshot = current.current;
    try {
      const result = await save.mutateAsync({
        data: snapshot,
        revision: revision.current,
      });
      if (gen !== generation.current) return;
      revision.current = result.revision;
      setSaveStatus(dirty.current ? "Wird gespeichert …" : "Gespeichert");
    } catch (e) {
      if (gen !== generation.current) return;
      dirty.current = true;
      blocked.current = true;
      setSyncError(
        (e as { data?: { code?: string } }).data?.code === "CONFLICT"
          ? "Der Arbeitsbereich wurde in einem anderen Fenster oder von Mitarbeitenden geändert. Deine Änderungen wurden nicht überschrieben. Lade den Serverstand neu oder sichere zuerst deine geteilten Änderungen per Export in den Einstellungen."
          : "Speichern fehlgeschlagen. Deine Änderungen bleiben in diesem Fenster. Geteilte Inhalte kannst du in den Einstellungen exportieren. Private Notizen sind darin nicht enthalten."
      );
      setSaveStatus("Nicht gespeichert");
    } finally {
      saving.current = false;
    }
  }
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => {
    if (isDemo) {
      const timer = setTimeout(() => {
        try {
          localStorage.setItem(DEMO_KEY, JSON.stringify(workspace));
          setSaveStatus("Lokal gespeichert");
          dirty.current = false;
        } catch {
          setSaveStatus("Lokaler Speicher nicht verfügbar");
        }
      }, 250);
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(() => {
      void flushRef.current();
    }, 650);
    return () => clearTimeout(timer);
  }, [workspace, isDemo]);
  useEffect(() => {
    if (isDemo) return;
    const timer = setInterval(() => void flushRef.current(), 1800);
    return () => clearInterval(timer);
  }, [isDemo]);
  useEffect(() => {
    if (isDemo || !auth.user) return;
    let checking = false;
    const gen = generation.current;
    const check = async () => {
      if (
        checking ||
        document.visibilityState === "hidden" ||
        !loaded.current ||
        saving.current ||
        sharing.current
      )
        return;
      checking = true;
      try {
        const result = await remoteRef.current.refetch();
        if (
          gen === generation.current &&
          !result.error &&
          result.data &&
          result.data.revision > revision.current
        )
          setServerChanged(true);
        // Never hydrate here: HR/company/goal forms can contain unsaved local text.
      } finally {
        checking = false;
      }
    };
    const timer = setInterval(() => void check(), 30000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [isDemo, auth.user?.id]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (!demoMode.current && (dirty.current || saving.current)) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  const setDemo = (demo: boolean) => {
    if (demoMode.current) {
      try {
        localStorage.setItem(DEMO_KEY, JSON.stringify(current.current));
      } catch {}
    }
    if (!demo && !auth.user) {
      try {
        localStorage.setItem("teamraum-mode", "live");
      } catch {}
      startLogin();
      return;
    }
    if (!demoMode.current && (dirty.current || saving.current)) {
      toast.info("Bitte Änderungen zuerst speichern oder exportieren.");
      return;
    }
    if (sharing.current) {
      toast.info("Die Freigabe wird gerade aktualisiert.");
      return;
    }
    generation.current++;
    demoMode.current = demo;
    loaded.current = false;
    dirty.current = false;
    blocked.current = false;
    setSyncError(null);
    setModal(null);
    try {
      localStorage.setItem("teamraum-mode", demo ? "demo" : "live");
    } catch {}
    setIsDemo(demo);
    const data = demo ? initialDemo() : emptyWorkspace();
    current.current = data;
    setWorkspaceState(data);
    setSaveStatus(demo ? "Lokal gespeichert" : "Arbeitsbereich wird geladen …");
  };
  const reloadWorkspace = async () => {
    if (demoMode.current || !auth.user) return;
    if (saving.current || sharing.current) {
      toast.info(
        "Bitte warten, bis die laufende Speicherung abgeschlossen ist."
      );
      return;
    }
    const gen = generation.current;
    sharing.current = true;
    setLoadingRemote(true);
    try {
      const result = await remoteRef.current.refetch();
      if (gen !== generation.current) return;
      if (result.data && !result.error) {
        hydrate(result.data);
      } else {
        blocked.current = true;
        setSyncError(
          "Der Serverstand konnte nicht geladen werden. Deine Änderungen bleiben in diesem Fenster."
        );
      }
    } finally {
      if (gen === generation.current) {
        sharing.current = false;
        setLoadingRemote(false);
      }
    }
  };
  const resetDemo = () => {
    try {
      localStorage.removeItem(DEMO_KEY);
    } catch {}
    const data = createDemo();
    current.current = data;
    setWorkspaceState(data);
    toast.success("Demo wurde zurückgesetzt");
  };
  const updateConversation = (id: string, patch: Partial<Conversation>) =>
    setWorkspace(w => ({
      ...w,
      conversations: w.conversations.map(c =>
        c.id === id ? { ...c, ...patch } : c
      ),
    }));
  const toggleAction = (id: string) =>
    setWorkspace(w => ({
      ...w,
      actions: w.actions.map(a =>
        a.id === id
          ? { ...a, done: !a.done, progress: a.done ? "open" : "done" }
          : a
      ),
    }));
  const shareConversation = async (id: string) => {
    if (isDemo) {
      setModal({ kind: "share", conversationId: id });
      return;
    }
    if (dirty.current || saving.current || blocked.current || sharing.current) {
      toast.info("Bitte warten, bis alle Änderungen gespeichert sind.");
      return;
    }
    sharing.current = true;
    try {
      const { token } = await createShare.mutateAsync({ conversationId: id });
      const result = await remoteRef.current.refetch();
      if (result.data && !result.error) hydrate(result.data);
      else {
        blocked.current = true;
        setSyncError(
          "Die Freigabe wurde erstellt, der aktuelle Serverstand konnte aber nicht geladen werden. Bitte vor weiteren Änderungen neu laden."
        );
      }
      setModal({
        kind: "share",
        conversationId: id,
        url: `${window.location.origin}/geteilt/${token}`,
      });
    } catch {
      toast.error(
        "Freigabe konnte nicht erstellt werden. Bitte erneut versuchen."
      );
    } finally {
      sharing.current = false;
    }
  };
  const runHr = async (command: HrCommand): Promise<boolean> => {
    if (sharing.current || saving.current) {
      toast.info(
        "Bitte kurz warten, bis die aktuelle Speicherung abgeschlossen ist."
      );
      return false;
    }
    if (demoMode.current) {
      try {
        const next = applyHrCommand(current.current, command, "Stibe Gross");
        current.current = next;
        setWorkspaceState(next);
        try {
          localStorage.setItem(DEMO_KEY, JSON.stringify(next));
        } catch {}
        dirty.current = false;
        setSaveStatus("Lokal gespeichert");
        return true;
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : "HR-Schritt konnte nicht ausgeführt werden."
        );
        return false;
      }
    }
    if (!auth.user || !loaded.current || blocked.current) {
      toast.error("Bitte zuerst den aktuellen Arbeitsbereich laden.");
      return false;
    }
    if (dirty.current) await flushRef.current();
    if (dirty.current || blocked.current || saving.current) {
      toast.error("Bitte zuerst alle Änderungen erfolgreich speichern.");
      return false;
    }
    const gen = generation.current;
    sharing.current = true;
    setHrBusy(true);
    try {
      const result = await hrMutation.mutateAsync({
        revision: revision.current,
        command,
      });
      if (gen !== generation.current) return false;
      hydrate(result);
      return true;
    } catch (error) {
      if ((error as { data?: { code?: string } }).data?.code === "CONFLICT") {
        blocked.current = true;
        setSyncError(
          "Das Protokoll wurde zwischenzeitlich geändert. Bitte den aktuellen Serverstand laden, bevor du fortfährst."
        );
      }
      toast.error(
        error instanceof Error ? error.message : "HR-Schritt fehlgeschlagen."
      );
      return false;
    } finally {
      sharing.current = false;
      setHrBusy(false);
    }
  };
  const runPortalWorkspace = async (
    operation: "submit" | "archive",
    id: string,
    version?: number
  ): Promise<boolean> => {
    if (demoMode.current) {
      toast.info(
        "Zugriffe, HR-Eingang und Archivierung sind im angemeldeten Arbeitsbereich verfügbar."
      );
      return false;
    }
    if (
      sharing.current ||
      saving.current ||
      !loaded.current ||
      blocked.current
    ) {
      toast.info(
        "Bitte zuerst den aktuellen Arbeitsbereich vollständig speichern."
      );
      return false;
    }
    if (dirty.current) await flushRef.current();
    if (dirty.current || blocked.current || saving.current) return false;
    const gen = generation.current;
    sharing.current = true;
    setHrBusy(true);
    try {
      const result =
        operation === "submit"
          ? await portalSubmit.mutateAsync({
              revision: revision.current,
              conversationId: id,
              version: version!,
            })
          : await portalArchive.mutateAsync({
              revision: revision.current,
              conversationId: id,
            });
      if (gen !== generation.current) return false;
      hydrate(result);
      return true;
    } catch (error) {
      if ((error as { data?: { code?: string } }).data?.code === "CONFLICT") {
        blocked.current = true;
        setSyncError(
          "Der Arbeitsbereich wurde geändert. Bitte den Serverstand neu laden."
        );
      }
      toast.error(
        error instanceof Error
          ? error.message
          : "Der Schritt konnte nicht gespeichert werden."
      );
      return false;
    } finally {
      sharing.current = false;
      setHrBusy(false);
    }
  };
  const submitToHr = (id: string, version: number) =>
    runPortalWorkspace("submit", id, version);
  const archiveConversation = (id: string) => runPortalWorkspace("archive", id);
  return (
    <AppContext.Provider
      value={{
        workspace,
        setWorkspace,
        updateConversation,
        toggleAction,
        openPlan: (personId, templateId, conversationId) =>
          setModal({ kind: "plan", personId, templateId, conversationId }),
        openAction: (conversationId, personId) =>
          setModal({ kind: "action", conversationId, personId }),
        modal,
        setModal,
        isDemo,
        setDemo,
        resetDemo,
        saveStatus,
        syncError,
        serverChanged,
        submissions: !isDemo && auth.user ? submissions.data || [] : [],
        reloadWorkspace,
        auth,
        shareConversation,
        loading: !isDemo && (auth.loading || loadingRemote),
        runHr,
        hrBusy,
        submitToHr,
        archiveConversation,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}
export function useApp() {
  const value = useContext(AppContext);
  if (!value) throw new Error("AppProvider fehlt");
  return value;
}
