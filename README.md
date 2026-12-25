# Omadli Baraban

Vercel'da ishlaydigan, ma'lumotlar bazasisiz Telegram Mini App. Frontend va kichik serverless API `REQUIRED_CHANNELS` bo'yicha Telegram `getChatMember` orqali a'zolikni tekshiradi. Foydalanuvchi ma'lumoti, balans, natija va spinlar hech qayerda saqlanmaydi.

## Mahalliy ishga tushirish

Node.js 22+ kerak. `.env.example` dan `.env` nusxa oling:

```powershell
Copy-Item .env.example .env
npm install
npm run dev
```

Vite `http://localhost:5173`, vaqtinchalik API esa `http://localhost:3000` da ishlaydi. DATABASE_URL yoki MongoDB kerak emas. Lokal brauzerdan membership tekshiruvi ishlamaydi: tekshiruv uchun Telegram Mini App `initData` talab qilinadi.

`BOT_TOKEN` faqat server muhitida bo'ladi va aynan `@AbubakrTest2026Bot` botiga tegishli bo'lishi kerak. BotFather'da avval chatga yuborilgan token ochilgan bo'lsa, uni revoke qilib yangisini ishlating. Tokenni frontendga, repoga yoki chatga joylamang.

## Kanallar

Ma'lum ikki kanal:

- `@Parfumera_Rasmiy`
- `@Parfumeralar_uz`

Talab bo'yicha jami uchta kanal kerak. Uchinchi kanal username'i hozircha berilmagan: `REQUIRED_CHANNELS` qiymatidagi `@YOUR_THIRD_CHANNEL` o'rniga uchinchi haqiqiy ommaviy kanal username'ini kiriting. `@AbubakrTest2026Bot` bot username'i, kanal emas. Uchala kanalga ham botni administrator qilib qo'ying.

## Vercel deployment

GitHub repository'ni Vercel'ga ulang, Framework `Vite`, Build Command `npm run build`, Output Directory `dist` bo'lsin. Production Environment Variables'ga quyidagilarni kiriting:

```env
APP_URL=https://baraban2027-theta.vercel.app
BOT_TOKEN=<@AbubakrTest2026Bot uchun yangi token>
BOT_USERNAME=AbubakrTest2026Bot
TELEGRAM_WEBHOOK_SECRET=<tasodifiy uzun maxfiy qiymat>
REQUIRED_CHANNELS=@Parfumera_Rasmiy,@Parfumeralar_uz,@uchinchi_kanal
```

Secret yaratish:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Deploy tugagach `https://baraban2027-theta.vercel.app/api/health` ni bir marta oching. U `BOT_TOKEN` to'g'ri botga tegishli ekanini tekshiradi va Telegram webhook'ni `/api/telegram` manziliga o'rnatadi. Webhook sozlanishi uchun `APP_URL` HTTPS bo'lishi, uchinchi kanal haqiqiy username bilan kiritilishi, bot esa har uchala kanalda admin bo'lishi shart.

Botga `/start` yuborilganda obuna bo'lish havolalari va `A'zolikni tekshirish` tugmasi ko'rsatiladi. A'zolik tasdiqlangandan keyingina Mini App tugmasi chiqadi. Sayt ichidagi `O'yinga kirish` tugmasi ham serverda uchala kanalga a'zolikni qayta tekshiradi. Oddiy brauzer tekshiruvdan o'tolmaydi; Mini App'ni botdan oching.

## Tekshiruv

```powershell
npm test
npm run typecheck
npm run build
```
