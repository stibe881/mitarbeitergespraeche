import { describe, expect, it } from "vitest";
import { nextSteps, retentionDue, requiresHr } from "../shared/reminders";
import { defaultCompanySettings } from "../shared/collaboration";
import { hrWorkspace, HR_NOW } from "./hr.test-fixtures";
const now = new Date(HR_NOW);
describe("Next steps and retention", () => {
  it("honours explicitly not required records and configured conversation rules", () => {
    const w = hrWorkspace();
    w.company = defaultCompanySettings();
    w.conversations[0].hr!.required = false;
    expect(requiresHr(w, w.conversations[0])).toBe(false);
    expect(
      nextSteps(w, [], now).filter(
        s => s.kind === "protocol" && s.href.endsWith(w.conversations[0].id)
      )
    ).toHaveLength(0);
    delete w.conversations[0].hr;
    expect(requiresHr(w, w.conversations[0])).toBe(false);
    w.conversations[0].type = "Jahresgespräch";
    expect(requiresHr(w, w.conversations[0])).toBe(true);
  });
  it("uses the actual review release date and configured review deadline", () => {
    const w = hrWorkspace("review");
    w.company = defaultCompanySettings();
    w.company.reminders.reviewDays = 3;
    w.conversations[0].hr!.reviewRequestedAt = "2026-12-01T09:00:00.000Z";
    const step = nextSteps(w, [], now).find(s => s.kind === "review");
    expect(step).toMatchObject({
      due: "2026-12-04",
      urgent: true,
      who: "employee",
    });
  });
  it("distinguishes a digital handover from HR receipt and change requests", () => {
    const w = hrWorkspace("submitted");
    const base = {
      id: "s1",
      conversationId: w.conversations[0].id,
      version: 1,
      submittedAt: "2026-12-06T09:00:00.000Z",
    };
    expect(
      nextSteps(w, [{ ...base, status: "pending" }], now).find(
        s => s.kind === "receipt"
      )?.who
    ).toBe("hr");
    expect(
      nextSteps(
        w,
        [
          {
            ...base,
            status: "needs_changes",
            response: "Bitte Zeitraum prüfen",
          },
        ],
        now
      ).find(s => s.kind === "receipt")
    ).toMatchObject({ who: "manager", urgent: true });
    expect(
      nextSteps(w, [{ ...base, status: "received" }], now).some(
        s => s.kind === "receipt"
      )
    ).toBe(false);
  });
  it("keeps an old HR receipt separate from a newer final version", () => {
    const w = hrWorkspace("finalized");
    expect(
      nextSteps(
        w,
        [
          {
            id: "s0",
            conversationId: w.conversations[0].id,
            version: 99,
            status: "pending",
            submittedAt: "2026-12-01",
          },
        ],
        now
      ).some(s => s.kind === "receipt")
    ).toBe(false);
  });
  it("reminds about blocked goals even when their due date is later", () => {
    const w = hrWorkspace();
    const c = w.conversations[0];
    w.actions = [
      {
        id: "blocked",
        conversationId: c.id,
        personId: c.personId,
        title: "Ressourcen klären",
        due: "2027-02-01",
        owner: "employee",
        done: false,
        progress: "blocked",
      },
    ];
    expect(nextSteps(w, [], now).find(s => s.kind === "goal")).toMatchObject({
      who: "employee",
      urgent: true,
      title: "Blockiertes Ziel klären",
    });
  });
  it("does not expose archived conversations as active next steps", () => {
    const w = hrWorkspace("review");
    w.conversations[0].archivedAt = HR_NOW;
    expect(
      nextSteps(w, [], now).filter(s => s.href.endsWith(w.conversations[0].id))
    ).toHaveLength(0);
  });
  it("lists only completed, unarchived records past the configured retention period", () => {
    const w = hrWorkspace();
    w.company = defaultCompanySettings();
    w.company.retentionMonths = 12;
    w.conversations[0].date = "2024-12-01";
    w.conversations[0].completedAt = "2024-12-01T09:00:00.000Z";
    expect(retentionDue(w, now)).toHaveLength(1);
    w.conversations[0].archivedAt = HR_NOW;
    expect(retentionDue(w, now)).toHaveLength(0);
  });
});
