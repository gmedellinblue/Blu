import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useEmotion } from "@/context/EmotionContext";
import Sidebar from "@/components/Sidebar";
import Orb from "@/components/Orb";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Send, Pencil, Check, X, Trash2, Menu, Image as ImageIcon, Paperclip } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";

function useViewportOrbSize() {
  const [size, setSize] = useState(() => (typeof window === "undefined" ? 200 : window.innerWidth < 480 ? 140 : window.innerWidth < 768 ? 170 : 220));
  useEffect(() => {
    const onResize = () => setSize(window.innerWidth < 480 ? 140 : window.innerWidth < 768 ? 170 : 220);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return size;
}

export default function Chat() {
  const { user, refreshUser } = useAuth();
  const { emotion, setEmotion, palette, emotionsMap, refreshFromServer } = useEmotion();
  const [convId, setConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [actionsOpenId, setActionsOpenId] = useState(null);
  const [attachment, setAttachment] = useState(null); // { dataUrl, base64, mime, name }
  const scrollRef = useRef(null);
  const fileInputRef = useRef(null);
  const orbSize = useViewportOrbSize();

  // Lock body scroll only on chat
  useEffect(() => {
    document.body.classList.add("chat-locked");
    // Refresh user on each visit to chat — ensures latest blue_name is shown
    refreshUser?.();
    return () => document.body.classList.remove("chat-locked");
    // eslint-disable-next-line
  }, []);

  const loadMessages = async (cid) => {
    if (!cid) { setMessages([]); return; }
    const { data } = await api.get(`/conversations/${cid}/messages`);
    setMessages(data);
    if (data.length) setEmotion(data[data.length - 1].emotion || "neutral");
  };

  useEffect(() => { loadMessages(convId); }, [convId]); // eslint-disable-line

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  const send = async (e) => {
    e?.preventDefault();
    if ((!input.trim() && !attachment) || sending) return;
    const txt = input.trim() || (attachment ? "(imagen adjunta)" : "");
    const att = attachment;
    setInput("");
    setAttachment(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    // Optimistic: show user message immediately
    const tempId = `temp-${Date.now()}`;
    const optimisticMsg = {
      id: tempId,
      conversation_id: convId || "",
      role: "user",
      content: txt,
      emotion: emotion,
      created_at: new Date().toISOString(),
      image_base64: att?.base64,
      image_mime: att?.mime,
      _pending: true,
    };
    setMessages((m) => [...m, optimisticMsg]);
    setSending(true);
    try {
      const body = { conversation_id: convId, message: txt };
      if (att) {
        body.image_base64 = att.base64;
        body.image_mime = att.mime;
      }
      const { data } = await api.post("/chat", body);
      setConvId(data.conversation_id);
      if (data.learned_emotion) {
        await refreshFromServer();
        toast.success(`${blueName} aprendió una nueva emoción: ${data.learned_emotion.label}`, {
          description: "Calibrada y guardada en tu paleta personal.",
          duration: 5000,
        });
      }
      setEmotion(data.emotion);
      // Replace optimistic with real messages
      setMessages((m) => m.filter((x) => x.id !== tempId).concat([data.user_message, data.assistant_message]));
    } catch (err) {
      setMessages((m) => m.filter((x) => x.id !== tempId));
      toast.error(err?.response?.data?.detail || "Error al enviar");
    } finally {
      setSending(false);
    }
  };

  const onFilePicked = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Solo JPG, PNG o WEBP");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      toast.error("Imagen demasiado grande (máx 4MB)");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      const base64 = String(dataUrl).split(",")[1] || "";
      setAttachment({ dataUrl, base64, mime: file.type, name: file.name });
    };
    reader.readAsDataURL(file);
  };

  const startEdit = (m) => { setEditingId(m.id); setEditText(m.content); setActionsOpenId(null); };
  const saveEdit = async (m) => {
    await api.put(`/messages/${m.id}`, { content: editText });
    setMessages((arr) => arr.map((x) => x.id === m.id ? { ...x, content: editText, edited: true } : x));
    setEditingId(null);
    toast.success("Mensaje editado");
  };
  const delMsg = async (m) => {
    setActionsOpenId(null);
    if (!window.confirm("¿Eliminar este mensaje?")) return;
    await api.delete(`/messages/${m.id}`);
    setMessages((arr) => arr.filter((x) => x.id !== m.id));
  };

  const blueName = user?.blue_name || "Blue";

  return (
    <div className="h-[100dvh] w-full flex bg-[#050507] overflow-hidden">
      <Sidebar
        activeId={convId}
        onSelect={setConvId}
        onNew={() => setConvId(null)}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
      />

      <main className="relative flex-1 min-w-0 flex flex-col">
        {/* Ambient emotion glow */}
        <motion.div
          className="absolute inset-0 pointer-events-none"
          animate={{ background: `radial-gradient(60% 50% at 50% 0%, ${palette.glow}, transparent 70%)` }}
          transition={{ duration: 1.4 }}
        />

        {/* Mobile top bar */}
        <div className="md:hidden relative z-20 flex items-center justify-between px-4 pt-3 shrink-0">
          <button
            onClick={() => setMobileOpen(true)}
            className="text-zinc-300 p-2 -ml-2"
            data-testid="mobile-menu-btn"
            aria-label="Menú"
          >
            <Menu size={22} />
          </button>
          <span className="text-xs uppercase tracking-[0.25em]" style={{ color: palette.primary }}>
            {emotionsMap[emotion]?.label || palette.label || "Neutral"}
          </span>
          <span className="w-9" />
        </div>

        {/* Top: Orb + identity */}
        <div className="relative z-10 flex flex-col items-center pt-2 sm:pt-6 pb-2 shrink-0">
          <Orb size={orbSize} />
          <div className="text-center -mt-2">
            <h2 className="font-['Outfit'] text-2xl sm:text-3xl font-light tracking-tight text-white" data-testid="blue-name-display">
              {blueName}
            </h2>
            <p className="hidden md:block text-xs uppercase tracking-[0.3em] mt-1" style={{ color: palette.primary }} data-testid="emotion-label">
              {emotionsMap[emotion]?.label || palette.label || "Neutral"}
            </p>
          </div>
        </div>

        {/* Messages area with mask fade */}
        <div className="relative flex-1 min-h-0 px-2 sm:px-4">
          <div ref={scrollRef} className="chat-mask absolute inset-0 overflow-y-auto thin-scroll px-2 pt-10 sm:pt-12 pb-6">
            <div className="max-w-3xl mx-auto space-y-5 pb-8">
              {messages.length === 0 && !sending && (
                <div className="text-center text-zinc-500 mt-12 sm:mt-24 px-4">
                  <p className="text-sm">Empieza a hablar con {blueName}.</p>
                  <p className="text-xs mt-2 text-zinc-600">Tus conversaciones, recuerdos y emociones son solo tuyas.</p>
                </div>
              )}
              <AnimatePresence initial={false}>
                {messages.map((m) => (
                  <motion.div
                    key={m.id}
                    layout
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4 }}
                    className={`group flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                    data-testid={`msg-${m.role}-${m.id}`}
                  >
                    <div className={`max-w-[88%] sm:max-w-[80%] ${m.role === "user" ? "ml-auto" : "mr-auto"}`}>
                      {m.role === "assistant" ? (
                        <div>
                          <p className="text-[11px] uppercase tracking-widest mb-1" style={{ color: emotionsMap[m.emotion]?.primary || palette.primary }}>
                            {blueName}
                          </p>
                          <p className="text-zinc-100 leading-relaxed whitespace-pre-wrap text-sm sm:text-base" style={{ textShadow: `0 0 18px ${emotionsMap[m.emotion]?.glow || palette.glow}` }}>
                            {m.content}
                          </p>
                        </div>
                      ) : (
                        <div className={`glass rounded-2xl px-4 py-2.5 relative ${m._pending ? "opacity-60" : ""}`}>
                          {(m.image_base64 && m.image_mime) && (
                            <img
                              src={`data:${m.image_mime};base64,${m.image_base64}`}
                              alt=""
                              className="rounded-lg max-w-full max-h-72 mb-2 object-cover"
                              data-testid={`msg-image-${m.id}`}
                            />
                          )}
                          {editingId === m.id ? (
                            <div className="flex items-center gap-2">
                              <Input
                                value={editText}
                                onChange={(e) => setEditText(e.target.value)}
                                className="bg-transparent border-white/10 text-white text-sm"
                                data-testid="msg-edit-input"
                              />
                              <button onClick={() => saveEdit(m)} className="text-emerald-400 p-1" data-testid="msg-edit-save"><Check size={16} /></button>
                              <button onClick={() => setEditingId(null)} className="text-zinc-400 p-1"><X size={16} /></button>
                            </div>
                          ) : (
                            <>
                              <p
                                onClick={() => setActionsOpenId(actionsOpenId === m.id ? null : m.id)}
                                className="text-zinc-100 whitespace-pre-wrap text-sm sm:text-base cursor-pointer md:cursor-default"
                              >
                                {m.content}
                              </p>
                              {m.edited && <span className="text-[10px] text-zinc-500 ml-2">editado</span>}
                              <div className={`absolute right-2 -top-3 sm:-left-16 sm:top-2 sm:right-auto flex gap-1 ${actionsOpenId === m.id ? "flex" : "hidden"} md:hidden md:group-hover:flex`}>
                                <button onClick={() => startEdit(m)} className="bg-[#1A1A22] border border-white/10 rounded-full p-1.5 text-zinc-400 hover:text-white" data-testid={`msg-edit-${m.id}`}><Pencil size={12} /></button>
                                <button onClick={() => delMsg(m)} className="bg-[#1A1A22] border border-white/10 rounded-full p-1.5 text-zinc-400 hover:text-red-400" data-testid={`msg-delete-${m.id}`}><Trash2 size={12} /></button>
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>

              {sending && (
                <div className="flex justify-start" data-testid="typing-indicator">
                  <div className="flex gap-1.5 items-center mt-2">
                    <span className="w-2 h-2 rounded-full typing-dot" style={{ background: palette.primary, animationDelay: "0s" }} />
                    <span className="w-2 h-2 rounded-full typing-dot" style={{ background: palette.primary, animationDelay: "0.2s" }} />
                    <span className="w-2 h-2 rounded-full typing-dot" style={{ background: palette.primary, animationDelay: "0.4s" }} />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Input */}
        <form onSubmit={send} className="relative z-10 px-3 sm:px-4 pb-14 sm:pb-5 pt-2 shrink-0">
          {attachment && (
            <div className="max-w-3xl mx-auto mb-2 flex items-center gap-2 glass rounded-2xl p-2" data-testid="attachment-preview">
              <img src={attachment.dataUrl} alt="" className="w-12 h-12 rounded-lg object-cover" />
              <span className="text-xs text-zinc-300 truncate flex-1">{attachment.name}</span>
              <button type="button" onClick={() => setAttachment(null)} className="text-zinc-400 hover:text-red-400 p-1" data-testid="attachment-remove-btn">
                <X size={16} />
              </button>
            </div>
          )}
          <div className="max-w-3xl mx-auto glass rounded-full px-3 sm:px-4 py-1.5 flex items-center gap-2 emo-border-focus">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={onFilePicked}
              className="hidden"
              data-testid="chat-file-input"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={sending}
              className="text-zinc-400 hover:text-white p-1.5 shrink-0"
              data-testid="chat-attach-btn"
              aria-label="Adjuntar imagen"
            >
              <Paperclip size={18} />
            </button>
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={attachment ? "Describe o pregunta sobre la imagen..." : `Habla con ${blueName}...`}
              data-testid="chat-input"
              className="bg-transparent border-0 text-white focus-visible:ring-0 focus-visible:ring-offset-0 placeholder:text-zinc-500 text-sm sm:text-base"
              disabled={sending}
            />
            <Button
              type="submit"
              disabled={sending || (!input.trim() && !attachment)}
              data-testid="chat-send-btn"
              size="icon"
              className="rounded-full shrink-0 h-9 w-9 sm:h-10 sm:w-10"
              style={{ background: "var(--emo-primary)", color: "#050507" }}
            >
              <Send size={16} />
            </Button>
          </div>
          <p className="hidden sm:block text-center text-[10px] uppercase tracking-widest text-zinc-600 mt-3">
            Tus datos son tuyos · Memoria privada
          </p>
        </form>
      </main>
    </div>
  );
}
