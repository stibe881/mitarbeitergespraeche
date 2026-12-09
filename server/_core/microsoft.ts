// Microsoft Entra ID single sign-on: OpenID Connect authorization-code flow
// with PKCE, run entirely on the server (confidential client). The browser only
// ever holds the app's own httpOnly session cookie, never Microsoft tokens.
import { COOKIE_NAME, SESSION_MS } from "@shared/const";
import { parse as parseCookieHeader } from "cookie";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { CookieOptions, Express, Request, Response } from "express";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import * as db from "../db";
import { getSessionCookieOptions } from "./cookies";
import { ENV } from "./env";
import { signSession } from "./session";

export const LOGIN_PATH = "/api/auth/login";
export const CALLBACK_PATH = "/api/auth/callback";
const LOGIN_COOKIE = "teamraum_ms_login";
const LOGIN_TTL_MS = 10 * 60 * 1000;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type LoginState = {
  state: string;
  nonce: string;
  verifier: string;
  returnTo: string;
};

export type MicrosoftConfig = {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  authority: string;
};

/** Returns the names of missing or malformed settings; empty when SSO is usable. */
export function microsoftConfigProblems(): string[] {
  const problems: string[] = [];
  // A concrete tenant GUID keeps sign-in limited to one organisation and gives a fixed issuer.
  if (!GUID.test(ENV.msTenantId)) problems.push("MS_TENANT_ID");
  if (!GUID.test(ENV.msClientId.toLowerCase())) problems.push("MS_CLIENT_ID");
  if (!ENV.msClientSecret) problems.push("MS_CLIENT_SECRET");
  if (!/^https?:\/\/[^/]+$/.test(ENV.appUrl)) problems.push("APP_URL");
  if (ENV.sessionSecret.length < 32) problems.push("SESSION_SECRET");
  return problems;
}

export function microsoftConfig(): MicrosoftConfig {
  const problems = microsoftConfigProblems();
  if (problems.length)
    throw new Error(
      `Microsoft sign-in is not configured: ${problems.join(", ")}`
    );
  return {
    tenantId: ENV.msTenantId,
    clientId: ENV.msClientId,
    clientSecret: ENV.msClientSecret,
    redirectUri: `${ENV.appUrl}${CALLBACK_PATH}`,
    authority: `https://login.microsoftonline.com/${ENV.msTenantId}`,
  };
}

/** Only same-origin paths; rejects protocol-relative and backslash tricks. */
export function safeReturnTo(value: unknown): string {
  if (typeof value !== "string" || value.length > 512) return "/";
  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    /[\\\u0000-\u001f]/.test(value)
  )
    return "/";
  if (value.startsWith("/api/")) return "/";
  return value;
}

const base64url = (bytes: Buffer) => bytes.toString("base64url");

