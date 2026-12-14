import { jsPDF } from "jspdf";
import type { HrContent, HrReview, HrVersion } from "@shared/hr";
import {
  hrReviewMethodLabel,
  hrTopicText,
  isEmbeddedCompanyLogo,
} from "@shared/hr";

type PdfOptions = { version?: HrVersion; draft?: boolean; demo?: boolean };
type PdfFonts = { regular: string; bold: string };

const BRAND = "#2d5b48";
const INK = "#24312b";
const MUTED = "#65726b";
const EMPTY = "Nicht festgehalten";
const TITLE = "Mitarbeitergespräch – HR-Protokoll";
const FONT = "TeamraumDejaVu";
const REVIEW_NOTE =
  "Bestätigung dokumentiert gelesen/besprochen, nicht automatisch Einverständnis. " +
  "Persönlicher Freigabelink ist keine verifizierte digitale Unterschrift.";

/** Keep user-entered text as text, including Unicode and explicit paragraph breaks. */
function clean(value: string | undefined): string {
  return (value ?? "")
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/\t/g, "    ")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim();
}

function present(value: string | undefined): string {
  return clean(value) || EMPTY;
}

function date(value: string | undefined): string {
  const text = clean(value);
  // Do not reinterpret free text or shift date-only fields into another timezone.
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : text || EMPTY;
}

function reviewOutcome(outcome: HrReview["outcome"]): string {
  switch (outcome) {
    case "acknowledged":
      return "Gelesen / besprochen (acknowledged)";
    case "disagreed":
      return "Abweichende Sicht dokumentiert (disagreed)";
    case "changes_requested":
      return "Änderungen angefragt (changes_requested)";
    default:
      return EMPTY;
  }
}

/** A stable PDF identifier: repeated exports never depend on random IDs or the current time. */
function fileId(value: string): string {
  return [0x811c9dc5, 0x12345678, 0x9e3779b9, 0x85ebca6b]
    .map(seed => {
      let hash = seed;
      for (let i = 0; i < value.length; i++) {
        hash = Math.imul(hash ^ value.charCodeAt(i), 0x01000193);
      }
      return (hash >>> 0).toString(16).padStart(8, "0");
    })
    .join("");
}

/**
 * Only HrContent and the immutable version evidence enter this document. No workspace,
 * private notes, handover state, browser APIs, fetches, or input mutations are used.
 * A version always wins over the mutable content argument, even for a marked draft copy.
 */
