import test from "node:test";
import assert from "node:assert/strict";
import { decryptPayout, encryptPayout } from "./crypto.ts";

const key = "a".repeat(64);

test("encrypts payout details and decrypts them only with the correct key", () => {
  const encrypted = encryptPayout("8600123412345678", key);
  assert.notEqual(encrypted, "8600123412345678");
  assert.equal(decryptPayout(encrypted, key), "8600123412345678");
  assert.throws(() => decryptPayout(encrypted, "b".repeat(64)));
});

test("rejects malformed or missing encryption keys", () => {
  assert.throws(() => encryptPayout("private", undefined));
  assert.throws(() => decryptPayout("malformed", key));
});
