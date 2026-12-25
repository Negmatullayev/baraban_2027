import type { Request, Response } from "express";
import { createStatelessBot } from "../server/simple-bot.ts";
import { simpleConfig } from "../server/simple-config.ts";

const webhook = simpleConfig.botToken
  ? createStatelessBot().webhookCallback("/api/telegram", {
      secretToken: simpleConfig.webhookSecret || undefined,
    })
  : null;

export default async function handler(req: Request, res: Response): Promise<void> {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST").status(405).json({ error: "Method not allowed" });
    return;
  }
  if (!simpleConfig.webhookSecret) {
    res.status(503).json({ error: "TELEGRAM_WEBHOOK_SECRET sozlanmagan." });
    return;
  }
  if (!webhook) {
    res.status(503).json({ error: "BOT_TOKEN sozlanmagan." });
    return;
  }
  await webhook(req, res);
}
