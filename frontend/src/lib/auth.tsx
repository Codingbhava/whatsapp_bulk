"use client";

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { api } from "./api";
import { TOKEN_STORAGE_KEY, USER_STORAGE_KEY } from "./config";
import { closeSocket } from "./socket";
import type { AuthResponse } from "./types";

type AuthUser = AuthResponse["user"];

interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  ready: boolean;
  login(username: string, password: string): Promise<void>;
  logout(): void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const t = localStorage.getItem(TOKEN_STORAGE_KEY);
      const u = localStorage.getItem(USER_STORAGE_KEY);
      if (t) setToken(t);
      if (u) setUser(JSON.parse(u));
    } catch {
      /* ignore */
    } finally {
      setReady(true);
    }
  }, []);

  const login = useCallback(
    async (username: string, password: string) => {
      const res = await api<AuthResponse>("/auth/login", {
        method: "POST",
        body: { username, password },
      });
      localStorage.setItem(TOKEN_STORAGE_KEY, res.accessToken);
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(res.user));
      setToken(res.accessToken);
      setUser(res.user);
      router.push("/dashboard");
    },
    [router],
  );

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    setToken(null);
    setUser(null);
    closeSocket();
    router.push("/login");
  }, [router]);

  const value = useMemo(
    () => ({ user, token, ready, login, logout }),
    [user, token, ready, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
