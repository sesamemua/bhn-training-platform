import test from "node:test";
import { userInfo } from "node:os";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import { PDFDocument } from "pdf-lib";
import { PrismaClient } from "@prisma/client";
import { acceptingLift, liftWindow } from "../../src/lib/equip/lift-window";
import { issueLiftLink, readLiftLink, sealDeck, readDeck } from "../../src/lib/equip/lift-private";
import { LIFT_WINDOW, liftFields, validatePublicLift } from "../../src/lib/equip/lift-prescreen";
import { reviewScope, liftReviewEmail } from "../../src/lib/equip/lift-review";
import { liftReviewLabel, LIFT_REVIEW_NOTICE } from "../../src/lib/equip/lift-roles";
import { liftReceiptSections } from "../../src/lib/equip/lift-receipt";
import { ACCELERATE, fundingView } from "../../src/components/admin/equip/FundingStreams";

const email = "student@example.test";
const name = "Example Applicant";
const form = {
  fullName: name, companyName: "Example", institutionalEmail: email, departmentProgram: "Engineering",
  institutionAffiliation: "Example College", applicantTitleInCompany: "Founder", applicantTimeCommitment: "50%",
  currentRole: "grad_student" as const, companyOverview: "Example company", projectSummary: "Example project",
  piFullName: "Sample PI", piInstitutionAffiliation: "Example College", piDepartmentProgram: "Engineering",
  piInstitutionalEmail: "pi@example.test", eligibilityStemProfessional: true, eligibilityCanadianIp: true,
  eligibilityHealthOutcomesBiomanufacturing: true, eligibilityAcceleratorParticipated: true, acceleratorPrograms: "Test",
  eligibilityPreseedStageReady: true, eligibilityNoDuplicateFunding: true, eligibilityPiHoldsFunds: true,
  signaturePrintedName: name, signatureDate: "2025-01-01",
};
const until = new Date("2027-01-22T17:00:00Z");
const window = { id: "round8", until };
const applicant = { email, name, window: window.id, id: randomUUID(), create: true };

test("the receipt contains the application, not staff notes, credentials or a storage key", () => {
  const data = { ...form, reviewerNote: "not for applicant", publicToken: "hidden credential",
    ip: { fullPatentChecked: true, fullPatentDate: "2025-12-01" } };
  const receipt = liftReceiptSections(data, until).flatMap(s => s.rows).map(r => r.value).join("\n");
  for (const value of [email, form.companyName, form.piInstitutionalEmail, form.companyOverview,
    form.projectSummary, form.signatureDate, "2025-12-01", "electronic signature"]) assert.ok(receipt.includes(value));
  assert.doesNotMatch(receipt, /not for applicant|hidden credential/);
  assert.equal(fundingView(ACCELERATE, "all"), ACCELERATE);
  assert.equal(fundingView("venture_lift", "all"), "venture_lift");
  assert.equal(fundingView("innovation_fellowship", "all"), "innovation_fellowship");
});

test("no extension into another window, even at noon Eastern", () => {
  assert.equal(acceptingLift(window, new Date(+until - 1)), true);
  assert.equal(acceptingLift(window, until), false);
  assert.equal(acceptingLift(window, new Date(+until + 1)), false);
  assert.equal(acceptingLift(null, new Date(0)), false);
});

test("pre-screen only: no stage, amount, signature stamp or review input accepted", () => {
  assert.deepEqual(validatePublicLift(form, true, until), []);
  assert.equal(validatePublicLift({ ...form, companyOverview: "one ".repeat(100) }, true, until).length, 0);
  for (const f of [{ companyOverview: "one ".repeat(101) }, { projectSummary: "one ".repeat(101) },
    { ip: { fullPatentChecked: true } }, { piInstitutionalEmail: "invalid" }, { signaturePrintedName: "" },
    { signatureDate: "2027-02-01" }, { acceleratorPrograms: "" },
    ...Object.keys(form).filter(k => k.startsWith("eligibility")).map(k => ({ [k]: false }))]) {
    assert.ok(validatePublicLift({ ...form, ...f }, true, until).length);
  }
  assert.ok(validatePublicLift(form, false, until).length);
  for (const key of ["applicationStage", "approvedAmount", "reviewerNote", "_lift", "stream", "documents"]) {
    assert.equal(liftFields.safeParse({ ...form, [key]: "injected" }).success, false);
  }
});

