"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/store/auth";
import { useChatStore, bindChatSocketEvents } from "@/store/chat";
import { connectSocket } from "@/lib/socket";
import { getSupabase } from "@/lib/supabase";
import { ConversationList } from "@/components/chat/ConversationList";
import { ChatView } from "@/components/chat/ChatView";
import { NewMessageModal } from "@/components/chat/NewMessageModal";

export function DashboardClient() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const activeId = useChatStore((s) => s.activeConversationId);
  const socketConnected = useChatStore((s) => s.socketConnected);
  const [showNewMessage, setShowNewMessage] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      const s = await connectSocket(bindChatSocketEvents);
      if (cancelled) return;
      void useChatStore.getState().loadConversations();
      const reload = () => void useChatStore.getState().loadConversations();
      s.on("connect", reload);
    };
    void boot();

    // Supabase rotates access tokens ~hourly; reconnect the socket with the fresh token
    const { data: sub } = getSupabase().auth.onAuthStateChange((event) => {
      if (event === "TOKEN_REFRESHED" && !cancelled) {
        void connectSocket(bindChatSocketEvents).then(() =>
          useChatStore.getState().loadConversations()
        );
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
    <div className="flex h-screen">
      {/* Sidebar */}
      <aside className="flex w-72 flex-col border-r border-zinc-800 bg-zinc-900">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <span className="text-lg font-bold text-white">Chatty</span>
          <span
            className={`h-2.5 w-2.5 rounded-full ${socketConnected ? "bg-green-500" : "bg-zinc-600"}`}
            title={socketConnected ? "Connected" : "Disconnected"}
          />
        </div>

        <div className="p-3">
          <button
            onClick={() => setShowNewMessage(true)}
            className="w-full rounded-lg bg-brand-500 px-3 py-2 text-sm font-medium text-white hover:bg-brand-600"
          >
            + New Message
          </button>
        </div>

        <ConversationList />

        <div className="border-t border-zinc-800 p-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-600 text-sm font-bold">
              {user?.username.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white">{user?.username}</p>
              <p className="text-xs text-green-400">online</p>
            </div>
            <button
              onClick={onLogout}
              className="rounded-md px-2 py-1 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-white"
            >
              Log out
            </button>
          </div>
        </div>
      </aside>

      {/* Main */}
      <main className="flex flex-1 flex-col">
        {activeId ? <ChatView /> : <EmptyState />}
      </main>

      {showNewMessage && <NewMessageModal onClose={() => setShowNewMessage(false)} />}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-1 items-center justify-center text-zinc-500">
      <div className="text-center">
        <p className="text-4xl">👋</p>
        <p className="mt-2 text-lg">Select a conversation or start a new one</p>
      </div>
    </div>
  );
}
