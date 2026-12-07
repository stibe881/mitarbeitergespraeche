import {
  char,
  index,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/mysql-core";
import type { Workspace } from "../shared/teamraum";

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
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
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
  data: json("data").$type<Workspace>().notNull(),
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
