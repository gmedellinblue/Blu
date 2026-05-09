import {
  Palette, UtensilsCrossed, MapPin, Music, Heart, Sparkles, Clock,
  BookOpen, Coffee, Trophy, Cat, Sun, Wand2,
} from "lucide-react";

// Tag keyword → category mapping. Each category is detected if memory tags or content contain any synonym.
const CATEGORIES = [
  { id: "color",     label: "Colores",          icon: Palette,         tags: ["color", "colores", "tono", "paleta"] },
  { id: "comida",    label: "Comida y bebida",  icon: UtensilsCrossed, tags: ["comida", "alimento", "bebida", "plato", "sabor", "cocina"] },
  { id: "lugar",     label: "Lugares",          icon: MapPin,          tags: ["lugar", "lugares", "ciudad", "pais", "país", "casa", "viaje"] },
  { id: "musica",    label: "Música",           icon: Music,           tags: ["musica", "música", "cancion", "canción", "artista", "banda", "genero", "género"] },
  { id: "personas",  label: "Personas",         icon: Heart,           tags: ["persona", "familia", "amigo", "pareja", "amor", "hijo", "hermano", "madre", "padre"] },
  { id: "hobby",     label: "Pasiones & hobbies", icon: Sparkles,      tags: ["hobby", "hobbies", "pasion", "pasión", "actividad", "deporte", "código", "codigo", "programación"] },
  { id: "recuerdo",  label: "Recuerdos",        icon: Clock,           tags: ["recuerdo", "infancia", "memoria", "pasado"] },
  { id: "rutina",    label: "Rutinas",          icon: Coffee,          tags: ["rutina", "habito", "hábito", "mañana", "noche", "ritual"] },
  { id: "lectura",   label: "Lectura & series", icon: BookOpen,        tags: ["libro", "lectura", "serie", "película", "pelicula", "autor", "novela"] },
  { id: "logros",    label: "Logros & metas",   icon: Trophy,          tags: ["logro", "meta", "proyecto", "trabajo", "objetivo", "sueño"] },
  { id: "naturaleza", label: "Naturaleza",      icon: Sun,             tags: ["estacion", "estación", "clima", "olor", "naturaleza", "animal"] },
  { id: "mascota",   label: "Mascotas",         icon: Cat,             tags: ["mascota", "perro", "gato", "animal"] },
];

function classify(memory) {
  const tags = (memory.tags || []).map((t) => (t || "").toLowerCase());
  const content = (memory.content || "").toLowerCase();
  for (const cat of CATEGORIES) {
    for (const kw of cat.tags) {
      if (tags.some((t) => t.includes(kw)) || content.includes(kw)) return cat.id;
    }
  }
  return null;
}

export default function MemoryMap({ memories, blueName = "Blue" }) {
  const semantic = memories.filter((m) => m.type === "semantic");
  const buckets = Object.fromEntries(CATEGORIES.map((c) => [c.id, []]));
  const others = [];
  for (const m of semantic) {
    const id = classify(m);
    if (id) buckets[id].push(m);
    else others.push(m);
  }

  const knownCount = semantic.length;
  const visibleCats = CATEGORIES.filter((c) => buckets[c.id].length > 0);

  return (
    <div className="glass rounded-2xl p-5 mb-8" data-testid="memory-map">
      <div className="flex items-center justify-between flex-wrap gap-2 mb-1">
        <h2 className="font-['Outfit'] text-xl flex items-center gap-2">
          <Wand2 size={16} className="emo-text" />
          Lo que {blueName} sabe sobre ti
        </h2>
        <span className="text-xs text-zinc-500">{knownCount} {knownCount === 1 ? "fragmento" : "fragmentos"} de identidad</span>
      </div>
      <p className="text-xs text-zinc-500 mb-4">El perfil emocional y personal que se va construyendo cada vez que conversas.</p>

      {visibleCats.length === 0 && (
        <p className="text-sm text-zinc-500 py-6 text-center">
          Aún no hay un mapa. Habla con {blueName} y comparte cosas pequeñas — colores, comida, lugares — para empezar.
        </p>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {visibleCats.map((cat) => {
          const Icon = cat.icon;
          const items = buckets[cat.id];
          return (
            <div
              key={cat.id}
              data-testid={`memmap-${cat.id}`}
              className="rounded-xl border border-white/10 bg-white/[0.02] p-3 hover:bg-white/[0.05] transition"
              style={{ boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.02)" }}
            >
              <div className="flex items-center gap-2 mb-2">
                <span
                  className="w-7 h-7 rounded-lg flex items-center justify-center"
                  style={{ background: "var(--emo-glow)", color: "var(--emo-primary)" }}
                >
                  <Icon size={14} />
                </span>
                <span className="text-xs uppercase tracking-widest text-zinc-300">{cat.label}</span>
                <span className="ml-auto text-[10px] text-zinc-500">{items.length}</span>
              </div>
              <ul className="space-y-1">
                {items.slice(0, 3).map((m) => (
                  <li key={m.id} className="text-[11px] text-zinc-400 leading-snug truncate" title={m.content}>
                    · {m.content}
                  </li>
                ))}
                {items.length > 3 && (
                  <li className="text-[10px] text-zinc-600">+{items.length - 3} más</li>
                )}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
