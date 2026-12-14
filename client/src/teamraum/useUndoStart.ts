import { toast } from "sonner";
import type { Conversation } from "@shared/teamraum";
import { useApp } from "./store";

/**
 * Takes a conversation that was started by mistake back to «geplant». Agenda, notes and
 * actions stay; only the status changes. Finished conversations are not touched.
 */
export function useUndoStart() {
  const { updateConversation } = useApp();
  return (c: Conversation, personName: string) => {
    if (c.status !== "active" || c.archivedAt) return false;
    const ok = window.confirm(
      `Start des Gesprächs${personName ? ` mit ${personName}` : ""} rückgängig machen?\n\n` +
        "Das Gespräch gilt wieder als geplant. Agenda, Notizen und Massnahmen bleiben erhalten. " +
        "Der Einstieg der Mitarbeitenden ist für dich wieder verborgen, bis du das Gespräch erneut startest."
    );
    if (!ok) return false;
    updateConversation(c.id, { status: "planned" });
    toast.success("Das Gespräch ist wieder geplant.");
    return true;
  };
}
