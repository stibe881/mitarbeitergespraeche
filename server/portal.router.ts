import { z } from "zod";
import { protectedProcedure, router } from "./_core/trpc";
import { hrReviewInputSchema } from "../shared/hrSchema";
import {
  employeeInputSchema,
  idSchema,
  participantInputSchema,
  tokenSchema,
} from "./teamraum.schema";
import * as portal from "./portal.store";

const membership = z.object({ membershipId: idSchema }).strict();
const byId = z.object({ id: idSchema }).strict();
const version = z.number().int().min(1).max(100);
const revision = z.number().int().min(1).max(2_147_483_646);
const conversation = { revision, conversationId: idSchema };
export const portalRouter = router({
  access: protectedProcedure.query(({ ctx }) => portal.access(ctx.user)),
  landing: protectedProcedure.query(({ ctx }) => portal.landing(ctx.user)),
  invitations: protectedProcedure.query(({ ctx }) =>
    portal.invitations(ctx.user)
  ),
  invite: protectedProcedure
    .input(
      z
        .object({
          role: z.enum(["employee", "hr"]),
          personId: idSchema.optional(),
          email: z.email().max(320),
        })
        .strict()
    )
    .mutation(({ ctx, input }) => portal.invite(ctx.user, input)),
  accept: protectedProcedure
    .input(z.object({ token: tokenSchema }).strict())
    .mutation(({ ctx, input }) => portal.accept(ctx.user, input.token)),
  activate: protectedProcedure
    .input(byId)
    .mutation(({ ctx, input }) => portal.activate(ctx.user, input.id)),
  revoke: protectedProcedure
    .input(byId)
    .mutation(({ ctx, input }) => portal.revoke(ctx.user, input.id)),
  employee: protectedProcedure
    .input(membership)
    .query(({ ctx, input }) => portal.employee(ctx.user, input.membershipId)),
  employeeAgenda: protectedProcedure
    .input(
      z
        .object({
          membershipId: idSchema,
          conversationId: idSchema,
          text: z.string().trim().min(1).max(500),
          priority: z.enum(["normal", "high"]),
        })
        .strict()
    )
    .mutation(({ ctx, input }) => portal.employeeAgenda(ctx.user, input)),
  participantInputs: protectedProcedure
    .input(membership)
    .query(({ ctx, input }) =>
      portal.participantInputs(ctx.user, input.membershipId)
    ),
  participantInputSave: protectedProcedure
    .input(
      z
        .object({
          membershipId: idSchema,
          conversationId: idSchema,
          data: participantInputSchema,
        })
        .strict()
    )
    .mutation(({ ctx, input }) => portal.saveParticipantInput(ctx.user, input)),
  employeeTeamAgenda: protectedProcedure
    .input(
      z
        .object({
          membershipId: idSchema,
          meetingId: idSchema,
          text: z.string().trim().min(1).max(500),
          priority: z.enum(["normal", "high"]),
        })
        .strict()
    )
    .mutation(({ ctx, input }) => portal.employeeTeamAgenda(ctx.user, input)),
  employeeReview: protectedProcedure
    .input(
      z
        .object({
          membershipId: idSchema,
          conversationId: idSchema,
          review: hrReviewInputSchema,
        })
        .strict()
    )
    .mutation(({ ctx, input }) => portal.employeeReview(ctx.user, input)),
  meetingNotes: protectedProcedure
    .input(membership)
    .query(({ ctx, input }) =>
      portal.meetingNotes(ctx.user, input.membershipId)
    ),
  meetingNoteSave: protectedProcedure
    .input(
      z
        .object({
          membershipId: idSchema,
          conversationId: idSchema,
          note: z.string().max(20_000),
        })
        .strict()
    )
    .mutation(({ ctx, input }) => portal.saveMeetingNote(ctx.user, input)),
  employeeInputs: protectedProcedure
    .input(membership)
    .query(({ ctx, input }) =>
      portal.employeeInputs(ctx.user, input.membershipId)
    ),
  employeeInputSave: protectedProcedure
    .input(
      z
        .object({
          membershipId: idSchema,
          conversationId: idSchema,
          data: employeeInputSchema,
        })
        .strict()
    )
    .mutation(({ ctx, input }) => portal.saveEmployeeInput(ctx.user, input)),
  employeeAction: protectedProcedure
    .input(
      z
        .object({
          membershipId: idSchema,
          actionId: idSchema,
          progress: z.enum(["open", "in_progress", "blocked", "done"]),
          progressNote: z.string().max(2000),
          support: z.string().max(2000),
        })
        .strict()
    )
    .mutation(({ ctx, input }) => portal.updateEmployeeAction(ctx.user, input)),
  submissions: protectedProcedure.query(({ ctx }) =>
    portal.submissions(ctx.user)
  ),
  submit: protectedProcedure
    .input(z.object({ ...conversation, version }).strict())
    .mutation(({ ctx, input }) => portal.submit(ctx.user, input)),
  hrInbox: protectedProcedure
    .input(membership)
    .query(({ ctx, input }) => portal.hrInbox(ctx.user, input.membershipId)),
  hrDocument: protectedProcedure
    .input(
      z.object({ membershipId: idSchema, submissionId: idSchema }).strict()
    )
    .query(({ ctx, input }) =>
      portal.hrDocument(ctx.user, input.membershipId, input.submissionId)
    ),
  hrRespond: protectedProcedure
    .input(
      z
        .object({
          membershipId: idSchema,
          submissionId: idSchema,
          status: z.enum(["received", "needs_changes"]),
          response: z.string().max(10000),
        })
        .strict()
    )
    .mutation(({ ctx, input }) => portal.hrRespond(ctx.user, input)),
  audit: protectedProcedure
    .input(
      z.object({ offset: z.number().int().min(0).max(2_147_483_646) }).strict()
    )
    .query(({ ctx, input }) => portal.audit(ctx.user, input.offset)),
  archive: protectedProcedure
    .input(z.object(conversation).strict())
    .mutation(({ ctx, input }) => portal.archive(ctx.user, input)),
});
