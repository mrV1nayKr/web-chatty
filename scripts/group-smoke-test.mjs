/**
 * Group chat REST smoke test: creates three users (owner, member, outsider),
 * exercises /api/groups creation, permissions, membership, admin/ownership,
 * leave/remove flows, and verifies non-members are locked out.
 *
 * Requires env vars:
 *   SUPABASE_URL, SUPABASE_ANON_KEY  (Supabase project)
 *   SUPABASE_SECRET_KEY              — service key for confirmed test users
 *   API_URL (default http://localhost:4000)
 */
import { io } from "socket.io-client";

const API = process.env.API_URL ?? "http://localhost:4000";
const SUPABASE_URL = process.env.SUPABASE_URL;
const ANON_KEY = process.env.SUPABASE_ANON_KEY;
const SECRET_KEY = process.env.SUPABASE_SECRET_KEY;

if (!SUPABASE_URL || !ANON_KEY || !SECRET_KEY) {
  console.error("Set SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SECRET_KEY to run this test.");
  process.exit(1);
}

const SUFFIX = Date.now().toString(36);
const users = {
  owner: { username: `gowner${SUFFIX}`, email: `gowner${SUFFIX}@chatty.dev`, password: "password123!" },
  member: { username: `gmember${SUFFIX}`, email: `gmember${SUFFIX}@chatty.dev`, password: "password123!" },
  outsider: { username: `goutsider${SUFFIX}`, email: `goutsider${SUFFIX}@chatty.dev`, password: "password123!" },
};

