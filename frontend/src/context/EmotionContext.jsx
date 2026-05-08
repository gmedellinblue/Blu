import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { EMOTIONS as DEFAULT_EMOTIONS } from "@/lib/api";
import { api } from "@/lib/api";

const EmotionCtx = createContext(null);

const buildPalette = (primary, secondary, label) => {
  const hex = (primary || "#00F0FF").replace("#", "");
  const r = parseInt(hex.slice(0, 2), 16) || 0;
  const g = parseInt(hex.slice(2, 4), 16) || 0;
  const b = parseInt(hex.slice(4, 6), 16) || 0;
  return {
    primary: primary || "#00F0FF",
    secondary: secondary || "#0080FF",
    glow: `rgba(${r}, ${g}, ${b}, 0.20)`,
    label,
  };
};

const mergePalettes = (serverPalettes, serverLabels = {}) => {
  const merged = {};
  // Default emotions first
  for (const [emo, def] of Object.entries(DEFAULT_EMOTIONS)) {
    const p = serverPalettes?.[emo];
    merged[emo] = buildPalette(
      p?.primary || def.primary,
      p?.secondary || def.secondary,
      serverLabels[emo] || def.label,
    );
  }
  // Custom emotions (any palette key not in defaults)
  if (serverPalettes) {
    for (const [emo, p] of Object.entries(serverPalettes)) {
      if (!DEFAULT_EMOTIONS[emo]) {
        merged[emo] = buildPalette(p.primary, p.secondary, serverLabels[emo] || emo);
      }
    }
  }
  return merged;
};

export function EmotionProvider({ children }) {
  const [emotion, setEmotionState] = useState(() => localStorage.getItem("blue_emotion") || "neutral");
  const [emotionsMap, setEmotionsMap] = useState(DEFAULT_EMOTIONS);

  const apply = useCallback((emo, map = null) => {
    const palettes = map || emotionsMap;
    const safe = palettes[emo] ? emo : "neutral";
    setEmotionState(safe);
    localStorage.setItem("blue_emotion", safe);
    const e = palettes[safe];
    const root = document.documentElement;
    root.style.setProperty("--emo-primary", e.primary);
    root.style.setProperty("--emo-secondary", e.secondary);
    root.style.setProperty("--emo-glow", e.glow);
  }, [emotionsMap]);

  // Fetch settings on mount (when authenticated)
  const refreshFromServer = useCallback(async () => {
    try {
      const { data } = await api.get("/settings/emotions");
      const merged = mergePalettes(data.palettes, data.labels);
      setEmotionsMap(merged);
      const cur = localStorage.getItem("blue_emotion") || "neutral";
      apply(merged[cur] ? cur : "neutral", merged);
      return data;
    } catch (e) {
      return null;
    }
  }, [apply]);

  useEffect(() => {
    apply(emotion);
    if (localStorage.getItem("blue_token")) refreshFromServer();
    // eslint-disable-next-line
  }, []);

  // Listen for login event (cross-component refresh)
  useEffect(() => {
    const handler = () => refreshFromServer();
    window.addEventListener("blue:auth-changed", handler);
    return () => window.removeEventListener("blue:auth-changed", handler);
  }, [refreshFromServer]);

  return (
    <EmotionCtx.Provider value={{
      emotion,
      setEmotion: apply,
      palette: emotionsMap[emotion] || DEFAULT_EMOTIONS.neutral,
      emotionsMap,
      refreshFromServer,
    }}>
      {children}
    </EmotionCtx.Provider>
  );
}

export const useEmotion = () => useContext(EmotionCtx);
