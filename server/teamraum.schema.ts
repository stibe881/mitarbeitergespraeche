import { z } from "zod";
import {
  companyLogoSchema,
  hrCommandSchema,
  hrRecordSchema,
  hrReviewInputSchema,
} from "../shared/hrSchema";
import type { CompanySettings } from "../shared/collaboration";
import {
  AGENDA_LIMIT,
  EMPLOYEE_INPUT_LIMITS,
  INTRO_QUESTION_MAX_LENGTH,
  MAG_CRITERIA_LIMIT,
  type MagTemplate,
  MAG_CUSTOM_LIMIT,
  currentAgendaText,
  isMagTopicId,
  type EmployeeInput,
  type ParticipantInput,
} from "../shared/mag";
import { OPENING_MAX_LENGTH } from "../shared/teamraum";
import type {
  ActionItem,
  AgendaItem,
  Conversation,
  Note,
  Participant,
  Person,
  TeamAgendaItem,
  TeamMeeting,
  TeamMeetingTemplate,
  Template,
  Workspace,
} from "../shared/teamraum";

export const LIMITS = {
  people: 200,
  conversations: 1000,
  actions: 2000,
  templates: 50,
  teamMeetings: 500,
  participants: 30,
  agenda: AGENDA_LIMIT,
  notes: 200,
  topics: 100,
  workspaceBytes: 2 * 1024 * 1024,
} as const;

export const idSchema = z.string().trim().min(1).max(128);
export const revisionSchema = z.number().int().min(0).max(2_147_483_646);
export const tokenSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/, "Ungültiges Freigabeformat.");
const shortText = z.string().max(200);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(value => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return (
      Number.isFinite(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value
    );
  }, "Ungültiges Datum.");
const instant = z.iso.datetime({ offset: true });
const scheduledDate = z.union([
  instant,
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/)
    .refine(value => {
      const day = value.slice(0, 10);
      const parsed = new Date(`${day}T00:00:00.000Z`);
      return (
        Number.isFinite(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === day &&
        (!value.includes("T") ||
          (Number(value.slice(11, 13)) < 24 &&
            Number(value.slice(14, 16)) < 60))
      );
    }, "Ungültiger Gesprächstermin."),
]);
const conversationType = z.enum([
  "Weekly 1-on-1",
  "Entwicklungsgespräch",
  "Jahresgespräch",
  "Onboarding",
]);

export const personSchema = z
  .object({
    id: idSchema,
    name: shortText.trim().min(1),
    role: shortText,
    email: z.string().max(320),
    employeeNumber: shortText.optional(),
    department: shortText.optional(),
    initials: z.string().max(12),
    color: z.string().max(64),
    focus: z.string().max(2000),
    lastMeeting: date.nullable(),
  })
  .strict() satisfies z.ZodType<Person>;

export const employeeInputSchema = z
  .object({
    general: z
      .object({
        wellbeing: z.string().max(EMPLOYEE_INPUT_LIMITS.text),
        other: z.string().max(EMPLOYEE_INPUT_LIMITS.text),
      })
      .strict(),
    intro: z
      .object({
        feeling: z.string().max(EMPLOYEE_INPUT_LIMITS.text),
        formative: z.string().max(EMPLOYEE_INPUT_LIMITS.text),
      })
      .strict()
      .optional(),
    items: z
      .record(
        idSchema,
        z
          .object({
            rating: z.number().int().min(1).max(5).nullable(),
            note: z.string().max(EMPLOYEE_INPUT_LIMITS.text),
            shared: z.boolean().optional(),
          })
          .strict()
      )
      .refine(
        items => Object.keys(items).length <= EMPLOYEE_INPUT_LIMITS.items,
        "Zu viele Einträge."
      ),
  })
  .strict() satisfies z.ZodType<EmployeeInput>;

