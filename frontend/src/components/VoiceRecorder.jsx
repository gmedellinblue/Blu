import { useEffect, useRef, useState } from "react";
import { Mic, Square, Pause, Play, Send, X } from "lucide-react";
import { api } from "@/lib/api";
import { toast } from "sonner";

/**
 * Voice recorder for unlimited-length voice notes.
 *
 * Flow:
 *  - User taps mic → starts recording (asks for mic permission once)
 *  - Live panel shows elapsed time + animated dots
 *  - User can Pause/Resume, Cancel, or Stop & Send
 *  - On send → uploads to /api/voice/transcribe → calls onTranscribed(text)
 *
 * Props:
 *  - onTranscribed(text): called with the transcribed text
 *  - disabled: boolean
 *  - emoColor: color for active recording indicator
 */
export default function VoiceRecorder({ onTranscribed, onRecordingChange, disabled, emoColor = "#00F0FF" }) {
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [uploading, setUploading] = useState(false);
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const streamRef = useRef(null);
  const timerRef = useRef(null);
  const startedAtRef = useRef(0);
  const pausedAtRef = useRef(0);

  // Cleanup on unmount
  useEffect(() => {
    return () => stopStreamAndTimer();
    // eslint-disable-next-line
  }, []);

  const stopStreamAndTimer = () => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const formatTime = (s) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, "0")}`;
  };

  const start = async () => {
    if (disabled || recording) return;
    if (!navigator.mediaDevices || !window.MediaRecorder) {
      toast.error("Tu navegador no soporta grabación de audio");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      streamRef.current = stream;

      const mimeCandidates = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
        "",
      ];
      const mime = mimeCandidates.find((m) => !m || (window.MediaRecorder.isTypeSupported && window.MediaRecorder.isTypeSupported(m))) || "";
      const mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunksRef.current.push(e.data); };
      mr.start(1000);

      mediaRecorderRef.current = mr;
      startedAtRef.current = Date.now();
      pausedAtRef.current = 0;
      setRecording(true);
      setPaused(false);
      setElapsed(0);
      onRecordingChange?.(true);

      timerRef.current = setInterval(() => {
        if (mediaRecorderRef.current?.state === "recording") {
          const dt = Math.floor((Date.now() - startedAtRef.current - pausedAtRef.current) / 1000);
          setElapsed(dt);
        }
      }, 250);
    } catch (err) {
      console.error(err);
      toast.error("No se pudo acceder al micrófono", { description: "Permite el acceso al micrófono en tu navegador." });
    }
  };

  const pauseOrResume = () => {
    const mr = mediaRecorderRef.current;
    if (!mr) return;
    if (mr.state === "recording") {
      mr.pause();
      setPaused(true);
      pausedAtRef.current += Date.now() - startedAtRef.current - pausedAtRef.current - elapsed * 1000;
    } else if (mr.state === "paused") {
      // Adjust the offset so elapsed continues correctly
      startedAtRef.current = Date.now() - elapsed * 1000;
      pausedAtRef.current = 0;
      mr.resume();
      setPaused(false);
    }
  };

  const cancel = () => {
    const mr = mediaRecorderRef.current;
    if (mr && mr.state !== "inactive") {
      try { mr.stop(); } catch { /* ignore */ }
    }
    chunksRef.current = [];
    stopStreamAndTimer();
    setRecording(false);
    setPaused(false);
    setElapsed(0);
    onRecordingChange?.(false);
  };

  const stopAndSend = async () => {
    const mr = mediaRecorderRef.current;
    if (!mr) return;
    // Get a Promise that resolves with the final blob
    const finalize = new Promise((resolve) => {
      mr.onstop = () => {
        const mime = mr.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mime });
        resolve(blob);
      };
    });
    try { mr.stop(); } catch { /* ignore */ }
    const blob = await finalize;
    stopStreamAndTimer();
    setRecording(false);
    setPaused(false);
    onRecordingChange?.(false);

    if (!blob || blob.size < 1000) {
      toast.error("Grabación demasiado corta");
      setElapsed(0);
      return;
    }

    // Upload + transcribe
    setUploading(true);
    try {
      // Pick a sensible filename + extension based on mime
      let ext = "webm";
      const m = (blob.type || "").toLowerCase();
      if (m.includes("mp4")) ext = "mp4";
      else if (m.includes("ogg")) ext = "ogg";
      else if (m.includes("wav")) ext = "wav";

      const form = new FormData();
      form.append("audio", blob, `voice.${ext}`);

      const { data } = await api.post("/voice/transcribe", form, {
        // DON'T set Content-Type manually — axios auto-generates `multipart/form-data; boundary=...`.
        timeout: 180000,
      });
      const text = (data?.text || "").trim();
      if (!text) {
        toast.error("No se pudo entender el audio");
      } else {
        onTranscribed?.(text);
        toast.success("Audio transcrito");
      }
    } catch (err) {
      console.error("voice transcribe error", err, err?.response?.data);
      const detail = err?.response?.data?.detail || err?.message || "Error al transcribir";
      toast.error("Error al transcribir", { description: detail.toString().slice(0, 200) });
    } finally {
      setUploading(false);
      setElapsed(0);
    }
  };

  // Idle state: just the mic button
  if (!recording && !uploading) {
    return (
      <button
        type="button"
        onClick={start}
        disabled={disabled}
        data-testid="voice-record-btn"
        title="Grabar nota de voz"
        className="shrink-0 h-9 w-9 sm:h-10 sm:w-10 rounded-full bg-white/5 hover:bg-white/10 text-zinc-300 flex items-center justify-center disabled:opacity-40 transition"
      >
        <Mic size={16} />
      </button>
    );
  }

  // Recording / uploading panel — replaces the whole input visually
  return (
    <div
      className="flex-1 flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.04] border border-white/10"
      data-testid="voice-record-panel"
    >
      {uploading ? (
        <>
          <span className="text-xs text-zinc-300">Transcribiendo audio...</span>
          <span className="flex gap-1 ml-1">
            <span className="w-1.5 h-1.5 rounded-full typing-dot" style={{ background: emoColor, animationDelay: "0s" }} />
            <span className="w-1.5 h-1.5 rounded-full typing-dot" style={{ background: emoColor, animationDelay: "0.2s" }} />
            <span className="w-1.5 h-1.5 rounded-full typing-dot" style={{ background: emoColor, animationDelay: "0.4s" }} />
          </span>
        </>
      ) : (
        <>
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{
              background: paused ? "#aaa" : "#ef4444",
              boxShadow: paused ? "none" : "0 0 0 4px rgba(239,68,68,0.15)",
              animation: paused ? "none" : "pulse 1.2s infinite",
            }}
          />
          <span className="text-sm font-mono text-white tabular-nums" data-testid="voice-record-timer">
            {formatTime(elapsed)}
          </span>
          <span className="text-[10px] uppercase tracking-widest text-zinc-500 ml-1 hidden sm:inline">
            {paused ? "pausado" : "grabando"}
          </span>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={cancel}
              data-testid="voice-cancel-btn"
              title="Cancelar"
              className="h-8 w-8 rounded-full bg-white/5 hover:bg-white/10 text-zinc-300 flex items-center justify-center"
            >
              <X size={14} />
            </button>
            <button
              type="button"
              onClick={pauseOrResume}
              data-testid="voice-pause-btn"
              title={paused ? "Reanudar" : "Pausar"}
              className="h-8 w-8 rounded-full bg-white/5 hover:bg-white/10 text-zinc-300 flex items-center justify-center"
            >
              {paused ? <Play size={14} /> : <Pause size={14} />}
            </button>
            <button
              type="button"
              onClick={stopAndSend}
              data-testid="voice-send-btn"
              title="Detener y enviar"
              className="h-8 w-8 rounded-full text-[#050507] flex items-center justify-center"
              style={{ background: emoColor }}
            >
              <Send size={14} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
