import type { Workspace } from "@shared/teamraum";
export const defaultTemplates: Workspace["templates"] = [
  {
    id: "weekly",
    name: "Weekly 1-on-1",
    description:
      "Raum für Austausch, Fortschritte und alles, was gerade wichtig ist.",
    duration: 30,
    color: "sage",
    topics: [
      "Wie geht es dir gerade?",
      "Fortschritte & Herausforderungen",
      "Was brauchst du von mir?",
      "Nächste Schritte",
    ],
  },
  {
    id: "development",
    name: "Entwicklungsgespräch",
    description:
      "Stärken entdecken und gemeinsam die nächsten Schritte planen.",
    duration: 60,
    color: "purple",
    topics: [
      "Rückblick & persönliche Stärken",
      "Entwicklungsziele",
      "Unterstützung & Weiterbildung",
      "Konkrete nächste Schritte",
    ],
  },
  {
    id: "annual",
    name: "Jahresgespräch",
    description:
      "Gemeinsam zurückblicken. Mit klaren Zielen nach vorne schauen.",
    duration: 60,
    color: "amber",
    topics: [
      "Erfolge & Rückblick",
      "Gegenseitiges Feedback",
      "Ziele für das nächste Jahr",
      "Entwicklung & Vereinbarungen",
    ],
  },
  {
    id: "onboarding",
    name: "Onboarding",
    description: "Gut ankommen, Erwartungen klären und Verbindung schaffen.",
    duration: 45,
    color: "blue",
    topics: [
      "Ankommen im Team",
      "Rolle & Erwartungen",
      "Offene Fragen",
      "Unterstützung & nächste Schritte",
    ],
  },
];
export const emptyWorkspace = (): Workspace => ({
  people: [],
  conversations: [],
  actions: [],
  templates: structuredClone(defaultTemplates),
});
