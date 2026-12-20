/**
 * Socket.IO smoke test: creates two Supabase users (email/password), opens a DM
 * via REST, then verifies real-time message delivery, typing indicators,
 * reactions, read receipts, edit and delete between the two socket connections.
 *
 * Requires env vars:
 *   SUPABASE_URL, SUPABASE_ANON_KEY  (Supabase project)
 * Optional:
 *   SUPABASE_SECRET_KEY  — service/secret key; auto-confirms test users when
 *                         email confirmation is enabled on the project
 *   API_URL (default http://localhost:4000)
 *
 * Server must already be running (e.g. `npm run dev:memory --workspace=apps/server`).
 */
import { io } from "socket.io-client";

const API = process.env.API_URL ?? "http://localhost:4000";
const SUPABASE_URL = process.env.SUPABASE_URL;
const ANON_KEY = process.env.SUPABASE_ANON_KEY;
const SECRET_KEY = process.env.SUPABASE_SECRET_KEY;

if (!SUPABASE_URL || !ANON_KEY) {
  console.error("Set SUPABASE_URL and SUPABASE_ANON_KEY env vars to run this test.");
  process.exit(1);
}

const SUFFIX = Date.now().toString(36);
const users = {
  a: { username: `alice${SUFFIX}`, email: `alice${SUFFIX}@chatty.dev`, password: "password123!" },
  b: { username: `bob${SUFFIX}`, email: `bob${SUFFIX}@chatty.dev`, password: "password123!" },
};

let failures = 0;
function check(name, cond, extra = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failures++;
}

async function supabaseAuth(path, body) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: ANON_KEY },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

async function api(path, { method = "GET", body, token } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}/api${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

async function signUp(u) {
  if (SECRET_KEY) {
    // Admin API creates confirmed users without sending email (avoids signup rate limits)
    const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SECRET_KEY, Authorization: `Bearer ${SECRET_KEY}` },
      body: JSON.stringify({ email: u.email, password: u.password, email_confirm: true, user_metadata: { username: u.username } }),
    });
    if (!res.ok) throw new Error(`admin signup failed: ${res.status} ${await res.text()}`);
    return;
  }
  const r = await supabaseAuth("/signup", { email: u.email, password: u.password, data: { username: u.username } });
  if (r.status >= 400) throw new Error(`signup failed: ${JSON.stringify(r.json)}`);
  if (SECRET_KEY && r.json?.id) {
    const confirm = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${r.json.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", apikey: SECRET_KEY, Authorization: `Bearer ${SECRET_KEY}` },
      body: JSON.stringify({ email_confirm: true }),
    });
    if (!confirm.ok) throw new Error(`admin confirm failed: ${confirm.status}`);
  }
}

async function signIn(u) {
  const r = await supabaseAuth("/token?grant_type=password", { email: u.email, password: u.password });
  if (r.status !== 200) throw new Error(`login failed: ${JSON.stringify(r.json)}`);
  return r.json.access_token;
}

function connect(token) {
  return io(API, { auth: { token }, transports: ["websocket"], reconnection: false });
}

function once(socket, event, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), timeoutMs);
    socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

const emitAck = (socket, event, payload) =>
  new Promise((resolve) => {
    socket.timeout(5000).emit(event, payload, (err, res) => resolve(err ? { ok: false, error: String(err) } : res));
  });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- setup ---
await signUp(users.a);
await signUp(users.b);
const [tokenA, tokenB] = await Promise.all([signIn(users.a), signIn(users.b)]);
const sockA = connect(tokenA);
const sockB = connect(tokenB);
await Promise.all([once(sockA, "connect"), once(sockB, "connect")]);
check("both sockets connect with Supabase JWT auth", true);

// --- open DM ---
const meA = await api("/auth/me", { token: tokenA });
check("GET /auth/me provisions mongo user", meA.status === 200 && !!meA.json?.user?.id, JSON.stringify(meA.json));

const search = await api(`/users/search?q=${encodeURIComponent(users.b.username)}`, { token: tokenA });
const bobResult = search.json.users.find((u) => u.username === users.b.username);
check("user search returns relation", bobResult?.relation === "none", JSON.stringify(bobResult?.relation));
const bobMongoId = bobResult.id;

// --- friend request flow (required before DM) ---
const selfReq = await api(`/friends/request/${meA.json.user.id}`, { method: "POST", token: tokenA });
check("friend request to self rejected", selfReq.status === 400);

const dupCheck = await api(`/friends/request/${bobMongoId}`, { method: "POST", token: tokenA });
check("first friend request accepted", dupCheck.status === 201, JSON.stringify(dupCheck.json));
const dupReq = await api(`/friends/request/${bobMongoId}`, { method: "POST", token: tokenA });
check("duplicate friend request rejected", dupReq.status === 409);

