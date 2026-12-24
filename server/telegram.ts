import { config } from "./config.ts";

export interface Channel {
  id: number;
  title: string;
  username: string;
  invite_url: string;
}

export async function checkMembership(
  userId: number,
  channels: Channel[],
): Promise<Channel[]> {
  if (!config.botToken) {
    if (config.devMockSubscriptions) return [];
    throw new Error("BOT_TOKEN serverda sozlanmagan.");
  }
  const missing: Channel[] = [];
  for (const channel of channels) {
    const response = await fetch(`https://api.telegram.org/bot${config.botToken}/getChatMember`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: channel.username, user_id: userId }),
    });
    const body = (await response.json()) as {
      ok: boolean;
      result?: { status: string };
      description?: string;
    };
    if (!response.ok || !body.ok || !body.result) {
      const description = body.description ?? response.statusText;
      if (description.toLowerCase().includes("member list is inaccessible") ||
          description.toLowerCase().includes("not enough rights")) {
        throw new Error(
          `${channel.username} kanalida bot administrator emas. Telegram kanal sozlamalaridan botni administrator qilib qo'shing.`,
        );
      }
      if (description.toLowerCase().includes("chat not found")) {
        throw new Error(`${channel.username} topilmadi. Kanal username'i va botning adminligini tekshiring.`);
      }
      throw new Error(`Telegram kanal a'zoligini tekshira olmadi: ${channel.username} (${description})`);
    }
    if (!["creator", "administrator", "member"].includes(body.result.status)) {
      missing.push(channel);
    }
  }
  return missing;
}
