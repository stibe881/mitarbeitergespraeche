import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { jsPDF } from "jspdf";
import type { HrContent, HrVersion } from "@shared/hr";
import { buildHrPdf, downloadHrPdf } from "../client/src/teamraum/hrPdf";

// Entirely synthetic fixtures; the tests never fetch network data or personnel records.
const regularBytes = readFileSync(
  fileURLToPath(
    new URL("../client/public/fonts/DejaVuSans.ttf", import.meta.url)
  )
);
const boldBytes = readFileSync(
  fileURLToPath(
    new URL("../client/public/fonts/DejaVuSans-Bold.ttf", import.meta.url)
  )
);
const fonts = {
  regular: regularBytes.toString("base64"),
  bold: boldBytes.toString("base64"),
};

function fixture(overrides: Partial<HrContent> = {}): HrContent {
  return {
    companyName: "Fiktive Übungsfirma AG",
    employeeName: "Testperson ÄÖü",
    employeeNumber: "SYNTH-001",
    department: "Übungsabteilung Zürich",
    role: "Fiktive Qualitätsprüfung",
    managerName: "Synthetische Führungsperson",
    conversationDate: "2026-12-01",
    conversationType: "Jahresgespräch",
    periodStart: "2026-01-01",
    periodEnd: "2026-12-01",
    summary: "Rückblick: klare Absprachen und gemeinsame Gesprächsergebnisse.",
    achievements: "Übungsprojekt erfolgreich abgeschlossen.",
    challenges: "Herausforderungen transparent besprochen.",
    managerFeedback: "Verlässliche Zusammenarbeit und offene Rückmeldungen.",
    employeeFeedback: "Wünsche und Perspektiven wurden angehört.",
    development: "Weiterbildung zur Qualitätssicherung.",
    goals: [
      {
        id: "synthetic-goal",
        title: "Übungsprozess verbessern",
        successCriteria:
          "Drei messbare Verbesserungen bis zum Termin umsetzen.",
        owner: "employee",
        due: "2027-03-31",
        support: "Zwei Schulungstage und wöchentlicher Austausch.",
      },
    ],
    employeeStatement:
      "Eine abweichende Sicht bleibt ausdrücklich dokumentiert.",
    ...overrides,
  };
}

function finalVersion(
  content = fixture(),
  overrides: Partial<HrVersion> = {}
): HrVersion {
  return {
    version: 3,
    content,
    finalizedAt: "2026-12-02T10:15:00.000Z",
    finalizedBy: "Synthetische Finalisierungsperson",
    correctionReason: "Fiktiver Termin wurde berichtigt.",
    review: {
      draftRevision: 2,
      outcome: "acknowledged",
      statement: "Gelesen und besprochen; keine automatische Zustimmung.",
      changeRequest: "",
      reviewedAt: "2026-12-01T14:30:00.000Z",
      reviewerName: "Fiktive Reviewperson",
      method: "personal_link",
    },
    ...overrides,
  };
}

type TextRun = {
  text: string;
  x: number;
  top: number;
  size: number;
  bold: boolean;
};

/**
 * Read actual Identity-H text operators using each embedded font's ToUnicode map.
 * This narrow helper intentionally covers jsPDF's uncompressed TTF output only:
 * assertions check PDF bytes and extractable Unicode, not mocks or screenshot pixels.
 * It uses no extra PDF dependency or OS-specific command.
 */
