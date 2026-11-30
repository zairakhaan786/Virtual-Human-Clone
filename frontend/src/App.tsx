import { Navigate, Route, Routes } from "react-router-dom";
import { AppLayout } from "./components/layout/AppLayout";
import { ProtectedRoute } from "./components/ProtectedRoute";
import LandingPage from "./pages/LandingPage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import AuthCallbackPage from "./pages/AuthCallbackPage";
import DashboardPage from "./pages/DashboardPage";
import CloneProfilePage from "./pages/CloneProfilePage";
import ScanPage from "./pages/ScanPage";
import FashionPage from "./pages/FashionPage";
import HealthcarePage from "./pages/HealthcarePage";
import KnowledgePage from "./pages/KnowledgePage";
import AssistantPage from "./pages/AssistantPage";
import SettingsPage from "./pages/SettingsPage";
import TimelinePage from "./pages/TimelinePage";

const PROTECTED_PATHS = [
  "/dashboard",
  "/clone",
  "/scan",
  "/fashion",
  "/healthcare",
  "/knowledge",
  "/assistant",
  "/timeline",
  "/settings",
] as const;

export default function App() {
  return (
    <Routes>
      {/* public */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/auth/callback" element={<AuthCallbackPage />} />

      {/* app (protected) */}
      {PROTECTED_PATHS.map((path) => (
        <Route
          key={path}
          path={path}
          element={
            <ProtectedRoute>
              <AppLayout>
                {path === "/dashboard" && <DashboardPage />}
                {path === "/clone" && <CloneProfilePage />}
                {path === "/scan" && <ScanPage />}
                {path === "/fashion" && <FashionPage />}
                {path === "/healthcare" && <HealthcarePage />}
                {path === "/knowledge" && <KnowledgePage />}
                {path === "/assistant" && <AssistantPage />}
                {path === "/timeline" && <TimelinePage />}
                {path === "/settings" && <SettingsPage />}
              </AppLayout>
            </ProtectedRoute>
          }
        />
      ))}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
