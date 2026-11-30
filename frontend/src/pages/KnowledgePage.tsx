import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Brain,
  CalendarClock,
  Flame,
  MoonStar,
  Pill,
  Plus,
  Stethoscope,
  Target,
  Trash2,
  Utensils,
} from "lucide-react";
import toast from "react-hot-toast";
import { api, errMessage } from "../api/client";
import { PageHeader } from "../components/layout/AppLayout";
import { GlassModal } from "../components/dashboard/GlassModal";
import type { LucideIcon } from "lucide-react";

// ------------------------------------------------------------------ types

type KnowledgeItem = Record<string, unknown>;

type FieldType = "text" | "number" | "date" | "time" | "textarea" | "select" | "checkbox";

interface FieldDef {
  key: string;
  label: string;
  type: FieldType;
  options?: string[];
  required?: boolean;
  placeholder?: string;
  step?: string;
}

interface ResourceConfig {
  slug: string;
  label: string;
  icon: LucideIcon;
  accent: string;
  fields: FieldDef[];
  title: (item: KnowledgeItem) => string;
  meta?: (item: KnowledgeItem) => string;
  badges?: (item: KnowledgeItem) => { label: string; tone: BadgeTone }[];
}

type BadgeTone = "violet" | "cyan" | "green" | "amber" | "red" | "slate";

const TONE_CLASSES: Record<BadgeTone, string> = {
  violet: "border-neon-violet/40 bg-neon-violet/10 text-neon-violet",
  cyan: "border-neon-cyan/40 bg-neon-cyan/10 text-neon-cyan",
  green: "border-emerald-400/40 bg-emerald-400/10 text-emerald-400",
  amber: "border-amber-300/40 bg-amber-300/10 text-amber-300",
  red: "border-red-400/40 bg-red-400/10 text-red-400",
  slate: "border-edge bg-white/[0.04] text-slate-400",
};

// ------------------------------------------------------------------ helpers

function str(item: KnowledgeItem, key: string): string {
  const v = item[key];
  if (v == null || v === "") return "";
  return String(v);
}

const SEVERITY_TONE: Record<string, BadgeTone> = { mild: "green", moderate: "amber", severe: "red" };
const STATUS_TONE: Record<string, BadgeTone> = { active: "red", managed: "amber", resolved: "green" };

