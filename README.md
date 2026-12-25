# Omadli Baraban вЂ” Omad Shou

Telegram Mini App, Node.js/Express TypeScript API, PostgreSQL va polling Telegram bot. Interfeys o'zbek tilida va mobil Telegram WebApp uchun moslangan.

## Funksiyalar

- Splash, kirish, majburiy kanal a'zoligi, baraban, sovg'a qutisi, bonus savol, takliflar, g'oliblar, balans/yechish va admin ekranlari.
- Har bir serverdagi yutuq amali oldidan faol kanallarga Telegram `getChatMember` orqali a'zolik tekshiruvi.
- Mukofotni server tanlaydi; balans, imkoniyatlar va yechishlar PostgreSQL tranzaksiyalarida yangilanadi.
- Referral bonus faqat yangi foydalanuvchi kanallarga a'zo bo'lgach bir marta beriladi. Guruh/kanal bonusida bot qo'shilgan chat 50+ a'zoli va taklif qilgan foydalanuvchi a'zo ekani tekshiriladi.
- Pul yechish so'rovi kamida 10 000 so'm va 10 ta tasdiqlangan do'st talab qiladi. So'rov summasi balansdan darhol zaxiralanadi; rad etish yoki refund balansga qaytaradi.
- Admin API barcha amallarda Telegram `initData` bilan autentifikatsiya va `ADMIN_TELEGRAM_IDS` ruxsatini talab qiladi.
- Telegram `initData` har bir API so'rovida HMAC-SHA256 va 24 soatlik yaroqlilik chegarasi bilan tekshiriladi.
- To'lov rekvizitlari bazada AES-256-GCM bilan shifrlanadi; kalit yo'qolsa ularni qayta tiklab bo'lmaydi.

## Muhim: bot tokeni va username

BotFather tokeni maxfiy kalit hisoblanadi. Suhbatda yoki boshqa joyda oshkor bo'lgan tokenni BotFather orqali **darhol revoke** qiling va yangi token oling. Tokenni kodga, frontendga yoki repoga qo'ymang; faqat serverdagi `.env`/secret store'dan o'qing.

Bu loyiha `@AbubakrTest2026Bot` uchun sozlangan. BotFather tokeni aynan shu botga tegishli bo'lishi kerak. Suhbat yoki namuna faylida oshkor bo'lgan tokenni BotFather orqali bekor qiling va yangi tokenni faqat mahalliy `.env` faylga kiriting; tokenni chatga yoki repoga yubormang.

Botda `/start` yuborilganda bitta **OMADLI BARABANNI OCHISH** Web App tugmasi chiqadi. Tugma `APP_URL` manzilini ochadi; haqiqiy Telegram ilovasida ishlashi uchun bu manzil internetdan ochiladigan HTTPS domen bo'lishi kerak. `http://localhost:5173` faqat shu kompyuterdagi preview uchun, Telegram telefondan unga kira olmaydi. BotFather'da `/setdomain` orqali shu domenni ham sozlang.

## Mahalliy ishga tushirish

Talab: Node.js 22+ va npm. Birinchi marta `.env` bo'lmasa ham backend development uchun vaqtinchalik `pg-mem` bazasini ishga tushiradi:

```powershell
Copy-Item .env.example .env
npm install
```

`.env.example` ni ko'chirganda lokal demo uchun `DATABASE_URL` bo'sh qolsin. Lokal demo foydalanuvchisi va admin ID'si `8061897663`; demo obuna tekshiruvi ham yoqilgan. Bu rejimda sovrinlar, balans va admin panel faqat vaqtinchalik xotirada bo'ladi va server qayta ishga tushganda o'chadi.

Ma'lumotlarni saqlash uchun lokal PostgreSQL yarating, `.env` da `DATABASE_URL` ni haqiqiy login/parol bilan to'ldiring hamda `PAYOUT_ENCRYPTION_KEY` ni quyidagi buyruqdan oling:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

`REQUIRED_CHANNELS` vergul bilan ajratilgan username'lar bo'ladi. `ALLOW_DEV_AUTH=true` va `DEV_MOCK_SUBSCRIPTIONS=true` faqat mahalliy brauzer preview uchun; production buildda ikkala mock ham o'chadi, haqiqiy Telegram `initData` va bot orqali kanal tekshiruvi talab qilinadi. Lokal PostgreSQL ishlatayotganda botning haqiqiy membership tekshiruvi uchun yangi, maxfiy `BOT_TOKEN` ham kiriting:

