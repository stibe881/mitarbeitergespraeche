import { COOKIE_NAME, SESSION_MS } from "@shared/const";
import { ForbiddenError } from "@shared/_core/errors";
import { parse as parseCookieHeader } from "cookie";
import type { Request } from "express";
import { SignJWT, jwtVerify } from "jose";
import type { User } from "../../drizzle/schema";
import * as db from "../db";
import { ENV } from "./env";

const ISSUER = "teamraum";
const MIN_SECRET_LENGTH = 32;

export type SessionPayload = { openId: string; name: string };

function sessionKey(): Uint8Array {
  const secret = ENV.sessionSecret;
  if (secret.length < MIN_SECRET_LENGTH)
    throw new Error(
      `SESSION_SECRET must be at least ${MIN_SECRET_LENGTH} characters`
    );
  return new TextEncoder().encode(secret);
}

export async function signSession(
  payload: SessionPayload,
  expiresInMs: number = SESSION_MS
): Promise<string> {
  const now = Date.now();
  return new SignJWT({ name: payload.name })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(payload.openId)
    .setIssuer(ISSUER)
    .setAudience(ISSUER)
    .setIssuedAt(Math.floor(now / 1000))
    .setExpirationTime(Math.floor((now + expiresInMs) / 1000))
    .sign(sessionKey());
}

export async function verifySession(
  token: string | undefined | null
): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, sessionKey(), {
      algorithms: ["HS256"],
      issuer: ISSUER,
      audience: ISSUER,
    });
    if (typeof payload.sub !== "string" || !payload.sub) return null;
    return {
      openId: payload.sub,
      name: typeof payload.name === "string" ? payload.name : "",
    };
  } catch {
    return null;
  }
}

/** Resolves the signed session cookie to the stored user; throws when absent or invalid. */
export async function authenticateRequest(req: Request): Promise<User> {
  const token = parseCookieHeader(req.headers.cookie ?? "")[COOKIE_NAME];
  const session = await verifySession(token);
  if (!session) throw ForbiddenError("Invalid session cookie");
  const user = await db.getUserByOpenId(session.openId);
  if (!user) throw ForbiddenError("User not found");
  return user;
}
