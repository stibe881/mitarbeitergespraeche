import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("database migrations", () => {
  it("only use identifiers MySQL accepts (at most 64 characters)", () => {
    const dir = join(__dirname, "..", "drizzle");
    const tooLong: string[] = [];
    for (const file of readdirSync(dir).filter(name => name.endsWith(".sql"))) {
      const sql = readFileSync(join(dir, file), "utf8");
      for (const [, name] of sql.matchAll(/`([^`]+)`/g))
        if (name.length > 64) tooLong.push(`${file}: ${name}`);
    }
    expect(tooLong).toEqual([]);
  });
});
