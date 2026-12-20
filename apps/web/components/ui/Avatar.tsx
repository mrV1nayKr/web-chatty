"use client";

import * as React from "react";
import * as AvatarPrimitive from "@radix-ui/react-avatar";
import type { PublicUser } from "@chatty/shared";
import { cn } from "@/lib/utils";
import { StatusDot } from "@/components/ui/StatusDot";

const SIZES = {
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-12 w-12 text-base",
  xl: "h-20 w-20 text-2xl",
} as const;

export function Avatar({
  user,
  size = "md",
  showStatus = true,
  className,
}: {
  user: Pick<PublicUser, "username" | "status" | "avatar">;
  size?: keyof typeof SIZES;
  showStatus?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("relative shrink-0", className)}>
      <AvatarPrimitive.Root className={cn("flex overflow-hidden rounded-full bg-zinc-700", SIZES[size])}>
        {user.avatar ? (
          <AvatarPrimitive.Image src={user.avatar} alt={user.username} className="h-full w-full object-cover" />
        ) : null}
        <AvatarPrimitive.Fallback
          delayMs={600}
          className="flex h-full w-full items-center justify-center font-bold text-white"
        >
          {(user.username ?? "?").slice(0, 2).toUpperCase()}
        </AvatarPrimitive.Fallback>
      </AvatarPrimitive.Root>
      {showStatus && <StatusDot status={user.status} />}
    </div>
  );
}
