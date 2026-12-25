import { Markup, Telegraf } from "telegraf";
import { getRequiredChannels, publicAppUrl, simpleConfig } from "./simple-config.ts";
import { checkRequiredChannels } from "./simple-membership.ts";

export function createStatelessBot(): Telegraf {
  if (!simpleConfig.botToken) throw new Error("BOT_TOKEN sozlanmagan.");

  const bot = new Telegraf(simpleConfig.botToken);
  bot.start(async (ctx) => {
    let channels;
    try {
      channels = getRequiredChannels();
    } catch (error) {
      await ctx.reply(error instanceof Error ? error.message : "Kanal sozlamasi noto'g'ri.");
      return;
    }
    const keyboard = [
      ...channels.map((channel) => [Markup.button.url(`${channel.title} kanaliga a'zo bo'lish`, channel.invite_url)]),
      [Markup.button.callback("A'zolikni tekshirish", "check_required_channels")],
    ];
    await ctx.reply(
      "Omadli Barabanga kirish uchun quyidagi 3 ta kanalga a'zo bo'ling, so'ng tekshirish tugmasini bosing.",
      Markup.inlineKeyboard(keyboard),
    );
  });

  bot.action("check_required_channels", async (ctx) => {
    await ctx.answerCbQuery();
    const channels = getRequiredChannels();
    if (channels.length !== 3) {
      await ctx.reply("Uchinchi kanal sozlanmagan. Bot egasi REQUIRED_CHANNELS ga 3 ta kanal username'ini kiritishi kerak.");
      return;
    }

    try {
      const missing = await checkRequiredChannels(ctx.from.id, simpleConfig.botToken, channels);
      if (missing.length) {
        await ctx.reply(
          `Hali a'zo bo'lmagan kanallar: ${missing.map((channel) => channel.username).join(", ")}. A'zo bo'lgach qayta tekshiring.`,
          Markup.inlineKeyboard([
            ...missing.map((channel) => [Markup.button.url(`${channel.title} kanaliga a'zo bo'lish`, channel.invite_url)]),
            [Markup.button.callback("Qayta tekshirish", "check_required_channels")],
          ]),
        );
        return;
      }

      const appUrl = publicAppUrl();
      if (!appUrl) {
        await ctx.reply("Mini App uchun APP_URL HTTPS manzilini sozlash kerak.");
        return;
      }
      await ctx.reply(
        "A'zolik tasdiqlandi! Omadli Barabanni ochish uchun tugmani bosing.",
        Markup.inlineKeyboard([Markup.button.webApp("OMADLI BARABANNI OCHISH", appUrl.toString())]),
      );
    } catch (error) {
      console.error("[bot] Membership verification failed:", error);
      await ctx.reply("A'zolikni tekshirib bo'lmadi. Botning kanallarda administrator ekanini tekshiring.");
    }
  });

  bot.catch((error) => console.error("[bot] Update failed:", error));
  return bot;
}
