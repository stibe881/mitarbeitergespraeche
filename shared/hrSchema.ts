import { z } from "zod";
import { OPENING_MAX_LENGTH } from "./teamraum";
import {
  COMPANY_LOGO_MAX_LENGTH,
  hrMissingFields,
  isEmbeddedCompanyLogo,
} from "./hr";
import type {
  HrCommand,
  HrContent,
  HrHandover,
  HrRecord,
  HrReview,
  HrTopic,
  HrReviewInput,
  HrVersion,
} from "./hr";

export const HR_LIMITS = {
  goals: 30,
  versions: 100,
  handovers: 100,
  topics: 100,
} as const;
const id = z.string().trim().min(1).max(128);
const revision = z.number().int().min(1).max(2_147_483_646);
const versionNumber = z.number().int().min(1).max(HR_LIMITS.versions);
const shortText = z.string().max(200);
const text = z.string().max(10_000);
export const hrDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Ungültiges Datum.")
  .refine(value => {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return (
      Number.isFinite(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value
    );
  }, "Ungültiges Datum.");
const draftDate = z.union([z.literal(""), hrDateSchema]);
const instant = z.iso.datetime({ offset: true });
const outcome = z.enum(["acknowledged", "disagreed", "changes_requested"]);
const channel = z.enum(["email", "hr_system", "paper", "other"]);

export const companyLogoSchema = z
  .string()
  .max(COMPANY_LOGO_MAX_LENGTH)
  .refine(
    isEmbeddedCompanyLogo,
    "Bitte ein eingebettetes PNG- oder JPEG-Logo verwenden (maximal 350 000 Zeichen)."
  );

export const hrGoalSchema = z
  .object({
    // Prefixing goal IDs with 'hr-' must still fit the workspace action ID limit.
    id: z.string().trim().min(1).max(125),
    title: z.string().max(500),
    successCriteria: z.string().max(2000),
    owner: z.enum(["manager", "employee"]),
    due: draftDate,
    support: z.string().max(2000),
  })
  .strict();

const hrTopicSchema = z
  .object({
    id: z.string().trim().min(1).max(128),
    title: z.string().max(500),
    text,
    employeeText: text.optional(),
    employeeShared: z.literal(true).optional(),
  })
  .strict() satisfies z.ZodType<HrTopic>;

/** Empty fields are valid in internal drafts; completeness is checked before publication. */
export const hrContentSchema = z
  .object({
    companyName: shortText,
    companyLogo: companyLogoSchema.optional(),
    employeeName: shortText,
    employeeNumber: shortText,
    department: shortText,
    role: shortText,
    managerName: shortText,
    conversationDate: draftDate,
    conversationType: shortText,
    periodStart: draftDate,
    periodEnd: draftDate,
    opening: z.string().max(OPENING_MAX_LENGTH).optional(),
    summary: text,
    achievements: text,
    challenges: text,
    managerFeedback: text,
    employeeFeedback: text,
    development: text,
    topics: z.array(hrTopicSchema).max(HR_LIMITS.topics).optional(),
    goals: z.array(hrGoalSchema).max(HR_LIMITS.goals),
    employeeStatement: text,
  })
  .strict()
  .superRefine((content, ctx) => {
    const topicIds = (content.topics ?? []).map(topic => topic.id);
    if (new Set(topicIds).size !== topicIds.length)
      ctx.addIssue({
        code: "custom",
        path: ["topics"],
        message: "Themen-IDs müssen eindeutig sein.",
      });
    if (
      new Set(content.goals.map(goal => goal.id)).size !== content.goals.length
    )
      ctx.addIssue({
        code: "custom",
        path: ["goals"],
        message: "Ziel-IDs müssen eindeutig sein.",
      });
  }) satisfies z.ZodType<HrContent>;

export const hrReviewInputSchema = z
  .object({
    draftRevision: revision,
    outcome,
    statement: text,
    changeRequest: text,
  })
  .strict()
  .superRefine((review, ctx) => {
    if (review.outcome === "changes_requested" && !review.changeRequest.trim())
      ctx.addIssue({
        code: "custom",
        path: ["changeRequest"],
        message: "Bitte den Änderungswunsch angeben.",
      });
  }) satisfies z.ZodType<HrReviewInput>;

export const hrReviewSchema = z
  .object({
    draftRevision: revision,
    outcome,
    statement: text,
    changeRequest: text,
    reviewedAt: instant,
    reviewerName: shortText.trim().min(1),
    method: z.enum(["personal_link", "demo", "account"]),
  })
  .strict()
  .superRefine((review, ctx) => {
    if (review.outcome === "changes_requested" && !review.changeRequest.trim())
      ctx.addIssue({
        code: "custom",
        path: ["changeRequest"],
        message: "Bitte den Änderungswunsch angeben.",
      });
  }) satisfies z.ZodType<HrReview>;

export const hrVersionSchema = z
  .object({
    version: versionNumber,
    content: hrContentSchema,
    finalizedAt: instant,
    finalizedBy: shortText.trim().min(1),
    review: hrReviewSchema,
    correctionReason: text,
  })
  .strict()
  .superRefine((version, ctx) => {
    if (hrMissingFields(version.content).length)
      ctx.addIssue({
        code: "custom",
        path: ["content"],
        message: "Das finale Protokoll ist unvollständig.",
      });
    if (version.review.outcome === "changes_requested")
      ctx.addIssue({
        code: "custom",
        path: ["review"],
        message:
          "Ein Änderungswunsch muss vor der Finalisierung bearbeitet werden.",
      });
    if (version.content.employeeStatement !== version.review.statement)
      ctx.addIssue({
        code: "custom",
        path: ["content", "employeeStatement"],
        message: "Stellungnahme und Prüfung stimmen nicht überein.",
      });
    if (version.version > 1 && !version.correctionReason.trim())
      ctx.addIssue({
        code: "custom",
        path: ["correctionReason"],
        message: "Eine Korrektur benötigt eine Begründung.",
      });
  }) satisfies z.ZodType<HrVersion>;

export const hrHandoverSchema = z
  .object({
    version: versionNumber,
    recipient: z.string().trim().min(1).max(500),
    handedOverAt: hrDateSchema,
    channel,
    reference: z.string().max(2000),
    recordedAt: instant,
    recordedBy: shortText.trim().min(1),
  })
  .strict() satisfies z.ZodType<HrHandover>;

export const hrRecordSchema = z
  .object({
    required: z.boolean(),
    status: z.enum([
      "draft",
      "review",
      "changes_requested",
      "reviewed",
      "finalized",
      "submitted",
    ]),
    draft: hrContentSchema,
    draftRevision: revision,
    review: hrReviewSchema.optional(),
    reviewRequestedAt: instant.optional(),
    versions: z.array(hrVersionSchema).max(HR_LIMITS.versions),
    handovers: z.array(hrHandoverSchema).max(HR_LIMITS.handovers),
    correctionReason: text,
  })
  .strict()
  .superRefine((record, ctx) => {
    const fail = (path: (string | number)[], message: string) =>
      ctx.addIssue({ code: "custom", path, message });
    record.versions.forEach((version, index) => {
      if (version.version !== index + 1)
        fail(
          ["versions", index, "version"],
          "Versionsnummern müssen fortlaufend sein."
        );
    });
    if (
      new Set(record.handovers.map(item => item.version)).size !==
      record.handovers.length
    )
      fail(
        ["handovers"],
        "Eine Übergabe kann pro Version nur einmal dokumentiert werden."
      );
    record.handovers.forEach((handover, index) => {
      if (
        !record.versions.some(version => version.version === handover.version)
      )
        fail(["handovers", index, "version"], "Die finale Version fehlt.");
      if (handover.handedOverAt > handover.recordedAt.slice(0, 10))
        fail(
          ["handovers", index, "handedOverAt"],
          "Das Übergabedatum darf nicht in der Zukunft liegen."
        );
    });
    if (record.versions.length && !record.required)
      fail(["required"], "Finale HR-Protokolle bleiben erforderlich.");
    if (record.review && record.review.draftRevision !== record.draftRevision)
      fail(["review"], "Die Prüfung gehört nicht zum aktuellen Entwurf.");
    if (
      ["reviewed", "changes_requested", "finalized", "submitted"].includes(
        record.status
      ) &&
      !record.review
    )
      fail(["review"], "Die Prüfung fehlt.");
    if (["draft", "review"].includes(record.status) && record.review)
      fail(
        ["review"],
        "Für diesen Status darf keine abgeschlossene Prüfung vorliegen."
      );
    if (
      [
        "review",
        "reviewed",
        "changes_requested",
        "finalized",
        "submitted",
      ].includes(record.status)
    ) {
      if (!record.required)
        fail(
          ["required"],
          "Ein freigegebenes HR-Protokoll muss erforderlich sein."
        );
      if (hrMissingFields(record.draft).length)
        fail(["draft"], "Das freigegebene Protokoll ist unvollständig.");
    }
    if (
      record.status === "changes_requested" &&
      record.review?.outcome !== "changes_requested"
    )
      fail(["review", "outcome"], "Der Änderungswunsch fehlt.");
    if (
      ["reviewed", "finalized", "submitted"].includes(record.status) &&
      record.review?.outcome === "changes_requested"
    )
      fail(
        ["review", "outcome"],
        "Der Änderungswunsch muss zuerst bearbeitet werden."
      );
    if (
      ["finalized", "submitted"].includes(record.status) &&
      !record.versions.length
    )
      fail(["versions"], "Die finale Version fehlt.");
    if (
      record.review &&
      record.draft.employeeStatement !== record.review.statement
    )
      fail(
        ["draft", "employeeStatement"],
        "Stellungnahme und Prüfung stimmen nicht überein."
      );
  }) satisfies z.ZodType<HrRecord>;

export const hrCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("create"), conversationId: id }).strict(),
  z
    .object({
      type: z.literal("save"),
      conversationId: id,
      content: hrContentSchema,
    })
    .strict(),
  z.object({ type: z.literal("requestReview"), conversationId: id }).strict(),
  z.object({ type: z.literal("reopen"), conversationId: id }).strict(),
  z.object({ type: z.literal("finalize"), conversationId: id }).strict(),
  z
    .object({
      type: z.literal("correct"),
      conversationId: id,
      reason: text.trim().min(1),
    })
    .strict(),
  z
    .object({
      type: z.literal("setRequired"),
      conversationId: id,
      required: z.boolean(),
    })
    .strict(),
  z
    .object({
      type: z.literal("handover"),
      conversationId: id,
      version: versionNumber,
      recipient: z.string().trim().min(1).max(500),
      handedOverAt: hrDateSchema,
      channel,
      reference: z.string().max(2000),
    })
    .strict(),
]) satisfies z.ZodType<HrCommand>;
