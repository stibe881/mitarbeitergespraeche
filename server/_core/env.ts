// Runtime configuration, read at use time so tests can stub values.
export const ENV = {
  /** Public base URL of the deployment, e.g. https://teamraum.example.ch (no trailing slash). */
  get appUrl() { return (process.env.APP_URL ?? "").trim().replace(/\/+$/, ""); },
  get sessionSecret() { return (process.env.SESSION_SECRET ?? "").trim(); },
  get databaseUrl() { return (process.env.DATABASE_URL ?? "").trim(); },
  get msTenantId() { return (process.env.MS_TENANT_ID ?? "").trim().toLowerCase(); },
  get msClientId() { return (process.env.MS_CLIENT_ID ?? "").trim(); },
  get msClientSecret() { return (process.env.MS_CLIENT_SECRET ?? "").trim(); },
  get isProduction() { return process.env.NODE_ENV === "production"; },
};