```powershell
npm run dev
```

Vite `http://localhost:5173`, backend `http://localhost:3000` manzillarida ishga tushadi. Telegram'dan tashqaridagi browser preview faqat `.env` da `ALLOW_DEV_AUTH=true` bo'lganda maxsus demo foydalanuvchi bilan ishlaydi. Kanal a'zoligini tekshirish uchun baribir bot tokeni va bot admin huquqlari kerak.

Telegram'da Mini App tugmasi ishlashi uchun deploy qilingan HTTPS manzilni `.env` dagi `APP_URL` qiymatiga yozing va serverni qayta ishga tushiring.

```powershell
npm run typecheck
npm test
npm run build
```

## Kanallar: botni admin qilish (majburiy)

Telegram `getChatMember` boshqa foydalanuvchilar uchun ishonchli ishlashi uchun bot **har ikki kanalga admin qilib qo'shilgan bo'lishi shart**.

1. `@Parfumera_Rasmiy` kanalini Telegram'da oching в†’ kanal nomi в†’ **Manage Channel / Boshqarish** в†’ **Administrators / Administratorlar** в†’ **Add Admin**.
2. `@AbubakrTest2026Bot` botini topib tanlang. A'zolikni tekshirish uchun alohida post/delete huquqi kerak emas; admin sifatida qo'shilganini saqlang.
3. Shu amallarni `@Parfumeralar_uz` kanalida ham bajaring.
4. Har bir kanalning ommaviy username'i `.env` dagi `REQUIRED_CHANNELS` bilan aynan mosligini tekshiring.
5. Bot bilan `/start` yuboring, Mini App'ni oching, ikki kanalga a'zo bo'lmagan test akkaunt bilan gate chiqishini va a'zo bo'lgach tekshiruv o'tishini sinang.
6. Telegram Bot API `getChatMember` javobida `creator`, `administrator` yoki `member` statusi kelishi kerak. `chat not found`/`not enough rights` chiqsa, bot username'i yoki admin holatini qayta tekshiring.

Qo'shimcha kanallarni Admin Panel в†’ **Kanallar** orqali qo'shish mumkin. Server `channels` jadvalidagi barcha faol kanallarni gate va mukofot amallarida tekshiradi.

## Admin sozlash

`ADMIN_TELEGRAM_IDS` qiymatiga vergul bilan ajratilgan admin Telegram raqamli ID'larini kiriting, masalan `123456789,987654321`. Username emas, numeric Telegram ID ishlatiladi. Admin foydalanuvchi Mini App'ni o'sha Telegram akkauntidan ochadi. Admin Panel'da kanal, yutuq vazni, quiz savoli, yechish so'rovi va g'olib fikrlari boshqariladi.

Yechish so'rovini **Tasdiqlash** faqat to'lovni qo'lda haqiqatan yuborganingizdan so'ng bosing: tasdiqlangan summalar "JAMI TO'LANGAN" hisobiga kiradi. **Rad etish / qaytarish** va tasdiqlangan so'rovdagi **Refund** bir tranzaksiyada mablag'ni foydalanuvchi balansiga qaytaradi.

## Vercel deployment

Loyiha Vite frontendini `dist`ga quradi va Express API'ni `/api/*` serverless function orqali beradi. Telegram boti Vercel Production'da polling emas, Telegram webhook ishlatadi. Preview deployment'larda bot tokeni va webhook yoqilmaydi.

1. GitHub repository'ni Vercel'ga ulang; Framework Preset `Vite`, Build Command `npm run build`, Output Directory `dist` bo'lsin (`vercel.json` bularni oldindan belgilaydi).
2. Tashqi PostgreSQL yarating. Vercel Production environment'iga quyidagilarni kiriting:

```env
APP_URL=https://baraban2027-theta.vercel.app
DATABASE_URL=<PostgreSQL connection string>
BOT_TOKEN=<@AbubakrTest2026Bot uchun token>
BOT_USERNAME=AbubakrTest2026Bot
TELEGRAM_WEBHOOK_SECRET=<har deployda o'zgarmaydigan maxfiy qiymat>
PAYOUT_ENCRYPTION_KEY=<64 hex belgili maxfiy kalit>
ADMIN_TELEGRAM_IDS=<numeric Telegram ID>
REQUIRED_CHANNELS=@Parfumera_Rasmiy,@Parfumeralar_uz
ALLOW_DEV_AUTH=false
DEV_MOCK_SUBSCRIPTIONS=false
```

