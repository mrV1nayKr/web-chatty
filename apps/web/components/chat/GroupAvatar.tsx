import { SERVER_URL } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Users } from "lucide-react";

export function GroupAvatar({
  name,
  avatar,
  size = "md",
  className,
}: {
  name?: string | null;
  avatar?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const dims = {
    sm: "h-8 w-8 text-xs",
    md: "h-10 w-10 text-sm",
    lg: "h-12 w-12 text-base",
    xl: "h-20 w-20 text-2xl",
  }[size];
  const label = (name ?? "G").slice(0, 2).toUpperCase();
  return (
    <div className={cn("relative flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-zinc-700 font-bold text-white", dims, className)}>
      {avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`${SERVER_URL}${avatar}`} alt={name ?? "Group"} className="h-full w-full object-cover" />
      ) : (
        <span className="flex items-center gap-0.5">
          <Users className="h-1/2 w-1/2 opacity-60" />
          {label}
        </span>
      )}
    </div>
  );
}