const additionalRoles = [
  ["scientific_associate", "Scientific Associate", false],
  ["research_associate", "Research Associate", false],
  ["innovation_commercialization_fellow", "Innovation/Commercialization Fellow", true],
] as const;

test("VentureLift role eligibility is separate from the other mandatory criteria", () => {
  for (const [currentRole, label, special] of additionalRoles) {
    const fields = liftFields.parse({ ...form, currentRole });
    assert.deepEqual(validatePublicLift(fields, true, until), []);
    assert.ok(validatePublicLift({ ...fields, eligibilityStemProfessional: false }, true, until).length);
    assert.ok(validatePublicLift({ ...fields, eligibilityCanadianIp: false }, true, until).length);
    assert.equal(liftReviewLabel(currentRole), special ? label + " (" + LIFT_REVIEW_NOTICE + ")" : label);
  }
  for (const currentRole of ["grad_student", "postdoc"] as const) {
    assert.deepEqual(validatePublicLift({ ...form, currentRole }, true, until), []);
    assert.ok(!liftReviewLabel(currentRole)?.includes(LIFT_REVIEW_NOTICE));
  }
  assert.ok(!liftFields.safeParse({ ...form, currentRole: "unlisted" }).success);
  assert.ok(validatePublicLift({ ...form, currentRole: "unlisted" as never }, true, until).length);
});

test("the signed-in start endpoint keeps the added roles out of VentureConnect", async () => {
  const signedIn = load("src/app/api/equip/applications/route.ts", {
    "@/lib/auth": { getSession: async () => ({ user: { id: "synthetic" } }) },
    "@/lib/prisma": { prisma: { equipApplication: {
      findFirst: async () => null, create: async ({ data }: any) => ({ id: data.applicantType }),
    } } },
  });
  for (const [applicantType] of additionalRoles) {
    for (const stream of ["venture_lift", "venture_connect"]) {
      const response = await signedIn.POST(new Request("https://portal.example.test", {
        method: "POST", body: JSON.stringify({ applicantType, stream }),
      }));
      assert.equal(response.status, stream === "venture_lift" || applicantType === "research_associate" ? 200 : 400);
    }
  }
});

test("link, deck, application and object identity are bound and authenticated", async () => {
  process.env.NEXTAUTH_SECRET = randomBytes(32).toString("hex");
  const token = await issueLiftLink(applicant, until);
  assert.deepEqual(await readLiftLink(token, until), applicant);
  assert.equal(await readLiftLink(token + "x", until), null);
  assert.equal(await readLiftLink(token, new Date(+until + 86400000)), null);
  const key = "equip/test/pitch_deck/file.vl8";
  const pdf = Buffer.from("%PDF-test");
  const bytes = sealDeck("test", key, pdf);
  assert.deepEqual(readDeck("test", key, bytes), pdf);
  assert.throws(() => readDeck("another", key, bytes));
  assert.throws(() => readDeck("test", key.replace("file", "new"), bytes));
  bytes[14] ^= 1;
  assert.throws(() => readDeck("test", key, bytes));
});

test("decision message contains no tracker or private notes; invitation stays separate", () => {
  const result = liftReviewEmail({ applicantName: name, status: "pre_screen_approved", reviewerNote: "internal", preScreenReviewerNote: "<example>" });
  assert.ok(result?.subject.includes(name));
  assert.match(result!.text, /invitation only/);
  assert.doesNotMatch(result!.html, /internal|<example>|\/equip\/apply/);
});

function load(file: string, mocks: Record<string, unknown>) {
  const require = createRequire(resolve(file));
  const code = ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports: Record<string, (...args: any[]) => Promise<any>> = {};
  new Function("require", "exports", code)((id: string) => mocks[id] ?? require(id), exports);
  return exports;
}

