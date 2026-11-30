import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import toast, { Toaster } from "react-hot-toast";
import { ArrowRight, Check, Loader2, Lock, Mail, ScanFace, User } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { errMessage } from "../api/client";

function strengthOf(pw: string): { score: number; label: string } {
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  const labels = ["Too short", "Weak", "Fair", "Good", "Strong", "Fortress"];
  return { score, label: labels[score] };
}

const BAR_COLORS = ["bg-red-500", "bg-red-400", "bg-amber-400", "bg-neon-amber", "bg-neon-green", "bg-neon-cyan"];

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);

  const strength = useMemo(() => strengthOf(password), [password]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!consent) {
      toast.error("Please accept the data processing consent to continue");
      return;
    }
    setBusy(true);
    try {
      await register({
        email: email.trim(),
        password,
        full_name: fullName.trim() || undefined,
        consent_given: true,
      });
      toast.success("Your clone is waking up");
      navigate("/dashboard", { replace: true });
    } catch (err) {
      toast.error(errMessage(err, "Registration failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-void aurora-bg flex items-center justify-center px-4 py-10">
      <Toaster
        position="top-center"
        toastOptions={{
          style: {
            background: "rgba(19,16,36,0.92)",
            color: "#e2e8f0",
            border: "1px solid rgba(139,92,246,0.35)",
            borderRadius: "14px",
            backdropFilter: "blur(12px)",
          },
        }}
      />

      <motion.div
        aria-hidden
        className="absolute w-[420px] h-[420px] rounded-full bg-neon-violet/15 blur-3xl top-[-140px] right-[-120px] pointer-events-none"
        animate={{ x: [0, -50, 20, 0], y: [0, 40, -30, 0] }}
        transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
      />
      <motion.div
        aria-hidden
        className="absolute w-[320px] h-[320px] rounded-full bg-neon-cyan/10 blur-3xl bottom-[-100px] left-[-80px] pointer-events-none"
        animate={{ x: [0, 40, -20, 0], y: [0, -35, 25, 0] }}
        transition={{ duration: 15, repeat: Infinity, ease: "easeInOut" }}
      />

      <motion.div
        initial={{ opacity: 0, y: 26 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        className="relative z-10 w-full max-w-md"
      >
        <div className="flex flex-col items-center mb-7">
          <motion.div
            initial={{ scale: 0.5, rotate: -12 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: "spring", bounce: 0.45, duration: 0.8 }}
            className="w-14 h-14 rounded-2xl bg-gradient-to-br from-neon-violet via-fuchsia-600 to-neon-cyan grid place-items-center shadow-glow"
          >
            <ScanFace className="w-7 h-7 text-white" />
          </motion.div>
          <h1 className="font-display text-xl font-bold tracking-tight mt-3.5">
            Begin your <span className="neon-text">digital twin</span>
          </h1>
        </div>

        <form onSubmit={onSubmit} className="glass p-7 md:p-8 space-y-4">
          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 mb-1.5">
              Full name
            </label>
            <div className="relative">
              <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ada Lovelace"
                className="input-field pl-10"
              />
            </div>
          </div>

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
                onChange={(e) => setEmail(e.target.value)}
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
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="input-field pl-10"
              />
            </div>

            {/* Strength meter */}
            {password.length > 0 && (
              <div className="mt-2.5">
                <div className="grid grid-cols-5 gap-1.5">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <span
                      key={i}
                      className={`h-1 rounded-full transition-colors duration-300 ${
                        i < strength.score ? BAR_COLORS[strength.score] : "bg-edge"
                      }`}
                    />
                  ))}
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Strength:{" "}
                  <span className={strength.score >= 3 ? "text-neon-green" : "text-amber-300"}>
                    {strength.label}
                  </span>
                </p>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setConsent((c) => !c)}
            className={`flex items-start gap-3 w-full text-left rounded-xl border p-3.5 transition-colors ${
              consent
                ? "border-neon-violet/50 bg-neon-violet/[0.08]"
                : "border-edge bg-white/[0.02] hover:border-slate-500/60"
            }`}
          >
            <span
              className={`mt-0.5 w-4.5 h-4.5 min-w-[18px] min-h-[18px] rounded-md grid place-items-center border transition-colors ${
                consent ? "bg-gradient-to-br from-neon-violet to-fuchsia-600 border-transparent" : "border-slate-500"
              }`}
            >
              {consent && <Check className="w-3 h-3 text-white" />}
            </span>
            <span className="text-xs leading-relaxed text-slate-400">
              I consent to the processing of my personal and health data to build and operate my virtual
              human clone, as described in the Privacy Policy and in accordance with GDPR. I can withdraw
              consent at any time.
            </span>
          </button>

          <button type="submit" disabled={busy || !consent} className="btn-primary w-full">
            {busy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <>
                Create my clone <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>

          <p className="text-center text-sm text-slate-400 pt-1">
            Already digitized?{" "}
            <Link to="/login" className="font-semibold neon-text hover:opacity-80 transition-opacity">
              Sign in
            </Link>
          </p>
        </form>
      </motion.div>
    </div>
  );
}
