import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useEmotion } from "@/context/EmotionContext";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell,
} from "recharts";

export default function Analytics() {
  const [data, setData] = useState(null);
  const { emotionsMap } = useEmotion();

  useEffect(() => {
    api.get("/analytics/emotions").then((r) => setData(r.data));
  }, []);

  if (!data) return <div className="min-h-screen bg-[#050507] text-zinc-400 grid place-items-center">Cargando...</div>;

  const chartData = Object.entries(data.counts)
    .filter(([emotion]) => emotion !== "neutral")
    .map(([emotion, count]) => ({
      emotion: emotionsMap[emotion]?.label || emotion,
      key: emotion,
      count,
      fill: emotionsMap[emotion]?.primary || "#888",
    }));

  return (
    <div className="min-h-[100dvh] bg-[#050507] text-white px-4 sm:px-6 py-6 sm:py-8">
      <div className="max-w-4xl mx-auto">
        <Link to="/" className="inline-flex items-center gap-2 text-zinc-400 hover:text-white mb-6 text-sm" data-testid="back-to-chat">
          <ArrowLeft size={14} /> Volver al chat
        </Link>

        <h1 className="font-['Outfit'] text-4xl font-light tracking-tighter mb-2">Analítica emocional</h1>
        <p className="text-zinc-400 mb-8 text-sm">Tu paisaje emocional en los últimos 30 días.</p>

        <div className="glass rounded-2xl p-5 mb-6" data-testid="analytics-chart">
          <h2 className="font-['Outfit'] text-xl mb-4">Frecuencia por estado</h2>
          <div style={{ width: "100%", height: 280 }} className="sm:!h-[320px]">
            <ResponsiveContainer>
              <BarChart data={chartData} margin={{ top: 5, right: 5, left: -20, bottom: 5 }}>
                <XAxis dataKey="emotion" stroke="#888" fontSize={10} interval={0} angle={-20} textAnchor="end" height={50} />
                <YAxis stroke="#888" fontSize={11} />
                <Tooltip
                  contentStyle={{ background: "#0C0C12", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 8 }}
                  cursor={{ fill: "rgba(255,255,255,0.05)" }}
                />
                <Bar dataKey="count" radius={[6, 6, 0, 0]}>
                  {chartData.map((d) => <Cell key={d.key} fill={d.fill} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass rounded-2xl p-5">
          <h2 className="font-['Outfit'] text-xl mb-4">Recomendaciones</h2>
          <ul className="space-y-3">
            {data.recommendations.map((r, i) => (
              <li key={i} className="flex gap-3 text-zinc-200 text-sm" data-testid={`recommendation-${i}`}>
                <span className="w-1.5 h-1.5 rounded-full mt-2 emo-glow shrink-0" style={{ background: "var(--emo-primary)" }} />
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
