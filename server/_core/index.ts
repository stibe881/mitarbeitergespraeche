import "dotenv/config";
import express from "express";
import { createServer } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { registerMicrosoftAuthRoutes } from "./microsoft";
import { runMigrations } from "./migrate";
import { serveStatic } from "./static";

async function startServer() {
  const production = process.env.NODE_ENV !== "development";
  // Without a schema nothing works, so a failed migration stops the start.
  if (process.env.SKIP_MIGRATIONS !== "1") {
    await runMigrations();
    console.log("Database schema is up to date");
  }

  const app = express();
  const server = createServer(app);
  app.disable("x-powered-by");
  // The hosting web server terminates TLS in front of this process.
  app.set("trust proxy", 1);
  app.use((_req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("X-Frame-Options", "DENY");
    res.set("Referrer-Policy", "no-referrer");
    if (production) res.set("Strict-Transport-Security", "max-age=31536000");
    next();
  });
  // Workspaces carry an embedded company logo, hence the generous limit.
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
  registerMicrosoftAuthRoutes(app);
  // tRPC API
  app.use(
    "/api/trpc",
    (_req, res, next) => {
      res.set("Cache-Control", "private, no-store");
      next();
    },
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    const { setupVite } = await import("./vite");
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  server.on("error", error => {
    console.error("Server failed:", error.message);
    process.exit(1);
  });
  const onListening = () => {
    const address = server.address();
    console.log(
      `Server listening on ${typeof address === "string" ? address : `port ${address?.port}`}`
    );
  };
  // PORT may be a port number or a socket path. Hosts that route to the process
  // themselves (Hetzner konsoleH) set neither; there the port is left to the system.
  const target = process.env.PORT?.trim() || (production ? "" : "3000");
  if (!target) server.listen(onListening);
  else if (/^\d+$/.test(target)) server.listen(Number(target), onListening);
  else server.listen(target, onListening);
}

startServer().catch(error => {
  console.error(error);
  process.exit(1);
});
