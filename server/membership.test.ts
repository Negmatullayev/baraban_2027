import assert from "node:assert/strict";
import test from "node:test";
import { checkRequiredChannels } from "./simple-membership.ts";
import type { RequiredChannel } from "./simple-config.ts";

const channels: RequiredChannel[] = [
  { id: 1, title: "one", username: "@channel_one", invite_url: "https://t.me/channel_one" },
  { id: 2, title: "two", username: "@channel_two", invite_url: "https://t.me/channel_two" },
  { id: 3, title: "three", username: "@channel_three", invite_url: "https://t.me/channel_three" },
];

test("returns only channels the user has not joined", async () => {
  const originalFetch = globalThis.fetch;
  const statuses = ["member", "left", "restricted"];
  globalThis.fetch = async () => new Response(JSON.stringify({
    ok: true,
    result: { status: statuses.shift(), is_member: true },
  }), { status: 200 });
  try {
    const missing = await checkRequiredChannels(42, "test-token", channels);
    assert.deepEqual(missing.map((channel) => channel.username), ["@channel_two"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("reports when Telegram cannot inspect a channel", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    ok: false,
    description: "Bad Request: member list is inaccessible",
  }), { status: 400 });
  try {
    await assert.rejects(
      checkRequiredChannels(42, "test-token", [channels[0]]),
      /bot administrator bo'lishi kerak/,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