`TELEGRAM_WEBHOOK_SECRET` uchun `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` buyrug'ini ishlatib, natijani Vercel Environment Variables'ga kiriting. Hech qaysi token yoki secret'ni GitHub'ga yoki chatga qo'ymang. `APP_URL` Vercel Production domenining `https://` bilan boshlanadigan to'liq manzili bo'lsin.

3. Vercel Production deploy tugagach, `https://baraban2027-theta.vercel.app/api/health` manzilini oching. Bu birinchi serverless chaqiruvda DB schema'ni tayyorlaydi va Telegram webhook'ni `/api/telegram`ga o'rnatadi.
4. BotFather'da `/setdomain` bilan production domenini belgilang. `@AbubakrTest2026Bot`ni `@Parfumera_Rasmiy` va `@Parfumeralar_uz` kanallariga administrator qilib qo'shing. Keyin botga `/start` yuborib Web App tugmasini sinang.
5. Vercel Preview'da webhook ataylab o'chirilgan; Production'dan alohida test bot ishlatmasdan preview deploy'ni Telegram botga ulamang.

Bot `/start`da `REQUIRED_CHANNELS` ro'yxatidagi kanallarga obuna bo'lish va a'zolikni tekshirish tugmalarini ko'rsatadi. Faqat barcha obunalar tasdiqlangach Mini App tugmasi yuboriladi. Uchta kanal talab qilish uchun Vercel Production environment'ida `REQUIRED_CHANNELS`ni uchta haqiqiy kanal username'i bilan vergul orqali yozing; botni har uchalasiga administrator qiling.

## Docker va mustaqil server deployment

`.env` ni serverda yarating (repoga qo'shmang), kamida quyidagilarni kiriting:

```env
APP_URL=https://miniapp.example.uz
BOT_TOKEN=<BotFather'dan olingan yangi token>
BOT_USERNAME=AbubakrTest2026Bot
ADMIN_TELEGRAM_IDS=<numeric Telegram ID>
PAYOUT_ENCRYPTION_KEY=<64 hex belgili maxfiy kalit>
POSTGRES_PASSWORD=<32+ belgili URL-safe tasodifiy parol>
REQUIRED_CHANNELS=@Parfumera_Rasmiy,@Parfumeralar_uz
```

`PAYOUT_ENCRYPTION_KEY` yaratish uchun yuqoridagi Node.js buyrug'idan foydalaning. Kalitni token va DB backup'laridan alohida, maxfiy secret store'da saqlang; uni yo'qotish saqlangan payout rekvizitlarini butunlay yo'qotadi.

Keyin:

```sh
docker compose up --build -d
docker compose logs -f app
```

Compose ilovani faqat `127.0.0.1:3000` ga bind qiladi. Oldiga Caddy/Nginx kabi TLS reverse proxy qo'ying va `APP_URL`ni HTTPS domen qiling. Mustaqil serverda Telegram bot polling rejimida ishlaydi; bitta app replica ishlating. Vercel'da esa yuqoridagi webhook rejimi ishlaydi. Zaxira nusxalarini va PostgreSQL volume'ni monitoring qiling; `DATABASE_URL` va bot tokeniga faqat server muhitidan kirish berilsin.

BotFather'da `/mybots` в†’ bot в†’ **Bot Settings** в†’ **Menu Button** orqali HTTPS `APP_URL` ni Mini App sifatida belgilang. Bot username'i `BOT_USERNAME` bilan mosligini tekshiring.

## API / DB

Schema `db/schema.sql` da; server startida idempotent tarzda yaratiladi va boshlang'ich ikki kanal/yutuq/savol kiritiladi. Muhim endpointlar:

- `GET /api/bootstrap`, `POST /api/subscription/check`
- `POST /api/spin`, `POST /api/box/open`, `GET /api/question`, `POST /api/question/:id/answer`
- `GET /api/referrals`, `GET /api/winners`, `POST /api/withdrawals`
- `GET /api/withdrawals/history`
- `/api/admin/*` вЂ” kanal, yutuq, savol, withdrawal va testimonial boshqaruvi.

Har bir API so'rovida `X-Telegram-Init-Data` headeri talab qilinadi (`/api/health` dan tashqari). Frontend'da bot token yo'q. Demo rejimi faqat development'da `ALLOW_DEV_AUTH=true` bo'lganda yoqiladi.
