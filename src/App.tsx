import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData: string;
        ready: () => void;
        expand: () => void;
        openTelegramLink: (url: string) => void;
        HapticFeedback?: { impactOccurred: (style: "light" | "medium" | "heavy") => void };
        colorScheme?: string;
      };
    };
  }
}

type Channel = { id: number; title: string; username: string; invite_url: string };
type User = { telegram_id: string | number; first_name: string; username?: string; photo_url?: string | null; balance: number | string; chances: number; isAdmin: boolean };
type Bootstrap = { user: User; botUsername: string; channels: Channel[]; rewards: Array<{ label: string; amount: number }>; missing: Channel[]; membershipError: string | null };
type Question = { id: number; prompt: string; options: string[] };
type Reward = { label: string; amount: number; index?: number };
type Screen = "gate" | "wheel" | "gift" | "bonus" | "friends" | "winners" | "balance" | "admin";

const FALLBACK_CHANNELS: Channel[] = [
  { id: 1, title: "Parfumera Rasmiy", username: "@Parfumera_Rasmiy", invite_url: "https://t.me/Parfumera_Rasmiy" },
  { id: 2, title: "Parfumeralar uz", username: "@Parfumeralar_uz", invite_url: "https://t.me/Parfumeralar_uz" },
];
const PAYOUT_METHODS = ["Uzcard", "Humo", "Visa", "Mastercard", "Click", "Payme", "Paynet", "Naqd pul"];

async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const tgInitData = window.Telegram?.WebApp?.initData;
  const devInitData = import.meta.env.DEV ? "local-dev-user" : "";
  if (!tgInitData && !devInitData) throw new Error("Ilovani Telegram ichidan qayta oching.");
  const response = await fetch(url, {
    ...init,
    headers: {
      "content-type": "application/json",
      "x-telegram-init-data": tgInitData || devInitData,
      ...init.headers,
    },
  });
  const body = await response.json().catch(() => ({})) as T & { error?: string; missing?: Channel[] };
  if (!response.ok) {
    const error = new Error(body.error ?? "Server bilan bog'lanib bo'lmadi.") as Error & { missing?: Channel[] };
    error.missing = body.missing;
    throw error;
  }
  return body;
}

function money(value: number | string): string {
  return `${Number(value || 0).toLocaleString("uz-UZ")} so'm`;
}

function playEffect(won: boolean): void {
  if (!window.AudioContext) return;
  const audio = new window.AudioContext();
  const notes = won ? [523.25, 659.25, 783.99] : [330, 261.63];
  notes.forEach((frequency, index) => {
    const oscillator = audio.createOscillator();
    const volume = audio.createGain();
    const start = audio.currentTime + index * 0.12;
    oscillator.type = "triangle";
    oscillator.frequency.value = frequency;
    volume.gain.setValueAtTime(0.0001, start);
    volume.gain.exponentialRampToValueAtTime(0.045, start + 0.025);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
    oscillator.connect(volume);
    volume.connect(audio.destination);
    oscillator.start(start);
    oscillator.stop(start + 0.17);
  });
  window.setTimeout(() => { void audio.close(); }, 650);
}

