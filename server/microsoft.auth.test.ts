import express from "express";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { SignJWT, exportJWK, generateKeyPair, type JWTPayload } from "jose";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { COOKIE_NAME } from "../shared/const";

const upserts: Record<string, unknown>[] = [];
vi.mock("./db", () => ({
  upsertUser: vi.fn(
    async (user: Record<string, unknown>) => void upserts.push(user)
  ),
  getUserByOpenId: vi.fn(async (openId: string) => ({
    id: 7,
    openId,
    name: "Mara Muster",
  })),
}));

import { registerMicrosoftAuthRoutes, safeReturnTo } from "./_core/microsoft";
import {
  authenticateRequest,
  signSession,
  verifySession,
} from "./_core/session";

const TENANT = "11111111-1111-4111-8111-111111111111";
const CLIENT = "22222222-2222-4222-8222-222222222222";
const OID = "33333333-3333-4333-8333-333333333333";
const AUTHORITY = `https://login.microsoftonline.com/${TENANT}`;

let server: Server;
let origin: string;
let keys: Awaited<ReturnType<typeof generateKeyPair>>;
let foreignKeys: Awaited<ReturnType<typeof generateKeyPair>>;
let tokenRequests: URLSearchParams[] = [];
let nextIdToken: (nonce: string) => Promise<string>;
const realFetch = globalThis.fetch;

async function idToken(claims: JWTPayload, key = keys.privateKey) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "test-key" })
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(key);
}
const goodClaims = (nonce: string): JWTPayload => ({
  iss: `${AUTHORITY}/v2.0`,
  aud: CLIENT,
  tid: TENANT,
  oid: OID,
  nonce,
  name: "Mara Muster",
  preferred_username: "Mara.Muster@Example.ch",
});

beforeAll(async () => {
  keys = await generateKeyPair("RS256");
  foreignKeys = await generateKeyPair("RS256");
  const jwk = {
    ...(await exportJWK(keys.publicKey)),
    kid: "test-key",
    alg: "RS256",
    use: "sig",
  };
  // Stands in for Microsoft: key discovery and the token endpoint.
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url === `${AUTHORITY}/discovery/v2.0/keys`)
        return Response.json({ keys: [jwk] });
      if (url === `${AUTHORITY}/oauth2/v2.0/token`) {
        const body = new URLSearchParams(String(init?.body));
        tokenRequests.push(body);
        return Response.json({
          id_token: await nextIdToken(body.get("code") ?? ""),
        });
      }
      return realFetch(input, init);
    }
  );
  const app = express();
  registerMicrosoftAuthRoutes(app);
  server = app.listen(0);
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  vi.unstubAllGlobals();
});
beforeEach(() => {
  vi.stubEnv("APP_URL", "https://teamraum.example.ch");
  vi.stubEnv("SESSION_SECRET", "unit-test-signing-key-never-deployed-0123");
  vi.stubEnv("MS_TENANT_ID", TENANT);
  vi.stubEnv("MS_CLIENT_ID", CLIENT);
  vi.stubEnv("MS_CLIENT_SECRET", "unit-test-client-secret");
  upserts.length = 0;
  tokenRequests = [];
  nextIdToken = nonce => idToken(goodClaims(nonce));
});
afterEach(() => vi.unstubAllEnvs());

const cookiePair = (response: Response, name: string) =>
  response.headers.getSetCookie().find(cookie => cookie.startsWith(`${name}=`));

async function beginLogin(returnTo = "/gespraeche?filter=offen") {
  const response = await realFetch(
    `${origin}/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`,
    { redirect: "manual" }
  );
  const setCookie = cookiePair(response, "teamraum_ms_login")!;
  return {
    response,
    setCookie,
    cookie: setCookie.split(";")[0],
    authorize: new URL(response.headers.get("location")!),
  };
}
// The fake token endpoint receives the nonce as the authorization code.
const finish = (
  login: Awaited<ReturnType<typeof beginLogin>>,
  state?: string
) =>
  realFetch(
    `${origin}/api/auth/callback?code=${login.authorize.searchParams.get("nonce")}&state=${state ?? login.authorize.searchParams.get("state")}`,
    { redirect: "manual", headers: { cookie: login.cookie } }
  );

