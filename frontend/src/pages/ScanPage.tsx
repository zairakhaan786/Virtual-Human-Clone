import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Camera,
  CameraOff,
  Check,
  ChevronRight,
  PersonStanding,
  RotateCcw,
  ScanLine,
  ShieldAlert,
  Sparkles,
  User,
  X,
  Zap,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  FilesetResolver,
  PoseLandmarker,
  type PoseLandmarkerResult,
} from "@mediapipe/tasks-vision";
import { api, errMessage } from "../api/client";
import { PageHeader, GlowCard } from "../components/layout/AppLayout";

// ------------------------------------------------------------------ types

type Frame = number[][]; // 33 x [x, y, z, visibility] (world landmarks)
type View = "front" | "side";

interface AnalyzeResponse {
  measurements_cm: Record<string, number>;
  confidence: Record<string, number>;
  overall_confidence: number;
  quality_issues: string[];
  saved_to_clone: boolean;
}

// WASM runtime must match the installed @mediapipe/tasks-vision version (0.10.35)
const WASM_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm";
// Official Google-hosted models (versioned paths; "latest" is NOT a valid path).
const MODEL_URLS = [
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task",
];

const POSE_CONNECTIONS: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 31], [28, 32], [15, 17], [16, 18],
];

const MEASUREMENT_LABELS: Record<string, string> = {
  chest_cm: "Chest",
  waist_cm: "Waist",
  hip_cm: "Hip",
  shoulder_width_cm: "Shoulder width",
  arm_length_cm: "Arm length",
  leg_length_cm: "Leg length",
  inseam_cm: "Inseam",
};

const FRAMES_PER_VIEW = 12;
const BURST_MS = 2200;

// ------------------------------------------------------------------ page

