import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import {
  User,
  Ruler,
  Sparkles,
  NotebookPen,
  Save,
  Shirt,
  Activity,
  Camera,
  RefreshCw,
  Dna,
} from "lucide-react";
import toast from "react-hot-toast";
import { api, errMessage, type CloneProfile } from "../api/client";
import { PageHeader, GlowCard } from "../components/layout/AppLayout";

type ProfileDraft = Partial<CloneProfile>;

interface MeasurementHistoryEntry {
  id: string;
  height_cm: number | null;
  weight_kg: number | null;
  chest_cm: number | null;
  waist_cm: number | null;
  hip_cm: number | null;
  shoulder_width_cm: number | null;
  source: string;
  confidence: number | null;
  recorded_at: string;
}

interface SizeRecommendation {
  top_size: string;
  bottom_size: string;
  shoe_size_eu: number | null;
  shoe_size_us: number | null;
  fit_advice: string;
  based_on: Record<string, unknown> | string;
}

const GENDERS = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "non_binary", label: "Non-binary" },
  { value: "unspecified", label: "Unspecified" },
];

const SKIN_TONES = ["fair", "light", "medium", "olive", "tan", "deep", "rich_deep"];
const HAIR_TYPES = ["straight", "wavy", "curly", "coily"];
const HAIR_LENGTHS = ["buzz", "short", "medium", "long", "very_long"];
const FACE_SHAPES = ["oval", "round", "square", "heart", "diamond", "oblong"];

const MEASUREMENT_FIELDS: { key: keyof CloneProfile; label: string; unit: string; step?: string }[] = [
  { key: "height_cm", label: "Height", unit: "cm" },
  { key: "weight_kg", label: "Weight", unit: "kg", step: "0.1" },
  { key: "shoulder_width_cm", label: "Shoulder width", unit: "cm" },
  { key: "chest_cm", label: "Chest", unit: "cm" },
  { key: "waist_cm", label: "Waist", unit: "cm" },
  { key: "hip_cm", label: "Hip", unit: "cm" },
  { key: "arm_length_cm", label: "Arm length", unit: "cm" },
  { key: "leg_length_cm", label: "Leg length", unit: "cm" },
  { key: "inseam_cm", label: "Inseam", unit: "cm" },
  { key: "neck_cm", label: "Neck", unit: "cm" },
  { key: "thigh_cm", label: "Thigh", unit: "cm" },
  { key: "foot_size_eu", label: "Foot size", unit: "EU", step: "0.5" },
];

function num(v: string): number | null {
  if (v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Unit-suffixed numeric input */
function UnitInput({
  label,
  unit,
  value,
  step = "1",
  onChange,
}: {
  label: string;
  unit: string;
  value: number | null | undefined;
  step?: string;
  onChange: (v: number | null) => void;
}) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-slate-400 mb-1 block">{label}</span>
      <div className="relative">
        <input
          type="number"
          step={step}
          className="input-field pr-12 tabular-nums"
          value={value ?? ""}
          placeholder="—"
          onChange={(e) => onChange(num(e.target.value))}
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neon-cyan/70 font-mono pointer-events-none">
          {unit}
        </span>
      </div>
    </label>
  );
}

function SectionShell({
  icon,
  title,
  desc,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
  children: React.ReactNode;
}) {
  return (
    <GlowCard>
      <div className="flex items-center gap-3 mb-4">
        <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-edge grid place-items-center text-neon-violet">
          {icon}
        </div>
        <div>
          <h2 className="font-display font-semibold">{title}</h2>
          <p className="text-xs text-slate-500">{desc}</p>
        </div>
      </div>
      {children}
    </GlowCard>
  );
}

function SaveBar({ dirty, saving, onSave }: { dirty: boolean; saving: boolean; onSave: () => void }) {
  return (
    <div className="mt-5 flex justify-end">
      <motion.button
        whileTap={{ scale: 0.96 }}
        className="btn-primary"
        disabled={!dirty || saving}
        onClick={onSave}
      >
        {saving ? <RefreshCw size={15} className="animate-spin" /> : <Save size={15} />}
        {saving ? "Saving…" : dirty ? "Save changes" : "Saved"}
      </motion.button>
    </div>
  );
}

