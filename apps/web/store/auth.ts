"use client";

import { create } from "zustand";
import type { Provider, Session } from "@supabase/supabase-js";
import type { PublicUser } from "@chatty/shared";
import { api } from "@/lib/api";
import { getSupabase } from "@/lib/supabase";
import { disconnectSocket } from "@/lib/socket";

type AuthStatus = "idle" | "loading" | "authenticated" | "unauthenticated";

interface AuthState {
  user: PublicUser | null;
  session: Session | null;
  status: AuthStatus;
  init: () => Promise<void>;
  loginWithOAuth: (provider: Provider) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
}

async function fetchMe(): Promise<PublicUser> {
  const { data } = await api.get<{ user: PublicUser }>("/auth/me");
  return data.user;
}

let authListenerBound = false;

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  session: null,
  status: "idle",

  init: async () => {
    set({ status: "loading" });
    try {
      const supabase = getSupabase();
      const { data } = await supabase.auth.getSession();
      const session = data.session;
      if (!session) {
        set({ user: null, session: null, status: "unauthenticated" });
        return;
      }
      const user = await fetchMe();
      set({ user, session, status: "authenticated" });
    } catch {
      set({ user: null, session: null, status: "unauthenticated" });
    }

    // keep session + profile in sync (token refresh, sign-in/out elsewhere)
    if (!authListenerBound) {
      authListenerBound = true;
      getSupabase().auth.onAuthStateChange(async (event, session) => {
      if (event === "SIGNED_OUT" || !session) {
        disconnectSocket();
        set({ user: null, session: null, status: "unauthenticated" });
        return;
      }
      set({ session });
      try {
        const user = await fetchMe();
        set({ user, status: "authenticated" });
        } catch {
          set({ status: "unauthenticated" });
        }
      });
    }
  },

  loginWithOAuth: async (provider) => {
    const { error } = await getSupabase().auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/dashboard` },
    });
    if (error) throw error;
    // browser redirects to the provider; onAuthStateChange handles the rest
  },

  login: async (email, password) => {
    const { error } = await getSupabase().auth.signInWithPassword({ email, password });
    if (error) throw error;
    const user = await fetchMe();
    set({ user, status: "authenticated" });
  },

  register: async (email, password) => {
    const { error } = await getSupabase().auth.signUp({ email, password });
    if (error) throw error;
    // If email confirmation is disabled this signs the user in immediately.
    const { data } = await getSupabase().auth.getSession();
    if (data.session) {
      const user = await fetchMe();
      set({ user, session: data.session, status: "authenticated" });
    }
  },

  resetPassword: async (email) => {
    const { error } = await getSupabase().auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`,
    });
    if (error) throw error;
  },

  logout: async () => {
    try {
      await getSupabase().auth.signOut();
    } finally {
      disconnectSocket();
      set({ user: null, session: null, status: "unauthenticated" });
    }
  },
}));
