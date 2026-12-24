import { createHmac } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { verifyTelegramInitData } from "./auth.ts";

const token = "unit-test-bot-token";
const now = 1_800_000_000;

function signedInitData(overrides: Record<string, string> = {}): string {
  const entries = new URLSearchParams({
    auth_date: String(now),
    query_id: "AAExample",
    user: JSON.stringify({ id: 987654321, first_name: "Test", username: "tester" }),
    ...overrides,
  });
  const checkString = [...entries.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secret = createHmac("sha256", token).update("WebAppData").digest();
  entries.set("hash", createHmac("sha256", secret).update(checkString).digest("hex"));
  return entries.toString();
}

test("accepts valid Telegram WebApp initData and returns its user", () => {
  const user = verifyTelegramInitData(signedInitData(), token, now);
  assert.deepEqual(user, { id: 987654321, first_name: "Test", username: "tester" });
});

test("rejects tampered initData", () => {
  const params = new URLSearchParams(signedInitData());
  params.set("user", params.get("user")!.replace('"Test"', '"Fake"'));
  assert.equal(verifyTelegramInitData(params.toString(), token, now), null);
});

test("rejects expired and future-dated initData", () => {
  assert.equal(verifyTelegramInitData(signedInitData({ auth_date: String(now - 86401) }), token, now), null);
  assert.equal(verifyTelegramInitData(signedInitData({ auth_date: String(now + 61) }), token, now), null);
});
