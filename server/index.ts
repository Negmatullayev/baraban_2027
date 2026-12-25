import express, { type NextFunction, type Request, type Response } from "express";
import { randomInt } from "node:crypto";
import path from "node:path";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { Telegraf, Markup, type Context } from "telegraf";
import { config } from "./config.ts";
import { db, initializeDatabase } from "./db.ts";
import { decryptPayout, encryptPayout } from "./crypto.ts";
import { requireAdmin, requireTelegramUser, type TelegramUser } from "./auth.ts";
import { checkMembership, type Channel } from "./telegram.ts";

const app = express();
let botInstance: Telegraf | null = null;
let telegramWebhookHandler: ReturnType<Telegraf["webhookCallback"]> | null = null;
let appReady: Promise<void> | null = null;
let telegramBotStatus: "starting" | "running" | "missing-token" | "identity-mismatch" | "error" =
  config.botToken ? "starting" : "missing-token";
let telegramBotUsername: string | null = null;
function hasTelegramWebAppUrl(): boolean {
  try {
    const url = new URL(config.appUrl);
    return url.protocol === "https:" && url.hostname !== "localhost" && !url.hostname.endsWith(".localhost");
  } catch {
    return false;
  }
}
function subscriptionKeyboard(channels: Channel[]) {
  return Markup.inlineKeyboard([
    ...channels.map((channel) => [
      Markup.button.url(`📣 ${channel.username} ga obuna bo'lish`, channel.invite_url),
    ]),
    [Markup.button.callback("✅ A'zolikni tekshirish", "check_subscription")],
  ]);
}
async function sendMiniAppLink(ctx: Context): Promise<void> {
  if (!hasTelegramWebAppUrl()) {
    await ctx.reply("Mini App uchun APP_URL ommaviy HTTPS manzilga sozlanmagan.");
    return;
  }
  await ctx.reply(
    "✅ A'zolik tasdiqlandi! Endi tugmani bosib Omadli Barabanni oching.",
    Markup.inlineKeyboard([
      Markup.button.webApp("🎡 OMADLI BARABANNI OCHISH", config.appUrl),
    ]),
  );
}
app.set("trust proxy", 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "https://telegram.org"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'", "https://api.telegram.org"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'self'", "https://web.telegram.org"],
    },
  },
}));
app.use(cors({
  origin: config.allowDevAuth ? ["http://localhost:5173", config.appUrl] : config.appUrl,
  allowedHeaders: ["Content-Type", "X-Telegram-Init-Data"],
  methods: ["GET", "POST", "PUT", "DELETE"],
}));
app.use(express.json({ limit: "32kb" }));
app.use((_req, _res, next) => {
  if (!appReady) {
    next();
    return;
  }
  void appReady.then(() => next()).catch(next);
});
app.post("/api/telegram", (req, res, next) => {
  if (!telegramWebhookHandler) {
    res.status(503).json({ error: "Telegram webhook hali tayyor emas." });
    return;
  }
  void telegramWebhookHandler(req, res).catch(next);
});
app.use("/api", rateLimit({ windowMs: 60_000, limit: 90, standardHeaders: "draft-7", legacyHeaders: false }));

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;
function safeErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "Noma'lum xatolik";
  return config.botToken ? message.split(config.botToken).join("[REDACTED]") : message;
}
const route = (handler: AsyncHandler) => (req: Request, res: Response, next: NextFunction) => {
  void handler(req, res, next).catch(next);
};
const telegramUser = (req: Request): TelegramUser => {
  if (!req.telegramUser) throw new Error("Telegram foydalanuvchisi aniqlanmadi.");
  return req.telegramUser;
};
const positiveId = z.coerce.number().int().positive();
const lockSuffix = config.databaseUrl ? " FOR UPDATE" : "";

app.get("/api/health", (_req, res) => res.json({
  ok: true,
  databaseMode: config.databaseUrl ? "postgres" : "development-memory",
  telegramBotConfigured: Boolean(config.botToken),
  telegramBotStatus,
  telegramBotExpectedUsername: `@${config.botUsername.replace(/^@/, "")}`,
  telegramBotUsername,
  telegramWebAppUrlValid: hasTelegramWebAppUrl(),
  telegramDeliveryMode: config.vercelProduction ? "webhook" : config.vercel ? "disabled-preview" : "polling",
}));

