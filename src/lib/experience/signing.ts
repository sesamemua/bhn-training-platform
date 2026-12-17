import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import type { Prisma, ExperiencePass, ExperienceSignoff } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { amounts, documents, titles, requiresAttestation, type Stream, type Answers } from "./applications";
import { readAttestation, advanceAttestation } from "./attestation";
import { listingKey, listingSlot } from "./listing";
import { errorsFor } from "./validation";
import { draftExpired } from "./draft-policy";
import {
  AccessError,
  deliver,
  emailOf,
  issueLink,
  keyed,
  mailbox,
  openGate,
  ownerKey,
  type Mail,
} from "./mailbox";

const short =
  "By signing below, you acknowledge that the information provided in this form is accurate and that you will provide receipts and supporting documentation for all travel and housing expenditures following the EXPERIENCE placement.";
const long =
  "By signing this, you acknowledge and consent to the terms and conditions of BioHubNet’s EXPERIENCE program and agree to provide all information required by the funder.";
const mobility =
  "By signing below, you certify that the information provided in this form, including the proposed accommodation expenses and cost-sharing arrangements, is accurate and reflects your anticipated personal financial responsibility. You also agree to provide receipts and supporting documentation for all travel and housing expenditures incurred during the EXPERIENCE placement.";
const intent = "I intend to sign this version electronically.";
export const applicantStatement = (s: Stream, a: Answers) =>
  [
    s === "short-term" ? short : s === "mobility" ? mobility : long,
    s === "long-term" && a.mobility === "Yes" ? mobility : "",
    intent,
  ]
    .filter(Boolean)
    .join("\n\n");
const reviewerStatement = (role: string) =>
  "As " +
  role +
  " supervisor, I support the placement and training plan shown here. My signature covers these placement details, not the applicant’s private financial information or reviewer nominations. " +
  intent;
const stale =
  "This version is no longer available. Return to your current application or ask for a new link.";
type Tx = Prisma.TransactionClient;
type Party = { role: string; email: string; declaration: string };
const sha = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");

// Only these fields may cross the supervisor boundary. Never spread the application into that view.
export function sharedPlacement(a: Answers) {
  return [
    ["Applicant", a.name],
    ["Home institution", a.home],
    ["Host institution", a.host],
    ["Placement", a.destination],
    ["Dates", a.start + " to " + a.end],
    ["Title", a.title],
    ["Project type", a.projectType],
    ["Summary", a.summary],
    ["Training plan", a.training],
    ["Expected impact", a.impact],
    ["Biomanufacturing", a.advancement],
  ].filter((row) => !!row[1]);
}
function parties(s: Stream, a: Answers): Party[] {
  const people = [{ role: "applicant", email: emailOf(a.email), declaration: applicantStatement(s, a) }];
  if (s !== "mobility")
    for (const role of ["home", "host"])
      people.push({
        role,
        email: emailOf(a[role + "Email"]),
        declaration: reviewerStatement(role),
      });
  return people;
}

