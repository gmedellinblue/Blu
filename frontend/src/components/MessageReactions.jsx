import { useState } from "react";
import { api } from "@/lib/api";
import { useEmotion } from "@/context/EmotionContext";
import { SmilePlus, Plus, X, Sparkles } from "lucide-react";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

/**
 * Reactions + Emotion correction bar shown under each message.
 *
 * Props:
 *  - message: { id, role, content, emotion, reaction }
 *  - reactions: [{ id, label, icon }]  (loaded from /api/reactions, includes defaults + custom)
 *  - onReactionsChange: (newList) => void
 *  - onMessageUpdate: (mid, patch) => void   // updates the parent's message state
 */
export default function MessageReactions({ message, reactions, onReactionsChange, onMessageUpdate }) {
  const { emotionsMap } = useEmotion();
  const [open, setOpen] = useState(false);
  const [emotionOpen, setEmotionOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newId, setNewId] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [newIcon, setNewIcon] = useState("");

  const current = reactions.find((r) => r.id === message.reaction);

  const setReaction = async (rid) => {
    setOpen(false);
    const isToggleOff = message.reaction === rid;
    try {
      await api.put(`/messages/${message.id}/reaction`, { reaction: isToggleOff ? null : rid });
      onMessageUpdate?.(message.id, { reaction: isToggleOff ? null : rid });
    } catch (err) {
      toast.error("No se pudo guardar la reacción");
    }
  };

  const createReaction = async () => {
    const id = newId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
    const label = newLabel.trim();
    const icon = newIcon.trim();
    if (!id || !label || !icon) { toast.error("Completa ID, etiqueta e icono"); return; }
    setCreating(true);
    try {
      const { data } = await api.post("/reactions", { id, label, icon });
      onReactionsChange?.(data);
      setNewId(""); setNewLabel(""); setNewIcon("");
      toast.success(`Reacción "${label}" creada`);
    } catch (err) {
      toast.error(err?.response?.data?.detail || "No se pudo crear");
    } finally {
      setCreating(false);
    }
  };

  const deleteReaction = async (rid) => {
    if (!window.confirm("¿Eliminar esta reacción?")) return;
    try {
      await api.delete(`/reactions/${rid}`);
      onReactionsChange?.(reactions.filter((r) => r.id !== rid));
      // If this message had it, clear locally too
      if (message.reaction === rid) onMessageUpdate?.(message.id, { reaction: null });
      toast.success("Reacción eliminada");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "No se pudo eliminar");
    }
  };

  const correctEmotion = async (emo) => {
    setEmotionOpen(false);
    if (emo === message.emotion) return;
    try {
      const { data } = await api.put(`/messages/${message.id}/correct-emotion`, { emotion: emo });
      onMessageUpdate?.(message.id, { emotion: emo, emotion_corrected: true });
      const learned = data.learned_keywords || [];
      if (learned.length) {
        toast.success(`Emoción corregida a "${emotionsMap[emo]?.label || emo}"`, {
          description: `Blue aprendió: ${learned.join(", ")}`,
        });
      } else {
        toast.success(`Emoción actualizada a "${emotionsMap[emo]?.label || emo}"`);
      }
    } catch (err) {
      toast.error("No se pudo corregir la emoción");
    }
  };

  const customs = reactions.filter((r) => !["like", "love", "dislike", "angry"].includes(r.id));
  const isUser = message.role === "user";

  return (
    <div className="flex items-center gap-1.5 mt-1.5 -mx-1">
      {/* Existing reaction badge (if set) — click to clear */}
      {current && !isUser && (
        <button
          type="button"
          onClick={() => setReaction(current.id)}
          data-testid={`msg-reaction-active-${message.id}`}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-xs hover:bg-white/[0.1] transition"
          title="Quitar reacción"
        >
          <span>{current.icon}</span>
          <span className="text-zinc-300">{current.label}</span>
        </button>
      )}

      {/* Reaction picker — only for assistant messages */}
      {!isUser && (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            data-testid={`msg-react-trigger-${message.id}`}
            className="opacity-50 hover:opacity-100 text-zinc-400 hover:text-white p-1 rounded-full transition"
            title="Reaccionar"
          >
            <SmilePlus size={14} />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-72 p-3 bg-[#0A0A10] border-white/10 text-white"
          data-testid={`msg-react-popover-${message.id}`}
        >
          <p className="text-[10px] uppercase tracking-widest text-zinc-500 mb-2">Tu reacción</p>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {reactions.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setReaction(r.id)}
                data-testid={`react-pick-${r.id}-${message.id}`}
                className={`group inline-flex items-center gap-1 px-2 py-1 rounded-full border text-xs hover:bg-white/[0.08] transition ${
                  message.reaction === r.id ? "bg-white/[0.08] border-white/30" : "bg-white/[0.02] border-white/10"
                }`}
                title={r.label}
              >
                <span className="text-sm">{r.icon}</span>
                <span className="text-zinc-300">{r.label}</span>
                {customs.some((c) => c.id === r.id) && (
                  <span
                    onClick={(e) => { e.stopPropagation(); deleteReaction(r.id); }}
                    className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-red-400 ml-1"
                  >
                    <X size={10} />
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="pt-3 border-t border-white/5">
            <p className="text-[10px] uppercase tracking-widest text-zinc-500 mb-2 flex items-center gap-1">
              <Plus size={10} /> Crear nueva
            </p>
            <div className="grid grid-cols-[40px_1fr] gap-1.5">
              <Input
                value={newIcon}
                onChange={(e) => setNewIcon(e.target.value.slice(0, 4))}
                placeholder="🔥"
                className="bg-white/5 border-white/10 h-8 text-center text-sm"
                data-testid="new-reaction-icon"
              />
              <Input
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value.slice(0, 24))}
                placeholder="Etiqueta"
                className="bg-white/5 border-white/10 h-8 text-sm"
                data-testid="new-reaction-label"
              />
              <Input
                value={newId}
                onChange={(e) => setNewId(e.target.value.slice(0, 24))}
                placeholder="id (a-z, -)"
                className="bg-white/5 border-white/10 h-8 text-sm col-span-2"
                data-testid="new-reaction-id"
              />
            </div>
            <Button
              onClick={createReaction}
              disabled={creating || !newId || !newLabel || !newIcon}
              data-testid="new-reaction-create-btn"
              className="w-full mt-2 h-8 rounded-full text-xs"
              style={{ background: "var(--emo-primary)", color: "#050507" }}
            >
              {creating ? "Creando..." : "Crear reacción"}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      )}

      {/* Emotion correction (for both user & assistant messages) */}
      <Popover open={emotionOpen} onOpenChange={setEmotionOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            data-testid={`msg-emotion-trigger-${message.id}`}
            className="opacity-50 hover:opacity-100 text-zinc-400 hover:text-white p-1 rounded-full transition inline-flex items-center gap-1 text-[10px] uppercase tracking-widest"
            title="Corregir emoción detectada — Blue aprenderá"
            style={{ color: emotionsMap[message.emotion]?.primary }}
          >
            <Sparkles size={11} />
            <span className="hidden sm:inline">{emotionsMap[message.emotion]?.label || message.emotion}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-60 p-3 bg-[#0A0A10] border-white/10 text-white"
        >
          <p className="text-[10px] uppercase tracking-widest text-zinc-500 mb-2">Corregir emoción</p>
          <p className="text-[10px] text-zinc-500 mb-2 leading-relaxed">
            Si no es correcta, elige la real — Blue aprenderá palabras-clave de este mensaje.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(emotionsMap).map(([id, e]) => (
              <button
                key={id}
                type="button"
                onClick={() => correctEmotion(id)}
                data-testid={`emotion-pick-${id}-${message.id}`}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-full border text-xs transition ${
                  message.emotion === id ? "border-white/40 bg-white/[0.08]" : "border-white/10 bg-white/[0.02] hover:bg-white/[0.06]"
                }`}
                style={{ color: e.primary }}
              >
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: e.primary }} />
                {e.label || id}
              </button>
            ))}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
