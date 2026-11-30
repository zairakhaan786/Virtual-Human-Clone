import { useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "../context/AuthContext";
import { errMessage } from "../api/client";

export default function AuthCallbackPage() {
  const [params] = useSearchParams();
  const { handleGoogleCallback } = useAuth();
  const navigate = useNavigate();
  const calledRef = useRef(false);

  useEffect(() => {
    if (calledRef.current) return;
    calledRef.current = true;

    const code = params.get("code");
    const error = params.get("error");

    if (error) {
      toast.error(`Authentication error: ${error}`);
      navigate("/login", { replace: true });
      return;
    }

    if (!code) {
      toast.error("No authorization code provided");
      navigate("/login", { replace: true });
      return;
    }

    handleGoogleCallback(code)
      .then(() => {
        toast.success("Successfully signed in with Google!");
        navigate("/dashboard", { replace: true });
      })
      .catch((err) => {
        toast.error(errMessage(err, "Failed to complete sign-in"));
        navigate("/login", { replace: true });
      });
  }, [params, handleGoogleCallback, navigate]);

  return (
    <div className="min-h-screen bg-bg-dark flex flex-col items-center justify-center p-4">
      <div className="flex flex-col items-center gap-4 text-center">
        <Loader2 className="w-8 h-8 animate-spin text-neon-cyan" />
        <p className="text-slate-300 font-medium">Completing authentication with Google…</p>
      </div>
    </div>
  );
}
