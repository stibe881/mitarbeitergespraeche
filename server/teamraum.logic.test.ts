import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  addEmployeeAgenda,
  confirmEmployeeConversation,
  generateShareToken,
  hashShareToken,
  INVALID_SHARE_MESSAGE,
  sanitizeSharedConversation,
  setEmployeeAction,
  SHARE_LIFETIME_MS,
} from "./teamraum.logic";
import {
  addAgendaInputSchema,
  LIMITS,
  saveWorkspaceSchema,
  setActionInputSchema,
  workspaceSchema,
} from "./teamraum.schema";
import { workspaceFixture } from "./teamraum.test-fixtures";

const token = "a".repeat(43);

describe("share privacy boundary", () => {
  it("includes only shared notes and explicitly whitelisted person fields", () => {
    const data = workspaceFixture();
    const result = sanitizeSharedConversation(data, "conversation-a");
    expect(result.person).toEqual({
      name: "Testperson A",
      initials: "TA",
      role: "Entwicklung",
      color: "blue",
    });
    expect(result.conversation.notes.map(note => note.id)).toEqual([
      "note-shared",
    ]);
    expect(result.actions.map(action => action.id)).toEqual([
      "action-employee-a",
      "action-manager-a",
    ]);
    const serialized = JSON.stringify(result);
    for (const forbidden of [
      "TOP-SECRET",
      "note-private",
      "private-a@",
      "private-b@",
      "private-focus",
      "lastMeeting",
      "Other-conversation-secret",
      "Other-action-secret",
      "tokenHash",
      "ownerId",
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it("does not forward unknown stored fields even on nested shared objects", () => {
    const data = workspaceFixture();
    Object.assign(data.conversations[0], {
      privateNotes: "hidden",
      tokenHash: "hash-secret",
    });
    Object.assign(data.conversations[0].notes[1], { privateText: "hidden" });
    Object.assign(data.conversations[0].agenda[0], { privateText: "hidden" });
    Object.assign(data.actions[0], { privateText: "hidden" });
    Object.assign(data.people[0], { secret: "hidden" });
    const result = sanitizeSharedConversation(data, "conversation-a");
    expect(JSON.stringify(result)).not.toContain("hidden");
    expect(JSON.stringify(result)).not.toContain("hash-secret");
  });

  it("returns detached nested objects and excludes actions for the wrong person", () => {
    const data = workspaceFixture();
    data.actions.push({
      ...data.actions[0],
      id: "wrong-person",
      personId: "person-b",
    });
    const result = sanitizeSharedConversation(data, "conversation-a");
    result.conversation.notes[0].text = "changed";
    result.conversation.agenda[0].text = "changed";
    result.actions[0].done = true;
    expect(data.conversations[0].notes[1].text).toBe("Freigegebene Notiz");
    expect(data.conversations[0].agenda[0].text).toBe("Gemeinsames Thema");
    expect(data.actions[0].done).toBe(false);
    expect(
      result.actions.find(action => action.id === "wrong-person")
    ).toBeUndefined();
  });

  it("fails neutrally for a missing conversation or person, without private content", () => {
    const data = workspaceFixture();
    expect(() => sanitizeSharedConversation(data, "missing")).toThrow(
      INVALID_SHARE_MESSAGE
    );
    data.people = [];
    expect(() => sanitizeSharedConversation(data, "conversation-a")).toThrow(
      INVALID_SHARE_MESSAGE
    );
  });
});

describe("employee capabilities", () => {
  it.each(["planned", "active"] as const)(
    "only appends employee agenda in %s without changing appointment or notes",
    status => {
      const data = workspaceFixture();
      data.conversations[0].status = status;
      const before = structuredClone(data);
      addEmployeeAgenda(data, "conversation-a", "Mitarbeitendenthema", "high");
      expect(data.conversations[0].agenda.at(-1)).toMatchObject({
        text: "Mitarbeitendenthema",
        author: "employee",
        priority: "high",
        done: false,
      });
      data.conversations[0].agenda.pop();
      expect(data).toEqual(before);
    }
  );

  it("does not add agenda items to completed conversations or full agendas", () => {
    const data = workspaceFixture();
    expect(() =>
      addEmployeeAgenda(data, "conversation-b", "No", "normal")
    ).toThrow();
    data.conversations[0].agenda = Array.from(
      { length: LIMITS.agenda },
      (_, index) => ({
        id: String(index),
        text: "Topic",
        author: "manager",
        priority: "normal",
        done: false,
      })
    );
    expect(() =>
      addEmployeeAgenda(data, "conversation-a", "No", "normal")
    ).toThrow("Agenda-Limit");
  });

  it("only confirms completed conversations and preserves the first timestamp", () => {
    const data = workspaceFixture();
    expect(() => confirmEmployeeConversation(data, "conversation-a")).toThrow();
    confirmEmployeeConversation(data, "conversation-b");
    const confirmedAt = data.conversations[1].confirmedAt;
    expect(confirmedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    confirmEmployeeConversation(data, "conversation-b");
    expect(data.conversations[1].confirmedAt).toBe(confirmedAt);
  });

  it("changes only an employee-owned action in the same conversation and person", () => {
    const data = workspaceFixture();
    const before = structuredClone(data);
    setEmployeeAction(data, "conversation-a", "action-employee-a", true);
    expect(data.actions[0].done).toBe(true);
    data.actions[0].done = false;
    expect(data).toEqual(before);
    for (const id of ["action-manager-a", "action-employee-b", "missing"]) {
      expect(() => setEmployeeAction(data, "conversation-a", id, true)).toThrow(
        "Massnahme kann"
      );
    }
    data.actions[0].personId = "person-b";
    expect(() =>
      setEmployeeAction(data, "conversation-a", "action-employee-a", true)
    ).toThrow();
  });
});

describe("cryptographic share tokens", () => {
  it("generates independent 32-byte tokens, persists only SHA-256 and expires after 14 days", () => {
    const before = Date.now();
    const first = generateShareToken();
    const second = generateShareToken();
    expect(Buffer.from(first.token, "base64url")).toHaveLength(32);
    expect(first.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first.token).not.toBe(second.token);
    expect(first.tokenHash).toBe(
      createHash("sha256").update(first.token).digest("hex")
    );
    expect(first.tokenHash).toHaveLength(64);
    expect(first.expiresAt.getTime()).toBeGreaterThanOrEqual(
      before + SHARE_LIFETIME_MS
    );
    expect(first.expiresAt.getTime()).toBeLessThanOrEqual(
      Date.now() + SHARE_LIFETIME_MS
    );
  });
  it("never reflects a malformed token in its error", () => {
    const secret = "private-token-that-must-not-be-reflected";
    expect(() => hashShareToken(secret)).toThrow(INVALID_SHARE_MESSAGE);
    try {
      hashShareToken(secret);
    } catch (error) {
      expect(String(error)).not.toContain(secret);
    }
  });
});

describe("strict bounded workspace validation", () => {
  it("accepts the full canonical workspace", () => {
    expect(workspaceSchema.parse(workspaceFixture())).toEqual(
      workspaceFixture()
    );
  });
  it("rejects negative/fractional revisions, unrelated payload fields and oversized agenda text", () => {
    const data = workspaceFixture();
    expect(saveWorkspaceSchema.safeParse({ data, revision: -1 }).success).toBe(
      false
    );
    expect(saveWorkspaceSchema.safeParse({ data, revision: 0.5 }).success).toBe(
      false
    );
    expect(
      saveWorkspaceSchema.safeParse({ data, revision: 0, ownerId: 999 }).success
    ).toBe(false);
    expect(
      addAgendaInputSchema.safeParse({
        token,
        text: "x".repeat(501),
        priority: "normal",
      }).success
    ).toBe(false);
    expect(
      addAgendaInputSchema.safeParse({ token, text: "  ", priority: "normal" })
        .success
    ).toBe(false);
    expect(
      addAgendaInputSchema.parse({
        token,
        text: "  Thema  ",
        priority: "normal",
      }).text
    ).toBe("Thema");
    expect(
      addAgendaInputSchema.safeParse({
        token,
        text: "Thema",
        priority: "normal",
        author: "manager",
      }).success
    ).toBe(false);
    expect(
      setActionInputSchema.safeParse({
        token,
        actionId: "a",
        done: true,
        date: "2026-12-01",
      }).success
    ).toBe(false);
  });
  it.each(["people", "conversations", "actions", "templates"] as const)(
    "limits the %s array",
    key => {
      const data = workspaceFixture();
      // Intentionally invalid: cardinality must be rejected even if IDs are duplicated.
      (data[key] as unknown[]) = Array.from(
        { length: LIMITS[key] + 1 },
        () => data[key][0]
      );
      expect(workspaceSchema.safeParse(data).success).toBe(false);
    }
  );
  it("limits nested arrays, note length, titles and all references", () => {
    const variants = [
      (data: ReturnType<typeof workspaceFixture>) => {
        data.conversations[0].notes[0].text = "x".repeat(10_001);
      },
      (data: ReturnType<typeof workspaceFixture>) => {
        data.conversations[0].agenda = Array.from(
          { length: LIMITS.agenda + 1 },
          () => data.conversations[0].agenda[0]
        );
      },
      (data: ReturnType<typeof workspaceFixture>) => {
        data.conversations[0].notes = Array.from(
          { length: LIMITS.notes + 1 },
          () => data.conversations[0].notes[0]
        );
      },
      (data: ReturnType<typeof workspaceFixture>) => {
        data.templates[0].topics = Array.from(
          { length: LIMITS.topics + 1 },
          () => "Topic"
        );
      },
      (data: ReturnType<typeof workspaceFixture>) => {
        data.people.push(data.people[0]);
      },
      (data: ReturnType<typeof workspaceFixture>) => {
        data.conversations[0].personId = "missing";
      },
      (data: ReturnType<typeof workspaceFixture>) => {
        data.actions[0].personId = "person-b";
      },
      (data: ReturnType<typeof workspaceFixture>) => {
        data.actions[0].conversationId = "missing";
      },
      (data: ReturnType<typeof workspaceFixture>) => {
        data.conversations[0].date = "2026-02-30";
      },
      (data: ReturnType<typeof workspaceFixture>) => {
        Object.assign(data.conversations[0], { extraSecret: "no" });
      },
    ];
    for (const change of variants) {
      const data = workspaceFixture();
      change(data);
      expect(workspaceSchema.safeParse(data).success).toBe(false);
    }
  });
  it("caps the UTF-8 JSON document at 2 MiB even when individual limits pass", () => {
    const data = workspaceFixture();
    data.conversations[0].notes = Array.from(
      { length: LIMITS.notes },
      (_, index) => ({
        ...data.conversations[0].notes[0],
        id: `note-${index}`,
        text: "ä".repeat(10_000),
      })
    );
    const result = workspaceSchema.safeParse(data);
    expect(result.success).toBe(false);
    if (!result.success)
      expect(
        result.error.issues.some(issue => issue.message.includes("2 MiB"))
      ).toBe(true);
  });
});
