import { MySqlDialect, getTableConfig } from "drizzle-orm/mysql-core";
import type { SQL } from "drizzle-orm";
import { vi } from "vitest";
import { getDb } from "./db";
export type QueryRecord = {
  type: string;
  table?: string;
  fields?: unknown;
  where?: { sql: string; params: unknown[] };
  limit?: number;
  offset?: number;
  locked?: string;
  values?: unknown;
};
const dialect = new MySqlDialect();
/** Scripted adapter only: never opens a DB connection and records real Drizzle SQL predicates. */
export function portalDatabase(
  selectRows: unknown[][] = [],
  updateResults: { affectedRows: number }[] = [],
  failInsertTable?: string
) {
  const records: QueryRecord[] = [];
  const queries = [...selectRows];
  const updates = [...updateResults];
  const db = {
    select: vi.fn((fields: unknown) => {
      const record: QueryRecord = { type: "select", fields };
      records.push(record);
      const query = {
        from(table: Parameters<typeof getTableConfig>[0]) {
          record.table = getTableConfig(table).name;
          return query;
        },
        where(condition: SQL) {
          record.where = dialect.sqlToQuery(condition);
          return query;
        },
        orderBy(..._args: unknown[]) {
          return query;
        },
        limit(limit: number) {
          record.limit = limit;
          return query;
        },
        offset(offset: number) {
          record.offset = offset;
          return query;
        },
        for(lock: string) {
          record.locked = lock;
          return query;
        },
        then(
          resolve: (value: unknown[]) => unknown,
          reject: (error: unknown) => unknown
        ) {
          if (!queries.length)
            return Promise.reject(new Error("Unexpected mock select")).then(
              resolve,
              reject
            );
          return Promise.resolve(queries.shift()!).then(resolve, reject);
        },
      };
      return query;
    }),
    insert: vi.fn((table: Parameters<typeof getTableConfig>[0]) => ({
      values: vi.fn(async (values: unknown) => {
        const name = getTableConfig(table).name;
        records.push({ type: "insert", table: name, values });
        if (name === failInsertTable) throw new Error("SQL-PRIVATE-PAYLOAD");
        return [{ affectedRows: 1 }];
      }),
    })),
    update: vi.fn((table: Parameters<typeof getTableConfig>[0]) => ({
      set(values: unknown) {
        return {
          where: vi.fn(async (condition: SQL) => {
            records.push({
              type: "update",
              table: getTableConfig(table).name,
              where: dialect.sqlToQuery(condition),
              values,
            });
            return [updates.shift() ?? { affectedRows: 1 }];
          }),
        };
      },
    })),
    delete: vi.fn((table: Parameters<typeof getTableConfig>[0]) => ({
      where: vi.fn(async (condition: SQL) => {
        records.push({
          type: "delete",
          table: getTableConfig(table).name,
          where: dialect.sqlToQuery(condition),
        });
        return [{ affectedRows: 1 }];
      }),
    })),
    transaction: vi.fn(async (run: (tx: unknown) => Promise<unknown>) => {
      records.push({ type: "begin" });
      try {
        const result = await run(db);
        records.push({ type: "commit" });
        return result;
      } catch (error) {
        records.push({ type: "rollback" });
        throw error;
      }
    }),
  };
  vi.mocked(getDb).mockResolvedValue(db as never);
  return { db, records, remainingSelections: () => queries.length };
}