app.use("/api", requireTelegramUser, route(async (req, _res, next) => {
  const user = telegramUser(req);
  await db.query(
    `INSERT INTO app_users (telegram_id, first_name, username, photo_url)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (telegram_id) DO UPDATE SET
       first_name = EXCLUDED.first_name, username = EXCLUDED.username, photo_url = EXCLUDED.photo_url`,
    [user.id, user.first_name, user.username ?? null, user.photo_url ?? null],
  );
  next();
}));

async function activeChannels(): Promise<Channel[]> {
  const { rows } = await db.query<Channel>(
    "SELECT id, title, username, invite_url FROM channels WHERE enabled = true ORDER BY id",
  );
  return rows;
}

async function missingChannels(userId: number): Promise<Channel[]> {
  return checkMembership(userId, await activeChannels());
}

async function qualifyReferral(userId: number): Promise<void> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const referral = await client.query<{ inviter_id: string }>(
      "SELECT inviter_id FROM referrals WHERE invitee_id = $1 AND qualified = false FOR UPDATE",
      [userId],
    );
    if (referral.rowCount) {
      await client.query("UPDATE referrals SET qualified = true WHERE invitee_id = $1", [userId]);
      await client.query("UPDATE app_users SET chances = chances + 1 WHERE telegram_id = $1", [referral.rows[0].inviter_id]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function assertSubscribed(userId: number, res: Response): Promise<boolean> {
  const missing = await missingChannels(userId);
  if (missing.length) {
    res.status(403).json({
      error: "Davom etish uchun quyidagi kanallarga a'zo bo'ling:",
      missing: missing.map(({ title, username, invite_url }) => ({ title, username, invite_url })),
    });
    return false;
  }
  await qualifyReferral(userId);
  return true;
}

app.get("/api/bootstrap", route(async (req, res) => {
  const user = telegramUser(req);
  const { rows } = await db.query(
    "SELECT telegram_id, first_name, username, photo_url, balance, chances FROM app_users WHERE telegram_id = $1",
    [user.id],
  );
  const { rows: rewards } = await db.query("SELECT label, amount FROM rewards WHERE active = true ORDER BY id");
  const channels = await activeChannels();
  let missing: Channel[] = [];
  let membershipError: string | null = null;
  try {
    missing = await checkMembership(user.id, channels);
    if (missing.length === 0) await qualifyReferral(user.id);
  } catch (error) {
    membershipError = error instanceof Error ? error.message : "A'zolikni tekshirishda xatolik.";
    missing = channels;
  }
  res.json({
    user: {
      ...rows[0],
      isAdmin: config.admins.has(String(user.id)),
      first_name: user.first_name,
      photo_url: user.photo_url ?? null,
    },
    botUsername: config.botUsername,
    rewards,
    channels: channels.map(({ id, title, username, invite_url }) => ({ id, title, username, invite_url })),
    missing: missing.map(({ title, username, invite_url }) => ({ title, username, invite_url })),
    membershipError,
  });
}));

app.post("/api/subscription/check", route(async (req, res) => {
  const user = telegramUser(req);
  const missing = await missingChannels(user.id);
  if (!missing.length) await qualifyReferral(user.id);
  res.json({ ok: missing.length === 0, missing: missing.map(({ title, username, invite_url }) => ({ title, username, invite_url })) });
}));

interface Reward {
  id: number;
  label: string;
  amount: string | number;
  weight: number;
}

async function awardRandomReward(userId: number): Promise<{ label: string; amount: number; index: number }> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const user = await client.query<{ chances: number }>(
      `SELECT chances FROM app_users WHERE telegram_id = $1${lockSuffix}`,
      [userId],
    );
    if (!user.rowCount || user.rows[0].chances < 1) {
      await client.query("ROLLBACK");
      throw Object.assign(new Error("Imkoniyatingiz qolmadi. Do'stlaringizni taklif qiling!"), { status: 409 });
    }
    const rewardResult = await client.query<Reward>(
      "SELECT id, label, amount, weight FROM rewards WHERE active = true ORDER BY id",
    );
    const candidates = rewardResult.rows.filter((reward) => reward.weight > 0);
    const totalWeight = candidates.reduce((sum, reward) => sum + reward.weight, 0);
    if (totalWeight < 1) throw new Error("Yutuqlar sozlanmagan. Keyinroq urinib ko'ring.");
    let roll = randomInt(totalWeight);
    const chosen = candidates.find((reward) => (roll -= reward.weight) < 0) ?? candidates[0];
    const amount = Number(chosen.amount);
    await client.query("UPDATE app_users SET chances = chances - 1, balance = balance + $1 WHERE telegram_id = $2", [amount, userId]);
    await client.query(
      "INSERT INTO spins (telegram_id, reward_id, amount) VALUES ($1, $2, $3)",
      [userId, chosen.id, amount],
    );
    await client.query("COMMIT");
    return { label: chosen.label, amount, index: rewardResult.rows.findIndex((reward) => reward.id === chosen.id) };
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch { /* transaction may already be rolled back */ }
    throw error;
  } finally {
    client.release();
  }
}