export const participantInputSchema = z
  .object({
    items: z
      .record(idSchema, z.string().max(EMPLOYEE_INPUT_LIMITS.text))
      .refine(
        items => Object.keys(items).length <= EMPLOYEE_INPUT_LIMITS.items,
        "Zu viele Einträge."
      ),
  })
  .strict() satisfies z.ZodType<ParticipantInput>;

export const participantSchema = z
  .object({
    personId: idSchema,
    access: z.enum(["present", "view", "write"]),
  })
  .strict() satisfies z.ZodType<Participant>;

export const agendaSchema = z
  .object({
    id: idSchema,
    text: z.string().trim().min(1).max(500),
    author: z.enum(["manager", "employee"]),
    priority: z.enum(["normal", "high"]),
    done: z.boolean(),
    topic: z
      .string()
      .max(40)
      .refine(isMagTopicId, "Unbekanntes Thema der MAG-Vorlage.")
      .optional(),
    managerRating: z.number().int().min(1).max(5).optional(),
    managerNote: z.string().max(EMPLOYEE_INPUT_LIMITS.text).optional(),
  })
  .strict()
  // Points added before the renumbering carry their old number in the text.
  .transform(item => ({
    ...item,
    text: currentAgendaText(item.topic, item.text),
  })) satisfies z.ZodType<AgendaItem, AgendaItem>;

export const noteSchema = z
  .object({
    id: idSchema,
    text: z.string().max(10_000),
    visibility: z.enum(["shared", "private"]),
    tag: z.enum(["feedback", "entwicklung", "massnahme", "hr"]),
    createdAt: instant,
  })
  .strict() satisfies z.ZodType<Note>;

export const conversationSchema = z
  .object({
    id: idSchema,
    personId: idSchema,
    participants: z
      .array(participantSchema)
      .max(LIMITS.participants)
      .optional(),
    type: conversationType,
    title: shortText.trim().min(1),
    date: scheduledDate,
    duration: z.number().int().min(5).max(480),
    location: z.string().max(500),
    status: z.enum(["planned", "active", "completed"]),
    agenda: z.array(agendaSchema).max(LIMITS.agenda),
    notes: z.array(noteSchema).max(LIMITS.notes),
    opening: z.string().max(OPENING_MAX_LENGTH).optional(),
    introQuestions: z
      .object({
        feeling: z.string().trim().min(1).max(INTRO_QUESTION_MAX_LENGTH),
        formative: z.string().trim().min(1).max(INTRO_QUESTION_MAX_LENGTH),
      })
      .strict()
      .optional(),
    introNotes: z
      .object({
        feeling: z.string().max(OPENING_MAX_LENGTH).optional(),
        formative: z.string().max(OPENING_MAX_LENGTH).optional(),
      })
      .strict()
      .optional(),
    meetingNote: z.string().max(20000).optional(),
    preparationDeadline: scheduledDate.optional(),
    preparedAt: instant.optional(),
    hrRemovedAt: instant.optional(),
    energy: z.number().int().min(1).max(5).optional(),
    workload: z.string().max(2000).optional(),
    blocker: z.string().max(2000).optional(),
    confirmedAt: instant.optional(),
    completedAt: instant.optional(),
    archivedAt: instant.optional(),
    hr: hrRecordSchema.optional(),
  })
  .strict() satisfies z.ZodType<Conversation>;

export const teamAgendaSchema = z
  .object({
    id: idSchema,
    text: z.string().trim().min(1).max(500),
    author: z.enum(["manager", "employee"]),
    proposedBy: idSchema.optional(),
    priority: z.enum(["normal", "high"]),
    done: z.boolean(),
  })
  .strict() satisfies z.ZodType<TeamAgendaItem>;

export const teamMeetingSchema = z
  .object({
    id: idSchema,
    title: shortText.trim().min(1),
    date: scheduledDate,
    duration: z.number().int().min(5).max(480),
    location: z.string().max(500),
    status: z.enum(["planned", "completed"]),
    participantIds: z.array(idSchema).max(LIMITS.people),
    agenda: z.array(teamAgendaSchema).max(LIMITS.agenda),
    notes: z.array(noteSchema).max(LIMITS.notes),
    completedAt: instant.optional(),
    archivedAt: instant.optional(),
  })
  .strict() satisfies z.ZodType<TeamMeeting>;

