import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import {
  Activity,
  Brain,
  CalendarClock,
  ChevronDown,
  Loader2,
  Pill,
  ScanFace,
  Shirt,
  Stethoscope,
} from "lucide-react";
import { api, errMessage } from "../api/client";
import { PageHeader } from "../components/layout/AppLayout";

// ------------------------------------------------------------------ types

interface TimelineItem {
  id: string;
  category: string;
  title: string;
  description: string | null;
  snapshot: Record<string, unknown> | string | null;
  changes: Record<string, { old: unknown; new: unknown }> | null;
  icon: string | null;
  color: string | null;
  created_at: string;
}

interface TimelineResponse {
  items: TimelineItem[];
  total: number;
  pages: number;
}

const PAGE_SIZE = 20;

const CATEGORY_ICONS: Record<string, typeof Activity> = {
  clone: ScanFace,
  scan: ScanFace,
  health: Stethoscope,
  healthcare: Stethoscope,
  fashion: Shirt,
  knowledge: Brain,
  medication: Pill,
};

const CATEGORY_COLORS: Record<string, string> = {
  clone: "border-neon-violet/50 bg-neon-violet/10 text-neon-violet shadow-[0_0_14px_rgba(139,92,246,0.35)]",
  weight: "border-neon-cyan/50 bg-neon-cyan/10 text-neon-cyan shadow-[0_0_14px_rgba(34,211,238,0.3)]",
  healthcare: "border-red-400/50 bg-red-400/10 text-red-400 shadow-[0_0_14px_rgba(248,113,113,0.3)]",
  health: "border-red-400/50 bg-red-400/10 text-red-400",
  fashion: "border-amber-300/50 bg-amber-300/10 text-amber-300",
  knowledge: "border-emerald-400/50 bg-emerald-400/10 text-emerald-400",
  scan: "border-fuchsia-400/50 bg-fuchsia-400/10 text-fuchsia-400",
};

function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmtValue(v: unknown): string {
  if (v == null || v === "") return "-";
  if (typeof v === "boolean") return v ? "yes" : "no";
  return String(v);
}

function DeltaPill({ label, oldV, newV }: { label: string; oldV: unknown; newV: unknown }) {
  const changed = fmtValue(oldV) !== fmtValue(newV);
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-edge/80 bg-black/25 px-2 py-1 text-[11px]">
      <span className="uppercase tracking-wider text-slate-500">{label}</span>
      {changed && <s className="text-slate-500">{fmtValue(oldV)}</s>}
      {changed && <ChevronDown className="w-3 h-3 -rotate-90 text-neon-cyan" />}
      <span className="text-neon-cyan font-medium">{fmtValue(newV)}</span>
    </span>
  );
}