export function buildHrPdf(
  content: HrContent,
  options: PdfOptions,
  fonts: PdfFonts
): jsPDF {
  const version = options.version;
  const source = version?.content ?? content;
  const final = Boolean(version) && options.draft !== true;
  const versionLabel = version ? `v${version.version}` : "–";
  const status = final ? `FINAL ${versionLabel}` : "ENTWURF – nicht für Abgabe";
  const statusText = `${status}${options.demo ? " · DEMO" : ""}`;
  const company = clean(source.companyName) || "Teamraum";

  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    putOnlyUsedFonts: true,
    compress: false,
    precision: 4,
  });
  pdf.addFileToVFS("DejaVuSans.ttf", fonts.regular);
  pdf.addFont("DejaVuSans.ttf", FONT, "normal");
  pdf.addFileToVFS("DejaVuSans-Bold.ttf", fonts.bold);
  pdf.addFont("DejaVuSans-Bold.ttf", FONT, "bold");
  pdf.setFont(FONT, "normal");
  // Deterministic metadata keeps the same final snapshot byte-stable across exports.
  const finalizedDate = version?.finalizedAt
    ? new Date(version.finalizedAt)
    : undefined;
  pdf.setCreationDate(
    finalizedDate && Number.isFinite(finalizedDate.getTime())
      ? finalizedDate
      : new Date("2000-01-01T00:00:00.000Z")
  );
  pdf.setFileId(
    fileId(JSON.stringify({ source, version, final, demo: !!options.demo }))
  );
  pdf.setProperties({
    title: TITLE,
    subject: statusText,
    author: company,
    creator: "Teamraum",
  });

  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const left = 18;
  const width = pageWidth - left * 2;
  const top = 36;
  const bottom = pageHeight - 24;
  let y = top;

  function style(size: number, bold = false, color = INK): void {
    pdf.setFont(FONT, bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(color);
  }

  function pageHeader(): void {
    style(8.5, false, MUTED);
    pdf.text(TITLE, left, 14, { baseline: "top" });
    style(11, true, final ? BRAND : "#805c27");
    pdf.text(statusText, left, 21, { baseline: "top" });
    pdf.setDrawColor(BRAND);
    pdf.setLineWidth(0.4);
    pdf.line(left, 30, pageWidth - left, 30);
    y = top;
  }

  function newPage(): void {
    pdf.addPage();
    pageHeader();
  }

  function ensureSpace(height: number): void {
    if (y + height > bottom) newPage();
  }

  function lines(
    value: string,
    textWidth: number,
    size: number,
    bold = false
  ): string[] {
    style(size, bold);
    // jsPDF also splits long words, so URLs/unbroken entries cannot cross the margin.
    return pdf.splitTextToSize(value, textWidth) as string[];
  }

  function text(
    value: string,
    size = 10,
    bold = false,
    color = INK,
    x = left,
    textWidth = width,
    lineHeight = 5.3
  ): void {
    const wrapped = lines(value, textWidth, size, bold);
    for (const line of wrapped) {
      ensureSpace(lineHeight);
      style(size, bold, color); // A new page's header changes the active font/style.
      pdf.text(line, x, y, { baseline: "top" });
      y += lineHeight;
    }
  }

  function heading(title: string): void {
    // Keep the section heading with at least the first body line.
    ensureSpace(17);
    text(title, 11.5, true, BRAND, left, width, 6.5);
    y += 2;
  }

  function section(title: string, value: string): void {
    heading(title);
    text(present(value));
    y += 6;
  }

  function field(label: string, value: string): void {
    const valueX = left + 52;
    const wrapped = lines(value, width - 52, 9.5);
    let first = true;
    for (const line of wrapped) {
      const previousPage = pdf.getNumberOfPages();
      ensureSpace(5.2);
      if (first || previousPage !== pdf.getNumberOfPages()) {
        style(8.5, true, MUTED);
        pdf.text(label, left, y, { baseline: "top" });
      }
      style(9.5);
      pdf.text(line, valueX, y, { baseline: "top" });
      y += 5.2;
      first = false;
    }
    y += 3;
  }

  pageHeader();
  // Only embedded PNG/JPEG data from the selected content snapshot is permitted.
  if (isEmbeddedCompanyLogo(source.companyLogo)) {
    const image = pdf.getImageProperties(source.companyLogo);
    const scale = Math.min(52 / image.width, 20 / image.height);
    const imageWidth = image.width * scale;
    const imageHeight = image.height * scale;
    pdf.addImage(
      source.companyLogo,
      image.fileType,
      left,
      y,
      imageWidth,
      imageHeight
    );
    y += imageHeight + 5;
  }
  // The full company name is rendered as the document's head, never shortened.
  text(company, 16, true, BRAND, left, width, 8);
  y += 3;
  text(TITLE, 17, true, INK, left, width, 8);
  y += 8;

  heading("Offizielle Angaben");
  field("Mitarbeitende", present(source.employeeName));
  field("Personalnummer", present(source.employeeNumber));
  field("Abteilung", present(source.department));
  field("Funktion", present(source.role));
  field("Vorgesetzte Person", present(source.managerName));
  field("Gesprächsdatum", date(source.conversationDate));
  field("Gesprächsart", present(source.conversationType));
  field("Zeitraum von", date(source.periodStart));
  field("Zeitraum bis", date(source.periodEnd));
  y += 4;

  const topics = source.topics ?? [];
  const fixed: [string, string][] = [
    ["Rückblick & Gesprächsergebnisse", source.summary],
    ["Erfolge", source.achievements],
    ["Herausforderungen", source.challenges],
    ["Feedback vorgesetzte Person", source.managerFeedback],
    ["Feedback Mitarbeitende", source.employeeFeedback],
    ["Entwicklung", source.development],
  ];
  // Same rule as the on-screen record: with agenda points, the fixed headings appear only when filled.
  const opening: [string, string][] = source.opening?.trim()
    ? [["Einstieg", source.opening]]
    : [];
  const entries: [string, string][] = topics.length
    ? [
        ...opening,
        ...fixed.slice(0, 1).filter(([, value]) => value.trim()),
        ...topics.map(
          topic =>
            [topic.title, hrTopicText(topic, source.employeeName)] as [
              string,
              string,
            ]
        ),
        ...fixed.slice(1).filter(([, value]) => value.trim()),
      ]
    : [...opening, ...fixed];
  for (const [title, value] of entries) section(title, value);

  heading("Ziele & Vereinbarungen");
  if (!source.goals.length) {
    text(EMPTY);
    y += 6;
  } else {
    source.goals.forEach((goal, index) => {
      ensureSpace(20);
      text(`Ziel ${index + 1}`, 10, true, INK);
      y += 2;
      field("Titel", present(goal.title));
      field("Messbares Erfolgskriterium", present(goal.successCriteria));
      field(
        "Verantwortlich",
        goal.owner === "employee"
          ? "Mitarbeitende"
          : goal.owner === "manager"
            ? "Vorgesetzte Person"
            : EMPTY
      );
      field("Fälligkeit", date(goal.due));
      field("Unterstützung", present(goal.support));
      y += 4;
    });
  }
  section("Stellungnahme / abweichende Sicht", source.employeeStatement);

  if (final && version) {
    heading("Reviewnachweis");
    field("Ergebnis", reviewOutcome(version.review.outcome));
    field("Geprüft am", present(version.review.reviewedAt));
    field("Geprüft durch", present(version.review.reviewerName));
    field("Bestätigungsweg", hrReviewMethodLabel[version.review.method]);
    if (clean(version.review.statement)) {
      field("Review-Stellungnahme", present(version.review.statement));
    }
    if (clean(version.review.changeRequest)) {
      field("Änderungswunsch", present(version.review.changeRequest));
    }
    text(REVIEW_NOTE, 9, false, MUTED, left, width, 5);
    y += 7;

    heading("Finalisierung & Version");
    field("Version", versionLabel);
    field("Finalisiert am", present(version.finalizedAt));
    field("Finalisiert durch", present(version.finalizedBy));
    field("Korrekturgrund", present(version.correctionReason));
    y += 4;
  }

  // Keep the heading and both signatures together; a heading alone is not an HR sign-off page.
  ensureSpace(80);
  heading("Unterschriften");
  // Each signature block is kept intact; it never overlaps the footer or the other block.
  for (const label of ["Mitarbeitende", "Vorgesetzte Person"]) {
    ensureSpace(35);
    text(label, 10, true);
    y += 7;
    pdf.setDrawColor("#aab5ae");
    pdf.setLineWidth(0.2);
    pdf.line(left, y, left + 83, y);
    style(8, false, MUTED);
    pdf.text("Unterschrift", left, y + 2, { baseline: "top" });
    pdf.line(left + 96, y, pageWidth - left, y);
    pdf.text("Ort / Datum", left + 96, y + 2, { baseline: "top" });
    y += 17;
  }

  const totalPages = pdf.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    pdf.setPage(page);
    pdf.setDrawColor("#cbd4ce");
    pdf.setLineWidth(0.2);
    pdf.line(left, pageHeight - 18, pageWidth - left, pageHeight - 18);
    style(8, false, MUTED);
    pdf.text(
      `Vertraulich · Version ${versionLabel}${final ? "" : " · Entwurf"}`,
      left,
      pageHeight - 14,
      { baseline: "top" }
    );
    pdf.text(`Seite ${page}/${totalPages}`, pageWidth - left, pageHeight - 14, {
      align: "right",
      baseline: "top",
    });
  }
  return pdf;
}

