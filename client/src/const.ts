export { COOKIE_NAME } from "@shared/const";

// Starts the Microsoft sign-in. The server creates state, nonce and PKCE and
// redirects to Microsoft; afterwards the browser returns to the current page.
// Navigates immediately, so call it from an event handler or effect only.
export const startLogin = () => {
  const { pathname, search } = window.location;
  const params = new URLSearchParams(search);
  params.delete("anmeldung");
  const query = params.toString();
  const returnTo = pathname.startsWith("/api/")
    ? "/"
    : `${pathname}${query ? `?${query}` : ""}`;
  window.location.href = `/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`;
};

// The server returns failed sign-ins to `/?anmeldung=<reason>`.
export const LOGIN_FAILURES: Record<string, string> = {
  abgelehnt:
    "Die Anmeldung wurde bei Microsoft abgebrochen oder nicht erlaubt.",
  abgelaufen: "Die Anmeldung ist abgelaufen. Bitte starte sie erneut.",
  fehler: "Die Anmeldung ist fehlgeschlagen. Bitte versuche es später erneut.",
};
export const loginFailure = (): string | null => {
  const reason = new URLSearchParams(window.location.search).get("anmeldung");
  return reason === null
    ? null
    : (LOGIN_FAILURES[reason] ?? LOGIN_FAILURES.fehler);
};
export const loginJustFailed = () => loginFailure() !== null;
