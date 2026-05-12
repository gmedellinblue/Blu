import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useEmotion } from "@/context/EmotionContext";
import { useOnline } from "@/hooks/useOnline";
import { resolveShape } from "@/lib/shapes";
import Sidebar from "@/components/Sidebar";
import Orb from "@/components/Orb";
import VoiceRecorder from "@/components/VoiceRecorder";
import MessageReactions from "@/components/MessageReactions";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Send, Pencil, Check, X, Trash2, Menu, Image as ImageIcon, Paperclip } from "lucide-react";
import { motion } from "framer-motion";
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
  const [attachments, setAttachments] = useState([]); // [{ dataUrl, base64, mime, name }]
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);
  const [reactions, setReactions] = useState([]);
  const scrollRef = useRef(null);
  const fileInputRef = useRef(null);
  const orbSize = useViewportOrbSize();
  const online = useOnline();

  const MAX_IMAGES = 4;
  const MAX_VISIBLE = 50;

  // Lock body scroll only on chat
  useEffect(() => {
    document.body.classList.add("chat-locked");
    refreshUser?.();
    // Load reactions once
    api.get("/reactions").then(({ data }) => setReactions(data)).catch(() => {});
    return () => document.body.classList.remove("chat-locked");
    // eslint-disable-next-line
  }, []);

  const handleMessageUpdate = (mid, patch) => {
    setMessages((prev) => prev.map((m) => m.id === mid ? { ...m, ...patch } : m));
  };

  const loadMessages = async (cid) => {
    setShowAllHistory(false);
    if (!cid) {
      // New conversation → reset state AND emotion so colors don't bleed from previous chat
      setMessages([]);
      setEmotion("neutral");
      return;
    }
    const cacheKey = `blue_msgs_${cid}`;
    try {
      const { data } = await api.get(`/conversations/${cid}/messages`);
      setMessages(data);
      // Per-conversation emotion: use this conv's last emotion (or neutral if empty)
      setEmotion(data.length ? (data[data.length - 1].emotion || "neutral") : "neutral");
      try { localStorage.setItem(cacheKey, JSON.stringify(data.slice(-100))); } catch { /* quota */ }
    } catch (err) {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        try {
          const data = JSON.parse(cached);
          setMessages(data);
          setEmotion(data.length ? (data[data.length - 1].emotion || "neutral") : "neutral");
          toast.message("Sin conexión", { description: "Mostrando mensajes guardados localmente." });
          return;
        } catch { /* ignore */ }
      }
      throw err;
    }
  };

  useEffect(() => { loadMessages(convId); }, [convId]); // eslint-disable-line

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  const send = async (e) => {
    e?.preventDefault();
    if ((!input.trim() && attachments.length === 0) || sending) return;
    if (!online) {
      toast.error("Sin conexión", { description: "No puedo enviar mensajes sin internet." });
      return;
    }
    const txt = input.trim() || (attachments.length ? "(imagen adjunta)" : "");
    const atts = attachments;
    setInput("");
    setAttachments([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
    const tempId = `temp-${Date.now()}`;
    const optimisticMsg = {
      id: tempId,
      conversation_id: convId || "",
      role: "user",
      content: txt,
      emotion: emotion,
      created_at: new Date().toISOString(),
      images: atts.map((a) => ({ base64: a.base64, mime: a.mime })),
      _pending: true,
    };
    setMessages((m) => [...m, optimisticMsg]);
    setSending(true);
    try {
      const now = new Date();
      const pad = (n) => String(n).padStart(2, "0");
      const localTime = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
      const body = {
        conversation_id: convId,
        message: txt,
        user_local_time: localTime,
        user_timezone: tz,
      };
      if (atts.length) {
        body.images = atts.map((a) => ({ base64: a.base64, mime: a.mime }));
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
      setMessages((m) => m.filter((x) => x.id !== tempId).concat([data.user_message, data.assistant_message]));
    } catch (err) {
      setMessages((m) => m.filter((x) => x.id !== tempId));
      toast.error(err?.response?.data?.detail || "Error al enviar");
    } finally {
      setSending(false);
    }
  };

  // Downscale large images on the client (max 2048px on longest side, JPEG q=0.85)
  // → keeps Claude vision quality while staying under MongoDB doc + payload limits.
  const downscaleImage = (file, maxSide = 2048, quality = 0.85) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        const longest = Math.max(width, height);
        if (longest > maxSide) {
          const scale = maxSide / longest;
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width; canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        const isPng = file.type === "image/png";
        const outMime = isPng ? "image/png" : "image/jpeg";
        const dataUrl = canvas.toDataURL(outMime, quality);
        resolve({ dataUrl, mime: outMime });
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

  const onFilePicked = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const remaining = MAX_IMAGES - attachments.length;
    if (remaining <= 0) {
      toast.error(`Máximo ${MAX_IMAGES} imágenes`);
      return;
    }
    const accepted = files.slice(0, remaining);
    const newOnes = [];
    for (const file of accepted) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        toast.error(`${file.name}: solo JPG, PNG o WEBP`); continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        toast.error(`${file.name}: máx 10MB`); continue;
      }
      try {
        const { dataUrl, mime } = await downscaleImage(file);
        const base64 = String(dataUrl).split(",")[1] || "";
        newOnes.push({ dataUrl, base64, mime, name: file.name });
      } catch (err) {
        toast.error(`No se pudo procesar ${file.name}`);
      }
    }
    if (newOnes.length) setAttachments((arr) => [...arr, ...newOnes]);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const removeAttachment = (idx) => {
    setAttachments((arr) => arr.filter((_, i) => i !== idx));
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
          transition={{ duration: 4.5, ease: "easeInOut" }}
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
          <Orb size={orbSize} shape={resolveShape(emotion, user?.avatar_shape, user?.shape_mode)} />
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

              {(() => {
                const total = messages.length;
                const hiddenCount = !showAllHistory && total > MAX_VISIBLE ? total - MAX_VISIBLE : 0;
                const visible = hiddenCount > 0 ? messages.slice(-MAX_VISIBLE) : messages;
                const lastId = total ? messages[total - 1].id : null;
                return (
                  <>
                    {hiddenCount > 0 && (
                      <div
                        className="text-center py-3 px-4 rounded-xl bg-white/[0.03] border border-white/5"
                        data-testid="messages-hidden-notice"
                      >
                        <p className="text-[11px] text-zinc-500 mb-1">
                          {hiddenCount} {hiddenCount === 1 ? "mensaje anterior oculto" : "mensajes anteriores ocultos"} para mejorar el rendimiento
                        </p>
                        <button
                          type="button"
                          onClick={() => setShowAllHistory(true)}
                          data-testid="load-all-history-btn"
                          className="text-xs underline hover:text-white"
                          style={{ color: "var(--emo-primary)" }}
                        >
                          Cargar todo el historial
                        </button>
                      </div>
                    )}
                    {visible.map((m) => {
                      // Only animate the most recent message — old ones render statically (much cheaper).
                      const isLatest = m.id === lastId;
                      const Wrapper = isLatest ? motion.div : "div";
                      const wrapperProps = isLatest
                        ? {
                            initial: { opacity: 0, y: 12 },
                            animate: { opacity: 1, y: 0 },
                            transition: { duration: 0.4 },
                          }
                        : {};
                      return (
                        <Wrapper
                          key={m.id}
                          {...wrapperProps}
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
                                {Array.isArray(m.search_sources) && m.search_sources.length > 0 && (
                                  <div className="mt-2 pt-2 border-t border-white/5" data-testid={`msg-sources-${m.id}`}>
                                    <p className="text-[10px] uppercase tracking-widest text-zinc-500 mb-1.5">Fuentes web</p>
                                    <div className="flex flex-col gap-1">
                                      {m.search_sources.map((s, i) => (
                                        <a
                                          key={i}
                                          href={s.url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="text-xs text-zinc-300 hover:text-white truncate inline-flex items-center gap-1.5"
                                          style={{ color: emotionsMap[m.emotion]?.primary || palette.primary }}
                                          data-testid={`msg-source-${m.id}-${i}`}
                                        >
                                          <span className="opacity-60">[{i + 1}]</span>
                                          <span className="truncate">{s.title || s.url}</span>
                                        </a>
                                      ))}
                                    </div>
                                  </div>
                                )}
                                {!m._pending && (
                                  <MessageReactions
                                    message={m}
                                    reactions={reactions}
                                    onReactionsChange={setReactions}
                                    onMessageUpdate={handleMessageUpdate}
                                  />
                                )}
                              </div>
                            ) : (
                              <div className={`glass rounded-2xl px-4 py-2.5 relative ${m._pending ? "opacity-60" : ""}`}>
                                {(() => {
                                  const imgs = m.images && m.images.length
                                    ? m.images
                                    : (m.image_base64 && m.image_mime
                                        ? [{ base64: m.image_base64, mime: m.image_mime }]
                                        : []);
                                  if (!imgs.length) return null;
                                  const cls = imgs.length === 1
                                    ? "grid-cols-1"
                                    : imgs.length === 2 ? "grid-cols-2"
                                    : "grid-cols-2 sm:grid-cols-3";
                                  return (
                                    <div className={`grid ${cls} gap-1.5 mb-2`}>
                                      {imgs.map((im, i) => (
                                        <img
                                          key={i}
                                          src={`data:${im.mime};base64,${im.base64}`}
                                          alt=""
                                          className="rounded-lg w-full max-h-64 object-cover"
                                          data-testid={`msg-image-${m.id}-${i}`}
                                        />
                                      ))}
                                    </div>
                                  );
                                })()}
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
                                {!m._pending && editingId !== m.id && (
                                  <MessageReactions
                                    message={m}
                                    reactions={reactions}
                                    onReactionsChange={setReactions}
                                    onMessageUpdate={handleMessageUpdate}
                                  />
                                )}
                              </div>
                            )}
                          </div>
                        </Wrapper>
                      );
                    })}
                  </>
                );
              })()}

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
          {attachments.length > 0 && (
            <div className="max-w-3xl mx-auto mb-2 glass rounded-2xl p-2" data-testid="attachments-preview">
              <div className="flex flex-wrap gap-2">
                {attachments.map((a, i) => (
                  <div key={i} className="relative w-16 h-16 shrink-0">
                    <img src={a.dataUrl} alt="" className="w-full h-full rounded-lg object-cover" />
                    <button
                      type="button"
                      onClick={() => removeAttachment(i)}
                      className="absolute -top-1 -right-1 bg-[#1A1A22] border border-white/10 rounded-full p-0.5 text-zinc-300 hover:text-red-400"
                      data-testid={`attachment-remove-${i}`}
                      aria-label="Quitar"
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
                {attachments.length < MAX_IMAGES && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-16 h-16 rounded-lg border border-dashed border-white/15 text-zinc-500 hover:text-white hover:border-white/30 flex items-center justify-center"
                    data-testid="attachment-add-more-btn"
                  >
                    <ImageIcon size={18} />
                  </button>
                )}
              </div>
              <p className="text-[10px] text-zinc-500 mt-1.5 ml-1">{attachments.length}/{MAX_IMAGES} imágenes</p>
            </div>
          )}
          <div className="max-w-3xl mx-auto glass rounded-full px-3 sm:px-4 py-1.5 flex items-center gap-2 emo-border-focus">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={onFilePicked}
              className="hidden"
              data-testid="chat-file-input"
            />
            {!voiceActive && (
              <>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={sending || attachments.length >= MAX_IMAGES}
                  className="text-zinc-400 hover:text-white p-1.5 shrink-0 disabled:opacity-40"
                  data-testid="chat-attach-btn"
                  aria-label="Adjuntar imagen"
                >
                  <Paperclip size={18} />
                </button>
                <Input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={!online ? "Sin conexión..." : (attachments.length ? "Describe o pregunta sobre las imágenes..." : `Habla con ${blueName}...`)}
                  data-testid="chat-input"
                  className="bg-transparent border-0 text-white focus-visible:ring-0 focus-visible:ring-offset-0 placeholder:text-zinc-500 text-sm sm:text-base"
                  disabled={sending || !online}
                />
              </>
            )}
            {!voiceActive && (input.trim() || attachments.length > 0) ? (
              <Button
                type="submit"
                disabled={sending || !online}
                data-testid="chat-send-btn"
                size="icon"
                className="rounded-full shrink-0 h-9 w-9 sm:h-10 sm:w-10"
                style={{ background: "var(--emo-primary)", color: "#050507" }}
              >
                <Send size={16} />
              </Button>
            ) : (
              <VoiceRecorder
                onTranscribed={(t) => { setInput((prev) => prev ? `${prev} ${t}` : t); }}
                onRecordingChange={setVoiceActive}
                disabled={sending || !online}
                emoColor={palette.primary}
              />
            )}
          </div>
          <p className="hidden sm:block text-center text-[10px] uppercase tracking-widest text-zinc-600 mt-3">
            Tus datos son tuyos · Memoria privada
          </p>
        </form>
      </main>
    </div>
  );
}
