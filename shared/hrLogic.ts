import type { Conversation, Workspace } from "./teamraum";
import type {
  HrCommand,
  HrContent,
  HrGoal,
  HrRecord,
  HrReviewInput,
} from "./hr";
import { hrMissingFields, initialHr, latestHrVersion } from "./hr";
import {
  HR_LIMITS,
  hrCommandSchema,
  hrContentSchema,
  hrRecordSchema,
  hrReviewInputSchema,
} from "./hrSchema";

const MAX_REVISION = 2_147_483_646;
function fail(message: string): never {
  throw new Error(message);
}
function requireRecord(conversation: Conversation): HrRecord {
  if (!conversation.hr) fail("Für dieses Gespräch fehlt das HR-Protokoll.");
  if (!hrRecordSchema.safeParse(conversation.hr).success)
    fail("Das HR-Protokoll ist ungültig.");
  return conversation.hr;
}
function requireStatus(record: HrRecord, allowed: HrRecord["status"][]) {
  if (!allowed.includes(record.status))
    fail("Diese Änderung ist im aktuellen Protokollstatus nicht möglich.");
}
function incrementRevision(record: HrRecord) {
  if (record.draftRevision >= MAX_REVISION)
    fail("Das Revisionslimit ist erreicht.");
  record.draftRevision += 1;
}
function clearReview(record: HrRecord) {
  delete record.review;
  delete record.reviewRequestedAt;
  record.status = "draft";
}
function validateReady(content: HrContent) {
  if (
    !hrContentSchema.safeParse(content).success ||
    hrMissingFields(content).length
  )
    fail(
      "Bitte alle Pflichtfelder und Ziele vollständig und gültig ausfüllen."
    );
}
function validateActorAndTime(name: string, now: string) {
  if (!name.trim() || name.trim().length > 200)
    fail("Die handelnde Person fehlt oder ist ungültig.");
  // Require an ISO instant without relying on platform- or Node-specific APIs.
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      now
    ) ||
    !Number.isFinite(Date.parse(now))
  )
    fail("Der Zeitstempel ist ungültig.");
}
function findConversation(
  workspace: Workspace,
  conversationId: string
): Conversation {
  const conversation = workspace.conversations.find(
    item => item.id === conversationId
  );
  if (
    !conversation ||
    !workspace.people.some(person => person.id === conversation.personId)
  )
    fail("Das Gespräch ist nicht verfügbar.");
  if (conversation.status !== "completed")
    fail("Das Gespräch muss zuerst abgeschlossen werden.");
  return conversation;
}

/** The same mapping is used by finalisation and by the editor's action importer. */
export function hrGoalActionId(
  workspace: Workspace,
  conversation: Conversation,
  goal: HrGoal
): string {
  const imported = workspace.actions.find(
    action =>
      action.id === goal.id &&
      action.conversationId === conversation.id &&
      action.personId === conversation.personId
  );
  return imported?.id ?? `hr-${goal.id}`;
}

