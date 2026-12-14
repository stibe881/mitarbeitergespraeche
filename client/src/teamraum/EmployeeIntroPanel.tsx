import { useState } from "react";
import { MessageCircleHeart, Pencil, RotateCcw } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { INTRO_QUESTION_MAX_LENGTH, introQuestionsOf } from "@shared/mag";
import { useApp } from "./store";
import { EmployeeOnlyNotice } from "./MagAssessment";
import { Button } from "./ui";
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
  ownQuestions,
  onQuestions,
}: {
  conversationId: string;
  name: string;
  started: boolean;
  /** What the manager noted under each question while talking. */
  notes?: { feeling?: string; formative?: string };
  readOnly: boolean;
  onNotes: (key: "feeling" | "formative", value: string) => void;
  /** This conversation's own wording of the questions, if the manager changed them. */
  ownQuestions?: { feeling: string; formative: string };
  /** Undefined removes the conversation's own wording again. */
  onQuestions: (
    next: { feeling: string; formative: string } | undefined
  ) => void;
}) {
  const { workspace } = useApp();
  const questions = introQuestionsOf(workspace, {
    introQuestions: ownQuestions,
  });
  const standard = introQuestionsOf(workspace);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(questions);
  // Rewording is open only while the employee has not answered; the server enforces the same.
  const answeredQuery = trpc.conversations.introAnswered.useQuery(
    { conversationId },
    { enabled: !started && !readOnly, refetchOnWindowFocus: true }
  );
  const answered = answeredQuery.data?.answered;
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
        {editing && answered === false ? (
          <div className="intro-edit">
            {(["feeling", "formative"] as const).map((key, index) => (
              <label className="field" key={key}>
                {index === 0 ? "Erste Frage" : "Zweite Frage"}
                <textarea
                  rows={2}
                  maxLength={INTRO_QUESTION_MAX_LENGTH}
                  value={draft[key]}
                  onChange={e => setDraft({ ...draft, [key]: e.target.value })}
                />
              </label>
            ))}
            <div className="intro-edit-actions">
              <Button
                disabled={!draft.feeling.trim() || !draft.formative.trim()}
                onClick={() => {
                  const next = {
                    feeling: draft.feeling.trim(),
                    formative: draft.formative.trim(),
                  };
                  onQuestions(
                    next.feeling === standard.feeling &&
                      next.formative === standard.formative
                      ? undefined
                      : next
                  );
                  setEditing(false);
                }}
              >
                Fragen übernehmen
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setDraft(standard);
                  onQuestions(undefined);
                  setEditing(false);
                }}
              >
                <RotateCcw size={15} />
                Standard
              </Button>
              <Button variant="ghost" onClick={() => setEditing(false)}>
                Abbrechen
              </Button>
            </div>
          </div>
        ) : (
          <>
            {(["feeling", "formative"] as const).map(key => (
              <div key={key} className="intro-answer">
                <h3>{questions[key]}</h3>
              </div>
            ))}
            {answered === false && (
              <Button
                variant="ghost"
                onClick={() => {
                  setDraft(questions);
                  setEditing(true);
                }}
              >
                <Pencil size={15} />
                Fragen für dieses Gespräch ändern
              </Button>
            )}
            {answered === true && (
              <p className="muted intro-locked">
                {name.split(" ")[0]} hat die Fragen schon beantwortet. Sie
                lassen sich nicht mehr ändern.
              </p>
            )}
          </>
        )}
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
