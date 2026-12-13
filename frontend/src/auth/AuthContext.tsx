import { createContext, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import { api } from "../api/client";
import { User } from "../types";

interface UpdateProfileInput {
  name?: string;
  email?: string;
  password?: string;
  currentPassword?: string;
  avatar?: string | null;
}

// Soit la connexion est immédiate (pas de double authentification), soit une seconde étape est
// requise : mfaToken identifie la tentative (voir POST /auth/login/mfa) sans jamais authentifier
// à lui seul (il expire en 5 minutes et ne donne accès à rien d'autre que cette route).
type LoginResult = { mfaRequired: false; user: User } | { mfaRequired: true; mfaToken: string };

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<LoginResult>;
  completeMfaLogin: (mfaToken: string, code: string) => Promise<User>;
  register: (name: string, email: string, password: string) => Promise<User>;
  updateProfile: (input: UpdateProfileInput) => Promise<User>;
  // Pour les changements qui ne passent pas par updateProfile (ex. activer/désactiver la double
  // authentification) : recharge /auth/me pour refléter l'état réel côté serveur.
  refreshUser: () => Promise<User>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem("user");
    const token = localStorage.getItem("token");
    if (stored && token) {
      setUser(JSON.parse(stored));
    }
    setLoading(false);
  }, []);

  const login = async (email: string, password: string): Promise<LoginResult> => {
    const { data } = await api.post("/auth/login", { email, password });
    if (data.mfaRequired) {
      return { mfaRequired: true, mfaToken: data.mfaToken as string };
    }
    localStorage.setItem("token", data.token);
    localStorage.setItem("user", JSON.stringify(data.user));
    setUser(data.user);
    return { mfaRequired: false, user: data.user as User };
  };

  const completeMfaLogin = async (mfaToken: string, code: string) => {
    const { data } = await api.post("/auth/login/mfa", { mfaToken, code });
    localStorage.setItem("token", data.token);
    localStorage.setItem("user", JSON.stringify(data.user));
    setUser(data.user);
    return data.user as User;
  };

  const register = async (name: string, email: string, password: string) => {
    const { data } = await api.post("/auth/register", { name, email, password });
    localStorage.setItem("token", data.token);
    localStorage.setItem("user", JSON.stringify(data.user));
    setUser(data.user);
    return data.user as User;
  };

  const updateProfile = async (input: UpdateProfileInput) => {
    const { data } = await api.put("/auth/me", input);
    localStorage.setItem("token", data.token);
    localStorage.setItem("user", JSON.stringify(data.user));
    setUser(data.user);
    return data.user as User;
  };

  const refreshUser = async () => {
    const { data } = await api.get("/auth/me");
    localStorage.setItem("user", JSON.stringify(data.user));
    setUser(data.user);
    return data.user as User;
  };

  const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setUser(null);
  };

  const value = useMemo(
    () => ({ user, loading, login, completeMfaLogin, register, updateProfile, refreshUser, logout }),
    [user, loading]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth doit être utilisé dans un AuthProvider");
  return ctx;
}