export default function ScanPage() {
  const [theaterOpen, setTheaterOpen] = useState(false);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Body Scan"
        subtitle="Computer-vision anthropometry — right from your camera"
        icon={<ScanLine size={22} />}
      />

      <GlowCard className="relative overflow-hidden">
        <div className="absolute inset-0 pointer-events-none opacity-40 aurora-bg" />
        <div className="relative flex flex-col md:flex-row items-start md:items-center gap-5">
          <motion.div
            animate={{ scale: [1, 1.06, 1] }}
            transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
            className="w-16 h-16 rounded-2xl bg-gradient-to-br from-neon-violet/30 to-neon-cyan/20 border border-neon-violet/40 grid place-items-center text-neon-cyan shadow-glow shrink-0"
          >
            <PersonStanding size={30} />
          </motion.div>
          <div className="flex-1">
            <h2 className="font-display font-semibold text-lg">Scan Theater</h2>
            <p className="text-sm text-slate-400 mt-1 max-w-xl leading-relaxed">
              Stand back, strike an A-pose, and let the pose engine measure you.
              A short burst is captured for your front, then optionally your side.
              Everything is computed against your reported height.
            </p>
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-slate-500">
              {["Well-lit plain background", "Fitted clothing works best", "Arms out in an A-pose", "~15 seconds total"].map((t) => (
                <li key={t} className="flex items-center gap-1.5">
                  <Check size={12} className="text-neon-green" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <button className="btn-primary shrink-0" onClick={() => setTheaterOpen(true)}>
            <Zap size={16} /> Enter Scan Theater
          </button>
        </div>
      </GlowCard>

      {theaterOpen && <ScanTheater onClose={() => setTheaterOpen(false)} />}
    </div>
  );
}

// ------------------------------------------------------------------ theater

function ScanTheater({ onClose }: { onClose: () => void }) {
  const [stage, setStage] = useState<"select" | "scan" | "height" | "results">("select");
  const [view, setView] = useState<View>("front");
  const [frontFrames, setFrontFrames] = useState<Frame[]>([]);
  const [sideFrames, setSideFrames] = useState<Frame[]>([]);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 bg-void/95 backdrop-blur-xl overflow-y-auto aurora-bg"
      >
        <button
          onClick={onClose}
          aria-label="Close scan theater"
          className="fixed top-4 right-4 z-[60] w-10 h-10 rounded-full glass glass-hover grid place-items-center text-slate-300"
        >
          <X size={18} />
        </button>

        <div className="min-h-full max-w-3xl mx-auto px-4 py-8 flex flex-col">
          <AnimatePresence mode="wait">
            {stage === "select" && (
              <ViewSelect
                key="select"
                sideDone={frontFrames.length > 0}
                onPick={(v) => {
                  setView(v);
                  setStage("scan");
                }}
                onSkipSide={() => {
                  setSideFrames([]);
                  setStage("height");
                }}
              />
            )}
            {stage === "scan" && (
              <ScanStage
                key={`scan-${view}`}
                view={view}
                onComplete={(frames) => {
                  if (view === "front") {
                    setFrontFrames(frames);
                    toast.success("Front scan captured");
                    setStage("select"); // next pick: side or skip to height
                  } else {
                    setSideFrames(frames);
                    toast.success("Side scan captured");
                    setStage("height");
                  }
                }}
              />
            )}
            {stage === "height" && (
              <HeightStage
                key="height"
                frontFrames={frontFrames}
                sideFrames={sideFrames}
                onRetake={() => {
                  setFrontFrames([]);
                  setSideFrames([]);
                  setStage("select");
                }}
                onDone={(res) => {
                  setResult(res);
                  setStage("results");
                }}
              />
            )}
            {stage === "results" && result && (
              <ResultsStage key="results" result={result} onClose={onClose} onRestart={() => {
                setFrontFrames([]);
                setSideFrames([]);
                setResult(null);
                setStage("select");
              }} />
            )}
          </AnimatePresence>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}

// ------------------------------------------------------------------ step 1: view select

function ViewSelect({
  sideDone,
  onPick,
  onSkipSide,
}: {
  sideDone: boolean;
  onPick: (v: View) => void;
  onSkipSide: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -14 }}
      className="my-auto py-10"
    >
      <h2 className="font-display text-2xl md:text-3xl font-bold text-center tracking-tight">
        {sideDone ? (
          <>Add optional <span className="neon-text">side view</span></>
        ) : (
          <>Choose your <span className="neon-text">first view</span></>
        )}
      </h2>
      <p className="text-sm text-slate-400 text-center mt-2 mb-8">
        {sideDone ? "Front captured — capture a side profile or continue to height." : "Face the camera straight-on to begin."}
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-lg mx-auto">
        <ViewOption
          icon={<User size={26} />}
          title="Front view"
          desc={sideDone ? "Captured" : "Required · facing camera"}
          done={sideDone}
          disabled={false}
          onClick={() => !sideDone && onPick("front")}
        />
        <ViewOption
          icon={<RotateCcw size={26} />}
          title="Side view"
          desc="Optional · improves accuracy"
          done={false}
          disabled={!sideDone}
          onClick={() => sideDone && onPick("side")}
        />
      </div>
      {sideDone && (
        <div className="text-center mt-6">
          <button className="btn-secondary" onClick={onSkipSide}>
            Continue with front view only <ChevronRight size={15} />
          </button>
          <p className="text-xs text-slate-500 mt-2">…or tap Side view above to add side depth</p>
        </div>
      )}
    </motion.div>
  );
}

function ViewOption({
  icon,
  title,
  desc,
  done,
  disabled,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  desc: string;
  done?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <motion.button
      whileHover={disabled ? undefined : { scale: 1.03, y: -3 }}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      onClick={onClick}
      disabled={disabled}
      className={`glass p-6 text-left transition-colors ${
        disabled ? "opacity-40 cursor-not-allowed" : "hover:border-neon-cyan/60"
      } ${done ? "!border-neon-green/50" : ""}`}
    >
      <div className="flex items-center justify-between">
        <span className="w-12 h-12 rounded-xl bg-white/[0.04] border border-edge grid place-items-center text-neon-violet">
          {icon}
        </span>
        {done && (
          <span className="chip !border-neon-green/50 !text-neon-green">
            <Check size={12} /> done
          </span>
        )}
      </div>
      <p className="font-display font-semibold mt-4">{title}</p>
      <p className="text-xs text-slate-500 mt-1">{desc}</p>
    </motion.button>
  );
}

