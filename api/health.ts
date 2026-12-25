import type { Request, Response } from "express";
import { getRequiredChannels, publicAppUrl, simpleConfig } from "../server/simple-config.ts";

export default async function handler(req: Request, res: Response): Promise<void> {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET").status(405).json({ error: "Method not allowed" });
    return;
  }
  if (!simpleConfig.botToken) {
    res.status(503).json({ ok: false, error: "Vercel Environment Variables ga BOT_TOKEN kiriting." });
    return;
  }
  if (!simpleConfig.webhookSecret) {
    res.status(503).json({ ok: false, error: "Vercel Environment Variables ga TELEGRAM_WEBHOOK_SECRET kiriting." });
    return;
  }
  const appUrl = publicAppUrl();
  if (!appUrl) {
    res.status(503).json({ ok: false, error: "APP_URL ommaviy HTTPS manzil bo'lishi kerak." });
    return;
  }

  let channels;
  try {
    channels = getRequiredChannels();
  } catch (error) {
    res.status(503).json({ ok: false, error: error instanceof Error ? error.message : "Kanal sozlamasi noto'g'ri." });
    return;
  }
  if (channels.length !== 3) {
    res.status(503).json({
      ok: false,
      error: "REQUIRED_CHANNELS ga 3 ta haqiqiy kanal username'ini kiriting. @AbubakrTest2026Bot kanal emas.",
      channelsConfigured: channels.length,
    });
    return;
  }

  try {
    const baseUrl = "https://api.telegram.org";
    const meResponse = await fetch(`${baseUrl}/bot${simpleConfig.botToken}/getMe`);
    const me = await meResponse.json() as { ok: boolean; result?: { username?: string }; description?: string };
    if (!meResponse.ok || !me.ok || me.result?.username?.toLowerCase() !== simpleConfig.botUsername.toLowerCase()) {
      res.status(503).json({
        ok: false,
        error: `BOT_TOKEN @${simpleConfig.botUsername} botiga tegishli ekanini tekshiring.`,
      });
      return;
    }

    const webhookResponse = await fetch(`${baseUrl}/bot${simpleConfig.botToken}/setWebhook`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        url: new URL("/api/telegram", appUrl).toString(),
        secret_token: simpleConfig.webhookSecret,
        allowed_updates: ["message", "callback_query"],
      }),
    });
    const webhook = await webhookResponse.json() as { ok: boolean; description?: string };
    if (!webhookResponse.ok || !webhook.ok) {
      res.status(502).json({ ok: false, error: "Telegram webhook o'rnatilmadi.", detail: webhook.description });
      return;
    }
    res.status(200).json({ ok: true, bot: `@${me.result.username}`, channelsConfigured: channels.length, webhook: "active" });
  } catch (error) {
    console.error("[health] Telegram setup failed:", error);
    res.status(502).json({ ok: false, error: "Telegram API bilan bog'lanib bo'lmadi." });
  }
}
