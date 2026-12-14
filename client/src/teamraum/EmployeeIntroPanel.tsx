import { MessageCircleHeart } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { introQuestionsOf } from "@shared/mag";
import { useApp } from "./store";
import { EmployeeOnlyNotice } from "./MagAssessment";
import "./mag.css";

/**
 * What the employee wrote for the Einstieg. The server hands it out only once the conversation
 * has started; before that this renders nothing, and nothing else the employee wrote is shown.
 */
export default function EmployeeIntroPanel({
  conversationId,
  name,
  started,
  notes,
  readOnly,
  onNotes,
}: {
  conversationId: string;
  name: string;
  started: boolean;
  /** What the manager noted under each question while talking. */
  notes?: { feeling?: string; formative?: string };
  readOnly: boolean;
  onNotes: (key: "feeling" | "formative", value: string) => void;
}) {
  const { workspace } = useApp();
  const questions = introQuestionsOf(workspace);
  const query = trpc.conversations.employeeIntro.useQuery(
    { conversationId },
    {
      enabled: started,
      refetchOnWindowFocus: true,
      // The start is saved a moment after the click; ask again until the server knows it.
      refetchInterval: current => (current.state.data?.released ? false : 2000),
    }
  );
  if (!started) {
    // Preparation: the manager sees which questions the employee will answer, never the answers.
    return (
      <section
        className="panel intro-panel"
        aria-label="Einstiegsfragen an die Mitarbeitenden"
      >
        <header>
          <MessageCircleHeart size={19} />
          <div>
            <strong>Einstieg von {name.split(" ")[0]}</strong>
            <span>Diese Fragen beantwortet {name.split(" ")[0]} vorab.</span>
          </div>
        </header>
        {(["feeling", "formative"] as const).map(key => (
          <div key={key} className="intro-answer">
            <h3>{questions[key]}</h3>
          </div>
        ))}
        <EmployeeOnlyNotice detail="Die Antworten siehst du, sobald das Gespräch beginnt." />
      </section>
    );
  }
  if (!query.data?.released) return null;
  const intro = query.data.intro;
  const first = name.split(" ")[0];
  return (
    <section
      className="panel intro-panel"
      aria-label="Einstieg der Mitarbeitenden"
    >
      <header>
        <MessageCircleHeart size={19} />
        <div>
          <strong>Einstieg von {first}</strong>
          <span>Das hat {first} vor dem Gespräch aufgeschrieben.</span>
        </div>
      </header>
      {(["feeling", "formative"] as const).map(key => {
        const answer = intro?.[key]?.trim();
        const note = notes?.[key] ?? "";
        return (
          <div key={key} className="intro-answer">
            <h3>{questions[key]}</h3>
            {answer ? (
              <p>{answer}</p>
            ) : (
              <p className="muted intro-empty">
                {first} hat dazu vorab nichts aufgeschrieben.
              </p>
            )}
            {readOnly ? (
              note.trim() && (
                <p className="intro-note">
                  <strong>Im Gespräch festgehalten:</strong> {note}
                </p>
              )
            ) : (
              <textarea
                className="intro-note-field"
                aria-label={`Im Gespräch festgehalten: ${questions[key]}`}
                maxLength={2000}
                rows={2}
                placeholder={`Im Gespräch festhalten: was ${first} dazu sagt …`}
                value={note}
                onChange={e => onNotes(key, e.target.value)}
              />
            )}
          </div>
        );
      })}
    </section>
  );
}
