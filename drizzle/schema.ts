import {
  char,
  customType,
  foreignKey,
  index,
  int,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import type { EmployeeInput, ParticipantInput } from "../shared/mag";
import type { Workspace } from "../shared/teamraum";

/**
 * JSON column that reads the same on MySQL and MariaDB. MariaDB stores JSON as
 * text, and depending on the server version the driver hands it back as a string.
 */
const json = <T>(name: string) =>
  customType<{ data: T; driverData: unknown }>({
    dataType: () => "json",
    toDriver: value => JSON.stringify(value),
    fromDriver: value => {
      if (typeof value !== "string") return value as T;
      try {
        return JSON.parse(value) as T;
      } catch {
        return value as T;
      }
    },
  })(name);

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: int("id").autoincrement().primaryKey(),
  /** Stable identity from sign-in: the Microsoft Entra object id (`oid`). Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/** Private JSON prototype storage: every query is scoped to the authenticated owner. */
export const teamraumWorkspaces = mysqlTable("teamraum_workspaces", {
  ownerId: int("ownerId")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  data: json<Workspace>("data").notNull(),
  revision: int("revision").notNull().default(1),
});

/** Bearer capabilities only; the raw random token must never be persisted. */
export const teamraumShares = mysqlTable(
  "teamraum_shares",
  {
    tokenHash: char("tokenHash", { length: 64 }).primaryKey(),
    ownerId: int("ownerId")
      .notNull()
      .references(() => teamraumWorkspaces.ownerId, { onDelete: "cascade" }),
    conversationId: varchar("conversationId", { length: 128 }).notNull(),
    expiresAt: timestamp("expiresAt", { mode: "date" }).notNull(),
  },
  table => [
    index("teamraum_shares_owner_conversation_idx").on(
      table.ownerId,
      table.conversationId
    ),
  ]
);

/** Account grants are invitation records too; only the hash of the 7-day secret is stored. */
export const teamraumAccess = mysqlTable(
  "teamraum_access",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    ownerId: int("ownerId")
      .notNull()
      .references(() => teamraumWorkspaces.ownerId, { onDelete: "cascade" }),
    role: mysqlEnum("role", ["employee", "hr"]).notNull(),
    personId: varchar("personId", { length: 128 }).notNull().default(""),
    email: varchar("email", { length: 320 }).notNull(),
    tokenHash: char("tokenHash", { length: 64 }).notNull().unique(),
    status: mysqlEnum("status", ["invited", "pending", "active", "revoked"])
      .notNull()
      .default("invited"),
    userId: int("userId").references(() => users.id, { onDelete: "cascade" }),
    applicantName: varchar("applicantName", { length: 200 })
      .notNull()
      .default(""),
    applicantEmail: varchar("applicantEmail", { length: 320 })
      .notNull()
      .default(""),
    // Non-null only while pending/active. This permits a new invitation after revocation.
    bindingKey: varchar("bindingKey", { length: 200 }).unique(),
    createdAt: timestamp("createdAt", { mode: "date" }).notNull().defaultNow(),
    expiresAt: timestamp("expiresAt", { mode: "date" }).notNull(),
  },
  table => [
    index("teamraum_access_owner_idx").on(table.ownerId),
    index("teamraum_access_user_idx").on(table.userId),
  ]
);

/** Detached official versions, never drafts or entire workspace documents. */
export const teamraumSubmissions = mysqlTable(
  "teamraum_submissions",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    ownerId: int("ownerId")
      .notNull()
      .references(() => teamraumWorkspaces.ownerId, { onDelete: "cascade" }),
    conversationId: varchar("conversationId", { length: 128 }).notNull(),
    versionNumber: int("versionNumber").notNull(),
    snapshotKey: varchar("snapshotKey", { length: 200 }).notNull().unique(),
    version: json<import("../shared/hr").HrVersion>("version").notNull(),
    employeeName: varchar("employeeName", { length: 200 }).notNull(),
    status: mysqlEnum("status", ["pending", "received", "needs_changes"])
      .notNull()
      .default("pending"),
    submittedAt: timestamp("submittedAt", { mode: "date" })
      .notNull()
      .defaultNow(),
    respondedAt: timestamp("respondedAt", { mode: "date" }),
    response: text("response").notNull(),
    respondedBy: varchar("respondedBy", { length: 200 }).notNull().default(""),
  },
  table => [index("teamraum_submissions_owner_idx").on(table.ownerId)]
);