const CONFIGS: ResourceConfig[] = [
  {
    slug: "allergies",
    label: "Allergies",
    icon: AlertTriangle,
    accent: "text-red-400 border-red-400/30 bg-red-400/10",
    fields: [
      { key: "allergen", label: "Allergen", type: "text", required: true, placeholder: "Peanuts" },
      { key: "severity", label: "Severity", type: "select", options: ["mild", "moderate", "severe"], required: true },
      { key: "reaction", label: "Reaction", type: "text", placeholder: "Hives, swelling..." },
      { key: "diagnosed_at", label: "Diagnosed at", type: "date" },
      { key: "notes", label: "Notes", type: "textarea", placeholder: "Extra context for your twin" },
    ],
    title: (it) => str(it, "allergen") || "Unnamed allergen",
    meta: (it) => str(it, "reaction") || str(it, "notes"),
    badges: (it) =>
      str(it, "severity")
        ? [{ label: str(it, "severity"), tone: SEVERITY_TONE[str(it, "severity")] ?? "slate" }]
        : [],
  },
  {
    slug: "medications",
    label: "Medications",
    icon: Pill,
    accent: "text-neon-cyan border-neon-cyan/30 bg-neon-cyan/10",
    fields: [
      { key: "name", label: "Name", type: "text", required: true, placeholder: "Metformin" },
      { key: "dosage", label: "Dosage", type: "text", placeholder: "500mg" },
      { key: "frequency", label: "Frequency", type: "text", placeholder: "2x daily" },
      { key: "prescribed_by", label: "Prescribed by", type: "text", placeholder: "Dr. Chen" },
      { key: "start_date", label: "Start date", type: "date" },
      { key: "end_date", label: "End date", type: "date" },
      { key: "is_active", label: "Currently active", type: "checkbox" },
      { key: "notes", label: "Notes", type: "textarea" },
    ],
    title: (it) => [str(it, "name"), str(it, "dosage")].filter(Boolean).join(" · ") || "Untitled medication",
    meta: (it) => [str(it, "frequency"), str(it, "prescribed_by") && `by ${str(it, "prescribed_by")}`].filter(Boolean).join(" · "),
    badges: (it) => [
      ...(itemBool(it, "is_active")
        ? [{ label: "active", tone: "green" as BadgeTone }]
        : [{ label: "inactive", tone: "slate" as BadgeTone }]),
    ],
  },
  {
    slug: "conditions",
    label: "Conditions",
    icon: Stethoscope,
    accent: "text-fuchsia-400 border-fuchsia-400/30 bg-fuchsia-400/10",
    fields: [
      { key: "name", label: "Condition", type: "text", required: true, placeholder: "Hypertension" },
      { key: "icd_code", label: "ICD code", type: "text", placeholder: "I10" },
      { key: "status", label: "Status", type: "select", options: ["active", "managed", "resolved"] },
      { key: "is_chronic", label: "Chronic", type: "checkbox" },
      { key: "diagnosed_at", label: "Diagnosed at", type: "date" },
      { key: "notes", label: "Notes", type: "textarea" },
    ],
    title: (it) => str(it, "name") || "Untitled condition",
    meta: (it) => [str(it, "icd_code") && `ICD ${str(it, "icd_code")}`, itemBool(it, "is_chronic") ? "chronic" : ""]
      .filter(Boolean)
      .join(" · "),
    badges: (it) =>
      str(it, "status") ? [{ label: str(it, "status"), tone: STATUS_TONE[str(it, "status")] ?? "slate" }] : [],
  },
  {
    slug: "fitness-goals",
    label: "Fitness goals",
    icon: Target,
    accent: "text-neon-green border-neon-green/30 bg-neon-green/10",
    fields: [
      { key: "goal_type", label: "Goal type", type: "text", required: true, placeholder: "Weight loss" },
      { key: "target_value", label: "Target value", type: "number", placeholder: "70" },
      { key: "current_value", label: "Current value", type: "number", placeholder: "78" },
      { key: "unit", label: "Unit", type: "text", placeholder: "kg" },
      { key: "target_date", label: "Target date", type: "date" },
      { key: "is_achieved", label: "Achieved", type: "checkbox" },
      { key: "notes", label: "Notes", type: "textarea" },
    ],
    title: (it) => str(it, "goal_type") || "Untitled goal",
    meta: (it) => {
      const cur = str(it, "current_value");
      const tgt = str(it, "target_value");
      const unit = str(it, "unit");
      if (!cur && !tgt) return "";
      return `${cur || "?"} → ${tgt || "?"} ${unit}`.trim();
    },
    badges: (it) => [
      ...(itemBool(it, "is_achieved") ? [{ label: "achieved", tone: "green" as BadgeTone }] : []),
    ],
  },
  {
    slug: "nutrition-logs",
    label: "Nutrition",
    icon: Utensils,
    accent: "text-amber-300 border-amber-300/30 bg-amber-300/10",
    fields: [
      { key: "logged_date", label: "Date", type: "date", required: true },
      { key: "calories_kcal", label: "Calories (kcal)", type: "number", placeholder: "2100" },
      { key: "protein_g", label: "Protein (g)", type: "number" },
      { key: "carbs_g", label: "Carbs (g)", type: "number" },
      { key: "fat_g", label: "Fat (g)", type: "number" },
      { key: "fiber_g", label: "Fiber (g)", type: "number" },
      { key: "water_ml", label: "Water (ml)", type: "number", placeholder: "2500" },
      { key: "notes", label: "Notes", type: "textarea" },
    ],
    title: (it) => str(it, "logged_date") || "Untitled log",
    meta: (it) => {
      const kcal = str(it, "calories_kcal");
      const water = str(it, "water_ml");
      return [kcal && `${kcal} kcal`, water && `${water} ml`].filter(Boolean).join(" · ");
    },
  },
  {
    slug: "sleep-logs",
    label: "Sleep",
    icon: MoonStar,
    accent: "text-neon-violet border-neon-violet/30 bg-neon-violet/10",
    fields: [
      { key: "sleep_date", label: "Date", type: "date", required: true },
      { key: "bedtime", label: "Bedtime", type: "time" },
      { key: "wake_time", label: "Wake time", type: "time" },
      { key: "duration_hours", label: "Duration (h)", type: "number", step: "0.1", placeholder: "7.5" },
      { key: "quality_score", label: "Quality (1-10)", type: "number", placeholder: "8" },
      { key: "deep_sleep_hours", label: "Deep sleep (h)", type: "number", step: "0.1" },
      { key: "rem_sleep_hours", label: "REM (h)", type: "number", step: "0.1" },
      { key: "notes", label: "Notes", type: "textarea" },
    ],
    title: (it) => str(it, "sleep_date") || "Untitled night",
    meta: (it) => {
      const dur = str(it, "duration_hours");
      const q = str(it, "quality_score");
      return [dur && `${dur}h`, q && `quality ${q}/10`].filter(Boolean).join(" · ");
    },
    badges: (it) => {
      const q = Number(str(it, "quality_score"));
      if (!q || Number.isNaN(q)) return [];
      return [{ label: q >= 8 ? "rested" : q >= 5 ? "ok" : "rough", tone: q >= 8 ? "cyan" : q >= 5 ? "amber" : "red" }];
    },
  },
];

