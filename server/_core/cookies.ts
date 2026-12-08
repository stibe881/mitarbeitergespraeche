import type { CookieOptions, Request } from "express";
import { ENV } from "./env";

/** Secure everywhere except a plain-http local development origin. */
function secure(): boolean {
  return ENV.isProduction || ENV.appUrl.startsWith("https://");
}

export function getSessionCookieOptions(_req: Request): CookieOptions {
  // Lax: the cookie accompanies the top-level redirect back from Microsoft,
  // but no cross-site sub-requests or form posts.
  return { httpOnly: true, path: "/", sameSite: "lax", secure: secure() };
}