const dmBeforeFriend = await api("/conversations/dm", { method: "POST", body: { userId: bobMongoId }, token: tokenA });
check("DM blocked before friendship", dmBeforeFriend.status === 403);

const incoming = await api("/friends/requests", { token: tokenB });
const requestId = incoming.json.requests[0]?.id;
check("recipient sees incoming request", !!requestId);
const accept = await api(`/friends/accept/${requestId}`, { method: "POST", token: tokenB });
check("friend request accepted", accept.status === 200);

const friendsA = await api("/friends", { token: tokenA });
check("friends list contains bob", friendsA.json.friends?.some((f) => f.user.id === bobMongoId));

// --- open DM ---
const dm = await api("/conversations/dm", { method: "POST", body: { userId: bobMongoId }, token: tokenA });
const convId = dm.json.conversation.id;
check("DM conversation created via REST", !!convId);

const [openA, openB] = await Promise.all([
  emitAck(sockA, "conversation:open", { conversationId: convId }),
  emitAck(sockB, "conversation:open", { conversationId: convId }),
]);
check("both join conversation room", openA.ok && openB.ok);
check(
  "presence snapshot via conversation:open",
  openA.online?.[bobMongoId]?.status === "online" && openB.online?.[meA.json.user.id]?.status === "online",
  JSON.stringify({ a: openA.online, b: openB.online })
);

// --- messaging ---
const msgPromise = once(sockB, "message:new");
const sendRes = await emitAck(sockA, "message:send", { conversationId: convId, content: "hello bob" });
const msgB = await msgPromise;
check("message:send ack ok", sendRes.ok === true);
check("bob receives message:new instantly", msgB.content === "hello bob" && msgB.senderId === meA.json.user.id);
check("message persisted fields", !!msgB.id && !!msgB.createdAt);

// --- edit ---
const editPromise = once(sockB, "message:updated");
await emitAck(sockA, "message:edit", { messageId: msgB.id, content: "hello bob (edited)" });
const edited = await editPromise;
check("edit broadcasts message:updated", edited.isEdited === true && edited.content.includes("edited"));

// --- typing ---
const typingPromise = once(sockB, "typing:update");
await emitAck(sockA, "typing:start", { conversationId: convId });
const typing = await typingPromise;
check("typing:start broadcasts typing:update", typing.isTyping === true && typing.userId === meA.json.user.id);
await emitAck(sockA, "typing:stop", { conversationId: convId });

// --- reaction ---
const reactPromise = once(sockB, "message:reaction");
await emitAck(sockA, "message:react", { messageId: msgB.id, emoji: "🔥" });
const reacted = await reactPromise;
check("reaction broadcast with counts", reacted.reactions?.[0]?.emoji === "🔥" && reacted.reactions[0].userIds.length === 1);

// --- read receipt ---
const readPromise = once(sockA, "message:read:update");
const meB = await api("/auth/me", { token: tokenB });
await emitAck(sockB, "message:read", { conversationId: convId, messageId: msgB.id });
const readEv = await readPromise;
check("read receipt broadcast to sender", readEv.userId === meB.json.user.id);

// --- unauthorized access ---
const badSend = await emitAck(sockB, "message:send", { conversationId: "000000000000000000000000", content: "x" });
check("invalid conversation rejected", badSend.ok === false);

// --- delete ---
const delPromise = once(sockB, "message:deleted");
await emitAck(sockA, "message:delete", { messageId: msgB.id });
const delEv = await delPromise;
check("delete broadcasts message:deleted", delEv.messageId === msgB.id);

// --- history via REST ---
const hist = await api(`/conversations/${convId}/messages`, { token: tokenA });
check("message history endpoint works", hist.status === 200 && Array.isArray(hist.json.messages));

const fakeConv = await api(`/conversations/000000000000000000000000/messages`, { token: tokenA });
check("nonexistent conversation 404", fakeConv.status === 404);

// --- block enforcement ---
const block = await api(`/users/block/${bobMongoId}`, { method: "POST", token: tokenA });
check("block user succeeds", block.status === 201);
const friendsAfterBlock = await api("/friends", { token: tokenA });
check("block removes friendship", !friendsAfterBlock.json.friends?.some((f) => f.user.id === bobMongoId));
const blockedSend = await emitAck(sockB, "message:send", { conversationId: convId, content: "still there?" });
check("blocked user cannot send DM", blockedSend.ok === false, JSON.stringify(blockedSend));
const unblock = await api(`/users/block/${bobMongoId}`, { method: "DELETE", token: tokenA });
check("unblock user succeeds", unblock.status === 200);

sockA.close();
sockB.close();
await sleep(300);
console.log(failures === 0 ? "\nAll checks passed." : `\n${failures} check(s) FAILED.`);
process.exit(failures === 0 ? 0 : 1);