export const teamMeetingTemplateSchema = z
  .object({
    description: z.string().max(2000),
    duration: z.number().int().min(5).max(480),
    topics: z.array(z.string().max(500)).max(LIMITS.topics),
  })
  .strict() satisfies z.ZodType<TeamMeetingTemplate>;

export const magTopicSchema = z
  .object({
    id: z.string().regex(/^custom-[a-z0-9-]{4,40}$/),
    number: z.string().regex(/^[1-5]\.\d{1,3}$/),
    section: z.string().regex(/^[1-4]$/),
    title: z.string().trim().min(1).max(120),
    criteria: z
      .array(z.string().trim().min(1).max(200))
      .min(1)
      .max(MAG_CRITERIA_LIMIT),
    rated: z
      .boolean()
      .refine(value => value, "Eigene Punkte haben eine Skala."),
    employeeOnly: z
      .boolean()
      .refine(
        value => !value,
        "Eigene Punkte sind nicht nur für Mitarbeitende."
      ),
  })
  .strict()
  .refine(item => item.number.startsWith(`${item.section}.`), {
    message: "Die Nummer passt nicht zum Abschnitt.",
  });
export const magTemplateSchema = z
  .object({
    custom: z
      .array(magTopicSchema)
      .max(MAG_CUSTOM_LIMIT)
      .refine(
        items => new Set(items.map(item => item.id)).size === items.length,
        "Doppelte Punkte."
      ),
    hidden: z
      .array(z.string().max(40).refine(isMagTopicId))
      .max(MAG_CUSTOM_LIMIT + 40),
  })
  .strict() satisfies z.ZodType<MagTemplate>;

export const actionSchema = z
  .object({
    id: idSchema,
    personId: idSchema,
    conversationId: idSchema,
    title: z.string().trim().min(1).max(500),
    owner: z.enum(["manager", "employee"]),
    due: date,
    done: z.boolean(),
    progress: z.enum(["open", "in_progress", "blocked", "done"]).optional(),
    progressNote: z.string().max(2000).optional(),
    support: z.string().max(2000).optional(),
  })
  .strict() satisfies z.ZodType<ActionItem>;

export const templateSchema = z
  .object({
    id: idSchema,
    name: conversationType,
    description: z.string().max(2000),
    duration: z.number().int().min(5).max(480),
    topics: z.array(z.string().max(500)).max(LIMITS.topics),
    color: z.string().max(64),
  })
  .strict() satisfies z.ZodType<Template>;

export const companySettingsSchema = z
  .object({
    name: shortText,
    logoDataUrl: z.union([z.literal(""), companyLogoSchema]),
    defaultDepartment: shortText,
    hrRequired: z
      .object({
        "Weekly 1-on-1": z.boolean(),
        Entwicklungsgespräch: z.boolean(),
        Jahresgespräch: z.boolean(),
        Onboarding: z.boolean(),
      })
      .strict(),
    retentionMonths: z.number().int().min(12).max(120),
    reminders: z
      .object({
        enabled: z.boolean(),
        leadDays: z.number().int().min(0).max(30),
        reviewDays: z.number().int().min(1).max(30),
      })
      .strict(),
  })
  .strict() satisfies z.ZodType<CompanySettings>;

