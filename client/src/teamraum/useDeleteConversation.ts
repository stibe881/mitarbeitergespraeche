import { toast } from "sonner";
import type { Conversation } from "@shared/teamraum";
import { useApp } from "./store";

/** Asks for confirmation, then deletes a conversation for good. Handed-over HR protocols stay. */
export function useDeleteConversation() {
  const { deleteConversation, hrBusy } = useApp();
  const remove = async (c: Conversation, personName: string) => {
    if (c.hr?.status === "submitted") {
      toast.error(
        "Das HR-Protokoll wurde an HR übergeben. Dieses Gespräch kann deshalb nicht gelöscht werden."
      );
      return false;
    }
    const ok = window.confirm(
      `Gespräch «${c.title}»${personName ? ` mit ${personName}` : ""} endgültig löschen?\n\n` +
        "Agenda, Notizen, Massnahmen, Freigabelinks und die Angaben der Mitarbeitenden zu diesem Gespräch gehen verloren" +
        (c.hr ? ", ebenso das HR-Protokoll." : ".")
    );
    if (!ok || !(await deleteConversation(c.id))) return false;
    toast.success("Gespräch gelöscht");
    return true;
  };
  return { remove, busy: hrBusy };
}
