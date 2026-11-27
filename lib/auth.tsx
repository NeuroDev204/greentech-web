"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import { ApiError, apiRequest } from "@/lib/api";

export interface AdminUser {
  _id: string;
  username: string;
  email: string;
}

interface AuthCtx {
  admin: AdminUser | null;
  loading: boolean;
  /** Resolves null on success, or an error message. */
  login(email: string, password: string): Promise<string | null>;
  logout(): Promise<void>;
  /** Drop back to guest without calling the API (a write returned 401). */
  expire(): void;
}

const AuthContext = createContext<AuthCtx>({
  admin: null,
  loading: true,
  login: async () => "Auth not ready",
  logout: async () => {},
  expire: () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    apiRequest<AdminUser>("/auth/me")
      .then((res) => res.data ?? null)
      .catch(() => null)
      .then((user) => {
        if (cancelled) return;
        setAdmin(user);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    try {
      const res = await apiRequest<AdminUser>("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      setAdmin(res.data);
      return null;
    } catch (err) {
      return err instanceof ApiError ? err.message : "Network error";
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest("/auth/logout", { method: "POST" });
    } catch {
      // Even if the call fails, drop the local admin state.
    }
    setAdmin(null);
  }, []);

  const expire = useCallback(() => setAdmin(null), []);

  const value = useMemo(
    () => ({ admin, loading, login, logout, expire }),
    [admin, loading, login, logout, expire],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthCtx {
  return useContext(AuthContext);
}
