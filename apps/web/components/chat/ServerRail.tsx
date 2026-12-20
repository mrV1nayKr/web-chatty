"use client";

import { useState } from "react";
import { useServersStore } from "@/store/servers";
import { CreateServerModal } from "@/components/chat/CreateServerModal";
import { JoinServerModal } from "@/components/chat/JoinServerModal";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { MessageCircle, Plus, Compass } from "lucide-react";
import { cn } from "@/lib/utils";

function RailButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          onClick={onClick}
          className={cn(
            "flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl transition",
            active
              ? "bg-white text-black"
              : "bg-zinc-800 text-zinc-300 hover:bg-zinc-600 hover:text-white"
          )}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

export function ServerRail() {
  const servers = useServersStore((s) => s.servers);
  const activeServerId = useServersStore((s) => s.activeServerId);
  const selectServer = useServersStore((s) => s.selectServer);
  const [showCreate, setShowCreate] = useState(false);
  const [showJoin, setShowJoin] = useState(false);

  return (
    <nav className="flex w-full flex-row items-center gap-2 overflow-x-auto border-b border-line bg-surface-0 px-3 py-2 md:h-full md:w-16 md:flex-col md:overflow-y-auto md:overflow-x-hidden md:border-b-0 md:border-r md:px-0 md:py-3">
      {/* Home / DMs */}
      <RailButton label="Direct Messages" active={activeServerId === null} onClick={() => selectServer(null)}>
        <MessageCircle className="h-6 w-6" />
      </RailButton>

      <div className="h-8 w-px shrink-0 bg-line md:h-px md:w-8" />

      {servers.map((s) => (
        <RailButton
          key={s.id}
          label={s.name}
          active={activeServerId === s.id}
          onClick={() => selectServer(s.id)}
        >
          <span className="text-sm font-bold">{s.name.slice(0, 2).toUpperCase()}</span>
        </RailButton>
      ))}

      <RailButton label="Create Server" onClick={() => setShowCreate(true)}>
        <Plus className="h-6 w-6" />
      </RailButton>
      <RailButton label="Join Server" onClick={() => setShowJoin(true)}>
        <Compass className="h-6 w-6" />
      </RailButton>

      {showCreate && <CreateServerModal onClose={() => setShowCreate(false)} />}
      {showJoin && <JoinServerModal onClose={() => setShowJoin(false)} />}
    </nav>
  );
}