export const workspaceSchema = z
  .object({
    people: z.array(personSchema).max(LIMITS.people),
    conversations: z.array(conversationSchema).max(LIMITS.conversations),
    actions: z.array(actionSchema).max(LIMITS.actions),
    templates: z.array(templateSchema).max(LIMITS.templates),
    teamMeetings: z
      .array(teamMeetingSchema)
      .max(LIMITS.teamMeetings)
      .optional(),
    teamMeetingTemplate: teamMeetingTemplateSchema.optional(),
    magTemplate: magTemplateSchema.optional(),
    introQuestions: z
      .object({
        feeling: z.string().trim().min(1).max(INTRO_QUESTION_MAX_LENGTH),
        formative: z.string().trim().min(1).max(INTRO_QUESTION_MAX_LENGTH),
      })
      .strict()
      .optional(),
    company: companySettingsSchema.optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const fail = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: "custom", path, message });
    const unique = (items: { id: string }[], path: (string | number)[]) => {
      if (new Set(items.map(item => item.id)).size !== items.length)
        fail(path, "IDs müssen eindeutig sein.");
    };
    unique(data.people, ["people"]);
    unique(data.conversations, ["conversations"]);
    unique(data.actions, ["actions"]);
    unique(data.templates, ["templates"]);
    const people = new Set(data.people.map(person => person.id));
    const conversations = new Map(
      data.conversations.map(conversation => [conversation.id, conversation])
    );
    data.conversations.forEach((conversation, index) => {
      if (!people.has(conversation.personId))
        fail(
          ["conversations", index, "personId"],
          "Person fehlt im Workspace."
        );
      const extra = conversation.participants ?? [];
      if (
        new Set(extra.map(item => item.personId)).size !== extra.length ||
        extra.some(
          item =>
            item.personId === conversation.personId ||
            !people.has(item.personId)
        )
      )
        fail(
          ["conversations", index, "participants"],
          "Weitere Personen müssen im Team sein und dürfen nur einmal vorkommen."
        );
      unique(conversation.agenda, ["conversations", index, "agenda"]);
      unique(conversation.notes, ["conversations", index, "notes"]);
    });
    (data.teamMeetings ?? []).forEach((meeting, index) => {
      const path = ["teamMeetings", index];
      if (
        new Set(meeting.participantIds).size !==
          meeting.participantIds.length ||
        meeting.participantIds.some(id => !people.has(id))
      )
        fail([...path, "participantIds"], "Teilnehmende müssen im Team sein.");
      unique(meeting.agenda, [...path, "agenda"]);
      unique(meeting.notes, [...path, "notes"]);
      if (
        meeting.agenda.some(
          item => item.proposedBy && !people.has(item.proposedBy)
        )
      )
        fail([...path, "agenda"], "Vorschlag stammt von unbekannter Person.");
    });
    unique(data.teamMeetings ?? [], ["teamMeetings"]);
    data.actions.forEach((action, index) => {
      const conversation = conversations.get(action.conversationId);
      if (
        !conversation ||
        conversation.personId !== action.personId ||
        !people.has(action.personId)
      ) {
        fail(
          ["actions", index],
          "Massnahme muss zur Person und zum Gespräch gehören."
        );
      }
    });
    if (Buffer.byteLength(JSON.stringify(data), "utf8") > LIMITS.workspaceBytes)
      fail([], "Workspace ist zu gross (maximal 2 MiB).");
  }) satisfies z.ZodType<Workspace>;

export const saveWorkspaceSchema = z
  .object({ data: workspaceSchema, revision: revisionSchema })
  .strict();
export const conversationInputSchema = z
  .object({ conversationId: idSchema })
  .strict();
export const deleteInputSchema = z
  .object({ conversationId: idSchema, revision: revisionSchema })
  .strict();
export const tokenInputSchema = z.object({ token: tokenSchema }).strict();
export const addAgendaInputSchema = z
  .object({
    token: tokenSchema,
    text: z.string().trim().min(1).max(500),
    priority: z.enum(["normal", "high"]),
  })
  .strict();
export const setActionInputSchema = z
  .object({ token: tokenSchema, actionId: idSchema, done: z.boolean() })
  .strict();

export const hrCommandInputSchema = z
  .object({ revision: revisionSchema, command: hrCommandSchema })
  .strict();
export const reviewHrInputSchema = z
  .object({ token: tokenSchema, review: hrReviewInputSchema })
  .strict();
