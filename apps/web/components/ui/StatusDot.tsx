import { cn } from "@/lib/utils";

const COLORS: Record<string, string> = {
  online: "bg-white",
  idle: "bg-zinc-400",
  dnd: "bg-zinc-600",
  offline: "bg-zinc-700",
};

export function StatusDot({
  status,
  className,
}: {
  status?: string | null;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[#0A0A0A]",
        COLORS[status ?? "offline"] ?? COLORS.offline,
        className
      )}
    />
  );
}
