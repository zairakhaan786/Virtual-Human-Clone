import { Link } from "react-router-dom";
import { motion, useScroll, useTransform } from "framer-motion";
import {
  ArrowRight,
  Brain,
  CalendarClock,
  ChevronRight,
  Fingerprint,
  Lock,
  Ruler,
  ScanFace,
  ScanLine,
  Shirt,
  Sparkles,
  Stethoscope,
} from "lucide-react";

const fadeUp = {
  initial: { opacity: 0, y: 28 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-80px" },
  transition: { duration: 0.7, ease: [0.22, 1, 0.36, 1] as const },
};

export default function LandingPage() {
  const { scrollY } = useScroll();
  const heroY = useTransform(scrollY, [0, 500], [0, 120]);
  const heroOpacity = useTransform(scrollY, [0, 420], [1, 0.25]);

  return (
    <div className="min-h-screen bg-void text-slate-200 overflow-x-clip">
      {/* ------------------------------------------------ navigation */}
      <header className="fixed top-0 inset-x-0 z-50 nav-blur">
        <nav className="max-w-6xl mx-auto px-5 h-14 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-neon-violet to-neon-cyan grid place-items-center">
              <ScanFace size={16} className="text-white" />
            </span>
            <span className="font-semibold tracking-tight text-[15px]">Virtual Human Clone</span>
          </Link>
          <div className="hidden md:flex items-center gap-8 text-xs font-medium text-slate-400">
            <a href="#features" className="hover:text-white transition-colors">Features</a>
            <a href="#scan" className="hover:text-white transition-colors">Body Scan</a>
            <a href="#privacy" className="hover:text-white transition-colors">Privacy</a>
          </div>
          <div className="flex items-center gap-3">
            <Link to="/login" className="text-xs font-medium text-slate-300 hover:text-white transition-colors">
              Sign in
            </Link>
            <Link to="/register" className="btn-primary !px-4 !py-1.5 !text-xs">
              Create your clone
            </Link>
          </div>
        </nav>
      </header>

      {/* ------------------------------------------------ hero */}
      <section className="relative pt-36 pb-24 px-5 aurora-bg">
        <motion.div style={{ y: heroY, opacity: heroOpacity }} className="max-w-4xl mx-auto text-center relative">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="chip mx-auto mb-6 !text-slate-400"
          >
            <Fingerprint size={12} className="text-neon-cyan" />
            One person · one digital clone
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.08 }}
            className="display-hero text-balance"
          >
            The digital twin
            <br />
            of <span className="neon-text">you.</span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.2 }}
            className="mt-6 text-slate-400 max-w-xl mx-auto text-balance leading-relaxed"
          >
            Your body, health and style — captured, understood and evolving in one secure
            AI companion. Scan yourself in seconds. Know your size, decode your labs,
            and talk to an assistant that actually knows you.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.32 }}
            className="mt-9 flex flex-wrap items-center justify-center gap-4"
          >
            <Link to="/register" className="btn-primary">
              Create your clone <ArrowRight size={15} />
            </Link>
            <a href="#scan" className="btn-secondary">
              See how scanning works <ChevronRight size={15} />
            </a>
          </motion.div>
        </motion.div>

        {/* floating product visual */}
        <motion.div
          initial={{ opacity: 0, y: 60, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 1, delay: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="relative max-w-3xl mx-auto mt-20"
        >
          <div className="absolute -inset-10 bg-gradient-to-r from-neon-violet/25 via-fuchsia-500/15 to-neon-cyan/25 blur-3xl rounded-full pointer-events-none" />
          <div className="glass relative p-2 rounded-[28px]">
            <div className="rounded-[22px] bg-gradient-to-b from-panel to-void p-8 md:p-10 border border-white/[0.04]">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-400/70" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-300/70" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/70" />
                </div>
                <span className="text-[10px] font-mono text-slate-500 tracking-widest uppercase">
                  clone overview
                </span>
              </div>
              <div className="relative rounded-2xl overflow-hidden mb-6 border border-white/[0.06]">
                <img
                  src="/hero-clone.jpg"
                  alt="Virtual Human Clone Holographic Digital Twin"
                  className="w-full max-h-72 object-cover object-center"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-void/85 via-transparent to-transparent pointer-events-none" />
              </div>
              <div className="grid grid-cols-3 gap-3 md:gap-4">
                {[
                  { label: "Height", value: "178 cm", accent: "from-neon-violet to-fuchsia-500" },
                  { label: "Body type", value: "Rectangle", accent: "from-neon-cyan to-blue-500" },
                  { label: "Top size", value: "M · EU 50", accent: "from-neon-pink to-rose-500" },
                  { label: "BMI", value: "23.4", accent: "from-emerald-400 to-teal-500" },
                  { label: "Resting HR", value: "62 bpm", accent: "from-amber-300 to-orange-500" },
                  { label: "Scan confidence", value: "94%", accent: "from-neon-violet to-neon-cyan" },
                ].map((stat, i) => (
                  <motion.div
                    key={stat.label}
                    animate={{ y: [0, -6, 0] }}
                    transition={{ duration: 4 + i * 0.4, repeat: Infinity, ease: "easeInOut", delay: i * 0.3 }}
                    className="glass !rounded-2xl p-4 text-left"
                  >
                    <p className="text-[10px] uppercase tracking-widest text-slate-500">{stat.label}</p>
                    <p className={`mt-1.5 font-bold text-lg md:text-xl bg-gradient-to-r ${stat.accent} bg-clip-text text-transparent`}>
                      {stat.value}
                    </p>
                  </motion.div>
                ))}
              </div>
            </div>
          </div>
        </motion.div>
      </section>

      {/* ------------------------------------------------ stats band */}
      <section className="border-y border-white/[0.06] bg-white/[0.02]">
        <div className="max-w-5xl mx-auto px-5 py-10 grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
          {[
            ["33-point", "pose model"],
            ["< 15 s", "full-body scan"],
            ["100%", "encrypted records"],
            ["∞ versions", "of your history"],
          ].map(([big, small]) => (
            <motion.div key={small} {...fadeUp}>
              <p className="display-section neon-text">{big}</p>
              <p className="text-xs text-slate-500 mt-1 uppercase tracking-widest">{small}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------ features */}
      <section id="features" className="max-w-6xl mx-auto px-5 py-28">
        <motion.div {...fadeUp} className="text-center max-w-2xl mx-auto mb-16">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-neon-cyan mb-3">
            Every module, one clone
          </p>
          <h2 className="display-section">
            Built for your body.<br />Designed for your life.
          </h2>
        </motion.div>

        <div className="grid md:grid-cols-3 gap-5">
          {[
            {
              icon: <Ruler size={22} />,
              title: "Precision measurements",
              desc: "Twenty-plus anthropometric data points with derived BMI, body type and completeness scoring — every change versioned forever.",
              accent: "text-neon-violet",
            },
            {
              icon: <ScanLine size={22} />,
              title: "Camera body scanning",
              desc: "Front and side captures fused by a 33-point pose engine into real circumferences — with per-measurement confidence scores.",
              accent: "text-neon-cyan",
            },
            {
              icon: <Shirt size={22} />,
              title: "Fashion intelligence",
              desc: "Your style DNA powers exact size recommendations, weather-aware outfits and brand suggestions tuned to your budget.",
              accent: "text-neon-pink",
            },
            {
              icon: <Stethoscope size={22} />,
              title: "Health decoded",
              desc: "Upload MRIs, X-rays or blood panels. Get plain-language explanations, flagged lab values and a living map of your body.",
              accent: "text-red-400",
            },
            {
              icon: <Brain size={22} />,
              title: "An assistant that knows you",
              desc: "Retrieval-augmented AI answers from your actual stored data — sizes, labs, trends — not generic guesses.",
              accent: "text-emerald-400",
            },
            {
              icon: <CalendarClock size={22} />,
              title: "A timeline of you",
              desc: "Every update creates a version. Compare weight, waistline, labs and style across weeks, months or years.",
              accent: "text-amber-300",
            },
          ].map((f) => (
            <motion.div key={f.title} {...fadeUp} className="glass glass-hover p-7">
              <span className={`w-11 h-11 rounded-2xl glass grid place-items-center ${f.accent}`}>
                {f.icon}
              </span>
              <h3 className="font-display font-semibold text-lg mt-5">{f.title}</h3>
              <p className="text-sm text-slate-400 leading-relaxed mt-2">{f.desc}</p>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------ scan deep-dive */}
      <section id="scan" className="relative py-32 px-5 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-neon-violet/[0.05] to-transparent pointer-events-none" />
        <div className="max-w-5xl mx-auto grid md:grid-cols-2 gap-14 items-center relative">
          <motion.div {...fadeUp}>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-neon-violet mb-3">
              The scan theater
            </p>
            <h2 className="display-section">
              Fifteen seconds.
              <br />
              A complete you.
            </h2>
            <p className="text-slate-400 leading-relaxed mt-5 max-w-md">
              Stand back. Arms out. Our pose engine fuses multi-frame front and side
              captures through an elliptical cross-section model calibrated to your
              height — no wearables, no scanners, no guesswork.
            </p>
            <ul className="mt-7 space-y-3.5">
              {[
                "Multi-frame median filtering kills motion noise",
                "Per-measurement confidence — never silently wrong",
                "Side view unlocks true circumferences",
              ].map((point) => (
                <li key={point} className="flex items-start gap-3 text-sm text-slate-300">
                  <Sparkles size={15} className="text-neon-cyan mt-0.5 shrink-0" />
                  {point}
                </li>
              ))}
            </ul>
            <Link to="/register" className="btn-primary mt-9 inline-flex">
              Try the scan <ArrowRight size={15} />
            </Link>
          </motion.div>

          <motion.div {...fadeUp} className="glass p-3 rounded-[26px]">
            <div className="rounded-[18px] bg-black/50 aspect-[4/5] relative overflow-hidden">
              <div className="absolute inset-x-0 top-1/2 h-[3px] scanline shadow-glow-cyan" />
              <motion.div
                animate={{ top: ["8%", "88%", "8%"] }}
                transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
                className="absolute inset-x-0 h-[3px] scanline shadow-glow-cyan"
              />
              <svg viewBox="0 0 200 250" className="absolute inset-0 w-full h-full p-8 opacity-90">
                <defs>
                  <linearGradient id="bodyGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#8b5cf6" />
                    <stop offset="100%" stopColor="#22d3ee" />
                  </linearGradient>
                </defs>
                <g stroke="url(#bodyGrad)" strokeWidth="2.5" fill="none" strokeLinecap="round">
                  <circle cx="100" cy="38" r="16" fill="rgba(139,92,246,0.15)" />
                  <path d="M100 54 L100 130" />
                  <path d="M60 72 L140 72" />
                  <path d="M60 72 L45 120" />
                  <path d="M140 72 L155 120" />
                  <path d="M75 78 L52 128" />
                  <path d="M125 78 L148 128" />
                  <path d="M100 130 L78 185 L74 235" />
                  <path d="M100 130 L122 185 L126 235" />
                </g>
                {[[100, 38], [60, 72], [140, 72], [100, 130], [74, 235], [126, 235]].map(
                  ([x, y], i) => (
                    <circle key={i} cx={x} cy={y} r="4" fill="#22d3ee">
                      <animate attributeName="opacity" values="1;0.35;1" dur="2s" repeatCount="indefinite" begin={`${i * 0.3}s`} />
                    </circle>
                  )
                )}
              </svg>
              <div className="absolute bottom-4 left-4 chip !bg-black/50">
                <span className="w-1.5 h-1.5 rounded-full bg-neon-green animate-pulse" />
                detecting pose…
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ------------------------------------------------ privacy */}
      <section id="privacy" className="max-w-4xl mx-auto px-5 pb-28 text-center">
        <motion.div {...fadeUp}>
          <span className="w-14 h-14 mx-auto rounded-2xl glass grid place-items-center text-emerald-400">
            <Lock size={24} />
          </span>
          <h2 className="display-section mt-7">
            Private by architecture.
            <br />
            Not by promise.
          </h2>
          <p className="text-slate-400 max-w-xl mx-auto mt-5 leading-relaxed">
            Medical files are encrypted at rest — including their storage paths.
            Sessions use rotating tokens. Consent is explicit, exports are one click,
            and erasure is real deletion. GDPR-ready, HIPAA-aware.
          </p>
          <div className="flex flex-wrap justify-center gap-3 mt-8">
            {["End-to-end encrypted uploads", "GDPR export & erasure", "Full audit trail", "TOTP multi-factor"].map((t) => (
              <span key={t} className="chip">{t}</span>
            ))}
          </div>
        </motion.div>
      </section>

      {/* ------------------------------------------------ final CTA */}
      <section className="px-5 pb-28">
        <motion.div
          {...fadeUp}
          className="glass relative overflow-hidden max-w-4xl mx-auto p-12 md:p-16 text-center"
        >
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[480px] h-64 bg-neon-violet/25 blur-3xl rounded-full pointer-events-none" />
          <h2 className="display-section relative">Your clone is waiting.</h2>
          <p className="text-slate-400 mt-4 relative max-w-md mx-auto">
            Free to start. Two minutes to a measurable digital twin of yourself.
          </p>
          <div className="relative mt-9 flex flex-wrap justify-center gap-4">
            <Link to="/register" className="btn-primary">
              Create your clone <ArrowRight size={15} />
            </Link>
            <Link to="/login" className="btn-secondary">I already have one</Link>
          </div>
        </motion.div>
      </section>

      {/* ------------------------------------------------ footer */}
      <footer className="border-t border-white/[0.06] py-10 px-5">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} Virtual Human Clone. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <a href="#features" className="hover:text-slate-300 transition-colors">Features</a>
            <a href="#privacy" className="hover:text-slate-300 transition-colors">Privacy</a>
            <Link to="/login" className="hover:text-slate-300 transition-colors">Sign in</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
