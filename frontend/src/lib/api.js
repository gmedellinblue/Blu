import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

export const api = axios.create({ baseURL: API });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("blue_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err?.response?.status === 401) {
      localStorage.removeItem("blue_token");
      if (!window.location.pathname.startsWith("/auth")) {
        window.location.href = "/auth";
      }
    }
    return Promise.reject(err);
  }
);

export const EMOTIONS = {
  neutral: { primary: "#00F0FF", secondary: "#0080FF", glow: "rgba(0,240,255,0.18)", label: "Neutral" },
  feliz: { primary: "#FFB800", secondary: "#FF7B00", glow: "rgba(255,123,0,0.18)", label: "Feliz" },
  romantica: { primary: "#FF80A6", secondary: "#FF2A5F", glow: "rgba(255,42,95,0.18)", label: "Romántica" },
  triste: { primary: "#4070FF", secondary: "#0033CC", glow: "rgba(0,51,204,0.22)", label: "Triste" },
  filosofica: { primary: "#B026FF", secondary: "#8A2BE2", glow: "rgba(138,43,226,0.20)", label: "Filosófica" },
  tecnica: { primary: "#E0FFFF", secondary: "#00FFFF", glow: "rgba(0,255,255,0.18)", label: "Técnica" },
  tensa: { primary: "#FF1A1A", secondary: "#CC0000", glow: "rgba(204,0,0,0.20)", label: "Tensa" },
};
