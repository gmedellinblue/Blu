import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { motion } from "framer-motion";
import Orb from "@/components/Orb";
import { toast } from "sonner";

export default function Auth() {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const { login, register } = useAuth();
  const nav = useNavigate();

  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const u = mode === "login"
        ? await login(email, password)
        : await register(email, password, name || email.split("@")[0]);
      toast.success(`Bienvenido${u.name ? ", " + u.name : ""}.`);
      nav(u.role === "admin" ? "/admin" : "/");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Error de autenticación");
    } finally {
      setBusy(false);
    }
  };

  const orbSize = typeof window !== "undefined" && window.innerWidth < 640 ? 220 : 360;
  return (
    <div className="relative min-h-[100dvh] w-full overflow-hidden bg-[#050507] flex flex-col items-center justify-start sm:justify-center px-4 sm:px-6 py-8">
      <div className="absolute inset-0 opacity-40 pointer-events-none"
           style={{ background: "radial-gradient(60% 60% at 50% 30%, var(--emo-glow), transparent 70%)" }} />
      <div className="relative sm:absolute sm:top-0 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-10 opacity-90">
        <Orb size={orbSize} />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.7, ease: "easeOut" }}
        className="relative z-10 w-full max-w-md sm:mt-48"
      >
        <div className="glass rounded-3xl p-8">
          <div className="mb-7">
            <h1 className="font-['Outfit'] text-5xl font-light tracking-tighter text-white">Blue</h1>
            <p className="text-sm text-zinc-400 uppercase tracking-[0.3em] mt-2">presencia digital</p>
          </div>

          <form onSubmit={onSubmit} className="space-y-4">
            {mode === "register" && (
              <div>
                <Label htmlFor="name" className="text-zinc-300">Nombre</Label>
                <Input
                  id="name" data-testid="auth-name-input"
                  value={name} onChange={(e) => setName(e.target.value)}
                  className="bg-white/5 border-white/10 text-white emo-border-focus mt-1"
                  placeholder="Tu nombre"
                />
              </div>
            )}
            <div>
              <Label htmlFor="email" className="text-zinc-300">Email</Label>
              <Input
                id="email" data-testid="auth-email-input"
                type="email" required value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="bg-white/5 border-white/10 text-white emo-border-focus mt-1"
                placeholder="tu@email.com"
              />
            </div>
            <div>
              <Label htmlFor="password" className="text-zinc-300">Contraseña</Label>
              <Input
                id="password" data-testid="auth-password-input"
                type="password" required value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="bg-white/5 border-white/10 text-white emo-border-focus mt-1"
                placeholder="••••••••"
              />
            </div>

            <Button
              type="submit" disabled={busy}
              data-testid="auth-submit-button"
              className="w-full rounded-full mt-2 h-11 font-medium tracking-wide"
              style={{ background: "var(--emo-primary)", color: "#050507" }}
            >
              {busy ? "..." : mode === "login" ? "Entrar" : "Crear cuenta"}
            </Button>

            <button
              type="button"
              onClick={() => setMode(mode === "login" ? "register" : "login")}
              className="w-full text-sm text-zinc-400 hover:text-white transition mt-3"
              data-testid="auth-switch-mode"
            >
              {mode === "login" ? "¿No tienes cuenta? Registrarse" : "¿Ya tienes cuenta? Entrar"}
            </button>
          </form>
        </div>
        <p className="text-center text-xs text-zinc-600 mt-6">
          Memoria persistente · Privacidad total · Presencia adaptable
        </p>
      </motion.div>
    </div>
  );
}
