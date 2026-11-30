import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useDropzone } from "react-dropzone";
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
  AlertTriangle,
  Bone,
  Brain,
  Droplets,
  FileText,
  FlaskConical,
  HeartPulse,
  Eye,
  Loader2,
  Pill,
  ScanLine,
  Stethoscope,
  Syringe,
  Trash2,
  UploadCloud,
  X,
  Waves,
  Activity,
  MapPin,
} from "lucide-react";
import toast from "react-hot-toast";
import { api, errMessage } from "../api/client";
import { PageHeader, GlowCard } from "../components/layout/AppLayout";
import BodyMap from "../components/healthcare/BodyMap";

// ------------------------------------------------------------------ types

interface MedicalRecord {
  id: string;
  record_type: string;
  title: string;
  file_name: string;
  mime_type: string;
  ai_summary: string | null;
  extracted_data: {
    values?: Record<string, unknown>;
    flags?: Record<string, string>;
    image_metrics?: {
      width_px: number;
      height_px: number;
      color_mode: string;
      mean_intensity: number;
      contrast_std: number;
      is_grayscale_scan: boolean;
    };
    ai_disclaimer?: string;
  } | null;
  body_locations: string[] | null;
  report_date: string | null;
  doctor_name: string | null;
  hospital_name: string | null;
  created_at: string;
}

interface TrendPoint {
  date: string;
  value: number;
  flag?: string;
  record_id?: string;
}

const RECORD_TYPES: { value: string; label: string; icon: React.ElementType }[] = [
  { value: "blood_report", label: "Blood report", icon: Droplets },
  { value: "lab_report", label: "Lab report", icon: FlaskConical },
  { value: "xray", label: "X-ray", icon: Bone },
  { value: "mri", label: "MRI", icon: Brain },
  { value: "ct_scan", label: "CT scan", icon: ScanLine },
  { value: "ultrasound", label: "Ultrasound", icon: Waves },
  { value: "prescription", label: "Prescription", icon: Pill },
  { value: "ecg", label: "ECG", icon: HeartPulse },
  { value: "vaccination", label: "Vaccination", icon: Syringe },
  { value: "other", label: "Other", icon: FileText },
];

const TREND_METRICS = [
  "glucose",
  "hba1c",
  "cholesterol_total",
  "ldl",
  "hdl",
  "hemoglobin",
  "creatinine",
  "tsh",
  "vitamin_d",
];

const iconFor = (t: string) => RECORD_TYPES.find((r) => r.value === t)?.icon ?? FileText;
const labelFor = (t: string) => RECORD_TYPES.find((r) => r.value === t)?.label ?? t;

function parseValueEntry(
  raw: unknown,
  flagFallback?: string
): { display: string; flag?: string } {
  let value = raw;
  let unit = "";
  let flag = flagFallback;
  if (raw != null && typeof raw === "object" && !Array.isArray(raw)) {
    const o = raw as Record<string, unknown>;
    value = o.value ?? o.val ?? o.result ?? "?";
    if (typeof o.unit === "string") unit = ` ${o.unit}`;
    if (typeof o.flag === "string") flag = o.flag;
  }
  return { display: `${String(value)}${unit}`.trim(), flag };
}

function flagClass(flag?: string): string {
  switch ((flag ?? "").toLowerCase()) {
    case "high":
      return "text-red-400 bg-red-400/10 border-red-400/30";
    case "low":
      return "text-neon-amber bg-neon-amber/10 border-neon-amber/30";
    default:
      return "text-neon-green bg-neon-green/10 border-neon-green/30";
  }
}

// ------------------------------------------------------------------ page

