"use client";

import { useState, type InputHTMLAttributes } from "react";

export function PasswordInput({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        type={show ? "text" : "password"}
        className={`w-full rounded-lg border border-line bg-surface-2 px-3 py-2 pr-10 text-sm text-white placeholder-zinc-500 outline-none transition focus:border-zinc-400 ${className}`}
        {...props}
      />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? "Hide password" : "Show password"}
        className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-xs text-zinc-500 transition hover:text-white"
      >
        {show ? "🙈" : "👁"}
      </button>
    </div>
  );
}
