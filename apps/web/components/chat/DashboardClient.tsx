"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth";
import { useChatStore, bindChatSocketEvents } from "@/store/chat";
import { useFriendsStore, bindFriendsSocketEvents } from "@/store/friends";
import { bindCallSocketEvents } from "@/store/call";
import { useServersStore } from "@/store/servers";
import { connectSocket } from "@/lib/socket";
import { getSupabase } from "@/lib/supabase";
import { ServerRail } from "@/components/chat/ServerRail";
import { ConversationList } from "@/components/chat/ConversationList";
import { ChannelList } from "@/components/chat/ChannelList";
import { ChatView } from "@/components/chat/ChatView";
import { NewMessageModal } from "@/components/chat/NewMessageModal";
import { FriendsPanel } from "@/components/chat/FriendsPanel";
import { CallOverlay } from "@/components/chat/CallOverlay";
import { SettingsModal } from "@/components/chat/SettingsModal";
import { Avatar } from "@/components/ui/Avatar";
import { Settings, LogOut } from "lucide-react";
import { TooltipProvider } from "@/components/ui/tooltip";

export function DashboardClient() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const activeId = useChatStore((s) => s.activeConversationId);
  const activeServerId = useServersStore((s) => s.activeServerId);
  const socketConnected = useChatStore((s) => s.socketConnected);
  const [showNewMessage, setShowNewMessage] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [dmTab, setDmTab] = useState<"messages" | "friends">("messages");
  const incomingCount = useFriendsStore((s) => s.incoming.length);

  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      const s = await connectSocket((sock) => {
        bindChatSocketEvents(sock);
        bindFriendsSocketEvents(sock);
        bindCallSocketEvents(sock);
      });
      if (cancelled) return;
      void useChatStore.getState().loadConversations();
      void useServersStore.getState().loadServers();
      void useFriendsStore.getState().loadAll();
      const reload = () => {
        void useChatStore.getState().loadConversations();
        void useServersStore.getState().loadServers();
        void useFriendsStore.getState().loadAll();
      };
      s.on("connect", reload);
    };
    void boot();

    // Supabase rotates access tokens ~hourly; reconnect the socket with the fresh token
    const { data: sub } = getSupabase().auth.onAuthStateChange((event) => {
      if (event === "TOKEN_REFRESHED" && !cancelled) {
        void connectSocket((sock) => {
          bindChatSocketEvents(sock);
          bindFriendsSocketEvents(sock);
          bindCallSocketEvents(sock);
        }).then(() => {
          void useChatStore.getState().loadConversations();
          void useServersStore.getState().loadServers();
          void useFriendsStore.getState().loadAll();
        });
      }
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  async function onLogout() {
    await logout();
    router.replace("/login");
  }

  return (
    <TooltipProvider delayDuration={300}>
    <div className="flex h-screen flex-col md:flex-row">
      <ServerRail />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col md:flex-row">
      {/* Channel / DM panel — full-screen on mobile, sidebar on desktop.
          Hidden on mobile while a conversation is open. */}
      <aside
        className={`flex w-full flex-1 flex-col border-r border-line bg-surface-2 md:w-60 md:flex-none ${
          activeId ? "max-md:hidden" : ""
        }`}
      >
        {activeServerId ? (
          <ChannelList serverId={activeServerId} />
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
              <div className="flex gap-4">
                <button
                  onClick={() => setDmTab("messages")}
                  className={`text-sm font-bold transition ${dmTab === "messages" ? "text-white" : "text-zinc-500 hover:text-zinc-300"}`}
                >
                  Messages
                </button>
                <button
                  onClick={() => setDmTab("friends")}
                  className={`flex items-center gap-1.5 text-sm font-bold transition ${dmTab === "friends" ? "text-white" : "text-zinc-500 hover:text-zinc-300"}`}
                >
                  Friends
                  {incomingCount > 0 && (
                    <span className="rounded-full bg-white px-1.5 py-0.5 text-[10px] font-bold text-black">
                      {incomingCount}
                    </span>
                  )}
                </button>
              </div>
              <span
                className={`h-2.5 w-2.5 rounded-full ${socketConnected ? "bg-white" : "bg-zinc-600"}`}
                title={socketConnected ? "Connected" : "Disconnected"}
              />
            </div>
            {dmTab === "messages" ? (
              <>
                <div className="p-3">
                  <button
                    onClick={() => setShowNewMessage(true)}
                    className="w-full rounded-lg bg-white px-3 py-2 text-sm font-medium text-black hover:bg-zinc-200"
                  >
                    + New Message
                  </button>
                </div>
                <ConversationList />
              </>
            ) : (
              <FriendsPanel />
            )}
          </>
        )}

        <div className="border-t border-line p-3">
          <div className="flex items-center gap-3">
            <Avatar user={user ?? { username: "?", status: "offline" }} size="sm" showStatus={false} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white">{user?.username}</p>
              <p className="text-xs capitalize text-zinc-400">{user?.status ?? "offline"}</p>
            </div>
            <button
              onClick={() => setShowSettings(true)}
              className="rounded-md px-2 py-1 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-white"
              title="Settings"
            >
              <Settings className="h-4 w-4" />
            </button>
            <button
              onClick={onLogout}
              className="rounded-md px-2 py-1 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-white"
            >
              <span className="flex items-center gap-1"><LogOut className="h-3.5 w-3.5" />Log out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main — hidden on mobile until a conversation is selected */}
      <main className={`min-h-0 min-w-0 flex-1 flex-col ${activeId ? "flex" : "max-md:hidden md:flex"}`}>
        {activeId ? <ChatView /> : <EmptyState />}
      </main>
      </div>

      {showNewMessage && <NewMessageModal onClose={() => setShowNewMessage(false)} />}
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} onLogout={onLogout} />}
      <CallOverlay />
    </div>
    </TooltipProvider>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-1 items-center justify-center text-zinc-500">
      <div className="text-center">
        <p className="text-4xl">👋</p>
        <p className="mt-2 text-lg">Select a conversation or channel</p>
      </div>
    </div>
  );
}
