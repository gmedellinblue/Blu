import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, Trash2, Brain, BarChart3, Settings, LogOut, Search, Shield } from "lucide-react";
import { toast } from "sonner";

export default function Sidebar({ activeId, onSelect, onNew }) {
  const { user, logout } = useAuth();
  const [convs, setConvs] = useState([]);
  const [q, setQ] = useState("");
  const nav = useNavigate();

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

  const filtered = convs.filter((c) => c.title.toLowerCase().includes(q.toLowerCase()));

  return (
    <aside className="hidden md:flex w-[300px] flex-col border-r border-white/5 bg-[#0A0A10]/80 backdrop-blur-xl">
      <div className="p-5 border-b border-white/5">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.25em] text-zinc-500">Hola</p>
            <p className="font-['Outfit'] text-lg text-white truncate" data-testid="sidebar-user-name">{user?.name}</p>
          </div>
          <button onClick={logout} className="text-zinc-400 hover:text-white" data-testid="sidebar-logout-btn" title="Salir">
            <LogOut size={18} />
          </button>
        </div>
      </div>

      <div className="p-4">
        <Button
          onClick={onNew}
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
          <button
            key={c.id}
            onClick={() => onSelect(c.id)}
            data-testid={`conv-item-${c.id}`}
            className={`group w-full text-left px-3 py-2.5 mb-1 rounded-lg transition flex items-center gap-2 ${
              activeId === c.id ? "bg-white/[0.07] text-white" : "text-zinc-400 hover:bg-white/[0.04] hover:text-white"
            }`}
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ background: c.emotion ? `var(--emo-primary)` : "#666" }}
            />
            <span className="flex-1 truncate text-sm">{c.title}</span>
            <Trash2
              size={14}
              onClick={(e) => remove(c.id, e)}
              className="opacity-0 group-hover:opacity-60 hover:!opacity-100 hover:text-red-400 transition"
              data-testid={`conv-delete-${c.id}`}
            />
          </button>
        ))}
      </div>

      <div className="border-t border-white/5 p-3 space-y-1">
        <Link to="/memory" data-testid="nav-memory-btn" className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-zinc-300 hover:bg-white/[0.04]">
          <Brain size={15} /> Memoria
        </Link>
        <Link to="/analytics" data-testid="nav-analytics-btn" className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-zinc-300 hover:bg-white/[0.04]">
          <BarChart3 size={15} /> Analítica emocional
        </Link>
        <Link to="/identity" data-testid="nav-identity-btn" className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-zinc-300 hover:bg-white/[0.04]">
          <Settings size={15} /> Identidad
        </Link>
        {user?.role === "admin" && (
          <Link to="/admin" data-testid="nav-admin-btn" className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-zinc-300 hover:bg-white/[0.04]">
            <Shield size={15} /> Admin
          </Link>
        )}
      </div>
    </aside>
  );
}