async function locked(tx: Tx, s: Stream, session: string) {
  const pass = await mailbox(s, session, tx);
  if (!pass) throw new AccessError(stale);
  const gate = await openGate(tx, s, pass.cycle);
  const owner = pass.scope === "applicant";
  const invite = owner ? null : await tx.experienceSignoff.findUnique({ where: { id: pass.scope } });
  if (!owner && (!invite || invite.email !== pass.email || invite.signedAt || invite.role === "applicant"))
    throw new AccessError(stale);
  const id =
    invite?.applicationId ??
    (
      await tx.experienceApplication.findUnique({
        where: {
          userId_stream_cycle: { userId: ownerKey(s, pass.cycle, pass.email), stream: s, cycle: pass.cycle },
        },
        select: { id: true },
      })
    )?.id;
  if (!id) throw new AccessError(stale);
  await tx.$queryRaw`SELECT "id" FROM "ExperienceApplication" WHERE "id"=${id} FOR UPDATE`;
  const app = await tx.experienceApplication.findUniqueOrThrow({
    where: { id },
    include: { files: { orderBy: { slot: "asc" } } },
  });
  if (
    app.status !== "signing" ||
    draftExpired(app) ||
    app.submittedAt ||
    app.stream !== s ||
    app.cycle !== pass.cycle ||
    (invite && invite.revision !== app.revision)
  )
    throw new AccessError(stale, 409);
  const a = app.answers as Answers;
  const people = parties(s, a);
  if (
    app.userId !== ownerKey(s, app.cycle, a.email) ||
    new Set(people.map((p) => p.email)).size !== people.length
  )
    throw new AccessError(stale);
  const fileSlots = app.files.map((f) => f.slot);
  const protectedPdf = requiresAttestation(s, a) ? await readAttestation(tx, app) : null;
  if (
    documents(s, a).length !== fileSlots.filter(slot=>slot!==listingSlot).length ||
    (fileSlots.includes(listingSlot) && !listingKey(a)) ||
    Object.keys(errorsFor(s, a, fileSlots, gate.expansion, !!protectedPdf)).length
  )
    throw new AccessError(stale);
  const digest = sha(
    JSON.stringify({
      version: "experience-v7.1",
      id,
      revision: app.revision,
      cycle: app.cycle,
      stream: s,
      answers: Object.entries(a).sort(([k], [l]) => (k < l ? -1 : k > l ? 1 : 0)),
      funding: amounts(s, a),
      people,
      files: app.files.map((f) => [f.slot, f.name, sha(f.content)]),
      ...(protectedPdf ? { restricted: sha(protectedPdf) } : {}),
    }),
  );
  const rows = await tx.experienceSignoff.findMany({ where: { applicationId: id, revision: app.revision } });
  const party = people.find((p) => p.role === (invite?.role ?? "applicant"));
  const mine = rows.find((row) => row.role === party?.role);
  if (!party || party.email !== pass.email || (!owner && (!mine || mine.id !== invite?.id || mine.signedAt)))
    throw new AccessError(stale);
  const intact =
    !rows.length ||
    (rows.length === people.length &&
      people.every((p) =>
        rows.some(
          (r) =>
            r.digest === digest &&
            r.role === p.role &&
            r.declaration === p.declaration &&
            r.email === p.email,
        ),
      ));
  if (!owner && (!intact || !rows.some((r) => r.role === "applicant" && r.signedAt)))
    throw new AccessError(stale);
  return { pass, app, people, digest, rows, party, mine, intact };
}

export async function signingView(s: Stream, session: string) {
  return prisma.$transaction(async (tx) => {
    const { app, digest, rows, people, party, mine, intact } = await locked(tx, s, session);
    const owner = party.role === "applicant";
    const answers = app.answers as Answers;
    return {
      stream: s,
      revision: app.revision,
      digest,
      intact,
      role: party.role,
      email: party.email,
      declaration: party.declaration,
      name: owner ? answers.name : answers[party.role + "PI"],
      signed: !!mine?.signedAt,
      allSigned: rows.length === people.length && rows.every((r) => !!r.signedAt) && intact,
      status: owner
        ? people.map((p) => ({
            role: p.role,
            email: p.email,
            signed: !!rows.find((r) => r.role === p.role)?.signedAt,
          }))
        : [],
      full: owner
        ? { id: app.id, answers, files: app.files.map(({ name, slot }) => ({ name, slot })) }
        : null,
      placement: owner ? [] : sharedPlacement(answers),
    };
  });
}

export type Operation = {
  kind: "code" | "sign" | "edit" | "submit" | "invite";
  digest: string;
  revision: number;
  code?: string;
  intent?: boolean;
  printed?: string;
  role?: string;
};
const proof = (pass: ExperiencePass, digest: string, party: Party, code: string) =>
  keyed("sign", pass.id, pass.email, party.role, digest, party.declaration, code);
async function inviteSupervisors(
  rows: ExperienceSignoff[],
  s: Stream,
  cycle: string,
  ip: string,
  mail: Mail,
) {
  for (const r of rows) {
    if (r.role === "applicant" || r.signedAt) continue;
    await issueLink(s, cycle, r.email, r.role + " supervisor", ip, mail, r.id);
  }
}

