import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { config } from "./config.ts";

export interface TelegramUser {
  id: number;
  first_name: string;
  username?: string;
  photo_url?: string;
}

declare global {
  namespace Express {
    interface Request {
      telegramUser?: TelegramUser;
    }
  }
}

export function verifyTelegramInitData(
  initData: string,
  botToken: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): TelegramUser | null {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  const authDate = Number(params.get("auth_date"));
  const rawUser = params.get("user");
  if (!hash || !rawUser || !Number.isFinite(authDate) || nowSeconds - authDate > 86400 || authDate > nowSeconds + 60) {
    return null;
  }

  params.delete("hash");
  params.delete("signature");
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
  const secretKey = createHmac("sha256", botToken).update("WebAppData").digest();
  const expected = createHmac("sha256", secretKey).update(dataCheckString).digest();
  const supplied = Buffer.from(hash, "hex");
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return null;
  }
  try {
    const user = JSON.parse(rawUser) as TelegramUser;
    return Number.isSafeInteger(user.id) && user.id > 0 && typeof user.first_name === "string"
      ? user
      : null;
  } catch {
    return null;
  }
}

export function requireTelegramUser(req: Request, res: Response, next: NextFunction): void {
  const initData = req.header("x-telegram-init-data") ?? "";
  if (config.allowDevAuth && initData === "local-dev-user") {
    req.telegramUser = {
      id: config.devUserId,
      first_name: "Demo Admin",
      username: "local_admin",
    };
    next();
    return;
  }
  if (!config.botToken) {
    res.status(503).json({ error: "Bot sozlanmagan. BOT_TOKEN ni serverda kiriting." });
    return;
  }
  const user = verifyTelegramInitData(initData, config.botToken);
  if (!user) {
    res.status(401).json({ error: "Telegram sessiyasi yaroqsiz yoki muddati tugagan." });
    return;
  }
  req.telegramUser = user;
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.telegramUser || !config.admins.has(String(req.telegramUser.id))) {
    res.status(403).json({ error: "Bu bo‘lim faqat administratorlar uchun." });
    return;
  }
  next();
}
