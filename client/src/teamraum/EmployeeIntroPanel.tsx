import { MessageCircleHeart } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { EMPLOYEE_INTRO_QUESTIONS } from "@shared/mag";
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
}: {
  conversationId: string;
  name: string;
  started: boolean;
}) {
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
            <h3>{EMPLOYEE_INTRO_QUESTIONS[key]}</h3>
          </div>
        ))}
        <EmployeeOnlyNotice detail="Die Antworten siehst du, sobald das Gespräch beginnt." />
      </section>
    );
  }
  if (!query.data?.released) return null;
  const intro = query.data.intro;
  const first = name.split(" ")[0];
  const entries = (["feeling", "formative"] as const).filter(key =>
    intro?.[key]?.trim()
  );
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
      {entries.length ? (
        entries.map(key => (
          <div key={key} className="intro-answer">
            <h3>{EMPLOYEE_INTRO_QUESTIONS[key]}</h3>
            <p>{intro![key]}</p>
          </div>
        ))
      ) : (
        <p className="muted">
          {first} hat zum Einstieg noch nichts aufgeschrieben.
        </p>
      )}
    </section>
  );
}
