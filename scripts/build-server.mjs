// Bundles the server with all its dependencies into dist/index.js, so that a
// deployment consists of the dist folder alone: no node_modules on the host.
import { build } from "esbuild";
import { cpSync, rmSync } from "node:fs";

await build({
  entryPoints: ["server/_core/index.ts"],
  outfile: "dist/index.js",
  platform: "node",
  target: "node20",
  format: "esm",
  bundle: true,
  minify: false,
  legalComments: "none",
  // CommonJS dependencies inside the ESM bundle still call require().
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module';\nconst require = __createRequire(import.meta.url);",
  },
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "info",
});

rmSync("dist/drizzle", { recursive: true, force: true });
cpSync("drizzle", "dist/drizzle", {
  recursive: true,
  filter: source => !/(\.ts|[\\/]migrations)$/.test(source),
});
