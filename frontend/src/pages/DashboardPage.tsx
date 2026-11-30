import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Brain,
  CalendarClock,
  FileText,
  Heart,
  HeartPulse,
  Pill,
  Ruler,
  ScanFace,
  Shirt,
  Sparkles,
  TrendingDown,
  TrendingUp,
  User,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { GlowCard } from "../components/layout/AppLayout";
import { AnimatedNumber } from "../components/dashboard/AnimatedNumber";
import { CompletenessRing } from "../components/dashboard/CompletenessRing";

// ------------------------------------------------------------------ types

interface SizeRecommendation {
  top_size: string;
  bottom_size: string;
  shoe_size_eu: string | number;
  shoe_size_us: string | number;
  fit_advice: string;
}

interface DashboardData {
  clone: {
    display_name: string | null;
    completeness: number;
    version: number;
    bmi: number | null;
    body_type: string;
    height_cm: number | null;
    weight_kg: number | null;
  } | null;
  health: {
    active_medications: number;
    allergies: number;
    conditions: number;
    medical_records: number;
    recent_records: { id: string; title: string; type: string; has_summary: boolean; created_at: string }[];
  };
  fashion: {
    wardrobe_items: number;
    brands_saved: number;
    size_recommendation: SizeRecommendation | null;
    style_vibes: string[];
  };
  knowledge_counts: Record<string, number>;
  measurements_history: {
    id: number | string;
    recorded_at: string;
    height_cm: number | null;
    weight_kg: number | null;
    chest_cm: number | null;
    waist_cm: number | null;
    hip_cm: number | null;
    source: string;
  }[];
  weight_trend: { date: string; weight_kg: number }[];
  ai_insights: { icon: string; text: string; action: string }[];
  recent_activity: { id: string; category: string; title: string; icon: string; color: string; created_at: string }[];
}

const INSIGHT_ICONS: Record<string, typeof Sparkles> = {
  heart: HeartPulse,
  health: HeartPulse,
  shirt: Shirt,
  fashion: Shirt,
  brain: Brain,
  knowledge: Brain,
  trend: TrendingUp,
  weight: Activity,
  alert: AlertTriangle,
  scan: ScanFace,
  sparkles: Sparkles,
};