export async function signingOperation(
  s: Stream,
  session: string,
  op: Operation,
  ip: string,
  mail: Mail = deliver,
) {
  const result = await prisma.$transaction(async (tx) => {
    const { app, pass, party, people, rows, mine, digest, intact } = await locked(tx, s, session);
    if (draftExpired(app)) throw new AccessError(stale);
    const owner = party.role === "applicant";
    if (op.digest !== digest || op.revision !== app.revision) throw new AccessError(stale, 409);
    const ref = { applicationId: app.id, revision: app.revision };
    if (owner && op.kind === "edit") {
      if (requiresAttestation(s, app.answers as Answers)) await advanceAttestation(tx, app, null);
      await tx.experienceApplication.update({
        where: { id: app.id },
        data: { status: "draft", revision: { increment: 1 } },
      });
      return { reload: true };
    }
    if (!intact) throw new AccessError(stale, 409);
    if (owner && op.kind === "submit") {
      if (rows.length !== people.length || rows.some((r) => !r.signedAt || !r.passId))
        throw new AccessError("All signatures are required.", 422);
      const submittedAt = new Date();
      if (draftExpired(app, +submittedAt)) throw new AccessError(stale);
      await tx.experienceApplication.update({
        where: { id: app.id },
        data: { status: "submitted", submittedAt, draftExpiresAt: null },
      });
      return { reload: true };
    }
    if (owner && op.kind === "invite" && mine?.signedAt) {
      const target = rows.find((r) => !r.signedAt && r.role === op.role);
      if (!target) throw new AccessError(stale);
      return { invite: [target], cycle: app.cycle };
    }
    if (mine?.signedAt || (op.kind !== "code" && op.kind !== "sign")) throw new AccessError(stale, 409);
    // Re-read inside the application lock so two attempts cannot spend one code twice.
    const grant = await mailbox(s, session, tx);
    if (!grant) throw new AccessError(stale);
    if (op.kind === "code") {
      if (grant.codeCount >= 5 || (grant.codeSentAt && Date.now() - grant.codeSentAt.getTime() < 60000))
        throw new AccessError("Please wait a minute. After five codes request a fresh private link.", 429);
      const code = randomInt(10000000, 100000000).toString();
      await tx.experiencePass.update({
        where: { id: pass.id },
        data: {
          codeHash: proof(pass, digest, party, code),
          codeUntil: new Date(Date.now() + 600000),
          codeSentAt: new Date(),
          codeCount: { increment: 1 },
          attempts: 0,
        },
      });
      return { code, email: party.email, role: party.role };
    }
    const printed = op.printed?.trim();
    if (
      !op.intent ||
      !printed ||
      printed.length > 200 ||
      !op.code ||
      !grant.codeHash ||
      !grant.codeUntil ||
      grant.codeUntil <= new Date() ||
      grant.attempts >= 5
    )
      throw new AccessError("Confirm your intent and request a current signing code.");
    if (!timingSafeEqual(Buffer.from(grant.codeHash), Buffer.from(proof(pass, digest, party, op.code)))) {
      await tx.experiencePass.update({ where: { id: pass.id }, data: { attempts: { increment: 1 } } });
      return { wrong: true };
    }
    const signedAt = new Date();
    await tx.experiencePass.update({ where: { id: pass.id }, data: { codeHash: null, codeUntil: null } });
    if (owner) {
      await tx.experienceSignoff.createMany({ data: people.map((p) => ({ ...p, ...ref, digest })) });
    }
    const signed = await tx.experienceSignoff.updateMany({
      where: { ...ref, role: party.role, digest, email: pass.email, signedAt: null },
      data: { signedAt, passId: pass.id, signedName: printed },
    });
    if (signed.count !== 1) throw new AccessError(stale, 409);
    if (owner && people.length > 1)
      return { invite: await tx.experienceSignoff.findMany({ where: ref }), cycle: app.cycle };
    return { reload: true };
  });
  if (result.wrong) throw new AccessError("Incorrect signing code.", 422);
  if (result.code) {
    await mail(
      result.email!,
      titles[s] + " | Signing code",
      "Your " +
        result.role +
        " code is " +
        result.code +
        ". It expires in 10 minutes. Revision " +
        op.revision +
        ", reference " +
        op.digest.slice(0, 12) +
        ". Do not share this code.",
    );
    return { message: "Code sent. Check your email." };
  }
  if (result.invite) {
    try {
      await inviteSupervisors(result.invite, s, result.cycle!, ip, mail);
    } catch {
      return {
        message: "Signature saved. Not all links were sent. Refresh and resend outstanding requests.",
      };
    }
  }
  return { reload: true };
}