export function buildAuthorizeUrl(
  config: MicrosoftConfig,
  login: LoginState
): string {
  const url = new URL(`${config.authority}/oauth2/v2.0/authorize`);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("response_mode", "query");
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("scope", "openid profile email");
  url.searchParams.set("state", login.state);
  url.searchParams.set("nonce", login.nonce);
  url.searchParams.set(
    "code_challenge",
    base64url(createHash("sha256").update(login.verifier).digest())
  );
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

export type MicrosoftIdentity = {
  openId: string;
  name: string;
  email: string | null;
};

/** Verifies signature, issuer, audience, tenant and nonce of a Microsoft ID token. */
export async function verifyIdToken(
  idToken: string,
  config: MicrosoftConfig,
  expectedNonce: string,
  keys: JWTVerifyGetKey
): Promise<MicrosoftIdentity> {
  const { payload } = await jwtVerify(idToken, keys, {
    algorithms: ["RS256"],
    issuer: `${config.authority}/v2.0`,
    audience: config.clientId,
  });
  if (payload.tid !== config.tenantId) throw new Error("unexpected tenant");
  if (typeof payload.nonce !== "string" || payload.nonce !== expectedNonce)
    throw new Error("nonce mismatch");
  // `oid` is the immutable object id of the account inside the tenant.
  if (typeof payload.oid !== "string" || !GUID.test(payload.oid.toLowerCase()))
    throw new Error("oid missing");
  const text = (value: unknown) =>
    typeof value === "string" && value.trim() ? value.trim() : null;
  const email = text(payload.email) ?? text(payload.preferred_username);
  return {
    openId: payload.oid.toLowerCase(),
    name: text(payload.name) ?? email ?? "",
    email:
      email && email.includes("@") ? email.toLowerCase().slice(0, 320) : null,
  };
}

let cachedKeys: { tenantId: string; keys: JWTVerifyGetKey } | null = null;
function tenantKeys(config: MicrosoftConfig): JWTVerifyGetKey {
  if (cachedKeys?.tenantId !== config.tenantId)
    cachedKeys = {
      tenantId: config.tenantId,
      keys: createRemoteJWKSet(
        new URL(`${config.authority}/discovery/v2.0/keys`)
      ),
    };
  return cachedKeys.keys;
}

async function redeemCode(
  config: MicrosoftConfig,
  code: string,
  verifier: string
) {
  const response = await fetch(`${config.authority}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: config.redirectUri,
      code_verifier: verifier,
      scope: "openid profile email",
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await response.json().catch(() => ({}))) as {
    id_token?: unknown;
    error?: unknown;
    error_description?: unknown;
  };
  if (!response.ok || typeof body.id_token !== "string") {
    // Microsoft's AADSTS code names the cause; the description's trace ids are dropped.
    const aadsts =
      String(body.error_description ?? "").match(/AADSTS\d+/)?.[0] ?? "";
    throw new Error(
      `token endpoint ${response.status} ${String(body.error ?? "")} ${aadsts} (client secret length ${config.clientSecret.length})`
        .replace(/\s+/g, " ")
        .trim()
    );
  }
  return body.id_token;
}

function loginCookieOptions(req: Request): CookieOptions {
  return { ...getSessionCookieOptions(req), path: "/api/auth" };
}

function readLoginState(req: Request): LoginState | null {
  try {
    const raw = parseCookieHeader(req.headers.cookie ?? "")[LOGIN_COOKIE];
    const parsed = JSON.parse(
      Buffer.from(raw ?? "", "base64url").toString("utf8")
    );
    for (const key of ["state", "nonce", "verifier", "returnTo"] as const)
      if (typeof parsed?.[key] !== "string" || !parsed[key]) return null;
    return parsed as LoginState;
  } catch {
    return null;
  }
}

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function failure(res: Response, reason: string) {
  res.redirect(302, `/?anmeldung=${encodeURIComponent(reason)}`);
}

export function registerMicrosoftAuthRoutes(app: Express) {
  const problems = microsoftConfigProblems();
  if (problems.length)
    console.error(
      `[Auth] Microsoft sign-in disabled, check: ${problems.join(", ")}`
    );

  app.get(LOGIN_PATH, (req, res) => {
    let config: MicrosoftConfig;
    try {
      config = microsoftConfig();
    } catch {
      res
        .status(503)
        .type("text/plain")
        .send("Die Anmeldung ist nicht konfiguriert.");
      return;
    }
    const login: LoginState = {
      state: base64url(randomBytes(24)),
      nonce: base64url(randomBytes(24)),
      verifier: base64url(randomBytes(48)),
      returnTo: safeReturnTo(req.query.returnTo),
    };
    res.cookie(
      LOGIN_COOKIE,
      Buffer.from(JSON.stringify(login)).toString("base64url"),
      { ...loginCookieOptions(req), maxAge: LOGIN_TTL_MS }
    );
    res.set("Cache-Control", "no-store");
    res.redirect(302, buildAuthorizeUrl(config, login));
  });

  app.get(CALLBACK_PATH, async (req, res) => {
    res.set("Cache-Control", "no-store");
    const login = readLoginState(req);
    res.clearCookie(LOGIN_COOKIE, loginCookieOptions(req));
    const { code, state, error } = req.query;
    if (typeof error === "string") {
      console.warn("[Auth] Microsoft returned an error:", error.slice(0, 80));
      return failure(res, error === "access_denied" ? "abgelehnt" : "fehler");
    }
    // The state must match the one-time cookie of the browser that began this login.
    if (
      !login ||
      typeof code !== "string" ||
      typeof state !== "string" ||
      !sameText(state, login.state)
    )
      return failure(res, "abgelaufen");
    try {
      const config = microsoftConfig();
      const idToken = await redeemCode(config, code, login.verifier);
      const identity = await verifyIdToken(
        idToken,
        config,
        login.nonce,
        tenantKeys(config)
      );
      await db.upsertUser({
        openId: identity.openId,
        name: identity.name || null,
        email: identity.email,
        loginMethod: "microsoft",
        lastSignedIn: new Date(),
      });
      const session = await signSession({
        openId: identity.openId,
        name: identity.name,
      });
      res.cookie(COOKIE_NAME, session, {
        ...getSessionCookieOptions(req),
        maxAge: SESSION_MS,
      });
      res.redirect(302, safeReturnTo(login.returnTo));
    } catch (cause) {
      console.error(
        "[Auth] Microsoft callback failed:",
        cause instanceof Error ? cause.message : ""
      );
      failure(res, "fehler");
    }
  });
}