const COLOR_CLASSES: Record<string, string> = {
  violet: "text-neon-violet bg-neon-violet/10 border-neon-violet/30",
  cyan: "text-neon-cyan bg-neon-cyan/10 border-neon-cyan/30",
  red: "text-red-400 bg-red-400/10 border-red-400/30",
  amber: "text-amber-300 bg-amber-300/10 border-amber-300/30",
  emerald: "text-emerald-400 bg-emerald-400/10 border-emerald-400/30",
  fuchsia: "text-fuchsia-400 bg-fuchsia-400/10 border-fuchsia-400/30",
};

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-black/20 border border-edge/60 px-3 py-2.5 text-center">
      <p className="font-display text-lg font-bold leading-tight">{value}</p>
      <p className="text-[10px] uppercase tracking-wider text-slate-500 mt-0.5">{label}</p>
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get<DashboardData>("/dashboard/")
      .then((res) => setData(res.data))
      .catch(() => setError("Could not load your dashboard"))
      .finally(() => setLoading(false));
  }, []);

  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (h < 5) return "Still up";
    if (h < 12) return "Good morning";
    if (h < 18) return "Good afternoon";
    return "Good evening";
  }, []);

  const name = user?.full_name?.split(" ")[0] ?? data?.clone?.display_name ?? "there";

  if (loading) {
    return (
      <div className="space-y-4">
        {[0, 1, 2].map((i) => (
          <div key={i} className="glass h-40 animate-pulse" />
        ))}
      </div>
    );
  }

  if (error || !data) {
    return (
      <GlowCard className="flex flex-col items-center gap-3 py-16 text-center">
        <AlertTriangle className="w-8 h-8 text-amber-300" />
        <p className="text-slate-300">{error || "Dashboard unavailable"}</p>
      </GlowCard>
    );
  }

  const clone = data.clone;

  return (
    <div className="space-y-6">
      {/* Hero */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="glass p-6 md:p-7 flex flex-col sm:flex-row items-start sm:items-center gap-6 justify-between"
      >
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-slate-500">{greeting}</p>
          <h1 className="font-display text-2xl md:text-3xl font-bold tracking-tight mt-1">
            {name}<span className="neon-text">.</span>
          </h1>
          {clone ? (
            <p className="text-sm text-slate-400 mt-1.5 flex items-center gap-2">
              <ScanFace className="w-4 h-4 text-neon-cyan" />
              Clone v{clone.version}
              {clone.body_type && (
                <>
                  <span className="text-slate-600">·</span> {clone.body_type} build
                </>
              )}
            </p>
          ) : (
            <Link
              to="/scan"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-neon-cyan hover:text-white transition-colors mt-1.5"
            >
              Start your first body scan <ArrowRight className="w-4 h-4" />
            </Link>
          )}
        </div>
        {clone && (
          <div className="flex items-center gap-5">
            <div className="hidden sm:block w-px h-16 bg-edge" />
            <CompletenessRing value={clone.completeness} size={110} />
          </div>
        )}
      </motion.div>

      {/* Empty clone state */}
      {!clone && (
        <GlowCard delay={0.05} className="flex flex-col items-center gap-3 py-12 text-center">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-neon-violet to-neon-cyan grid place-items-center shadow-glow">
            <User className="w-7 h-7 text-white" />
          </div>
          <h2 className="font-display text-lg font-bold">No clone yet</h2>
          <p className="text-sm text-slate-400 max-w-sm">
            Run a body scan and log your life to bring your virtual human online.
          </p>
          <Link to="/scan" className="btn-primary mt-2">
            <ScanFace className="w-4 h-4" /> Create clone
          </Link>
        </GlowCard>
      )}

      {/* Overview grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Clone overview */}
        {clone && (
          <GlowCard delay={0.08}>
            <div className="flex items-center gap-2.5 mb-4">
              <span className="w-9 h-9 rounded-xl bg-neon-violet/10 border border-neon-violet/30 grid place-items-center">
                <ScanFace className="w-[18px] h-[18px] text-neon-violet" />
              </span>
              <h2 className="font-display font-bold">Clone overview</h2>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Stat label="BMI" value={<AnimatedNumber value={clone.bmi ?? 0} decimals={1} />} />
              <Stat label="Body type" value={clone.body_type || "-"} />
              <Stat label="Height" value={clone.height_cm != null ? `${Math.round(clone.height_cm)}cm` : "-"} />
              <Stat label="Weight" value={clone.weight_kg != null ? `${Math.round(clone.weight_kg)}kg` : "-"} />
            </div>
            {/* Mini avatar placeholder */}
            <div className="mt-4 rounded-xl bg-black/20 border border-edge/60 p-3 flex items-center gap-3">
              <div className="relative w-12 h-12 rounded-full overflow-hidden bg-gradient-to-br from-panel to-abyss border border-edge shrink-0">
                <div className="absolute inset-x-[30%] top-[18%] bottom-0 rounded-t-full bg-gradient-to-b from-neon-violet/40 to-neon-cyan/20" />
                <div className="absolute left-1/2 -translate-x-1/2 top-[22%] w-[38%] aspect-square rounded-full bg-fuchsia-400/40 blur-[1px]" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">{clone.display_name ?? "Unnamed clone"}</p>
                <p className="text-[11px] text-slate-500">
                  {data.measurements_history.length} measurement snapshots on record
                </p>
              </div>
            </div>
          </GlowCard>
        )}

        {/* Health overview */}
        <GlowCard delay={0.13}>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-red-400/10 border border-red-400/30 grid place-items-center">
                <HeartPulse className="w-[18px] h-[18px] text-red-400" />
              </span>
              <h2 className="font-display font-bold">Health</h2>
            </div>
            <Link to="/healthcare" className="text-neon-cyan hover:text-white transition-colors" aria-label="Open healthcare">
              <ArrowUpRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <Stat label="Medications" value={<AnimatedNumber value={data.health.active_medications} />} />
            <Stat label="Allergies" value={<AnimatedNumber value={data.health.allergies} />} />
            <Stat label="Conditions" value={<AnimatedNumber value={data.health.conditions} />} />
            <Stat label="Records" value={<AnimatedNumber value={data.health.medical_records} />} />
          </div>
          {data.health.recent_records.length > 0 && (
            <ul className="mt-4 space-y-2">
              {data.health.recent_records.slice(0, 3).map((r) => (
                <li key={r.id} className="flex items-center gap-2.5 text-sm">
                  <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="truncate flex-1 text-slate-300">{r.title}</span>
                  <span className="text-[11px] text-slate-500">{fmtDate(r.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </GlowCard>

        {/* Fashion overview */}
        <GlowCard delay={0.18}>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-amber-300/10 border border-amber-300/30 grid place-items-center">
                <Shirt className="w-[18px] h-[18px] text-amber-300" />
              </span>
              <h2 className="font-display font-bold">Fashion AI</h2>
            </div>
            <Link to="/fashion" className="text-neon-cyan hover:text-white transition-colors" aria-label="Open fashion">
              <ArrowUpRight className="w-4 h-4" />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-2.5 mb-3">
            <Stat label="Wardrobe items" value={<AnimatedNumber value={data.fashion.wardrobe_items} />} />
            <Stat label="Brands saved" value={<AnimatedNumber value={data.fashion.brands_saved} />} />
          </div>
          {data.fashion.size_recommendation && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-1.5">
                {[
                  `Top ${data.fashion.size_recommendation.top_size}`,
                  `Bottom ${data.fashion.size_recommendation.bottom_size}`,
                  `EU ${data.fashion.size_recommendation.shoe_size_eu}`,
                  `US ${data.fashion.size_recommendation.shoe_size_us}`,
                ].map((chip) => (
                  <span key={chip} className="chip border-neon-cyan/40 bg-neon-cyan/[0.08] text-neon-cyan">
                    {chip}
                  </span>
                ))}
              </div>
              {data.fashion.size_recommendation.fit_advice && (
                <p className="text-xs text-slate-400 leading-relaxed">
                  {data.fashion.size_recommendation.fit_advice}
                </p>
              )}
            </div>
          )}
          {data.fashion.style_vibes.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-3">
              {data.fashion.style_vibes.slice(0, 5).map((vibe) => (
                <span key={vibe} className="chip">{vibe}</span>
              ))}
            </div>
          )}
        </GlowCard>
      </div>

      {/* Weight trend + insights row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <GlowCard delay={0.23} className="lg:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <TrendingDown className="w-[18px] h-[18px] text-neon-cyan" />
              <h2 className="font-display font-bold">Weight trend</h2>
            </div>
            {data.weight_trend.length >= 2 && (
              <span className="chip text-neon-green border-neon-green/40">
                {data.weight_trend.length} entries
              </span>
            )}
          </div>
          {data.weight_trend.length === 0 ? (
            <div className="h-[200px] grid place-items-center text-sm text-slate-500">
              Log measurements to see your trend line materialize
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={210}>
              <AreaChart data={data.weight_trend} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="weight-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8b5cf6" stopOpacity={0.45} />
                    <stop offset="100%" stopColor="#22d3ee" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#241f3d" strokeDasharray="3 6" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: "#64748b", fontSize: 11 }}
                  tickFormatter={(v: string) => fmtDate(v)}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={["auto", "auto"]}
                  tick={{ fill: "#64748b", fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    background: "rgba(19,16,36,0.94)",
                    border: "1px solid rgba(139,92,246,0.35)",
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                  labelStyle={{ color: "#94a3b8" }}
                  formatter={(value: number | string) => [`${value} kg`, "Weight"]}
                />
                <Area
                  type="monotone"
                  dataKey="weight_kg"
                  stroke="#a78bfa"
                  strokeWidth={2.5}
                  fill="url(#weight-fill)"
                  dot={{ r: 3, fill: "#22d3ee", strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: "#22d3ee", stroke: "#8b5cf6", strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </GlowCard>

        {/* AI insights */}
        <GlowCard delay={0.28}>
          <div className="flex items-center gap-2.5 mb-4">
            <Sparkles className="w-[18px] h-[18px] text-fuchsia-400" />
            <h2 className="font-display font-bold">AI insights</h2>
          </div>
          {data.ai_insights.length === 0 ? (
            <p className="text-sm text-slate-500">
              Feed your twin more data — insights will surface here.
            </p>
          ) : (
            <ul className="space-y-3">
              {data.ai_insights.map((insight, i) => {
                const Icon = INSIGHT_ICONS[insight.icon.toLowerCase()] ?? Sparkles;
                return (
                  <li key={i} className="flex items-start gap-3">
                    <Icon className="w-4 h-4 mt-0.5 text-neon-cyan shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-slate-300 leading-relaxed">{insight.text}</p>
                      {insight.action && (
                        <button
                          onClick={() => navigate(insight.action)}
                          className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-neon-violet hover:text-fuchsia-400 transition-colors"
                        >
                          Act on it <ArrowRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </GlowCard>
      </div>

      {/* Recent activity */}
      <GlowCard delay={0.33}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <CalendarClock className="w-[18px] h-[18px] text-neon-violet" />
            <h2 className="font-display font-bold">Recent activity</h2>
          </div>
          <Link
            to="/timeline"
            className="inline-flex items-center gap-1 text-xs font-semibold text-neon-cyan hover:text-white transition-colors"
          >
            Full timeline <ArrowRight className="w-3 h-3" />
          </Link>
        </div>
        {data.recent_activity.length === 0 ? (
          <p className="text-sm text-slate-500">Quiet so far. Your twin is waiting for input.</p>
        ) : (
          <ul className="divide-y divide-edge/50">
            {data.recent_activity.map((ev) => {
              const tone = COLOR_CLASSES[ev.color.toLowerCase()] ?? "text-slate-400 bg-white/[0.04] border-edge";
              return (
                <li key={ev.id} className="py-3 flex items-center gap-3 first:pt-0 last:pb-0">
                  <span className={`w-8 h-8 rounded-lg border grid place-items-center ${tone}`}>
                    <Activity className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-slate-200 truncate">{ev.title}</p>
                    <p className="text-[11px] uppercase tracking-wider text-slate-500">{ev.category}</p>
                  </div>
                  <Ruler className="hidden sm:block w-3 h-3 text-edge" aria-hidden />
                  <span className="text-[11px] text-slate-500 whitespace-nowrap">{fmtDate(ev.created_at)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </GlowCard>
    </div>
  );
}
