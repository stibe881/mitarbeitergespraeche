import { readFileSync } from "node:fs";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  companySettings,
  defaultCompanySettings,
  type ActionProgress,
} from "../shared/collaboration";
import {
  COMPANY_LOGO_MAX_LENGTH,
  hrReviewMethodLabel,
  initialHr,
  isEmbeddedCompanyLogo,
} from "../shared/hr";
import type { HrContent } from "../shared/hr";
import {
  actionProgress,
  previousOpenActions,
  withActionProgress,
} from "../shared/teamraum";
import {
  companyLogoSchema,
  hrContentSchema,
  hrRecordSchema,
  hrReviewSchema,
} from "../shared/hrSchema";
import {
  actionSchema,
  companySettingsSchema,
  conversationSchema,
  personSchema,
  workspaceSchema,
} from "./teamraum.schema";
import { applyHrCommand, applyHrReview } from "../shared/hrLogic";
import { workspaceFixture } from "./teamraum.test-fixtures";
import {
  HR_ACTOR,
  HR_CONVERSATION,
  HR_NOW,
  hrCommand,
  hrWorkspace,
  reviewInput,
} from "./hr.test-fixtures";
import HrDocument from "../client/src/teamraum/HrDocument";
import GoalProgress from "../client/src/teamraum/GoalProgress";
import { buildHrPdf } from "../client/src/teamraum/hrPdf";

// A synthetic one-pixel image, never downloaded or loaded from personnel data.
const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const fonts = {
  regular: readFileSync(
    new URL("../client/public/fonts/DejaVuSans.ttf", import.meta.url)
  ).toString("base64"),
  bold: readFileSync(
    new URL("../client/public/fonts/DejaVuSans-Bold.ttf", import.meta.url)
  ).toString("base64"),
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Company settings and compatible workspace extensions", () => {
  it("validates the shared defaults without injecting settings into old workspaces", () => {
    const workspace = workspaceFixture();
    const before = JSON.stringify(workspace);
    expect(workspaceSchema.parse(workspace)).toEqual(workspace);
    expect(workspaceSchema.parse(workspace)).not.toHaveProperty("company");
    expect(companySettingsSchema.parse(defaultCompanySettings())).toEqual(
      defaultCompanySettings()
    );
    expect(companySettings(workspace).hrRequired["Weekly 1-on-1"]).toBe(false);
    expect(companySettings(workspace).hrRequired["Jahresgespräch"]).toBe(true);
    expect(JSON.stringify(workspace)).toBe(before);
    const first = defaultCompanySettings();
    first.reminders.leadDays = 0;
    expect(defaultCompanySettings().reminders.leadDays).toBe(3);
  });

  it.each([12, 120])("accepts retention boundary %s", retentionMonths => {
    expect(
      companySettingsSchema.safeParse({
        ...defaultCompanySettings(),
        retentionMonths,
      }).success
    ).toBe(true);
  });
  it.each([11, 121, 12.5])(
    "rejects retention outside integer range: %s",
    retentionMonths => {
      expect(
        companySettingsSchema.safeParse({
          ...defaultCompanySettings(),
          retentionMonths,
        }).success
      ).toBe(false);
    }
  );
  it.each([
    { enabled: true, leadDays: 0, reviewDays: 1 },
    { enabled: false, leadDays: 30, reviewDays: 30 },
  ])("accepts reminder boundaries %j", reminders => {
    expect(
      companySettingsSchema.safeParse({
        ...defaultCompanySettings(),
        reminders,
      }).success
    ).toBe(true);
  });
  it.each([
    { enabled: true, leadDays: -1, reviewDays: 7 },
    { enabled: true, leadDays: 31, reviewDays: 7 },
    { enabled: true, leadDays: 3.5, reviewDays: 7 },
    { enabled: true, leadDays: 3, reviewDays: 0 },
    { enabled: true, leadDays: 3, reviewDays: 31 },
    { enabled: true, leadDays: 3, reviewDays: 1.5 },
  ])("rejects invalid reminder ranges %j", reminders => {
    expect(
      companySettingsSchema.safeParse({
        ...defaultCompanySettings(),
        reminders,
      }).success
    ).toBe(false);
  });

  it("strictly validates all nested company objects and all conversation rules", () => {
    const base = defaultCompanySettings();
    for (const settings of [
      { ...base, extra: true },
      { ...base, hrRequired: { ...base.hrRequired, other: false } },
      { ...base, hrRequired: { "Weekly 1-on-1": false } },
      { ...base, hrRequired: { ...base.hrRequired, Onboarding: "false" } },
      { ...base, reminders: { ...base.reminders, email: true } },
      { ...base, logoDataUrl: "https://example.invalid/logo.png" },
      { ...base, name: "x".repeat(201) },
      { ...base, defaultDepartment: "x".repeat(201) },
    ])
      expect(companySettingsSchema.safeParse(settings).success).toBe(false);
  });

  it("accepts optional identity, archive and progress fields but preserves legacy cross-field data", () => {
    const workspace = workspaceFixture();
    workspace.company = { ...defaultCompanySettings(), logoDataUrl: PNG };
    workspace.people[0].employeeNumber = "P-42";
    workspace.people[0].department = "Entwicklung";
    workspace.conversations[1].archivedAt = HR_NOW;
    Object.assign(workspace.actions[0], {
      progress: "blocked",
      progressNote: "Wartet auf Entscheid",
      support: "Freigabe",
    });
    expect(workspaceSchema.parse(workspace)).toEqual(workspace);
    expect(
      personSchema.safeParse({
        ...workspace.people[0],
        employeeNumber: "x".repeat(201),
      }).success
    ).toBe(false);
    expect(
      personSchema.safeParse({
        ...workspace.people[0],
        department: "x".repeat(201),
      }).success
    ).toBe(false);
    expect(
      conversationSchema.safeParse({
        ...workspace.conversations[0],
        archivedAt: "gestern",
      }).success
    ).toBe(false);
    expect(
      actionSchema.safeParse({
        ...workspace.actions[0],
        progress: "done",
        done: false,
      }).success
    ).toBe(true);
    expect(
      actionSchema.safeParse({
        ...workspace.actions[0],
        progressNote: "x".repeat(2001),
      }).success
    ).toBe(false);
    expect(
      actionSchema.safeParse({
        ...workspace.actions[0],
        support: "x".repeat(2001),
      }).success
    ).toBe(false);
    expect(
      actionSchema.safeParse({ ...workspace.actions[0], progress: "unknown" })
        .success
    ).toBe(false);
  });
});

