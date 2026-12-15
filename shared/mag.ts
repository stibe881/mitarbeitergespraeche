/**
 * Catalogue of the MAG (Mitarbeitendengespräch) template. A topic is one numbered point of the
 * form (e.g. 5.1 Fachwissen). The manager picks topics onto the shared agenda; both sides then
 * write about them separately. Nothing in this file is personal data.
 */
export type MagTopic = {
  id: string;
  number: string;
  section: string;
  title: string;
  criteria: string[];
  /** Topics without a scale only take a note (the feedback to the manager). */
  rated: boolean;
  /**
   * Only the employee writes about this point (the feedback to the manager). The manager sees it
   * on the agenda but keeps no own assessment; the employee's text goes into the HR record.
   */
  employeeOnly: boolean;
};

export const MAG_SCALE = [
  "Erwartungen nicht erfüllt",
  "Erwartungen teilweise erfüllt",
  "Erwartungen mehrheitlich erfüllt",
  "Erwartungen voll erfüllt",
  "Erwartungen übertroffen",
] as const;

export const MAG_SCALE_HINT =
  "Die Basis bilden das Anforderungsprofil und die Aufgaben der aktuellen Stelle. Beurteilt wird jeweils das Kriterium als Ganzes. Die Notiz ist für differenzierte Ausführungen.";

export const MAG_SECTIONS = [
  { id: "5", title: "Fähigkeiten", hint: "" },
  { id: "6", title: "Arbeitsmethodik", hint: "" },
  { id: "7", title: "Zusammenarbeit", hint: "" },
  {
    id: "8",
    title: "Führung",
    hint: "Für Führungspersonen der Führungsebenen 1 bis 3",
  },
  { id: "9", title: "Rückmeldung an die vorgesetzte Person", hint: "" },
] as const;

const topic = (
  number: string,
  title: string,
  criteria: string[],
  rated = true,
  employeeOnly = false
): MagTopic => ({
  id: `mag-${number.replace(".", "-")}`,
  number,
  section: number.split(".")[0],
  title,
  criteria,
  rated,
  employeeOnly,
});

export const MAG_TOPICS: readonly MagTopic[] = [
  topic("5.1", "Fachwissen", [
    "Fachwissen haben, einsetzen und anwenden",
    "Fachwissen weitergeben",
    "Fachwissen erweitern und aktualisieren, Aus-, Fort- und Weiterbildung",
  ]),
  topic("5.2", "Sozialkompetenz", [
    "Konsensfähige Kommunikation",
    "Verantwortungsbewusstsein",
    "Umgang mit Anforderungen",
  ]),
  topic("5.3", "Selbstkompetenz", [
    "Einbringung von Ideen und Vorschlägen",
    "Selbstreflexion",
    "Selbständige Anpassung auf Veränderungen",
  ]),
  topic("5.4", "Belastbarkeit", [
    "Belastbarkeit in hektischen Zeiten",
    "Selbstkontrolle und Ruhe in Stresssituationen",
    "Konzentration auf das Wesentliche",
  ]),
  topic("5.5", "Flexibilität", [
    "Offenheit gegenüber neuen Denk- und Handlungsansätzen",
    "Rasche und selbständige Reaktion auf Veränderungen",
    "Optimismus",
  ]),
  topic("5.6", "Mittelnutzung", [
    "Unternehmerische Mittelnutzung",
    "Offenheit gegenüber neuen Mitteln und deren Nutzung",
    "Mitteleinsatz im Sinne der Klienten/-innen",
  ]),
  topic("6.1", "Arbeitsplanung", [
    "Einsatz von eigenen und fremden Ressourcen",
    "Optimierung der Planung, Organisation und Arbeitstechnik für den eigenen Aufgabenbereich",
    "Effizienz der Arbeitsplanung",
  ]),
  topic("6.2", "Arbeitstempo", [
    "Arbeitstempo",
    "Optimaler Einsatz vorhandener Infrastruktur und Systeme zur Leistungserbringung",
    "Optimierung der Arbeitsabläufe und -prozesse",
  ]),
  topic("6.3", "Arbeitsqualität", [
    "Inhaltlich korrekte Arbeitsresultate",
    "Einsatz für die qualitativen Ergebnisse der Organisation",
    "Nachhaltigkeit der Arbeit",
  ]),
  topic("7.1", "Verhalten gegenüber Kindern/Jugendlichen/Lernenden", [
    "Anregung der Motivation von Klienten/-innen",
    "Verhalten gegenüber Klienten/-innen",
    "Förderung und Forderung unter Berücksichtigung der jeweiligen Einschränkungen",
  ]),
  topic("7.2", "Verhalten gegenüber Mitarbeitenden/Team", [
    "Hilfsbereitschaft, Wohlwollen und Kollegialität",
    "Kritikfähigkeit und Konfliktfähigkeit",
    "Empathie, Respekt und angemessene Kommunikation",
  ]),
  topic("7.3", "Verhalten gegenüber vorgesetzter Person", [
    "Kooperation, Lösungsorientierung und Feedbackkultur",
    "Offenheit für Neues und Flexibilität",
    "Respekt und Vertrauen",
  ]),
  topic("8.1", "Organisation / Planung", [
    "Einsatz von eigenen und fremden Ressourcen",
    "Selbstorganisation, Durchblick und Überblick, Setzen von Prioritäten",
    "Unternehmerisches Denken, Umsetzung innerhalb der Gesetze und Rahmenbedingungen",
  ]),
  topic("8.2", "Innovation und Veränderung", [
    "Kreativität und Offenheit",
    "Zeitnahe Umsetzung eines Leistungsangebots",
    "Erkennen von Trends und Strömungen",
  ]),
  topic("8.3", "Führungsstärke", [
    "Einbringung von Ideen und Vorschlägen",
    "Verantwortungsbewusstsein, lösungsorientiertes Handeln",
    "Selbständige Reaktion auf Anpassungen",
  ]),
  topic("8.4", "Entscheidungsfähigkeit", [
    "Entscheide basieren auf nachvollziehbaren Grundlagen",
    "Umsetzung von unpopulären Entscheidungen",
    "Entscheidungen im Interesse der gesamten Organisation",
  ]),
  topic("8.5", "Mitarbeiterentwicklung und -förderung", [
    "Stärkung der Eigenverantwortung der Mitarbeitenden",
    "Erstellung und Kontrolle von Zielsetzungen und Entwicklungsmassnahmen mit den Mitarbeitenden",
    "Mitarbeiterentwicklung entsprechend der Strategie der Organisation",
  ]),
  topic(
    "9",
    "Rückmeldung an die vorgesetzte Person",
    [
      "Geht mit gutem Beispiel voran (Vorbildfunktion)",
      "Motiviert und unterstützt, entwickelt meine Stärken weiter",
      "Kommuniziert direkt und nimmt sich Zeit für konstruktive Rückmeldungen",
      "Verfügt über Methoden- und Sozialkompetenzen",
      "Spricht offen und proaktiv Konflikte an",
    ],
    false,
    true
  ),
];