app.post("/api/spin", route(async (req, res) => {
  const user = telegramUser(req);
  if (!await assertSubscribed(user.id, res)) return;
  const reward = await awardRandomReward(user.id);
  const { rows } = await db.query("SELECT balance, chances FROM app_users WHERE telegram_id = $1", [user.id]);
  res.json({ reward, user: rows[0] });
}));

app.post("/api/box/open", route(async (req, res) => {
  const user = telegramUser(req);
  if (!await assertSubscribed(user.id, res)) return;
  const box = z.number().int().min(0).max(2).safeParse(req.body?.box);
  if (!box.success) {
    res.status(400).json({ error: "Sovg'a qutisini tanlang." });
    return;
  }
  const reward = await awardRandomReward(user.id);
  const { rows } = await db.query("SELECT balance, chances FROM app_users WHERE telegram_id = $1", [user.id]);
  res.json({ reward, user: rows[0] });
}));

app.get("/api/question", route(async (req, res) => {
  const user = telegramUser(req);
  if (!await assertSubscribed(user.id, res)) return;
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT id, prompt, options FROM quiz_questions
       WHERE active = true AND id NOT IN (
         SELECT question_id FROM quiz_attempts WHERE telegram_id = $1
       ) ORDER BY id LIMIT 1`,
      [user.id],
    );
    if (rows[0]) {
      await client.query(
        `INSERT INTO quiz_offers (telegram_id, question_id, expires_at)
         VALUES ($1, $2, now() + interval '15 seconds')
         ON CONFLICT (telegram_id) DO UPDATE SET question_id=EXCLUDED.question_id, expires_at=EXCLUDED.expires_at`,
        [user.id, rows[0].id],
      );
    }
    await client.query("COMMIT");
    res.json({ question: rows[0] ?? null });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}));

app.post("/api/question/:id/answer", route(async (req, res) => {
  const user = telegramUser(req);
  if (!await assertSubscribed(user.id, res)) return;
  const id = positiveId.safeParse(req.params.id);
  const answer = z.number().int().nonnegative().safeParse(req.body?.answer);
  if (!id.success || !answer.success) {
    res.status(400).json({ error: "Javob ma'lumotlari noto'g'ri." });
    return;
  }
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const offer = await client.query<{ correct_index: number }>(
      `SELECT q.correct_index FROM quiz_offers o
       JOIN quiz_questions q ON q.id=o.question_id
       WHERE o.telegram_id=$1 AND o.question_id=$2 AND o.expires_at > now() AND q.active=true
       ${config.databaseUrl ? "FOR UPDATE OF o" : ""}`,
      [user.id, id.data],
    );
    if (!offer.rowCount) {
      await client.query("ROLLBACK");
      res.status(409).json({ error: "Savol vaqti tugagan yoki savol ochilmagan. Yangi savol oling." });
      return;
    }
    const correct = answer.data === offer.rows[0].correct_index;
    const attempt = await client.query(
      `INSERT INTO quiz_attempts (telegram_id, question_id, answered_correctly)
       VALUES ($1, $2, $3) ON CONFLICT (telegram_id, question_id) DO NOTHING RETURNING id`,
      [user.id, id.data, correct],
    );
    await client.query("DELETE FROM quiz_offers WHERE telegram_id=$1", [user.id]);
    if (attempt.rowCount && correct) {
      await client.query("UPDATE app_users SET chances = chances + 1 WHERE telegram_id = $1", [user.id]);
    }
    const { rows } = await client.query("SELECT balance, chances FROM app_users WHERE telegram_id = $1", [user.id]);
    await client.query("COMMIT");
    res.json({ correct, alreadyAnswered: attempt.rowCount === 0, user: rows[0] });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}));

app.get("/api/referrals", route(async (req, res) => {
  const user = telegramUser(req);
  const { rows } = await db.query(
    "SELECT count(*)::int AS total, count(*) FILTER (WHERE qualified)::int AS qualified FROM referrals WHERE inviter_id = $1",
    [user.id],
  );
  res.json(rows[0]);
}));

app.post("/api/referral/qualify", route(async (req, res) => {
  const user = telegramUser(req);
  if (!await assertSubscribed(user.id, res)) return;
  const inviter = await db.query<{ referred_by: string | null }>(
    "SELECT referred_by FROM app_users WHERE telegram_id = $1",
    [user.id],
  );
  if (inviter.rows[0]?.referred_by) await qualifyReferral(user.id);
  res.json({ ok: true });
}));

app.get("/api/winners", route(async (_req, res) => {
  const { rows: totalRows } = await db.query("SELECT coalesce(sum(amount), 0)::text AS total FROM withdrawals WHERE status = 'approved'");
  const { rows } = await db.query(
    "SELECT display_name, method, amount, quote, created_at FROM testimonials WHERE approved = true ORDER BY created_at DESC LIMIT 30",
  );
  res.json({ total: totalRows[0].total, winners: rows });
}));

const withdrawalSchema = z.object({
  amount: z.number().int().min(10000),
  method: z.enum(["Uzcard", "Humo", "Visa", "Mastercard", "Click", "Payme", "Paynet", "Naqd pul"]),
  cardNumber: z.string().trim().min(5).max(40),
  cardHolder: z.string().trim().min(2).max(80),
  phone: z.string().trim().regex(/^\+998\d{9}$/, "Telefon raqami +998XXXXXXXXX ko'rinishida bo'lishi kerak."),
});

app.post("/api/withdrawals", route(async (req, res) => {
  const user = telegramUser(req);
  if (!await assertSubscribed(user.id, res)) return;
  const parsed = withdrawalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Ma'lumotlarni tekshiring." });
    return;
  }
  const { amount, method, cardNumber, cardHolder, phone } = parsed.data;
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const account = await client.query<{ balance: string }>(
      `SELECT balance FROM app_users WHERE telegram_id = $1${lockSuffix}`,
      [user.id],
    );
    const referralCount = await client.query<{ qualified: string }>(
      "SELECT count(*)::text AS qualified FROM referrals WHERE inviter_id = $1 AND qualified = true",
      [user.id],
    );
    if (Number(referralCount.rows[0].qualified) < 10) {
      await client.query("ROLLBACK");
      res.status(403).json({ error: "Pulni yechish uchun kamida 10 ta faol do'stingiz bo'lishi kerak." });
      return;
    }
    if (!account.rowCount || Number(account.rows[0].balance) < amount) {
      await client.query("ROLLBACK");
      res.status(409).json({ error: "Balansda yetarli mablag' yo'q." });
      return;
    }
    await client.query("UPDATE app_users SET balance = balance - $1 WHERE telegram_id = $2", [amount, user.id]);
    const created = await client.query(
      `INSERT INTO withdrawals (telegram_id, amount, method, card_number, card_holder, phone)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, amount, status, created_at`,
      [
        user.id,
        amount,
        method,
        encryptPayout(cardNumber, config.payoutEncryptionKey),
        encryptPayout(cardHolder, config.payoutEncryptionKey),
        encryptPayout(phone, config.payoutEncryptionKey),
      ],
    );
    await client.query("COMMIT");
    res.status(201).json({ withdrawal: created.rows[0] });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}));

app.get("/api/withdrawals/history", route(async (req, res) => {
  const { id } = telegramUser(req);
  const { rows } = await db.query(
    "SELECT id, amount, method, status, created_at FROM withdrawals WHERE telegram_id = $1 ORDER BY created_at DESC LIMIT 20",
    [id],
  );
  res.json({ withdrawals: rows });
}));

const admin = express.Router();
admin.use(requireAdmin);
admin.get("/overview", route(async (_req, res) => {
  const [users, channels, rewards, questions, withdrawals, testimonials] = await Promise.all([
    db.query("SELECT count(*)::int AS total FROM app_users"),
    db.query("SELECT * FROM channels ORDER BY id"),
    db.query("SELECT * FROM rewards ORDER BY id"),
    db.query("SELECT id, prompt, options, correct_index, active FROM quiz_questions ORDER BY id"),
    db.query(
      `SELECT w.id, w.telegram_id, u.first_name, w.amount, w.method, w.card_number, w.card_holder, w.phone, w.status, w.created_at
       FROM withdrawals w JOIN app_users u USING (telegram_id) ORDER BY w.created_at DESC LIMIT 100`,
    ),
    db.query("SELECT * FROM testimonials ORDER BY created_at DESC LIMIT 100"),
  ]);
  res.json({
    userCount: users.rows[0].total,
    channels: channels.rows,
    rewards: rewards.rows,
    questions: questions.rows,
    withdrawals: withdrawals.rows.map((item) => ({
      ...item,
      card_number: decryptPayout(item.card_number, config.payoutEncryptionKey),
      card_holder: decryptPayout(item.card_holder, config.payoutEncryptionKey),
      phone: decryptPayout(item.phone, config.payoutEncryptionKey),
    })),
    testimonials: testimonials.rows,
  });
}));

admin.post("/channels", route(async (req, res) => {
  const data = z.object({
    title: z.string().trim().min(2).max(100),
    username: z.string().trim().regex(/^@[A-Za-z0-9_]{5,32}$/),
    inviteUrl: z.string().url().refine((value) => new URL(value).hostname === "t.me", "Havola t.me bo'lishi kerak."),
  }).safeParse(req.body);
  if (!data.success) {
    res.status(400).json({ error: data.error.issues[0]?.message ?? "Kanal ma'lumotlari noto'g'ri." });
    return;
  }
  const { rows } = await db.query(
    `INSERT INTO channels (title, username, invite_url) VALUES ($1, $2, $3)
     ON CONFLICT (username) DO UPDATE SET title = EXCLUDED.title, invite_url = EXCLUDED.invite_url, enabled = true
     RETURNING *`,
    [data.data.title, data.data.username, data.data.inviteUrl],
  );
  res.status(201).json({ channel: rows[0] });
}));

admin.put("/channels/:id", route(async (req, res) => {
  const id = positiveId.safeParse(req.params.id);
  const enabled = z.boolean().safeParse(req.body?.enabled);
  if (!id.success || !enabled.success) {
    res.status(400).json({ error: "Kanal ma'lumotlari noto'g'ri." });
    return;
  }
  const { rows } = await db.query(
    "UPDATE channels SET enabled = $1 WHERE id = $2 RETURNING *",
    [enabled.data, id.data],
  );
  if (!rows[0]) { res.status(404).json({ error: "Kanal topilmadi." }); return; }
  res.json({ channel: rows[0] });
}));

admin.put("/rewards/:id", route(async (req, res) => {
  const id = positiveId.safeParse(req.params.id);
  const input = z.object({
    label: z.string().trim().min(2).max(80),
    amount: z.number().int().nonnegative().max(100000000),
    weight: z.number().int().nonnegative().max(100000),
    active: z.boolean(),
  }).safeParse(req.body);
  if (!id.success || !input.success) {
    res.status(400).json({ error: "Yutuq ma'lumotlari noto'g'ri." });
    return;
  }
  const { rows } = await db.query(
    "UPDATE rewards SET label=$1, amount=$2, weight=$3, active=$4 WHERE id=$5 RETURNING *",
    [input.data.label, input.data.amount, input.data.weight, input.data.active, id.data],
  );
  if (!rows[0]) { res.status(404).json({ error: "Yutuq topilmadi." }); return; }
  res.json({ reward: rows[0] });
}));

admin.post("/questions", route(async (req, res) => {
  const input = z.object({
    prompt: z.string().trim().min(5).max(500),
    options: z.array(z.string().trim().min(1).max(150)).length(4),
    correctIndex: z.number().int().min(0).max(3),
  }).safeParse(req.body);
  if (!input.success) {
    res.status(400).json({ error: input.error.issues[0]?.message ?? "Savol ma'lumotlari noto'g'ri." });
    return;
  }
  const { rows } = await db.query(
    "INSERT INTO quiz_questions (prompt, options, correct_index) VALUES ($1, $2, $3) RETURNING id, prompt, options, correct_index, active",
    [input.data.prompt, JSON.stringify(input.data.options), input.data.correctIndex],
  );
  res.status(201).json({ question: rows[0] });
}));

admin.put("/questions/:id", route(async (req, res) => {
  const id = positiveId.safeParse(req.params.id);
  const active = z.boolean().safeParse(req.body?.active);
  if (!id.success || !active.success) { res.status(400).json({ error: "Savol ma'lumotlari noto'g'ri." }); return; }
  const { rows } = await db.query(
    "UPDATE quiz_questions SET active=$1 WHERE id=$2 RETURNING id, prompt, options, correct_index, active",
    [active.data, id.data],
  );
  if (!rows[0]) { res.status(404).json({ error: "Savol topilmadi." }); return; }
  res.json({ question: rows[0] });
}));

admin.post("/withdrawals/:id/:action", route(async (req, res) => {
  const id = positiveId.safeParse(req.params.id);
  const action = z.enum(["approve", "reject", "refund"]).safeParse(req.params.action);
  if (!id.success || !action.success) { res.status(400).json({ error: "So'rov noto'g'ri." }); return; }
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const withdrawal = await client.query<{ telegram_id: string; amount: string; status: string }>(
      `SELECT telegram_id, amount, status FROM withdrawals WHERE id=$1${lockSuffix}`,
      [id.data],
    );
    if (!withdrawal.rowCount) { await client.query("ROLLBACK"); res.status(404).json({ error: "So'rov topilmadi." }); return; }
    const item = withdrawal.rows[0];
    if (action.data === "approve" && item.status !== "pending") {
      await client.query("ROLLBACK"); res.status(409).json({ error: "Faqat kutilayotgan so'rovni tasdiqlash mumkin." }); return;
    }
    if (action.data === "reject" && item.status !== "pending") {
      await client.query("ROLLBACK"); res.status(409).json({ error: "Faqat kutilayotgan so'rovni rad etish mumkin." }); return;
    }
    if (action.data === "refund" && item.status !== "approved") {
      await client.query("ROLLBACK"); res.status(409).json({ error: "Faqat tasdiqlangan so'rov summasini qaytarish mumkin." }); return;
    }
    if (action.data === "reject" || action.data === "refund") {
      await client.query("UPDATE app_users SET balance = balance + $1 WHERE telegram_id = $2", [item.amount, item.telegram_id]);
    }
    const status = action.data === "approve" ? "approved" : action.data === "reject" ? "rejected" : "refunded";
    await client.query("UPDATE withdrawals SET status=$1, reviewed_at=now() WHERE id=$2", [status, id.data]);
    await client.query("COMMIT");
    res.json({ ok: true, status });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}));

admin.post("/testimonials", route(async (req, res) => {
  const input = z.object({
    displayName: z.string().trim().min(2).max(80),
    method: z.enum(["Uzcard", "Humo", "Visa", "Mastercard", "Click", "Payme", "Paynet", "Naqd pul"]),
    amount: z.number().int().nonnegative().max(100000000),
    quote: z.string().trim().max(500).default(""),
    approved: z.boolean().default(true),
  }).safeParse(req.body);
  if (!input.success) { res.status(400).json({ error: input.error.issues[0]?.message ?? "Fikr ma'lumotlari noto'g'ri." }); return; }
  const { rows } = await db.query(
    "INSERT INTO testimonials (display_name, method, amount, quote, approved) VALUES ($1,$2,$3,$4,$5) RETURNING *",
    [input.data.displayName, input.data.method, input.data.amount, input.data.quote, input.data.approved],
  );
  res.status(201).json({ testimonial: rows[0] });
}));

admin.put("/testimonials/:id", route(async (req, res) => {
  const id = positiveId.safeParse(req.params.id);
  const approved = z.boolean().safeParse(req.body?.approved);
  if (!id.success || !approved.success) { res.status(400).json({ error: "Fikr ma'lumotlari noto'g'ri." }); return; }
  const { rows } = await db.query("UPDATE testimonials SET approved=$1 WHERE id=$2 RETURNING *", [approved.data, id.data]);
  if (!rows[0]) { res.status(404).json({ error: "Fikr topilmadi." }); return; }
  res.json({ testimonial: rows[0] });
}));
app.use("/api/admin", admin);

app.use("/api", (_req, res) => res.status(404).json({ error: "API manzili topilmadi." }));
if (!config.vercel) {
  app.use(express.static(path.resolve("dist")));
  app.get("*", (_req, res, next) => {
    res.sendFile(path.resolve("dist/index.html"), (error) => {
      if (error) next();
    });
  });
}

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const err = error as Error & { status?: number };
  console.error("[api]", err.message);
  res.status(err.status ?? 500).json({
    error: err.status ? err.message : "Server xatosi. Birozdan so'ng qayta urinib ko'ring.",
  });
});

async function startBot(): Promise<void> {
  if (config.vercel && !config.vercelProduction) {
    if (config.botToken) {
      throw new Error("Vercel Preview'da ishlab turgan bot tokenini sozlamang; Telegram webhook faqat Production'da yoqiladi.");
    }
    telegramBotStatus = "missing-token";
    return;
  }
  if (!config.botToken) {
    telegramBotStatus = "missing-token";
    console.error(
      "[bot] BOT_TOKEN sozlanmagan. Brauzer demo ishlaydi, lekin Telegram boti /start ololmaydi. " +
      "BotFather'dan yangi token olib, .env dagi BOT_TOKEN qatoriga kiriting.",
    );
    return;
  }
  const bot = new Telegraf(config.botToken);
  botInstance = bot;
  bot.start(async (ctx) => {
    const user = ctx.from;
    const payload = ctx.startPayload;
    const referralId = payload.startsWith("ref_") ? Number(payload.slice(4)) : null;
    await db.query(
      `INSERT INTO app_users (telegram_id, first_name, username)
       VALUES ($1,$2,$3) ON CONFLICT (telegram_id) DO UPDATE SET first_name=EXCLUDED.first_name, username=EXCLUDED.username`,
      [user.id, user.first_name, user.username ?? null],
    );
    if (referralId && Number.isSafeInteger(referralId) && referralId > 0 && referralId !== user.id) {
      const { rows } = await db.query<{ referred_by: string | null }>(
        "SELECT referred_by FROM app_users WHERE telegram_id=$1",
        [user.id],
      );
      const inviterExists = await db.query("SELECT 1 FROM app_users WHERE telegram_id=$1", [referralId]);
      if (!rows[0]?.referred_by && inviterExists.rowCount) {
        await db.query("UPDATE app_users SET referred_by=$1 WHERE telegram_id=$2", [referralId, user.id]);
        await db.query(
          "INSERT INTO referrals (inviter_id, invitee_id) VALUES ($1,$2) ON CONFLICT (invitee_id) DO NOTHING",
          [referralId, user.id],
        );
      }
    }
    const channels = await activeChannels();
    try {
      const missing = await checkMembership(user.id, channels);
      if (missing.length) {
        await ctx.reply(
          `Omadli Barabanni ochish uchun ${missing.length} ta kanalga a'zo bo'ling va keyin a'zolikni tekshiring:\n${missing.map((channel) => channel.username).join("\n")}`,
          subscriptionKeyboard(missing),
        );
        return;
      }
      await qualifyReferral(user.id);
      await sendMiniAppLink(ctx);
    } catch (error) {
      console.error("[bot membership]", safeErrorMessage(error));
      await ctx.reply(
        `Kanal a'zoligini tekshira olmadim. ${safeErrorMessage(error)}\nKanallarga a'zo bo'lib, qayta tekshiring.`,
        subscriptionKeyboard(channels),
      );
    }
  });
  bot.action("check_subscription", async (ctx) => {
    await ctx.answerCbQuery("A'zolik tekshirilmoqda...");
    const channels = await activeChannels();
    try {
      const missing = await checkMembership(ctx.from.id, channels);
      if (missing.length) {
        await ctx.reply(
          `Hali ${missing.length} ta kanalga a'zo bo'lmadingiz:\n${missing.map((channel) => channel.username).join("\n")}`,
          subscriptionKeyboard(missing),
        );
        return;
      }
      await qualifyReferral(ctx.from.id);
      await sendMiniAppLink(ctx);
    } catch (error) {
      console.error("[bot membership check]", safeErrorMessage(error));
      await ctx.reply(
        `A'zolikni tekshirishda xatolik: ${safeErrorMessage(error)}`,
        subscriptionKeyboard(channels),
      );
    }
  });
  bot.on("my_chat_member", async (ctx) => {
    const update = ctx.myChatMember;
    const wasAbsent = ["left", "kicked"].includes(update.old_chat_member.status);
    const nowPresent = ["member", "administrator"].includes(update.new_chat_member.status);
    if (!wasAbsent || !nowPresent || !["group", "supergroup", "channel"].includes(ctx.chat.type)) return;
    try {
      const countResponse = await fetch(`https://api.telegram.org/bot${config.botToken}/getChatMemberCount`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: ctx.chat.id }),
      });
      const countResult = await countResponse.json() as { ok: boolean; result?: number; description?: string };
      if (!countResponse.ok || !countResult.ok || typeof countResult.result !== "number") {
        throw new Error(countResult.description ?? "Guruh a'zolari sonini tekshirib bo'lmadi.");
      }
      const count = countResult.result;
      if (count < 50) return;
      const actor = update.from;
      const subscribed = await checkMembership(actor.id, await activeChannels());
      if (subscribed.length) return;
      await db.query(
        `INSERT INTO app_users (telegram_id, first_name, username)
         VALUES ($1,$2,$3) ON CONFLICT (telegram_id) DO UPDATE SET first_name=EXCLUDED.first_name`,
        [actor.id, actor.first_name, actor.username ?? null],
      );
      const client = await db.connect();
      try {
        await client.query("BEGIN");
        const inserted = await client.query(
          "INSERT INTO group_rewards (chat_id, inviter_id, member_count) VALUES ($1,$2,$3) ON CONFLICT (chat_id) DO NOTHING RETURNING id",
          [ctx.chat.id, actor.id, count],
        );
        if (inserted.rowCount) {
          await client.query("UPDATE app_users SET chances=chances+1 WHERE telegram_id=$1", [actor.id]);
        }
        await client.query("COMMIT");
        if (inserted.rowCount) await ctx.telegram.sendMessage(actor.id, "Tabriklaymiz! Bot 50+ a'zoli guruh/kanalga qo'shildi. Sizga +1 imkoniyat berildi.");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    } catch (error) {
      console.error("[group reward]", safeErrorMessage(error));
    }
  });
  bot.catch((error) => console.error("[bot]", safeErrorMessage(error)));
  const identity = await bot.telegram.getMe();
  const expectedUsername = config.botUsername.replace(/^@/, "");
  telegramBotUsername = identity.username ? `@${identity.username}` : null;
  if (identity.username?.toLowerCase() !== expectedUsername.toLowerCase()) {
    telegramBotStatus = "identity-mismatch";
    throw new Error(
      `BOT_TOKEN @${identity.username ?? "unknown"} uchun, lekin BOT_USERNAME @${expectedUsername} deb sozlangan. Mos bot tokenini kiriting.`,
    );
  }
  if (config.vercelProduction) {
    if (!hasTelegramWebAppUrl()) {
      throw new Error("Vercel'da bot webhook va Mini App uchun APP_URL ommaviy HTTPS manzili bo'lishi kerak.");
    }
    const secretToken = config.telegramWebhookSecret;
    if (!secretToken) {
      throw new Error("Vercel webhook xavfsizligi uchun TELEGRAM_WEBHOOK_SECRET sozlanishi kerak.");
    }
    telegramWebhookHandler = bot.webhookCallback("/api/telegram", { secretToken });
    const webhookUrl = new URL("/api/telegram", config.appUrl).toString();
    await bot.telegram.setWebhook(webhookUrl, { secret_token: secretToken });
    telegramBotStatus = "running";
    console.log(`Telegram webhook ishga tushdi: ${webhookUrl}`);
    return;
  }
  void bot.launch(() => {
    telegramBotStatus = "running";
    console.log(`Telegram bot ishga tushdi: @${config.botUsername}`);
  }).catch((error: unknown) => {
    telegramBotStatus = "error";
    console.error("Telegram bot ishga tushmadi:", safeErrorMessage(error));
  });
}

