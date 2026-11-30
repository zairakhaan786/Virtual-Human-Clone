import { type ReactNode } from "react";
import { motion } from "framer-motion";
import { Toaster } from "react-hot-toast";
import { MobileNav, Sidebar } from "./Sidebar";

export function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen bg-void aurora-bg">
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
      <Sidebar />
      <main className="flex-1 min-w-0 px-4 md:px-8 py-6 pb-24 md:pb-10">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="max-w-6xl mx-auto"
        >
          {children}
        </motion.div>
      </main>
      <MobileNav />
    </div>
  );
}

/** Standard page header used by every module page */
export function PageHeader({
  title,
  subtitle,
  icon,
}: {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 mb-6">
      {icon && (
        <div className="w-11 h-11 rounded-2xl glass grid place-items-center text-neon-cyan">
          {icon}
        </div>
      )}
      <div>
        <h1 className="font-display text-xl md:text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-slate-400 mt-0.5">{subtitle}</p>}
      </div>
    </div>
  );
}

/** Animated card with spring entrance */
export function GlowCard({
  children,
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className={`glass glass-hover p-5 ${className}`}
    >
      {children}
    </motion.div>
  );
}