const byId = new Map(MAG_TOPICS.map(item => [item.id, item]));
export const magTopic = (id: string | undefined): MagTopic | undefined =>
  id ? byId.get(id) : undefined;
export const isMagTopicId = (id: string) => byId.has(id);
/** Points only the employee fills in; see MagTopic.employeeOnly. */
export const isEmployeeOnlyTopic = (id: string | undefined) =>
  magTopic(id)?.employeeOnly === true;
/** The text a topic gets on the agenda. */
export const magAgendaText = (item: MagTopic) => `${item.number} ${item.title}`;

/** What an employee writes. It is stored apart from the workspace, so the manager never receives it. */
export type EmployeeItemInput = {
  rating: number | null;
  note: string;
  /**
   * The employee decided to share this remark with the manager (once the conversation has
   * started) and to have it appear in the HR record. The rating never leaves the employee.
   */
  shared?: boolean;
};
/**
 * The employee's «Einstieg». Unlike the rest of the input, the manager gets to read these two
 * answers once the conversation has started, so they live in their own field.
 */
export type EmployeeIntro = { feeling: string; formative: string };
/** The standard questions. The manager may reword them; see introQuestionsOf. */
export const EMPLOYEE_INTRO_QUESTIONS: EmployeeIntro = {
  feeling: "Wie geht es mir in meiner Aufgabe im SONNENBERG?",
  formative: "Was war im vergangenen Jahr besonders prägend oder wichtig?",
};
export const INTRO_QUESTION_MAX_LENGTH = 300;
type IntroQuestionSource = { introQuestions?: Partial<EmployeeIntro> } | null;
/**
 * The two questions in force. A conversation's own wording wins, then the workspace's, then the
 * standard.
 */
export function introQuestionsOf(
  workspace?: IntroQuestionSource,
  conversation?: IntroQuestionSource
): EmployeeIntro {
  const pick = (key: keyof EmployeeIntro) =>
    conversation?.introQuestions?.[key]?.trim() ||
    workspace?.introQuestions?.[key]?.trim() ||
    EMPLOYEE_INTRO_QUESTIONS[key];
  return { feeling: pick("feeling"), formative: pick("formative") };
}
export type EmployeeInput = {
  general: { wellbeing: string; other: string };
  /** Missing in input written before the Einstieg existed. */
  intro?: EmployeeIntro;
  items: Record<string, EmployeeItemInput>;
};
/**
 * How far the employee has come with preparing: nothing yet, started, or complete. Complete means
 * both Einstieg questions are answered and every rated agenda point has a rating. The free texts
 * («Was ich sonst noch sagen möchte», remarks, the feedback point) stay optional.
 */
export function employeeProgress(
  agenda: { id: string; topic?: string }[],
  input: EmployeeInput | undefined
): "none" | "started" | "complete" {
  if (!input) return "none";
  const written =
    input.general.wellbeing.trim() !== "" ||
    input.general.other.trim() !== "" ||
    !!input.intro?.feeling.trim() ||
    !!input.intro?.formative.trim() ||
    Object.keys(input.items).length > 0;
  if (!written) return "none";
  const introDone =
    !!input.intro?.feeling.trim() && !!input.intro?.formative.trim();
  const ratedDone = agenda.every(
    point =>
      !magTopic(point.topic)?.rated ||
      (input.items[point.id]?.rating ?? null) !== null
  );
  return introDone && ratedDone ? "complete" : "started";
}
export const emptyEmployeeInput = (): EmployeeInput => ({
  general: { wellbeing: "", other: "" },
  items: {},
});
/** What an additional participant writes per agenda point: agenda id -> text. */
export type ParticipantInput = { items: Record<string, string> };
export const emptyParticipantInput = (): ParticipantInput => ({ items: {} });
/** Maximum number of points on one agenda; the server enforces the same number. */
export const AGENDA_LIMIT = 100;
export const EMPLOYEE_INPUT_LIMITS = {
  text: 5000,
  items: 100,
} as const;
