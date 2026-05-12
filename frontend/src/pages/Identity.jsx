import { useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useEmotion } from "@/context/EmotionContext";
import { resolveShape } from "@/lib/shapes";
import { api } from "@/lib/api";
import { Link } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { ArrowLeft, User, Mail, Lock, Shapes, Wand2, AlertTriangle, Trash2 } from "lucide-react";
import Orb from "@/components/Orb";
import { toast } from "sonner";

const SHAPES = [
  { id: "orb", label: "Orbe", hint: "Esfera (clásico)" },
  { id: "face", label: "Rostro", hint: "Ojos y sonrisa" },
  { id: "robot", label: "Robot", hint: "Cabeza geométrica" },
  { id: "eye", label: "Ojo", hint: "Iris y pupila" },
  { id: "heart", label: "Corazón", hint: "Latido suave" },
  { id: "flame", label: "Llama", hint: "Fuego inquieto" },
  { id: "crystal", label: "Cristal", hint: "Octaedro reflexivo" },
];

export default function Identity() {
  const { user, updateBlueName, refreshUser, setUser, logout } = useAuth();
  const { emotion } = useEmotion();
  const [blueName, setBlueName] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [currentPwd, setCurrentPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [shape, setShape] = useState("orb");
  const [shapeMode, setShapeMode] = useState("auto");
  const [busy, setBusy] = useState(false);
  const [busyProfile, setBusyProfile] = useState(false);
  const [busyShape, setBusyShape] = useState(false);
  // Danger zone state
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [delPwd, setDelPwd] = useState("");
  const [delConfirm, setDelConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!user) return;
    setBlueName(user.blue_name || "Blue");
    setName(user.name || "");
    setEmail(user.email || "");
    setShape(user.avatar_shape || "orb");
    setShapeMode(user.shape_mode || "auto");
  }, [user?.blue_name, user?.name, user?.email, user?.avatar_shape, user?.shape_mode]); // eslint-disable-line

  const saveBlueName = async (e) => {
    e?.preventDefault();
    const trimmed = blueName.trim();
    if (!trimmed) { toast.error("Pon un nombre"); return; }
    if (trimmed === user?.blue_name) { toast.info("Ese ya es el nombre actual"); return; }
    setBusy(true);
    try {
      const updated = await updateBlueName(trimmed);
      toast.success(`Está bien. Desde ahora puedes llamarme ${updated?.blue_name || trimmed}.`);
    } catch (err) {
      toast.error(err?.response?.data?.detail || "No se pudo actualizar");
    } finally { setBusy(false); }
  };

  const saveProfile = async (e) => {
    e?.preventDefault();
    const body = {};
    if (name.trim() && name.trim() !== user?.name) body.name = name.trim();
    if (email.trim() && email.trim().toLowerCase() !== user?.email) body.email = email.trim();
    if (newPwd) body.new_password = newPwd;
    if (body.email || body.new_password) body.current_password = currentPwd;

    if (Object.keys(body).length === 0) { toast.info("Sin cambios"); return; }
    if ((body.email || body.new_password) && !currentPwd) {
      toast.error("Contraseña actual requerida para cambiar email o contraseña"); return;
    }
    if (body.new_password && body.new_password.length < 6) {
      toast.error("Contraseña nueva mínimo 6 caracteres"); return;
    }
    setBusyProfile(true);
    try {
      const { data } = await api.put("/auth/profile", body);
      setUser(data);
      toast.success("Datos actualizados");
      setCurrentPwd(""); setNewPwd("");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "No se pudo actualizar");
    } finally {
      setBusyProfile(false);
    }
  };

  const pickShape = async (id) => {
    if (id === shape) return;
    setShape(id); // optimistic — Orb morphs immediately
    setBusyShape(true);
    try {
      const { data } = await api.put("/auth/profile", { avatar_shape: id });
      setUser(data);
      toast.success(`Forma cambiada a ${SHAPES.find(s => s.id === id)?.label}`);
    } catch (err) {
      setShape(user?.avatar_shape || "orb");
      toast.error("No se pudo cambiar la forma");
    } finally { setBusyShape(false); }
  };

  const toggleShapeMode = async () => {
    const next = shapeMode === "auto" ? "manual" : "auto";
    setShapeMode(next);
    try {
      const { data } = await api.put("/auth/profile", { shape_mode: next });
      setUser(data);
      toast.success(next === "auto"
        ? "Forma automática activada — cambiará según la emoción"
        : "Forma manual — siempre usará la que elijas");
    } catch (err) {
      setShapeMode(shapeMode);
      toast.error("No se pudo cambiar el modo");
    }
  };

  // Preview shape: respect shape_mode + current emotion
  const previewShape = resolveShape(emotion, shape, shapeMode);

  const deleteAccount = async () => {
    if (!delPwd || !delConfirm) {
      toast.error("Completa la contraseña y la confirmación");
      return;
    }
    setDeleting(true);
    try {
      await api.delete("/auth/account", {
        data: { password: delPwd, confirm: delConfirm },
      });
      toast.success("Cuenta eliminada. Adiós.", { duration: 4000 });
      setDeleteOpen(false);
      setTimeout(() => logout(), 800);
    } catch (err) {
      toast.error(err?.response?.data?.detail || "No se pudo eliminar la cuenta");
    } finally {
      setDeleting(false);
    }
  };

  const canDelete = user?.role !== "admin";

  return (
    <div className="min-h-[100dvh] bg-[#050507] text-white px-4 sm:px-6 py-6 sm:py-8">
      <div className="max-w-2xl mx-auto">
        <Link to="/" className="inline-flex items-center gap-2 text-zinc-400 hover:text-white mb-6 text-sm" data-testid="back-to-chat">
          <ArrowLeft size={14} /> Volver al chat
        </Link>

        <h1 className="font-['Outfit'] text-4xl font-light tracking-tighter mb-2">Identidad</h1>
        <p className="text-zinc-400 mb-6 text-sm">Personaliza el nombre, la forma visual y tus datos personales. La memoria y el historial se conservan.</p>

        <div className="flex justify-center mb-2">
          <Orb size={typeof window !== "undefined" && window.innerWidth < 640 ? 180 : 240} shape={previewShape} />
        </div>
        <p className="text-center text-[10px] uppercase tracking-widest text-zinc-600 mb-6">Toca el orbe para una onda</p>

        {/* Shape picker */}
        <div className="glass rounded-2xl p-5 mb-6" data-testid="identity-shape-picker">
          <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
            <div className="flex items-center gap-2">
              <Shapes size={16} className="emo-text" />
              <h2 className="font-['Outfit'] text-lg">Forma visual</h2>
            </div>
            <button
              type="button"
              onClick={toggleShapeMode}
              data-testid="shape-mode-toggle"
              className={`inline-flex items-center gap-1.5 text-[11px] uppercase tracking-widest px-3 py-1.5 rounded-full transition ${
                shapeMode === "auto"
                  ? "bg-white/[0.08] text-white border border-white/20"
                  : "bg-white/[0.02] text-zinc-400 border border-white/10 hover:text-white"
              }`}
              style={shapeMode === "auto" ? { boxShadow: `0 0 0 1px var(--emo-primary)` } : undefined}
            >
              <Wand2 size={12} />
              {shapeMode === "auto" ? "Auto por emoción" : "Manual"}
            </button>
          </div>
          {shapeMode === "auto" && (
            <p className="text-[11px] text-zinc-500 mb-3 leading-relaxed">
              La forma cambia automáticamente: feliz → Rostro · romántica → Corazón · triste → Ojo · filosófica → Cristal · técnica → Robot · tensa → Llama · neutral → tu forma elegida.
            </p>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {SHAPES.map((s) => (
              <button
                key={s.id}
                onClick={() => pickShape(s.id)}
                disabled={busyShape}
                data-testid={`shape-btn-${s.id}`}
                className={`text-left px-3 py-3 rounded-xl border transition ${
                  shape === s.id
                    ? "bg-white/[0.08] border-white/30"
                    : "bg-white/[0.02] border-white/10 hover:bg-white/[0.05] hover:border-white/20"
                }`}
                style={shape === s.id ? { boxShadow: `0 0 0 1px var(--emo-primary)` } : undefined}
              >
                <p className="text-sm font-medium" style={shape === s.id ? { color: "var(--emo-primary)" } : { color: "white" }}>{s.label}</p>
                <p className="text-[10px] text-zinc-500 mt-0.5 leading-tight">{s.hint}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Blue name */}
        <form onSubmit={saveBlueName} className="glass rounded-2xl p-5 mb-6">
          <Label htmlFor="blue-name" className="text-zinc-300 text-sm">Nombre de tu presencia</Label>
          <Input
            id="blue-name"
            value={blueName}
            onChange={(e) => setBlueName(e.target.value)}
            data-testid="identity-name-input"
            className="bg-white/5 border-white/10 text-white emo-border-focus mt-1.5 text-lg"
            autoComplete="off"
          />
          <p className="text-[11px] text-zinc-600 mt-2">
            Actual: <span className="text-zinc-400">{user?.blue_name || "(cargando…)"}</span>
          </p>
          <Button type="submit" disabled={busy || !blueName.trim()} className="rounded-full mt-4 h-9 text-sm"
            data-testid="identity-save-btn"
            style={{ background: "var(--emo-primary)", color: "#050507" }}>
            {busy ? "Guardando..." : "Guardar nombre"}
          </Button>
        </form>

        {/* User profile */}
        <form onSubmit={saveProfile} className="glass rounded-2xl p-5 mb-6" data-testid="profile-form">
          <div className="flex items-center gap-2 mb-3">
            <User size={16} className="emo-text" />
            <h2 className="font-['Outfit'] text-lg">Tus datos personales</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <Label htmlFor="profile-name" className="text-zinc-400 text-xs">Tu nombre</Label>
              <Input id="profile-name" value={name} onChange={(e) => setName(e.target.value)}
                className="bg-white/5 border-white/10 text-white mt-1" data-testid="profile-name-input" />
            </div>
            <div>
              <Label htmlFor="profile-email" className="text-zinc-400 text-xs flex items-center gap-1">
                <Mail size={11} /> Email
              </Label>
              <Input id="profile-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                className="bg-white/5 border-white/10 text-white mt-1" data-testid="profile-email-input" />
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-white/5">
            <p className="text-[11px] uppercase tracking-widest text-zinc-500 mb-2 flex items-center gap-1.5">
              <Lock size={11} /> Cambiar email o contraseña
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="profile-current" className="text-zinc-400 text-xs">Contraseña actual</Label>
                <Input id="profile-current" type="password" value={currentPwd} onChange={(e) => setCurrentPwd(e.target.value)}
                  placeholder="••••••••" autoComplete="current-password"
                  className="bg-white/5 border-white/10 text-white mt-1" data-testid="profile-current-pwd-input" />
              </div>
              <div>
                <Label htmlFor="profile-newpwd" className="text-zinc-400 text-xs">Nueva contraseña</Label>
                <Input id="profile-newpwd" type="password" value={newPwd} onChange={(e) => setNewPwd(e.target.value)}
                  placeholder="mínimo 6 caracteres" autoComplete="new-password"
                  className="bg-white/5 border-white/10 text-white mt-1" data-testid="profile-new-pwd-input" />
              </div>
            </div>
            <p className="text-[10px] text-zinc-600 mt-2">
              Solo necesitas tu contraseña actual si vas a cambiar el email o la contraseña.
            </p>
          </div>

          <Button type="submit" disabled={busyProfile} className="rounded-full mt-5 h-9 text-sm"
            data-testid="profile-save-btn"
            style={{ background: "var(--emo-primary)", color: "#050507" }}>
            {busyProfile ? "Guardando..." : "Guardar datos"}
          </Button>
        </form>

        <div className="glass rounded-2xl p-5 mb-6">
          <p className="text-xs uppercase tracking-widest text-zinc-500 mb-2">Cuenta</p>
          <p className="text-sm text-zinc-300">{user?.email}</p>
          <p className="text-xs text-zinc-500 mt-1">Rol: {user?.role}</p>
        </div>

        {/* Danger zone */}
        {canDelete && (
          <div
            className="rounded-2xl p-5 border border-red-500/30 bg-red-500/[0.04]"
            data-testid="danger-zone"
          >
            <div className="flex items-start gap-3 mb-3">
              <AlertTriangle size={18} className="text-red-400 mt-0.5 shrink-0" />
              <div className="flex-1">
                <h2 className="font-['Outfit'] text-lg text-red-300 leading-tight">Zona peligrosa</h2>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  Al eliminar tu cuenta se borrarán <span className="text-zinc-200">permanentemente</span> tus
                  conversaciones, mensajes, memorias, emociones personalizadas y ajustes. <strong>Esto no se puede deshacer.</strong>
                </p>
                <p className="text-[11px] text-zinc-500 mt-2">
                  Antes de continuar, considera <Link to="/memory" className="underline hover:text-white">exportar tu memoria a un archivo .mem</Link>.
                </p>
              </div>
            </div>

            <AlertDialog open={deleteOpen} onOpenChange={(open) => {
              setDeleteOpen(open);
              if (!open) { setDelPwd(""); setDelConfirm(""); }
            }}>
              <AlertDialogTrigger asChild>
                <Button
                  data-testid="delete-account-trigger"
                  variant="destructive"
                  className="rounded-full gap-2 h-9 text-sm bg-red-500/90 hover:bg-red-500"
                >
                  <Trash2 size={14} /> Eliminar mi cuenta
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent className="bg-[#0A0A10] border-red-500/30 text-white max-w-md">
                <AlertDialogHeader>
                  <AlertDialogTitle className="text-red-300 flex items-center gap-2">
                    <AlertTriangle size={16} /> Confirma la eliminación
                  </AlertDialogTitle>
                  <AlertDialogDescription className="text-zinc-400 text-sm leading-relaxed">
                    Esta acción es <strong>irreversible</strong>. Tu cuenta, conversaciones, memorias y emociones se borrarán para siempre.
                  </AlertDialogDescription>
                </AlertDialogHeader>

                <div className="space-y-3 my-2">
                  <div>
                    <Label htmlFor="del-pwd" className="text-zinc-300 text-xs">Tu contraseña</Label>
                    <Input
                      id="del-pwd"
                      type="password"
                      value={delPwd}
                      onChange={(e) => setDelPwd(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="current-password"
                      className="bg-white/5 border-white/10 text-white mt-1"
                      data-testid="delete-account-password"
                    />
                  </div>
                  <div>
                    <Label htmlFor="del-confirm" className="text-zinc-300 text-xs">
                      Escribe <code className="text-red-300">ELIMINAR</code> o tu email para confirmar
                    </Label>
                    <Input
                      id="del-confirm"
                      value={delConfirm}
                      onChange={(e) => setDelConfirm(e.target.value)}
                      placeholder="ELIMINAR"
                      className="bg-white/5 border-white/10 text-white mt-1"
                      data-testid="delete-account-confirm"
                    />
                  </div>
                </div>

                <AlertDialogFooter className="gap-2">
                  <AlertDialogCancel
                    className="bg-white/5 border-white/10 text-white hover:bg-white/10"
                    data-testid="delete-account-cancel"
                  >
                    Cancelar
                  </AlertDialogCancel>
                  <AlertDialogAction
                    onClick={(e) => { e.preventDefault(); deleteAccount(); }}
                    disabled={deleting || !delPwd || !delConfirm}
                    data-testid="delete-account-confirm-btn"
                    className="bg-red-500 hover:bg-red-600 text-white"
                  >
                    {deleting ? "Eliminando..." : "Eliminar para siempre"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        )}
      </div>
    </div>
  );
}
