import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Trash2, ArrowLeft, Plus, Download, Upload, FileLock2 } from "lucide-react";
import MemoryMap from "@/components/MemoryMap";
import { toast } from "sonner";

const TYPES = ["semantic", "episodic", "technical"];
const TYPE_LABEL = { semantic: "Semántica", episodic: "Episódica", technical: "Técnica" };

export default function Memory() {
  const { user, refreshUser } = useAuth();
  const blueName = user?.blue_name || "Blue";
  const [items, setItems] = useState([]);
  const [type, setType] = useState("semantic");
  const [content, setContent] = useState("");
  const [tags, setTags] = useState("");
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef(null);

  const load = async () => {
    const { data } = await api.get("/memories");
    setItems(data);
  };
  useEffect(() => { load(); }, []);

  const add = async () => {
    if (!content.trim()) return;
    await api.post("/memories", {
      type,
      content,
      tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
    });
    setContent(""); setTags("");
    toast.success("Memoria guardada");
    load();
  };

  const del = async (id) => {
    if (!window.confirm("¿Eliminar?")) return;
    await api.delete(`/memories/${id}`);
    toast.success("Eliminada");
    load();
  };

  const exportMem = async () => {
    try {
      const { data } = await api.get("/memory/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().slice(0, 10);
      const safeName = (data.blue_name || "blue").replace(/[^a-z0-9_-]+/gi, "_").toLowerCase();
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safeName}-${stamp}.mem`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("Memoria exportada", {
        description: `${data.counts?.memories || 0} recuerdos · ${data.counts?.custom_emotions || 0} emociones`,
      });
    } catch (e) {
      toast.error("No se pudo exportar", { description: e?.response?.data?.detail || e.message });
    }
  };

  const onImportFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    if (file.size > 20 * 1024 * 1024) {
      toast.error("Archivo demasiado grande (máx 20MB)");
      return;
    }
    const mode = window.confirm(
      "¿Cómo quieres importar?\n\n" +
      "ACEPTAR → Fusionar (añadir sin borrar lo existente)\n" +
      "CANCELAR → Reemplazar (borra tu memoria actual y carga la del archivo)"
    ) ? "merge" : "replace";

    if (mode === "replace" && !window.confirm("⚠️ ¿Seguro? Esto borrará todos tus recuerdos actuales antes de importar.")) {
      return;
    }

    setImporting(true);
    try {
      const text = await file.text();
      let parsed;
      try { parsed = JSON.parse(text); }
      catch { toast.error("Archivo .mem inválido (no es JSON)"); setImporting(false); return; }

      const { data } = await api.post("/memory/import", { data: parsed, mode });
      toast.success("Memoria importada", {
        description: `${data.imported?.memories || 0} recuerdos · ${data.imported?.custom_emotions || 0} emociones · modo: ${mode}`,
      });
      if (data.imported?.blue_name) {
        await refreshUser?.();
      }
      load();
    } catch (err) {
      toast.error("Error al importar", { description: err?.response?.data?.detail || err.message });
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#050507] text-white px-4 sm:px-6 py-6 sm:py-8">
      <div className="max-w-4xl mx-auto">
        <Link to="/" className="inline-flex items-center gap-2 text-zinc-400 hover:text-white mb-6 text-sm" data-testid="back-to-chat">
          <ArrowLeft size={14} /> Volver al chat
        </Link>

        <h1 className="font-['Outfit'] text-4xl font-light tracking-tighter mb-2">Memoria</h1>
        <p className="text-zinc-400 mb-6 text-sm">Lo que {blueName} recuerda sobre ti. Solo tú puedes verlo y eliminarlo.</p>

        <div className="glass rounded-2xl p-5 mb-6" data-testid="memory-portability">
          <div className="flex items-start gap-3 mb-3">
            <FileLock2 size={18} className="emo-text mt-0.5 shrink-0" />
            <div>
              <h2 className="font-['Outfit'] text-lg leading-tight">Portar tu memoria</h2>
              <p className="text-xs text-zinc-500 mt-0.5">
                Exporta un archivo <code className="text-zinc-300">.mem</code> con tus recuerdos, emociones personalizadas e identidad de {blueName}.
                Impórtalo desde otra cuenta para mantener tu presencia digital continua.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 mt-2">
            <Button
              onClick={exportMem}
              data-testid="memory-export-btn"
              className="rounded-full gap-2 h-9 text-sm"
              style={{ background: "var(--emo-primary)", color: "#050507" }}
            >
              <Download size={14} /> Exportar .mem
            </Button>
            <Button
              onClick={() => fileInputRef.current?.click()}
              disabled={importing}
              data-testid="memory-import-btn"
              variant="outline"
              className="rounded-full gap-2 h-9 text-sm bg-white/5 border-white/10 text-white hover:bg-white/10"
            >
              <Upload size={14} /> {importing ? "Importando..." : "Importar .mem"}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".mem,application/json,application/octet-stream"
              onChange={onImportFile}
              className="hidden"
              data-testid="memory-import-input"
            />
          </div>
        </div>

        <MemoryMap memories={items} blueName={blueName} />

        <div className="glass rounded-2xl p-5 mb-8">
          <h2 className="font-['Outfit'] text-xl mb-4">Añadir recuerdo</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <select
              value={type} onChange={(e) => setType(e.target.value)}
              data-testid="memory-type-select"
              className="bg-white/5 border border-white/10 rounded-md px-3 h-10 text-white text-sm"
            >
              {TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </select>
            <Input value={content} onChange={(e) => setContent(e.target.value)}
              placeholder="Contenido del recuerdo"
              className="bg-white/5 border-white/10 md:col-span-2" data-testid="memory-content-input" />
            <Input value={tags} onChange={(e) => setTags(e.target.value)}
              placeholder="tags (coma)"
              className="bg-white/5 border-white/10" data-testid="memory-tags-input" />
          </div>
          <Button onClick={add} className="rounded-full mt-4 gap-2"
            style={{ background: "var(--emo-primary)", color: "#050507" }}
            data-testid="memory-add-btn">
            <Plus size={14} /> Añadir
          </Button>
        </div>

        <Tabs defaultValue="all">
          <TabsList className="bg-white/5 flex flex-wrap h-auto">
            <TabsTrigger value="all" data-testid="mem-tab-all">Todas</TabsTrigger>
            {TYPES.map((t) => <TabsTrigger key={t} value={t} data-testid={`mem-tab-${t}`}>{TYPE_LABEL[t]}</TabsTrigger>)}
          </TabsList>
          {["all", ...TYPES].map((t) => (
            <TabsContent key={t} value={t} className="mt-4">
              <div className="space-y-2">
                {items.filter((m) => t === "all" || m.type === t).map((m) => (
                  <div key={m.id} className="glass rounded-lg p-4 flex justify-between items-start gap-3" data-testid={`memory-item-${m.id}`}>
                    <div className="flex-1 min-w-0">
                      <p className="text-[10px] uppercase tracking-widest mb-1 emo-text">{TYPE_LABEL[m.type]}</p>
                      <p className="text-sm text-zinc-100">{m.content}</p>
                      {m.tags?.length > 0 && (
                        <div className="flex gap-1 mt-2 flex-wrap">
                          {m.tags.map((tg) => <span key={tg} className="text-[10px] px-2 py-0.5 rounded-full bg-white/5 text-zinc-400">{tg}</span>)}
                        </div>
                      )}
                    </div>
                    <button onClick={() => del(m.id)} className="text-zinc-500 hover:text-red-400" data-testid={`memory-delete-${m.id}`}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
                {items.filter((m) => t === "all" || m.type === t).length === 0 && (
                  <p className="text-zinc-500 text-sm py-8 text-center">Sin recuerdos.</p>
                )}
              </div>
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </div>
  );
}
