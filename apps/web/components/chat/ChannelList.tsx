"use client";

import { useState, type FormEvent } from "react";
import type { ChannelDTO } from "@chatty/shared";
import { useServersStore } from "@/store/servers";
import { useChatStore } from "@/store/chat";
import type { ConversationDTO } from "@/lib/types";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Volume2 } from "lucide-react";

function channelToConversation(c: ChannelDTO, serverId: string): ConversationDTO {
  return {
    id: c.conversationId!,
    type: "channel",
    name: c.name,
    serverId,
    participants: [],
    lastMessage: null,
    updatedAt: new Date().toISOString(),
  };
}

export function ChannelList({ serverId }: { serverId: string }) {
  const server = useServersStore((s) => s.servers.find((x) => x.id === serverId));
  const createChannel = useServersStore((s) => s.createChannel);
  const activeId = useChatStore((s) => s.activeConversationId);
  const selectConversation = useChatStore((s) => s.selectConversation);
  const registerConversation = useChatStore((s) => s.registerConversation);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  if (!server) return null;

  const textChannels = server.channels.filter((c) => c.type === "text");
  const voiceChannels = server.channels.filter((c) => c.type === "voice");

  function openChannel(c: ChannelDTO) {
    if (!c.conversationId) return;
    registerConversation(channelToConversation(c, serverId));
    void selectConversation(c.conversationId);
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await createChannel(serverId, name.trim().toLowerCase().replace(/\s+/g, "-"), "text");
      setName("");
      setCreating(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create channel");
    }
  }

  return (
    <div className="flex-1 overflow-y-auto p-2">
      <div className="flex items-center justify-between px-2 py-1">
        <h2 className="truncate text-sm font-bold uppercase tracking-wide text-zinc-400">
          {server.name}
        </h2>
        {server.isOwner && (
          <button
            onClick={() => setCreating((v) => !v)}
            className="rounded px-1.5 text-zinc-500 hover:bg-zinc-800 hover:text-white"
            title="Create channel"
          >
            +
          </button>
        )}
      </div>

      {creating && (
        <form onSubmit={onCreate} className="mx-2 mb-2 space-y-2 rounded-lg border border-zinc-800 bg-zinc-900 p-3">
          <Input
            autoFocus
            placeholder="channel-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="!py-1.5 text-xs"
          />
          {error && <p className="text-xs text-zinc-300">{error}</p>}
          <Button type="submit" className="w-full !py-1.5 text-xs" disabled={!name.trim()}>
            Create
          </Button>
        </form>
      )}

      <p className="px-2 pb-1 pt-3 text-xs font-semibold uppercase text-zinc-500">Text Channels</p>
      {textChannels.map((c) => (
        <button
          key={c.id}
          onClick={() => openChannel(c)}
          className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition ${
            c.conversationId === activeId
              ? "bg-zinc-800 text-white"
              : "text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200"
          }`}
        >
          <span className="text-zinc-500">#</span>
          <span className="truncate">{c.name}</span>
        </button>
      ))}

      {voiceChannels.length > 0 && (
        <>
          <p className="px-2 pb-1 pt-4 text-xs font-semibold uppercase text-zinc-500">Voice Channels</p>
          {voiceChannels.map((c) => (
            <div
              key={c.id}
              className="flex w-full cursor-not-allowed items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-zinc-600"
              title="Voice coming soon"
            >
              <Volume2 className="h-4 w-4 text-zinc-600" />
              <span className="truncate">{c.name}</span>
            </div>
          ))}
        </>
      )}

      <div className="mt-4 border-t border-zinc-800 px-2 pt-3">
        <p className="mb-2 text-xs text-zinc-500">
          {server.memberCount ?? server.members?.length ?? 0} members
        </p>
        {!server.isOwner && (
          <button
            onClick={() => {
              if (confirm(`Leave ${server.name}?`)) {
                void useServersStore.getState().leaveServer(serverId);
                void useChatStore.getState().selectConversation(null);
              }
            }}
            className="text-xs text-zinc-500 hover:text-zinc-200"
          >
            Leave server
          </button>
        )}
      </div>
    </div>
  );
}
