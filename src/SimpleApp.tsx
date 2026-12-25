import { useEffect, useState, type CSSProperties } from "react";

interface Channel {
  id: number;
  title: string;
  username: string;
  invite_url: string;
}

interface MembershipResult {
  ok?: boolean;
  missing?: Channel[];
  error?: string;
}

interface TelegramWebApp {
  initData: string;
  ready(): void;
  expand(): void;
  openTelegramLink?(url: string): void;
  HapticFeedback?: { impactOccurred(style: "light" | "medium" | "heavy"): void };
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

const defaultChannels: Channel[] = [
  { id: 1, title: "Parfumera_Rasmiy", username: "@Parfumera_Rasmiy", invite_url: "https://t.me/Parfumera_Rasmiy" },
  { id: 2, title: "Parfumeralar_uz", username: "@Parfumeralar_uz", invite_url: "https://t.me/Parfumeralar_uz" },
];

const prizes = ["10 000 so'm", "2 000 so'm", "5 000 so'm", "OMAD KELMADI"];

export default function SimpleApp() {
  const [screen, setScreen] = useState<"landing" | "gate" | "wheel">("landing");
  const [channels, setChannels] = useState(defaultChannels);
  const [channelsReady, setChannelsReady] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [checking, setChecking] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState("");
  const [rotation, setRotation] = useState(0);

  useEffect(() => {
    const webApp = window.Telegram?.WebApp;
    webApp?.ready();
    webApp?.expand();

    fetch("/api/channels")
      .then(async (response) => {
        const body = await response.json() as { channels?: Channel[]; ready?: boolean; error?: string };
        if (!response.ok) throw new Error(body.error ?? "Kanallarni yuklab bo'lmadi.");
        if (body.channels) setChannels(body.channels);
        setChannelsReady(body.ready === true);
      })
      .catch((error: unknown) => {
        setMessage(error instanceof Error ? error.message : "Server bilan bog'lanib bo'lmadi.");
      });
  }, []);

  const joinChannel = (channel: Channel) => {
    const webApp = window.Telegram?.WebApp;
    if (webApp?.openTelegramLink) webApp.openTelegramLink(channel.invite_url);
    else window.open(channel.invite_url, "_blank", "noopener,noreferrer");
  };

  const verifyMembership = async () => {
    const initData = window.Telegram?.WebApp?.initData;
    if (!initData) {
      setMessage("A'zolikni tekshirish uchun saytni Telegram bot ichidan oching.");
      return;
    }

    setChecking(true);
    setMessage("");
    try {
      const response = await fetch("/api/membership-check", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Init-Data": initData,
        },
      });
      const body = await response.json() as MembershipResult;
      if (!response.ok) throw new Error(body.error ?? "A'zolik tekshirilmadi.");
      const notJoined = body.missing ?? [];
      setMissing(notJoined.map((channel) => channel.username));
      if (body.ok && notJoined.length === 0) {
        window.Telegram?.WebApp?.HapticFeedback?.impactOccurred("medium");
        setScreen("wheel");
        setMessage("");
      } else {
        setMessage(`A'zo bo'lmagan kanallar: ${notJoined.map((channel) => channel.username).join(", ")}`);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Server bilan bog'lanib bo'lmadi.");
    } finally {
      setChecking(false);
    }
  };

  const spin = () => {
    if (spinning) return;
    setSpinning(true);
    setResult("");
    setRotation((angle) => angle + 1440 + Math.floor(Math.random() * 360));
    window.setTimeout(() => {
      setResult(prizes[Math.floor(Math.random() * prizes.length)]);
      setSpinning(false);
    }, 2100);
  };

  if (screen === "landing") {
    return (
      <main className="landing simple-landing">
        <div className="landing-star">✦ OMAD SHOUGA XUSH KELIBSIZ ✦</div>
        <h1 className="marquee landing-sign">OMADLI<br />BARABAN<small>OMAD SHOU</small></h1>
        <div className="big-wheel" aria-hidden="true">🎡</div>
        <p className="landing-copy">Omadingizni sinab ko'ring!</p>
        <button className="btn btn-red enter-button" onClick={() => { setMessage(""); setScreen("gate"); }}>
          ▶ O'YINGA KIRISH
        </button>
        <p className="sound-note">Davom etish uchun avval kanallarga a'zo bo'ling</p>
      </main>
    );
  }

  if (screen === "gate") {
    return (
      <main className="gate-screen">
        <section className="gate-card">
          <div className="gate-badge" aria-hidden="true">🎡</div>
          <p className="eyebrow">OMAD SHOUGA XUSH KELIBSIZ</p>
          <h1>Xush kelibsiz!</h1>
          <p className="gate-intro">
            Barabanni ochish uchun quyidagi 2 ta kanalga a'zo bo'ling va a'zolikni tekshiring.
          </p>
          {channels.map((channel) => (
            <div className={`channel-row ${missing.includes(channel.username) ? "not-joined" : ""}`} key={channel.username}>
              <span className="channel-icon" aria-hidden="true">📣</span>
              <span className="channel-name">
                <strong>{channel.title}</strong>
                <small>{channel.username}</small>
              </span>
              <button className="join-pill" onClick={() => joinChannel(channel)}>A'ZO BO'LISH</button>
            </div>
          ))}
          {!channelsReady && (
            <p className="inline-error">
              Kerakli 2 ta kanal sozlanmagan. Vercel'dagi REQUIRED_CHANNELS qiymati ikkala kanal username'ini o'z ichiga olishi kerak.
            </p>
          )}
          {message && <p className="inline-error" role="alert">{message}</p>}
          <button
            className="btn btn-gold gate-check"
            onClick={verifyMembership}
            disabled={checking || !channelsReady}
          >
            {checking ? "TEKSHIRILMOQDA..." : "A'zolikni tekshirish"}
          </button>
          <p className="gate-foot">Tekshiruv Telegram orqali amalga oshiriladi. Ma'lumotlar saqlanmaydi.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell simple-game">
      <header className="simple-game-header">
        <span className="profile-pic" aria-hidden="true">🎡</span>
        <span className="profile-details"><strong>OMADLI BARABAN</strong><small>Omad Shou</small></span>
        <button className="icon-btn" aria-label="Bosh sahifa" onClick={() => setScreen("landing")}>⌂</button>
      </header>
      <section className="screen-content">
        <div className="section-head">
          <span className="bonus-pill">BONUS</span>
          <span className="chance-count">IMKONIYAT: <b>∞</b></span>
        </div>
        <div className="sub-pills"><span>Omadingizni sinang</span><span>OMAD SHOU</span></div>
        <div className={`wheel-outer ${spinning ? "is-spinning" : ""}`} style={{ "--spin-deg": `${rotation}deg` } as CSSProperties}>
          <span className="wheel-pointer">▼</span>
          <div className="wheel-disc">
            {prizes.map((prize, index) => <div className={`wheel-sector sector-${index}`} key={prize}><span>{prize}</span></div>)}
          </div>
          <div className="wheel-center">OMAD<b>SHOU</b></div>
        </div>
        {result && <p className="result-pop">{result}</p>}
        <div className="bank-card"><span>BANK</span><strong>Demo rejim</strong></div>
        <button className="btn btn-gold spin-btn" onClick={spin} disabled={spinning}>
          {spinning ? "AYLANMOQDA..." : "AYLANTIRISH"}
        </button>
        <p className="muted center simple-disclaimer">
          Demo o'yin: natijalar faqat ekranda ko'rsatiladi, saqlanmaydi va haqiqiy pul yutug'i/to'lovi hisoblanmaydi.
        </p>
      </section>
    </main>
  );
}
