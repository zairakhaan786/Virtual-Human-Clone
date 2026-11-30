import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import {
  BarChart3,
  CloudSun,
  Heart,
  Layers,
  Loader2,
  MapPin,
  Plus,
  Scale,
  Shirt,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
  Wallet,
} from "lucide-react";
import { api, errMessage, type CloneProfile } from "../api/client";
import { useCurrency } from "../context/CurrencyContext";
import { PageHeader } from "../components/layout/AppLayout";
import { GlassModal } from "../components/dashboard/GlassModal";
import { TagChipInput } from "../components/fashion/TagChipInput";
import type { AvatarGarmentOverlay } from "../components/clone/AvatarCanvas";

const AvatarCanvas = lazy(() => import("../components/clone/AvatarCanvas"));

// ------------------------------------------------------------------ types

interface Preferences {
  favorite_colors: string[];
  disliked_colors: string[];
  brands: string[];
  preferred_fabrics: string[];
  avoid_fabrics: string[];
  style_vibes: string[];
  budget_tier: string;
  occasions: string[];
  notes: string;
}

const EMPTY_PREFS: Preferences = {
  favorite_colors: [],
  disliked_colors: [],
  brands: [],
  preferred_fabrics: [],
  avoid_fabrics: [],
  style_vibes: [],
  budget_tier: "mid",
  occasions: [],
  notes: "",
};

interface WardrobeItem {
  id: number | string;
  name: string;
  category: string | null;
  brand: string | null;
  size: string | null;
  color: string | null;
  fabric: string | null;
  fit_rating: number | null;
  is_favorite: boolean;
  purchase_url: string | null;
}

interface OutfitPiece {
  item: string;
  type: string;
}

interface Outfit {
  name: string;
  pieces: OutfitPiece[];
  season: string;
  weather_layer?: string;
  body_type_tip?: string;
  brand_suggestions?: string[];
  budget_tier?: string;
  estimated_price_inr?: number;
  estimated_price?: number;
  currency?: string;
  symbol?: string;
  rule_key_item?: string;
}

interface RecommendationResult {
  outfits: Outfit[];
  weather?: { temperature_c?: number | null; wind_kmh?: number | null } | string | null;
  season?: string | null;
  size_advice?: string | null;
  currency?: string;
  rule_matches?: { rule_id?: string; category?: string; key_item?: string; confidence_score?: number }[];
  engine?: string | null;
}

type Tab = "profile" | "wardrobe" | "recommendations" | "brands" | "analytics" | "tryon";

const BUDGET_TIERS = ["budget", "mid", "premium", "luxury"];
const OCCASION_OPTIONS = ["casual", "work", "formal", "party", "date night", "travel", "sport"];

const WARDROBE_CATEGORIES = [
  "tops",
  "bottoms",
  "dresses",
  "outerwear",
  "shoes",
  "accessories",
];

// ------------------------------------------------------------------ component

export default function FashionPage() {
  const [tab, setTab] = useState<Tab>("profile");

  return (
    <div>
      <PageHeader
        title="Fashion AI"
        subtitle="Your style, decoded and recommended"
        icon={<Shirt className="w-5 h-5" />}
      />

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1 p-1 rounded-xl bg-black/30 border border-edge/70 mb-6">
        {(
          [
            { id: "profile", label: "Style profile" },
            { id: "wardrobe", label: "Wardrobe" },
            { id: "recommendations", label: "For you" },
            { id: "brands", label: "Brand Compare" },
            { id: "analytics", label: "Budget & Analytics" },
            { id: "tryon", label: "Virtual Try-On" },
          ] as const
        ).map(({ id, label }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`relative py-2 px-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === id ? "text-white" : "text-slate-400 hover:text-slate-200"
            }`}
          >
            {tab === id && (
              <motion.span
                layoutId="fashion-tab-pill"
                className="absolute inset-0 rounded-lg bg-gradient-to-r from-neon-violet/30 to-neon-cyan/15 border border-neon-violet/40"
                transition={{ type: "spring", bounce: 0.25, duration: 0.5 }}
              />
            )}
            <span className="relative z-10">{label}</span>
          </button>
        ))}
      </div>

      {tab === "profile" && <StyleProfileTab />}
      {tab === "wardrobe" && <WardrobeTab />}
      {tab === "recommendations" && <RecommendationsTab />}
      {tab === "brands" && <BrandCompareTab />}
      {tab === "analytics" && <BudgetAnalyticsTab />}
      {tab === "tryon" && <VirtualTryOnTab />}
    </div>
  );
}

// ------------------------------------------------------------------ style profile

