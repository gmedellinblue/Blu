import {
  Palette, UtensilsCrossed, MapPin, Music, Heart, Sparkles, Clock,
  BookOpen, Coffee, Trophy, Cat, Sun, Wand2,
} from "lucide-react";

// Tag/content keyword → category mapping. ORDER MATTERS — first match wins.
// We put highly-specific categories first (rutinas with gym/entrenar/horario keywords)
// so memories like "Va al gym de 6pm a 8pm" don't get mis-classified into "personas".
const CATEGORIES = [
  // High-specificity time-based things first
  { id: "rutina",    label: "Rutinas",          icon: Coffee,          tags: ["rutina", "rutinas", "horario", "horarios", "habito", "hábito", "ritual", "gym", "entrena", "entrenar", "entrenamiento", "trabajar", "trabajo", "dormir", "despertar", "almuerzo", "desayun", "cena", "agenda", "mañana", "noche", "tarde", "diario"] },
  { id: "mascota",   label: "Mascotas",         icon: Cat,             tags: ["mascota", "perro", "gato", "perrito", "gatito", "cachorro"] },
  { id: "comida",    label: "Comida y bebida",  icon: UtensilsCrossed, tags: ["comida", "alimento", "bebida", "plato", "sabor", "cocina", "cocinar", "restaurante"] },
  { id: "color",     label: "Colores",          icon: Palette,         tags: ["color", "colores", "tono", "paleta"] },
  { id: "lugar",     label: "Lugares",          icon: MapPin,          tags: ["lugar", "lugares", "ciudad", "pais", "país", "viaje", "vacaciones", "barrio"] },
  { id: "musica",    label: "Música",           icon: Music,           tags: ["musica", "música", "cancion", "canción", "artista", "banda", "genero", "género", "playlist"] },
  { id: "lectura",   label: "Lectura & series", icon: BookOpen,        tags: ["libro", "lectura", "serie", "película", "pelicula", "autor", "novela", "comic"] },
  { id: "hobby",     label: "Pasiones & hobbies", icon: Sparkles,      tags: ["hobby", "hobbies", "pasion", "pasión", "deporte", "código", "codigo", "programación", "tren", "trenes", "juego", "juegos", "gaming", "videojuego", "afición", "aficion", "coleccionar", "ingeniería", "ingenieria"] },
  { id: "naturaleza", label: "Naturaleza",      icon: Sun,             tags: ["estacion", "estación", "clima", "olor", "naturaleza", "planta", "jardín", "jardin"] },
  { id: "logros",    label: "Logros & metas",   icon: Trophy,          tags: ["logro", "meta", "proyecto", "objetivo", "sueño", "ambición", "ambicion"] },
  { id: "recuerdo",  label: "Recuerdos",        icon: Clock,           tags: ["recuerdo", "infancia", "memoria", "pasado", "niñez"] },
  // Personas LAST and stricter — needs explicit relational words, not generic "amor"/"persona"
  { id: "personas",  label: "Personas",         icon: Heart,           tags: ["familia", "amigo", "amiga", "pareja", "novio", "novia", "esposo", "esposa", "hijo", "hija", "hermano", "hermana", "madre", "padre", "mamá", "papá", "abuelo", "abuela", "tío", "tía", "primo", "prima"] },
];

function classify(memory) {
  const tags = (memory.tags || []).map((t) => (t || "").toLowerCase());
  const content = (memory.content || "").toLowerCase();
  for (const cat of CATEGORIES) {
    for (const kw of cat.tags) {
      // Match by tag substring OR by word boundary in content
      if (tags.some((t) => t.includes(kw))) return cat.id;
      // Use word-boundary-ish check in content to avoid "amor" matching "amormio" or
      // "tren" matching "entrenar". A leading/trailing alphanumeric breaks the match.
      const pattern = new RegExp(`(^|[^a-záéíóúñ])${kw}([^a-záéíóúñ]|$)`, "i");
      if (pattern.test(content)) return cat.id;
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