// ------------------------------------------------------------------ step 2/3/4: live camera + capture

interface QualityCues {
  bodyVisible: boolean;
  aPose: boolean;
}

function ScanStage({
  view,
  onComplete,
}: {
  view: View;
  onComplete: (frames: Frame[]) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkerRef = useRef<PoseLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const lastVideoTimeRef = useRef<number>(-1);
  const latestResultRef = useRef<PoseLandmarkerResult | null>(null);
  const capturingRef = useRef(false);
  const autoPausedRef = useRef(false);

  const [camError, setCamError] = useState<string | null>(null);
  const [errorHint, setErrorHint] = useState<string | null>(null);
  const [loadingModel, setLoadingModel] = useState(true);
  const [cues, setCues] = useState<QualityCues>({ bodyVisible: false, aPose: false });
  const [capturing, setCapturing] = useState(false);
  const [autoPaused, setAutoPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  // bumped by the Retry button -> remounts the init effect without a page reload
  const [attempt, setAttempt] = useState(0);
  const cuesRef = useRef(cues);
  cuesRef.current = cues;

  const drawOverlay = useCallback((res: PoseLandmarkerResult | null) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;
    const w = video.clientWidth || video.videoWidth;
    const h = video.clientHeight || video.videoHeight;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);
    if (!res?.landmarks?.[0]) return;
    const lms = res.landmarks[0];
    ctx.save();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "rgba(56,189,248,0.85)";
    ctx.shadowColor = "rgba(56,189,248,0.9)";
    ctx.shadowBlur = 8;
    ctx.beginPath();
    for (const [a, b] of POSE_CONNECTIONS) {
      const la = lms[a];
      const lb = lms[b];
      if (!la || !lb) continue;
      ctx.moveTo(la.x * w, la.y * h);
      ctx.lineTo(lb.x * w, lb.y * h);
    }
    ctx.stroke();
    for (let i = 0; i < lms.length; i++) {
      const lm = lms[i];
      if ((lm.visibility ?? 1) < 0.4) continue;
      ctx.beginPath();
      ctx.fillStyle = i === 0 ? "#38bdf8" : "rgba(59,130,246,0.95)";
      ctx.arc(lm.x * w, lm.y * h, i === 0 ? 5 : 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }, []);

  // quality evaluation
  const evaluateCues = useCallback(
    (res: PoseLandmarkerResult | null): QualityCues => {
      const lm = res?.landmarks?.[0];
      if (!lm || lm.length < 33) return { bodyVisible: false, aPose: false };
      const keyIdx = [0, 11, 12, 23, 24, 25, 26];
      const visAvg =
        keyIdx.reduce((s, i) => s + (lm[i]?.visibility ?? 0), 0) / keyIdx.length;
      if (view === "side") {
        return {
          bodyVisible: visAvg > 0.45,
          aPose: visAvg > 0.45,
        };
      }
      const ls = lm[11], rs = lm[12], lh = lm[23], rh = lm[24];
      const lw = lm[15], rw = lm[16];
      const shoulderW = ls && rs ? Math.abs(rs.x - ls.x) : 0;
      const spread =
        lw && rw && lh && rh
          ? (Math.abs(lw.x - lh.x) + Math.abs(rw.x - rh.x)) / 2
          : 0;
      return {
        bodyVisible: visAvg > 0.45,
        aPose: shoulderW > 0 && spread > shoulderW * 0.75,
      };
    },
    [view]
  );

  // capture burst
  const runBurst = useCallback(
    async (manual = false) => {
      if (capturingRef.current) return;
      if (manual) {
        autoPausedRef.current = false;
        setAutoPaused(false);
      }
      capturingRef.current = true;
      setCapturing(true);
      setProgress(0);
      const frames: Frame[] = [];
      const interval = BURST_MS / FRAMES_PER_VIEW;
      const startedAt = performance.now();
      let lastPush = 0;

      await new Promise<void>((resolve) => {
        const tick = () => {
          const now = performance.now();
          const wl = latestResultRef.current?.worldLandmarks?.[0];
          if (wl && wl.length >= 33 && now - lastPush >= interval) {
            frames.push(
              Array.from(wl, (l) => [l.x, l.y, l.z, l.visibility ?? 1])
            );
            lastPush = now;
            setProgress(Math.min(1, frames.length / FRAMES_PER_VIEW));
          }
          if (frames.length >= FRAMES_PER_VIEW) resolve();
          else if (now - startedAt > BURST_MS + 1500) resolve(); // bail out gracefully
          else rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      });

      capturingRef.current = false;
      setCapturing(false);

      if (frames.length >= 6) {
        onComplete(frames);
      } else {
        // Pause auto-trigger to avoid looping indefinitely when pose tracking is unstable
        autoPausedRef.current = true;
        setAutoPaused(true);
        toast.error(
          `Captured ${frames.length} clean frames (need 6). Adjust distance/lighting, then click Capture now.`
        );
      }
    },
    [onComplete]
  );

  // auto-trigger when pose holds
  const holdCounterRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    let localRaf = 0;

    /** Human-friendly message + fix hint for every failure mode. */
    const describeError = (err: unknown): { msg: string; hint: string } => {
      const name = (err as DOMException)?.name ?? "";
      switch (name) {
        case "NotAllowedError":
        case "PermissionDeniedError":
          return {
            msg: "Camera could not be started. Please allow camera permission and try again.",
            hint:
              "Allow camera access via the lock icon in your address bar. On macOS also check " +
              "System Settings → Privacy & Security → Camera, then click Retry.",
          };
        case "NotReadableError":
        case "TrackStartError":
          return {
            msg: "Your camera is already in use by another application.",
            hint: "Close other apps using the camera (Zoom, Teams, FaceTime…) and click Retry.",
          };
        case "NotFoundError":
        case "DevicesNotFoundError":
        case "OverconstrainedError":
          return {
            msg: "No usable camera device was found.",
            hint: "Connect a webcam or check that its privacy shutter/switch is open, then Retry.",
          };
        case "SecurityError":
          return {
            msg: "The browser blocked camera access on this page.",
            hint: "Open the app directly in a browser tab at http://localhost:5173 — not inside an iframe — then Retry.",
          };
        default:
          return {
            msg: "Camera could not be started. Please allow camera permission and try again.",
            hint: window.isSecureContext
              ? `Reason: ${name || "unknown error"}. Click Retry — if it keeps failing, close and reopen your browser.`
              : "Camera access requires HTTPS or localhost. Open this page at http://localhost:5173.",
          };
      }
    };

    const startCamera = async () => {
      setCamError(null);
      setErrorHint(null);
      cancelAnimationFrame(localRaf);
      setLoadingModel(true);

      try {
        // 1) feature/security-context guard BEFORE touching getUserMedia
        if (!navigator.mediaDevices?.getUserMedia) {
          throw Object.assign(new Error("mediaDevices unavailable"), {
            name: "SecurityError",
          });
        }

        // 2) acquire camera - simple constraints maximize compatibility
        const stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        // 3) attach to the <video> element and start playback
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        try {
          await video.play();
        } catch {
          /* autoplay policy - muted+playsInline normally allows it */
        }

        // 4) pose engine (separate failure domain from the camera itself)
        let landmarker: PoseLandmarker | null = null;
        let lastModelError: Error | null = null;
        try {
          const vision = await FilesetResolver.forVisionTasks(WASM_BASE);
          for (const modelUrl of MODEL_URLS) {
            if (landmarker) break;
            for (const delegate of ["GPU", "CPU"] as const) {
              try {
                landmarker = await PoseLandmarker.createFromOptions(vision, {
                  baseOptions: { modelAssetPath: modelUrl, delegate },
                  runningMode: "VIDEO",
                  numPoses: 1,
                });
                break;
              } catch (e) {
                lastModelError = e as Error;
              }
            }
          }
        } catch (e) {
          lastModelError = e as Error; // WASM/fileset resolution failed
        }

        if (!landmarker) {
          if (cancelled) return;
          setLoadingModel(false);
          setCamError(
            "Camera is working, but the AI pose model could not be loaded. Please check your internet connection and try again."
          );
          setErrorHint(
            `Model download failed: ${
              lastModelError?.message ?? "unknown error"
            }. If you're behind a proxy/firewall, allow cdn.jsdelivr.net and storage.googleapis.com, then Retry.`
          );
          return;
        }

        if (cancelled) {
          landmarker.close();
          return;
        }
        landmarkerRef.current = landmarker;
        setLoadingModel(false);

        const loop = () => {
          const v = videoRef.current;
          const lm = landmarkerRef.current;
          if (v && lm && v.readyState >= 2) {
            if (v.currentTime !== lastVideoTimeRef.current) {
              lastVideoTimeRef.current = v.currentTime;
              try {
                const res = lm.detectForVideo(v, performance.now());
                latestResultRef.current = res;
                drawOverlay(res);
                const q = evaluateCues(res);
                setCues((prev) =>
                  prev.bodyVisible !== q.bodyVisible || prev.aPose !== q.aPose ? q : prev
                );

                if (!capturingRef.current && !autoPausedRef.current && q.bodyVisible && q.aPose) {
                  holdCounterRef.current += 1;
                  if (holdCounterRef.current > 50) {
                    holdCounterRef.current = 0;
                    void runBurst(false);
                  }
                } else {
                  holdCounterRef.current = 0;
                }
              } catch {
                /* transient detection errors are non-fatal */
              }
            }
          }
          localRaf = requestAnimationFrame(loop);
        };
        localRaf = requestAnimationFrame(loop);
      } catch (err) {
        if (cancelled) return;
        setLoadingModel(false);
        // release anything we grabbed before the failure
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        const { msg, hint } = describeError(err);
        setCamError(msg);
        setErrorHint(hint);
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      cancelAnimationFrame(localRaf);
      cancelAnimationFrame(rafRef.current);
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      // reset the video element so a retry starts clean
      if (videoRef.current) videoRef.current.srcObject = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, y: -14 }}
      className="my-auto py-6"
    >
      <h2 className="font-display text-2xl font-bold text-center tracking-tight capitalize">
        {view} view
      </h2>
      <p className="text-sm text-slate-400 text-center mt-1 mb-5">
        Step into frame, arms out in an A-pose — capture starts automatically
      </p>

      <div className="relative rounded-3xl overflow-hidden border border-edge bg-black/60 aspect-[4/3] max-w-xl mx-auto shadow-glow">
        {/* camera preview */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="absolute inset-0 w-full h-full object-cover"
          style={{ transform: view === "front" ? "scaleX(-1)" : undefined }}
        />
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full"
          style={{ transform: view === "front" ? "scaleX(-1)" : undefined }}
        />

        {/* framing guides */}
        {!capturing && (
          <>
            <div className="absolute inset-x-[18%] inset-y-[6%] rounded-[45%_45%_38%_38%] border border-dashed border-neon-violet/25 pointer-events-none" />
            <div className="absolute top-3 left-4 chip !bg-black/40 backdrop-blur">
              <PersonStanding size={12} className="text-neon-cyan" /> {view}
            </div>
          </>
        )}

        {/* states over the feed */}
        {(loadingModel || camError) && (
          <div className="absolute inset-0 grid place-items-center bg-void/80 backdrop-blur-sm">
            {loadingModel ? (
              <div className="text-center">
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: "linear" }}
                  className="w-12 h-12 mx-auto rounded-full border-2 border-neon-violet border-t-transparent"
                />
                <p className="mt-4 text-sm text-slate-400">Waking up the pose engine…</p>
              </div>
            ) : (
              <div className="text-center px-8 max-w-md">
                <CameraOff size={34} className="mx-auto text-neon-pink" />
                <p className="mt-3 text-sm font-medium text-slate-200 leading-relaxed">{camError}</p>
                {errorHint && (
                  <p className="mt-2 text-xs text-slate-400 leading-relaxed">{errorHint}</p>
                )}
                <button
                  className="btn-secondary mt-4"
                  onClick={() => setAttempt((a) => a + 1)}
                >
                  <RotateCcw size={14} /> Retry
                </button>
              </div>
            )}
          </div>
        )}

        {/* scan line sweep */}
        {capturing && (
          <>
            <motion.div
              initial={{ top: "0%" }}
              animate={{ top: ["0%", "100%", "0%"] }}
              transition={{ duration: BURST_MS / 1000 + 0.7, ease: "easeInOut" }}
              className="absolute inset-x-0 h-[3px] scanline shadow-glow-cyan pointer-events-none"
            />
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: [0.15, 0.35, 0.15] }}
              transition={{ duration: 1.2, repeat: Infinity }}
              className="absolute inset-0 bg-gradient-to-b from-neon-violet/20 via-transparent to-neon-cyan/20 pointer-events-none"
            />
          </>
        )}

        {/* progress ring */}
        {capturing && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-3">
            <div className="relative w-14 h-14">
              <svg viewBox="0 0 48 48" className="w-full h-full -rotate-90">
                <circle cx="24" cy="24" r="19" fill="none" stroke="#2c3645" strokeWidth="4" />
                <circle
                  cx="24"
                  cy="24"
                  r="19"
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 19}
                  strokeDashoffset={2 * Math.PI * 19 * (1 - progress)}
                />
              </svg>
              <span className="absolute inset-0 grid place-items-center text-xs font-mono text-neon-cyan">
                {Math.round(progress * FRAMES_PER_VIEW)}/{FRAMES_PER_VIEW}
              </span>
            </div>
            <span className="text-xs font-mono text-neon-cyan/90">CAPTURING…</span>
          </div>
        )}
      </div>

      {/* quality cues */}
      <div className="flex flex-wrap justify-center gap-2.5 mt-5">
        <CuePill ok={cues.bodyVisible} label="Full body visible" hint="Step back until your whole body is framed" />
        <CuePill
          ok={cues.aPose}
          label={view === "side" ? "Side profile ready" : "A-pose detected"}
          hint={view === "side" ? "Stand sideways facing left or right" : "Extend both arms slightly away from your sides"}
        />
      </div>

      {autoPaused && !capturing && (
        <p className="text-xs text-amber-300 text-center mt-3">
          Auto-capture paused after a short burst — check your lighting/framing and click Capture now when ready.
        </p>
      )}

      {!capturing && !loadingModel && !camError && (
        <div className="text-center mt-5">
          <button className="btn-primary" onClick={() => void runBurst(true)}>
            <ScanLine size={15} /> Capture now
          </button>
        </div>
      )}
    </motion.div>
  );
}

