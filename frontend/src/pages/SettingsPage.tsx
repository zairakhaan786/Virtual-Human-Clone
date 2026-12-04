import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import {
  Database,
  Download,
  KeyRound,
  Laptop,
  Loader2,
  Shield,
  ShieldCheck,
  ShieldOff,
  Trash2,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api, errMessage } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { GlowCard, PageHeader } from "../components/layout/AppLayout";

interface SessionItem {
  id: string;
  user_agent: string | null;
  ip_address: string | null;
  created_at: string;
  expires_at: string;
  is_revoked: boolean;
}

interface MfaSetupData {
  secret: string;
  otpauth_url: string;
  qr_png_base64: string;
}

export default function SettingsPage() {
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();

  // Sessions
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);

  // Password
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwSaving, setPwSaving] = useState(false);

  // MFA
  const [mfaEnabled, setMfaEnabled] = useState<boolean>(Boolean(user?.is_mfa_enabled));
  const [mfaSetup, setMfaSetup] = useState<MfaSetupData | null>(null);
  const [mfaCode, setMfaCode] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [mfaBusy, setMfaBusy] = useState(false);

  // GDPR & RAG
  const [exporting, setExporting] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setMfaEnabled(Boolean(user?.is_mfa_enabled));
  }, [user]);

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true);
    try {
      const res = await api.get<SessionItem[]>("/auth/sessions");
      setSessions(res.data);
    } catch {
      setSessions([]);
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const revokeSession = async (id: string) => {
    try {
      await api.delete(`/auth/sessions/${id}`);
      toast.success("Session revoked");
      await loadSessions();
    } catch (err) {
      toast.error(errMessage(err, "Could not revoke session"));
    }
  };

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("New password must be at least 8 characters");
      return;
    }
    setPwSaving(true);
    try {
      await api.patch("/auth/me/password", {
        current_password: currentPassword,
        new_password: newPassword,
      });
      toast.success("Password updated — please sign in again");
      setCurrentPassword("");
      setNewPassword("");
      await logout();
      navigate("/login", { replace: true });
    } catch (err) {
      toast.error(errMessage(err, "Password update failed"));
    } finally {
      setPwSaving(false);
    }
  };

  const startMfaSetup = async () => {
    setMfaBusy(true);
    try {
      const res = await api.post<MfaSetupData>("/auth/me/mfa/setup");
      setMfaSetup(res.data);
      toast.success("Scan the QR code in your authenticator app");
    } catch (err) {
      toast.error(errMessage(err, "Could not start MFA setup"));
    } finally {
      setMfaBusy(false);
    }
  };

  const verifyMfa = async () => {
    if (!mfaCode.trim()) return;
    setMfaBusy(true);
    try {
      await api.post("/auth/me/mfa/verify", { code: mfaCode.trim() });
      setMfaEnabled(true);
      setMfaSetup(null);
      setMfaCode("");
      await refreshUser();
      toast.success("Two-factor authentication enabled");
    } catch (err) {
      toast.error(errMessage(err, "Invalid authenticator code"));
    } finally {
      setMfaBusy(false);
    }
  };

  const disableMfa = async () => {
    if (!disableCode.trim()) return;
    setMfaBusy(true);
    try {
      await api.delete("/auth/me/mfa", { params: { code: disableCode.trim() } });
      setMfaEnabled(false);
      setDisableCode("");
      await refreshUser();
      toast.success("Two-factor authentication disabled");
    } catch (err) {
      toast.error(errMessage(err, "Invalid code"));
    } finally {
      setMfaBusy(false);
    }
  };

  const exportData = async () => {
    setExporting(true);
    try {
      const res = await api.get("/auth/export");
      const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `vhc-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast.success("Personal data export downloaded");
    } catch (err) {
      toast.error(errMessage(err, "Export failed"));
    } finally {
      setExporting(false);
    }
  };

  const reindexRag = async () => {
    setReindexing(true);
    try {
      const res = await api.post<{ indexed_documents?: number }>("/auth/reindex");
      toast.success(`RAG index rebuilt (${res.data.indexed_documents ?? 0} documents)`);
    } catch (err) {
      toast.error(errMessage(err, "Reindex failed"));
    } finally {
      setReindexing(false);
    }
  };

  const eraseAccount = async () => {
    setDeleting(true);
    try {
      await api.delete("/auth/me");
      toast.success("Account and personal data erased");
      await logout();
      navigate("/login", { replace: true });
    } catch (err) {
      toast.error(errMessage(err, "Account erasure failed"));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Security & Privacy"
        subtitle="Manage sessions, two-factor authentication, RAG index, and GDPR data controls"
        icon={<Shield className="w-5 h-5" />}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Password Change */}
        <GlowCard>
          <div className="flex items-center gap-3 mb-4">
            <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-edge grid place-items-center text-neon-violet">
              <KeyRound size={17} />
            </div>
            <div>
              <h2 className="font-display font-semibold">Change password</h2>
              <p className="text-xs text-slate-500">Updating your password revokes all active sessions</p>
            </div>
          </div>
          <form onSubmit={changePassword} className="space-y-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Current password</label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="input-field"
                placeholder="••••••••"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">New password</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input-field"
                placeholder="Min 8 characters"
                required
              />
            </div>
            <button type="submit" disabled={pwSaving} className="btn-primary">
              {pwSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Update password"}
            </button>
          </form>
        </GlowCard>

        {/* TOTP MFA */}
        <GlowCard>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-edge grid place-items-center text-neon-cyan">
                {mfaEnabled ? <ShieldCheck size={17} /> : <ShieldOff size={17} />}
              </div>
              <div>
                <h2 className="font-display font-semibold">Two-factor authentication</h2>
                <p className="text-xs text-slate-500">
                  Status: {mfaEnabled ? "Enabled (TOTP)" : "Not enabled"}
                </p>
              </div>
            </div>
            <span
              className={`chip ${
                mfaEnabled ? "!border-emerald-400/40 !text-emerald-300" : "!border-amber-400/40 !text-amber-300"
              }`}
            >
              {mfaEnabled ? "Protected" : "Off"}
            </span>
          </div>

          {!mfaEnabled && !mfaSetup && (
            <button onClick={startMfaSetup} disabled={mfaBusy} className="btn-secondary">
              {mfaBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              Set up TOTP MFA
            </button>
          )}

          {!mfaEnabled && mfaSetup && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-3">
              <div className="flex items-center gap-4">
                <img
                  src={`data:image/png;base64,${mfaSetup.qr_png_base64}`}
                  alt="MFA QR Code"
                  className="w-28 h-28 rounded-xl border border-edge bg-white p-1"
                />
                <div className="text-xs text-slate-400 space-y-1 min-w-0">
                  <p className="font-medium text-slate-200">Scan with Google Authenticator / 1Password</p>
                  <p className="break-all font-mono text-[11px] text-slate-400">Secret: {mfaSetup.secret}</p>
                </div>
              </div>
              <div className="flex gap-2">
                <input
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="6-digit code"
                  className="input-field max-w-[160px]"
                />
                <button onClick={verifyMfa} disabled={mfaBusy} className="btn-primary">
                  Verify & enable
                </button>
              </div>
            </motion.div>
          )}

          {mfaEnabled && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value)}
                placeholder="Enter TOTP code to disable"
                className="input-field max-w-[210px]"
              />
              <button onClick={disableMfa} disabled={mfaBusy} className="btn-secondary !text-red-400">
                Disable MFA
              </button>
            </div>
          )}
        </GlowCard>
      </div>

      {/* Active Sessions */}
      <GlowCard>
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-edge grid place-items-center text-neon-violet">
            <Laptop size={17} />
          </div>
          <div>
            <h2 className="font-display font-semibold">Active sessions</h2>
            <p className="text-xs text-slate-500">Rotating refresh tokens tied to your account</p>
          </div>
        </div>
        {sessionsLoading ? (
          <div className="h-20 animate-pulse rounded-xl bg-panel/60" />
        ) : sessions.length === 0 ? (
          <p className="text-sm text-slate-500">No active refresh sessions recorded.</p>
        ) : (
          <div className="space-y-2">
            {sessions.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-edge bg-black/20 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{s.user_agent ?? "API / Browser client"}</p>
                  <p className="text-xs text-slate-500">
                    IP: {s.ip_address ?? "unknown"} · Created {new Date(s.created_at).toLocaleString()}
                  </p>
                </div>
                <button
                  onClick={() => revokeSession(s.id)}
                  className="btn-secondary !py-1.5 !px-3 text-xs !text-red-400"
                >
                  Revoke
                </button>
              </div>
            ))}
          </div>
        )}
      </GlowCard>

      {/* Privacy & GDPR */}
      <GlowCard>
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 rounded-xl bg-white/[0.04] border border-edge grid place-items-center text-neon-cyan">
            <Database size={17} />
          </div>
          <div>
            <h2 className="font-display font-semibold">Privacy, GDPR & AI Index</h2>
            <p className="text-xs text-slate-500">
              Export your complete JSON archive, rebuild your vector index, or permanently erase your account
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <button onClick={exportData} disabled={exporting} className="btn-secondary">
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            Export my data (JSON)
          </button>
          <button onClick={reindexRag} disabled={reindexing} className="btn-secondary">
            {reindexing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Database className="w-4 h-4" />}
            Rebuild AI RAG index
          </button>
          {!confirmDelete ? (
            <button
              onClick={() => setConfirmDelete(true)}
              className="btn-secondary !text-red-400 hover:!border-red-400/50 ml-auto"
            >
              <Trash2 className="w-4 h-4" /> Delete account
            </button>
          ) : (
            <div className="flex items-center gap-2 ml-auto">
              <span className="text-xs text-red-300">Erase all clone, fashion & health data?</span>
              <button onClick={eraseAccount} disabled={deleting} className="btn-primary !bg-red-600">
                {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : "Confirm erase"}
              </button>
              <button onClick={() => setConfirmDelete(false)} className="btn-secondary">
                Cancel
              </button>
            </div>
          )}
        </div>
      </GlowCard>
    </div>
  );
}
