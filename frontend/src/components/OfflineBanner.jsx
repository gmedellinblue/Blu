import { WifiOff } from "lucide-react";
import { useOnline } from "@/hooks/useOnline";

export default function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div
      data-testid="offline-banner"
      className="fixed top-0 left-0 right-0 z-[100] flex items-center justify-center gap-2 py-1.5 text-[11px] uppercase tracking-widest bg-amber-500/10 text-amber-300 border-b border-amber-400/30 backdrop-blur-md"
    >
      <WifiOff size={12} />
      <span>Sin conexión — modo solo lectura</span>
    </div>
  );
}