function CuePill({ ok, label, hint }: { ok: boolean; label: string; hint: string }) {
  return (
    <motion.div
      layout
      className={`chip !px-4 !py-1.5 ${
        ok ? "!border-neon-green/60 !text-neon-green" : "!border-edge !text-slate-400"
      }`}
      title={hint}
    >
      <motion.span
        animate={ok ? { scale: [1, 1.35, 1] } : {}}
        transition={{ duration: 1, repeat: ok ? Infinity : 0 }}
        className={`inline-block w-2 h-2 rounded-full ${ok ? "bg-neon-green" : "bg-slate-600"}`}
      />
      {label}
    </motion.div>
  );
}

// ------------------------------------------------------------------ step 5: height + analyze

function HeightStage({
  frontFrames,
  sideFrames,
  onRetake,
  onDone,
}: {
  frontFrames: Frame[];
  sideFrames: Frame[];
  onRetake: () => void;
  onDone: (res: AnalyzeResponse) => void;
}) {
  const [height, setHeight] = useState("");
  const [gender, setGender] = useState("");
  const [saveToClone, setSaveToClone] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<{ height_cm?: number | null; gender?: string | null }>("/clone/")
      .then((res) => {
        if (res.data.height_cm && !height) setHeight(String(res.data.height_cm));
        if (res.data.gender && !gender) setGender(res.data.gender);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const h = Number(height);
  const validH = height.trim() !== "" && Number.isFinite(h) && h >= 50 && h <= 260;

  const submit = async () => {
    setAnalysisError(null);
    setSubmitting(true);
    try {
      const res = await api.post<AnalyzeResponse>("/scan/analyze", {
        front_frames: frontFrames.map((landmarks) => ({ landmarks })),
        side_frames: sideFrames.map((landmarks) => ({ landmarks })),
        reported_height_cm: h,
        gender: gender || null,
        save_to_clone: saveToClone,
      });
      if (!res.data.measurements_cm || Object.keys(res.data.measurements_cm).length === 0) {
        const msg =
          res.data.quality_issues?.[0] ??
          "Could not extract body measurements from these frames — adjust distance/lighting and retake.";
        setAnalysisError(msg);
        toast.error(msg);
        setSubmitting(false);
        return;
      }
      onDone(res.data);
      if (!saveToClone && res.data.saved_to_clone === false) {
        toast.success("Analysis complete");
      }
    } catch (err) {
      const msg = errMessage(err, "Analysis failed — try adjusting framing or retaking the scan");
      setAnalysisError(msg);
      toast.error(msg);
      setSubmitting(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -14 }}
      className="my-auto py-8 max-w-md mx-auto w-full"
    >
      <h2 className="font-display text-2xl font-bold text-center tracking-tight">
        Confirm your <span className="neon-text">height</span>
      </h2>
      <p className="text-sm text-slate-400 text-center mt-1 mb-6">
        All measurements are scaled against this reference
      </p>

      <div className="glass p-6 space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-white/[0.03] border border-edge p-3 text-center">
            <p className="text-xs text-slate-500">Front frames</p>
            <p className="font-display text-lg font-bold text-neon-cyan">{frontFrames.length}</p>
          </div>
          <div className="rounded-xl bg-white/[0.03] border border-edge p-3 text-center">
            <p className="text-xs text-slate-500">Side frames</p>
            <p className="font-display text-lg font-bold text-neon-violet">{sideFrames.length}</p>
          </div>
        </div>

        <label className="block">
          <span className="text-xs font-medium text-slate-400 mb-1 block">Reported height (cm)</span>
          <div className="relative">
            <input
              type="number"
              inputMode="decimal"
              autoFocus
              className="input-field pr-12 tabular-nums"
              placeholder="e.g. 172"
              value={height}
              onChange={(e) => setHeight(e.target.value)}
            />
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neon-cyan/70 font-mono pointer-events-none">
              cm
            </span>
          </div>
        </label>

        <label className="block">
          <span className="text-xs font-medium text-slate-400 mb-1 block">Gender (optional, improves priors)</span>
          <select
            className="input-field capitalize"
            value={gender}
            onChange={(e) => setGender(e.target.value)}
          >
            <option value="">Not specified</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="non_binary">Non-binary</option>
          </select>
        </label>

        <button
          type="button"
          onClick={() => setSaveToClone(!saveToClone)}
          className="w-full flex items-center justify-between rounded-xl bg-white/[0.03] border border-edge px-4 py-3 transition-colors hover:border-neon-violet/40"
        >
          <span className="text-sm text-slate-300">Save results to my clone profile</span>
          <span
            className={`relative w-10 h-5.5 rounded-full transition-colors duration-200 ${
              saveToClone ? "bg-neon-violet" : "bg-edge"
            }`}
            style={{ height: 22 }}
          >
            <motion.span
              animate={{ x: saveToClone ? 18 : 0 }}
              transition={{ type: "spring", stiffness: 500, damping: 30 }}
              className="absolute top-[3px] left-[3px] w-4 h-4 rounded-full bg-white shadow"
            />
          </span>
        </button>

        {analysisError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-400/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
          >
            <ShieldAlert size={15} className="shrink-0 text-red-400 mt-0.5" />
            <span>{analysisError}</span>
          </div>
        )}

        <div className="flex gap-3">
          <button type="button" className="btn-secondary flex-1" onClick={onRetake} disabled={submitting}>
            <RotateCcw size={14} /> Retake
          </button>
          <button className="btn-primary flex-[2]" disabled={!validH || submitting} onClick={() => void submit()}>
            {submitting ? (
              <>
                <motion.span
                  animate={{ rotate: 360 }}
                  transition={{ duration: 1, repeat: Infinity, ease: "linear" }}
                  className="inline-block w-4 h-4 rounded-full border-2 border-white/70 border-t-transparent"
                />
                Analyzing…
              </>
            ) : (
              <>
                <Zap size={15} /> Analyze scan
              </>
            )}
          </button>
        </div>
      </div>
    </motion.div>
  );
}

// ------------------------------------------------------------------ step 6: results

function ResultsStage({
  result,
  onClose,
  onRestart,
}: {
  result: AnalyzeResponse;
  onClose: () => void;
  onRestart: () => void;
}) {
  const entries = Object.entries(result.measurements_cm);
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="py-8 relative">
      {/* success glow pulse */}
      <motion.div
        initial={{ scale: 0.4, opacity: 0.7 }}
        animate={{ scale: 2.2, opacity: 0 }}
        transition={{ duration: 1.6, ease: "easeOut" }}
        className="pointer-events-none absolute left-1/2 top-24 w-64 h-64 -translate-x-1/2 rounded-full bg-neon-violet/25 blur-3xl"
      />
      <motion.div
        initial={{ scale: 0.4, opacity: 0.5 }}
        animate={{ scale: 2.2, opacity: 0 }}
        transition={{ duration: 1.6, delay: 0.35, ease: "easeOut" }}
        className="pointer-events-none absolute left-1/2 top-24 w-64 h-64 -translate-x-1/2 rounded-full bg-neon-cyan/20 blur-3xl"
      />

      <div className="text-center mb-8 relative">
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 16 }}
          className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-blue-600 to-sky-400 grid place-items-center shadow-glow"
        >
          <Sparkles size={28} className="text-white" />
        </motion.div>
        <h2 className="font-display text-2xl md:text-3xl font-bold mt-4 tracking-tight">
          Scan <span className="neon-text">complete</span>
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          Overall confidence{" "}
          <span className="font-mono text-neon-cyan">
            {Math.round(result.overall_confidence * 100)}%
          </span>
          {result.saved_to_clone && " · saved to your clone"}
        </p>
      </div>

      {result.quality_issues.length > 0 && (
        <div className="max-w-xl mx-auto mb-6 rounded-2xl border border-neon-amber/30 bg-neon-amber/[0.06] p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-neon-amber mb-2">
            <ShieldAlert size={15} /> Quality notes
          </p>
          <ul className="space-y-1">
            {result.quality_issues.map((q, i) => (
              <li key={i} className="text-xs text-slate-300 flex gap-2">
                <span className="text-neon-amber">–</span> {q}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 max-w-xl mx-auto mb-8">
        {entries.map(([key, value], i) => {
          const conf = result.confidence[key] ?? 0;
          return (
            <motion.div
              key={key}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.08 * i, type: "spring", stiffness: 180, damping: 18 }}
              className="glass glass-hover p-4"
            >
              <p className="text-xs text-slate-500">{MEASUREMENT_LABELS[key] ?? key.replace(/_/g, " ")}</p>
              <p className="font-display text-xl font-bold tabular-nums mt-0.5">
                {value.toFixed(1)}
                <span className="text-xs text-slate-500 ml-1">cm</span>
              </p>
              <div className="mt-2 h-1.5 rounded-full bg-black/30 overflow-hidden">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.round(conf * 100)}%` }}
                  transition={{ delay: 0.15 + 0.08 * i, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                  className={`h-full rounded-full ${
                    conf > 0.75 ? "bg-neon-green" : conf > 0.5 ? "bg-neon-amber" : "bg-neon-pink"
                  }`}
                />
              </div>
              <p className="text-[10px] font-mono text-slate-500 mt-1">
                {Math.round(conf * 100)}% confidence
              </p>
            </motion.div>
          );
        })}
      </div>

      <div className="flex justify-center gap-3">
        <button className="btn-secondary" onClick={onRestart}>
          <RotateCcw size={14} /> Scan again
        </button>
        <button className="btn-primary" onClick={onClose}>
          <Check size={15} /> Done
        </button>
      </div>
    </motion.div>
  );
}
