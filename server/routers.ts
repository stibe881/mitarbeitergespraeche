import { COOKIE_NAME } from "@shared/const";
import { z } from "zod";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import {
  addAgendaInputSchema,
  conversationInputSchema,
  deleteInputSchema,
  hrCommandInputSchema,
  idSchema,
  reviewHrInputSchema,
  saveWorkspaceSchema,
  setActionInputSchema,
  tokenInputSchema,
} from "./teamraum.schema";
import { portalRouter } from "./portal.router";
import * as teamraum from "./teamraum.store";

export const appRouter = router({
  system: systemRouter,
  portal: portalRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  workspace: router({
    get: protectedProcedure.query(({ ctx }) =>
      teamraum.getWorkspace(ctx.user.id, ctx.user.name ?? "Vorgesetzte Person")
    ),
    save: protectedProcedure
      .input(saveWorkspaceSchema)
      .mutation(({ ctx, input }) =>
        teamraum.saveWorkspace(
          ctx.user.id,
          input.data,
          input.revision,
          ctx.user.name ?? "Vorgesetzte Person"
        )
      ),
  }),
  conversations: router({
    employeeIntro: protectedProcedure
      .input(z.object({ conversationId: idSchema }).strict())
      .query(({ ctx, input }) =>
        teamraum.employeeIntroFor(ctx.user.id, input.conversationId)
      ),
    sharedRemarks: protectedProcedure
      .input(z.object({ conversationId: idSchema }).strict())
      .query(({ ctx, input }) =>
        teamraum.sharedRemarksFor(ctx.user.id, input.conversationId)
      ),
    introAnswered: protectedProcedure
      .input(z.object({ conversationId: idSchema }).strict())
      .query(({ ctx, input }) =>
        teamraum.introAnswered(ctx.user.id, input.conversationId)
      ),
    participantInputs: protectedProcedure
      .input(z.object({ conversationId: idSchema }).strict())
      .query(({ ctx, input }) =>
        teamraum.participantInputsFor(ctx.user.id, input.conversationId)
      ),
    delete: protectedProcedure
      .input(deleteInputSchema)
      .mutation(({ ctx, input }) =>
        teamraum.deleteConversation(
          ctx.user.id,
          input.conversationId,
          input.revision,
          ctx.user.name ?? "Vorgesetzte Person"
        )
      ),
  }),
  hr: router({
    delete: protectedProcedure
      .input(deleteInputSchema)
      .mutation(({ ctx, input }) =>
        teamraum.deleteHrRecord(
          ctx.user.id,
          input.conversationId,
          input.revision,
          ctx.user.name ?? "Vorgesetzte Person"
        )
      ),
    command: protectedProcedure
      .input(hrCommandInputSchema)
      .mutation(({ ctx, input }) =>
        teamraum.commandHr(
          ctx.user.id,
          input.command,
          input.revision,
          ctx.user.name ?? "Vorgesetzte Person"
        )
      ),
  }),
  shares: router({
    create: protectedProcedure
      .input(conversationInputSchema)
      .mutation(({ ctx, input }) =>
        teamraum.createShare(
          ctx.user.id,
          input.conversationId,
          ctx.user.name ?? "Vorgesetzte Person"
        )
      ),
    get: publicProcedure
      .input(tokenInputSchema)
      .query(({ input }) => teamraum.getSharedConversation(input.token)),
    addAgenda: publicProcedure
      .input(addAgendaInputSchema)
      .mutation(({ input }) =>
        teamraum.addSharedAgenda(input.token, input.text, input.priority)
      ),
    confirm: publicProcedure
      .input(tokenInputSchema)
      .mutation(({ input }) => teamraum.confirmSharedConversation(input.token)),
    reviewHr: publicProcedure
      .input(reviewHrInputSchema)
      .mutation(({ input }) =>
        teamraum.reviewSharedHr(input.token, input.review)
      ),
    setAction: publicProcedure
      .input(setActionInputSchema)
      .mutation(({ input }) =>
        teamraum.setSharedAction(input.token, input.actionId, input.done)
      ),
    revoke: protectedProcedure
      .input(conversationInputSchema)
      .mutation(({ ctx, input }) =>
        teamraum.revokeShares(
          ctx.user.id,
          input.conversationId,
          ctx.user.name ?? "Vorgesetzte Person"
        )
      ),
  }),
});

export type AppRouter = typeof appRouter;