function itemBool(item: KnowledgeItem, key: string): boolean {
  return item[key] === true || item[key] === "true";
}

interface Trends {
  counts: Record<string, number>;
  trends_7d: Partial<{
    avg_calories: number | null;
    avg_water_ml: number | null;
    avg_protein_g: number | null;
    avg_sleep_hours: number | null;
    avg_sleep_quality: number | null;
  }>;
}

// ------------------------------------------------------------------ component

export default function KnowledgePage() {
  const [tab, setTab] = useState(0);
  const [items, setItems] = useState<KnowledgeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [summary, setSummary] = useState<Trends>({ counts: {}, trends_7d: {} });

  const config = CONFIGS[tab];
  const activeSlug = config.slug;

  const refreshSummary = useCallback(() => {
    api
      .get<{ counts: Record<string, number>; trends_7d: Trends["trends_7d"] }>("/knowledge/summary")
      .then((res) => setSummary({ counts: res.data.counts ?? {}, trends_7d: res.data.trends_7d ?? {} }))
      .catch(() => {});
  }, []);

  useEffect(refreshSummary, [refreshSummary]);

  useEffect(() => {
    setLoading(true);
    api
      .get(`/knowledge/${activeSlug}`)
      .then((res) => setItems(Array.isArray(res.data) ? res.data : (res.data.items ?? [])))
      .catch((err) => toast.error(errMessage(err, `Could not load ${config.label.toLowerCase()}`)))
      .finally(() => setLoading(false));
  }, [activeSlug, config.label]);

  const openAdd = () => {
    setForm({});
    setChecks(
      Object.fromEntries(config.fields.filter((f) => f.type === "checkbox").map((f) => [f.key, false]))
    );
    setModalOpen(true);
  };

  const buildPayload = (): KnowledgeItem => {
    const payload: KnowledgeItem = {};
    for (const f of config.fields) {
      if (f.type === "checkbox") {
        payload[f.key] = checks[f.key] ?? false;
        continue;
      }
      const raw = (form[f.key] ?? "").trim();
      if (!raw) continue;
      payload[f.key] = f.type === "number" ? Number(raw) : raw;
    }
    return payload;
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const missing = config.fields.find((f) => f.required && !(f.type === "checkbox") && !form[f.key]?.trim());
    if (missing) {
      toast.error(`${missing.label} is required`);
      return;
    }
    setSaving(true);
    try {
      await api.post(`/knowledge/${activeSlug}`, buildPayload());
      toast.success(`${config.label.replace(/s$/, "")} added`);
      setModalOpen(false);
      const res = await api.get(`/knowledge/${activeSlug}`);
      setItems(Array.isArray(res.data) ? res.data : (res.data.items ?? []));
      refreshSummary();
    } catch (err) {
      toast.error(errMessage(err, "Could not save entry"));
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async (id: unknown) => {
    try {
      await api.delete(`/knowledge/${activeSlug}/${String(id)}`);
      setItems((prev) => prev.filter((it) => String(it.id) !== String(id)));
      toast.success("Entry removed");
      refreshSummary();
    } catch (err) {
      toast.error(errMessage(err, "Could not delete entry"));
    }
  };

  const t = summary.trends_7d;

  const trendChips = useMemo(
    () => [
      { label: "Avg calories", value: t.avg_calories, suffix: "kcal", decimals: 0 },
      { label: "Avg protein", value: t.avg_protein_g, suffix: "g", decimals: 0 },
      { label: "Avg water", value: t.avg_water_ml, suffix: "ml", decimals: 0 },
      { label: "Avg sleep", value: t.avg_sleep_hours, suffix: "h", decimals: 1 },
      { label: "Sleep quality", value: t.avg_sleep_quality, suffix: "/10", decimals: 1 },
    ],
    [t]
  );

  return (
    <div>
      <PageHeader
        title="Knowledge base"
        subtitle="Structured memory your clone reasons over"
        icon={<Brain className="w-5 h-5" />}
      />

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-6">
        {CONFIGS.map(({ slug, label, icon: Icon }, i) => {
          const active = i === tab;
          return (
            <button
              key={slug}
              onClick={() => setTab(i)}
              className={`relative inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border transition-all duration-200 active:scale-95 ${
                active
                  ? "border-transparent text-white bg-gradient-to-r from-neon-violet to-fuchsia-600 shadow-glow"
                  : "chip hover:border-neon-violet/40"
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
              {summary.counts[slug] != null && (
                <span
                  className={`rounded-full px-1.5 text-[10px] ${
                    active ? "bg-white/20" : "bg-white/[0.06] text-slate-500"
                  }`}
                >
                  {summary.counts[slug]}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 7-day trends strip */}
      <div className="glass p-4 mb-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        <span className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-slate-500">
          <Flame className="w-3.5 h-3.5 text-amber-300" /> 7-day averages
        </span>
        {trendChips.map(({ label, value, suffix, decimals }) => (
          <div key={label}>
            <p className="font-display font-bold text-sm md:text-base neon-text">
              {value == null ? "–" : `${value.toFixed(decimals)}${suffix}`}
            </p>
            <p className="text-[10px] uppercase tracking-wider text-slate-500">{label}</p>
          </div>
        ))}
      </div>

      {/* List */}
      <div className="glass divide-y divide-edge/50 overflow-hidden">
        {loading ? (
          <div className="p-5 space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-12 rounded-xl bg-white/[0.03] animate-pulse" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-3 py-14 text-center px-6">
            <config.icon className="w-7 h-7 text-slate-500" />
            <p className="text-sm text-slate-400">No {config.label.toLowerCase()} recorded yet.</p>
            <button onClick={openAdd} className="btn-primary mt-1">
              <Plus className="w-4 h-4" /> Add first entry
            </button>
          </div>
        ) : (
          <>
            {items.map((item) => {
              const badges = config.badges?.(item) ?? [];
              return (
                <div key={String(item.id)} className="group flex items-center gap-3 px-4 md:px-5 py-3.5 hover:bg-white/[0.03] transition-colors">
                  <span className={`w-9 h-9 rounded-xl border grid place-items-center shrink-0 ${config.accent}`}>
                    <config.icon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold truncate">{config.title(item)}</p>
                      {badges.map((b) => (
                        <span key={b.label} className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wider ${TONE_CLASSES[b.tone]}`}>
                          {b.label}
                        </span>
                      ))}
                    </div>
                    {config.meta?.(item) && (
                      <p className="text-xs text-slate-500 truncate mt-0.5">{config.meta!(item)}</p>
                    )}
                    {str(item, "notes") && (
                      <p className="text-xs text-slate-400 truncate mt-0.5 italic">{str(item, "notes")}</p>
                    )}
                  </div>
                  <button
                    onClick={() => onDelete(item.id)}
                    aria-label="Delete entry"
                    className="opacity-60 group-hover:opacity-100 p-2 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-400/10 transition-all"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
            <div className="p-4">
              <button onClick={openAdd} className="btn-secondary w-full">
                <Plus className="w-4 h-4" /> Add {config.label.toLowerCase().replace(/s$/, "")} entry
              </button>
            </div>
          </>
        )}
      </div>

      {/* Add modal */}
      <GlassModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={`New ${config.label.toLowerCase().replace(/s$/, "")}`}
        subtitle="Stored as structured knowledge for your twin"
      >
        <form onSubmit={onSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {config.fields.map((f) => {
            if (f.type === "checkbox") {
              return (
                <label
                  key={f.key}
                  className="sm:col-span-2 flex items-center justify-between rounded-xl border border-edge bg-black/20 px-4 py-3 cursor-pointer hover:border-neon-violet/40 transition-colors"
                >
                  <span className="text-sm text-slate-300">{f.label}</span>
                  <input
                    type="checkbox"
                    checked={checks[f.key] ?? false}
                    onChange={(e) => setChecks((c) => ({ ...c, [f.key]: e.target.checked }))}
                    className="w-4 h-4 accent-[#8b5cf6]"
                  />
                </label>
              );
            }
            if (f.type === "textarea") {
              return (
                <div key={f.key} className="sm:col-span-2">
                  <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 mb-1.5">
                    {f.label}
                    {f.required && <span className="text-neon-pink ml-1">*</span>}
                  </label>
                  <textarea
                    rows={3}
                    value={form[f.key] ?? ""}
                    onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    placeholder={f.placeholder}
                    className="input-field resize-none"
                  />
                </div>
              );
            }
            return (
              <div key={f.key}>
                <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 mb-1.5">
                  {f.label}
                  {f.required && <span className="text-fuchsia-400 ml-1">*</span>}
                </label>
                {f.type === "select" ? (
                  <select
                    value={form[f.key] ?? ""}
                    onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    className="input-field appearance-none"
                  >
                    <option value="">Select...</option>
                    {f.options?.map((opt) => (
                      <option key={opt} value={opt} className="bg-panel">
                        {opt.charAt(0).toUpperCase() + opt.slice(1)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={f.type === "number" ? "number" : f.type}
                    step={f.step}
                    required={f.required}
                    value={form[f.key] ?? ""}
                    onChange={(e) => setForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    placeholder={f.placeholder}
                    className="input-field"
                  />
                )}
              </div>
            );
          })}
          <div className="sm:col-span-2 flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              Save entry
            </button>
          </div>
        </form>
      </GlassModal>

      {/* subtle footer hint */}
      <p className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-slate-600">
        <CalendarClock className="w-3 h-3" /> Every edit lands on your timeline automatically
      </p>
    </div>
  );
}