let fontsPromise: Promise<PdfFonts> | undefined;

async function fetchFont(path: string): Promise<string> {
  const response = await fetch(path);
  if (!response.ok)
    throw new Error(
      `PDF-Schrift konnte nicht geladen werden (${response.status}).`
    );
  const bytes = new Uint8Array(await response.arrayBuffer());
  // Bounded chunks avoid call-stack limits with the roughly 750 KB TTF files.
  let binary = "";
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return btoa(binary);
}

function loadFonts(): Promise<PdfFonts> {
  if (!fontsPromise) {
    fontsPromise = Promise.all([
      fetchFont("/fonts/DejaVuSans.ttf"),
      fetchFont("/fonts/DejaVuSans-Bold.ttf"),
    ])
      .then(([regular, bold]) => ({ regular, bold }))
      .catch(error => {
        // A temporary failure must not poison later download attempts.
        fontsPromise = undefined;
        throw error;
      });
  }
  return fontsPromise;
}

export async function downloadHrPdf(
  content: HrContent,
  options: PdfOptions
): Promise<void> {
  const fonts = await loadFonts();
  const pdf = buildHrPdf(content, options, fonts);
  const url = URL.createObjectURL(pdf.output("blob"));
  const version = options.version;
  const source = version?.content ?? content;
  const name = (clean(source.employeeName) || "Mitarbeitende")
    .replace(/[^\p{L}\p{N}_-]+/gu, "-")
    .slice(0, 80);
  const suffix =
    version && options.draft !== true ? `v${version.version}` : "Entwurf";
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `Teamraum-HR-Protokoll-${name}-${suffix}${options.demo ? "-DEMO" : ""}.pdf`;
  try {
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    // Browsers need a short grace period to consume the Blob before revocation.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
