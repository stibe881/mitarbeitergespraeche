import React, { createElement } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SubmissionSummary } from "../shared/reminders";
import { workspaceFixture } from "./teamraum.test-fixtures";
import { hrWorkspace } from "./hr.test-fixtures";

const state = vi.hoisted(() => ({
  app: {} as Record<string, unknown>,
  search: "",
}));
vi.mock("../client/src/teamraum/store", () => ({ useApp: () => state.app }));
vi.mock("wouter", () => ({
  Link: (props: React.AnchorHTMLAttributes<HTMLAnchorElement>) =>
    React.createElement("a", props),
  useSearch: () => state.search,
  useLocation: () => ["/", vi.fn()],
}));
import { ActionsPage } from "../client/src/teamraum/Secondary";
import Shell from "../client/src/teamraum/Shell";
import Dashboard from "../client/src/teamraum/Dashboard";

beforeEach(() => {
  vi.stubGlobal("React", React);
  state.search = "";
  state.app = {
    workspace: workspaceFixture(),
    auth: { user: { id: 73, name: "Synthetische Führungsperson" } },
    isDemo: false,
    saveStatus: "Gespeichert",
    syncError: null,
    serverChanged: false,
    submissions: [],
    loading: false,
    hrBusy: false,
    setWorkspace: vi.fn(),
    toggleAction: vi.fn(),
    openAction: vi.fn(),
    openPlan: vi.fn(),
    setModal: vi.fn(),
    setDemo: vi.fn(),
    reloadWorkspace: vi.fn(),
  };
});
afterEach(() => vi.unstubAllGlobals());

function submittedWorkspace(status: SubmissionSummary["status"]) {
  const workspace = hrWorkspace("submitted");
  workspace.conversations = [workspace.conversations[0]];
  workspace.actions = [];
  state.app.workspace = workspace;
  state.app.submissions = [
    {
      id: "synthetic-submission",
      conversationId: workspace.conversations[0].id,
      version: 1,
      submittedAt: "2026-12-07T09:00:00.000Z",
      status,
    },
  ];
}

describe("Collaboration integration regressions", () => {
  it("opens a goal reminder with only the linked employee's actions", () => {
    state.search = "person=person-a";
    const html = renderToStaticMarkup(createElement(ActionsPage));
    expect(html).toContain("Eigene Massnahme");
    expect(html).toContain("Massnahme Führungskraft");
    expect(html).not.toContain("Other-action-secret");
    expect(html).toContain('value="person-a" selected=""');
  });
  it("falls back to the full list for an unknown linked person", () => {
    state.search = "person=unknown-person";
    const html = renderToStaticMarkup(createElement(ActionsPage));
    expect(html).toContain("Eigene Massnahme");
    expect(html).toContain("Other-action-secret");
  });
  it.each(["pending", "needs_changes"] as const)(
    "includes %s HR receipts in both the notification dot and cockpit count",
    status => {
      submittedWorkspace(status);
      const shell = renderToStaticMarkup(createElement(Shell, null, "Inhalt"));
      const cockpit = renderToStaticMarkup(createElement(Dashboard));
      expect(shell).toContain('class="notification-dot"');
      expect(cockpit).toContain("1 nächste Schritte");
    }
  );
  it("does not keep reminding after HR actually confirmed receipt", () => {
    submittedWorkspace("received");
    const shell = renderToStaticMarkup(createElement(Shell, null, "Inhalt"));
    const cockpit = renderToStaticMarkup(createElement(Dashboard));
    expect(shell).not.toContain('class="notification-dot"');
    expect(cockpit).toContain("0 nächste Schritte");
  });
  it("offers a visible controlled reload for remote changes and preserves the local-view content", () => {
    state.app.serverChanged = true;
    const html = renderToStaticMarkup(
      createElement(Shell, null, "Lokaler Entwurf")
    );
    expect(html).toContain("neue Mitarbeitenden- oder Gesprächsänderungen");
    expect(html).toContain("Änderungen übernehmen");
    expect(html).toContain("Lokaler Entwurf");
    expect(html).toContain('aria-label="Aktuellen Serverstand laden"');
  });
  it("keeps the periodic revision detector non-destructive and uses the same HR submission data in reminders", () => {
    const store = readFileSync(
      new URL("../client/src/teamraum/store.tsx", import.meta.url),
      "utf8"
    );
    const detector = store.slice(
      store.indexOf("const check = async () =>"),
      store.indexOf("const warn = (e: BeforeUnloadEvent)")
    );
    expect(detector).toContain("result.data.revision > revision.current");
    expect(detector).toContain("gen === generation.current");
    expect(detector).toContain("setServerChanged(true)");
    expect(detector).toContain("30000");
    expect(detector).not.toMatch(/hydrate\s*\(/);
    const hrPage = readFileSync(
      new URL("../client/src/teamraum/HrPage.tsx", import.meta.url),
      "utf8"
    );
    expect(hrPage).toContain('support: a.support ?? ""');
  });
});
