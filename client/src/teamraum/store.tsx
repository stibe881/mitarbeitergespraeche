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
import { emptyWorkspace } from "./seed";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import type { HrCommand } from "@shared/hr";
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
  saveStatus: string;
  syncError: string | null;
  serverChanged: boolean;
  submissions: SubmissionSummary[];
  reloadWorkspace: () => Promise<void>;
  auth: ReturnType<typeof useAuth>;
  shareConversation: (id: string) => Promise<void>;
  loading: boolean;
  runHr: (command: HrCommand) => Promise<boolean>;
  deleteConversation: (id: string) => Promise<boolean>;
  deleteHrRecord: (id: string) => Promise<boolean>;
  hrBusy: boolean;
  submitToHr: (id: string, version: number) => Promise<boolean>;
  archiveConversation: (id: string) => Promise<boolean>;
};
const AppContext = createContext<AppState | null>(null);
// Earlier versions kept a fictional demo workspace in this browser; remove it.
function clearLegacyDemoData() {
  try {
    localStorage.removeItem("teamraum-demo-v1");
    localStorage.removeItem("teamraum-mode");
  } catch {}
}
export function AppProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const [workspace, setWorkspaceState] = useState<Workspace>(() =>
    emptyWorkspace()
  );
  useEffect(clearLegacyDemoData, []);
  const [modal, setModal] = useState<ActiveModal>(null);
  const [saveStatus, setSaveStatus] = useState("Arbeitsbereich wird geladen …");
  const [syncError, setSyncError] = useState<string | null>(null);
  const [serverChanged, setServerChanged] = useState(false);
  const [loadingRemote, setLoadingRemote] = useState(true);
  // The user whose workspace has been fetched. Between "signed in" and "fetched" the pages must
  // wait: an empty workspace would make a deep link look like a missing page and redirect to 404.
  const [loadedFor, setLoadedFor] = useState<number | null>(null);
  const [hrBusy, setHrBusy] = useState(false);
  const revision = useRef(0),
    saving = useRef(false),
    dirty = useRef(false),
    current = useRef(workspace),
    generation = useRef(0),
    loaded = useRef(false),
    blocked = useRef(false),
    sharing = useRef(false);
  const remote = trpc.workspace.get.useQuery(undefined, {
    enabled: false,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const submissions = trpc.portal.submissions.useQuery(undefined, {
    enabled: !!auth.user,
    retry: false,
    refetchOnWindowFocus: true,
    refetchInterval: 30000,
  });
  const save = trpc.workspace.save.useMutation();
  const createShare = trpc.shares.create.useMutation();
  const hrMutation = trpc.hr.command.useMutation();
  const deleteConversationMutation = trpc.conversations.delete.useMutation();
  const deleteHrMutation = trpc.hr.delete.useMutation();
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
    current.current = emptyWorkspace();
    setWorkspaceState(current.current);
    if (!auth.user) {
      setLoadingRemote(false);
      return;
    }
    const userId = auth.user.id;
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
      setLoadedFor(userId);
    });
  }, [auth.user?.id]);
  const setWorkspace: Dispatch<SetStateAction<Workspace>> = updater => {
    if (sharing.current) {
      toast.info("Einen Moment – die Freigabe wird aktualisiert.");
      return;
    }
    if (!loaded.current) {
      toast.info("Bitte den Arbeitsbereich zuerst laden.");
      return;
    }
    const next =
      typeof updater === "function" ? updater(current.current) : updater;
    current.current = next;
    dirty.current = true;
    setWorkspaceState(next);
    setSaveStatus("Wird gespeichert …");
  };
  async function flush() {
    if (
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
    const timer = setTimeout(() => {
      void flushRef.current();
    }, 650);
    return () => clearTimeout(timer);
  }, [workspace]);
  useEffect(() => {
    const timer = setInterval(() => void flushRef.current(), 1800);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!auth.user) return;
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
  }, [auth.user?.id]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current || saving.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  const reloadWorkspace = async () => {
    if (!auth.user) return;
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
  /** A deliberate owner-only step that replaces the workspace with the server's answer. */
  const runOwnerStep = async (
    call: (revision: number) => Promise<{ data: Workspace; revision: number }>
  ): Promise<boolean> => {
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
      const result = await call(revision.current);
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
          : "Das Löschen war nicht möglich."
      );
      return false;
    } finally {
      sharing.current = false;
      setHrBusy(false);
    }
  };
  const deleteConversation = (id: string) =>
    runOwnerStep(revision =>
      deleteConversationMutation.mutateAsync({ conversationId: id, revision })
    );
  const deleteHrRecord = (id: string) =>
    runOwnerStep(revision =>
      deleteHrMutation.mutateAsync({ conversationId: id, revision })
    );
  const runPortalWorkspace = async (
    operation: "submit" | "archive",
    id: string,
    version?: number
  ): Promise<boolean> => {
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
        saveStatus,
        syncError,
        serverChanged,
        submissions: auth.user ? submissions.data || [] : [],
        reloadWorkspace,
        auth,
        shareConversation,
        loading:
          auth.loading ||
          loadingRemote ||
          (!!auth.user && loadedFor !== auth.user.id),
        runHr,
        deleteConversation,
        deleteHrRecord,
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
