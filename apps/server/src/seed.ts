/**
 * Seed script — populates the database with demo data.
 * Usage: npm run seed --workspace=apps/server
 * Safe to run multiple times: exits early if demo data already exists.
 */
import "dotenv/config";
import mongoose from "mongoose";
import { User } from "./models/User.js";
import { Conversation } from "./models/Conversation.js";
import { Message } from "./models/Message.js";
import { Server } from "./models/Server.js";
import { ServerMember } from "./models/ServerMember.js";
import { Channel } from "./models/Channel.js";

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("MONGODB_URI is not set");
  process.exit(1);
}

const DEMO_EMAIL_DOMAIN = "@chatty.demo";

const usersSeed = [
  { username: "aria", email: `aria${DEMO_EMAIL_DOMAIN}`, status: "online" },
  { username: "ben", email: `ben${DEMO_EMAIL_DOMAIN}`, status: "online" },
  { username: "cleo", email: `cleo${DEMO_EMAIL_DOMAIN}`, status: "idle" },
  { username: "dev", email: `dev${DEMO_EMAIL_DOMAIN}`, status: "online" },
  { username: "ema", email: `ema${DEMO_EMAIL_DOMAIN}`, status: "offline" },
  { username: "finn", email: `finn${DEMO_EMAIL_DOMAIN}`, status: "dnd" },
];

const dmScripts: { a: string; b: string; messages: [string, string][] }[] = [
  {
    a: "aria",
    b: "ben",
    messages: [
      ["aria", "hey ben! did you see the new channel layout?"],
      ["ben", "yeah it looks clean 👀"],
      ["aria", "right? took forever to get the spacing right"],
      ["ben", "worth it. also are we still on for the game night friday?"],
      ["aria", "absolutely. i'll set up the server"],
      ["ben", "legend. bring snacks"],
      ["aria", "you bring the good chips this time 😤"],
      ["ben", "ouch. fine, premium chips it is"],
      ["aria", "that's what I like to hear"],
      ["ben", "btw did you push the typing indicator fix?"],
      ["aria", "yep, socket rooms are much cleaner now"],
      ["ben", "nice. ship it 🚀"],
    ],
  },
  {
    a: "cleo",
    b: "dev",
    messages: [
      ["cleo", "dev!! the deploy finally worked"],
      ["dev", "told you it was just env vars 🙃"],
      ["cleo", "i owe you a coffee"],
      ["dev", "drive-thru run, my treat"],
    ],
  },
];

const generalChannelMessages: [string, string][] = [
  ["aria", "welcome everyone to Chatty Hangout! 🎉"],
  ["ben", "first! also this app is coming along nicely"],
  ["cleo", "the dark theme is *chef's kiss*"],
  ["dev", "who built the socket layer? it's solid"],
  ["aria", "me, with a lot of trial and error 😅"],
  ["finn", "anyone tried the new reactions? they slap"],
  ["ema", "just joined — hello all!"],
  ["ben", "hey ema! grab a channel and say hi"],
  ["dev", "reminder: demo day is Thursday, bring questions"],
  ["cleo", "I'll bring the demo itself lol"],
  ["aria", "same. also someone please water my plants while I'm gone"],
  ["finn", "not it"],
  ["ben", "definitely not it"],
  ["dev", "same"],
  ["cleo", "the universe has spoken"],
];

const introductionsMessages: [string, string][] = [
  ["ema", "hi i'm ema — i like hiking and retro games"],
  ["ben", "welcome! retro games crew here 🍄"],
  ["dev", "i'm dev, backend enjoyer"],
  ["aria", "i'm aria, apparently the app developer now"],
];

function daysAgo(n: number, hourOffset = 0) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(10 + hourOffset, (n * 7) % 60, 0, 0);
  return d;
}

