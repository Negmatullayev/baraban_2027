import type { Request, Response } from "express";
import { verifyTelegramInitData } from "../server/init-data.ts";
import { getRequiredChannels, simpleConfig } from "../server/simple-config.ts";
import { checkRequiredChannels } from "../server/simple-membership.ts";

export default async function handler(req: Request, res: Response): Promise<void> {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST").status(405).json({ error: "Method not allowed" });
    return;
  }
  if (!simpleConfig.botToken) {
    res.status(503).json({ error: "Serverda BOT_TOKEN sozlanmagan." });
    return;
  }

  let channels;
  try {
    channels = getRequiredChannels();
  } catch (error) {
    res.status(503).json({ error: error instanceof Error ? error.message : "Kanal sozlamasi noto'g'ri." });
    return;
  }
  if (channels.length !== 3) {
    res.status(503).json({ error: "Tekshiruv uchun REQUIRED_CHANNELS da 3 ta haqiqiy kanal bo'lishi kerak." });
    return;
  }

  const initData = req.headers["x-telegram-init-data"];
  const user = typeof initData === "string" ? verifyTelegramInitData(initData, simpleConfig.botToken) : null;
  if (!user) {
    res.status(401).json({ error: "Telegram orqali botdan Mini App'ni oching va qayta urinib ko'ring." });
    return;
  }

  try {
    const missing = await checkRequiredChannels(user.id, simpleConfig.botToken, channels);
    res.status(200).json({ ok: missing.length === 0, missing });
  } catch (error) {
    console.error("[membership] Telegram verification failed:", error);
    res.status(502).json({ error: error instanceof Error ? error.message : "Telegram a'zolik tekshiruvi bajarilmadi." });
  }
}
