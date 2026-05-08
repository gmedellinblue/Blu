import { useEffect, useRef, useState } from "react";
import { api, EMOTIONS } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useEmotion } from "@/context/EmotionContext";
import Sidebar from "@/components/Sidebar";
import Orb from "@/components/Orb";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Send, Pencil, Check, X, Trash2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";

export default function Chat() {
  const { user } = useAuth();
  const { emotion, setEmotion, palette } = useEmotion();
  const [convId, setConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editText, setEditText] = useState("");
  const scrollRef = useRef(null);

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
    if (!input.trim() || sending) return;
    const txt = input;
    setInput("");
    setSending(true);
    try {
      const { data } = await api.post("/chat", { conversation_id: convId, message: txt });
      setConvId(data.conversation_id);
      setEmotion(data.emotion);
      setMessages((m) => [...m, data.user_message, data.assistant_message]);
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Error al enviar");
    } finally {
      setSending(false);
    }
  };

  const startEdit = (m) => { setEditingId(m.id); setEditText(m.content); };
  const saveEdit = async (m) => {
    await api.put(`/messages/${m.id}`, { content: editText });
    setMessages((arr) => arr.map((x) => x.id === m.id ? { ...x, content: editText, edited: true } : x));
    setEditingId(null);
    toast.success("Mensaje editado");
  };
  const delMsg = async (m) => {
    if (!window.confirm("¿Eliminar este mensaje?")) return;
    await api.delete(`/messages/${m.id}`);
    setMessages((arr) => arr.filter((x) => x.id !== m.id));
  };

  const blueName = user?.blue_name || "Blue";

  return (
    <div className="h-screen w-screen flex bg-[#050507] overflow-hidden">
      <Sidebar activeId={convId} onSelect={setConvId} onNew={() => setConvId(null)} />

      <main className="relative flex-1 flex flex-col">
        {/* Ambient emotion glow background */}
        <motion.div
          className="absolute inset-0 pointer-events-none"
          animate={{ background: `radial-gradient(60% 50% at 50% 0%, ${palette.glow}, transparent 70%)` }}
          transition={{ duration: 1.4 }}
        />

        {/* Top: Orb + identity */}
        <div className="relative z-10 flex flex-col items-center pt-6 pb-2 shrink-0">
          <Orb size={220} />
          <div className="text-center -mt-2">
            <h2 className="font-['Outfit'] text-3xl font-light tracking-tight text-white" data-testid="blue-name-display">
              {blueName}
            </h2>
            <p className="text-xs uppercase tracking-[0.3em] mt-1" style={{ color: palette.primary }} data-testid="emotion-label">
              {EMOTIONS[emotion].label}
            </p>
          </div>
        </div>

        {/* Messages area with mask fade */}
        <div className="relative flex-1 min-h-0 px-4">
          <div ref={scrollRef} className="chat-mask absolute inset-0 overflow-y-auto thin-scroll px-2 pt-12 pb-8">
            <div className="max-w-3xl mx-auto space-y-5 pb-8">
              {messages.length === 0 && !sending && (
                <div className="text-center text-zinc-500 mt-24">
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
                    <div className={`max-w-[80%] ${m.role === "user" ? "ml-auto" : "mr-auto"}`}>
                      {m.role === "assistant" ? (
                        <div>
                          <p className="text-[11px] uppercase tracking-widest mb-1" style={{ color: EMOTIONS[m.emotion]?.primary || palette.primary }}>
                            {blueName}
                          </p>
                          <p className="text-zinc-100 leading-relaxed whitespace-pre-wrap" style={{ textShadow: `0 0 18px ${EMOTIONS[m.emotion]?.glow || palette.glow}` }}>
                            {m.content}
                          </p>
                        </div>
                      ) : (
                        <div className="glass rounded-2xl px-4 py-2.5 relative">
                          {editingId === m.id ? (
                            <div className="flex items-center gap-2">
                              <Input
                                value={editText}
                                onChange={(e) => setEditText(e.target.value)}
                                className="bg-transparent border-white/10 text-white"
                                data-testid="msg-edit-input"
                              />
                              <button onClick={() => saveEdit(m)} className="text-emerald-400" data-testid="msg-edit-save"><Check size={16} /></button>
                              <button onClick={() => setEditingId(null)} className="text-zinc-400"><X size={16} /></button>
                            </div>
                          ) : (
                            <>
                              <p className="text-zinc-100 whitespace-pre-wrap">{m.content}</p>
                              {m.edited && <span className="text-[10px] text-zinc-500 ml-2">editado</span>}
                              <div className="absolute -left-16 top-2 hidden group-hover:flex flex-col gap-1">
                                <button onClick={() => startEdit(m)} className="text-zinc-500 hover:text-white" data-testid={`msg-edit-${m.id}`}><Pencil size={13} /></button>
                                <button onClick={() => delMsg(m)} className="text-zinc-500 hover:text-red-400" data-testid={`msg-delete-${m.id}`}><Trash2 size={13} /></button>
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
        <form onSubmit={send} className="relative z-10 px-4 pb-5 pt-2 shrink-0">
          <div className="max-w-3xl mx-auto glass rounded-full px-4 py-1.5 flex items-center gap-2 emo-border-focus">
            <Input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Habla con ${blueName}...`}
              data-testid="chat-input"
              className="bg-transparent border-0 text-white focus-visible:ring-0 focus-visible:ring-offset-0 placeholder:text-zinc-500"
              disabled={sending}
            />
            <Button
              type="submit"
              disabled={sending || !input.trim()}
              data-testid="chat-send-btn"
              size="icon"
              className="rounded-full shrink-0"
              style={{ background: "var(--emo-primary)", color: "#050507" }}
            >
              <Send size={16} />
            </Button>
          </div>
          <p className="text-center text-[10px] uppercase tracking-widest text-zinc-600 mt-3">
            Tus datos son tuyos · Memoria privada
          </p>
        </form>
      </main>
    </div>
  );
}