// Opt-in: empty disposable schema, Unix socket only. Never use DATABASE_URL
// or real mail/object storage for this integration test.
const socket = process.env.LIFT_TEST_SOCKET;
test("mailbox to staff queue and back, with real PostgreSQL isolation", { skip: !socket }, async t => {
  assert.match(socket!, /^\/(?:private\/)?tmp\/[a-zA-Z0-9_.-]+$/);
  const db = new PrismaClient({ datasourceUrl: "postgresql://" + encodeURIComponent(userInfo().username) + "@localhost:55378/vl8_synthetic?host=" + encodeURIComponent(socket!) });
  t.after(() => db.$disconnect());
  assert.equal(await db.equipApplication.count(), 0, "Use a fresh empty synthetic database");
  t.after(async () => {
    await db.equipApplication.deleteMany({ where: { applicantEmail: email } });
    await db.equipDeadline.deleteMany({ where: { id: window.id, cycleLabel: LIFT_WINDOW } });
    await db.user.deleteMany({ where: { id: "staff", email: "staff@example.test" } });
  });
  process.env.NEXTAUTH_URL = "https://portal.example.test";
  process.env.NEXTAUTH_SECRET = randomBytes(32).toString("hex");
  const mail: { to: string; text: string; subject: string; attachments?: { content: Buffer; contentType: string }[] }[] = [];
  const staffAlerts: typeof mail = [];
  process.env.EQUIP_SUBMISSION_ALERT_EMAIL = "synthetic.staff@utoronto.ca";
  const files = new Map<string, Uint8Array>();
  let simulateMailFailure = false;
  let role = "";
  const mocks: Record<string, unknown> = {
    "@/lib/prisma": { prisma: db },
    "@/lib/auth": { getSession: async () => role ? { user: { id: "staff", role } } : null },
    "@/lib/mail": { mailConfigured: () => true, sendMail: async (m: typeof mail[number]) => {
      if (simulateMailFailure) throw new Error("Simulated SMTP outage");
      mail.push(m);
    } },
    "@/lib/r2": {
      r2: { send: async ({ input }: { input: { Key: string } }) => ({ Body: {
        transformToByteArray: async () => files.get(input.Key),
        async *[Symbol.asyncIterator]() { yield files.get(input.Key); },
      } }) },
      putR2Object: async (k: string, bytes: Uint8Array) => files.set(k, bytes),
      deleteR2ObjectByUrl: async (k: string) => files.delete(k),
    },
    "@/lib/equip/purge": {},
    "./lift-window": { liftWindow: (tx = db) => liftWindow(tx), acceptingLift },
  };
  const alerts = load("src/lib/equip/submission-alert.ts", {
    "@/lib/mail": { mailConfigured: () => true, sendMail: async (m: typeof mail[number]) => staffAlerts.push(m) },
  });
  mocks["./submission-alert"] = alerts;
  mocks["@/lib/equip/submission-alert"] = alerts;
  mocks["@/lib/equip/lift-window"] = mocks["./lift-window"];
  mocks["@/lib/committees/membership"] = load("src/lib/committees/membership.ts", mocks);
  mocks["@/lib/equip/lift-intake"] = load("src/lib/equip/lift-intake.ts", mocks);
  const api = load("src/app/api/public/venture-lift/route.ts", mocks);
  const admin = load("src/app/api/admin/equip/applications/[id]/route.ts", mocks);
  const call = async (input: object, token = "", origin = process.env.NEXTAUTH_URL!) => {
    const response = await api.POST(new Request(origin, {
      method: "POST", headers: { origin, ...(token && { authorization: "Bearer " + token }),
        ...(!(input instanceof FormData) && { "content-type": "application/json" }) },
      body: input instanceof FormData ? input : JSON.stringify(input),
    }));
    return { status: response.status, data: await response.json() };
  };
  const deadlineAt = new Date(Date.now() + 86400000);
  const row = { stream: "venture_lift", deadlineAt, originalDeadlineAt: deadlineAt, cycleLabel: LIFT_WINDOW };
  const access = { action: "access", name, email };
  assert.equal((await call(access)).status, 409);
  await db.user.create({ data: { id: "staff", email: "staff@example.test", role: "equip_grant_reviewer" } });
  await db.equipDeadline.create({ data: { ...row, id: window.id, createdById: "staff" } });
  assert.equal((await call(access, "", "https://foreign.test")).status, 403);
  assert.equal((await call({ action: "open" })).status, 401);
  assert.equal((await call({ action: "save" }, "invalid")).status, 401);
  assert.equal((await call(access)).status, 200);
  assert.equal(await db.equipApplication.count(), 0);
  const token = mail[0].text.split("#access=")[1].split("\n")[0];
  const id = (await readLiftLink(token, new Date()))!.id;
  const ctx = { params: Promise.resolve({ id }) };
  const patch = (status: string) => admin.PATCH(new Request("https://portal.example.test", {
    method: "PATCH", body: JSON.stringify({ status, reviewerNote: "Question for applicant" }),
  }), ctx);
  const open = { action: "open" };
  const start = await call(open, token);
  assert.equal(start.status, 200);
  const revision = start.data.revision;
  const save = { action: "save", fields: form, revision };
  for (const inventionDisclosureDate of ["202456-02-29", "20245-02-28", "2026-02-29"]) {
    const fields = { ...form, ip: { inventionDisclosureChecked: true, inventionDisclosureDate } };
    assert.equal((await call({ ...save, fields }, token)).status, 400);
    assert.equal((await call({ ...save, fields, action: "submit", consent: true }, token)).status, 400);
  }
  assert.equal((await call(open, token)).data.revision, revision, "invalid dates must not mutate a draft");
  assert.equal((await call({ ...save, fields: { ...form, institutionalEmail: "wrong@example.test" } }, token)).status, 400);
  const saved = await call(save, token);
  assert.equal(saved.status, 200);
  assert.equal((await call(save, token)).status, 409);
  assert.equal((await call(access)).status, 200);
  const resume = mail[1].text.split("#access=")[1].split("\n")[0];
  assert.deepEqual((await call(open, resume)).data.fields, form);
  const pdf = await PDFDocument.create();
  pdf.addPage([374, 248]);
  const bytes = new Uint8Array(await pdf.save());
  const upload = new FormData();
  upload.set("file", new Blob(["invalid"], { type: "application/pdf" }), "bad.pdf");
  upload.set("revision", saved.data.revision);
  assert.equal((await call(upload, token)).status, 400);
  upload.set("file", new Blob([bytes], { type: "application/pdf" }), "deck.pdf");
  const deck = await call(upload, token);
  assert.equal(deck.status, 200);
  const [[key, ciphertext]] = [...files];
  assert.deepEqual(readDeck(id, key, ciphertext), Buffer.from(bytes));
  const submit = { ...save, action: "submit", consent: true, revision: deck.data.revision };
  assert.equal((await call({ ...submit, consent: false }, token)).status, 400);
  assert.equal(staffAlerts.length, 0);
  const submitted = (await call(submit, token)).data;
  assert.equal(submitted.status, "submitted");
  assert.equal(submitted.receiptStatus, "sent");
  assert.ok(!JSON.stringify(submitted).includes(key));
  assert.equal((await call(submit, token)).status, 409);
  assert.equal(mail.length, 3);
  assert.deepEqual(staffAlerts.map(a => a.to).sort(), ["equip@biohubnet.ca", "synthetic.staff@utoronto.ca"]);
  for (const a of staffAlerts) {
    assert.ok(a.subject.includes(name) && a.subject.includes("VentureLift"));
    assert.match(a.subject, /Pre-screening submitted/);
    assert.ok(a.text.includes("https://portal.example.test/equip-review/" + id));
    assert.ok(!a.text.includes(token) && !a.text.includes(key));
    assert.ok(!a.attachments && !("cc" in a) && !("bcc" in a));
  }
  assert.ok(mail.every(m => m.to === email && m.subject.includes(name)));
  const receipt = mail[2];
  assert.equal(receipt.attachments?.length, 1);
  assert.equal(receipt.attachments[0].contentType, "application/pdf");
  assert.ok(!("bcc" in receipt) && !("cc" in receipt));
  assert.ok(receipt.text.includes(form.piInstitutionalEmail) && receipt.text.includes("deck.pdf"));
  assert.doesNotMatch(receipt.text, /\.vl8|#access=|reviewerNote/);
  const packet = await PDFDocument.load(receipt.attachments[0].content);
  assert.match(packet.getTitle()!, /VentureLift Round 8/);
  assert.deepEqual(packet.getPages().at(-1)!.getSize(), { width: 374, height: 248 });
  assert.equal((await call(open, token)).data.fields, undefined);
  const other = await db.equipApplication.create({ data: { id: randomUUID(), stream: "venture_connect", status: "submitted", applicantEmail: email } });
  const wrong = await issueLiftLink({ ...applicant, id: other.id, create: false }, new Date());
  assert.equal((await call(open, wrong)).status, 404);
  const scope = reviewScope([row], { stream: "venture_lift", round: "8" }).scope;
  const received = await db.equipApplication.findMany({ where: { ...scope, status: "submitted" } });
  assert.deepEqual(received.map(a => a.id), [id]);
  assert.equal(await db.equipApplication.count({ where: reviewScope([row], { round: "7" }).scope }), 0);
  const download = load("src/app/api/equip/applications/[id]/document/route.ts", mocks);
  const viewer = load("src/app/api/admin/equip/applications/[id]/document/page/route.ts", mocks);
  const fileRequest = new Request("https://portal.example.test/doc?meta=1&key=" + encodeURIComponent(key));
  assert.equal((await download.GET(fileRequest, ctx)).status, 401);
  assert.equal((await viewer.GET(fileRequest, ctx)).status, 403);
  assert.equal((await admin.GET(null, ctx)).status, 403);
  role = "trainee";
  assert.equal((await patch("under_review")).status, 403);
  assert.equal((await download.GET(fileRequest, ctx)).status, 404);
  assert.equal((await viewer.GET(fileRequest, ctx)).status, 403);
  role = "equip_grant_reviewer";

  assert.equal((await (await admin.GET(null, ctx)).json()).application.id, id);
  const wrongApp = { params: Promise.resolve({ id: other.id }) };
  assert.equal((await download.GET(fileRequest, wrongApp)).status, 404);
  assert.equal((await viewer.GET(fileRequest, wrongApp)).status, 404);
  const deckResponse = await download.GET(fileRequest, ctx);
  assert.equal(deckResponse.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(new Uint8Array(await deckResponse.arrayBuffer()), bytes);
  assert.equal((await (await viewer.GET(fileRequest, ctx)).json()).pageCount, 1);
  const noButton = () => null;
  const panel = ({ children }: { children: React.ReactNode }) => children;
  const ui = {
    ...mocks,
    "@/components/design-system/DSPageHeader": { DSPageHeader: noButton },
    "@/components/design-system/DSSection": { DSSection: panel },
    "@/components/design-system/DSStatGrid": { DSStatGrid: panel, DSStat: noButton },
    "@/components/admin/equip/EquipDemoTools": { EquipDemoTools: noButton },
    "@/components/admin/equip/DeleteApplicationButton": { DeleteApplicationButton: noButton },
    "@/components/admin/equip/QuickReviewOverlay": { QuickReviewOverlay: noButton },
    "@/components/admin/equip/NotifyDraftsButton": { NotifyDraftsButton: noButton },
  };
  const dashboard = load("src/app/(dashboard)/admin/equip/page.tsx", ui);
  const screen = () => dashboard.default({ searchParams: Promise.resolve({ stream: "venture_lift", round: "8" }) });
  const queue = renderToStaticMarkup(await screen());
  assert.ok(queue.includes(name) && queue.includes("/admin/equip/" + id));
  assert.ok(!queue.includes(other.id));
  assert.ok(queue.includes("VentureLift Accelerate") && queue.includes("Innovation Fellowship"));
  const overview = load("src/app/(dashboard)/admin/equip/overview/page.tsx", {
    ...ui, "@/components/ui/DesignSystemProvider": { DesignSystemProvider: panel },
  });
  for (const page of [dashboard, overview]) {
    const render = async (stream: string) => renderToStaticMarkup(await page.default({ searchParams: Promise.resolve({ stream }) }));
    assert.ok((await render("venture_lift")).includes(name));
    for (const stream of ["venture_connect", "innovation_fellowship", ACCELERATE]) {
      const html = await render(stream);
      assert.ok(!html.includes(name) && !html.includes("/admin/equip/" + id));
      assert.ok(!html.includes("VentureLift pre-screening form"));
      if (stream === ACCELERATE) assert.match(html, /Applications are not open/);
    }
    assert.ok((await render("all")).includes(name));
  }
  role = "trainee";
  await assert.rejects(screen(), /NEXT_REDIRECT/);
  role = "equip_grant_reviewer";
  assert.equal((await patch("approved")).status, 409);
  assert.equal((await patch("under_review")).status, 200);
  assert.equal((await patch("info_requested")).status, 200);
  const returned = (await call(open, token)).data;
  assert.equal(returned.feedback, "Question for applicant");
  assert.equal((await call({ ...submit, revision: returned.revision }, token)).status, 200);
  assert.equal((await patch("under_review")).status, 200);
  assert.equal((await patch("pre_screen_approved")).status, 200);
  assert.equal((await patch("pre_screen_rejected")).status, 409);
  assert.equal((await db.equipApplication.findUniqueOrThrow({ where: { id } })).applicationStage, "pre_screen");
  const message = load("src/app/api/admin/equip/applications/[id]/send-email/route.ts", mocks);
  const preview = (templateId: string) => message.POST(new Request("https://portal.example.test", {
    method: "POST", body: JSON.stringify({ templateId, dryRun: true }),
  }), ctx);
  assert.equal((await preview("approved")).status, 409);
  const result = await (await preview("pre_screen_passed")).json();
  assert.match(result.html, /by invitation only/);
  assert.ok(result.subject.includes(name));
  assert.equal(mail.length, 4);
  assert.equal(staffAlerts.length, 4);
  assert.ok(staffAlerts.slice(2).every(a => a.subject.includes("resubmitted") && !a.text.includes("Question for applicant")));
  assert.equal(mail[3].attachments?.length, 1);
  assert.doesNotMatch(mail[3].text, /Question for applicant/);
  for (const [currentRole, label, special] of additionalRoles) {
    const address = currentRole + "@example.test";
    const fields = { ...form, currentRole, institutionalEmail: address,
      ip: { inventionDisclosureChecked: true, inventionDisclosureDate: "2024-02-29" } };
    assert.equal((await call({ ...access, email: address })).status, 200);
    const key = mail.at(-1)!.text.split("#access=")[1].split("\n")[0];
    const draft = await call(open, key);
    assert.equal(draft.status, 200);
    const saveRole = await call({ action: "save", fields, revision: draft.data.revision }, key);
    assert.equal(saveRole.status, 200);
    const resumed = await call(open, key);
    assert.equal(resumed.data.fields.currentRole, currentRole);
    assert.equal(resumed.data.fields.ip.inventionDisclosureDate, "2024-02-29");
    simulateMailFailure = special;
    const sentBefore = mail.length;
    const submitted = await call({ ...submit, fields, revision: resumed.data.revision }, key);
    simulateMailFailure = false;
    assert.equal(submitted.data.status, "submitted");
    if (special) {
      assert.equal(submitted.data.receiptStatus, "failed");
      assert.equal(mail.length, sentBefore);
    } else {
      assert.equal(submitted.data.receiptStatus, "sent");
      assert.equal(mail.at(-1)!.to, address);
      assert.match(mail.at(-1)!.text, /2024-02-29/);
      assert.match(mail.at(-1)!.text, /Pitch deck: None/);
      assert.equal(mail.at(-1)!.attachments?.length, 1);
    }
    const roleId = (await readLiftLink(key, new Date()))!.id;
    const context = { params: Promise.resolve({ id: roleId }) };
    const record = (await (await admin.GET(null, context)).json()).application;
    assert.equal(record.applicantType, currentRole);
    assert.equal(record.status, "submitted");
    assert.equal(record.applicationStage, "pre_screen");
    const html = renderToStaticMarkup(await screen());
    const item = html.split("</tr>").find(part => part.includes("/admin/equip/" + roleId));
    assert.ok(item?.includes(label), currentRole);
    assert.equal(item!.includes(LIFT_REVIEW_NOTICE), special);
    const reviewing = await admin.PATCH(new Request("https://portal.example.test", {
      method: "PATCH", body: JSON.stringify({ status: "under_review" }),
    }), context);
    assert.equal(reviewing.status, 200);
    assert.equal((await db.equipApplication.findUniqueOrThrow({ where: { id: roleId } })).status, "under_review");
    await db.equipApplication.delete({ where: { id: roleId, applicantEmail: address } });
  }
  await db.equipDeadline.update({ where: { id: window.id }, data: { status: "closed" } });
  assert.equal((await call(open, token)).status, 409);
  assert.equal((await call(submit, token)).status, 409);
  assert.equal(staffAlerts.length, 4 + additionalRoles.length * 2);
  await checkOtherSubmissions(db, mocks, staffAlerts, mail);
});

test("EQUIP alerts are internal, independent and retain the protected review destination after sign-in", async t => {
  const env = { ...process.env };
  t.after(() => { process.env = env; });
  process.env.NEXTAUTH_URL = "https://portal.example.test";
  process.env.EQUIP_SUBMISSION_ALERT_EMAIL = "synthetic.staff@utoronto.ca";
  const sent: { to: string; text: string; subject: string; html: string }[] = [];
  const alerts = load("src/lib/equip/submission-alert.ts", {
    "@/lib/mail": { mailConfigured: () => true, sendMail: async (m: typeof sent[number]) => {
      if (m.to === "equip@biohubnet.ca") throw new Error("Synthetic mail failure");
      sent.push(m);
    } },
  });
  const id = randomUUID();
  await alerts.notifyEquipSubmission({
    id, stream: "venture_connect", applicantName: "Ada\r\n<Example>", resubmitted: false,
  });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "synthetic.staff@utoronto.ca");
  assert.equal(sent[0].subject, "EQUIP | VentureConnect | Ada <Example> | Application submitted");
  assert.ok(sent[0].html.includes("&lt;Example&gt;") && !sent[0].html.includes("<Example>"));
  const link = "https://portal.example.test/equip-review/" + id;
  assert.ok(sent[0].html.includes('href="' + link + '"') && sent[0].text.includes(link));
  let signedIn = false;
  const route = load("src/app/equip-review/[id]/route.ts", {
    "@/lib/auth": { getSession: async () => signedIn ? { user: { id: "staff" } } : null },
  });
  const visit = (value: string) => route.GET(new Request(link), { params: Promise.resolve({ id: value }) });
  const loggedOut = await visit(id);
  const login = new URL(loggedOut.headers.get("location"));
  assert.equal(login.pathname, "/login");
  assert.equal(login.searchParams.get("callbackUrl"), "/admin/equip/" + id);
  assert.equal(loggedOut.headers.get("cache-control"), "private, no-store");
  signedIn = true;
  assert.equal((await visit(id)).headers.get("location"), "https://portal.example.test/admin/equip/" + id);
  assert.equal((await visit("../other")).status, 404);
});

async function checkOtherSubmissions(
  db: PrismaClient, mocks: Record<string, unknown>, alerts: { to: string; text: string; subject: string }[],
  receipts: { to: string; text: string; subject: string }[],
) {
  // Exercise the real submission writes against the same disposable schema.
  // Existing stream validators have separate fixtures; isolate receipts and analytics.
  const dependencies = {
    ...mocks,
    "@/lib/auth": { getSession: async () => ({ user: { id: "staff", role: "admin" } }) },
    "@/lib/analytics": { trackServer: async () => {} },
    "@/lib/equip/deadlines": { intakeClosedMessage: async () => null },
    "@/lib/equip/emails": {
      getEquipCopyRecipients: async () => ({ venture_connect: [], innovation_fellowship: [] }),
      buildEquipSubmissionEmail: async () => ({ subject: "Synthetic", text: "Synthetic" }),
    },
    "@/lib/equip/venture-connect-packet": { buildVentureConnectApplicationPacket: async () => ({}) },
    "@/lib/equip/innovation-fellowship-packet": { buildInnovationFellowshipApplicationPacket: async () => ({}) },
    "@/lib/equip/innovation-fellowship-validation": { validateInnovationFellowship: () => [] },
    "@/lib/equip/innovation-fellowship-receipt": { buildInnovationFellowshipSubmissionReceipt: () => ({ text: "Synthetic" }) },
  };
  const guest = load("src/app/api/public/equip/[token]/route.ts", dependencies);
  const account = load("src/app/api/equip/applications/[id]/submit/route.ts", dependencies);
  const connect = {
    ...form, currentRole: "phd_student", institutionEmail: email, graduationTimeline: "current_student", companyRole: "Founder",
    hasBiomanufacturingOrHumanHealthApplication: true, ventureDescription: "A long enough synthetic test description.",
    fundingJustification: "A long enough example funding justification.", eventCategory: "conference",
    eventName: "Example", eventLocation: "Toronto", eventDates: "October 29",
    ip: { fullPatentChecked: true, fullPatentDate: "2025-01-01" }, budgetAirfare: 100,
    supportingDocs: ["pitch_deck"], acknowledged: true,
  };
  const full = {
    ...form, fullName: "Old name", applicantFullName: name, projectTitle: "Example", applicantRole: "grad",
    applicantInstitution: "Example", piInstitution: "Example", piRoleDescription: "Example", natureProduct: true,
    innovationCompanyOverview: "A", innovationProblemAndImpact: "B", innovationIpDescription: "C",
    marketOverview: "D", marketCompetitive: "E", marketAdvancement: "F", planActivities: "G", planRationale: "H",
    commercializationMilestones: "I", commercializationImpacts: "J", commercializationEngagement: "K",
    impactNextSteps: "L", planTimeline: [{ deliverables: "M" }], budgetLines: [{ amount: 100 }],
    primarySignatureName: name, piSignatureName: "PI", primarySignatureDate: "2025-01-01",
    piSignatureDate: "2025-01-01", acknowledged: true,
  };
  for (const [stream, label, signed, stage, fields] of [
    ["venture_connect", "VentureConnect", false, "pre_screen", connect],
    ["innovation_fellowship", "Innovation Fellowship", false, "pre_screen",
      { fullName: name, institutionEmail: email, opportunity: "trainee_fellowship_grad" }],
    ["venture_connect", "VentureConnect", true, "pre_screen", connect],
    ["venture_lift", "VentureLift", true, "pre_screen", form],
    ["venture_lift", "VentureLift", true, "full_app", full],
  ] as const) {
    const id = randomUUID(), token = randomUUID();
    await db.equipApplication.create({ data: {
      id, stream, status: "draft", userId: signed ? "staff" : null, publicToken: signed ? null : token,
      applicationStage: stage, applicantType: "grad", institution: "other", formData: fields,
      documents: [{ kind: "cv" }, { kind: "ip_doc" }],
    } });
    const post = () => (signed ? account : guest).POST(new Request("https://portal.example.test", {
      method: "POST", body: "{}",
    }), { params: Promise.resolve({ id, token }) });
    const start = alerts.length;
    const applicantStart = receipts.length;
    const results = await Promise.all([post(), post()]);
    assert.ok(results.some(r => r.status === 200));
    assert.equal(alerts.length - start, 2);
    assert.deepEqual(alerts.slice(start).map(a => a.to).sort(), ["equip@biohubnet.ca", "synthetic.staff@utoronto.ca"]);
    assert.equal(receipts.length - applicantStart, 1);
    assert.equal(receipts[applicantStart].to, signed ? "staff@example.test" : email);
    // The public EQUIP contact already appears in the receipt footer.
    assert.doesNotMatch(receipts[applicantStart].text, /equip-review|synthetic\.staff@/);
    assert.ok(!("cc" in receipts[applicantStart]));
    for (const a of alerts.slice(start)) {
      assert.ok(a.subject.includes(name) && a.subject.includes(label));
      if (stage === "full_app") assert.match(a.subject, /Full application/);
      assert.ok(a.text.includes("/equip-review/" + id) && !a.text.includes(token));
    }
    await db.equipApplication.delete({ where: { id } });
  }
}
