import "dotenv/config";
import cors from "cors";
import express from "express";
import { getRequiredChannels, simpleConfig } from "./simple-config.ts";
import { verifyTelegramInitData } from "./init-data.ts";
import { checkRequiredChannels } from "./simple-membership.ts";

const app = express();
app.use(express.json({ limit: "16kb" }));
app.use(cors({
  origin: process.env.NODE_ENV === "production"
    ? simpleConfig.appUrl
    : ["http://localhost:5173", "http://127.0.0.1:5173", simpleConfig.appUrl],
}));

app.get("/api/channels", (_req, res) => {
  try {
    const channels = getRequiredChannels();
    res.json({ channels, ready: channels.length === 3 });
  } catch (error) {
    res.status(500).json({ error: error instanceof Error ? error.message : "Kanal sozlamasi noto'g'ri." });
  }
});

app.post("/api/membership-check", async (req, res) => {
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
  const initData = req.get("X-Telegram-Init-Data") ?? "";
  const user = verifyTelegramInitData(initData, simpleConfig.botToken);
  if (!user) {
    res.status(401).json({ error: "Telegram orqali botdan Mini App'ni oching va qayta urinib ko'ring." });
    return;
  }
  try {
    const missing = await checkRequiredChannels(user.id, simpleConfig.botToken, channels);
    res.json({ ok: missing.length === 0, missing });
  } catch (error) {
    console.error("[membership] Telegram verification failed:", error);
    res.status(502).json({ error: error instanceof Error ? error.message : "Telegram a'zolik tekshiruvi bajarilmadi." });
  }
});

const port = Number(process.env.PORT ?? 3000);
app.listen(port, "0.0.0.0", () => {
  console.log(`Omadli Baraban stateless API http://localhost:${port}`);
});
