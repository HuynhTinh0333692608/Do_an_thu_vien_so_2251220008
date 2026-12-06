import { useCallback, useEffect, useMemo, useState } from "react";
import { api, clearToken, getToken, setToken, setUnauthorizedHandler } from "../services/api";
import { AuthContext } from "./authContext";

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => !!getToken());

  const logout = useCallback(() => {
    clearToken();
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (!getToken()) return;
    api
      .get("/auth/me")
      .then(setUser)
      .catch(() => clearToken())
      .finally(() => setLoading(false));
  }, [logout]);

  const value = useMemo(
    () => ({
      user,
      loading,
      logout,
      setUser,
      async login(identifier, password) {
        const d = await api.post("/auth/login", { identifier, password });
        setToken(d.accessToken);
        setUser(d.user);
        return d.user;
      },
      async changeFirstPassword(newPassword) {
        const d = await api.post("/auth/change-password", { currentPassword: "", newPassword });
        if (d?.user) setUser(d.user);
        return d;
      },
      async skipFirstPassword() {
        const d = await api.post("/auth/skip-first-password", {});
        if (d?.user) setUser(d.user);
        return d;
      },
    }),
    [user, loading, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
