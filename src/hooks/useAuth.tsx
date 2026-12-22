import { useEffect, useState } from "react";
import { getAuthToken, clearAuthToken, me } from "@/lib/api";

export interface AuthUser {
  id: string;
  email: string;
  user_metadata: { full_name?: string };
  role?: string;
}

export function useAuth() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const handleDemoAuth = (event: Event) => {
      const user = (event as CustomEvent<AuthUser | null>).detail;
      setUser(user);
      setLoading(false);
    };
    window.addEventListener("healthbook-auth-change", handleDemoAuth);
    const token = getAuthToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return () => window.removeEventListener("healthbook-auth-change", handleDemoAuth);
    }
    me(token)
      .then((data) => {
        setUser({
          id: data.user_id,
          email: data.email,
          user_metadata: { full_name: data.full_name || data.email },
          role: data.role,
        });
      })
      .catch(() => {
        clearAuthToken();
        setUser(null);
      })
      .finally(() => setLoading(false));
    return () => window.removeEventListener("healthbook-auth-change", handleDemoAuth);
  }, []);

  const signOut = () => {
    clearAuthToken();
    setUser(null);
    window.dispatchEvent(new CustomEvent("healthbook-auth-change", { detail: null }));
  };

  const setUserFromLogin = (data: { user_id: string; email: string; full_name: string; role: string }) => {
    setUser({
      id: data.user_id,
      email: data.email,
      user_metadata: { full_name: data.full_name || data.email },
      role: data.role,
    });
    window.dispatchEvent(new CustomEvent("healthbook-auth-change", { detail: {
      id: data.user_id,
      email: data.email,
      user_metadata: { full_name: data.full_name || data.email },
      role: data.role,
    } }));
  };

  return { user, session: user ? { user } : null, loading, signOut, setUserFromLogin };
}
