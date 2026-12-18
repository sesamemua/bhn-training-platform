import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { amounts, documents, sections, stepsOf, titles, type Answers, type Stream } from "./applications";

type Packaged = {
  id: string;
  stream: Stream;
  cycle: string;
  status: string;
  revision: number;
  submittedAt: Date | null;
  updatedAt: Date;
  answers: Answers;
  files: { slot: string; name: string; content: Uint8Array }[];
  signoffs: {
    role: string;
    email: string;
    signedName: string | null;
    signedAt: Date | null;
    revision: number;
  }[];
  attestation: boolean;
};

// The standard PDF font only covers Western European letters; anything else prints as "?".
// ponytail: embed a Unicode font (needs @pdf-lib/fontkit) if names in other scripts become common.
const plain = (text: string) =>
  text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/\r/g, "")
    .replace(/[^\n\x20-\x7E\xA0-\xFF]/g, "?");
const when = (d: Date | null) =>
  d
    ? d.toLocaleString("en-CA", { timeZone: "America/Toronto", dateStyle: "medium", timeStyle: "short" })
    : "";

// One PDF per application: every answer, the funding, the signatures, then each uploaded PDF in order.
export async function applicationPackage(app: Packaged) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const [W, H, M] = [612, 792, 48];
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  const line = (text: string, size = 10, f: PDFFont = font, indent = 0, color = rgb(0.1, 0.1, 0.12)) => {
    const width = W - 2 * M - indent;
    for (const para of plain(text).split("\n")) {
      let row = "";
      const rows: string[] = [];
      for (const word of para.split(" ")) {
        const next = row ? row + " " + word : word;
        if (f.widthOfTextAtSize(next, size) <= width) row = next;
        else {
          if (row) rows.push(row);
          row = word;
          while (f.widthOfTextAtSize(row, size) > width) {
            let cut = row.length - 1;
            while (cut > 1 && f.widthOfTextAtSize(row.slice(0, cut), size) > width) cut--;
            rows.push(row.slice(0, cut));
            row = row.slice(cut);
          }
        }
      }
      rows.push(row);
      for (const r of rows) {
        if (y < M + size) {
          page = doc.addPage([W, H]);
          y = H - M;
        }
        page.drawText(r, { x: M + indent, y: y - size, size, font: f, color });
        y -= size + 4;
      }
    }
  };
  const gap = (n = 8) => (y -= n);
  const grey = rgb(0.42, 0.42, 0.46);

  line("BioHubNet EXPERIENCE  /  " + titles[app.stream], 9, bold, 0, grey);
  gap(4);
  line(app.answers.name || "Unnamed applicant", 20, bold);
  line(
    [
      app.cycle,
      app.submittedAt ? "Submitted " + when(app.submittedAt) : "Not submitted (" + app.status + ")",
      "Revision " + app.revision,
      "Downloaded " + when(new Date()),
    ].join("  |  "),
    9,
    font,
    0,
    grey,
  );
  gap(10);

  const steps = stepsOf(sections(app.stream, app.answers, true));
  steps.forEach((s, i) => {
    const fields = s.sections.flatMap((g) => g.fields).filter((f) => app.answers[f.id]);
    if (!fields.length) return;
    gap(6);
    line(i + 1 + ". " + s.title, 13, bold);
    gap(2);
    for (const f of fields) {
      const v = app.answers[f.id];
      line(f.label, 8.5, bold, 0, grey);
      line(f.type === "check" && v === "yes" ? "Confirmed" : v, 10, font, 8);
      gap(3);
    }
  });

  const money = amounts(app.stream, app.answers);
  const cad = (n: number) => "$" + n.toLocaleString("en-CA", { minimumFractionDigits: 2 });
  gap(6);
  line("Funding requested", 13, bold);
  if (money.stipend) line("Stipend: " + cad(money.stipend), 10, font, 8);
  if (money.travel) line("Travel: " + cad(money.travel), 10, font, 8);
  if (money.housing) line("Housing: " + cad(money.housing), 10, font, 8);
  line("Total: " + cad(money.total), 10, bold, 8);

  gap(6);
  line("Signatures (revision " + app.revision + ")", 13, bold);
  const current = app.signoffs.filter((s) => s.revision === app.revision);
  const roles = app.stream === "mobility" ? ["applicant"] : ["applicant", "home", "host"];
  for (const role of roles) {
    const s = current.find((r) => r.role === role);
    const who = role === "applicant" ? "Applicant" : role === "home" ? "Home supervisor" : "Host supervisor";
    line(
      who +
        ": " +
        (s?.signedAt ? (s.signedName ?? "") + " <" + s.email + ">, " + when(s.signedAt) : "Not signed"),
      10,
      font,
      8,
    );
  }

  gap(6);
  line("Documents", 13, bold);
  const slots = documents(app.stream, app.answers);
  const listed = [
    ...slots.map((d) => ({ slot: d.slot, label: d.label })),
    ...app.files
      .filter((f) => !slots.some((d) => d.slot === f.slot))
      .map((f) => ({ slot: f.slot, label: "Accommodation quote" })),
  ];
  const attached: { label: string; content: Uint8Array }[] = [];
  for (const d of listed) {
    const file = app.files.find((f) => f.slot === d.slot);
    line(d.label + ": " + (file ? file.name + " (attached below)" : "Missing"), 10, font, 8);
    if (file) attached.push({ label: d.label, content: file.content });
  }
  if (app.attestation)
    line("Research security attestation: held separately; use the restricted download.", 10, font, 8, grey);

  for (const a of attached) {
    try {
      const src = await PDFDocument.load(a.content, { ignoreEncryption: true });
      for (const p of await doc.copyPages(src, src.getPageIndices())) doc.addPage(p);
    } catch {
      page = doc.addPage([W, H]);
      y = H - M;
      line(a.label + ": this PDF could not be merged. Download it from the application page.", 11, bold);
    }
  }
  doc.setTitle(plain((app.answers.name || "Application") + " - " + titles[app.stream]));
  return doc.save();
}
