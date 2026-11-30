import { NavLink, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  CalendarClock,
  Globe,
  LayoutDashboard,
  LogOut,
  Moon,
  ScanFace,
  ScanLine,
  Settings,
  Shirt,
  Sparkles,
  Stethoscope,
  Sun,
  Brain,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { CURRENCY_SYMBOLS, useCurrency, type CurrencyCode } from "../../context/CurrencyContext";
import { useTheme } from "../../context/ThemeContext";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/clone", label: "My Clone", icon: ScanFace },
  { to: "/scan", label: "Body Scan", icon: ScanLine },
  { to: "/fashion", label: "Fashion AI", icon: Shirt },
  { to: "/healthcare", label: "Health", icon: Stethoscope },
  { to: "/knowledge", label: "Knowledge", icon: Brain },
  { to: "/assistant", label: "AI Assistant", icon: Sparkles },
  { to: "/timeline", label: "Timeline", icon: CalendarClock },
  { to: "/settings", label: "Settings", icon: Settings },
];

export function Sidebar() {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const { currency, setCurrency } = useCurrency();
  const navigate = useNavigate();

  return (
    <aside className="hidden md:flex flex-col w-64 shrink-0 h-screen sticky top-0 glass rounded-none border-y-0 border-l-0 px-4 py-6">
      <div className="flex items-center gap-2.5 px-2 mb-8">
        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-neon-violet to-neon-cyan grid place-items-center shadow-glow">
          <ScanFace className="w-5 h-5 text-white" />
        </div>
        <div>
          <p className="font-display font-bold leading-none">Virtual Human</p>
          <p className="text-[11px] text-slate-500 tracking-widest uppercase mt-1">
            Clone Platform
          </p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto">
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === "/dashboard"}>
            {({ isActive }) => (
              <span
                className={`relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  isActive
                    ? "text-white"
                    : "text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]"
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="nav-pill"
                    className="absolute inset-0 rounded-xl bg-gradient-to-r from-neon-violet/25 to-neon-cyan/10 border border-neon-violet/30"
                    transition={{ type: "spring", bounce: 0.25, duration: 0.5 }}
                  />
                )}
                <Icon className={`w-[18px] h-[18px] relative z-10 ${isActive ? "text-neon-cyan" : ""}`} />
                <span className="relative z-10">{label}</span>
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="pt-4 space-y-1 border-t border-edge/60">
        <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl text-sm text-slate-400">
          <span className="flex items-center gap-2 text-xs">
            <Globe className="w-4 h-4 text-neon-cyan" /> Currency
          </span>
          <select
            aria-label="Select currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
            className="bg-black/30 border border-edge rounded-lg px-2 py-1 text-xs text-slate-200 outline-none focus:border-neon-cyan"
          >
            {(Object.keys(CURRENCY_SYMBOLS) as CurrencyCode[]).map((code) => (
              <option key={code} value={code}>
                {code} ({CURRENCY_SYMBOLS[code]})
              </option>
            ))}
          </select>
        </div>
        <button
          onClick={toggle}
          className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] w-full"
        >
          {theme === "dark" ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
          {theme === "dark" ? "Light mode" : "Dark mode"}
        </button>
        <div className="flex items-center gap-3 px-3.5 py-2">
          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-600/80 to-sky-400/70 grid place-items-center text-sm font-bold text-white">
            {(user?.full_name ?? user?.email ?? "?")[0].toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium truncate">{user?.full_name ?? "Member"}</p>
            <p className="text-[11px] text-slate-500 truncate">{user?.email ?? user?.phone}</p>
          </div>
          <button
            onClick={async () => {
              await logout();
              navigate("/login", { replace: true });
            }}
            title="Sign out"
            className="text-slate-500 hover:text-red-400 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}

/** Mobile bottom navigation */
export function MobileNav() {
  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-50 glass rounded-none border-x-0 border-b-0 px-1 pb-[env(safe-area-inset-bottom)]">
      <div className="grid grid-cols-5">
        {NAV.filter((_, i) => [0, 1, 3, 4, 6].includes(i)).map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === "/dashboard"}>
            {({ isActive }) => (
              <span className="flex flex-col items-center gap-0.5 py-2 text-[10px]">
                <Icon
                  className={`w-5 h-5 ${isActive ? "text-neon-cyan drop-shadow-[0_0_6px_rgba(34,211,238,0.7)]" : "text-slate-500"}`}
                />
                <span className={isActive ? "text-neon-cyan" : "text-slate-500"}>{label.split(" ")[0]}</span>
              </span>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
