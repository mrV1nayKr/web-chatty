"use client";

import { useEffect, useRef, useState } from "react";
import type { FriendDTO, FriendRequestDTO, PublicUser, UserSearchResult } from "@chatty/shared";
import { useFriendsStore } from "@/store/friends";
import { useChatStore } from "@/store/chat";
import { api } from "@/lib/api";
import { Input } from "@/components/ui/Input";
import { Avatar } from "@/components/ui/Avatar";
import { UserX } from "lucide-react";

type Tab = "all" | "pending" | "sent" | "blocked" | "add";

const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "Friends" },
  { id: "pending", label: "Pending" },
  { id: "sent", label: "Sent" },
  { id: "blocked", label: "Blocked" },
  { id: "add", label: "Add Friend" },
];


export function FriendsPanel() {
  const [tab, setTab] = useState<Tab>("all");
  const incoming = useFriendsStore((s) => s.incoming);
  const loaded = useFriendsStore((s) => s.loaded);

  useEffect(() => {
    if (!loaded) void useFriendsStore.getState().loadAll();
  }, [loaded]);

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="flex gap-1 overflow-x-auto border-b border-zinc-800 px-3 pt-2 [scrollbar-width:none]">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`relative shrink-0 whitespace-nowrap px-3 py-2 text-sm font-medium transition ${
              tab === t.id ? "text-white" : "text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {t.label}
            {t.id === "pending" && incoming.length > 0 && (
              <span className="ml-1.5 rounded-full bg-white px-1.5 py-0.5 text-[10px] font-bold text-black">
                {incoming.length}
              </span>
            )}
            {tab === t.id && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded bg-white" />}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === "all" && <FriendsTab />}
        {tab === "pending" && <RequestsTab kind="incoming" />}
        {tab === "sent" && <RequestsTab kind="outgoing" />}
        {tab === "blocked" && <BlockedTab />}
        {tab === "add" && <AddFriendTab />}
      </div>
    </div>
  );
}

function useLiveStatus(user: PublicUser): string | undefined {
  const presence = useChatStore((s) => s.presence[user.id]);
  return presence?.status ?? user.status;
}

function FriendRow({ friend }: { friend: FriendDTO }) {
  const removeFriend = useFriendsStore((s) => s.removeFriend);
  const blockUser = useFriendsStore((s) => s.blockUser);
  const openDmWith = useChatStore((s) => s.openDmWith);
  const selectConversation = useChatStore((s) => s.selectConversation);
  const [confirming, setConfirming] = useState<"remove" | "block" | null>(null);
  const status = useLiveStatus(friend.user);

  async function message() {
    const convo = await openDmWith(friend.user.id);
    void selectConversation(convo.id);
  }

  return (
    <div className="flex items-center gap-3 px-4 py-3 hover:bg-zinc-800/60">
      <Avatar user={{ ...friend.user, status: status as PublicUser["status"] }} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-white">{friend.user.username}</p>
        <p className="text-xs text-zinc-500">{status ?? "offline"}</p>
      </div>
      {confirming ? (
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              void (confirming === "remove" ? removeFriend(friend.user.id) : blockUser(friend.user.id));
              setConfirming(null);
            }}
            className="rounded bg-zinc-100 px-2 py-1 text-xs font-medium text-black hover:bg-white"
          >
            Confirm
          </button>
          <button
            onClick={() => setConfirming(null)}
            className="rounded bg-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-600"
          >
            Cancel
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-1">
          <button
            onClick={() => void message()}
            className="rounded-md bg-white px-3 py-1.5 text-xs font-medium text-black hover:bg-zinc-200"
          >
            Message
          </button>
          <button
            onClick={() => setConfirming("remove")}
            title="Remove friend"
            className="rounded-md px-2 py-1.5 text-xs text-zinc-400 hover:bg-zinc-700 hover:text-white"
          >
            ✕
          </button>
          <button
            onClick={() => setConfirming("block")}
            title="Block user"
            className="rounded-md px-2 py-1.5 text-xs text-zinc-400 hover:bg-zinc-700 hover:text-white"
          >
            <UserX className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

function FriendsTab() {
  const friends = useFriendsStore((s) => s.friends);
  const presence = useChatStore((s) => s.presence);
  const [query, setQuery] = useState("");
  const filtered = friends.filter((f) => f.user.username.toLowerCase().includes(query.toLowerCase()));
  const statusOf = (f: FriendDTO) => presence[f.user.id]?.status ?? f.user.status;
  const online = filtered.filter((f) => statusOf(f) === "online");
  const offline = filtered.filter((f) => statusOf(f) !== "online");

  return (
    <div>
      <div className="p-3">
        <Input placeholder="Search friends…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {filtered.length === 0 && (
        <p className="px-4 py-6 text-sm text-zinc-500">
          {friends.length === 0 ? "No friends yet — find people in the Add Friend tab." : "No friends match your search."}
        </p>
      )}
      {online.length > 0 && (
        <>
          <p className="px-4 pb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">Online — {online.length}</p>
          {online.map((f) => (
            <FriendRow key={f.id} friend={f} />
          ))}
        </>
      )}
      {offline.length > 0 && (
        <>
          <p className="px-4 pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-zinc-500">Offline — {offline.length}</p>
          {offline.map((f) => (
            <FriendRow key={f.id} friend={f} />
          ))}
        </>
      )}
    </div>
  );
}

function RequestRow({ request, kind }: { request: FriendRequestDTO; kind: "incoming" | "outgoing" }) {
  const acceptRequest = useFriendsStore((s) => s.acceptRequest);
  const rejectRequest = useFriendsStore((s) => s.rejectRequest);
  const cancelRequest = useFriendsStore((s) => s.cancelRequest);
  const other = kind === "incoming" ? request.requester : request.addressee;
  const status = useLiveStatus(other);

  return (
    <div className="flex items-center gap-3 px-4 py-3 hover:bg-zinc-800/60">
      <Avatar user={{ ...other, status: status as PublicUser["status"] }} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-white">{other.username}</p>
        <p className="text-xs text-zinc-500">{status ?? "offline"}</p>
      </div>
      {kind === "incoming" ? (
        <div className="flex gap-1">
          <button
            onClick={() => void acceptRequest(request.id)}
            className="rounded-md bg-white px-3 py-1.5 text-xs font-medium text-black hover:bg-zinc-200"
          >
            Accept
          </button>
          <button
            onClick={() => void rejectRequest(request.id)}
            className="rounded-md bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700 border border-line"
          >
            Reject
          </button>
        </div>
      ) : (
        <button
          onClick={() => void cancelRequest(request.id)}
          className="rounded-md bg-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-600"
        >
          Cancel
        </button>
      )}
    </div>
  );
}

function RequestsTab({ kind }: { kind: "incoming" | "outgoing" }) {
  const incoming = useFriendsStore((s) => s.incoming);
  const outgoing = useFriendsStore((s) => s.outgoing);
  const list = kind === "incoming" ? incoming : outgoing;
  return (
    <div>
      {list.length === 0 ? (
        <p className="px-4 py-6 text-sm text-zinc-500">
          {kind === "incoming" ? "No pending friend requests." : "No sent friend requests."}
        </p>
      ) : (
        list.map((r) => <RequestRow key={r.id} request={r} kind={kind} />)
      )}
    </div>
  );
}

function BlockedTab() {
  const blocked = useFriendsStore((s) => s.blocked);
  const unblockUser = useFriendsStore((s) => s.unblockUser);
  return (
    <div>
      {blocked.length === 0 ? (
        <p className="px-4 py-6 text-sm text-zinc-500">You haven&apos;t blocked anyone.</p>
      ) : (
        blocked.map((b) => (
          <div key={b.id} className="flex items-center gap-3 px-4 py-3 hover:bg-zinc-800/60">
            <Avatar user={b.user} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white">{b.user.username}</p>
            </div>
            <button
              onClick={() => void unblockUser(b.user.id)}
              className="rounded-md bg-zinc-700 px-3 py-1.5 text-xs text-zinc-300 hover:bg-zinc-600"
            >
              Unblock
            </button>
          </div>
        ))
      )}
    </div>
  );
}

function RelationBadge({ relation }: { relation: UserSearchResult["relation"] }) {
  const labels: Record<string, string> = {
    friend: "Friends",
    pending_outgoing: "Request sent",
    pending_incoming: "Wants to add you",
    blocked: "Blocked",
    blocked_by: "Blocked you",
  };
  const label = labels[relation];
  if (!label) return null;
  return <span className="text-xs text-zinc-500">{label}</span>;
}

function InviteFriendBox() {
  const [link, setLink] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState<"link" | "code" | null>(null);
  const [loading, setLoading] = useState(false);

  async function getInvite(): Promise<{ code: string; link: string } | null> {
    if (code && link) return { code, link };
    setLoading(true);
    try {
      const { data } = await api.get<{ code: string }>("/users/invite");
      const url = `${window.location.origin}/invite/${data.code}`;
      setCode(data.code);
      setLink(url);
      return { code: data.code, link: url };
    } finally {
      setLoading(false);
    }
  }

  async function copy(kind: "link" | "code") {
    const inv = await getInvite();
    if (!inv) return;
    await navigator.clipboard.writeText(kind === "link" ? inv.link : inv.code);
    setCopied(kind);
    setTimeout(() => setCopied(null), 2000);
  }

  return (
    <div className="mx-3 mt-3 rounded-lg border border-zinc-800 bg-zinc-800/50 p-3">
      <p className="text-sm font-medium text-white">Invite a friend</p>
      <p className="mt-0.5 text-xs text-zinc-500">Share your invite link or code — friends can add you with one click.</p>
      {code && (
        <div className="mt-2 flex items-center justify-between rounded-md bg-zinc-900 px-3 py-2">
          <span className="font-mono text-sm font-bold tracking-widest text-white">{code}</span>
          <button
            onClick={() => void copy("code")}
            className="text-xs text-zinc-400 hover:text-white"
          >
            {copied === "code" ? "Copied!" : "Copy"}
          </button>
        </div>
      )}
      <div className="mt-2 flex gap-2">
        <button
          onClick={() => void copy("link")}
          disabled={loading}
          className="flex-1 rounded-md bg-white px-3 py-1.5 text-xs font-medium text-black hover:bg-zinc-200 disabled:opacity-50"
        >
          {copied === "link" ? "Copied!" : loading ? "Loading…" : "Copy invite link"}
        </button>
      </div>
      {link && <p className="mt-2 truncate text-[11px] text-zinc-500">{link}</p>}
    </div>
  );
}

function AddFriendTab() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const searchUsers = useChatStore((s) => s.searchUsers);
  const sendRequest = useFriendsStore((s) => s.sendRequest);
  const acceptRequest = useFriendsStore((s) => s.acceptRequest);
  const incoming = useFriendsStore((s) => s.incoming);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [sentIds, setSentIds] = useState<Set<string>>(new Set());
  const [codeInput, setCodeInput] = useState("");
  const [redeemResult, setRedeemResult] = useState<UserSearchResult | null>(null);
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [redeeming, setRedeeming] = useState(false);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!query.trim()) {
      setResults([]);
      return;
    }
    timer.current = setTimeout(async () => {
      setSearching(true);
      try {
        setResults(await searchUsers(query.trim()));
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [query, searchUsers]);

  async function redeemCode() {
    const code = codeInput.trim();
    if (!code) return;
    setRedeeming(true);
    setRedeemError(null);
    setRedeemResult(null);
    try {
      const { data } = await api.get<{ user: UserSearchResult }>(`/users/invite/${encodeURIComponent(code)}`);
      setRedeemResult(data.user);
    } catch {
      setRedeemError("Invalid invite code.");
    } finally {
      setRedeeming(false);
    }
  }

  async function add(user: UserSearchResult) {
    if (user.relation === "pending_incoming") {
      const req = incoming.find((r) => r.requester.id === user.id);
      if (req) await acceptRequest(req.id);
      return;
    }
    await sendRequest(user.id);
    setSentIds((s) => new Set(s).add(user.id));
    setResults((rs) => rs.map((r) => (r.id === user.id ? { ...r, relation: "pending_outgoing" as const } : r)));
  }

  return (
    <div>
      <InviteFriendBox />
      <div className="p-3">
        <Input
          autoFocus
          placeholder="Search by username…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="px-4 pb-2 text-xs text-zinc-500">You can add people by their username.</div>
      <div className="px-4 pb-3">
        <div className="flex gap-2">
          <Input
            placeholder="Have an invite code?"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void redeemCode()}
          />
          <button
            onClick={() => void redeemCode()}
            disabled={redeeming || !codeInput.trim()}
            className="shrink-0 rounded-md bg-zinc-700 px-3 py-2 text-xs font-medium text-white hover:bg-zinc-600 disabled:opacity-50"
          >
            {redeeming ? "…" : "Redeem"}
          </button>
        </div>
        {redeemError && <p className="mt-1 text-xs text-zinc-300">{redeemError}</p>}
        {redeemResult && (
          <div className="mt-2 flex items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-800/50 px-3 py-2">
            <Avatar user={redeemResult} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white">{redeemResult.username}</p>
              <RelationBadge relation={redeemResult.relation} />
            </div>
            {redeemResult.relation === "friend" ? (
              <span className="text-xs font-medium text-zinc-300">Friends</span>
            ) : redeemResult.relation === "none" || redeemResult.relation === "pending_incoming" ? (
              <button
                onClick={() => {
                  void add(redeemResult);
                  setRedeemResult(null);
                  setCodeInput("");
                }}
                className={`rounded-md px-3 py-1.5 text-xs font-medium text-white ${
                  redeemResult.relation === "pending_incoming" ? "bg-white hover:bg-zinc-200" : "bg-white hover:bg-zinc-200"
                }`}
              >
                {redeemResult.relation === "pending_incoming" ? "Accept" : "Add Friend"}
              </button>
            ) : redeemResult.relation === "pending_outgoing" ? (
              <span className="rounded-md bg-zinc-700 px-3 py-1.5 text-xs text-zinc-400">Sent</span>
            ) : (
              <span className="text-xs text-zinc-500">Unavailable</span>
            )}
          </div>
        )}
      </div>
      {searching && <p className="px-4 py-2 text-sm text-zinc-500">Searching…</p>}
      {!searching && query && results.length === 0 && (
        <p className="px-4 py-2 text-sm text-zinc-500">No users found.</p>
      )}
      {results.map((u) => {
        const relation = sentIds.has(u.id) ? "pending_outgoing" : u.relation;
        const actionable = relation === "none" || relation === "pending_incoming";
        return (
          <div key={u.id} className="flex items-center gap-3 px-4 py-3 hover:bg-zinc-800/60">
            <Avatar user={u} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white">{u.username}</p>
              <RelationBadge relation={relation} />
            </div>
            {relation === "friend" ? (
              <span className="text-xs font-medium text-zinc-300">Friends</span>
            ) : actionable ? (
              <button
                onClick={() => void add(u)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium text-white ${
                  relation === "pending_incoming" ? "bg-white hover:bg-zinc-200" : "bg-white hover:bg-zinc-200"
                }`}
              >
                {relation === "pending_incoming" ? "Accept" : "Add Friend"}
              </button>
            ) : relation === "pending_outgoing" ? (
              <span className="rounded-md bg-zinc-700 px-3 py-1.5 text-xs text-zinc-400">Sent</span>
            ) : (
              <span className="rounded-md bg-zinc-800 px-3 py-1.5 text-xs text-zinc-500">—</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
