import { randomUUID } from "node:crypto";
import { teamraumAudit } from "../drizzle/schema";
import type { getDb } from "./db";
type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
export type AuditActor = { id: number | null; name: string | null };
export async function appendAudit(
  db: Database | Transaction,
  ownerId: number,
  actor: AuditActor,
  action: string,
  resource: string
) {
  await db
    .insert(teamraumAudit)
    .values({
      id: randomUUID(),
      ownerId,
      actorUserId: actor.id,
      actorName: (actor.name?.trim() || "Angemeldete Person").slice(0, 200),
      action,
      resource: resource.slice(0, 200),
      at: new Date(),
    });
}