describe("Microsoft single sign-on", () => {
  it("sends the browser to the tenant with PKCE, state and nonce", async () => {
    const login = await beginLogin();
    expect(login.response.status).toBe(302);
    expect(login.authorize.origin + login.authorize.pathname).toBe(
      `${AUTHORITY}/oauth2/v2.0/authorize`
    );
    const query = login.authorize.searchParams;
    expect(query.get("client_id")).toBe(CLIENT);
    expect(query.get("redirect_uri")).toBe(
      "https://teamraum.example.ch/api/auth/callback"
    );
    expect(query.get("scope")).toBe("openid profile email");
    expect(query.get("code_challenge_method")).toBe("S256");
    expect(query.get("state")).toMatch(/^[\w-]{32}$/);
    expect(login.setCookie).toMatch(/HttpOnly/);
    expect(login.setCookie).toMatch(/Secure/);
    expect(login.setCookie).toMatch(/SameSite=Lax/);
    expect(login.authorize.toString()).not.toContain("unit-test-client-secret");
  });

  it("completes the login, stores the account and returns to the requested page", async () => {
    const login = await beginLogin();
    const response = await finish(login);
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/gespraeche?filter=offen");
    expect(tokenRequests[0].get("code_verifier")).toMatch(/^[\w-]{64}$/);
    expect(tokenRequests[0].get("client_secret")).toBe(
      "unit-test-client-secret"
    );
    expect(upserts[0]).toMatchObject({
      openId: OID,
      name: "Mara Muster",
      email: "mara.muster@example.ch",
      loginMethod: "microsoft",
    });
    const session = cookiePair(response, COOKIE_NAME)!;
    expect(session).toMatch(/HttpOnly/);
    expect(session).toMatch(/Secure/);
    expect(session).toMatch(/Max-Age=43200/);
    const token = session.split(";")[0].slice(COOKIE_NAME.length + 1);
    expect(await verifySession(token)).toEqual({
      openId: OID,
      name: "Mara Muster",
    });
    const user = await authenticateRequest({
      headers: { cookie: `${COOKIE_NAME}=${token}` },
    } as never);
    expect(user).toMatchObject({ id: 7, openId: OID });
  });

  const rejected = async (response: Response, reason: string) => {
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`/?anmeldung=${reason}`);
    expect(cookiePair(response, COOKIE_NAME)).toBeUndefined();
    expect(upserts).toHaveLength(0);
  };

  it("rejects a callback whose state does not belong to this browser", async () => {
    const login = await beginLogin();
    await rejected(await finish(login, "forged-state"), "abgelaufen");
    const other = await beginLogin();
    await rejected(
      await realFetch(
        `${origin}/api/auth/callback?code=x&state=${other.authorize.searchParams.get("state")}`,
        { redirect: "manual" }
      ),
      "abgelaufen"
    );
    expect(tokenRequests).toHaveLength(0);
  });

  it.each([
    [
      "another tenant",
      (nonce: string) =>
        idToken({
          ...goodClaims(nonce),
          tid: "99999999-9999-4999-8999-999999999999",
          iss: "https://login.microsoftonline.com/99999999-9999-4999-8999-999999999999/v2.0",
        }),
    ],
    [
      "another application",
      (nonce: string) =>
        idToken({
          ...goodClaims(nonce),
          aud: "44444444-4444-4444-8444-444444444444",
        }),
    ],
    ["a replayed nonce", () => idToken(goodClaims("other-nonce"))],
    [
      "a foreign signing key",
      (nonce: string) => idToken(goodClaims(nonce), foreignKeys.privateKey),
    ],
    [
      "a missing object id",
      (nonce: string) => idToken({ ...goodClaims(nonce), oid: undefined }),
    ],
  ])("rejects an ID token from %s", async (_label, make) => {
    nextIdToken = make;
    await rejected(await finish(await beginLogin()), "fehler");
  });

  it("reports a refusal by Microsoft without starting a session", async () => {
    const login = await beginLogin();
    const response = await realFetch(
      `${origin}/api/auth/callback?error=access_denied&state=x`,
      {
        redirect: "manual",
        headers: { cookie: login.cookie },
      }
    );
    await rejected(response, "abgelehnt");
  });

  it("refuses to start while the configuration is incomplete", async () => {
    vi.stubEnv("MS_TENANT_ID", "common");
    const response = await realFetch(`${origin}/api/auth/login`, {
      redirect: "manual",
    });
    expect(response.status).toBe(503);
    expect(response.headers.get("location")).toBeNull();
  });

  it("only returns to pages of this site", () => {
    expect(safeReturnTo("/mein-bereich")).toBe("/mein-bereich");
    for (const bad of [
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "/api/auth/login",
      "relative",
      undefined,
      "/a\nb",
    ])
      expect(safeReturnTo(bad)).toBe("/");
  });
});

describe("app session", () => {
  it("rejects expired, tampered and foreign-secret sessions", async () => {
    const token = await signSession({ openId: OID, name: "" });
    expect(await verifySession(token)).toEqual({ openId: OID, name: "" });
    expect(await verifySession(`${token.slice(0, -2)}xx`)).toBeNull();
    expect(
      await verifySession(await signSession({ openId: OID, name: "" }, -1000))
    ).toBeNull();
    vi.stubEnv("SESSION_SECRET", "another-signing-key-of-sufficient-length-1");
    expect(await verifySession(token)).toBeNull();
    await expect(
      authenticateRequest({ headers: {} } as never)
    ).rejects.toThrow();
  });

  it("refuses to sign with a short secret", async () => {
    vi.stubEnv("SESSION_SECRET", "too-short");
    await expect(signSession({ openId: OID, name: "" })).rejects.toThrow(
      "SESSION_SECRET"
    );
  });
});
