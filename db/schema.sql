CREATE TABLE IF NOT EXISTS app_users (
  telegram_id BIGINT PRIMARY KEY,
  first_name TEXT NOT NULL DEFAULT '',
  username TEXT,
  photo_url TEXT,
  balance BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0),
  chances INTEGER NOT NULL DEFAULT 1 CHECK (chances >= 0),
  referred_by BIGINT REFERENCES app_users(telegram_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS channels (
  id BIGSERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  invite_url TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rewards (
  id BIGSERIAL PRIMARY KEY,
  label TEXT NOT NULL,
  amount BIGINT NOT NULL DEFAULT 0 CHECK (amount >= 0),
  weight INTEGER NOT NULL DEFAULT 1 CHECK (weight >= 0),
  active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS spins (
  id BIGSERIAL PRIMARY KEY,
  telegram_id BIGINT NOT NULL REFERENCES app_users(telegram_id),
  reward_id BIGINT REFERENCES rewards(id),
  amount BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS quiz_questions (
  id BIGSERIAL PRIMARY KEY,
  prompt TEXT NOT NULL,
  options JSONB NOT NULL,
  correct_index INTEGER NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS quiz_attempts (
  id BIGSERIAL PRIMARY KEY,
  telegram_id BIGINT NOT NULL REFERENCES app_users(telegram_id),
  question_id BIGINT NOT NULL REFERENCES quiz_questions(id),
  answered_correctly BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (telegram_id, question_id)
);

CREATE TABLE IF NOT EXISTS quiz_offers (
  telegram_id BIGINT PRIMARY KEY REFERENCES app_users(telegram_id),
  question_id BIGINT NOT NULL REFERENCES quiz_questions(id),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS group_rewards (
  id BIGSERIAL PRIMARY KEY,
  chat_id BIGINT NOT NULL UNIQUE,
  inviter_id BIGINT NOT NULL REFERENCES app_users(telegram_id),
  member_count INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS referrals (
  id BIGSERIAL PRIMARY KEY,
  inviter_id BIGINT NOT NULL REFERENCES app_users(telegram_id),
  invitee_id BIGINT NOT NULL UNIQUE REFERENCES app_users(telegram_id),
  qualified BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS withdrawals (
  id BIGSERIAL PRIMARY KEY,
  telegram_id BIGINT NOT NULL REFERENCES app_users(telegram_id),
  amount BIGINT NOT NULL CHECK (amount >= 10000),
  method TEXT NOT NULL,
  card_number TEXT NOT NULL,
  card_holder TEXT NOT NULL,
  phone TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'refunded')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS testimonials (
  id BIGSERIAL PRIMARY KEY,
  display_name TEXT NOT NULL,
  method TEXT NOT NULL,
  amount BIGINT NOT NULL CHECK (amount >= 0),
  quote TEXT NOT NULL DEFAULT '',
  approved BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO channels (title, username, invite_url)
VALUES
  ('Parfumera Rasmiy', '@Parfumera_Rasmiy', 'https://t.me/Parfumera_Rasmiy'),
  ('Parfumeralar uz', '@Parfumeralar_uz', 'https://t.me/Parfumeralar_uz')
ON CONFLICT (username) DO NOTHING;

INSERT INTO rewards (label, amount, weight)
SELECT seed.label, seed.amount, seed.weight
FROM (VALUES
  ('10 000 so''m', 10000, 1),
  ('2 000 so''m', 2000, 4),
  ('5 000 so''m', 5000, 2),
  ('OMAD KELMADI', 0, 3)
) AS seed(label, amount, weight)
WHERE NOT EXISTS (SELECT 1 FROM rewards);

INSERT INTO quiz_questions (prompt, options, correct_index)
SELECT 'O''zbekiston poytaxti qaysi shahar?', '["Samarqand","Toshkent","Buxoro","Xiva"]'::jsonb, 1
WHERE NOT EXISTS (SELECT 1 FROM quiz_questions);