function ProgressRing({ value }: { value: number }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="relative w-[92px] h-[92px] shrink-0">
      <svg viewBox="0 0 80 80" className="w-full h-full -rotate-90">
        <circle cx="40" cy="40" r={r} fill="none" stroke="#241f3d" strokeWidth="7" />
        <circle
          cx="40"
          cy="40"
          r={r}
          fill="none"
          stroke="url(#ringGrad)"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (pct / 100) * c}
          style={{ transition: "stroke-dashoffset 0.8s cubic-bezier(0.22,1,0.36,1)" }}
        />
        <defs>
          <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#8b5cf6" />
            <stop offset="100%" stopColor="#22d3ee" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <span className="font-display text-lg font-bold">{Math.round(pct)}%</span>
      </div>
    </div>
  );
}

export default function CloneProfilePage() {
  const [profile, setProfile] = useState<CloneProfile | null>(null);
  const [loading, setLoading] = useState(true);

  // section drafts
  const [basics, setBasics] = useState<ProfileDraft>({});
  const [measurements, setMeasurements] = useState<ProfileDraft>({});
  const [appearance, setAppearance] = useState<ProfileDraft>({});
  const [notes, setNotes] = useState<ProfileDraft>({});

  const [savingSection, setSavingSection] = useState<string | null>(null);
  const [history, setHistory] = useState<MeasurementHistoryEntry[]>([]);
  const [sizeRec, setSizeRec] = useState<SizeRecommendation | null>(null);
  const [sizeLoading, setSizeLoading] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoUploaded, setPhotoUploaded] = useState(false);

  const uploadFacePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      await api.post("/clone/face-photo", fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setPhotoUploaded(true);
      toast.success("Encrypted face photo saved to your clone");
    } catch (err) {
      toast.error(errMessage(err, "Face photo upload failed"));
    } finally {
      setPhotoUploading(false);
    }
  };

  useEffect(() => {
    api
      .get<CloneProfile>("/clone/")
      .then((res) => {
        setProfile(res.data);
        setBasics({
          display_name: res.data.display_name,
          gender: res.data.gender,
          date_of_birth: res.data.date_of_birth,
        });
        setMeasurements(
          Object.fromEntries(MEASUREMENT_FIELDS.map((f) => [f.key, res.data[f.key]]))
        );
        setAppearance({
          skin_tone: res.data.skin_tone,
          hair_color: res.data.hair_color,
          hair_type: res.data.hair_type,
          hair_length: res.data.hair_length,
          face_shape: res.data.face_shape,
          eye_color: res.data.eye_color,
        });
        setNotes({
          posture_notes: res.data.posture_notes,
          special_notes: res.data.special_notes,
        });
      })
      .catch((err) => toast.error(errMessage(err, "Could not load your clone profile")))
      .finally(() => setLoading(false));
    api
      .get<MeasurementHistoryEntry[]>("/clone/measurements/history")
      .then((res) => setHistory(res.data))
      .catch(() => {});
  }, []);

  const patchSection = useCallback(
    async (name: string, draft: ProfileDraft) => {
      setSavingSection(name);
      try {
        const body = Object.fromEntries(
          Object.entries(draft).filter(([, v]) => v !== undefined)
        );
        const res = await api.patch<CloneProfile>("/clone/", body);
        setProfile(res.data);
        // keep drafts in sync with canonical values
        if (name === "measurements") {
          setMeasurements(Object.fromEntries(MEASUREMENT_FIELDS.map((f) => [f.key, res.data[f.key]])));
        }
        toast.success(`${name[0].toUpperCase()}${name.slice(1)} saved`);
      } catch (err) {
        toast.error(errMessage(err, "Failed to save"));
      } finally {
        setSavingSection(null);
      }
    },
    []
  );

  const loadSizeRec = useCallback(async () => {
    setSizeLoading(true);
    try {
      const res = await api.get<SizeRecommendation>("/clone/size-recommendation");
      setSizeRec(res.data);
    } catch (err) {
      toast.error(errMessage(err, "Could not compute size recommendation"));
    } finally {
      setSizeLoading(false);
    }
  }, []);

  // Live derived badges from measurement draft
  const derived = useMemo(() => {
    const h = measurements.height_cm != null ? Number(measurements.height_cm) : null;
    const w = measurements.weight_kg != null ? Number(measurements.weight_kg) : null;
    const bmi = h && w && h > 0 ? w / Math.pow(h / 100, 2) : null;

    let bodyType = "unclassified";
    const waist = measurements.waist_cm != null ? Number(measurements.waist_cm) : null;
    const hip = measurements.hip_cm != null ? Number(measurements.hip_cm) : null;
    const shoulder = measurements.shoulder_width_cm != null ? Number(measurements.shoulder_width_cm) : null;
    if (waist && hip && shoulder && h) {
      const whr = waist / hip;
      const shr = shoulder / hip;
      if (whr > 0.95 && bmi && bmi > 27) bodyType = "endomorph";
      else if (shr > 0.72 || whr < 0.78) bodyType = "mesomorph";
      else if (bmi && bmi < 21) bodyType = "ectomorph";
      else bodyType = "balanced";
    }
    const bmiLabel =
      bmi == null
        ? null
        : bmi < 18.5
        ? "Underweight"
        : bmi < 25
        ? "Healthy range"
        : bmi < 30
        ? "Overweight"
        : "Obese range";
    return { bmi, bmiLabel, bodyType };
  }, [measurements]);

  const historyData = useMemo(
    () =>
      history
        .filter((e) => e.weight_kg != null || e.waist_cm != null)
        .map((e) => ({
          date: new Date(e.recorded_at).toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          }),
          weight: e.weight_kg ?? null,
          waist: e.waist_cm ?? null,
        }))
        .slice(-12),
    [history]
  );

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-10 w-64 rounded-xl bg-panel/70" />
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-48 rounded-2xl bg-panel/60" />
        ))}
      </div>
    );
  }

  const isDirty = (a: Record<string, unknown>, b: Record<string, unknown>) =>
    JSON.stringify(a) !== JSON.stringify(b);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clone Profile"
        subtitle="Your digital twin's physical blueprint"
        icon={<Dna size={22} />}
      />

      {/* Summary strip */}
      <GlowCard className="!p-4 md:!p-5 flex flex-col sm:flex-row items-center gap-5">
        <ProgressRing value={profile?.profile_completeness ?? 0} />
        <div className="flex-1 min-w-0 text-center sm:text-left">
          <p className="font-display font-semibold text-lg">
            {profile?.display_name || "Unnamed clone"}
          </p>
          <div className="mt-2 flex flex-wrap justify-center sm:justify-start gap-2">
            {derived.bmi != null && (
              <span className="chip !border-neon-cyan/40 text-neon-cyan">
                <Activity size={12} /> BMI {derived.bmi.toFixed(1)}
                {derived.bmiLabel ? ` · ${derived.bmiLabel}` : ""}
              </span>
            )}
            <span className="chip !border-neon-violet/40 text-neon-violet capitalize">
              <Sparkles size={12} /> {derived.bodyType.replace("_", " ")}
            </span>
            <span className="chip">v{profile?.version ?? 1}</span>
          </div>
        </div>
        <AvatarSlot profile={profile ?? undefined} />
      </GlowCard>

      {/* Basics */}
      <SectionShell icon={<User size={17} />} title="Basics" desc="Identity fundamentals">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="block">
            <span className="text-xs font-medium text-slate-400 mb-1 block">Display name</span>
            <input
              className="input-field"
              value={basics.display_name ?? ""}
              placeholder="e.g. Zaira Prime"
              onChange={(e) => setBasics({ ...basics, display_name: e.target.value })}
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-400 mb-1 block">Gender</span>
            <select
              className="input-field capitalize"
              value={basics.gender ?? ""}
              onChange={(e) => setBasics({ ...basics, gender: e.target.value || null })}
            >
              <option value="">Unspecified</option>
              {GENDERS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-400 mb-1 block">Date of birth</span>
            <input
              type="date"
              className="input-field [color-scheme:dark]"
              value={basics.date_of_birth ?? ""}
              onChange={(e) => setBasics({ ...basics, date_of_birth: e.target.value || null })}
            />
          </label>
        </div>
        <SaveBar
          dirty={isDirty(basics, {
            display_name: profile?.display_name,
            gender: profile?.gender,
            date_of_birth: profile?.date_of_birth,
          })}
          saving={savingSection === "basics"}
          onSave={() => patchSection("basics", basics)}
        />
      </SectionShell>

      {/* Measurements */}
      <SectionShell
        icon={<Ruler size={17} />}
        title="Measurements"
        desc="Anthropometric blueprint — powers avatar & sizing"
      >
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {MEASUREMENT_FIELDS.map((f) => (
            <UnitInput
              key={String(f.key)}
              label={f.label}
              unit={f.unit}
              step={f.step}
              value={measurements[f.key] as number | null | undefined}
              onChange={(v) => setMeasurements((d) => ({ ...d, [f.key]: v }))}
            />
          ))}
        </div>
        <SaveBar
          dirty={
            isDirty(
              measurements,
              Object.fromEntries(
                MEASUREMENT_FIELDS.map((f) => [f.key, profile ? profile[f.key] : null])
              )
            )
          }
          saving={savingSection === "measurements"}
          onSave={() => patchSection("measurements", measurements)}
        />
      </SectionShell>

      {/* Appearance */}
      <SectionShell icon={<Sparkles size={17} />} title="Appearance" desc="Visual identity attributes">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(
            [
              { key: "skin_tone", label: "Skin tone", options: SKIN_TONES },
              { key: "hair_type", label: "Hair type", options: HAIR_TYPES },
              { key: "hair_length", label: "Hair length", options: HAIR_LENGTHS },
              { key: "face_shape", label: "Face shape", options: FACE_SHAPES },
            ] as const
          ).map((f) => (
            <label key={f.key} className="block">
              <span className="text-xs font-medium text-slate-400 mb-1 block">{f.label}</span>
              <select
                className="input-field capitalize"
                value={(appearance[f.key] as string | null) ?? ""}
                onChange={(e) =>
                  setAppearance({ ...appearance, [f.key]: e.target.value || null })
                }
              >
                <option value="">Not set</option>
                {f.options.map((o) => (
                  <option key={o} value={o}>
                    {o.replace("_", " ")}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label className="block">
            <span className="text-xs font-medium text-slate-400 mb-1 block">Hair color</span>
            <input
              className="input-field"
              placeholder="e.g. dark brown"
              value={appearance.hair_color ?? ""}
              onChange={(e) => setAppearance({ ...appearance, hair_color: e.target.value || null })}
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-400 mb-1 block">Eye color</span>
            <input
              className="input-field"
              placeholder="e.g. hazel"
              value={appearance.eye_color ?? ""}
              onChange={(e) => setAppearance({ ...appearance, eye_color: e.target.value || null })}
            />
          </label>
        </div>
        <SaveBar
          dirty={isDirty(appearance, {
            skin_tone: profile?.skin_tone,
            hair_color: profile?.hair_color,
            hair_type: profile?.hair_type,
            hair_length: profile?.hair_length,
            face_shape: profile?.face_shape,
            eye_color: profile?.eye_color,
          })}
          saving={savingSection === "appearance"}
          onSave={() => patchSection("appearance", appearance)}
        />
      </SectionShell>

      {/* Notes */}
      <SectionShell icon={<NotebookPen size={17} />} title="Notes" desc="Context for the AI layer">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs font-medium text-slate-400 mb-1 block">Posture notes</span>
            <textarea
              rows={4}
              className="input-field resize-none"
              placeholder="e.g. mild forward head posture, left shoulder slightly lower…"
              value={notes.posture_notes ?? ""}
              onChange={(e) => setNotes({ ...notes, posture_notes: e.target.value || null })}
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-400 mb-1 block">Special notes</span>
            <textarea
              rows={4}
              className="input-field resize-none"
              placeholder="e.g. old knee injury, prefers loose fits…"
              value={notes.special_notes ?? ""}
              onChange={(e) => setNotes({ ...notes, special_notes: e.target.value || null })}
            />
          </label>
        </div>
        <SaveBar
          dirty={isDirty(notes, {
            posture_notes: profile?.posture_notes,
            special_notes: profile?.special_notes,
          })}
          saving={savingSection === "notes"}
          onSave={() => patchSection("notes", notes)}
        />
      </SectionShell>

      {/* Optional Face Photo */}
      <GlowCard>
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-edge grid place-items-center text-neon-cyan">
              <Camera size={17} />
            </div>
            <div>
              <h2 className="font-display font-semibold">Face profile photo</h2>
              <p className="text-xs text-slate-500">
                {photoUploaded
                  ? "Encrypted reference photo stored securely"
                  : "Optional reference image encrypted at rest for avatar personalization"}
              </p>
            </div>
          </div>
          <label className="btn-secondary cursor-pointer">
            <Camera size={14} />
            {photoUploading ? "Uploading…" : "Upload photo"}
            <input
              type="file"
              accept="image/*"
              onChange={(e) => void uploadFacePhoto(e)}
              disabled={photoUploading}
              className="hidden"
            />
          </label>
        </div>
      </GlowCard>

      {/* Size recommendation */}
      <GlowCard>
        <div className="flex items-center justify-between flex-wrap gap-4 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-edge grid place-items-center text-neon-pink">
              <Shirt size={17} />
            </div>
            <div>
              <h2 className="font-display font-semibold">Size recommendation</h2>
              <p className="text-xs text-slate-500">
                {sizeRec?.based_on
                  ? typeof sizeRec.based_on === "object"
                    ? `Based on: chest ${sizeRec.based_on.chest_cm ?? "—"} cm, waist ${sizeRec.based_on.waist_cm ?? "—"} cm`
                    : String(sizeRec.based_on)
                  : "Computed from your current measurements"}
              </p>
            </div>
          </div>
          <button className="btn-secondary" onClick={loadSizeRec} disabled={sizeLoading}>
            <RefreshCw size={14} className={sizeLoading ? "animate-spin" : ""} />
            {sizeLoading ? "Computing…" : sizeRec ? "Recompute" : "Compute sizes"}
          </button>
        </div>
        {sizeRec ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4"
          >
            {[
              { label: "Tops", value: sizeRec.top_size },
              { label: "Bottoms", value: sizeRec.bottom_size },
              { label: "Shoe EU", value: sizeRec.shoe_size_eu ?? "—" },
              { label: "Shoe US", value: sizeRec.shoe_size_us ?? "—" },
            ].map((s) => (
              <div key={s.label} className="rounded-xl bg-white/[0.03] border border-edge p-4 text-center">
                <p className="text-xs text-slate-500 mb-1">{s.label}</p>
                <p className="font-display text-xl font-bold neon-text">{s.value}</p>
              </div>
            ))}
          </motion.div>
        ) : null}
        {sizeRec?.fit_advice && (
          <p className="text-sm text-slate-400 leading-relaxed border-l-2 border-neon-violet/50 pl-3">
            {sizeRec.fit_advice}
          </p>
        )}
      </GlowCard>

      {/* Measurement history */}
      {historyData.length > 0 && (
        <GlowCard delay={0.05}>
          <div className="flex items-center gap-3 mb-4">
            <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-edge grid place-items-center text-neon-cyan">
              <Activity size={17} />
            </div>
            <div>
              <h2 className="font-display font-semibold">Measurement history</h2>
              <p className="text-xs text-slate-500">Weight (kg) and waist (cm) over time</p>
            </div>
          </div>
          <div className="h-56 -ml-2">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={historyData} margin={{ top: 6, right: 6, bottom: 0, left: -18 }}>
                <CartesianGrid stroke="#241f3d" strokeDasharray="3 6" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: "#64748b", fontSize: 11 }} stroke="#241f3d" />
                <YAxis yAxisId="w" tick={{ fill: "#8b5cf6aa", fontSize: 11 }} stroke="#241f3d" />
                <YAxis yAxisId="t" orientation="right" tick={{ fill: "#22d3eeaa", fontSize: 11 }} stroke="#241f3d" />
                <Tooltip
                  contentStyle={{
                    background: "rgba(19,16,36,0.94)",
                    border: "1px solid rgba(139,92,246,0.35)",
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
                <Line
                  yAxisId="w"
                  type="monotone"
                  dataKey="weight"
                  name="Weight kg"
                  stroke="#8b5cf6"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: "#8b5cf6" }}
                  connectNulls
                />
                <Line
                  yAxisId="t"
                  type="monotone"
                  dataKey="waist"
                  name="Waist cm"
                  stroke="#22d3ee"
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: "#22d3ee" }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </GlowCard>
      )}
    </div>
  );
}

// Lazy avatar slot — kept local so the 3D bundle only loads with the page
const AvatarCanvas = lazy(() => import("../components/clone/AvatarCanvas"));

function AvatarSlot({ profile }: { profile?: Partial<CloneProfile> }) {
  return (
    <div className="w-28 h-28 rounded-2xl overflow-hidden glass shrink-0">
      <Suspense fallback={<div className="w-full h-full grid place-items-center"><RefreshCw size={16} className="animate-spin text-neon-violet" /></div>}>
        <AvatarCanvas profile={profile ?? {}} />
      </Suspense>
    </div>
  );
}