async function main() {
  await mongoose.connect(uri!);
  console.log(`Connected to ${mongoose.connection.host}/${mongoose.connection.name}`);

  const existing = await User.countDocuments({ email: new RegExp(DEMO_EMAIL_DOMAIN.replace("@", "@")) });
  if (existing > 0) {
    console.log("Demo data already exists — skipping seed.");
    await mongoose.disconnect();
    return;
  }

  // --- users ---
  const userDocs = await User.insertMany(
    usersSeed.map((u) => ({ ...u, passwordHash: undefined, status: u.status ?? "offline" }))
  );
  const byName = new Map(userDocs.map((u) => [u.username, u]));
  console.log(`Created ${userDocs.length} users`);

  // --- DM conversations ---
  for (const dm of dmScripts) {
    const a = byName.get(dm.a)!;
    const b = byName.get(dm.b)!;
    const [x, y] = [a._id, b._id].sort((p, q) => p.toString().localeCompare(q.toString()));
    const convo = await Conversation.create({
      type: "dm",
      participants: [x, y],
      dmKey: `${x}_${y}`,
    });
    const msgs = [];
    for (let i = 0; i < dm.messages.length; i++) {
      const [senderName, content] = dm.messages[i];
      msgs.push({
        conversationId: convo._id,
        senderId: byName.get(senderName)!._id,
        content,
        readBy: [a._id, b._id],
        createdAt: daysAgo(2, i),
        updatedAt: daysAgo(2, i),
      });
    }
    await Message.insertMany(msgs);
    convo.lastMessage = msgs[msgs.length - 1] ? (await Message.findOne({ conversationId: convo._id }).sort({ createdAt: -1 }))!._id : null;
    await convo.save();
    console.log(`DM ${dm.a}↔${dm.b}: ${msgs.length} messages`);
  }

  // --- server 1: Chatty Hangout ---
  const hangout = await Server.create({ name: "Chatty Hangout", ownerId: byName.get("aria")!._id });
  await ServerMember.insertMany(
    userDocs.map((u, i) => ({
      serverId: hangout._id,
      userId: u._id,
      roles: u.username === "aria" ? ["owner", "admin"] : ["member"],
      joinedAt: daysAgo(30 - i),
    }))
  );

  const chGeneral = await Channel.create({ serverId: hangout._id, name: "general", type: "text", position: 0, topic: "Main hangout" });
  const chGeneralVoice = await Channel.create({ serverId: hangout._id, name: "lounge", type: "voice", position: 1 });
  const chMemes = await Channel.create({ serverId: hangout._id, name: "memes", type: "text", position: 2 });
  const chIntro = await Channel.create({ serverId: hangout._id, name: "introductions", type: "text", position: 3 });

  async function seedChannel(channel: typeof chGeneral, script: [string, string][] , dayOffset: number) {
    const convo = await Conversation.create({
      type: "channel",
      serverId: hangout._id,
      channelId: channel._id,
      participants: [],
    });
    channel.conversationId = convo._id;
    await channel.save();
    const docs = [];
    for (let i = 0; i < script.length; i++) {
      const [senderName, content] = script[i];
      docs.push({
        conversationId: convo._id,
        senderId: byName.get(senderName)!._id,
        content,
        readBy: userDocs.map((u) => u._id),
        createdAt: daysAgo(dayOffset, i),
        updatedAt: daysAgo(dayOffset, i),
      });
    }
    await Message.insertMany(docs);
    const last = await Message.findOne({ conversationId: convo._id }).sort({ createdAt: -1 });
    convo.lastMessage = last?._id ?? null;
    await convo.save();
    return docs.length;
  }

  const memeMessages: [string, string][] = [
    ["finn", "posting the obligatory meme here"],
    ["ben", "it's a good one honestly"],
    ["cleo", "the quality of this channel is concerning"],
    ["dev", "concerned? this is the best channel we have"],
    ["aria", "don't give them ideas"],
  ];

  console.log(`general: ${await seedChannel(chGeneral, generalChannelMessages, 1)} messages`);
  console.log(`memes: ${await seedChannel(chMemes, memeMessages, 3)} messages`);
  console.log(`introductions: ${await seedChannel(chIntro, introductionsMessages, 5)} messages`);

  // --- server 2: Dev Squad ---
  const devSquad = await Server.create({ name: "Dev Squad", ownerId: byName.get("dev")!._id });
  await ServerMember.insertMany([
    { serverId: devSquad._id, userId: byName.get("dev")!._id, roles: ["owner", "admin"], joinedAt: daysAgo(10) },
    { serverId: devSquad._id, userId: byName.get("aria")!._id, roles: ["member"], joinedAt: daysAgo(9) },
    { serverId: devSquad._id, userId: byName.get("cleo")!._id, roles: ["member"], joinedAt: daysAgo(8) },
  ]);
  const dsGeneral = await Channel.create({ serverId: devSquad._id, name: "general", type: "text", position: 0 });
  const dsBackend = await Channel.create({ serverId: devSquad._id, name: "backend", type: "text", position: 1 });
  const dsVoice = await Channel.create({ serverId: devSquad._id, name: "pairing", type: "voice", position: 2 });

  const dsMessages: [string, string][] = [
    ["dev", "sprint planning at 3pm, don't be late"],
    ["aria", "wait I'm in another meeting"],
    ["cleo", "same, can we do 3:30?"],
    ["dev", "fine. 3:30, calendar's updated"],
  ];
  const dsBackendMessages: [string, string][] = [
    ["dev", "the messages API pagination is done by the way"],
    ["aria", "nice! does it handle the cursor properly?"],
    ["dev", "yep, ?before= param, tested with 100+ msgs"],
    ["cleo", "ship it then 🚢"],
  ];

  async function seedDevChannel(channel: typeof dsGeneral, script: [string, string][], serverId: mongoose.Types.ObjectId, dayOffset: number) {
    const convo = await Conversation.create({ type: "channel", serverId, channelId: channel._id, participants: [] });
    channel.conversationId = convo._id;
    await channel.save();
    const docs = script.map(([senderName, content], i) => ({
      conversationId: convo._id,
      senderId: byName.get(senderName)!._id,
      content,
      readBy: [byName.get("dev")!._id, byName.get("aria")!._id, byName.get("cleo")!._id],
      createdAt: daysAgo(dayOffset, i),
      updatedAt: daysAgo(dayOffset, i),
    }));
    await Message.insertMany(docs);
    convo.lastMessage = docs.length ? (await Message.findOne({ conversationId: convo._id }).sort({ createdAt: -1 }))?._id : null;
    await convo.save();
    return docs.length;
  }

  console.log(`dev-squad/general: ${await seedDevChannel(dsGeneral, dsMessages, devSquad._id, 0)} messages`);
  console.log(`dev-squad/backend: ${await seedDevChannel(dsBackend, dsBackendMessages, devSquad._id, 1)} messages`);

  console.log("\nSeed complete!");
  console.log("Demo users (usernames): aria, ben, cleo, dev, ema, finn — emails @chatty.demo");
  console.log("Servers: 'Chatty Hangout' (all users), 'Dev Squad' (dev, aria, cleo)");

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