describe("HR prefill, embedded logos and immutable snapshots", () => {
  it("keeps historical required=true when no company has been saved", () => {
    const workspace = workspaceFixture();
    const hr = initialHr(workspace, workspace.conversations[0], HR_ACTOR);
    expect(hr.required).toBe(true);
    expect(hr.draft.companyName).toBe("");
    expect(hr.draft.employeeNumber).toBe("");
    expect(hr.draft.department).toBe("");
    expect(hr.draft).not.toHaveProperty("companyLogo");
    expect(hrRecordSchema.safeParse(hr).success).toBe(true);
  });

  it("prefills only company/person metadata and applies the saved conversation-type rule", () => {
    const workspace = workspaceFixture();
    workspace.company = {
      ...defaultCompanySettings(),
      name: "Synthetische AG",
      logoDataUrl: PNG,
      defaultDepartment: "Standardabteilung",
    };
    workspace.people[0].employeeNumber = "TEST-42";
    const before = JSON.stringify(workspace);
    const hr = initialHr(
      workspace,
      workspace.conversations[0],
      "Angemeldete Führungsperson"
    );
    expect(hr.required).toBe(false);
    expect(hr.draft).toMatchObject({
      companyName: "Synthetische AG",
      companyLogo: PNG,
      employeeNumber: "TEST-42",
      department: "Standardabteilung",
      managerName: "Angemeldete Führungsperson",
      summary: "",
      goals: [],
    });
    expect(JSON.stringify(hr)).not.toContain("TOP-SECRET-PRIVATE-NOTE");
    expect(JSON.stringify(hr)).not.toContain("Freigegebene Notiz");
    expect(JSON.stringify(workspace)).toBe(before);
    workspace.people[0].department = "Eigene Abteilung";
    expect(
      initialHr(workspace, workspace.conversations[0], HR_ACTOR).draft
        .department
    ).toBe("Eigene Abteilung");
    workspace.conversations[0].type = "Jahresgespräch";
    expect(
      initialHr(workspace, workspace.conversations[0], HR_ACTOR).required
    ).toBe(true);
    workspace.company.hrRequired.Jahresgespräch = false;
    expect(
      initialHr(workspace, workspace.conversations[0], HR_ACTOR).required
    ).toBe(false);
  });

  it("accepts embedded PNG/JPEG only, with bounded base64 and matching image signature", () => {
    expect(isEmbeddedCompanyLogo(PNG)).toBe(true);
    expect(companyLogoSchema.safeParse(PNG).success).toBe(true);
    expect(
      companyLogoSchema.safeParse("data:image/jpeg;base64,/9j/2Q==").success
    ).toBe(true);
    for (const invalid of [
      "",
      "https://example.invalid/logo.png",
      "//example.invalid/logo.png",
      "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
      "data:text/html;base64,PHNjcmlwdD4=",
      PNG.replace("image/png", "image/jpeg"),
      "data:image/png;base64,PHN2Zz48L3N2Zz4=",
      "data:image/png;base64,iVBORw0KGgo!",
      PNG + "\n",
      "data:image/png;base64,iVBORw0KGgo",
      "data:image/png;base64," + "A".repeat(COMPANY_LOGO_MAX_LENGTH),
    ])
      expect(
        companyLogoSchema.safeParse(invalid).success,
        invalid.slice(0, 80)
      ).toBe(false);
    const content = hrWorkspace().conversations[0].hr!.draft;
    expect(hrContentSchema.safeParse(content).success).toBe(true);
    expect(
      hrContentSchema.safeParse({ ...content, companyLogo: PNG }).success
    ).toBe(true);
    expect(
      hrContentSchema.safeParse({
        ...content,
        companyLogo: "https://example.invalid/logo.png",
      }).success
    ).toBe(false);
  });

  it("adds optional review timing and accepts account evidence through the real review flow", () => {
    let workspace = hrWorkspace("review");
    expect(workspace.conversations[0].hr!.reviewRequestedAt).toBe(HR_NOW);
    expect(
      hrRecordSchema.safeParse({
        ...workspace.conversations[0].hr!,
        reviewRequestedAt: "2026-12-07",
      }).success
    ).toBe(false);
    workspace = applyHrReview(
      workspace,
      HR_CONVERSATION,
      reviewInput(workspace),
      "Testperson A",
      "account",
      HR_NOW
    );
    const review = workspace.conversations[0].hr!.review!;
    expect(hrReviewSchema.safeParse(review).success).toBe(true);
    expect(review.method).toBe("account");
    expect(hrReviewMethodLabel.account).toBe(
      "Angemeldetes Mitarbeitendenkonto"
    );
    workspace = applyHrCommand(
      workspace,
      { type: "reopen", conversationId: HR_CONVERSATION },
      HR_ACTOR,
      HR_NOW
    );
    expect(workspace.conversations[0].hr).not.toHaveProperty(
      "reviewRequestedAt"
    );
  });

  it("keeps old final content byte-for-byte unchanged after saving new company settings", () => {
    const workspace = hrWorkspace("finalized");
    const version = workspace.conversations[0].hr!.versions[0];
    const before = JSON.stringify(version);
    workspace.company = {
      ...defaultCompanySettings(),
      name: "Neue Firma",
      logoDataUrl: PNG,
    };
    expect(workspaceSchema.safeParse(workspace).success).toBe(true);
    const next = initialHr(workspace, workspace.conversations[1], HR_ACTOR);
    expect(next.draft.companyName).toBe("Neue Firma");
    expect(next.draft.companyLogo).toBe(PNG);
    expect(JSON.stringify(version)).toBe(before);
    expect(version.content).not.toHaveProperty("companyLogo");
  });

  it("renders snapshot logo and account labels, ignoring mutable logos and all external URLs", () => {
    // Vitest uses classic JSX here; use the real React runtime, not a DOM/browser mock.
    vi.stubGlobal("React", React);
    const content = hrWorkspace("finalized").conversations[0].hr!.draft;
    const version = hrWorkspace("finalized").conversations[0].hr!.versions[0];
    version.content.companyLogo = PNG;
    version.review.method = "account";
    const html = renderToStaticMarkup(
      createElement(HrDocument, {
        content: {
          ...content,
          companyName: "MUTABLE FIRMA",
          companyLogo: "https://example.invalid/mutable.png",
        },
        version,
      })
    );
    expect(html).toContain(PNG);
    expect(html).toContain("Angemeldetes Mitarbeitendenkonto");
    expect(html).not.toContain("MUTABLE FIRMA");
    expect(html).not.toContain("example.invalid");
    const external = renderToStaticMarkup(
      createElement(HrDocument, {
        content: {
          ...content,
          companyLogo: "https://example.invalid/logo.png",
        },
      })
    );
    expect(external).not.toContain("<img");
  });

  it("embeds only the selected snapshot logo in a deterministic pure PDF without network access", () => {
    const fetchMock = vi.fn(() => {
      throw new Error("No network allowed");
    });
    vi.stubGlobal("fetch", fetchMock);
    const workspace = hrWorkspace("finalized");
    const version = workspace.conversations[0].hr!.versions[0];
    version.content.companyLogo = PNG;
    version.review.method = "account";
    Object.freeze(version.content);
    Object.freeze(version.review);
    Object.freeze(version);
    const content: HrContent = {
      ...version.content,
      companyLogo: "https://example.invalid/logo.png",
      companyName: "Mutable AG",
    };
    const before = JSON.stringify(version);
    const pdf = buildHrPdf(content, { version }, fonts).output();
    expect(pdf).toContain("/Subtype /Image");
    expect(pdf).not.toContain("example.invalid");
    content.companyLogo = undefined;
    content.companyName = "Nochmals verändert";
    expect(buildHrPdf(content, { version }, fonts).output()).toBe(pdf);
    expect(JSON.stringify(version)).toBe(before);
    expect(fetchMock).not.toHaveBeenCalled();
    const noLogoVersion = {
      ...version,
      content: { ...version.content, companyLogo: undefined },
    };
    expect(
      buildHrPdf(
        { ...content, companyLogo: PNG },
        { version: noLogoVersion },
        fonts
      ).output()
    ).not.toContain("/Subtype /Image");
    expect(
      buildHrPdf(
        { ...content, companyLogo: "https://example.invalid/logo.png" },
        {},
        fonts
      ).output()
    ).not.toContain("/Subtype /Image");
    expect(
      buildHrPdf(
        { ...content, companyLogo: PNG },
        { draft: true },
        fonts
      ).output()
    ).toContain("/Subtype /Image");
  });
});