async function initializeRuntime(): Promise<void> {
  await initializeDatabase();
  for (const username of config.requiredChannels) {
    const clean = username.startsWith("@") ? username : `@${username}`;
    await db.query(
      `INSERT INTO channels (title, username, invite_url)
       VALUES ($1, $1, $2) ON CONFLICT (username) DO NOTHING`,
      [clean, `https://t.me/${clean.slice(1)}`],
    );
  }
  try {
    await startBot();
  } catch (error) {
    if (telegramBotStatus !== "identity-mismatch") telegramBotStatus = "error";
    console.error("Telegram bot ishga tushmadi:", safeErrorMessage(error));
  }
}

export const ready = appReady = initializeRuntime();
void ready.catch((error: unknown) => {
  if (telegramBotStatus !== "identity-mismatch") telegramBotStatus = "error";
  console.error("Telegram bot ishga tushmadi:", safeErrorMessage(error));
});

if (!config.vercel) {
  const httpServer = app.listen(config.port, () => console.log(`Omadli Baraban API http://localhost:${config.port}`));
  async function shutdown(signal: string): Promise<void> {
    botInstance?.stop(signal);
    await new Promise<void>((resolve, reject) => {
      httpServer.close((error) => error ? reject(error) : resolve());
    });
    await db.end();
  }
  process.once("SIGINT", () => {
    void shutdown("SIGINT").catch((error: unknown) => console.error("[shutdown]", safeErrorMessage(error)));
  });
  process.once("SIGTERM", () => {
    void shutdown("SIGTERM").catch((error: unknown) => console.error("[shutdown]", safeErrorMessage(error)));
  });
}

export default app;
