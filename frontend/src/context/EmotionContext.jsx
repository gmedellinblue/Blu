import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { EMOTIONS } from "@/lib/api";

const EmotionCtx = createContext(null);

export function EmotionProvider({ children }) {
  const [emotion, setEmotion] = useState(() => localStorage.getItem("blue_emotion") || "neutral");

  const apply = useCallback((emo) => {
    const safe = EMOTIONS[emo] ? emo : "neutral";
    setEmotion(safe);
    localStorage.setItem("blue_emotion", safe);
    const e = EMOTIONS[safe];
    const root = document.documentElement;
    root.style.setProperty("--emo-primary", e.primary);
    root.style.setProperty("--emo-secondary", e.secondary);
    root.style.setProperty("--emo-glow", e.glow);
  }, []);

  useEffect(() => { apply(emotion); }, []); // eslint-disable-line

  return (
    <EmotionCtx.Provider value={{ emotion, setEmotion: apply, palette: EMOTIONS[emotion] }}>
      {children}
    </EmotionCtx.Provider>
  );
}

export const useEmotion = () => useContext(EmotionCtx);
