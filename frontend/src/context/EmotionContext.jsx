import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { EMOTIONS as DEFAULT_EMOTIONS } from "@/lib/api";
import { api } from "@/lib/api";

const EmotionCtx = createContext(null);

const buildPalette = (primary, secondary, label) => {
  // Auto-derive glow from primary (rgba with low alpha)
  const hex = primary.replace("#", "");
  const r = parseInt(hex.slice(0, 2), 16) || 0;
  const g = parseInt(hex.slice(2, 4), 16) || 0;
  const b = parseInt(hex.slice(4, 6), 16) || 0;
  return {
    primary,
    secondary,
    glow: `rgba(${r}, ${g}, ${b}, 0.20)`,
    label,
  };
};

const mergePalettes = (serverPalettes) => {
  const merged = {};
  for (const [emo, def] of Object.entries(DEFAULT_EMOTIONS)) {
    const p = serverPalettes?.[emo];
    merged[emo] = p
      ? buildPalette(p.primary || def.primary, p.secondary || def.secondary, def.label)
      : { ...def };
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
      const merged = mergePalettes(data.palettes);
      setEmotionsMap(merged);
      // Reapply current emotion with new palette
      const cur = localStorage.getItem("blue_emotion") || "neutral";
      apply(cur, merged);
      return data;
    } catch (e) {
      // not authed yet — leave defaults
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