function App() {
  const [splash, setSplash] = useState(true);
  const [screen, setScreen] = useState<Screen>("wheel");
  const [data, setData] = useState<Bootstrap | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [soundOn, setSoundOn] = useState(false);
  const [spinResult, setSpinResult] = useState<Reward | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [spinTarget, setSpinTarget] = useState(2160);
  const [turn, setTurn] = useState(1);
  const [boxReward, setBoxReward] = useState<Reward | null>(null);
  const [referrals, setReferrals] = useState({ total: 0, qualified: 0 });
  const [winners, setWinners] = useState<{ total: string; winners: Array<{ display_name: string; method: string; amount: number; quote: string; created_at: string }> } | null>(null);
  const [history, setHistory] = useState<Array<{ id: number; amount: number; method: string; status: string; created_at: string }>>([]);
  const [question, setQuestion] = useState<Question | null>(null);
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizAnswer, setQuizAnswer] = useState<number | null>(null);
  const [quizMessage, setQuizMessage] = useState("");
  const [seconds, setSeconds] = useState(15);
  const [adminData, setAdminData] = useState<Record<string, unknown> | null>(null);
  const [showGroupSheet, setShowGroupSheet] = useState(false);
  const [amount, setAmount] = useState("");
  const [withdrawMethod, setWithdrawMethod] = useState("Uzcard");
  const [cardNumber, setCardNumber] = useState("");
  const [cardHolder, setCardHolder] = useState("");
  const [phone, setPhone] = useState("+998");
  const [slider, setSlider] = useState(0);
  const toastTimer = useRef<number | undefined>(undefined);

  const channels = data?.channels?.length ? data.channels : FALLBACK_CHANNELS;
  const balance = Number(data?.user?.balance ?? 0);
  const chances = Number(data?.user?.chances ?? 0);

  useEffect(() => {
    window.Telegram?.WebApp?.ready();
    window.Telegram?.WebApp?.expand();
    const timer = window.setTimeout(() => setSplash(false), 1700);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!soundOn) return;
    if (!window.AudioContext) return;
    const audio = new window.AudioContext();
    void audio.resume();
    const melody: Array<number | null> = [
      659.25, null, 783.99, 987.77, 880, null, 783.99, null,
      659.25, 587.33, 659.25, null, 783.99, 880, 987.77, null,
    ];
    const bass = [164.81, 146.83, 130.81, 146.83];
    let step = 0;
    const playTone = (
      frequency: number,
      start: number,
      duration: number,
      wave: OscillatorType,
      loudness: number,
    ) => {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = wave;
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(loudness, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(audio.destination);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.02);
    };
    const tick = () => {
      const now = audio.currentTime + 0.015;
      const note = melody[step];
      if (note) playTone(note, now, 0.19, "triangle", 0.035);
      if (step % 4 === 0) {
        playTone(bass[Math.floor(step / 4) % bass.length], now, 0.31, "sine", 0.055);
        playTone(100, now, 0.14, "sine", 0.045);
      }
      if (step % 8 === 4) playTone(1318.5, now, 0.055, "square", 0.009);
      step = (step + 1) % melody.length;
    };
    tick();
    const timer = window.setInterval(() => {
      tick();
    }, 150);
    return () => {
      window.clearInterval(timer);
      void audio.close();
    };
  }, [soundOn]);

  useEffect(() => {
    if (!quizOpen || seconds <= 0) return;
    const timer = window.setTimeout(() => setSeconds((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [quizOpen, seconds]);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 3200);
  }, []);

  const loadBootstrap = useCallback(async () => {
    const result = await api<Bootstrap>("/api/bootstrap");
    setData(result);
    return result;
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const result = await loadBootstrap();
      if (result.missing.length) setScreen("gate");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Server xatosi");
    }
  }, [loadBootstrap, notify]);

  const enterGame = async () => {
    setBusy(true);
    try {
      const result = await loadBootstrap();
      if (result.membershipError) notify(result.membershipError);
      setScreen(result.missing.length ? "gate" : "wheel");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Server xatosi");
    } finally {
      setBusy(false);
    }
  };

  const openTelegram = (url: string) => {
    const webApp = window.Telegram?.WebApp;
    if (webApp) webApp.openTelegramLink(url);
    else if (import.meta.env.DEV) window.open(url, "_blank", "noopener,noreferrer");
  };

  const checkMembership = async () => {
    setBusy(true);
    try {
      const result = await api<{ ok: boolean; missing: Channel[] }>("/api/subscription/check", { method: "POST" });
      setData((current) => current ? { ...current, missing: result.missing } : current);
      if (!result.ok) {
        notify(`Avval ${result.missing.map((channel) => channel.username).join(", ")} kanaliga a'zo bo'ling.`);
      } else {
        const refreshed = await loadBootstrap();
        if (refreshed.membershipError || refreshed.missing.length) {
          setScreen("gate");
          notify(refreshed.membershipError ?? "A'zolik tekshiruvini qayta urinib ko'ring.");
        } else {
          setScreen("wheel");
          notify("A'zolik tasdiqlandi. Omad yor bo'lsin!");
        }
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : "Tekshirishda server xatosi.");
    } finally {
      setBusy(false);
    }
  };

  const spin = async () => {
    if (spinning || busy) return;
    setBusy(true);
    setSpinResult(null);
    try {
      const result = await api<{ reward: Reward; user: { balance: number; chances: number } }>("/api/spin", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setSpinTarget(2160 + 270 - ((result.reward.index ?? 0) % 4) * 90);
      setSpinning(true);
      window.Telegram?.WebApp?.HapticFeedback?.impactOccurred("medium");
      setSpinResult(result.reward);
      setData((current) => current ? { ...current, user: { ...current.user, ...result.user } } : current);
      setTurn((value) => value >= 4 ? 1 : value + 1);
      if (soundOn) playEffect(result.reward.amount > 0);
      if (result.reward.amount > 0) notify(`Tabriklaymiz! ${money(result.reward.amount)} yutdingiz!`);
      else notify("Bu safar omad kelmadi. Keyingi aylanishda omad!");
      window.setTimeout(() => setSpinning(false), 2300);
    } catch (error) {
      const failure = error as Error & { missing?: Channel[] };
      if (failure.missing) {
        setData((current) => current ? { ...current, missing: failure.missing! } : current);
        setScreen("gate");
      }
      notify(error instanceof Error ? error.message : "Server xatosi");
    } finally {
      setBusy(false);
    }
  };

  const openBox = async (box: number) => {
    setBusy(true);
    setBoxReward(null);
    try {
      const result = await api<{ reward: Reward; user: { balance: number; chances: number } }>("/api/box/open", {
        method: "POST",
        body: JSON.stringify({ box }),
      });
      setBoxReward(result.reward);
      setData((current) => current ? { ...current, user: { ...current.user, ...result.user } } : current);
      if (soundOn) playEffect(result.reward.amount > 0);
    } catch (error) {
      const failure = error as Error & { missing?: Channel[] };
      if (failure.missing) {
        setData((current) => current ? { ...current, missing: failure.missing! } : current);
        setScreen("gate");
      }
      notify(error instanceof Error ? error.message : "Server xatosi");
    } finally {
      setBusy(false);
    }
  };

  const loadQuestion = async () => {
    setBusy(true);
    setQuizAnswer(null);
    setQuizMessage("");
    try {
      const result = await api<{ question: Question | null }>("/api/question");
      setQuestion(result.question);
      setQuizOpen(true);
      setSeconds(15);
      if (!result.question) setQuizMessage("Hozircha yangi savol yo'q. Keyinroq qayta urinib ko'ring.");
    } catch (error) {
      setQuizMessage(error instanceof Error ? `Server xatosi: ${error.message}` : "Server xatosi.");
      notify("Server xatosi");
    } finally {
      setBusy(false);
    }
  };

  const answerQuestion = async (answer: number) => {
    if (!question || quizAnswer !== null || seconds <= 0) return;
    setQuizAnswer(answer);
    try {
      const result = await api<{ correct: boolean; alreadyAnswered: boolean; user: { balance: number; chances: number } }>(
        `/api/question/${question.id}/answer`,
        { method: "POST", body: JSON.stringify({ answer }) },
      );
      setData((current) => current ? { ...current, user: { ...current.user, ...result.user } } : current);
      if (soundOn && result.correct) playEffect(true);
      setQuizMessage(result.alreadyAnswered ? "Bu savolga oldin javob berilgansiz." : result.correct ? "To'g'ri! +1 imkoniyat hisobingizga qo'shildi." : "Bu safar topolmadingiz. Keyingi savolda omad!");
    } catch (error) {
      setQuizMessage(`Server xatosi: ${error instanceof Error ? error.message : "qayta urinib ko'ring."}`);
    }
  };

  const loadFriends = async () => {
    try {
      setReferrals(await api("/api/referrals"));
    } catch (error) {
      notify(error instanceof Error ? error.message : "Server xatosi");
    }
  };

  const loadWinners = async () => {
    try {
      setWinners(await api("/api/winners"));
    } catch (error) {
      notify(error instanceof Error ? error.message : "Server xatosi");
    }
  };

  const loadHistory = async () => {
    try {
      const result = await api<{ withdrawals: typeof history }>("/api/withdrawals/history");
      setHistory(result.withdrawals);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Server xatosi");
    }
  };

  const loadAdmin = async () => {
    try {
      setAdminData(await api("/api/admin/overview"));
    } catch (error) {
      notify(error instanceof Error ? error.message : "Admin bo'limiga kirib bo'lmadi.");
    }
  };

  const navigate = (next: Screen) => {
    if (next === "friends") void loadFriends();
    if (next === "winners") void loadWinners();
    if (next === "balance") { void loadHistory(); void loadFriends(); }
    if (next === "admin") void loadAdmin();
    setScreen(next);
  };

  const applyWithdrawal = async () => {
    const requested = Number(amount);
    if (!Number.isFinite(requested) || requested < 10000) {
      notify("Minimal yechish summasi — 10 000 so'm.");
      return;
    }
    if (slider < 100) {
      notify("So'rovni yuborish uchun surib tasdiqlang.");
      return;
    }
    setBusy(true);
    try {
      await api("/api/withdrawals", {
        method: "POST",
        body: JSON.stringify({ amount: requested, method: withdrawMethod, cardNumber, cardHolder, phone }),
      });
      notify("So'rov yuborildi. Admin tekshiruvidan so'ng javob beriladi.");
      setAmount("");
      setCardNumber("");
      setCardHolder("");
      setSlider(0);
      await refreshUser();
      await loadHistory();
    } catch (error) {
      notify(error instanceof Error ? error.message : "So'rov yuborilmadi.");
    } finally {
      setBusy(false);
    }
  };

  const shareUrl = useMemo(() => {
    const id = data?.user?.telegram_id ?? "";
    const username = (data?.botUsername ?? "AbubakrTest2026Bot").replace(/^@/, "");
    return `https://t.me/${username}?start=ref_${id}`;
  }, [data?.botUsername, data?.user?.telegram_id]);

  const spinLabels = data?.rewards?.length ? data.rewards.map((reward) => reward.label) : ["10 000 so'm", "2 000 so'm", "5 000 so'm", "OMAD KELMADI"];

  if (splash) {
    return <main className="splash">
      <div className="splash-glow" />
      <div className="marquee"><span>✦</span> OMADLI BARABAN <span>✦</span><small>OMAD SHOU</small></div>
      <div className="wheel-mark">🎡</div>
      <p className="gold-text">Deyarli tayyor! <b>84%</b></p>
      <div className="progress"><i style={{ width: "84%" }} /></div>
      <p className="muted">♪ Musiqa yuklanmoqda... 58%</p>
      <button className="sound-toggle" onClick={() => setSoundOn((on) => !on)}>{soundOn ? "🔊 Ovoz yoqilgan" : "🔇 Ovoz o'chiq"}</button>
    </main>;
  }

  if (!data && screen !== "gate") {
    return <main className="landing">
      <div className="landing-star">✦ OMAD SHOU ✦</div>
      <div className="marquee landing-sign"><span>✦</span> OMADLI<br />BARABAN <span>✦</span></div>
      <div className="big-wheel">🎡</div>
      <p className="landing-copy">Har bir aylanishda yangi imkoniyat!</p>
      <button className="btn btn-red enter-button" disabled={busy} onClick={() => void enterGame()}>▶ O'YINGA KIRISH</button>
      <p className="sound-note">O'yin musiqa bilan — ovozni yoqing 🔊</p>
      <button className="landing-sound" aria-label="Musiqani yoqish" onClick={() => setSoundOn((on) => !on)}>{soundOn ? "♪" : "♫"}</button>
    </main>;
  }

  if (screen === "gate" || !data) {
    const missing = data?.missing ?? channels;
    return <main className="gate-screen">
      <section className="gate-card">
        <div className="gate-badge">🎡</div>
        <p className="eyebrow">OMAD SHOU</p>
        <h1>Xush kelibsiz!</h1>
        <p className="gate-intro">O'yinni davom ettirish va sovg'alarni yutib olish uchun rasmiy kanallarimizga a'zo bo'ling.</p>
        {channels.map((channel) => {
          const joined = data && !missing.some((item) => item.username.toLowerCase() === channel.username.toLowerCase());
          return <div className={`channel-row ${joined ? "joined" : ""}`} key={channel.username}>
            <div className="channel-icon">📣</div>
            <div className="channel-name"><strong>{channel.title}</strong><small>{channel.username}</small></div>
            {joined ? <span className="joined-check">✓</span> : <button className="join-pill" onClick={() => openTelegram(channel.invite_url)}>A'ZO BO'LISH</button>}
          </div>;
        })}
        {data?.membershipError && <p className="inline-error">{data.membershipError}</p>}
        <button className="btn btn-gold gate-check" onClick={() => data ? void checkMembership() : void enterGame()} disabled={busy}>
          {busy ? "TEKSHIRILMOQDA..." : "A'zolikni tekshirish"}
        </button>
        <p className="gate-foot">Har ikki kanalga a'zo bo'lgach tekshiring</p>
      </section>
    </main>;
  }

  return <div className="app-shell">
    <header className="topbar">
      <div className="profile-pic">{data.user.photo_url ? <img src={data.user.photo_url} alt="" /> : <span>{data.user.first_name.slice(0, 1).toUpperCase()}</span>}</div>
      <div className="profile-details"><strong>{data.user.first_name}</strong><small>Balans: <b>{money(balance)}</b></small></div>
      <button className="icon-btn bell" aria-label="Bildirishnomalar" onClick={() => notify("Hozircha yangi xabar yo'q.")}>🔔<i /></button>
      {data.user.isAdmin && <button className="admin-shortcut" onClick={() => navigate("admin")}>⚙</button>}
    </header>

    <main className="screen-content" key={screen}>
      {screen === "wheel" && <section className="wheel-screen">
        <div className="section-head"><div className="bonus-pill">BONUS ✦</div><span className="chance-count">IMKONIYAT: <b>{chances} ta</b></span></div>
        <div className="sub-pills"><span>🎟 {chances} ta imkoniyat</span><button onClick={() => navigate("friends")}>👥 Har bir do'st — +1</button></div>
        <div className={`wheel-outer ${spinning ? "is-spinning" : ""}`} style={{ "--spin-deg": `${spinTarget}deg` } as CSSProperties & { "--spin-deg": string }}>
          <div className="wheel-pointer">▼</div>
          <div className="wheel-disc">
            {spinLabels.slice(0, 4).map((label, index) => <div className={`wheel-sector sector-${index}`} key={`${label}-${index}`}><span>{label}</span></div>)}
            <div className="wheel-center">OMAD<br /><b>SHOU</b></div>
          </div>
        </div>
        <div className="stepper">{["1", "2", "3", "FINAL"].map((step, index) => <div className={index + 1 === turn ? "active" : index + 1 < turn ? "done" : ""} key={step}><span>{index < 3 ? step : "★"}</span><small>{step === "FINAL" ? "FINAL" : "BOSQICH"}</small></div>)}</div>
        <div className="bank-card"><span>🏦 BANK</span><strong>{money(balance)}</strong></div>
        {spinResult && <div className={`result-pop ${spinResult.amount ? "" : "miss"}`}>{spinResult.amount ? `🎉 ${spinResult.label} yutdingiz!` : "Yana bir bor urinib ko'ring!"}</div>}
        <button className="btn btn-gold spin-btn" onClick={() => void spin()} disabled={busy || spinning || chances < 1}>{spinning ? "BARABAN AYLANMOQDA..." : "AYLANTIRISH"}</button>
        <div className="wheel-actions"><button className="btn btn-outline" onClick={() => navigate("gift")}>🎁 SOVG'A QUTISI</button><button className="btn btn-outline" onClick={() => navigate("bonus")}>✨ BONUS SAVOL</button></div>
        <button className="text-link" onClick={() => navigate("friends")}>Imkoniyat olish <span>↗</span></button>
      </section>}

      {screen === "gift" && <section className="page-section">
        <PageTitle eyebrow="OMAD SHOU" title="SOVG'A QUTISI" subtitle="Uchta qutidan birini tanlang" />
        <div className="gift-row">{["red", "purple", "green"].map((color, index) => <button disabled={busy || !!boxReward} className={`gift-box ${color}`} key={color} onClick={() => void openBox(index)}><span className="box-glow">✦</span><span className="box-lid" /><span className="box-ribbon" /><span className="box-emoji">🎁</span></button>)}</div>
        {boxReward && <div className="reward-card"><span>✨ SIZNING SOVG'ANGIZ</span><strong>{boxReward.label}</strong><small>{boxReward.amount ? money(boxReward.amount) : "Keyingi safar omad!"}</small></div>}
        {!boxReward && <p className="muted center">Tanlovingiz server tomonidan tasdiqlanadi. Har bir quti bitta imkoniyat sarflaydi.</p>}
        <button className="btn btn-outline full" onClick={() => navigate("wheel")}>← Barabanga qaytish</button>
      </section>}

      {screen === "bonus" && <section className="page-section bonus-page">
        <PageTitle eyebrow="AQLNI SINAB KO'RING" title="BONUS SAVOL" subtitle="To'g'ri javob bering va +1 imkoniyat oling" />
        <div className="owl-wrap"><div className="owl">🦉</div><span className="plus-badge">+1</span></div>
        <div className="timer-ring">{String(seconds).padStart(2, "0")}<small>SONIYA</small></div>
        {quizMessage && <div className="server-banner">{quizMessage}</div>}
        <button className="btn btn-gold full" onClick={() => void loadQuestion()} disabled={busy}>SAVOLNI OCHISH <span>✦</span></button>
        <p className="muted center">Savolga 15 soniya ichida javob bering.</p>
        {quizOpen && <div className="modal-backdrop" onClick={() => setQuizOpen(false)}>
          <section className="quiz-modal" onClick={(event) => event.stopPropagation()}>
            <button className="modal-close" onClick={() => setQuizOpen(false)}>×</button>
            <span className="eyebrow">BONUS SAVOL · {seconds}s</span>
            <h2>{question?.prompt ?? "Savol yuklanmoqda..."}</h2>
            {question?.options.map((option, index) => <button className={`option-btn ${quizAnswer === index ? "selected" : ""}`} key={`${question.id}-${option}`} onClick={() => void answerQuestion(index)} disabled={quizAnswer !== null || seconds === 0}>{String.fromCharCode(65 + index)}. {option}</button>)}
            {quizMessage && <p className="quiz-message">{quizMessage}</p>}
          </section>
        </div>}
      </section>}

      {screen === "friends" && <section className="page-section">
        <PageTitle eyebrow="BIRGA OMADLIROQ" title="DO'STLAR" subtitle="Do'stingizni taklif qiling — +1 imkoniyat oling" />
        <div className="referral-hero"><div className="friend-illustration">👫</div><strong>{referrals.qualified} <small>/ 10</small></strong><span>taklif qilingan do'stlar</span><div className="progress referral-progress"><i style={{ width: `${Math.min(referrals.qualified * 10, 100)}%` }} /></div><small>Yechib olish uchun 10 ta faol do'st kerak</small></div>
        <div className="bonus-card"><span className="star-circle">★</span><span><b>+1 imkoniyat</b><small>Har bir qo'shilgan do'stingiz uchun</small></span><b className="gold-text">✦</b></div>
        <button className="btn btn-gold full" onClick={() => openTelegram(`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent("Omad Shou'ga qo'shiling va sovg'alar yuting!")}`)}>DO'STLARNI TAKLIF QILISH <span>↗</span></button>
        <button className="btn btn-outline full" onClick={() => setShowGroupSheet(true)}>GURUH / KANALGA QO'SHISH +1</button>
        <div className="list-heading">QO'SHILGANLAR <span>{referrals.total}</span></div>
        {referrals.total === 0 ? <div className="empty-state">👥<p>Hali do'stlar qo'shilmagan</p><small>Taklif havolangizni do'stlaringizga yuboring.</small></div> : <div className="friend-row"><span>👤</span><b>Faol takliflar</b><small>{referrals.qualified} tasdiqlangan</small></div>}
      </section>}

      {screen === "winners" && <section className="page-section">
        <PageTitle eyebrow="OMAD SHOU" title="G'OLIBLAR FIKRI" subtitle="Omadli ishtirokchilarimizdan" />
        <div className="paid-total"><small>JAMI TO'LANGAN</small><strong>{money(winners?.total ?? 0)}</strong><span>✦ ✦ ✦</span></div>
        {winners?.winners.length ? winners.winners.map((winner, index) => <article className="winner-card" key={`${winner.display_name}-${index}`}>
          <div className="winner-top"><span className="winner-avatar">🏆</span><div><b>{winner.display_name}</b><small>{new Date(winner.created_at).toLocaleDateString("uz-UZ")}</small></div><strong>{money(winner.amount)}</strong></div>
          <p>“{winner.quote || "Omad Shou jamoasiga rahmat!"}”</p>
          <div className="verified">✓ To'lov tasdiqlangan <span>{winner.method}</span></div>
        </article>) : <div className="empty-state">🏆<p>Hali tasdiqlangan natijalar yo'q</p><small>Yangi g'oliblar shu yerda e'lon qilinadi.</small></div>}
      </section>}

      {screen === "balance" && <section className="page-section">
        <PageTitle eyebrow="HISOBINGIZ" title="BALANS" subtitle="Yutuqlaringiz va pul yechish" />
        <div className="balance-card"><div><small>JAMI BALANS</small><strong>{money(balance)}</strong></div><div className="balance-coin">✦</div><button onClick={() => navigate("friends")}>Do'stlar: {referrals.qualified} / 9 <b>Taklif +</b></button></div>
        <div className="list-heading">PULNI YECHIB OLISH <span>MIN. 10 000 so'm</span></div>
        <div className="percentage-row">{[25, 50, 100].map((percent) => <button key={percent} className="percent-btn" onClick={() => setAmount(String(Math.floor(balance * percent / 100)))}>{percent === 100 ? "Hammasi" : `${percent}%`}</button>)}</div>
        <label className="field-label">Yechiladigan summa</label><input className="field" type="number" min="10000" max={balance} value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="Summani kiriting" />
        <label className="field-label">To'lov usuli</label><select className="field" value={withdrawMethod} onChange={(event) => setWithdrawMethod(event.target.value)}>{PAYOUT_METHODS.map((method) => <option key={method}>{method}</option>)}</select>
        <label className="field-label">Karta raqami / hisob</label><input className="field" value={cardNumber} onChange={(event) => setCardNumber(event.target.value)} placeholder="8600 0000 0000 0000" />
        <label className="field-label">Karta egasi</label><input className="field" value={cardHolder} onChange={(event) => setCardHolder(event.target.value)} placeholder="Ism Familiya" />
        <label className="field-label">Telefon raqami</label><input className="field" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+998901234567" />
        <p className="min-note">🔒 Minimal summa — 10 000 so'm. So'rov admin tomonidan ko'rib chiqiladi.</p>
        <label className="slider-label">Surib so'rov yuboring</label><input className="submit-slider" type="range" min="0" max="100" value={slider} onChange={(event) => setSlider(Number(event.target.value))} aria-label="So'rovni yuborish uchun suring" />
        <button className="btn btn-gold full" onClick={() => void applyWithdrawal()} disabled={busy}>{slider === 100 ? "SO'ROVNI YUBORISH ✓" : "SURIB SO'ROV YUBORING →"}</button>
        <div className="list-heading history-heading">TARIX <span>{history.length}</span></div>
        {history.length ? history.map((entry) => <div className="history-row" key={entry.id}><span>{entry.method}</span><b>{money(entry.amount)}</b><small>{entry.status === "pending" ? "Kutilmoqda" : entry.status}</small></div>) : <p className="muted">Hozircha so'rovlar tarixi yo'q.</p>}
      </section>}

      {screen === "admin" && data.user.isAdmin && <AdminPanel data={adminData} reload={() => void loadAdmin()} notify={notify} />}
      {screen === "admin" && !data.user.isAdmin && <section className="page-section"><PageTitle title="Kirish taqiqlangan" subtitle="Bu bo'lim faqat administratorlar uchun." /></section>}
    </main>

    <nav className="bottom-nav">
      <NavButton icon="🏆" title="Natijalar" active={screen === "winners"} onClick={() => navigate("winners")} />
      <NavButton icon="👥" title="Do'stlar" active={screen === "friends"} onClick={() => navigate("friends")} />
      <button className={`nav-item nav-center ${screen === "wheel" ? "active" : ""}`} onClick={() => navigate("wheel")}><span>🎡</span><small>Baraban</small></button>
      <NavButton icon="✨" title="Bonus" active={screen === "bonus"} onClick={() => navigate("bonus")} />
      <NavButton icon="💰" title="Balans" active={screen === "balance"} onClick={() => navigate("balance")} />
    </nav>

    {showGroupSheet && <GroupSheet userId={String(data.user.telegram_id)} username={data.botUsername} close={() => setShowGroupSheet(false)} openTelegram={openTelegram} />}
    {toast && <div className="toast" role="status">{toast}</div>}
  </div>;
}

function PageTitle({ eyebrow, title, subtitle }: { eyebrow?: string; title: string; subtitle?: string }) {
  return <div className="page-title">{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>;
}

function NavButton({ icon, title, active, onClick }: { icon: string; title: string; active: boolean; onClick: () => void }) {
  return <button className={`nav-item ${active ? "active" : ""}`} onClick={onClick}><span>{icon}</span><small>{title}</small></button>;
}

function GroupSheet({ userId, username, close, openTelegram }: { userId: string; username: string; close: () => void; openTelegram: (url: string) => void }) {
  return <div className="modal-backdrop sheet-backdrop" onClick={close}>
    <section className="group-sheet" onClick={(event) => event.stopPropagation()}>
      <div className="sheet-handle" /><button className="modal-close" onClick={close}>×</button>
      <div className="sheet-star">★</div><h2>+1 imkoniyat</h2><p>Botni 50+ a'zoli guruh yoki kanalga qo'shing. Imkoniyat a'zolik tekshirilgach beriladi.</p>
      <button className="btn btn-gold full" onClick={() => openTelegram(`https://t.me/${username}?startgroup=ref_${userId}`)}>👥 Guruhga qo'shish</button>
      <button className="btn btn-outline full" onClick={() => openTelegram(`https://t.me/${username}?startchannel=ref_${userId}`)}>📣 Kanalga qo'shish</button>
      <small>Bir guruh/kanal uchun faqat bir marta. Bot guruhda admin bo'lishi kerak.</small>
    </section>
  </div>;
}

type AdminPayload = {
  userCount: number;
  channels: Array<{ id: number; title: string; username: string; invite_url: string; enabled: boolean }>;
  rewards: Array<{ id: number; label: string; amount: number; weight: number; active: boolean }>;
  questions: Array<{ id: number; prompt: string; options: string[]; active: boolean }>;
  withdrawals: Array<{ id: number; first_name: string; amount: number; method: string; card_number: string; status: string; phone: string }>;
  testimonials: Array<{ id: number; display_name: string; method: string; amount: number; approved: boolean }>;
};

function AdminPanel({ data, reload, notify }: { data: Record<string, unknown> | null; reload: () => void; notify: (message: string) => void }) {
  const [tab, setTab] = useState("withdrawals");
  const [channelTitle, setChannelTitle] = useState("");
  const [channelUsername, setChannelUsername] = useState("");
  const [channelUrl, setChannelUrl] = useState("");
  const payload = data as AdminPayload | null;
  const submit = async (path: string, method: string, body?: unknown) => {
    try {
      await api(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
      notify("O'zgarish saqlandi.");
      reload();
    } catch (error) {
      notify(error instanceof Error ? error.message : "Saqlashda xatolik.");
    }
  };
  return <section className="page-section admin-page">
    <PageTitle eyebrow="BOSHQARUV" title="ADMIN PANEL" subtitle={`Foydalanuvchilar: ${payload?.userCount ?? "..."}`} />
    <div className="admin-tabs">{["withdrawals", "channels", "rewards", "questions", "testimonials"].map((name) => <button className={tab === name ? "selected" : ""} key={name} onClick={() => setTab(name)}>{({ withdrawals: "So'rovlar", channels: "Kanallar", rewards: "Yutuqlar", questions: "Savollar", testimonials: "Fikrlar" } as Record<string, string>)[name]}</button>)}</div>
    {!payload && <div className="loading-inline">Ma'lumotlar yuklanmoqda…</div>}
    {payload && tab === "withdrawals" && payload.withdrawals.map((item) => <div className="admin-card" key={item.id}><b>#{item.id} · {item.first_name} · {money(item.amount)}</b><small>{item.method} · {item.card_number} · {item.phone} · {item.status}</small><div className="admin-actions"><button onClick={() => void submit(`/api/admin/withdrawals/${item.id}/approve`, "POST")}>Tasdiqlash</button><button onClick={() => void submit(`/api/admin/withdrawals/${item.id}/reject`, "POST")}>Rad etish / qaytarish</button>{item.status === "approved" && <button onClick={() => void submit(`/api/admin/withdrawals/${item.id}/refund`, "POST")}>Refund</button>}</div></div>)}
    {payload && tab === "channels" && <><div className="admin-form"><input className="field" value={channelTitle} onChange={(event) => setChannelTitle(event.target.value)} placeholder="Kanal nomi" /><input className="field" value={channelUsername} onChange={(event) => setChannelUsername(event.target.value)} placeholder="@username" /><input className="field" value={channelUrl} onChange={(event) => setChannelUrl(event.target.value)} placeholder="https://t.me/..." /><button className="btn btn-gold full" onClick={() => void submit("/api/admin/channels", "POST", { title: channelTitle, username: channelUsername, inviteUrl: channelUrl })}>Kanal qo'shish</button></div>{payload.channels.map((channel) => <div className="admin-card" key={channel.id}><b>{channel.title} · {channel.username}</b><button onClick={() => void submit(`/api/admin/channels/${channel.id}`, "PUT", { enabled: !channel.enabled })}>{channel.enabled ? "O'chirish" : "Yoqish"}</button></div>)}</>}
    {payload && tab === "rewards" && payload.rewards.map((reward) => <div className="admin-card" key={reward.id}><b>{reward.label}</b><small>{money(reward.amount)} · vazn {reward.weight}</small><button onClick={() => {
      const nextWeight = window.prompt("Yangi vazn (0 — o'chirish):", String(reward.weight));
      if (nextWeight === null) return;
      const weight = Number(nextWeight);
      if (!Number.isInteger(weight) || weight < 0) { notify("Vazn 0 yoki undan katta butun son bo'lishi kerak."); return; }
      void submit(`/api/admin/rewards/${reward.id}`, "PUT", { ...reward, amount: Number(reward.amount), weight, active: reward.active });
    }}>Vaznni o'zgartirish</button></div>)}
    {payload && tab === "questions" && <><AdminQuestionForm submit={(body) => void submit("/api/admin/questions", "POST", body)} />{payload.questions.map((question) => <div className="admin-card" key={question.id}><b>{question.prompt}</b><button onClick={() => void submit(`/api/admin/questions/${question.id}`, "PUT", { active: !question.active })}>{question.active ? "O'chirish" : "Yoqish"}</button></div>)}</>}
    {payload && tab === "testimonials" && <><AdminTestimonialForm submit={(body) => void submit("/api/admin/testimonials", "POST", body)} />{payload.testimonials.map((item) => <div className="admin-card" key={item.id}><b>{item.display_name} · {money(item.amount)}</b><button onClick={() => void submit(`/api/admin/testimonials/${item.id}`, "PUT", { approved: !item.approved })}>{item.approved ? "Yashirish" : "Tasdiqlash"}</button></div>)}</>}
  </section>;
}

function AdminQuestionForm({ submit }: { submit: (body: { prompt: string; options: string[]; correctIndex: number }) => void }) {
  const [prompt, setPrompt] = useState("");
  const [options, setOptions] = useState("");
  const [answer, setAnswer] = useState("1");
  return <div className="admin-form">
    <input className="field" value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Savol matni" />
    <input className="field" value={options} onChange={(event) => setOptions(event.target.value)} placeholder="4 variantni | bilan ajrating" />
    <input className="field" type="number" min="1" max="4" value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="To'g'ri javob 1-4" />
    <button className="btn btn-gold full" onClick={() => {
      const values = options.split("|").map((option) => option.trim());
      if (values.length !== 4 || values.some((value) => !value)) return;
      submit({ prompt, options: values, correctIndex: Number(answer) - 1 });
      setPrompt("");
    }}>Savol qo'shish</button>
  </div>;
}

function AdminTestimonialForm({ submit }: { submit: (body: { displayName: string; method: string; amount: number; quote: string; approved: boolean }) => void }) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [quote, setQuote] = useState("");
  return <div className="admin-form">
    <input className="field" value={name} onChange={(event) => setName(event.target.value)} placeholder="G'olib ismi" />
    <input className="field" type="number" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="To'lov summasi" />
    <input className="field" value={quote} onChange={(event) => setQuote(event.target.value)} placeholder="Izoh" />
    <button className="btn btn-gold full" onClick={() => submit({ displayName: name, method: "Uzcard", amount: Number(amount), quote, approved: true })}>Fikr qo'shish</button>
  </div>;
}

export default App;