/**
 * What an employee writes to a conversation (self-assessment, notes, ratings). It lives in its
 * own table and is read only through the employee's own membership: the workspace document the
 * manager loads never contains it, so the manager cannot see it by any route.
 */
export const teamraumEmployeeInput = mysqlTable(
  "teamraum_employee_input",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    ownerId: int("ownerId")
      .notNull()
      .references(() => teamraumWorkspaces.ownerId, { onDelete: "cascade" }),
    personId: varchar("personId", { length: 128 }).notNull(),
    conversationId: varchar("conversationId", { length: 128 }).notNull(),
    data: json<EmployeeInput>("data").notNull(),
    updatedAt: timestamp("updatedAt", { mode: "date" }).notNull().defaultNow(),
  },
  table => [
    uniqueIndex("teamraum_employee_input_conversation_idx").on(
      table.ownerId,
      table.conversationId
    ),
    index("teamraum_employee_input_person_idx").on(
      table.ownerId,
      table.personId
    ),
  ]
);

/**
 * What an additional participant with write access puts on a conversation's agenda points: one
 * row per person. It is read through that person's own membership and by the workspace owner,
 * never by other participants or by the person the conversation is with.
 */
export const teamraumParticipantInput = mysqlTable(
  "teamraum_participant_input",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    ownerId: int("ownerId").notNull(),
    personId: varchar("personId", { length: 128 }).notNull(),
    conversationId: varchar("conversationId", { length: 128 }).notNull(),
    data: json<ParticipantInput>("data").notNull(),
    updatedAt: timestamp("updatedAt", { mode: "date" }).notNull().defaultNow(),
  },
  table => [
    // Named by hand: the generated name would exceed the 64 characters MySQL allows.
    foreignKey({
      name: "teamraum_participant_input_owner_fk",
      columns: [table.ownerId],
      foreignColumns: [teamraumWorkspaces.ownerId],
    }).onDelete("cascade"),
    uniqueIndex("teamraum_participant_input_person_idx").on(
      table.ownerId,
      table.conversationId,
      table.personId
    ),
  ]
);

/** Deliberately contains no conversation content, tokens, email or SQL payloads. */
export const teamraumAudit = mysqlTable(
  "teamraum_audit",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    ownerId: int("ownerId")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actorUserId: int("actorUserId"),
    actorName: varchar("actorName", { length: 200 }).notNull(),
    action: varchar("action", { length: 80 }).notNull(),
    resource: varchar("resource", { length: 200 }).notNull(),
    at: timestamp("at", { mode: "date" }).notNull().defaultNow(),
  },
  table => [index("teamraum_audit_owner_at_idx").on(table.ownerId, table.at)]
);

/**
 * Private meeting notes of one person for one conversation. Only that person's own membership
 * reads or writes a row; the manager workspace, shares and exports never include this table.
 */
export const teamraumMeetingNotes = mysqlTable(
  "teamraum_meeting_notes",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    ownerId: int("ownerId").notNull(),
    personId: varchar("personId", { length: 128 }).notNull(),
    conversationId: varchar("conversationId", { length: 128 }).notNull(),
    note: text("note").notNull(),
    updatedAt: timestamp("updatedAt", { mode: "date" }).notNull().defaultNow(),
  },
  table => [
    // Named by hand: the generated name would exceed the 64 characters MySQL allows.
    foreignKey({
      name: "teamraum_meeting_notes_owner_fk",
      columns: [table.ownerId],
      foreignColumns: [teamraumWorkspaces.ownerId],
    }).onDelete("cascade"),
    uniqueIndex("teamraum_meeting_notes_person_idx").on(
      table.ownerId,
      table.conversationId,
      table.personId
    ),
  ]
);
