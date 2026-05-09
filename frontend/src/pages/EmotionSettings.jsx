import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { useEmotion } from "@/context/EmotionContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { ArrowLeft, RotateCcw, Plus, X, Sparkles, Trash2, PlusCircle, Wand2 } from "lucide-react";
import Orb from "@/components/Orb";
import { toast } from "sonner";

const DEFAULT_LABELS = {
  neutral: "Neutral", feliz: "Feliz", romantica: "Romántica", triste: "Triste",
  filosofica: "Filosófica", tecnica: "Técnica", tensa: "Tensa",
};
const DEFAULT_ORDER = ["neutral", "feliz", "romantica", "triste", "filosofica", "tecnica", "tensa"];
const SENS_LABEL = {
  1: "Muy sensible — basta una palabra",
  2: "Sensible — al menos 2 coincidencias",
  3: "Equilibrado — 3+ coincidencias",
  4: "Conservador — 4+ coincidencias",
  5: "Muy conservador — 5+ coincidencias",
};

export default function EmotionSettings() {
  const { user } = useAuth();
  const blueName = user?.blue_name || "Blue";
  const { setEmotion, refreshFromServer } = useEmotion();
  const [palettes, setPalettes] = useState(null);
  const [keywords, setKeywords] = useState(null);
  const [labels, setLabels] = useState({});
  const [customIds, setCustomIds] = useState([]);
  const [sensitivity, setSensitivity] = useState(1);
  const [defaults, setDefaults] = useState(null);
  const [activeEmo, setActiveEmo] = useState("neutral");
  const [newKw, setNewKw] = useState("");
  const [previewText, setPreviewText] = useState("");
  const [previewResult, setPreviewResult] = useState(null);
  const [saving, setSaving] = useState(false);

  // New emotion form
  const [neoOpen, setNeoOpen] = useState(false);
  const [neoLabel, setNeoLabel] = useState("");
  const [neoPrimary, setNeoPrimary] = useState("#A0E7E5");
  const [neoSecondary, setNeoSecondary] = useState("#5BC0BE");
  const [neoKeywords, setNeoKeywords] = useState("");
  const [neoHint, setNeoHint] = useState("");
  const [neoBusy, setNeoBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);

  const load = async () => {
    const { data } = await api.get("/settings/emotions");
    setPalettes(data.palettes);
    setKeywords(data.keywords);
    setLabels(data.labels || {});
    setCustomIds(data.custom_ids || []);
    setSensitivity(data.sensitivity);
    setDefaults(data.defaults);
  };
  useEffect(() => { load(); }, []);

  useEffect(() => { if (palettes) setEmotion(activeEmo); /* eslint-disable-next-line */ }, [activeEmo]);

  const updateColor = (emo, key, val) => {
    setPalettes((p) => ({ ...p, [emo]: { ...p[emo], [key]: val } }));
  };

  const addKeyword = (emo) => {
    const k = newKw.trim().toLowerCase();
    if (!k) return;
    setKeywords((kw) => ({ ...kw, [emo]: [...(kw[emo] || []), k] }));
    setNewKw("");
  };

  const removeKeyword = (emo, k) => {
    setKeywords((kw) => ({ ...kw, [emo]: (kw[emo] || []).filter((x) => x !== k) }));
  };

  const save = async () => {
    setSaving(true);
    try {
      await api.put("/settings/emotions", { palettes, keywords, sensitivity });
      await refreshFromServer();
      toast.success("Configuración guardada");
    } catch (e) {
      toast.error("Error al guardar");
    } finally { setSaving(false); }
  };

  const resetAll = async () => {
    if (!window.confirm("¿Restaurar todos los valores por defecto? Las emociones personalizadas se eliminarán.")) return;
    await api.post("/settings/emotions/reset");
    await load();
    setActiveEmo("neutral");
    await refreshFromServer();
    toast.success("Restaurado");
  };

  const resetEmotion = (emo) => {
    if (!defaults || !defaults.palettes[emo]) return;
    setPalettes((p) => ({ ...p, [emo]: { ...defaults.palettes[emo] } }));
    setKeywords((kw) => ({ ...kw, [emo]: [...(defaults.keywords[emo] || [])] }));
  };

  const runPreview = async () => {
    if (!previewText.trim()) return;
    await api.put("/settings/emotions", { palettes, keywords, sensitivity });
    const { data } = await api.post("/settings/emotions/preview", { message: previewText });
    setPreviewResult(data);
    if (palettes[data.emotion]) setActiveEmo(data.emotion);
    await refreshFromServer();
  };

  const createEmotion = async () => {
    if (!neoLabel.trim()) { toast.error("Pon un nombre"); return; }
    setNeoBusy(true);
    try {
      const { data } = await api.post("/settings/emotions/custom", {
        label: neoLabel.trim(),
        primary: neoPrimary,
        secondary: neoSecondary,
        keywords: neoKeywords.split(",").map((k) => k.trim()).filter(Boolean),
      }, { timeout: 20000 });
      toast.success(`Emoción "${data.created.label}" creada`);
      setNeoOpen(false);
      setNeoLabel(""); setNeoKeywords(""); setNeoHint("");
      await load();
      setActiveEmo(data.created.id);
      await refreshFromServer();
    } catch (e) {
      const msg = e?.response?.data?.detail
        || (e?.code === "ECONNABORTED" ? "Tiempo de espera agotado, vuelve a intentar" : null)
        || (!e?.response ? "Sin conexión con el servidor" : null)
        || "No se pudo crear";
      toast.error(msg);
    } finally { setNeoBusy(false); }
  };

  const suggestKeywordsAI = async () => {
    if (!neoLabel.trim()) { toast.error("Escribe el nombre primero"); return; }
    setAiBusy(true);
    try {
      const { data } = await api.post("/settings/emotions/suggest-keywords", {
        label: neoLabel.trim(),
        hint: (neoHint || "").trim() || undefined,
      }, { timeout: 30000 });
      const kws = data.keywords || [];
      if (kws.length === 0) { toast.error("La IA no devolvió palabras"); return; }
      const existing = neoKeywords.split(",").map((k) => k.trim()).filter(Boolean);
      const merged = Array.from(new Set([...existing, ...kws]));
      setNeoKeywords(merged.join(", "));
      toast.success(`${kws.length} palabras sugeridas`);
    } catch (e) {
      const msg = e?.response?.data?.detail
        || (e?.code === "ECONNABORTED" ? "La IA tardó demasiado, vuelve a intentar" : null)
        || (!e?.response ? "Sin conexión con el servidor" : null)
        || "Error al sugerir";
      toast.error(msg);
    } finally { setAiBusy(false); }
  };

  const deleteEmotion = async (emoId) => {
    if (!window.confirm(`¿Eliminar la emoción "${labels[emoId] || emoId}"?`)) return;
    await api.delete(`/settings/emotions/custom/${emoId}`);
    toast.success("Emoción eliminada");
    if (activeEmo === emoId) setActiveEmo("neutral");
    await load();
    await refreshFromServer();
  };

  if (!palettes || !keywords || !defaults) {
    return <div className="min-h-[100dvh] grid place-items-center bg-[#050507] text-zinc-500">Cargando...</div>;
  }

  const cur = palettes[activeEmo] || palettes.neutral;
  const orderedIds = [...DEFAULT_ORDER, ...customIds.filter((id) => !DEFAULT_ORDER.includes(id))];

  return (
    <div className="min-h-[100dvh] bg-[#050507] text-white px-4 sm:px-6 py-6 sm:py-8">
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center justify-between flex-wrap gap-3 mb-6">
          <Link to="/" className="inline-flex items-center gap-2 text-zinc-400 hover:text-white text-sm" data-testid="back-to-chat">
            <ArrowLeft size={14} /> Volver al chat
          </Link>
          <Button variant="ghost" onClick={resetAll} data-testid="settings-reset-all" className="text-xs text-zinc-400 hover:text-white gap-1">
            <RotateCcw size={13} /> Restaurar todo
          </Button>
        </div>

        <h1 className="font-['Outfit'] text-3xl sm:text-4xl font-light tracking-tighter mb-2">Configuración de emociones</h1>
        <p className="text-zinc-400 mb-8 text-sm">Personaliza el color de cada emoción, calibra cuándo {blueName} debe reaccionar y crea tus propias emociones.</p>

        {/* Live preview */}
        <div className="glass rounded-2xl p-5 mb-6 grid grid-cols-1 md:grid-cols-[auto_1fr] gap-6 items-center">
          <div className="flex justify-center">
            <Orb size={typeof window !== "undefined" && window.innerWidth < 640 ? 160 : 200} />
          </div>
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-zinc-500 mb-1">Vista previa</p>
            <p className="font-['Outfit'] text-2xl mb-3" style={{ color: cur.primary }}>{labels[activeEmo] || DEFAULT_LABELS[activeEmo] || activeEmo}</p>
            <Label className="text-zinc-400 text-xs">Probar texto:</Label>
            <div className="flex gap-2 mt-2">
              <Input
                value={previewText}
                onChange={(e) => setPreviewText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && runPreview()}
                placeholder="Ej: Hoy me siento muy feliz"
                className="bg-white/5 border-white/10 text-white"
                data-testid="preview-input"
              />
              <Button onClick={runPreview} className="rounded-full gap-1"
                style={{ background: cur.primary, color: "#050507" }}
                data-testid="preview-btn">
                <Sparkles size={14} /> Probar
              </Button>
            </div>
            {previewResult && (
              <p className="mt-3 text-sm text-zinc-300" data-testid="preview-result">
                Detectado: <strong style={{ color: previewResult.palette.primary }}>{previewResult.label || previewResult.emotion}</strong>
              </p>
            )}
          </div>
        </div>

        {/* Sensitivity */}
        <div className="glass rounded-2xl p-5 mb-6">
          <div className="flex items-baseline justify-between mb-3 flex-wrap gap-2">
            <h2 className="font-['Outfit'] text-xl">Sensibilidad de detección</h2>
            <span className="text-xs text-zinc-400">{SENS_LABEL[sensitivity]}</span>
          </div>
          <Slider
            value={[sensitivity]}
            min={1} max={5} step={1}
            onValueChange={(v) => setSensitivity(v[0])}
            data-testid="sensitivity-slider"
            className="my-2"
          />
          <div className="flex justify-between text-[10px] text-zinc-500 mt-1">
            <span>Reactivo</span><span>Neutral por defecto</span>
          </div>
        </div>

        {/* Emotion tabs */}
        <div className="flex flex-wrap gap-2 mb-4" role="tablist">
          {orderedIds.map((emo) => {
            const isCustom = customIds.includes(emo);
            const isActive = activeEmo === emo;
            return (
              <div key={emo} className="relative group">
                <button
                  onClick={() => setActiveEmo(emo)}
                  data-testid={`emo-tab-${emo}`}
                  className={`px-3 py-1.5 rounded-full text-xs uppercase tracking-widest transition border ${
                    isActive ? "text-[#050507] border-transparent" : "text-zinc-300 border-white/10 hover:border-white/30"
                  } ${isCustom ? "pr-7" : ""}`}
                  style={isActive ? { background: palettes[emo]?.primary } : { background: "rgba(255,255,255,0.03)" }}
                >
                  {labels[emo] || DEFAULT_LABELS[emo] || emo}
                </button>
                {isCustom && (
                  <button
                    onClick={() => deleteEmotion(emo)}
                    data-testid={`emo-delete-${emo}`}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-red-400 p-0.5"
                    title="Eliminar"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            );
          })}
          <button
            onClick={() => setNeoOpen(true)}
            data-testid="add-emotion-btn"
            className="px-3 py-1.5 rounded-full text-xs uppercase tracking-widest border border-dashed border-white/20 text-zinc-300 hover:border-white/50 hover:text-white transition flex items-center gap-1"
          >
            <PlusCircle size={12} /> Nueva emoción
          </button>
        </div>

        {/* Create new emotion modal-ish card */}
        {neoOpen && (
          <div className="glass rounded-2xl p-5 mb-6" data-testid="new-emotion-form">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-['Outfit'] text-xl">Nueva emoción personalizada</h2>
              <button onClick={() => setNeoOpen(false)} className="text-zinc-400 hover:text-white">
                <X size={18} />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label className="text-zinc-300 text-xs uppercase tracking-widest">Nombre</Label>
                <Input
                  value={neoLabel}
                  onChange={(e) => setNeoLabel(e.target.value)}
                  placeholder="Ej: Nostálgica, Soñadora, Curiosa..."
                  className="bg-white/5 border-white/10 text-white mt-2"
                  data-testid="new-emotion-name-input"
                  maxLength={40}
                />
              </div>
              <div>
                <Label className="text-zinc-300 text-xs uppercase tracking-widest">Descripción (opcional)</Label>
                <Input
                  value={neoHint}
                  onChange={(e) => setNeoHint(e.target.value)}
                  placeholder="Ej: sentirse en un mundo de fantasía"
                  className="bg-white/5 border-white/10 text-white mt-2"
                  data-testid="new-emotion-hint-input"
                />
              </div>
              <div className="md:col-span-2">
                <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
                  <Label className="text-zinc-300 text-xs uppercase tracking-widest">Palabras clave (coma)</Label>
                  <Button
                    type="button"
                    onClick={suggestKeywordsAI}
                    disabled={aiBusy || !neoLabel.trim()}
                    variant="ghost"
                    size="sm"
                    className="text-xs gap-1 text-zinc-300 hover:text-white border border-white/10 rounded-full"
                    data-testid="suggest-keywords-ai-btn"
                  >
                    <Wand2 size={12} /> {aiBusy ? "Pensando..." : "Sugerir con IA"}
                  </Button>
                </div>
                <Input
                  value={neoKeywords}
                  onChange={(e) => setNeoKeywords(e.target.value)}
                  placeholder="recuerdo, ayer, antes..."
                  className="bg-white/5 border-white/10 text-white"
                  data-testid="new-emotion-keywords-input"
                />
              </div>
              <ColorField label="Color primario" value={neoPrimary} onChange={setNeoPrimary} testid="new-emotion-color-primary" />
              <ColorField label="Color secundario" value={neoSecondary} onChange={setNeoSecondary} testid="new-emotion-color-secondary" />
            </div>
            <div className="flex justify-between items-center mt-5 gap-3 flex-wrap">
              <div className="flex items-center gap-3">
                <div
                  className="w-12 h-12 rounded-full"
                  style={{
                    background: `radial-gradient(circle at 35% 35%, ${neoPrimary}, ${neoSecondary} 70%)`,
                    boxShadow: `0 0 30px ${neoPrimary}55`,
                  }}
                />
                <span className="text-sm text-zinc-400">vista previa</span>
              </div>
              <div className="flex gap-2 ml-auto">
                <Button variant="ghost" onClick={() => setNeoOpen(false)} className="text-zinc-300">Cancelar</Button>
                <Button
                  onClick={createEmotion}
                  disabled={neoBusy || !neoLabel.trim()}
                  className="rounded-full gap-1"
                  style={{ background: neoPrimary, color: "#050507" }}
                  data-testid="new-emotion-create-btn"
                >
                  <Plus size={14} /> {neoBusy ? "Creando..." : "Crear emoción"}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Editor for active emotion */}
        <div className="glass rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <h2 className="font-['Outfit'] text-xl flex items-center gap-2" style={{ color: cur.primary }}>
              {labels[activeEmo] || DEFAULT_LABELS[activeEmo] || activeEmo}
              {customIds.includes(activeEmo) && (
                <span className="text-[10px] uppercase tracking-widest text-zinc-500 border border-white/10 rounded-full px-2 py-0.5">personalizada</span>
              )}
            </h2>
            <div className="flex gap-2">
              {DEFAULT_ORDER.includes(activeEmo) && (
                <Button variant="ghost" size="sm" onClick={() => resetEmotion(activeEmo)} data-testid="reset-emotion-btn" className="text-xs text-zinc-400 gap-1">
                  <RotateCcw size={12} /> Restaurar esta emoción
                </Button>
              )}
              {customIds.includes(activeEmo) && (
                <Button variant="ghost" size="sm" onClick={() => deleteEmotion(activeEmo)} data-testid="delete-active-emotion-btn" className="text-xs text-red-400 gap-1">
                  <Trash2 size={12} /> Eliminar
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
            <ColorField
              label="Color primario"
              value={cur.primary}
              onChange={(v) => updateColor(activeEmo, "primary", v)}
              testid={`color-primary-${activeEmo}`}
            />
            <ColorField
              label="Color secundario"
              value={cur.secondary}
              onChange={(v) => updateColor(activeEmo, "secondary", v)}
              testid={`color-secondary-${activeEmo}`}
            />
          </div>

          {activeEmo !== "neutral" && (
            <div>
              <Label className="text-zinc-300 text-sm">Palabras clave de calibración</Label>
              <p className="text-xs text-zinc-500 mt-1 mb-3">
                Cuando el mensaje contiene estas palabras, {blueName} activa esta emoción.
              </p>

              <div className="flex flex-wrap gap-2 mb-3" data-testid={`keywords-${activeEmo}`}>
                {(keywords[activeEmo] || []).map((k) => (
                  <span key={k} className="inline-flex items-center gap-1 bg-white/5 border border-white/10 rounded-full px-3 py-1 text-xs">
                    {k}
                    <button onClick={() => removeKeyword(activeEmo, k)} className="text-zinc-400 hover:text-red-400" data-testid={`kw-remove-${k}`}>
                      <X size={12} />
                    </button>
                  </span>
                ))}
                {(keywords[activeEmo] || []).length === 0 && (
                  <span className="text-xs text-zinc-600">Sin palabras clave.</span>
                )}
              </div>

              <div className="flex gap-2">
                <Input
                  value={newKw}
                  onChange={(e) => setNewKw(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addKeyword(activeEmo))}
                  placeholder="añadir palabra..."
                  className="bg-white/5 border-white/10 text-white"
                  data-testid="new-keyword-input"
                />
                <Button onClick={() => addKeyword(activeEmo)} className="rounded-full gap-1"
                  style={{ background: cur.primary, color: "#050507" }}
                  data-testid="add-keyword-btn">
                  <Plus size={14} />
                </Button>
              </div>
            </div>
          )}

          {activeEmo === "neutral" && (
            <p className="text-xs text-zinc-500">Neutral es el estado por defecto cuando ninguna emoción supera la sensibilidad.</p>
          )}
        </div>

        <div className="sticky bottom-4 mt-6">
          <div className="glass rounded-full px-4 py-2 flex items-center justify-between gap-3">
            <p className="text-xs text-zinc-400 hidden sm:block">Los cambios se aplican al guardar.</p>
            <Button onClick={save} disabled={saving}
              className="rounded-full font-medium ml-auto gap-2"
              style={{ background: cur.primary, color: "#050507" }}
              data-testid="settings-save-btn"
            >
              {saving ? "Guardando..." : "Guardar configuración"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ColorField({ label, value, onChange, testid }) {
  return (
    <div>
      <Label className="text-zinc-300 text-xs uppercase tracking-widest">{label}</Label>
      <div className="flex items-center gap-3 mt-2">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-12 h-12 rounded-lg cursor-pointer bg-transparent border border-white/10"
          data-testid={testid}
        />
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="bg-white/5 border-white/10 text-white font-mono uppercase"
          maxLength={7}
        />
      </div>
    </div>
  );
}
