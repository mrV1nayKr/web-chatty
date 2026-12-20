"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth";

export function AuthGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { status, init } = useAuthStore();

  useEffect(() => {
    if (status === "idle") void init();
  }, [status, init]);

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
  }, [status, router]);

  if (status !== "authenticated") {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-zinc-700 border-t-brand-500" />
      </div>
    );
  }
  return <>{children}</>;
}
