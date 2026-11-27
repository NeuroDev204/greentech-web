"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import { API_BASE_URL } from "@/lib/devices";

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
    fetch(`${API_BASE_URL}/auth/me`, { credentials: "include", cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        const json = await res.json();
        return json?.success && json.data ? (json.data as AdminUser) : null;
      })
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
      const res = await fetch(`${API_BASE_URL}/auth/login`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        return (json?.message as string) || "Login failed";
      }
      setAdmin(json.data as AdminUser);
      return null;
    } catch {
      return "Network error";
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch(`${API_BASE_URL}/auth/logout`, { method: "POST", credentials: "include" });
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