let failures = 0;
function check(name, cond, extra = "") {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? ` — ${extra}` : ""}`);
  if (!cond) failures++;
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
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SECRET_KEY, Authorization: `Bearer ${SECRET_KEY}` },
    body: JSON.stringify({ email: u.email, password: u.password, email_confirm: true, user_metadata: { username: u.username } }),
  });
  if (!res.ok) throw new Error(`admin signup failed: ${res.status} ${await res.text()}`);
}

async function signIn(u) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: ANON_KEY },
    body: JSON.stringify({ email: u.email, password: u.password }),
  });
  const json = await res.json().catch(() => null);
  if (res.status !== 200) throw new Error(`login failed: ${JSON.stringify(json)}`);
  return json.access_token;
}

// --- setup ---
for (const u of Object.values(users)) await signUp(u);
const [tokO, tokM, tokX] = await Promise.all([
  signIn(users.owner),
  signIn(users.member),
  signIn(users.outsider),
]);

const meO = (await api("/auth/me", { token: tokO })).json.user;
const meM = (await api("/auth/me", { token: tokM })).json.user;
const meX = (await api("/auth/me", { token: tokX })).json.user;

// friendships: owner <-> member, owner <-> outsider (so outsider can be added later);
// member and outsider are NOT friends (tests non-friend add rejection)
for (const [from, to] of [[tokO, meM.id], [tokM, meO.id], [tokO, meX.id], [tokX, meO.id]]) {
  await api(`/friends/request/${to}`, { method: "POST", token: from });
}
// accept all pending requests both ways
for (const [from, to] of [[tokO, meM.id], [tokO, meX.id]]) {
  const { json } = await api("/friends/requests", { token: from });
  for (const r of json.requests ?? []) await api(`/friends/accept/${r.id}`, { method: "POST", token: from });
}
for (const [from, to] of [[tokM, meO.id], [tokX, meO.id]]) {
  const { json } = await api("/friends/requests", { token: from });
  for (const r of json.requests ?? []) await api(`/friends/accept/${r.id}`, { method: "POST", token: from });
}

// --- 1. create group ---
const emptyGroup = await api("/groups", { method: "POST", body: { name: "Empty", memberIds: [] }, token: tokO });
check("create group with no members rejected", emptyGroup.status === 400);

const nonFriend = await api("/groups", { method: "POST", body: { name: "Bad", memberIds: [meM.id, "000000000000000000000000"] }, token: tokX });
check("create group with invalid member rejected", nonFriend.status >= 400);

const created = await api("/groups", { method: "POST", body: { name: "Test Group", memberIds: [meM.id] }, token: tokO });
check("create group with friend succeeds", created.status === 201 && created.json.conversation.type === "group", JSON.stringify(created.json).slice(0, 200));
const gid = created.json.conversation.id;
check("group has owner + name", created.json.conversation.ownerId === meO.id && created.json.conversation.name === "Test Group");
check("memberCount is 2", created.json.conversation.memberCount === 2);

// --- 2. non-member access denied ---
const xGet = await api(`/groups/${gid}`, { token: tokX });
check("non-member GET group denied", xGet.status === 403);
const xMsg = await api(`/conversations/${gid}/messages`, { token: tokX });
check("non-member message history denied", xMsg.status === 403);
const xList = await api("/conversations", { token: tokX });
check("group absent from non-member conversation list", !(xList.json.conversations ?? []).some((c) => c.id === gid));

// --- 3. messaging inside group ---
const msg = await api(`/messages/${gid}`, {
  method: "POST",
  body: { content: "hello group" },
  token: tokM,
});
check("member can send group message", msg.status === 201 || msg.status === 200, `status=${msg.status}`);
const history = await api(`/conversations/${gid}/messages`, { token: tokO });
check("owner sees member's message in history", (history.json.messages ?? []).some((m) => m.content === "hello group"));

// --- 4. permissions ---
const bobAdd = await api(`/groups/${gid}/members`, { method: "POST", body: { userIds: [meX.id] }, token: tokM });
check("regular member cannot add members", bobAdd.status === 403);
const bobUpdate = await api(`/groups/${gid}`, { method: "PATCH", body: { name: "Hacked" }, token: tokM });
check("regular member cannot rename group", bobUpdate.status === 403);
const bobAdmin = await api(`/groups/${gid}/admins/${meX.id}`, { method: "POST", body: { isAdmin: true }, token: tokM });
check("regular member cannot manage admins", bobAdmin.status === 403);

// --- 5. owner adds outsider (they are friends) ---
const addX = await api(`/groups/${gid}/members`, { method: "POST", body: { userIds: [meX.id] }, token: tokO });
check("owner can add friend to group", addX.status === 200 && addX.json.conversation.memberCount === 3);
const xGet2 = await api(`/groups/${gid}`, { token: tokX });
check("new member can now read group", xGet2.status === 200);

// --- 6. admin flow ---
const makeAdmin = await api(`/groups/${gid}/admins/${meM.id}`, { method: "POST", body: { isAdmin: true }, token: tokO });
check("owner can promote member to admin", makeAdmin.status === 200);
const adminRename = await api(`/groups/${gid}`, { method: "PATCH", body: { name: "Renamed" }, token: tokM });
check("admin can update group name", adminRename.status === 200 && adminRename.json.conversation.name === "Renamed");
const adminKickOwner = await api(`/groups/${gid}/members/${meO.id}`, { method: "DELETE", token: tokM });
check("admin cannot remove owner", adminKickOwner.status === 403);
const adminKickMember = await api(`/groups/${gid}/members/${meX.id}`, { method: "DELETE", token: tokM });
check("admin can remove regular member", adminKickMember.status === 200);

// --- 7. transfer ownership ---
const transfer = await api(`/groups/${gid}/transfer`, { method: "POST", body: { userId: meM.id }, token: tokO });
check("owner can transfer ownership", transfer.status === 200 && transfer.json.conversation.ownerId === meM.id);
const exOwnerAdmin = await api(`/groups/${gid}/admins/${meO.id}`, { method: "POST", body: { isAdmin: true }, token: tokM });
check("new owner manages admins", exOwnerAdmin.status === 200);
const oldOwnerTransfer = await api(`/groups/${gid}/transfer`, { method: "POST", body: { userId: meX.id }, token: tokO });
check("ex-owner cannot transfer", oldOwnerTransfer.status === 403);

// --- 8. removal (meX was removed by admin above; verify lockout, then owner re-adds + removes) ---
const xGet3 = await api(`/groups/${gid}`, { token: tokX });
check("removed member loses access", xGet3.status === 403);
const xMsg2 = await api(`/conversations/${gid}/messages`, { token: tokX });
check("removed member cannot read history", xMsg2.status === 403);
const xConvos = await api("/conversations", { token: tokX });
check("group gone from removed member's list", !(xConvos.json.conversations ?? []).some((c) => c.id === gid));

// --- 9. leave ---
const leave = await api(`/groups/${gid}/leave`, { method: "POST", token: tokO });
check("member can leave group", leave.status === 200);
const oConvos = await api("/conversations", { token: tokO });
check("leaver's conversation list updated", !(oConvos.json.conversations ?? []).some((c) => c.id === gid));

// owner (now member) leaves -> group still exists with 1 member (bob is owner)
const bobLeave = await api(`/groups/${gid}/leave`, { method: "POST", token: tokM });
check("last member leaving deletes group", bobLeave.status === 200);
const gone = await api(`/groups/${gid}`, { token: tokM });
check("group deleted after last member leaves", gone.status === 404);

// --- 10. socket push check: member_added event reaches added user ---
const sockX = io(API, { auth: { token: tokX }, transports: ["websocket"], reconnection: false });
await new Promise((res, rej) => { sockX.once("connect", res); sockX.once("connect_error", rej); setTimeout(() => rej(new Error("connect timeout")), 5000); });
// recreate group quickly for push test (outsider is friends with owner, not member)
const g2 = await api("/groups", { method: "POST", body: { name: "Push Test", memberIds: [meM.id] }, token: tokO });
const gid2 = g2.json.conversation.id;
const addedP = new Promise((res) => sockX.once("group:member:added", res));
const convUpdatedP = new Promise((res) => sockX.once("conversation:updated", res));
await api(`/groups/${gid2}/members`, { method: "POST", body: { userIds: [meX.id] }, token: tokO });
const [addedEv, updatedEv] = await Promise.all([addedP, convUpdatedP]);
check("socket group:member:added received", addedEv?.conversationId === gid2, JSON.stringify(addedEv).slice(0, 120));
check("socket conversation:updated received", updatedEv?.id === gid2);
sockX.close();

console.log(failures === 0 ? "\nALL GROUP TESTS PASSED" : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