function StyleProfileTab() {
  const [prefs, setPrefs] = useState<Preferences>(EMPTY_PREFS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .get<Partial<Preferences>>("/fashion/preferences")
      .then((res) => setPrefs({ ...EMPTY_PREFS, ...res.data }))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await api.put("/fashion/preferences", prefs);
      toast.success("Style profile saved");
    } catch (err) {
      toast.error(errMessage(err, "Could not save preferences"));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <SkeletonBlock />;

  const set = (patch: Partial<Preferences>) => setPrefs((p) => ({ ...p, ...patch }));

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="glass p-6 space-y-5"
    >
      <TagChipInput label="Favorite colors" values={prefs.favorite_colors} onChange={(v) => set({ favorite_colors: v })} placeholder="e.g. sage green" />
      <TagChipInput label="Disliked colors" values={prefs.disliked_colors} onChange={(v) => set({ disliked_colors: v })} placeholder="e.g. neon orange" />
      <TagChipInput label="Brands you love" values={prefs.brands} onChange={(v) => set({ brands: v })} placeholder="e.g. COS" />
      <TagChipInput label="Preferred fabrics" values={prefs.preferred_fabrics} onChange={(v) => set({ preferred_fabrics: v })} placeholder="e.g. merino wool" />
      <TagChipInput label="Fabrics to avoid" values={prefs.avoid_fabrics} onChange={(v) => set({ avoid_fabrics: v })} placeholder="e.g. polyester" />
      <TagChipInput label="Style vibes" values={prefs.style_vibes} onChange={(v) => set({ style_vibes: v })} placeholder="e.g. minimalist techwear" />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <div>
          <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 mb-1.5">
            Budget tier
          </label>
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-black/25 border border-edge/70">
            {BUDGET_TIERS.map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => set({ budget_tier: tier })}
                className={`py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                  prefs.budget_tier === tier
                    ? "bg-gradient-to-r from-neon-violet to-fuchsia-600 text-white shadow-glow"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {tier}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 mb-1.5">
            Go-to occasions
          </label>
          <div className="flex flex-wrap gap-1.5">
            {OCCASION_OPTIONS.map((occ) => {
              const active = prefs.occasions.includes(occ);
              return (
                <button
                  key={occ}
                  type="button"
                  onClick={() =>
                    set({
                      occasions: active
                        ? prefs.occasions.filter((o) => o !== occ)
                        : [...prefs.occasions, occ],
                    })
                  }
                  className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition-all active:scale-95 ${
                    active
                      ? "border-neon-cyan/50 bg-neon-cyan/10 text-neon-cyan"
                      : "chip hover:border-neon-cyan/40"
                  }`}
                >
                  {occ}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 mb-1.5">
          Notes for your stylist AI
        </label>
        <textarea
          rows={3}
          value={prefs.notes ?? ""}
          onChange={(e) => set({ notes: e.target.value })}
          placeholder="Anything else your twin should know about how you dress..."
          className="input-field resize-none"
        />
      </div>

      <div className="flex justify-end">
        <button onClick={save} disabled={saving} className="btn-primary">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save profile"}
        </button>
      </div>
    </motion.div>
  );
}

// ------------------------------------------------------------------ wardrobe

