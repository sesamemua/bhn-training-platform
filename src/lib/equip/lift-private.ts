import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import { z } from "zod";
import { liftAccess } from "./lift-prescreen";

const scope = "equip:venture-lift:pre-screen:8";
export function liftConfigured() {
  return (process.env.NEXTAUTH_SECRET?.length ?? 0) >= 32;
}

function keyFor(use: "link" | "deck") {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret || !liftConfigured()) throw new Error("Private application access unavailable");
  return new Uint8Array(hkdfSync("sha256", secret, scope, use, 32));
}

const identity = liftAccess.extend({
  id: z.string().uuid(), window: z.string().min(1), create: z.boolean(),
}).strip();
export type LiftIdentity = z.infer<typeof identity>;

// Links never authorize a platform session. Their encrypted payload stays in
// the fragment and is presented only to the dedicated pre-screening API.
export function issueLiftLink(values: LiftIdentity, now: Date) {
  const start = Math.floor(now.getTime() / 1000);
  return new EncryptJWT(identity.parse(values)).setAudience(scope).setIssuedAt(start)
    .setExpirationTime(start + 24 * 60 * 60)
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" }).encrypt(keyFor("link"));
}

export async function readLiftLink(token: string, now: Date) {
  if (!token || token.length > 3000) return null;
  try {
    const { payload } = await jwtDecrypt(token, keyFor("link"), {
      audience: scope, currentDate: now, keyManagementAlgorithms: ["dir"], contentEncryptionAlgorithms: ["A256GCM"],
    });
    return identity.parse(payload);
  } catch { return null; }
}

// Store ciphertext, never a public deck. The application and immutable
// object key are authenticated as well as the PDF bytes.
export function sealDeck(id: string, key: string, pdf: Uint8Array) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor("deck"), nonce);
  cipher.setAAD(Buffer.from(JSON.stringify([id, key])));
  return Buffer.concat([nonce, cipher.update(pdf), cipher.final(), cipher.getAuthTag()]);
}

export function readDeck(id: string, key: string, bytes: Uint8Array) {
  if (!key.startsWith(`equip/${id}/pitch_deck/`) || !key.endsWith(".vl8")) throw new Error("Wrong attachment");
  const decipher = createDecipheriv("aes-256-gcm", keyFor("deck"), bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(JSON.stringify([id, key])));
  decipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([decipher.update(bytes.subarray(12, -16)), decipher.final()]);
}
