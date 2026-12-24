import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function keyFromHex(keyHex: string | undefined): Buffer {
  if (!keyHex || !/^[0-9a-f]{64}$/i.test(keyHex)) {
    throw new Error("PAYOUT_ENCRYPTION_KEY must be 32 bytes encoded as 64 hex characters.");
  }
  return Buffer.from(keyHex, "hex");
}

export function encryptPayout(value: string, keyHex: string | undefined): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFromHex(keyHex), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `v1:${iv.toString("hex")}:${cipher.getAuthTag().toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptPayout(value: string, keyHex: string | undefined): string {
  const [version, ivHex, tagHex, encryptedHex, ...extra] = value.split(":");
  if (version !== "v1" || !ivHex || !tagHex || !encryptedHex || extra.length) {
    throw new Error("Saqlangan to'lov ma'lumoti formati yaroqsiz.");
  }
  const decipher = createDecipheriv("aes-256-gcm", keyFromHex(keyHex), Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedHex, "hex")), decipher.final()]).toString("utf8");
}