/** Manager commands. The server supplies the authenticated actor; local use is explicitly a demo. */
export function applyHrCommand(
  workspace: Workspace,
  command: HrCommand,
  actorName: string,
  now: string = new Date().toISOString()
): Workspace {
  const parsed = hrCommandSchema.safeParse(command);
  if (!parsed.success)
    fail("Die HR-Eingaben sind ungültig oder unvollständig.");
  validateActorAndTime(actorName, now);
  const input = parsed.data;
  const next = structuredClone(workspace);
  const conversation = findConversation(next, input.conversationId);
  if (input.type === "create") {
    if (conversation.hr)
      fail("Für dieses Gespräch besteht bereits ein HR-Protokoll.");
    // Only identity/date metadata is prefilled. Neither private nor shared notes are auto-copied.
    conversation.hr = initialHr(next, conversation, actorName.trim());
    delete conversation.confirmedAt;
    delete conversation.hrRemovedAt;
    if (!hrRecordSchema.safeParse(conversation.hr).success)
      fail("Die Gesprächsdaten sind für das HR-Protokoll ungültig.");
    return next;
  }
  const record = requireRecord(conversation);
  switch (input.type) {
    case "save":
      requireStatus(record, ["draft", "changes_requested"]);
      incrementRevision(record);
      record.draft = structuredClone(input.content);
      clearReview(record);
      break;
    case "requestReview":
      requireStatus(record, ["draft"]);
      validateReady(record.draft);
      record.required = true;
      delete record.review;
      record.status = "review";
      record.reviewRequestedAt = now;
      break;
    case "reopen":
      requireStatus(record, ["review", "reviewed", "changes_requested"]);
      incrementRevision(record);
      clearReview(record);
      break;
    case "finalize": {
      requireStatus(record, ["reviewed"]);
      if (!record.required)
        fail("Das HR-Protokoll muss als erforderlich markiert sein.");
      validateReady(record.draft);
      if (
        !record.review ||
        record.review.draftRevision !== record.draftRevision ||
        record.review.outcome === "changes_requested"
      )
        fail(
          "Der aktuelle Entwurf muss zuerst durch die Mitarbeitenden geprüft werden."
        );
      if (record.versions.length >= HR_LIMITS.versions)
        fail("Das Versionslimit ist erreicht.");
      if (record.versions.length && !record.correctionReason.trim())
        fail("Eine Korrektur benötigt eine Begründung.");
      // Snapshot content and proof are detached from drafts and mutable workspace actions.
      record.versions.push({
        version: (latestHrVersion(record)?.version ?? 0) + 1,
        content: structuredClone(record.draft),
        review: structuredClone(record.review),
        finalizedAt: now,
        finalizedBy: actorName.trim(),
        correctionReason: record.correctionReason,
      });
      const targetIds = new Set<string>();
      for (const goal of record.draft.goals) {
        const id = hrGoalActionId(next, conversation, goal);
        if (targetIds.has(id))
          fail("Ziele müssen eindeutigen Massnahmen zugeordnet sein.");
        targetIds.add(id);
        const existing = next.actions.find(action => action.id === id);
        if (
          existing &&
          (existing.conversationId !== conversation.id ||
            existing.personId !== conversation.personId)
        )
          fail("Eine Ziel-ID ist bereits einem anderen Gespräch zugeordnet.");
        const action = {
          id,
          personId: conversation.personId,
          conversationId: conversation.id,
          title: goal.title.trim(),
          owner: goal.owner,
          due: goal.due,
          done: existing?.done ?? false,
          support: existing?.support ?? goal.support,
        };
        if (existing) Object.assign(existing, action);
        else next.actions.push(action);
      }
      record.status = "finalized";
      break;
    }
    case "correct": {
      requireStatus(record, ["finalized", "submitted"]);
      if (!input.reason.trim()) fail("Bitte die Korrektur begründen.");
      const latest = latestHrVersion(record);
      if (!latest) fail("Die finale Version fehlt.");
      incrementRevision(record);
      record.draft = structuredClone(latest.content);
      record.correctionReason = input.reason.trim();
      record.required = true;
      clearReview(record);
      break;
    }
    case "setRequired":
      if (!input.required) {
        requireStatus(record, ["draft"]);
        if (record.versions.length || record.handovers.length)
          fail(
            "Ein finales HR-Protokoll oder eine dokumentierte Übergabe kann nicht ausgeblendet werden."
          );
      }
      record.required = input.required;
      break;
    case "handover": {
      if (!record.versions.some(version => version.version === input.version))
        fail("Die finale Version fehlt.");
      if (record.handovers.some(handover => handover.version === input.version))
        fail("Für diese Version ist bereits eine Übergabe dokumentiert.");
      if (input.handedOverAt > now.slice(0, 10))
        fail("Das Übergabedatum darf nicht in der Zukunft liegen.");
      if (record.handovers.length >= HR_LIMITS.handovers)
        fail("Das Übergabelimit ist erreicht.");
      record.handovers.push({
        version: input.version,
        recipient: input.recipient.trim(),
        handedOverAt: input.handedOverAt,
        channel: input.channel,
        reference: input.reference,
        recordedAt: now,
        recordedBy: actorName.trim(),
      });
      // An old-version handover or an ongoing correction never changes its current workflow.
      if (
        input.version === latestHrVersion(record)?.version &&
        ["finalized", "submitted"].includes(record.status)
      )
        record.status = "submitted";
      break;
    }
  }
  delete conversation.confirmedAt;
  if (!hrRecordSchema.safeParse(record).success)
    fail("Das HR-Protokoll ist ungültig.");
  return next;
}

/** Review records 'gelesen/besprochen', never automatic agreement with the manager's assessment. */
export function applyHrReview(
  workspace: Workspace,
  conversationId: string,
  input: HrReviewInput,
  reviewerName: string,
  method: "personal_link" | "demo" | "account",
  now: string = new Date().toISOString()
): Workspace {
  const parsed = hrReviewInputSchema.safeParse(input);
  if (!parsed.success)
    fail(
      "Bitte eine gültige Prüfung und gegebenenfalls einen Änderungswunsch angeben."
    );
  validateActorAndTime(reviewerName, now);
  if (method !== "personal_link" && method !== "demo" && method !== "account")
    fail("Die Prüfmethode ist ungültig.");
  const next = structuredClone(workspace);
  const conversation = findConversation(next, conversationId);
  const record = requireRecord(conversation);
  requireStatus(record, ["review"]);
  if (!record.required)
    fail("Dieses HR-Protokoll ist nicht zur Prüfung freigegeben.");
  if (parsed.data.draftRevision !== record.draftRevision)
    fail("Der Entwurf wurde geändert. Bitte das Protokoll neu laden.");
  validateReady(record.draft);
  // The caller must use the conversation person; reject attempts to attest as another person.
  const person = next.people.find(item => item.id === conversation.personId)!;
  if (reviewerName.trim() !== person.name.trim())
    fail("Die Prüfung muss der zugeordneten Person entsprechen.");
  record.draft.employeeStatement = parsed.data.statement;
  record.review = {
    ...parsed.data,
    reviewerName: person.name.trim(),
    method,
    reviewedAt: now,
  };
  record.status =
    parsed.data.outcome === "changes_requested"
      ? "changes_requested"
      : "reviewed";
  delete conversation.confirmedAt;
  if (!hrRecordSchema.safeParse(record).success)
    fail("Das HR-Protokoll ist ungültig.");
  return next;
}
