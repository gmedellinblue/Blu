// Mapping de emociones (default) a formas Three.js.
// Para emociones custom o cualquier emoción no listada → null (usa la forma manual del usuario).
export const EMOTION_TO_SHAPE = {
  neutral: null,         // usa la forma manual del usuario
  feliz: "face",
  romantica: "face",
  triste: "eye",
  filosofica: "eye",
  tecnica: "robot",
  tensa: "robot",
};

/**
 * Devuelve la forma efectiva del orbe.
 * - mode === "manual" → siempre la forma elegida por el usuario.
 * - mode === "auto"   → mapping por emoción (con fallback a la forma manual).
 */
export function resolveShape(emotion, userShape, mode = "auto") {
  const manual = userShape || "orb";
  if (mode === "manual") return manual;
  const mapped = EMOTION_TO_SHAPE[emotion];
  return mapped || manual;
}
