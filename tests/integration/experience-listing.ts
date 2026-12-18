import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { exampleDraft } from "@/lib/experience/example";
import { windowFor } from "@/lib/experience/intake";
import { listingProof } from "@/lib/experience/listing-proof";
import { issueLink, redeem, ownerKey } from "@/lib/experience/mailbox";
import { accessibleDocument, persistApplication } from "@/lib/experience/store";
import { signingView } from "@/lib/experience/signing";
import { listingSlot, quoteInfo } from "@/lib/experience/listing";

test("private listing PDF: authenticated capture, persistence, replacement, signing and access", async () => {
  assert.match(
    process.env.DATABASE_URL ?? "",
    /^postgresql:\/\/\w+@localhost:59438\/exp_listing\?host=\/tmp\/bhn-exp-test\.[a-zA-Z0-9]+$/,
  );
  assert.equal(process.env.DIRECT_URL, process.env.DATABASE_URL);
  const now = Date.now(),
    cycle = "new-quote-" + now,
    stream = "mobility";
  Object.assign(process.env, {
    NODE_ENV: "test",
    BHN_EXPERIENCE_DELIVERY: "fixture",
    BHN_EXPERIENCE_MAIL_SECRET: randomBytes(32).toString("hex"),
    BHN_EXPERIENCE_WINDOWS: JSON.stringify({
      mobility: {
        cycle,
        startsAt: new Date(now - 60000).toISOString(),
        endsAt: new Date(now + 3600000).toISOString(),
      },
    }),
  });
  const email = "test" + now + "@example.org";
  await prisma.platformSetting.create({ data: { key: windowFor(stream)!.key, value: "open" } });
  let message = "";
  await issueLink(stream, cycle, email, "Test", "fixture", async (_to, _subject, body) => {
    message = body;
  });
  const { session } = await redeem(message.split("#")[1].split("\n")[0]);
  const url = "https://booking.example.org/".padEnd(11990, "A") + "?rate=test";
  const image = await sharp({ create: { width: 600, height: 320, channels: 3, background: "#afccee" } })
    .jpeg()
    .toBuffer();
  const answers = {
    ...exampleDraft(stream).answers,
    email,
    housing: "Yes",
    estimate: "1250",
    listing: url,
    kind: "Studio or one-bedroom apartment",
    housingAmount: "1250",
    lease: "Direct lease or rental",
    shared: "No",
    sharing: "Rent",
  };
  const save = (revision: number, jpeg?: Buffer, action = "save") => {
    const data = new FormData();
    data.set(
      "metadata",
      JSON.stringify({
        cycle,
        action,
        revision,
        answers,
        remove: [],
        capture: jpeg
          ? {
              source: "web",
              at: now,
              signature: listingProof(ownerKey(stream, cycle, email), url, now, image),
            }
          : undefined,
      }),
    );
    if (jpeg) data.set(listingSlot, new Blob([Uint8Array.from(jpeg)], { type: "image/jpeg" }), "listing.jpg");
    return persistApplication(stream, session, data);
  };
  await assert.rejects(save(0, Buffer.from("not a jpeg")), /could not be verified/);
  const first = await save(0, image);
  const read = async () => accessibleDocument(first.id, listingSlot, session, false);
  const initial = await read();
  assert.ok(initial);
  assert.equal((await PDFDocument.load(initial.content)).getPageCount(), 3);
  assert.deepEqual(quoteInfo(first.files[0].name), { source: "web", at: now });
  assert.equal(await accessibleDocument(first.id, listingSlot, undefined, false), null);
  assert.ok(await accessibleDocument(first.id, listingSlot, undefined, true));
  const second = await save(1);
  assert.equal(second.files[0].name, first.files[0].name);
  assert.deepEqual(await read(), initial);
  answers.estimate = "1300";
  const third = await save(2);
  assert.equal(quoteInfo(third.files[0].name)?.source, "quote");
  assert.notDeepEqual(await read(), initial);
  const ready = await save(3, image, "prepare");
  assert.equal(ready.status, "signing");
  const view = await signingView(stream, session);
  assert.equal(view.full?.answers.listing, url);
  assert.equal(view.full?.files[0].slot, listingSlot);
  assert.ok(view.intact);
});