describe("Goal progress and automatic follow-up references", () => {
  it("imports the HR goal's support into a newly created action", () => {
    const next = hrCommand(hrWorkspace("reviewed"), "finalize");
    expect(
      next.actions.find(action => action.id === "hr-goal-a")?.support
    ).toBe("Zeit und Begleitung");
  });

  it("keeps updated action support through correction finalization and leaves the old final snapshot unchanged", () => {
    const initial = hrWorkspace("finalized");
    const originalVersion = structuredClone(
      initial.conversations[0].hr!.versions[0]
    );
    const originalVersionJson = JSON.stringify(originalVersion);
    const action = initial.actions.find(item => item.id === "hr-goal-a")!;
    action.support = "Laufend geänderte Unterstützung";

    let next = applyHrCommand(
      initial,
      {
        type: "correct",
        conversationId: HR_CONVERSATION,
        reason: "Ziel präzisiert",
      },
      HR_ACTOR,
      HR_NOW
    );
    const content = structuredClone(next.conversations[0].hr!.draft);
    content.goals[0].title = "Präzisiertes Ziel";
    next = applyHrCommand(
      next,
      { type: "save", conversationId: HR_CONVERSATION, content },
      HR_ACTOR,
      HR_NOW
    );
    next = applyHrCommand(
      next,
      { type: "requestReview", conversationId: HR_CONVERSATION },
      HR_ACTOR,
      HR_NOW
    );
    next = applyHrReview(
      next,
      HR_CONVERSATION,
      reviewInput(next),
      "Testperson A",
      "personal_link",
      HR_NOW
    );
    next = hrCommand(next, "finalize");

    expect(next.actions.find(item => item.id === "hr-goal-a")?.support).toBe(
      "Laufend geänderte Unterstützung"
    );
    expect(JSON.stringify(next.conversations[0].hr!.versions[0])).toBe(
      originalVersionJson
    );
    expect(next.conversations[0].hr!.versions[0]).toEqual(originalVersion);
  });

  it.each<ActionProgress>(["open", "in_progress", "blocked", "done"])(
    "synchronises the legacy done flag for %s without changing identity",
    progress => {
      const action = workspaceFixture().actions[0];
      const original = { ...action };
      const updated = withActionProgress(action, {
        progress,
        progressNote: "Aktueller Stand",
        support: "Begleitung",
      });
      expect(updated.done).toBe(progress === "done");
      expect(actionProgress(updated)).toBe(progress);
      expect(updated).toMatchObject({
        id: action.id,
        personId: action.personId,
        conversationId: action.conversationId,
        due: action.due,
        progressNote: "Aktueller Stand",
        support: "Begleitung",
      });
      expect(action).toEqual(original);
      expect(actionSchema.safeParse(updated).success).toBe(true);
    }
  );

  it("normalises legacy display without rewriting contradictory stored records", () => {
    vi.stubGlobal("React", React);
    const action = workspaceFixture().actions[0];
    expect(actionProgress(action)).toBe("open");
    expect(actionProgress({ ...action, done: true })).toBe("done");
    expect(actionProgress({ ...action, done: true, progress: "blocked" })).toBe(
      "done"
    );
    expect(actionProgress({ ...action, done: false, progress: "done" })).toBe(
      "open"
    );
    const html = renderToStaticMarkup(
      createElement(GoalProgress, {
        action: {
          ...action,
          progress: "blocked",
          progressNote: "Wartet auf Zugriff",
          support: "Adminfreigabe",
        },
      })
    );
    expect(html).toContain("Blockiert");
    expect(html).toContain("Wartet auf Zugriff");
    expect(html).toContain("Adminfreigabe");
    expect(html).not.toContain("<form");
  });

  it("shows only prior unfinished goals for the same person and retains their source references", () => {
    const workspace = workspaceFixture();
    const previous = workspace.conversations[0];
    previous.date = "2026-12-01";
    previous.status = "completed";
    const current = {
      ...structuredClone(previous),
      id: "next-conversation",
      date: "2026-12-10",
      status: "planned" as const,
    };
    const future = {
      ...structuredClone(previous),
      id: "future-conversation",
      date: "2026-12-20",
    };
    const archived = {
      ...structuredClone(previous),
      id: "archived-conversation",
      archivedAt: HR_NOW,
    };
    workspace.conversations.push(current, future, archived);
    workspace.actions[0].progress = "blocked";
    workspace.actions[0].progressNote = "Wartet auf Budget";
    workspace.actions[0].support = "Entscheid nötig";
    workspace.actions[1].done = true;
    workspace.actions.push(
      {
        ...workspace.actions[0],
        id: "current-goal",
        conversationId: current.id,
      },
      { ...workspace.actions[0], id: "future-goal", conversationId: future.id },
      {
        ...workspace.actions[0],
        id: "archived-goal",
        conversationId: archived.id,
      }
    );
    const before = JSON.stringify(workspace);
    const result = previousOpenActions(workspace, current);
    expect(result).toEqual([workspace.actions[0]]);
    expect(result[0]).toBe(workspace.actions[0]);
    expect(result[0]).toMatchObject({
      conversationId: previous.id,
      due: "2026-12-20",
      progress: "blocked",
      progressNote: "Wartet auf Budget",
      support: "Entscheid nötig",
    });
    expect(previousOpenActions(workspace, current)).toEqual(result);
    expect(JSON.stringify(workspace)).toBe(before);
    workspace.actions[0] = withActionProgress(workspace.actions[0], {
      progress: "done",
      progressNote: "Abgeschlossen",
      support: "",
    });
    expect(previousOpenActions(workspace, current)).toEqual([]);
  });
});
