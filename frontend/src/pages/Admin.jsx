import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Link } from "react-router-dom";
import { ArrowLeft, Power } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { toast } from "sonner";

export default function Admin() {
  const { user } = useAuth();
  const [users, setUsers] = useState([]);
  const [stats, setStats] = useState(null);

  const load = async () => {
    const [u, s] = await Promise.all([api.get("/admin/users"), api.get("/admin/stats")]);
    setUsers(u.data);
    setStats(s.data);
  };
  useEffect(() => { load(); }, []);

  const toggle = async (uid, active) => {
    await api.put(`/admin/users/${uid}/active?active=${active}`);
    toast.success(active ? "Activado" : "Desactivado");
    load();
  };

  if (user?.role !== "admin") {
    return <div className="min-h-screen bg-[#050507] text-zinc-400 grid place-items-center">Solo admins.</div>;
  }

  return (
    <div className="min-h-[100dvh] bg-[#050507] text-white px-4 sm:px-6 py-6 sm:py-8">
      <div className="max-w-5xl mx-auto">
        <Link to="/" className="inline-flex items-center gap-2 text-zinc-400 hover:text-white mb-6 text-sm" data-testid="back-to-chat">
          <ArrowLeft size={14} /> Volver al chat
        </Link>

        <h1 className="font-['Outfit'] text-4xl font-light tracking-tighter mb-2">Panel administrador</h1>
        <p className="text-zinc-400 mb-8 text-sm">Gestión de usuarios y monitoreo. Las conversaciones siguen siendo privadas.</p>

        {stats && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8">
            {[
              ["Usuarios", stats.users],
              ["Conversaciones", stats.conversations],
              ["Mensajes", stats.messages],
              ["Recuerdos", stats.memories],
            ].map(([k, v]) => (
              <div key={k} className="glass rounded-xl p-4" data-testid={`stat-${k.toLowerCase()}`}>
                <p className="text-xs uppercase tracking-widest text-zinc-500">{k}</p>
                <p className="font-['Outfit'] text-3xl font-light mt-1 emo-text">{v}</p>
              </div>
            ))}
          </div>
        )}

        <div className="glass rounded-2xl p-5">
          <h2 className="font-['Outfit'] text-xl mb-4">Usuarios</h2>
          <div className="space-y-2">
            {users.map((u) => (
              <div key={u.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-white/[0.03] rounded-lg p-3" data-testid={`admin-user-${u.id}`}>
                <div className="min-w-0">
                  <p className="text-sm text-white truncate">{u.name} <span className="text-zinc-500">· {u.email}</span></p>
                  <p className="text-xs text-zinc-500 mt-0.5">Rol: {u.role} · Estado: {u.active ? "activo" : "inactivo"}</p>
                </div>
                {u.role !== "admin" && (
                  <Button
                    size="sm" variant="ghost"
                    className="text-xs gap-1"
                    onClick={() => toggle(u.id, !u.active)}
                    data-testid={`admin-toggle-${u.id}`}
                  >
                    <Power size={12} /> {u.active ? "Desactivar" : "Activar"}
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
