import "dotenv/config";
import { randomBytes } from "node:crypto";

const production = process.env.NODE_ENV === "production";

export const config = {
  port: Number(process.env.PORT ?? 3000),
  appUrl: process.env.APP_URL ?? "http://localhost:5173",
  databaseUrl: process.env.DATABASE_URL,
  botToken: process.env.BOT_TOKEN,
  payoutEncryptionKey:
    process.env.PAYOUT_ENCRYPTION_KEY ??
    (!production && !process.env.DATABASE_URL ? randomBytes(32).toString("hex") : undefined),
  botUsername: process.env.BOT_USERNAME ?? "AbubakrTest2026Bot",
  devUserId: Number(process.env.DEV_TELEGRAM_ID ?? "8061897663"),
  admins: new Set(
    (process.env.ADMIN_TELEGRAM_IDS ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  ),
  allowDevAuth:
    !production && process.env.ALLOW_DEV_AUTH !== "false",
  devMockSubscriptions:
    !production && process.env.DEV_MOCK_SUBSCRIPTIONS !== "false",
  requiredChannels: (process.env.REQUIRED_CHANNELS ??
    "@Parfumera_Rasmiy,@Parfumeralar_uz")
    .split(",")
    .map((channel) => channel.trim())
    .filter(Boolean),
};

if (!Number.isSafeInteger(config.devUserId) || config.devUserId <= 0) {
  throw new Error("DEV_TELEGRAM_ID must be a positive numeric Telegram ID.");
}
if (!production && process.env.ADMIN_TELEGRAM_IDS === undefined) {
  config.admins.add(String(config.devUserId));
}

if (production && process.env.ALLOW_DEV_AUTH === "true") {
  throw new Error("ALLOW_DEV_AUTH cannot be enabled in production.");
}
if (production && !config.databaseUrl) {
  throw new Error("DATABASE_URL is required in production.");
}
if (production && !config.botToken) {
  throw new Error("BOT_TOKEN is required in production.");
}
if (production && !/^[0-9a-f]{64}$/i.test(config.payoutEncryptionKey ?? "")) {
  throw new Error("PAYOUT_ENCRYPTION_KEY must be 32 bytes encoded as 64 hex characters.");
}
if (production && config.admins.size === 0) {
  throw new Error("ADMIN_TELEGRAM_IDS must contain at least one numeric Telegram ID in production.");
}
if (production && [...config.admins].some((id) => !/^\d+$/.test(id))) {
  throw new Error("ADMIN_TELEGRAM_IDS must contain numeric Telegram IDs only.");
}
if (production && !config.appUrl.startsWith("https://")) {
  throw new Error("APP_URL must use HTTPS in production.");
}