export default function HealthcarePage() {
  const [records, setRecords] = useState<MedicalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<string>("");
  const [selected, setSelected] = useState<MedicalRecord | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<MedicalRecord[]>("/healthcare/records", {
        params: typeFilter ? { record_type: typeFilter } : undefined,
      });
      setRecords(res.data);
    } catch (err) {
      toast.error(errMessage(err, "Could not load medical records"));
    } finally {
      setLoading(false);
    }
  }, [typeFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const grouped = useMemo(() => {
    const map = new Map<string, MedicalRecord[]>();
    for (const r of records) {
      const arr = map.get(r.record_type) ?? [];
      arr.push(r);
      map.set(r.record_type, arr);
    }
    return [...map.entries()].sort(([a], [b]) =>
      RECORD_TYPES.findIndex((t) => t.value === a) -
      RECORD_TYPES.findIndex((t) => t.value === b)
    );
  }, [records]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Health Vault"
        subtitle="AI-parsed medical records, mapped to your body"
        icon={<Stethoscope size={22} />}
      />

      <div className="rounded-2xl border border-amber-400/35 bg-amber-400/[0.06] px-4 py-3 flex items-start gap-3 text-xs text-amber-100/90">
        <AlertTriangle size={16} className="text-amber-300 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="font-semibold text-amber-200">Clinical Safety Notice:</strong>{" "}
          AI summaries and automated lab extractions are plain-language educational aids only — they do
          not diagnose diseases, fractures, or clinical conditions. Always verify findings with a
          licensed physician or radiologist.
        </p>
      </div>

      <UploadZone onUploaded={load} />

      <TrendViewer />

      {/* Records */}
      <div className="flex flex-wrap gap-2 mb-1">
        <button
          onClick={() => setTypeFilter("")}
          className={`chip cursor-pointer ${!typeFilter ? "!border-neon-violet/60 !text-neon-violet" : ""}`}
        >
          All ({records.length})
        </button>
        {RECORD_TYPES.map((t) => (
          <button
            key={t.value}
            onClick={() => setTypeFilter(typeFilter === t.value ? "" : t.value)}
            className={`chip cursor-pointer ${typeFilter === t.value ? "!border-neon-cyan/60 !text-neon-cyan" : ""}`}
          >
            <t.icon size={12} /> {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[0, 1].map((i) => (
            <div key={i} className="h-20 rounded-2xl bg-panel/60" />
          ))}
        </div>
      ) : grouped.length === 0 ? (
        <GlowCard className="text-center py-10">
          <FileText size={28} className="mx-auto text-slate-500" />
          <p className="mt-3 text-sm text-slate-400">No records yet — upload your first document above</p>
        </GlowCard>
      ) : (
        <div className="space-y-6">
          {grouped.map(([type, items]) => {
            const Icon = iconFor(type);
            return (
              <div key={type}>
                <h2 className="font-display text-sm font-semibold text-slate-300 uppercase tracking-widest mb-2 flex items-center gap-2">
                  <Icon size={14} className="text-neon-violet" /> {labelFor(type)}
                  <span className="text-slate-500">({items.length})</span>
                </h2>
                <div className="space-y-2">
                  {items.map((r, i) => (
                    <RecordRow key={r.id} record={r} delay={i * 0.04} onOpen={() => setSelected(r)} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <AnimatePresence>
        {selected && (
          <RecordDetail
            record={selected}
            onClose={() => setSelected(null)}
            onDeleted={() => {
              setSelected(null);
              load();
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ------------------------------------------------------------------ upload

function UploadZone({ onUploaded }: { onUploaded: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [recordType, setRecordType] = useState("lab_report");
  const [title, setTitle] = useState("");
  const [reportDate, setReportDate] = useState("");
  const [doctor, setDoctor] = useState("");
  const [hospital, setHospital] = useState("");
  const [description, setDescription] = useState("");
  const [uploading, setUploading] = useState(false);

  const onDrop = useCallback((accepted: File[]) => {
    const f = accepted[0];
    if (!f) return;
    setFile(f);
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    multiple: false,
    accept: {
      "application/pdf": [".pdf"],
      "image/*": [".png", ".jpg", ".jpeg", ".webp", ".heic"],
      "application/dicom": [".dcm"],
    },
  });

  const submit = async () => {
    if (!file || uploading) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("record_type", recordType);
      fd.append("title", title.trim() || file.name);
      if (reportDate) fd.append("report_date", reportDate);
      if (doctor.trim()) fd.append("doctor_name", doctor.trim());
      if (hospital.trim()) fd.append("hospital_name", hospital.trim());
      if (description.trim()) fd.append("description", description.trim());
      await api.post("/healthcare/records", fd);
      toast.success("Record uploaded — AI is parsing it now");
      setFile(null);
      setTitle("");
      setReportDate("");
      setDoctor("");
      setHospital("");
      setDescription("");
      onUploaded();
    } catch (err) {
      toast.error(errMessage(err, "Upload failed"));
    } finally {
      setUploading(false);
    }
  };

  return (
    <GlowCard>
      <h2 className="font-display font-semibold mb-4 flex items-center gap-2">
        <UploadCloud size={17} className="text-neon-cyan" /> Upload a record
      </h2>

      <div
        {...getRootProps()}
        className={`rounded-2xl border-2 border-dashed px-6 py-8 text-center cursor-pointer transition-all duration-200 ${
          isDragActive
            ? "border-neon-cyan bg-neon-cyan/[0.06]"
            : file
            ? "border-neon-green/50 bg-neon-green/[0.04]"
            : "border-edge hover:border-neon-violet/50"
        }`}
      >
        <input {...getInputProps()} />
        {file ? (
          <div className="flex items-center justify-center gap-3">
            <FileText size={20} className="text-neon-green shrink-0" />
            <p className="text-sm truncate max-w-[16rem]">{file.name}</p>
            <span className="text-xs text-slate-500">{(file.size / 1024).toFixed(0)} KB</span>
          </div>
        ) : (
          <>
            <motion.div
              animate={{ y: isDragActive ? -4 : 0 }}
              className="w-12 h-12 mx-auto rounded-2xl bg-white/[0.04] border border-edge grid place-items-center text-neon-violet"
            >
              <UploadCloud size={22} />
            </motion.div>
            <p className="mt-3 text-sm text-slate-300">
              {isDragActive ? "Drop it here" : "Drag & drop or click to browse"}
            </p>
            <p className="text-xs text-slate-500 mt-1">PDF, images or DICOM · max ~25 MB</p>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-5">
        <label className="block">
          <span className="text-xs font-medium text-slate-400 mb-1 block">Record type</span>
          <select className="input-field" value={recordType} onChange={(e) => setRecordType(e.target.value)}>
            {RECORD_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-400 mb-1 block">Title</span>
          <input className="input-field" placeholder="e.g. Annual blood panel" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-400 mb-1 block">Report date</span>
          <input type="date" className="input-field [color-scheme:dark]" value={reportDate} onChange={(e) => setReportDate(e.target.value)} />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-400 mb-1 block">Doctor</span>
          <input className="input-field" placeholder="Dr. …" value={doctor} onChange={(e) => setDoctor(e.target.value)} />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-400 mb-1 block">Hospital / clinic</span>
          <input className="input-field" placeholder="e.g. City General" value={hospital} onChange={(e) => setHospital(e.target.value)} />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-400 mb-1 block">Description</span>
          <input className="input-field" placeholder="Optional context" value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
      </div>

      <div className="mt-5 flex justify-end">
        <motion.button whileTap={{ scale: 0.96 }} className="btn-primary" disabled={!file || uploading} onClick={() => void submit()}>
          {uploading ? <Loader2 size={15} className="animate-spin" /> : <UploadCloud size={15} />}
          {uploading ? "Uploading…" : "Upload & analyze"}
        </motion.button>
      </div>
    </GlowCard>
  );
}

// ------------------------------------------------------------------ record row

function RecordRow({
  record,
  onOpen,
  delay,
}: {
  record: MedicalRecord;
  onOpen: () => void;
  delay: number;
}) {
  const [confirming, setConfirming] = useState(false);
  const Icon = iconFor(record.record_type);

  const remove = async () => {
    try {
      await api.delete(`/healthcare/records/${record.id}`);
      toast.success("Record deleted");
    } catch (err) {
      toast.error(errMessage(err, "Delete failed"));
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay }}
      className="glass glass-hover p-4 flex items-center gap-4 cursor-pointer group"
      onClick={onOpen}
    >
      <div className="w-10 h-10 rounded-xl bg-white/[0.04] border border-edge grid place-items-center text-neon-violet shrink-0">
        <Icon size={18} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-medium text-sm truncate">{record.title}</p>
        <p className="text-xs text-slate-500 mt-0.5 truncate">
          {record.report_date ?? new Date(record.created_at).toLocaleDateString()}
          {record.doctor_name ? ` · ${record.doctor_name}` : ""}
          {record.hospital_name ? ` · ${record.hospital_name}` : ""}
        </p>
      </div>
      {(record.body_locations ?? []).length > 0 && (
        <div className="hidden sm:flex gap-1.5 shrink-0">
          {(record.body_locations ?? []).slice(0, 3).map((loc) => (
            <span key={loc} className="chip !px-2 !py-0.5 !text-[10px]">
              <MapPin size={9} /> {loc}
            </span>
          ))}
        </div>
      )}
      <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
        {confirming ? (
          <div className="flex items-center gap-1.5">
            <button
              className="text-xs font-semibold text-red-400 hover:text-red-300 px-2 py-1 rounded-lg hover:bg-red-400/10"
              onClick={() => void remove().then(onCloseRow(setConfirming))}
            >
              Confirm
            </button>
            <button className="text-xs text-slate-500 hover:text-slate-300 px-1" onClick={() => setConfirming(false)}>
              <X size={13} />
            </button>
          </div>
        ) : (
          <button
            aria-label="Delete record"
            className="w-8 h-8 grid place-items-center rounded-lg text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity hover:text-red-400 hover:bg-red-400/10"
            onClick={() => setConfirming(true)}
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>
    </motion.div>
  );
}

function onCloseRow(set: (v: boolean) => void) {
  return () => set(false);
}

// ------------------------------------------------------------------ detail modal

function RecordDetail({
  record,
  onClose,
  onDeleted,
}: {
  record: MedicalRecord;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewImgUrl, setPreviewImgUrl] = useState<string | null>(null);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [zoom, setZoom] = useState(1);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [highlight, setHighlight] = useState<string[]>(record.body_locations ?? []);
  const Icon = iconFor(record.record_type);

  useEffect(() => {
    return () => {
      if (previewImgUrl) URL.revokeObjectURL(previewImgUrl);
    };
  }, [previewImgUrl]);

  const values = useMemo(() => {
    const raw = record.extracted_data?.values ?? {};
    const flags = record.extracted_data?.flags ?? {};
    return Object.entries(raw).map(([key, val]) => {
      const parsed = parseValueEntry(val, flags[key]);
      return { key, ...parsed };
    });
  }, [record]);

  const preview = async () => {
    setPreviewLoading(true);
    try {
      const res = await api.get<Blob>(`/healthcare/records/${record.id}/file`, {
        responseType: "blob",
      });
      const url = URL.createObjectURL(res.data);
      if (record.mime_type.startsWith("image/")) {
        setPreviewImgUrl(url);
      } else {
        window.open(url, "_blank");
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
    } catch (err) {
      toast.error(errMessage(err, "Could not open the file"));
    } finally {
      setPreviewLoading(false);
    }
  };

  const remove = async () => {
    try {
      await api.delete(`/healthcare/records/${record.id}`);
      toast.success("Record deleted");
      onDeleted();
    } catch (err) {
      toast.error(errMessage(err, "Delete failed"));
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 40, scale: 0.98 }}
        animate={{ y: 0, scale: 1 }}
        exit={{ y: 40, opacity: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 26 }}
        className="glass !rounded-b-none sm:!rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto p-6 relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 w-9 h-9 rounded-full bg-white/[0.04] border border-edge grid place-items-center text-slate-400 hover:text-white"
        >
          <X size={16} />
        </button>

        <div className="flex items-start gap-4 pr-10">
          <div className="w-11 h-11 rounded-xl bg-white/[0.04] border border-edge grid place-items-center text-neon-violet shrink-0">
            <Icon size={20} />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold leading-tight">{record.title}</h2>
            <p className="text-xs text-slate-500 mt-1">
              {labelFor(record.record_type)}
              {record.report_date ? ` · ${record.report_date}` : ""}
              {record.doctor_name ? ` · ${record.doctor_name}` : ""}
              {record.hospital_name ? ` · ${record.hospital_name}` : ""}
            </p>
          </div>
        </div>

        {/* AI summary */}
        {record.ai_summary && (
          <div className="mt-5 rounded-2xl border border-neon-violet/25 bg-neon-violet/[0.05] p-4">
            <div className="flex items-center justify-between gap-2 mb-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-neon-violet">
                AI Educational Summary (Not a Diagnosis)
              </p>
              <span className="chip !text-[10px] !border-amber-400/40 !text-amber-300">
                Verify with clinician
              </span>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-wrap">
              {record.ai_summary}
            </p>
          </div>
        )}

        {/* Technical Imaging Metrics & Interactive Viewer */}
        {(record.extracted_data?.image_metrics || previewImgUrl) && (
          <div className="mt-5 rounded-2xl border border-edge bg-black/25 p-4 space-y-3">
            {record.extracted_data?.image_metrics && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold uppercase tracking-wider text-slate-400 mr-1">
                  Scan metrics:
                </span>
                <span className="chip">
                  {record.extracted_data.image_metrics.width_px}×{record.extracted_data.image_metrics.height_px} px
                </span>
                <span className="chip">
                  {record.extracted_data.image_metrics.is_grayscale_scan
                    ? "Grayscale diagnostic format"
                    : record.extracted_data.image_metrics.color_mode}
                </span>
                <span className="chip">
                  Contrast σ {record.extracted_data.image_metrics.contrast_std}
                </span>
              </div>
            )}
            {previewImgUrl && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-4 text-xs text-slate-400">
                  <label className="flex items-center gap-2">
                    Brightness {brightness}%
                    <input
                      type="range"
                      min={50}
                      max={200}
                      value={brightness}
                      onChange={(e) => setBrightness(Number(e.target.value))}
                    />
                  </label>
                  <label className="flex items-center gap-2">
                    Contrast {contrast}%
                    <input
                      type="range"
                      min={50}
                      max={220}
                      value={contrast}
                      onChange={(e) => setContrast(Number(e.target.value))}
                    />
                  </label>
                  <label className="flex items-center gap-2">
                    Zoom {zoom.toFixed(1)}×
                    <input
                      type="range"
                      min={1}
                      max={2.5}
                      step={0.1}
                      value={zoom}
                      onChange={(e) => setZoom(Number(e.target.value))}
                    />
                  </label>
                </div>
                <div className="overflow-auto max-h-80 rounded-xl border border-edge bg-black flex justify-center p-2">
                  <img
                    src={previewImgUrl}
                    alt={record.title}
                    className="max-w-full object-contain transition-transform"
                    style={{
                      filter: `brightness(${brightness}%) contrast(${contrast}%)`,
                      transform: `scale(${zoom})`,
                      transformOrigin: "center",
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        <div className="grid md:grid-cols-2 gap-5 mt-5">
          {/* extracted values */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-slate-500 mb-2">
              Extracted values
            </p>
            {values.length === 0 ? (
              <p className="text-sm text-slate-500">No structured values were extracted.</p>
            ) : (
              <div className="rounded-xl border border-edge overflow-hidden">
                <table className="w-full text-sm">
                  <tbody>
                    {values.map((v, i) => (
                      <tr key={v.key} className={i % 2 ? "bg-white/[0.02]" : ""}>
                        <td className="px-3 py-2 text-slate-400 capitalize">{v.key.replace(/_/g, " ")}</td>
                        <td className="px-3 py-2 font-mono tabular-nums text-right">{v.display}</td>
                        <td className="px-3 py-2 text-right">
                          <span className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${flagClass(v.flag)}`}>
                            {v.flag ?? "normal"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* body map */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-slate-500 mb-2 flex items-center gap-1.5">
              <Activity size={12} className="text-neon-cyan" /> Body map
            </p>
            <div className="rounded-xl border border-edge bg-black/20 py-3">
              <BodyMap
                highlight={highlight}
                onSelect={(r) =>
                  setHighlight((h) => (h.includes(r) ? h.filter((x) => x !== r) : [...h, r]))
                }
              />
            </div>
            {(record.body_locations ?? []).length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-3">
                {(record.body_locations ?? []).map((loc) => (
                  <span key={loc} className="chip !border-neon-cyan/40 !text-neon-cyan capitalize">
                    <MapPin size={10} /> {loc}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* actions */}
        <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-edge/60">
          {confirmDelete ? (
            <div className="flex items-center gap-2 mr-auto text-sm">
              <span className="text-slate-400">Delete permanently?</span>
              <button className="btn-secondary !py-1.5 !px-3 !text-red-400" onClick={() => void remove()}>
                Yes, delete
              </button>
              <button className="btn-secondary !py-1.5 !px-3" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <button className="btn-secondary !text-red-400 hover:!border-red-400/50 mr-auto" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={14} /> Delete
            </button>
          )}
          <button className="btn-primary" disabled={previewLoading} onClick={() => void preview()}>
            {previewLoading ? <Loader2 size={15} className="animate-spin" /> : <Eye size={15} />}
            Preview file
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ------------------------------------------------------------------ trend viewer

function TrendViewer() {
  const [metric, setMetric] = useState("glucose");
  const [points, setPoints] = useState<TrendPoint[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .get<TrendPoint[]>(`/healthcare/trends/${metric}`)
      .then((res) => {
        if (!cancelled) setPoints(res.data);
      })
      .catch(() => {
        if (!cancelled) setPoints([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [metric]);

  const data = points.map((p) => ({
    date: new Date(p.date).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
    value: p.value,
    flag: p.flag ?? "normal",
  }));

  return (
    <GlowCard delay={0.05}>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <div>
          <h2 className="font-display font-semibold flex items-center gap-2">
            <Activity size={17} className="text-neon-cyan" /> Biomarker trends
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">Values pulled across all your reports</p>
        </div>
        <select className="input-field !w-auto capitalize" value={metric} onChange={(e) => setMetric(e.target.value)}>
          {TREND_METRICS.map((m) => (
            <option key={m} value={m}>
              {m.replace(/_/g, " ")}
            </option>
          ))}
        </select>
      </div>

      <div className="h-52 -ml-2">
        {loading ? (
          <div className="w-full h-full grid place-items-center">
            <Loader2 size={20} className="animate-spin text-neon-violet" />
          </div>
        ) : data.length === 0 ? (
          <div className="w-full h-full grid place-items-center text-sm text-slate-500">
            No trend data for {metric.replace(/_/g, " ")} yet
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
              <CartesianGrid stroke="#241f3d" strokeDasharray="3 6" vertical={false} />
              <XAxis dataKey="date" tick={{ fill: "#64748b", fontSize: 11 }} stroke="#241f3d" />
              <YAxis tick={{ fill: "#64748b", fontSize: 11 }} stroke="#241f3d" domain={["auto", "auto"]} />
              <Tooltip
                contentStyle={{
                  background: "rgba(19,16,36,0.94)",
                  border: "1px solid rgba(139,92,246,0.35)",
                  borderRadius: 12,
                  fontSize: 12,
                }}
                formatter={(value, _name, entry) => [
                  String(value),
                  (entry?.payload as { flag?: string })?.flag ?? "value",
                ]}
              />
              <Line
                type="monotone"
                dataKey="value"
                name={metric.replace(/_/g, " ")}
                stroke="#22d3ee"
                strokeWidth={2.5}
                dot={{ r: 3.5, fill: "#8b5cf6", strokeWidth: 0 }}
                activeDot={{ r: 5, fill: "#22d3ee" }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </GlowCard>
  );
}
