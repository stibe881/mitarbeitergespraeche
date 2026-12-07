import type {
  Workspace,
  Conversation,
  ConversationType,
} from "@shared/teamraum";
import { initialHr } from "@shared/hr";
const day = (offset: number, hour = 10) => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  date.setHours(hour, 0, 0, 0);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00`;
};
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
export function createDemo(): Workspace {
  const people: Workspace["people"] = [
    {
      id: "p1",
      name: "Lena Weber",
      role: "Product Designer",
      email: "lena@example.test",
      initials: "LW",
      color: "pink",
      focus: "Design-System weiterentwickeln",
      lastMeeting: day(-7).slice(0, 10),
    },
    {
      id: "p2",
      name: "Jonas Keller",
      role: "Frontend Developer",
      email: "jonas@example.test",
      initials: "JK",
      color: "blue",
      focus: "Technische Verantwortung übernehmen",
      lastMeeting: day(-7).slice(0, 10),
    },
    {
      id: "p3",
      name: "Sarah Müller",
      role: "Product Manager",
      email: "sarah@example.test",
      initials: "SM",
      color: "sage",
      focus: "Roadmap & Stakeholder-Kommunikation",
      lastMeeting: day(-14).slice(0, 10),
    },
    {
      id: "p4",
      name: "David Fischer",
      role: "Backend Developer",
      email: "david@example.test",
      initials: "DF",
      color: "amber",
      focus: "API-Performance optimieren",
      lastMeeting: day(-10).slice(0, 10),
    },
    {
      id: "p5",
      name: "Nora Schmid",
      role: "Marketing Manager",
      email: "nora@example.test",
      initials: "NS",
      color: "purple",
      focus: "Kampagnenplanung Q1",
      lastMeeting: day(-6).slice(0, 10),
    },
    {
      id: "p6",
      name: "Marco Steiner",
      role: "Customer Success",
      email: "marco@example.test",
      initials: "MS",
      color: "teal",
      focus: "Kundenfeedback ins Team bringen",
      lastMeeting: day(-8).slice(0, 10),
    },
    {
      id: "p7",
      name: "Anna Berger",
      role: "UX Researcher",
      email: "anna@example.test",
      initials: "AB",
      color: "peach",
      focus: "Research-Prozess etablieren",
      lastMeeting: day(-12).slice(0, 10),
    },
    {
      id: "p8",
      name: "Tim Baumann",
      role: "Data Analyst",
      email: "tim@example.test",
      initials: "TB",
      color: "slate",
      focus: "Gut im neuen Team ankommen",
      lastMeeting: day(-4).slice(0, 10),
    },
  ];
  const make = (
    id: string,
    personId: string,
    type: ConversationType,
    offset: number,
    hour: number
  ): Conversation => ({
    id,
    personId,
    type,
    title: type,
    date: day(offset, hour),
    duration: type === "Weekly 1-on-1" ? 30 : 60,
    location: "Besprechungsraum «Birke»",
    status: "planned",
    agenda: defaultTemplates
      .find(t => t.name === type)!
      .topics.map((text, i) => ({
        id: `${id}-a${i}`,
        text,
        author: i === 1 ? "employee" : "manager",
        priority: i === 1 ? "high" : "normal",
        done: false,
      })),
    notes: [],
  });
  const conversations = [
    make("c1", "p1", "Weekly 1-on-1", 0, 10),
    make("c2", "p2", "Entwicklungsgespräch", 0, 14),
    make("c3", "p3", "Weekly 1-on-1", 1, 11),
    make("c4", "p4", "Weekly 1-on-1", 2, 10),
    make("c5", "p5", "Jahresgespräch", 3, 14),
    make("c6", "p6", "Weekly 1-on-1", 4, 9),
  ];
  const previous = people.slice(0, 6).map((person, i) => {
    const c = make(`past${i}`, person.id, "Weekly 1-on-1", -7 - i, 10);
    c.status = "completed";
    c.completedAt = new Date(c.date).toISOString();
    c.agenda = c.agenda.map(a => ({ ...a, done: true }));
    c.notes = [
      {
        id: `n${i}`,
        text:
          i === 0
            ? "Das neue Design-System nimmt Form an. Lena möchte mehr Zeit für die Dokumentation einplanen."
            : "Guter Fortschritt bei den aktuellen Schwerpunkten. Prioritäten für die nächste Woche gemeinsam geklärt.",
        visibility: "shared",
        tag: "feedback",
        createdAt: new Date(c.date).toISOString(),
      },
    ];
    return c;
  });
  const demo: Workspace = {
    people,
    conversations: [...conversations, ...previous],
    templates: structuredClone(defaultTemplates),
    actions: [
      {
        id: "ac1",
        personId: "p1",
        conversationId: "past0",
        title: "Design-System dokumentieren",
        owner: "employee",
        due: day(-2).slice(0, 10),
        done: false,
      },
      {
        id: "ac2",
        personId: "p2",
        conversationId: "past1",
        title: "Weiterbildungsmöglichkeiten recherchieren",
        owner: "manager",
        due: day(-1).slice(0, 10),
        done: false,
      },
      {
        id: "ac3",
        personId: "p3",
        conversationId: "past2",
        title: "Roadmap-Entwurf für Q1 abstimmen",
        owner: "employee",
        due: day(-3).slice(0, 10),
        done: false,
      },
      {
        id: "ac4",
        personId: "p1",
        conversationId: "past0",
        title: "Feedback zum neuen Prototyp einholen",
        owner: "manager",
        due: day(2).slice(0, 10),
        done: false,
      },
      {
        id: "ac5",
        personId: "p2",
        conversationId: "past1",
        title: "Tech-Talk im Team vorbereiten",
        owner: "employee",
        due: day(4).slice(0, 10),
        done: false,
      },
      {
        id: "ac6",
        personId: "p4",
        conversationId: "past3",
        title: "API-Metriken gemeinsam überprüfen",
        owner: "employee",
        due: day(3).slice(0, 10),
        done: false,
      },
      {
        id: "ac7",
        personId: "p5",
        conversationId: "past4",
        title: "Kampagnenziele für Q1 festhalten",
        owner: "employee",
        due: day(5).slice(0, 10),
        done: false,
      },
      {
        id: "ac8",
        personId: "p6",
        conversationId: "past5",
        title: "Kundenfeedback zusammenfassen",
        owner: "employee",
        due: day(1).slice(0, 10),
        done: false,
      },
      {
        id: "ac9",
        personId: "p3",
        conversationId: "past2",
        title: "Stakeholder-Feedback eingeholt",
        owner: "employee",
        due: day(-4).slice(0, 10),
        done: true,
      },
      {
        id: "ac10",
        personId: "p4",
        conversationId: "past3",
        title: "Monitoring eingerichtet",
        owner: "employee",
        due: day(-5).slice(0, 10),
        done: true,
      },
    ],
  };
  // Explicitly fictional official example: no note or private content is auto-imported.
  const sample = demo.conversations.find(c => c.id === "past1")!;
  sample.type = "Entwicklungsgespräch";
  sample.hr = initialHr(demo, sample, "Stibe Gross (Demo)");
  Object.assign(sample.hr.draft, {
    companyName: "Muster AG (Demo)",
    employeeNumber: "DEMO-002",
    department: "Produktentwicklung",
    periodStart: day(-90).slice(0, 10),
    periodEnd: sample.date.slice(0, 10),
    summary:
      "Jonas hat seine technische Verantwortung erweitert. Im nächsten Quartal stehen Wissensweitergabe und eine gezielte Weiterbildung im Mittelpunkt.",
    achievements:
      "Komponenten vereinheitlicht und die Zusammenarbeit im Entwicklungsteam gestärkt.",
    challenges:
      "Wissensweitergabe braucht geschützte Zeit neben den laufenden Projekten.",
    managerFeedback:
      "Die technische Qualität und die transparente Kommunikation sind wertvoll für das Team.",
    employeeFeedback:
      "Klare Prioritäten und regelmässiges Feedback unterstützen die Entwicklung.",
    development:
      "Eine geeignete Weiterbildung auswählen und einen internen Tech-Talk vorbereiten.",
    goals: [
      {
        id: "ac5",
        title: "Tech-Talk im Team vorbereiten",
        successCriteria:
          "30-minütiger Tech-Talk durchgeführt; Unterlagen und Teamfeedback dokumentiert.",
        owner: "employee",
        due: day(30).slice(0, 10),
        support:
          "Zwei Stunden geschützte Vorbereitung pro Woche und Feedback der vorgesetzten Person.",
      },
    ],
  });
  return demo;
}
