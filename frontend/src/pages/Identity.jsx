import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { Link } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ArrowLeft } from "lucide-react";
import Orb from "@/components/Orb";
import { toast } from "sonner";

export default function Identity() {
  const { user, updateBlueName } = useAuth();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user?.blue_name) setName(user.blue_name);
    else if (user) setName("Blue");
  }, [user?.blue_name]);

  const save = async (e) => {
    e?.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) { toast.error("Pon un nombre"); return; }
    if (trimmed === user?.blue_name) { toast.info("Ese ya es el nombre actual"); return; }
    setBusy(true);
    try {
      const updated = await updateBlueName(trimmed);
      const finalName = updated?.blue_name || trimmed;
      toast.success(`Está bien. Desde ahora puedes llamarme ${finalName}.`);
    } catch (err) {
      toast.error(err?.response?.data?.detail || "No se pudo actualizar");
    } finally { setBusy(false); }
  };

  return (
    <div className="min-h-[100dvh] bg-[#050507] text-white px-4 sm:px-6 py-6 sm:py-8">
      <div className="max-w-2xl mx-auto">
        <Link to="/" className="inline-flex items-center gap-2 text-zinc-400 hover:text-white mb-6 text-sm" data-testid="back-to-chat">
          <ArrowLeft size={14} /> Volver al chat
        </Link>

        <h1 className="font-['Outfit'] text-4xl font-light tracking-tighter mb-2">Identidad</h1>
        <p className="text-zinc-400 mb-8 text-sm">Personaliza el nombre de tu presencia digital. La memoria, personalidad e historial se conservan.</p>

        <div className="flex justify-center mb-2">
          <Orb size={typeof window !== "undefined" && window.innerWidth < 640 ? 160 : 220} />
        </div>

        <form onSubmit={save} className="glass rounded-2xl p-6">
          <Label htmlFor="blue-name" className="text-zinc-300">Nombre</Label>
          <Input
            id="blue-name"
            value={name} onChange={(e) => setName(e.target.value)}
            data-testid="identity-name-input"
            className="bg-white/5 border-white/10 text-white emo-border-focus mt-1 text-lg"
            autoComplete="off"
          />
          <p className="text-xs text-zinc-500 mt-3">
            Ejemplo: "Quiero llamarte Nova." → desde ahora será Nova, sin perder memoria ni continuidad.
          </p>
          <p className="text-[11px] text-zinc-600 mt-2">Nombre actual: <span className="text-zinc-400">{user?.blue_name || "(cargando…)"}</span></p>
          <Button type="submit" disabled={busy || !name.trim()} className="rounded-full mt-5"
            data-testid="identity-save-btn"
            style={{ background: "var(--emo-primary)", color: "#050507" }}>
            {busy ? "Guardando..." : "Guardar"}
          </Button>
        </form>

        <div className="mt-8 glass rounded-2xl p-6">
          <p className="text-xs uppercase tracking-widest text-zinc-500 mb-3">Cuenta</p>
          <p className="text-sm text-zinc-300">{user?.email}</p>
          <p className="text-xs text-zinc-500 mt-1">Rol: {user?.role}</p>
        </div>
      </div>
    </div>
  );
}
