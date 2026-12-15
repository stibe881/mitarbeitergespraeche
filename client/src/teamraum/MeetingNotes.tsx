import { useEffect, useRef, useState } from "react";
import { Lock, NotebookPen } from "lucide-react";
import { trpc } from "@/lib/trpc";
import "./portal.css";

/**
 * Private meeting notes beside the conversation. They are stored per person and conversation and
 * read only through the person's own access; nobody else, the manager included, can see them.
 * The column sticks while the page scrolls and sits in its own grid column, so it covers nothing.
 */
export default function MeetingNotes({
  membershipId,
  conversationId,
}: {
  membershipId: string;
  conversationId: string;
}) {
  const utils = trpc.useUtils();
  const notes = trpc.portal.meetingNotes.useQuery(
    { membershipId },
    { retry: false }
  );
  const save = trpc.portal.meetingNoteSave.useMutation({
    onSuccess: () => {
      setState("saved");
      void utils.portal.meetingNotes.invalidate({ membershipId });
    },
    onError: () => setState("error"),
  });
  const saved = notes.data?.[conversationId] ?? "";
  const [text, setText] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "dirty" | "saved" | "error">(
    "idle"
  );
  const value = text ?? saved;
  const latest = useRef({ text, saved });
  latest.current = { text, saved };
  const flush = () => {
    const { text: current, saved: stored } = latest.current;
    if (current === null || current === stored) return;
    save.mutate({ membershipId, conversationId, note: current });
  };
  // Save shortly after typing stops, and once more when the person leaves this conversation.
  useEffect(() => {
    if (text === null || text === saved) return;
    const timer = setTimeout(flush, 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  useEffect(() => flush, []); // eslint-disable-line react-hooks/exhaustive-deps
  const ready = !notes.isLoading && !notes.isError;
  return (
    <aside className="portal-notes" aria-label="Meine Besprechungsnotizen">
      <div className="portal-notes-head">
        <NotebookPen size={15} aria-hidden="true" />
        <h2>Meine Notizen</h2>
      </div>
      <p className="portal-notes-hint">
        <Lock size={12} aria-hidden="true" /> Nur du siehst diese Notizen, auch
        deine vorgesetzte Person nicht.
      </p>
      <textarea
        value={value}
        disabled={!ready}
        maxLength={20000}
        placeholder="Notizen zum Gespräch …"
        aria-label="Besprechungsnotizen"
        onChange={event => {
          setText(event.target.value);
          setState("dirty");
        }}
        onBlur={flush}
      />
      <p className="portal-notes-status" aria-live="polite">
        {notes.isError
          ? "Notizen konnten nicht geladen werden."
          : state === "dirty"
            ? "Wird gespeichert …"
            : state === "saved"
              ? "Gespeichert."
              : state === "error"
                ? "Speichern fehlgeschlagen. Der Text bleibt hier erhalten."
                : ""}
      </p>
    </aside>
  );
}