function pdfPages(pdf: jsPDF): TextRun[][] {
  const output = pdf.output();
  expect(output.slice(0, 5)).toBe("%PDF-");
  const objects = new Map<string, string>();
  for (const match of output.matchAll(
    /(?:^|\n)(\d+) 0 obj\r?\n([\s\S]*?)\r?\nendobj/g
  )) {
    objects.set(match[1], match[2]);
  }
  const resources = new Map<
    string,
    { map: Map<string, string>; bold: boolean }
  >();
  for (const ref of output.matchAll(/\/(F\d+) (\d+) 0 R/g)) {
    const fontObject = objects.get(ref[2]) ?? "";
    const unicodeRef = /\/ToUnicode (\d+) 0 R/.exec(fontObject);
    if (!unicodeRef) continue;
    const cmap = objects.get(unicodeRef[1]) ?? "";
    const map = new Map<string, string>();
    for (const chars of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
      for (const pair of chars[1].matchAll(/<([\da-f]+)>\s*<([\da-f]+)>/gi)) {
        const units = pair[2].match(/.{4}/g) ?? [];
        map.set(
          pair[1].toLowerCase(),
          String.fromCharCode(...units.map(x => parseInt(x, 16)))
        );
      }
    }
    resources.set(ref[1], { map, bold: /Bold/.test(fontObject) });
  }
  const scale = 72 / 25.4;
  const height = pdf.internal.pageSize.getHeight();
  const pages: TextRun[][] = [];
  for (const object of objects.values()) {
    if (!/\/Type \/Page\s/.test(object)) continue;
    const contentsRef = /\/Contents (\d+) 0 R/.exec(object);
    expect(contentsRef).not.toBeNull();
    const stream = objects.get(contentsRef![1]) ?? "";
    const runs: TextRun[] = [];
    for (const block of stream.matchAll(/\bBT\s([\s\S]*?)\sET\b/g)) {
      const fontRef = /\/(F\d+) ([\d.]+) Tf/.exec(block[1]);
      const position = /([-\d.]+) ([-\d.]+) Td/.exec(block[1]);
      const hex = /<([\da-f]*)> Tj/i.exec(block[1]);
      expect(fontRef).not.toBeNull();
      expect(position).not.toBeNull();
      expect(hex).not.toBeNull();
      const font = resources.get(fontRef![1]);
      expect(font).toBeDefined();
      const text = (hex![1].match(/.{4}/g) ?? [])
        .map(glyph => {
          const character = font!.map.get(glyph.toLowerCase());
          expect(
            character,
            `Missing ToUnicode mapping for ${glyph}`
          ).toBeDefined();
          return character;
        })
        .join("");
      const size = Number(fontRef![2]);
      runs.push({
        text,
        x: Number(position![1]) / scale,
        top: height - Number(position![2]) / scale - (size * 0.85) / scale,
        size,
        bold: font!.bold,
      });
    }
    expect(runs.length).toBeGreaterThan(0);
    pages.push(runs);
  }
  expect(pages).toHaveLength(pdf.getNumberOfPages());
  return pages;
}

function extracted(pdf: jsPDF): string {
  return pdfPages(pdf)
    .flat()
    .map(run => run.text)
    .join("\n");
}

