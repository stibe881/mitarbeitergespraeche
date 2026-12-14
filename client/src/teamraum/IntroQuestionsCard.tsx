import { useEffect, useId, useState } from "react";
import { CheckCircle2, MessageCircleHeart, RotateCcw } from "lucide-react";
import {
  EMPLOYEE_INTRO_QUESTIONS,
  INTRO_QUESTION_MAX_LENGTH,
  introQuestionsOf,
} from "@shared/mag";
import { useApp } from "./store";
import { Button } from "./ui";
import "./mag.css";

const KEYS = ["feeling", "formative"] as const;
const LABELS = { feeling: "Erste Frage", formative: "Zweite Frage" } as const;

/**
 * The two questions employees answer before a conversation. The standard wording applies until the
 * manager changes it; the wording lives in the workspace so employees see it in "Mein Bereich".
 */
export default function IntroQuestionsCard() {
  const { workspace, setWorkspace } = useApp();
  const current = introQuestionsOf(workspace);
  const [draft, setDraft] = useState(current);
  const [notice, setNotice] = useState("");
  const id = useId();
  // Follow the stored wording when it changes elsewhere, e.g. after loading the workspace.
  useEffect(() => {
    setDraft(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current.feeling, current.formative]);

  const clean = {
    feeling: draft.feeling.trim(),
    formative: draft.formative.trim(),
  };
  const valid = clean.feeling !== "" && clean.formative !== "";
  const changed =
    clean.feeling !== current.feeling || clean.formative !== current.formative;
  const isStandard =
    current.feeling === EMPLOYEE_INTRO_QUESTIONS.feeling &&
    current.formative === EMPLOYEE_INTRO_QUESTIONS.formative;

  const store = (next: typeof clean | null, message: string) => {
    setWorkspace(prev => {
      const { introQuestions: _old, ...rest } = prev;
      return next ? { ...rest, introQuestions: next } : rest;
    });
    setNotice(message);
  };
  const save = () => {
    if (!valid || !changed) return;
    const standard =
      clean.feeling === EMPLOYEE_INTRO_QUESTIONS.feeling &&
      clean.formative === EMPLOYEE_INTRO_QUESTIONS.formative;
    store(standard ? null : clean, "Die Einstiegsfragen wurden angepasst.");
  };

  return (
    <section
      className="panel intro-questions-card"
      aria-labelledby={`${id}-title`}
    >
      <div className="panel-heading">
        <div>
          <h2 id={`${id}-title`}>
            <MessageCircleHeart size={18} aria-hidden /> Einstiegsfragen
          </h2>
          <p>
            Diese zwei Fragen beantworten Mitarbeitende vorab in «Mein Bereich».
            Du siehst die Antworten, sobald das Gespräch beginnt.
          </p>
        </div>
      </div>
      {KEYS.map(key => (
        <label className="field" key={key}>
          {LABELS[key]}
          <textarea
            rows={2}
            maxLength={INTRO_QUESTION_MAX_LENGTH}
            value={draft[key]}
            onChange={e => {
              setDraft({ ...draft, [key]: e.target.value });
              setNotice("");
            }}
          />
        </label>
      ))}
      <p className="muted intro-questions-hint">
        Bereits geschriebene Antworten bleiben erhalten, auch wenn du eine Frage
        änderst. Die neue Frage sehen Mitarbeitende sofort, auch bei geplanten
        Gesprächen. Gespräche, bei denen du die Fragen in der Vorbereitung
        geändert hast, behalten ihre eigenen Fragen.
      </p>
      {notice && (
        <p className="sec-save-notice" role="status">
          <CheckCircle2 size={16} />
          {notice}
        </p>
      )}
      <div className="intro-questions-actions">
        <Button onClick={save} disabled={!valid || !changed}>
          Fragen speichern
        </Button>
        <Button
          variant="ghost"
          disabled={isStandard && !changed}
          onClick={() => {
            setDraft({ ...EMPLOYEE_INTRO_QUESTIONS });
            if (!isStandard)
              store(null, "Die Standardfragen sind wieder eingestellt.");
          }}
        >
          <RotateCcw size={15} />
          Standard wiederherstellen
        </Button>
      </div>
    </section>
  );
}
