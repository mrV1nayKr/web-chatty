import axios from "axios";
import { getSupabase } from "@/lib/supabase";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
export const SERVER_URL = API_URL; // origin serving /uploads static files

export const api = axios.create({
  baseURL: `${API_URL}/api`,
});

async function accessToken(): Promise<string | undefined> {
  const { data } = await getSupabase().auth.getSession();
  return data.session?.access_token;
}

api.interceptors.request.use(async (config) => {
  const token = await accessToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let refreshing: Promise<void> | null = null;

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry && !original.url?.includes("/auth/")) {
      original._retry = true;
      // force Supabase to refresh the session, then retry once
      refreshing ??= getSupabase().auth
        .refreshSession()
        .then(({ error: err }: { error: { message: string } | null }) => {
          if (err) throw err;
        })
        .finally(() => {
          refreshing = null;
        });
      try {
        await refreshing;
        return api(original);
      } catch {
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  }
);
