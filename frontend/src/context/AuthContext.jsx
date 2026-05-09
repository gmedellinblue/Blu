import { createContext, useContext, useEffect, useState } from "react";
import { api } from "@/lib/api";

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("blue_token");
    if (!token) { setLoading(false); return; }
    api.get("/auth/me")
      .then((r) => setUser(r.data))
      .catch(() => localStorage.removeItem("blue_token"))
      .finally(() => setLoading(false));
  }, []);

  const login = async (email, password) => {
    const { data } = await api.post("/auth/login", { email, password });
    localStorage.setItem("blue_token", data.token);
    setUser(data.user);
    window.dispatchEvent(new Event("blue:auth-changed"));
    return data.user;
  };

  const register = async (email, password, name) => {
    const { data } = await api.post("/auth/register", { email, password, name });
    localStorage.setItem("blue_token", data.token);
    setUser(data.user);
    window.dispatchEvent(new Event("blue:auth-changed"));
    return data.user;
  };

  const logout = () => {
    localStorage.removeItem("blue_token");
    setUser(null);
    window.location.href = "/auth";
  };

  const updateBlueName = async (blue_name) => {
    await api.put("/auth/identity", { blue_name });
    const { data } = await api.get("/auth/me");
    setUser(data);
    return data;
  };

  const refreshUser = async () => {
    try {
      const { data } = await api.get("/auth/me");
      setUser(data);
      return data;
    } catch { return null; }
  };

  return (
    <AuthCtx.Provider value={{ user, loading, login, register, logout, updateBlueName, refreshUser, setUser }}>
      {children}
    </AuthCtx.Provider>
  );
}

export const useAuth = () => useContext(AuthCtx);
