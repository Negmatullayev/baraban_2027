import "dotenv/config";

const appUrl = process.env.APP_URL ??
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "https://baraban2027-theta.vercel.app");

export const simpleConfig = {
  appUrl,
  botToken: process.env.BOT_TOKEN ?? "",
  botUsername: (process.env.BOT_USERNAME ?? "AbubakrTest2026Bot").replace(/^@/, ""),
  webhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET ?? "",
  requiredChannels: (process.env.REQUIRED_CHANNELS ?? "@Parfumera_Rasmiy,@Parfumeralar_uz")
    .split(",")
    .map((channel) => channel.trim())
    .filter(Boolean),
};

export interface RequiredChannel {
  id: number;
  title: string;
  username: string;
  invite_url: string;
}

export function getRequiredChannels(): RequiredChannel[] {
  const usernames = [...new Set(simpleConfig.requiredChannels)];
  if (usernames.some((username) => !/^@[A-Za-z0-9_]{5,32}$/.test(username) || username === "@YOUR_THIRD_CHANNEL")) {
    throw new Error("REQUIRED_CHANNELS ichida noto'g'ri Telegram username bor.");
  }
  return usernames.map((username, index) => ({
    id: index + 1,
    title: username.slice(1),
    username,
    invite_url: `https://t.me/${username.slice(1)}`,
  }));
}

export function publicAppUrl(): URL | null {
  try {
    const url = new URL(simpleConfig.appUrl);
    return url.protocol === "https:" && !["localhost", "127.0.0.1"].includes(url.hostname) ? url : null;
  } catch {
    return null;
  }
}