function WardrobeTab() {
  const [items, setItems] = useState<WardrobeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    api
      .get<WardrobeItem[] | { items: WardrobeItem[] }>("/fashion/wardrobe")
      .then((res) => {
        const d = res.data;
        setItems(Array.isArray(d) ? d : (d.items ?? []));
      })
      .catch(() => toast.error("Could not load wardrobe"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const onDelete = async (id: number | string) => {
    try {
      await api.delete(`/fashion/wardrobe/${id}`);
      setItems((prev) => prev.filter((it) => String(it.id) !== String(id)));
      toast.success("Item removed");
    } catch (err) {
      toast.error(errMessage(err, "Could not remove item"));
    }
  };

  return (
    <>
      <div className="flex justify-end mb-4">
        <button onClick={() => setModalOpen(true)} className="btn-primary">
          <Plus className="w-4 h-4" /> Add item
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="glass h-44 animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="glass flex flex-col items-center gap-3 py-16 text-center">
          <Shirt className="w-8 h-8 text-slate-500" />
          <p className="text-slate-400">Your digital wardrobe is empty — hang something up.</p>
          <button onClick={() => setModalOpen(true)} className="btn-secondary mt-1">
            <Plus className="w-4 h-4" /> Add first item
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {items.map((item, i) => (
            <motion.div
              key={String(item.id)}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(i * 0.05, 0.4), duration: 0.35 }}
              className="glass glass-hover p-4 group relative"
            >
              <div className="flex items-start justify-between gap-2 mb-2.5">
                <span className="chip capitalize !px-2 !py-0.5">{item.category ?? "other"}</span>
                {item.is_favorite && <Heart className="w-4 h-4 text-fuchsia-400 fill-fuchsia-400/40" />}
              </div>
              <h3 className="font-display font-semibold text-sm truncate">{item.name}</h3>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                {[item.brand, item.size].filter(Boolean).join(" · ") || "No brand / size"}
              </p>
              <div className="flex flex-wrap gap-1 mt-2.5">
                {item.color && <span className="chip !px-2 !py-0.5 capitalize">{item.color}</span>}
                {item.fabric && <span className="chip !px-2 !py-0.5 capitalize">{item.fabric}</span>}
                {item.fit_rating != null && (
                  <span className="chip !px-2 !py-0.5 border-neon-green/40 text-neon-green">
                    fit {item.fit_rating}/5
                  </span>
                )}
              </div>
              <div className="mt-3 flex items-center justify-between">
                {item.purchase_url ? (
                  <a
                    href={item.purchase_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-neon-cyan hover:text-white transition-colors"
                  >
                    <ShoppingBag className="w-3 h-3" /> Re-buy
                  </a>
                ) : (
                  <span />
                )}
                <button
                  onClick={() => onDelete(item.id)}
                  aria-label={`Delete ${item.name}`}
                  className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg text-slate-500 hover:text-red-400 transition-all"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      <AddWardrobeModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={(item) => {
          setItems((prev) => [item, ...prev]);
        }}
        saving={saving}
        setSaving={setSaving}
      />
    </>
  );
}

interface AddWardrobeModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (item: WardrobeItem) => void;
  saving: boolean;
  setSaving: (v: boolean) => void;
}

function AddWardrobeModal({ open, onClose, onSaved, saving, setSaving }: AddWardrobeModalProps) {
  const [form, setForm] = useState({
    name: "",
    category: WARDROBE_CATEGORIES[0],
    brand: "",
    size: "",
    color: "",
    fabric: "",
    fit_rating: "",
    is_favorite: false,
    purchase_url: "",
  });

  const setField = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  const submit = async () => {
    if (!form.name.trim()) {
      toast.error("Give the item a name");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        category: form.category,
        brand: form.brand.trim() || null,
        size: form.size.trim() || null,
        color: form.color.trim() || null,
        fabric: form.fabric.trim() || null,
        fit_rating: form.fit_rating ? Number(form.fit_rating) : null,
        is_favorite: form.is_favorite,
        purchase_url: form.purchase_url.trim() || null,
      };
      const res = await api.post<WardrobeItem>("/fashion/wardrobe", payload);
      toast.success("Added to wardrobe");
      onSaved(res.data ?? { ...payload, id: Date.now(), is_favorite: payload.is_favorite });
      setForm({
        name: "",
        category: WARDROBE_CATEGORIES[0],
        brand: "",
        size: "",
        color: "",
        fabric: "",
        fit_rating: "",
        is_favorite: false,
        purchase_url: "",
      });
      onClose();
    } catch (err) {
      toast.error(errMessage(err, "Could not add item"));
    } finally {
      setSaving(false);
    }
  };

  const simpleFields: { key: keyof typeof form; label: string; placeholder: string; type?: string }[] = [
    { key: "brand", label: "Brand", placeholder: "COS" },
    { key: "size", label: "Size", placeholder: "M / 32" },
    { key: "color", label: "Color", placeholder: "charcoal" },
    { key: "fabric", label: "Fabric", placeholder: "cotton" },
  ];

  return (
    <GlassModal open={open} onClose={onClose} title="New wardrobe item" subtitle="Teach your twin what you own">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="space-y-4"
      >
        <div>
          <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 mb-1.5">Name *</label>
          <input
            value={form.name}
            onChange={(e) => setField({ name: e.target.value })}
            placeholder="Black merino crewneck"
            className="input-field"
          />
        </div>

        <div>
          <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 mb-1.5">Category</label>
          <div className="flex flex-wrap gap-1.5">
            {WARDROBE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setField({ category: cat })}
                className={`rounded-full border px-3 py-1 text-xs font-medium capitalize transition-all active:scale-95 ${
                  form.category === cat
                    ? "border-neon-violet/50 bg-neon-violet/10 text-neon-violet"
                    : "chip hover:border-neon-violet/40"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {simpleFields.map(({ key, label, placeholder }) => (
            <div key={key}>
              <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 mb-1.5">
                {label}
              </label>
              <input
                value={String(form[key])}
                onChange={(e) => setField({ [key]: e.target.value } as Partial<typeof form>)}
                placeholder={placeholder}
                className="input-field"
              />
            </div>
          ))}
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 mb-1.5">
              Fit rating (1-5)
            </label>
            <input
              type="number"
              min={1}
              max={5}
              value={form.fit_rating}
              onChange={(e) => setField({ fit_rating: e.target.value })}
              placeholder="4"
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 mb-1.5">
              Purchase URL
            </label>
            <input
              value={form.purchase_url}
              onChange={(e) => setField({ purchase_url: e.target.value })}
              placeholder="https://..."
              className="input-field"
            />
          </div>
        </div>

        <label className="flex items-center justify-between rounded-xl border border-edge bg-black/20 px-4 py-3 cursor-pointer hover:border-fuchsia-400/40 transition-colors">
          <span className="text-sm text-slate-300">Mark as favorite</span>
          <input
            type="checkbox"
            checked={form.is_favorite}
            onChange={(e) => setField({ is_favorite: e.target.checked })}
            className="w-4 h-4 accent-[#f472b6]"
          />
        </label>

        <div className="flex justify-end gap-3 pt-1">
          <button type="button" onClick={onClose} className="btn-secondary">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="btn-primary">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Add item"}
          </button>
        </div>
      </form>
    </GlassModal>
  );
}

// ------------------------------------------------------------------ recommendations

function RecommendationsTab() {
  const { currency, formatDualPrice } = useCurrency();
  const [occasion, setOccasion] = useState<string>("casual");
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [result, setResult] = useState<RecommendationResult | null>(null);
  const [loadingRec, setLoadingRec] = useState(false);
  const [stylingNote, setStylingNote] = useState<string>("");
  const [noteBusy, setNoteBusy] = useState(false);

  const locate = () => {
    if (!navigator.geolocation) {
      toast.error("Geolocation is not available in this browser");
      return;
    }
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        setGeoBusy(false);
        toast.success("Location locked — weather-aware picks enabled");
      },
      () => {
        setGeoBusy(false);
        toast.error("Could not get your location");
      },
      { timeout: 8000 }
    );
  };

  const fetchRecs = async (withNote = false) => {
    setLoadingRec(true);
    if (withNote) setNoteBusy(true);
    setStylingNote("");
    try {
      const body: Record<string, unknown> = { occasion, currency };
      if (coords) {
        body.latitude = coords.lat;
        body.longitude = coords.lon;
      }
      const res = await api.post<RecommendationResult & { ai_styling_note?: string }>(
        withNote ? "/fashion/styling-consultation" : "/fashion/outfit-recommendation",
        body
      );
      setResult(res.data);
      if (withNote) {
        setStylingNote(res.data.ai_styling_note ?? "Your stylist stayed silent — try again.");
        toast.success("Styling note ready");
      }
    } catch (err) {
      toast.error(errMessage(err, "Recommendation engine unavailable"));
    } finally {
      setLoadingRec(false);
      setNoteBusy(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-6"
    >
      {/* Controls */}
      <div className="glass p-5 flex flex-col md:flex-row md:items-end gap-4 md:gap-6">
        <div className="flex-1 min-w-0">
          <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 mb-2">
            Occasion
          </label>
          <div className="flex flex-wrap gap-1.5">
            {OCCASION_OPTIONS.map((occ) => (
              <button
                key={occ}
                onClick={() => setOccasion(occ)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold capitalize transition-all active:scale-95 ${
                  occasion === occ
                    ? "border-transparent text-white bg-gradient-to-r from-neon-violet to-fuchsia-600 shadow-glow"
                    : "chip hover:border-neon-violet/40"
                }`}
              >
                {occ}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button onClick={locate} disabled={geoBusy} className="btn-secondary">
            {geoBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4" />}
            {coords ? `${coords.lat.toFixed(2)}, ${coords.lon.toFixed(2)}` : "Use my weather"}
          </button>
          <button onClick={() => fetchRecs(false)} disabled={loadingRec} className="btn-primary">
            {loadingRec ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            Recommend
          </button>
        </div>
      </div>

      {result && (
        <>
          {/* Size advice banner */}
          {result.size_advice && (
            <div className="rounded-2xl border border-neon-cyan/40 bg-neon-cyan/[0.07] backdrop-blur-xl px-5 py-4 shadow-glow-cyan">
              <p className="text-sm text-slate-200 leading-relaxed">
                <span className="font-display font-bold neon-text mr-2">Size intelligence</span>
                {result.size_advice}
              </p>
            </div>
          )}

          <div className="flex flex-wrap gap-2 text-xs">
            {result.season && <span className="chip border-neon-violet/40 text-neon-violet">Season: {result.season}</span>}
            {result.weather && (
              <span className="chip border-neon-cyan/40 text-neon-cyan">
                <CloudSun className="w-3 h-3" />{" "}
                {typeof result.weather === "object"
                  ? `${result.weather.temperature_c != null ? `${result.weather.temperature_c}°C` : "Weather data"}${result.weather.wind_kmh != null ? ` · ${result.weather.wind_kmh} km/h` : ""}`
                  : result.weather}
              </span>
            )}
            {result.engine && <span className="chip">Engine: {result.engine}</span>}
          </div>

          {/* Outfit cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {result.outfits.map((outfit, i) => (
              <motion.div
                key={`${outfit.name}-${i}`}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.08, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                className="glass glass-hover p-5"
              >
                <div className="flex items-start justify-between gap-3 mb-3.5">
                  <h3 className="font-display font-bold">{outfit.name}</h3>
                  {outfit.season && <span className="chip border-neon-violet/40 text-neon-violet capitalize">{outfit.season}</span>}
                </div>
                <ul className="space-y-2 mb-3.5">
                  {(outfit.pieces ?? []).map((piece, j) => (
                    <li key={j} className="flex items-center gap-2.5 text-sm">
                      <Shirt className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span className="capitalize text-slate-300">{piece.item}</span>
                      {piece.type && piece.type !== piece.item && (
                        <span className="text-[11px] uppercase tracking-wider text-slate-600 ml-auto">{piece.type}</span>
                      )}
                    </li>
                  ))}
                </ul>
                {outfit.weather_layer && (
                  <p className="text-xs text-slate-400 leading-relaxed">
                    <CloudSun className="inline w-3.5 h-3.5 mr-1.5 -mt-0.5 text-neon-cyan" />
                    {outfit.weather_layer}
                  </p>
                )}
                {outfit.body_type_tip && (
                  <p className="mt-2 rounded-lg border border-edge/70 bg-black/20 px-3 py-2 text-xs text-slate-300 leading-relaxed">
                    <Sparkles className="inline w-3 h-3 mr-1.5 -mt-0.5 text-fuchsia-400" />
                    {outfit.body_type_tip}
                  </p>
                )}
                {(outfit.brand_suggestions?.length ?? 0) > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {outfit.brand_suggestions!.map((b) => (
                      <span key={b} className="chip !py-0.5">{b}</span>
                    ))}
                  </div>
                )}
                {(outfit.budget_tier || outfit.estimated_price_inr != null) && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] uppercase tracking-wider text-slate-500">
                    <span>
                      Budget: <span className="capitalize text-slate-300">{outfit.budget_tier ?? "mid"}</span>
                    </span>
                    {outfit.estimated_price_inr != null && (
                      <span className="text-neon-cyan font-mono">
                        Est. {formatDualPrice(outfit.estimated_price_inr)}
                      </span>
                    )}
                  </div>
                )}
                {outfit.rule_key_item && (
                  <p className="mt-1.5 text-[11px] text-slate-400">
                    Rule spotlight: <span className="text-slate-200 font-medium">{outfit.rule_key_item}</span>
                  </p>
                )}
              </motion.div>
            ))}
          </div>

          {/* AI styling note */}
          <div className="flex flex-col items-start gap-3">
            <button
              onClick={() => fetchRecs(true)}
              disabled={noteBusy || loadingRec}
              className="btn-secondary"
            >
              {noteBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              Ask for an AI styling note
            </button>
            {stylingNote && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="glass w-full p-5"
              >
                <p className="font-display font-bold text-sm mb-2 neon-text">Your stylist says</p>
                <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">{stylingNote}</p>
              </motion.div>
            )}
          </div>
        </>
      )}

      {!result && !loadingRec && (
        <div className="glass flex flex-col items-center gap-3 py-16 text-center">
          <Sparkles className="w-8 h-8 text-fuchsia-400" />
          <p className="text-slate-400 max-w-sm">
            Pick an occasion, optionally share your location for weather-aware layers, then hit recommend.
          </p>
        </div>
      )}
    </motion.div>
  );
}

function SkeletonBlock() {
  return <div className="glass h-96 animate-pulse" />;
}

// ------------------------------------------------------------------ brand comparison

interface BrandSummary {
  brand: string;
  item_count: number;
  avg_price: number;
  avg_price_inr: number;
  avg_quality_rating: number;
  avg_popularity_score: number;
  sizing_note: string;
}

interface CatalogCompareItem {
  id: string;
  name: string;
  brand: string;
  category: string;
  price_inr: number;
  price: number;
  currency: string;
  symbol: string;
  quality_rating: number;
  popularity_score: number;
  fit_profile: string;
  recommended_size: string;
  body_type_match: boolean;
  fabric: string;
  sizing_note: string;
}

interface BrandCompareResponse {
  currency: string;
  symbol: string;
  body_type: string;
  recommended_top_size: string | null;
  recommended_bottom_size: string | null;
  brand_summaries: BrandSummary[];
  items: CatalogCompareItem[];
}

function BrandCompareTab() {
  const { currency, formatDualPrice } = useCurrency();
  const [category, setCategory] = useState<string>("all");
  const [maxBudgetInr, setMaxBudgetInr] = useState<string>("");
  const [data, setData] = useState<BrandCompareResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string | number> = { currency };
      if (category !== "all") params.category = category;
      if (maxBudgetInr && Number(maxBudgetInr) > 0) params.max_budget_inr = Number(maxBudgetInr);
      const res = await api.get<BrandCompareResponse>("/fashion/brands/compare", { params });
      setData(res.data);
    } catch (err) {
      toast.error(errMessage(err, "Could not load brand comparison"));
    } finally {
      setLoading(false);
    }
  }, [category, currency, maxBudgetInr]);

  useEffect(() => {
    void load();
  }, [load]);

  const cats = ["all", "casual", "formal", "festive", "party", "outerwear", "sporty"];

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="glass p-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <label className="block text-xs uppercase tracking-wider text-slate-500 mb-2">Category</label>
          <div className="flex flex-wrap gap-1.5">
            {cats.map((c) => (
              <button
                key={c}
                onClick={() => setCategory(c)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold capitalize ${
                  category === c
                    ? "border-transparent bg-gradient-to-r from-neon-violet to-fuchsia-600 text-white"
                    : "chip hover:border-neon-violet/40"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-end gap-3">
          <div>
            <label className="block text-xs uppercase tracking-wider text-slate-500 mb-1">
              Max Budget (INR ₹)
            </label>
            <input
              type="number"
              min={500}
              step={500}
              value={maxBudgetInr}
              onChange={(e) => setMaxBudgetInr(e.target.value)}
              placeholder="e.g. 5000"
              className="input-field w-36"
            />
          </div>
          <button onClick={() => void load()} className="btn-secondary">
            <Scale className="w-4 h-4" /> Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <SkeletonBlock />
      ) : data ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {data.brand_summaries.slice(0, 4).map((b) => (
              <div key={b.brand} className="glass p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-sm">{b.brand}</h3>
                  <span className="chip !text-[10px] !border-neon-cyan/40 !text-neon-cyan">
                    ★ {b.avg_quality_rating}
                  </span>
                </div>
                <p className="text-lg font-display font-bold neon-text">
                  Avg {formatDualPrice(b.avg_price_inr)}
                </p>
                <p className="text-xs text-slate-400">Popularity: {b.avg_popularity_score}/100</p>
                <p className="text-[11px] text-slate-500 leading-snug">{b.sizing_note}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.items.map((item) => (
              <div key={item.id} className="glass glass-hover p-5 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs uppercase tracking-wider text-neon-cyan font-semibold">
                        {item.brand} · {item.category}
                      </p>
                      <h4 className="font-display font-semibold mt-0.5">{item.name}</h4>
                    </div>
                    <span className="chip !px-2 !py-0.5 !text-[10px] font-bold">
                      Size {item.recommended_size}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-2">{item.fabric} · {item.fit_profile} fit</p>
                  <p className="text-[11px] text-slate-500 mt-1">{item.sizing_note}</p>
                </div>
                <div className="pt-3 border-t border-edge/50 flex items-center justify-between text-xs">
                  <span className="font-display font-bold text-base text-slate-100">
                    {formatDualPrice(item.price_inr)}
                  </span>
                  <div className="flex items-center gap-2">
                    {item.body_type_match && (
                      <span className="chip !border-emerald-400/40 !text-emerald-300 !text-[10px]">
                        Body match
                      </span>
                    )}
                    <span className="text-slate-400 flex items-center gap-1">
                      <Star className="w-3 h-3 text-amber-300" /> {item.quality_rating}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : null}
    </motion.div>
  );
}

// ------------------------------------------------------------------ budget & analytics

interface AffordabilityResult {
  predicted_tier: string;
  verdict: string;
  budget_share_pct: number;
  advice: string;
  recommended_brands: string[];
  model_backend: string;
}

interface AnalyticsResponse {
  currency: string;
  symbol: string;
  budget_tier: string;
  monthly_target: number;
  wardrobe_summary: {
    total_items: number;
    favorites: number;
    avg_fit_rating: number | null;
  };
  budget_vs_spending: { month: string; budget: number; spent: number }[];
  brand_popularity: { brand: string; score: number; wardrobe_items: number }[];
  trending_items: { item: string; category: string; rule_matches: number; momentum: string }[];
  rules_analyzed: number;
}

function BudgetAnalyticsTab() {
  const { currency, symbol, formatDualPrice } = useCurrency();
  const [monthlyBudgetInr, setMonthlyBudgetInr] = useState("6000");
  const [itemPriceInr, setItemPriceInr] = useState("2999");
  const [purchasesYear, setPurchasesYear] = useState("10");
  const [affResult, setAffResult] = useState<AffordabilityResult | null>(null);
  const [affBusy, setAffBusy] = useState(false);

  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api
      .get<AnalyticsResponse>("/fashion/analytics", { params: { currency } })
      .then((res) => setAnalytics(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [currency]);

  const checkAffordability = async (e: React.FormEvent) => {
    e.preventDefault();
    setAffBusy(true);
    try {
      const res = await api.post<AffordabilityResult>("/fashion/affordability", {
        monthly_budget_inr: Number(monthlyBudgetInr),
        item_price_inr: Number(itemPriceInr),
        purchases_per_year: Number(purchasesYear),
        currency,
      });
      setAffResult(res.data);
    } catch (err) {
      toast.error(errMessage(err, "Affordability check failed"));
    } finally {
      setAffBusy(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      {/* Affordability Predictor */}
      <div className="glass p-6 space-y-4">
        <div className="flex items-center gap-3">
          <Wallet className="w-5 h-5 text-neon-cyan" />
          <div>
            <h2 className="font-display font-semibold">ML Affordability Predictor</h2>
            <p className="text-xs text-slate-500">
              Ensemble classifier (Random Forest + XGBoost/GB + Logistic Regression)
            </p>
          </div>
        </div>

        <form onSubmit={checkAffordability} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Monthly Budget (INR ₹)</label>
            <input
              type="number"
              min={100}
              value={monthlyBudgetInr}
              onChange={(e) => setMonthlyBudgetInr(e.target.value)}
              className="input-field"
              required
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Item Price (INR ₹)</label>
            <input
              type="number"
              min={50}
              value={itemPriceInr}
              onChange={(e) => setItemPriceInr(e.target.value)}
              className="input-field"
              required
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Purchases / Year</label>
            <input
              type="number"
              min={1}
              max={200}
              value={purchasesYear}
              onChange={(e) => setPurchasesYear(e.target.value)}
              className="input-field"
              required
            />
          </div>
          <button type="submit" disabled={affBusy} className="btn-primary justify-center">
            {affBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Predict affordability"}
          </button>
        </form>

        {affResult && (
          <div className="rounded-xl border border-neon-cyan/30 bg-neon-cyan/[0.05] p-4 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <p className="text-xs text-slate-400">Predicted Tier</p>
              <p className="font-display text-lg font-bold capitalize neon-text">{affResult.predicted_tier}</p>
              <p className="text-[11px] text-slate-500">Engine: {affResult.model_backend}</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Verdict ({affResult.budget_share_pct}% of monthly budget)</p>
              <p className="font-display text-lg font-bold capitalize text-slate-100">
                {affResult.verdict.replace("_", " ")}
              </p>
              <p className="text-xs text-slate-300 mt-0.5">{formatDualPrice(Number(itemPriceInr))}</p>
            </div>
            <div>
              <p className="text-xs text-slate-400 mb-1">Recommended Brands</p>
              <div className="flex flex-wrap gap-1.5">
                {affResult.recommended_brands.map((b) => (
                  <span key={b} className="chip !py-0.5">{b}</span>
                ))}
              </div>
              <p className="text-xs text-slate-400 mt-2">{affResult.advice}</p>
            </div>
          </div>
        )}
      </div>

      {/* Retail Analytics */}
      {loading ? (
        <SkeletonBlock />
      ) : analytics ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="glass p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display font-semibold flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-neon-violet" /> Budget vs Estimated Spend ({symbol})
              </h3>
              <span className="chip capitalize">{analytics.budget_tier} tier</span>
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={analytics.budget_vs_spending}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip />
                  <Line type="monotone" dataKey="budget" stroke="#22d3ee" strokeWidth={2} name={`Budget (${symbol})`} />
                  <Line type="monotone" dataKey="spent" stroke="#a855f7" strokeWidth={2} name={`Spent (${symbol})`} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="glass p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display font-semibold">Brand Popularity & Wardrobe Alignment</h3>
              <span className="chip">{analytics.rules_analyzed} rules</span>
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.brand_popularity.slice(0, 6)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                  <XAxis dataKey="brand" stroke="#94a3b8" fontSize={10} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip />
                  <Bar dataKey="score" fill="#8b5cf6" radius={[6, 6, 0, 0]} name="Affinity Score" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="glass p-5 lg:col-span-2">
            <h3 className="font-display font-semibold mb-3">
              Trending Items (Matched from {analytics.rules_analyzed} Style Rules)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {analytics.trending_items.map((t) => (
                <div key={`${t.item}-${t.category}`} className="rounded-xl border border-edge bg-black/20 px-4 py-3 flex items-center justify-between">
                  <div>
                    <p className="font-medium text-sm">{t.item}</p>
                    <p className="text-xs text-slate-500 capitalize">{t.category} · {t.rule_matches} matches</p>
                  </div>
                  <span className="chip !border-emerald-400/40 !text-emerald-300">{t.momentum}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </motion.div>
  );
}

// ------------------------------------------------------------------ virtual try-on

interface TryOnResult {
  size_tested: string;
  recommended_size: string;
  fit_profile: string;
  category: string;
  fit_score: number;
  verdict: string;
  skin_tone_harmony: string;
  zones: {
    zone: string;
    body_cm: number;
    garment_cm: number;
    ease_cm: number;
    status: string;
    measured: boolean;
  }[];
  avatar_overlay: {
    category: string;
    color: string;
    fit_score: number;
    zone_status: Record<string, string>;
  };
}

function VirtualTryOnTab() {
  const [profile, setProfile] = useState<Partial<CloneProfile>>({});
  const [category, setCategory] = useState("tops");
  const [size, setSize] = useState("M");
  const [fitProfile, setFitProfile] = useState<"slim" | "regular" | "relaxed">("regular");
  const [color, setColor] = useState("violet");
  const [result, setResult] = useState<TryOnResult | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<CloneProfile>("/clone/").then((res) => setProfile(res.data)).catch(() => {});
  }, []);

  const runTryOn = useCallback(async () => {
    setBusy(true);
    try {
      const res = await api.post<TryOnResult>("/fashion/try-on", {
        category,
        size,
        fit_profile: fitProfile,
        color,
      });
      setResult(res.data);
    } catch (err) {
      toast.error(errMessage(err, "Virtual try-on failed"));
    } finally {
      setBusy(false);
    }
  }, [category, size, fitProfile, color]);

  useEffect(() => {
    void runTryOn();
  }, [runTryOn]);

  const garmentOverlay: AvatarGarmentOverlay = result
    ? {
        category: result.avatar_overlay.category,
        color: result.avatar_overlay.color,
        fitScore: result.avatar_overlay.fit_score,
        zoneStatus: result.avatar_overlay.zone_status,
      }
    : { category, color };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-5 glass p-5 h-[460px] flex flex-col">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-neon-cyan" /> 3D Clone Try-On Preview
          </span>
          {result && (
            <span className="chip !border-neon-cyan/50 !text-neon-cyan font-bold">
              Fit Score {result.fit_score}/100
            </span>
          )}
        </div>
        <div className="flex-1 min-h-0">
          <Suspense fallback={<div className="h-full grid place-items-center text-xs text-slate-500">Loading 3D mesh…</div>}>
            <AvatarCanvas profile={profile} garment={garmentOverlay} />
          </Suspense>
        </div>
      </div>

      <div className="lg:col-span-7 space-y-5">
        <div className="glass p-5 space-y-4">
          <h3 className="font-display font-semibold">Configure Garment</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="input-field capitalize">
                {["tops", "bottoms", "dresses", "outerwear", "festive"].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Tag Size</label>
              <select value={size} onChange={(e) => setSize(e.target.value)} className="input-field">
                {["XS", "S", "M", "L", "XL", "XXL"].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Cut / Fit</label>
              <select
                value={fitProfile}
                onChange={(e) => setFitProfile(e.target.value as "slim" | "regular" | "relaxed")}
                className="input-field capitalize"
              >
                {["slim", "regular", "relaxed"].map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Color</label>
              <select value={color} onChange={(e) => setColor(e.target.value)} className="input-field capitalize">
                {["violet", "olive", "navy", "black", "emerald", "burgundy", "beige", "cobalt"].map((col) => (
                  <option key={col} value={col}>{col}</option>
                ))}
              </select>
            </div>
          </div>
          <button onClick={() => void runTryOn()} disabled={busy} className="btn-primary">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Simulate garment fit"}
          </button>
        </div>

        {result && (
          <div className="glass p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-display font-bold text-base">{result.verdict}</p>
                <p className="text-xs text-slate-400 mt-0.5">{result.skin_tone_harmony}</p>
              </div>
              <span className="chip !border-neon-violet/40 !text-neon-violet">
                Recommended: {result.recommended_size}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {result.zones.map((z) => (
                <div key={z.zone} className="rounded-xl border border-edge bg-black/20 px-3.5 py-2.5 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium capitalize">
                      {z.zone}{" "}
                      {!z.measured && <span className="text-[10px] text-slate-500">(est.)</span>}
                    </p>
                    <p className="text-xs text-slate-400">
                      Body {z.body_cm} cm vs Garment {z.garment_cm} cm (ease {z.ease_cm > 0 ? `+${z.ease_cm}` : z.ease_cm} cm)
                    </p>
                  </div>
                  <span
                    className={`chip capitalize !text-[10px] ${
                      z.status === "ideal"
                        ? "!border-emerald-400/50 !text-emerald-300"
                        : z.status === "tight" || z.status === "loose"
                        ? "!border-red-400/50 !text-red-300"
                        : "!border-amber-400/50 !text-amber-300"
                    }`}
                  >
                    {z.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </motion.div>
  );
}
