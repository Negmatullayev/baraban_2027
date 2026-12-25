import type { RequiredChannel } from "./simple-config.ts";

export async function checkRequiredChannels(
  userId: number,
  botToken: string,
  channels: RequiredChannel[],
): Promise<RequiredChannel[]> {
  const missing: RequiredChannel[] = [];
  for (const channel of channels) {
    const response = await fetch(`https://api.telegram.org/bot${botToken}/getChatMember`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: channel.username, user_id: userId }),
    });
    const body = await response.json() as {
      ok: boolean;
      result?: { status: string; is_member?: boolean };
      description?: string;
    };
    if (!response.ok || !body.ok || !body.result) {
      const description = body.description ?? response.statusText;
      const lower = description.toLowerCase();
      if (lower.includes("member list is inaccessible") || lower.includes("not enough rights")) {
        throw new Error(`${channel.username} kanalida bot administrator bo'lishi kerak.`);
      }
      if (lower.includes("chat not found")) {
        throw new Error(`${channel.username} kanali topilmadi; username va bot adminligini tekshiring.`);
      }
      throw new Error(`${channel.username} kanalini tekshirib bo'lmadi.`);
    }
    const joined = ["creator", "administrator", "member"].includes(body.result.status) ||
      (body.result.status === "restricted" && body.result.is_member === true);
    if (!joined) missing.push(channel);
  }
  return missing;
}
