import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import toast, { Toaster } from "react-hot-toast";
import axios from "axios";
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ScanFace,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { errMessage } from "../api/client";

type Mode = "password" | "otp";

function isMfaRequired(err: unknown): boolean {
  if (axios.isAxiosError(err)) {
    const header = err.response?.headers?.["x-mfa-required"];
    if (header === true || header === "true") return true;
    const msg = errMessage(err).toLowerCase();
    return msg.includes("totp") || msg.includes("mfa") || msg.includes("authenticator");
  }
  return false;
}

function Orb({ className, duration }: { className: string; duration: number }) {
  return (
    <motion.div
      aria-hidden
      className={`absolute rounded-full blur-3xl pointer-events-none ${className}`}
      animate={{ x: [0, 40, -30, 0], y: [0, -50, 30, 0] }}
      transition={{ duration, repeat: Infinity, ease: "easeInOut" }}
    />
  );
}

export default function LoginPage() {
  const { user, loading, login, loginWithGoogle, sendOtp, verifyOtp } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<Mode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [totp, setTotp] = useState("");
  const [needsMfa, setNeedsMfa] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [phone, setPhone] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);

  const [busy, setBusy] = useState<"" | "login" | "google" | "send" | "verify">("");

  useEffect(() => {
    if (!loading && user) {
      navigate("/dashboard", { replace: true });
    }
  }, [loading, user, navigate]);

  const onPasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setBusy("login");
    try {
      await login(email.trim(), password, needsMfa ? totp.trim() || undefined : undefined);
      toast.success("Welcome back");
      navigate("/dashboard", { replace: true });
    } catch (err) {
      if (isMfaRequired(err)) {
        setNeedsMfa(true);
        const msg = "Enter your 6-digit authenticator code to continue";
        setFormError(msg);
        toast.error(msg);
      } else {
        const msg = errMessage(err, "Invalid email or password");
        setFormError(msg);
        toast.error(msg);
      }
    } finally {
      setBusy("");
    }
  };

  const onSendOtp = async () => {
    setFormError(null);
    if (!phone.trim()) {
      const msg = "Enter your phone number first";
      setFormError(msg);
      toast.error(msg);
      return;
    }
    setBusy("send");
    try {
      await sendOtp(phone.trim());
      setOtpSent(true);
      toast.success("Verification code sent");
    } catch (err) {
      const msg = errMessage(err, "Could not send code");
      setFormError(msg);
      toast.error(msg);
    } finally {
      setBusy("");
    }
  };

  const onVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setBusy("verify");
    try {
      await verifyOtp(phone.trim(), otpCode.trim());
      toast.success("Welcome back");
      navigate("/dashboard", { replace: true });
    } catch (err) {
      const msg = errMessage(err, "Invalid code");
      setFormError(msg);
      toast.error(msg);
    } finally {
      setBusy("");
    }
  };

  const onGoogle = async () => {
    setFormError(null);
    setBusy("google");
    try {
      await loginWithGoogle();
    } catch (err) {
      const msg = errMessage(err, "Could not start Google sign-in");
      setFormError(msg);
      toast.error(msg);
      setBusy("");
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-void aurora-bg flex items-center justify-center px-4 py-10">
      <Toaster
        position="top-center"
        toastOptions={{
          style: {
            background: "rgba(22, 28, 36, 0.94)",
            color: "#e2e8f0",
            border: "1px solid rgba(56, 189, 248, 0.35)",
            borderRadius: "14px",
            backdropFilter: "blur(12px)",
          },
        }}
      />

      {/* Floating gradient orbs — signature ambient layer */}
      <Orb className="w-[420px] h-[420px] bg-blue-500/20 top-[-120px] left-[-100px]" duration={16} />
      <Orb className="w-[340px] h-[340px] bg-sky-400/15 bottom-[-80px] right-[-60px]" duration={19} />
      <Orb className="w-[260px] h-[260px] bg-slate-400/10 bottom-[10%] left-[12%]" duration={13} />

      <div className="relative z-10 w-full max-w-md">
        {/* Logo signature moment */}
        <motion.div
          initial={{ opacity: 0, scale: 0.6, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: "spring", bounce: 0.45, duration: 0.9 }}
          className="flex flex-col items-center mb-8"
        >
          <motion.div
            animate={{ boxShadow: ["0 0 24px rgba(59,130,246,0.45)", "0 0 44px rgba(56,189,248,0.5)", "0 0 24px rgba(59,130,246,0.45)"] }}
            transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
            className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-600 via-blue-500 to-sky-400 grid place-items-center"
          >
            <ScanFace className="w-8 h-8 text-white" />
          </motion.div>
          <h1 className="font-display text-2xl font-bold tracking-tight mt-4">
            Virtual <span className="neon-text">Human</span> Clone
          </h1>
          <p className="text-xs uppercase tracking-[0.25em] text-slate-500 mt-1.5">
            Your digital twin awaits
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 26 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15, duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className="glass p-7 md:p-8"
        >
          {/* Mode switch */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-black/30 border border-edge/70 mb-6">
            {(
              [
                { id: "password", label: "Password", icon: KeyRound },
                { id: "otp", label: "Phone OTP", icon: Smartphone },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setMode(id);
                  setFormError(null);
                }}
                className={`relative flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-semibold transition-colors ${
                  mode === id ? "text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {mode === id && (
                  <motion.span
                    layoutId="login-mode-pill"
                    className="absolute inset-0 rounded-lg bg-gradient-to-r from-neon-violet/30 to-neon-cyan/15 border border-neon-violet/40"
                    transition={{ type: "spring", bounce: 0.25, duration: 0.5 }}
                  />
                )}
                <Icon className="w-4 h-4 relative z-10" />
                <span className="relative z-10">{label}</span>
              </button>
            ))}
          </div>

          {formError && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2 rounded-xl border border-red-400/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {mode === "password" ? (
            <form onSubmit={onPasswordSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 mb-1.5">
                  Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder="you@example.com"
                    className="input-field pl-10"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    placeholder="Your password"
                    className="input-field pl-10 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-sky-400 transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {needsMfa && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  className="overflow-hidden"
                >
                  <label className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-neon-cyan mb-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" /> Authenticator code
                  </label>
                  <input
                    inputMode="numeric"
                    autoFocus
                    value={totp}
                    onChange={(e) => setTotp(e.target.value)}
                    placeholder="6-digit code"
                    maxLength={8}
                    className="input-field font-mono tracking-[0.35em]"
                  />
                </motion.div>
              )}

              <button type="submit" disabled={busy !== ""} className="btn-primary w-full mt-2">
                {busy === "login" ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    Sign in <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={onVerifyOtp} className="space-y-4">
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 mb-1.5">
                  Phone number
                </label>
                <div className="relative">
                  <Smartphone className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+15551234567"
                    className="input-field pl-10"
                  />
                </div>
              </div>

              {!otpSent ? (
                <button
                  type="button"
                  onClick={onSendOtp}
                  disabled={busy !== ""}
                  className="btn-secondary w-full"
                >
                  {busy === "send" ? <Loader2 className="w-4 h-4 animate-spin" /> : "Send code"}
                </button>
              ) : (
                <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 mb-1.5">
                      Verification code
                    </label>
                    <div className="relative">
                      <Fingerprint className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                      <input
                        inputMode="numeric"
                        required
                        autoFocus
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value)}
                        placeholder="123456"
                        maxLength={8}
                        className="input-field pl-10 font-mono tracking-[0.35em]"
                      />
                    </div>
                  </div>
                  <button type="submit" disabled={busy !== ""} className="btn-primary w-full">
                    {busy === "verify" ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <>
                        Verify & sign in <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </motion.div>
              )}
            </form>
          )}

          <div className="flex items-center gap-3 my-6">
            <span className="h-px flex-1 bg-edge" />
            <span className="text-[11px] uppercase tracking-widest text-slate-600">or</span>
            <span className="h-px flex-1 bg-edge" />
          </div>

          <button onClick={onGoogle} disabled={busy !== ""} className="btn-secondary w-full">
            <svg viewBox="0 0 24 24" className="w-4 h-4" aria-hidden>
              <path
                fill="#EA4335"
                d="M12 5.04c1.62 0 3.06.56 4.2 1.64l3.12-3.12C17.46 1.8 14.96.75 12 .75 7.62.75 3.84 3.27 2.04 6.86l3.66 2.84C6.55 7.02 9.03 5.04 12 5.04z"
              />
              <path
                fill="#4285F4"
                d="M23.25 12.27c0-.79-.07-1.54-.21-2.27H12v4.51h6.34c-.27 1.48-1.11 2.73-2.36 3.58l3.62 2.81c2.12-1.96 3.65-4.85 3.65-8.63z"
              />
              <path
                fill="#FBBC05"
                d="M5.71 14.29a7.06 7.06 0 0 1 0-4.59L2.04 6.86a11.26 11.26 0 0 0 0 10.28l3.67-2.85z"
              />
              <path
                fill="#34A853"
                d="M12 23.25c3.04 0 5.6-1 7.46-2.72l-3.62-2.81c-1 .68-2.29 1.08-3.84 1.08-2.97 0-5.45-1.98-6.3-4.66l-3.66 2.85c1.79 3.6 5.58 6.26 9.96 6.26z"
              />
            </svg>
            Continue with Google
          </button>

          <p className="text-center text-sm text-slate-400 mt-6">
            No clone yet?{" "}
            <Link to="/register" className="font-semibold neon-text hover:opacity-80 transition-opacity">
              Create one
            </Link>
          </p>
        </motion.div>
      </div>
    </div>
  );
}
