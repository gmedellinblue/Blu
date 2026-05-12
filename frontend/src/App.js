import "@/index.css";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { EmotionProvider } from "@/context/EmotionContext";
import { Toaster } from "sonner";
import OfflineBanner from "@/components/OfflineBanner";
import Auth from "@/pages/Auth";
import Chat from "@/pages/Chat";
import Memory from "@/pages/Memory";
import Analytics from "@/pages/Analytics";
import Identity from "@/pages/Identity";
import Admin from "@/pages/Admin";
import EmotionSettings from "@/pages/EmotionSettings";

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen grid place-items-center bg-[#050507] text-zinc-500">...</div>;
  if (!user) return <Navigate to="/auth" replace />;
  return children;
}

function PublicOnly({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="min-h-screen grid place-items-center bg-[#050507] text-zinc-500">...</div>;
  if (user) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <EmotionProvider>
          <Toaster theme="dark" position="top-right" />
          <OfflineBanner />
          <Routes>
            <Route path="/auth" element={<PublicOnly><Auth /></PublicOnly>} />
            <Route path="/" element={<Protected><Chat /></Protected>} />
            <Route path="/memory" element={<Protected><Memory /></Protected>} />
            <Route path="/analytics" element={<Protected><Analytics /></Protected>} />
            <Route path="/identity" element={<Protected><Identity /></Protected>} />
            <Route path="/settings/emotions" element={<Protected><EmotionSettings /></Protected>} />
            <Route path="/admin" element={<Protected><Admin /></Protected>} />
          </Routes>
        </EmotionProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
