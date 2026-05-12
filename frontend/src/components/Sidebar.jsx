import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useEmotion } from "@/context/EmotionContext";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, Trash2, Brain, BarChart3, Settings, LogOut, Search, Shield, X, Palette, Pencil, Check } from "lucide-react";
import { toast } from "sonner";

function SidebarBody({ activeId, onSelect, onNew, onClose }) {
  const { user, logout } = useAuth();
  const { emotionsMap } = useEmotion();
  const [convs, setConvs] = useState([]);
  const [q, setQ] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState("");

  const load = async () => {
    try {
      const { data } = await api.get("/conversations");
      setConvs(data);
    } catch (e) { /* */ }
  };
  useEffect(() => { load(); }, [activeId]);

  const remove = async (id, ev) => {
    ev.stopPropagation();
    if (!window.confirm("¿Eliminar conversación?")) return;
    await api.delete(`/conversations/${id}`);
    toast.success("Conversación eliminada");
    if (activeId === id) onNew();
    load();
  };

  const startEdit = (c, ev) => {
    ev.stopPropagation();
    setEditingId(c.id);
    setEditTitle(c.title);
  };

  const saveEdit = async (ev) => {
    ev?.stopPropagation?.();
    if (!editingId) return;
    const title = editTitle.trim();
    if (!title) { toast.error("Título vacío"); return; }
    try {
      await api.patch(`/conversations/${editingId}`, { title });
      setConvs((prev) => prev.map((c) => c.id === editingId ? { ...c, title } : c));
      setEditingId(null);
      toast.success("Título actualizado");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "No se pudo renombrar");
    }
  };

  const cancelEdit = (ev) => {
    ev?.stopPropagation?.();
    setEditingId(null);
    setEditTitle("");
  };

  const filtered = convs.filter((c) => c.title.toLowerCase().includes(q.toLowerCase()));

  const handleSelect = (id) => { onSelect(id); onClose?.(); };
  const handleNew = () => { onNew(); onClose?.(); };

  return (
    <div className="flex h-full flex-col bg-[#0A0A10]/95 backdrop-blur-xl">
      <div className="p-4 sm:p-5 border-b border-white/5 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-[0.25em] text-zinc-500">Hola</p>
          <p className="font-['Outfit'] text-lg text-white truncate" data-testid="sidebar-user-name">{user?.name}</p>
        </div>
        <div className="flex gap-1 shrink-0">
          <button onClick={logout} className="text-zinc-400 hover:text-white p-1" data-testid="sidebar-logout-btn" title="Salir">
            <LogOut size={18} />
          </button>
          {onClose && (
            <button onClick={onClose} className="md:hidden text-zinc-400 hover:text-white p-1" data-testid="sidebar-close-btn">
              <X size={18} />
            </button>
          )}
        </div>
      </div>

      <div className="p-4">
        <Button
          onClick={handleNew}
          data-testid="sidebar-new-chat-btn"
          className="w-full rounded-full font-medium gap-2 h-10"
          style={{ background: "var(--emo-primary)", color: "#050507" }}
        >
          <Plus size={16} /> Nueva conversación
        </Button>

        <div className="relative mt-4">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <Input
            placeholder="Buscar..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            data-testid="sidebar-search-input"
            className="bg-white/5 border-white/10 text-white pl-9 h-9 text-sm emo-border-focus"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto thin-scroll px-3">
        <p className="text-xs uppercase tracking-widest text-zinc-600 px-2 mb-2">Historial</p>
        {filtered.length === 0 && (
          <p className="text-xs text-zinc-600 px-2 py-3">Sin conversaciones aún.</p>
        )}
        {filtered.map((c) => (
          <div
            key={c.id}
            onClick={() => editingId !== c.id && handleSelect(c.id)}
            data-testid={`conv-item-${c.id}`}
            className={`group w-full text-left px-3 py-2.5 mb-1 rounded-lg transition flex items-center gap-2 cursor-pointer ${
              activeId === c.id ? "bg-white/[0.07] text-white" : "text-zinc-400 hover:bg-white/[0.04] hover:text-white"
            }`}
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ background: emotionsMap?.[c.emotion]?.primary || "#666" }}
            />
            {editingId === c.id ? (
              <>
                <Input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveEdit(e);
                    if (e.key === "Escape") cancelEdit(e);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  autoFocus
                  className="bg-white/5 border-white/10 h-7 text-sm flex-1 px-2"
                  data-testid={`conv-rename-input-${c.id}`}
                />
                <button
                  onClick={saveEdit}
                  data-testid={`conv-rename-save-${c.id}`}
                  className="text-emerald-400 hover:text-emerald-300 shrink-0 p-0.5"
                  title="Guardar"
                >
                  <Check size={14} />
                </button>
                <button
                  onClick={cancelEdit}
                  data-testid={`conv-rename-cancel-${c.id}`}
                  className="text-zinc-500 hover:text-zinc-300 shrink-0 p-0.5"
                  title="Cancelar"
                >
                  <X size={14} />
                </button>
              </>
            ) : (
              <>
                <span className="flex-1 truncate text-sm">{c.title}</span>
                <button
                  onClick={(e) => startEdit(c, e)}
                  data-testid={`conv-rename-${c.id}`}
                  className="opacity-60 md:opacity-0 md:group-hover:opacity-60 hover:!opacity-100 hover:text-white transition shrink-0 p-0.5"
                  title="Renombrar"
                >
                  <Pencil size={13} />
                </button>
                <button
                  onClick={(e) => remove(c.id, e)}
                  data-testid={`conv-delete-${c.id}`}
                  className="opacity-60 md:opacity-0 md:group-hover:opacity-60 hover:!opacity-100 hover:text-red-400 transition shrink-0 p-0.5"
                  title="Eliminar"
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}
          </div>
        ))}
      </div>

      <div className="border-t border-white/5 p-3 space-y-1">
        <Link to="/memory" onClick={onClose} data-testid="nav-memory-btn" className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-zinc-300 hover:bg-white/[0.04]">
          <Brain size={15} /> Memoria
        </Link>
        <Link to="/analytics" onClick={onClose} data-testid="nav-analytics-btn" className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-zinc-300 hover:bg-white/[0.04]">
          <BarChart3 size={15} /> Analítica emocional
        </Link>
        <Link to="/identity" onClick={onClose} data-testid="nav-identity-btn" className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-zinc-300 hover:bg-white/[0.04]">
          <Settings size={15} /> Identidad
        </Link>
        <Link to="/settings/emotions" onClick={onClose} data-testid="nav-emotion-settings-btn" className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-zinc-300 hover:bg-white/[0.04]">
          <Palette size={15} /> Colores y calibración
        </Link>
        {user?.role === "admin" && (
          <Link to="/admin" onClick={onClose} data-testid="nav-admin-btn" className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-zinc-300 hover:bg-white/[0.04]">
            <Shield size={15} /> Admin
          </Link>
        )}
      </div>
    </div>
  );
}

export default function Sidebar({ activeId, onSelect, onNew, mobileOpen, onMobileClose }) {
  return (
    <>
      <aside className="hidden md:flex w-[300px] flex-col border-r border-white/5 shrink-0">
        <SidebarBody activeId={activeId} onSelect={onSelect} onNew={onNew} />
      </aside>

      {mobileOpen && (
        <>
          <div
            className="md:hidden fixed inset-0 bg-black/60 z-40"
            onClick={onMobileClose}
            data-testid="sidebar-backdrop"
          />
          <aside className="md:hidden fixed left-0 top-0 bottom-0 w-[85%] max-w-[320px] z-50 border-r border-white/10 shadow-2xl">
            <SidebarBody activeId={activeId} onSelect={onSelect} onNew={onNew} onClose={onMobileClose} />
          </aside>
        </>
      )}
    </>
  );
}