export default function TimelinePage() {
  const [category, setCategory] = useState<string>("");
  const [byCategory, setByCategory] = useState<Record<string, number>>({});
  const [items, setItems] = useState<TimelineItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    api
      .get<{ total: number; by_category: Record<string, number> }>("/timeline/summary")
      .then((res) => setByCategory(res.data.by_category ?? {}))
      .catch(() => {});
  }, []);

  const load = useCallback(
    async (offset: number, cat: string, append: boolean) => {
      if (append) setLoadingMore(true);
      try {
        const res = await api.get<TimelineResponse>("/timeline/", {
          params: { limit: PAGE_SIZE, offset, ...(cat ? { category: cat } : {}) },
        });
        setTotal(res.data.total);
        setItems((prev) =>
          append ? [...prev, ...res.data.items] : res.data.items
        );
      } catch (err) {
        toast.error(errMessage(err, "Could not load timeline"));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    []
  );

  useEffect(() => {
    setLoading(true);
    load(0, category, false);
  }, [category, load]);

  const chips = [
    { key: "", label: "All", count: Object.values(byCategory).reduce((a, b) => a + b, 0) },
    ...Object.entries(byCategory)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, count]) => ({ key, label: key.charAt(0).toUpperCase() + key.slice(1), count })),
  ];

  return (
    <div>
      <PageHeader
        title="Timeline"
        subtitle="Every change your twin remembers"
        icon={<CalendarClock className="w-5 h-5" />}
      />

      {/* Category filter chips */}
      <div className="flex flex-wrap gap-2 mb-8">
        {chips.map(({ key, label, count }) => {
          const active = category === key;
          return (
            <button
              key={key || "all"}
              onClick={() => setCategory(key)}
              className={`relative inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all duration-200 active:scale-95 ${
                active
                  ? "border-transparent text-white bg-gradient-to-r from-neon-violet to-fuchsia-600 shadow-glow"
                  : "chip hover:border-neon-violet/40 text-slate-300"
              }`}
            >
              {label}
              <span
                className={`rounded-full px-1.5 text-[10px] ${
                  active ? "bg-white/20" : "bg-white/[0.06] text-slate-500"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Vertical glowing timeline */}
      {loading ? (
        <div className="space-y-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="glass h-24 animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="glass flex flex-col items-center gap-3 py-16 text-center">
          <CalendarClock className="w-8 h-8 text-slate-500" />
          <p className="text-slate-400">Nothing recorded yet — start living and logging.</p>
        </div>
      ) : (
        <div className="relative pl-6 md:pl-8">
          {/* The glow line */}
          <div
            aria-hidden
            className="absolute left-[7px] md:left-[11px] top-2 bottom-2 w-[2px] rounded-full bg-gradient-to-b from-neon-violet via-fuchsia-500/60 to-neon-cyan opacity-60"
            style={{ boxShadow: "0 0 12px rgba(139,92,246,0.5)" }}
          />

          <ul className="space-y-5">
            {items.map((item, i) => {
              const Icon = CATEGORY_ICONS[item.category.toLowerCase()] ?? Activity;
              const tone =
                CATEGORY_COLORS[item.category.toLowerCase()] ??
                "border-edge bg-white/[0.04] text-slate-400";
              return (
                <motion.li
                  key={item.id}
                  initial={{ opacity: 0, x: -16 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: Math.min(i * 0.04, 0.4), duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                  className="relative"
                >
                  {/* Node dot */}
                  <span
                    aria-hidden
                    className={`absolute -left-6 md:-left-8 top-6 w-4 h-4 rounded-full border-2 bg-void ${tone}`}
                    style={{ transform: "translateX(-1px)" }}
                  />
                  <div className="glass glass-hover p-4 md:p-5">
                    <div className="flex items-start gap-3">
                      <span className={`w-9 h-9 rounded-xl border grid place-items-center shrink-0 ${tone}`}>
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                          <h3 className="font-display font-semibold text-sm md:text-base">{item.title}</h3>
                          <time className="text-[11px] text-slate-500 whitespace-nowrap">
                            {fmtDateTime(item.created_at)}
                          </time>
                        </div>
                        <p className="mt-0.5 text-[11px] uppercase tracking-wider text-slate-500">
                          {item.category}
                        </p>
                        {item.description && (
                          <p className="mt-2 text-sm text-slate-300 leading-relaxed">{item.description}</p>
                        )}
                        {item.snapshot && (
                          <div className="mt-2 rounded-lg border border-edge/70 bg-black/20 px-3 py-2 font-mono text-xs text-slate-400 whitespace-pre-wrap break-words">
                            {typeof item.snapshot === "object"
                              ? Object.entries(item.snapshot)
                                  .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : v}`)
                                  .join(" · ")
                              : item.snapshot}
                          </div>
                        )}
                        {item.changes && Object.keys(item.changes).length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {Object.entries(item.changes).map(([field, delta]) => (
                              <DeltaPill key={field} label={field} oldV={delta.old} newV={delta.new} />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </motion.li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Load more */}
      {!loading && items.length < total && (
        <div className="flex justify-center mt-8">
          <button
            onClick={() => load(items.length, category, true)}
            disabled={loadingMore}
            className="btn-secondary"
          >
            {loadingMore ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronDown className="w-4 h-4" />}
            Load more ({total - items.length} remaining)
          </button>
        </div>
      )}
    </div>
  );
}