function deepFreeze<T extends object>(value: T): T {
  Object.freeze(value);
  for (const child of Object.values(value)) {
    if (child && typeof child === "object") deepFreeze(child);
  }
  return value;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("HR PDF builder", () => {
  it("creates a real A4 portrait PDF with official fields, goals, Unicode and draft/demo status", () => {
    const pdf = buildHrPdf(fixture(), { draft: true, demo: true }, fonts);
    const bytes = Buffer.from(pdf.output("arraybuffer"));
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.internal.pageSize.getWidth()).toBeCloseTo(210, 1);
    expect(pdf.internal.pageSize.getHeight()).toBeCloseTo(297, 1);
    expect(pdf.getNumberOfPages()).toBeGreaterThanOrEqual(2);
    expect(pdf.getNumberOfPages()).toBeLessThanOrEqual(5);
    const text = extracted(pdf);
    for (const expected of [
      "Fiktive Übungsfirma AG",
      "Mitarbeitergespräch – HR-Protokoll",
      "ENTWURF – nicht für Abgabe · DEMO",
      "Testperson ÄÖü",
      "SYNTH-001",
      "Übungsabteilung Zürich",
      "Fiktive Qualitätsprüfung",
      "Synthetische Führungsperson",
      "01.12.2026",
      "Jahresgespräch",
      "01.01.2026",
      "Rückblick & Gesprächsergebnisse",
      "Erfolge",
      "Herausforderungen",
      "Feedback vorgesetzte Person",
      "Feedback Mitarbeitende",
      "Entwicklung",
      "Ziele & Vereinbarungen",
      "Übungsprozess verbessern",
      "Messbares Erfolgskriterium",
      "Verantwortlich",
      "31.03.2027",
      "Unterstützung",
      "Stellungnahme / abweichende Sicht",
      "Unterschriften",
      "Ort / Datum",
    ])
      expect(text).toContain(expected);
    expect(text).not.toContain("FINAL");
    expect(text.match(/Ort \/ Datum/g)).toHaveLength(2);
    expect(pdf.output()).toContain("/FontFile2");
    expect(pdf.output()).toContain("/ToUnicode");
    expect(pdf.output()).not.toContain("/Subtype /Image");
  });

  it("uses only the final snapshot, preserves review evidence and ignores mutable/private/handover state", () => {
    const version = deepFreeze(
      finalVersion(fixture({ summary: "UNVERÄNDERLICHER SNAPSHOT" }))
    );
    const mutable = fixture({
      companyName: "MUTABLE FIRMA",
      summary: "MUTABLE INHALT",
    });
    Object.assign(mutable, {
      privateNotes: "GEHEIME NOTIZ",
      handoverStatus: "AN HR ÜBERGEBEN",
    });
    const before = JSON.stringify({ mutable, version });
    const pdf = buildHrPdf(mutable, { version }, fonts);
    const text = extracted(pdf);
    for (const expected of [
      "FINAL v3",
      "UNVERÄNDERLICHER SNAPSHOT",
      "Fiktive Übungsfirma AG",
      "Reviewnachweis",
      "Gelesen / besprochen (acknowledged)",
      version.review.reviewedAt,
      version.review.reviewerName,
      "Bestätigung dokumentiert gelesen/besprochen, nicht automatisch Einverständnis.",
      "Persönlicher Freigabelink ist keine verifizierte digitale Unterschrift.",
      "Finalisierung & Version",
      version.finalizedAt,
      version.finalizedBy,
      version.correctionReason,
    ])
      expect(text.replace(/\s+/g, " ")).toContain(expected);
    for (const excluded of [
      "MUTABLE FIRMA",
      "MUTABLE INHALT",
      "GEHEIME NOTIZ",
      "AN HR ÜBERGEBEN",
      "ENTWURF",
    ]) {
      expect(text).not.toContain(excluded);
    }
    mutable.summary = "NACH DER FINALISIERUNG NOCHMALS GEÄNDERT";
    expect(buildHrPdf(mutable, { version }, fonts).output()).toBe(pdf.output());
    mutable.summary = "MUTABLE INHALT";
    expect(JSON.stringify({ mutable, version })).toBe(before);
  });

  it("records disagreement without implying agreement or a verified digital signature", () => {
    const version = finalVersion();
    version.review.outcome = "disagreed";
    version.review.statement =
      "Abweichende Sicht: der fiktive Erfolg ist anders zu bewerten.";
    const text = extracted(
      buildHrPdf(fixture(), { version, demo: true }, fonts)
    );
    expect(text).toContain("FINAL v3 · DEMO");
    expect(text).toContain("Abweichende Sicht dokumentiert (disagreed)");
    expect(text.replace(/\s+/g, " ")).toContain(version.review.statement);
    expect(text.replace(/\s+/g, " ")).toContain(
      "nicht automatisch Einverständnis"
    );
    expect(text.replace(/\s+/g, " ")).toContain(
      "keine verifizierte digitale Unterschrift"
    );
  });

  it("never labels unversioned content FINAL and uses a snapshot even for a marked draft copy", () => {
    expect(extracted(buildHrPdf(fixture(), { draft: false }, fonts))).toContain(
      "ENTWURF – nicht für Abgabe"
    );
    const version = finalVersion(fixture({ summary: "SNAPSHOT ALS ENTWURF" }));
    const text = extracted(
      buildHrPdf(
        fixture({ summary: "NICHT DER SNAPSHOT" }),
        { version, draft: true },
        fonts
      )
    );
    expect(text).toContain("SNAPSHOT ALS ENTWURF");
    expect(text).not.toContain("NICHT DER SNAPSHOT");
    expect(text).not.toContain("FINAL v3");
  });

  it("renders every missing field explicitly and uses Teamraum as company fallback", () => {
    const empty = fixture();
    for (const key of Object.keys(empty) as (keyof HrContent)[]) {
      if (key === "goals") empty.goals = [];
      else empty[key] = "";
    }
    const pdf = buildHrPdf(empty, {}, fonts);
    const text = extracted(pdf);
    expect(text).toContain("Teamraum");
    expect(text.match(/Nicht festgehalten/g)?.length).toBeGreaterThanOrEqual(
      17
    );
    expect(text).not.toMatch(/undefined|null/);
  });

  it("keeps long text, long words, fields, goals and review within margins on every page", () => {
    const paragraphs = Array.from(
      { length: 90 },
      (_, i) =>
        `Zeile ${i + 1}: Zürich, Wünsche und Unterstützung werden ausführlich und nachvollziehbar festgehalten.`
    ).join("\n");
    const content = fixture({
      companyName: "Langer synthetischer Firmenkopf ".repeat(18) + "FIRMENENDE",
      employeeName: "Langer Testname ".repeat(150) + "NAMENSENDE",
      summary: paragraphs + "\nRÜCKBLICKENDE",
      achievements: paragraphs + "\nERFOLGSENDE",
      challenges: "W".repeat(3000) + "\nLANGWORTENDE",
      managerFeedback: paragraphs + "\nVORGESETZTENENDE",
      employeeFeedback: paragraphs + "\nMITARBEITENDENENDE",
      development: paragraphs + "\nENTWICKLUNGSENDE",
      employeeStatement: paragraphs + "\nSTELLUNGNAHMENENDE",
      goals: [
        {
          id: "long-1",
          title: "Langziel",
          successCriteria: paragraphs + "\nZIELENDE",
          owner: "manager",
          due: "2027-05-01",
          support: paragraphs + "\nUNTERSTÜTZUNGSENDE",
        },
        {
          id: "long-2",
          title: "Zweites Langziel",
          successCriteria: "Vier Übungsfälle.",
          owner: "employee",
          due: "2027-06-01",
          support: "Synthetische Unterstützung.",
        },
      ],
    });
    const version = finalVersion(content);
    version.review.statement = paragraphs + "\nREVIEWENDE";
    const pdf = buildHrPdf(
      fixture({ summary: "IGNORIERT" }),
      { version, demo: true },
      fonts
    );
    const pages = pdfPages(pdf);
    expect(pages.length).toBeGreaterThan(15);
    const allText = pages
      .flat()
      .map(run => run.text)
      .join("\n");
    for (const marker of [
      "FIRMENENDE",
      "NAMENSENDE",
      "RÜCKBLICKENDE",
      "ERFOLGSENDE",
      "LANGWORTENDE",
      "VORGESETZTENENDE",
      "MITARBEITENDENENDE",
      "ENTWICKLUNGSENDE",
      "ZIELENDE",
      "UNTERSTÜTZUNGSENDE",
      "STELLUNGNAHMENENDE",
      "REVIEWENDE",
    ]) {
      expect(allText).toContain(marker);
    }
    expect(allText.match(/W/g)?.length).toBeGreaterThanOrEqual(3000);
    pages.forEach((page, index) => {
      const pageText = page.map(run => run.text).join("\n");
      expect(pageText).toContain("FINAL v3 · DEMO");
      expect(pageText).toContain("Vertraulich · Version v3");
      expect(pageText).toContain(`Seite ${index + 1}/${pages.length}`);
      for (const run of page) {
        expect(run.x).toBeGreaterThanOrEqual(17.99);
        pdf.setFont("TeamraumDejaVu", run.bold ? "bold" : "normal");
        pdf.setFontSize(run.size);
        expect(run.x + pdf.getTextWidth(run.text)).toBeLessThanOrEqual(192.01);
        expect(run.top).toBeGreaterThanOrEqual(13.99);
        expect(run.top).toBeLessThanOrEqual(283.01);
        if (run.top > 31 && run.top < 278) {
          expect(run.top + (run.size * 25.4) / 72).toBeLessThanOrEqual(273.01);
        }
      }
      // Distinct body rows have enough vertical room; labels/values sharing a row are expected.
      const rows = [
        ...new Set(
          page
            .filter(run => run.top >= 35 && run.top < 278)
            .map(run => Number(run.top.toFixed(2)))
        ),
      ].sort((a, b) => a - b);
      for (let i = 1; i < rows.length; i++) {
        expect(rows[i] - rows[i - 1]).toBeGreaterThanOrEqual(4.9);
      }
    });
  }, 20000);

  it("builds without network or DOM access and does not mutate frozen inputs", () => {
    const fetchMock = vi.fn(() => {
      throw new Error("Unexpected network access");
    });
    vi.stubGlobal("fetch", fetchMock);
    const content = deepFreeze(fixture());
    const options = deepFreeze({ demo: true, draft: true });
    const fontInputs = deepFreeze({ ...fonts });
    const before = JSON.stringify({ content, options, fontInputs });
    const first = buildHrPdf(content, options, fontInputs).output();
    expect(buildHrPdf(content, options, fontInputs).output()).toBe(first);
    expect(JSON.stringify({ content, options, fontInputs })).toBe(before);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("HR PDF browser download (mocked DOM, no browser or network)", () => {
  it("fetches the two relative font assets once, shares concurrent loads and downloads real PDF blobs", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async (path: string) => {
      const bytes = path.endsWith("-Bold.ttf") ? boldBytes : regularBytes;
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => Uint8Array.from(bytes).buffer,
      };
    });
    vi.stubGlobal("fetch", fetchMock);
    const anchors: {
      href: string;
      download: string;
      click: ReturnType<typeof vi.fn>;
      remove: ReturnType<typeof vi.fn>;
    }[] = [];
    const appendChild = vi.fn();
    vi.stubGlobal("document", {
      body: { appendChild },
      createElement: vi.fn((tag: string) => {
        expect(tag).toBe("a");
        const anchor = {
          href: "",
          download: "",
          click: vi.fn(),
          remove: vi.fn(),
        };
        anchors.push(anchor);
        return anchor;
      }),
    });
    const blobs: Blob[] = [];
    vi.spyOn(URL, "createObjectURL").mockImplementation(blob => {
      blobs.push(blob as Blob);
      return `blob:synthetic-${blobs.length}`;
    });
    const revoke = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    const version = finalVersion();
    await Promise.all([
      downloadHrPdf(fixture({ employeeName: "MUTABLER DATEINAME" }), {
        version,
      }),
      downloadHrPdf(fixture(), { draft: true, demo: true }),
    ]);
    await downloadHrPdf(fixture(), { draft: true });
    expect(fetchMock.mock.calls.map(call => call[0])).toEqual([
      "/fonts/DejaVuSans.ttf",
      "/fonts/DejaVuSans-Bold.ttf",
    ]);
    expect(appendChild).toHaveBeenCalledTimes(3);
    expect(anchors).toHaveLength(3);
    expect(anchors[0].download).toContain("Testperson-ÄÖü-v3.pdf");
    expect(anchors[0].download).not.toContain("MUTABLER");
    expect(anchors[1].download).toMatch(/-Entwurf-DEMO\.pdf$/);
    for (const anchor of anchors) {
      expect(anchor.download).toMatch(/\.pdf$/);
      expect(anchor.click).toHaveBeenCalledOnce();
      expect(anchor.remove).toHaveBeenCalledOnce();
    }
    for (const blob of blobs) {
      expect(blob.type).toBe("application/pdf");
      expect(
        Buffer.from(await blob.arrayBuffer())
          .subarray(0, 5)
          .toString()
      ).toBe("%PDF-");
    }
    expect(revoke).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    expect(revoke).toHaveBeenCalledTimes(3);
  });

  it("rejects failed font loading and permits a fresh attempt instead of caching the rejection", async () => {
    vi.resetModules();
    const { downloadHrPdf: freshDownload } = await import(
      "../client/src/teamraum/hrPdf"
    );
    const fetchMock = vi.fn(async () => ({ ok: false, status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(freshDownload(fixture(), {})).rejects.toThrow("503");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await expect(freshDownload(fixture(), {})).rejects.toThrow("503");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
