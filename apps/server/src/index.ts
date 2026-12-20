import http from "http";
import express from "express";
import cors from "cors";
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { authRouter } from "./routes/auth.js";
import { conversationRouter } from "./routes/conversations.js";
import { userRouter } from "./routes/users.js";
import { serversRouter } from "./routes/servers.js";
import { friendsRouter } from "./routes/friends.js";
import { messagesRouter } from "./routes/messages.js";
import { uploadRouter, UPLOAD_DIR } from "./routes/upload.js";
import { callsRouter } from "./routes/calls.js";
import { groupsRouter } from "./routes/groups.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { initSocket } from "./sockets/index.js";

async function main() {
  await connectDB();

  const app = express();
  app.set("trust proxy", 1);

  app.use(
    cors({
      origin: env.clientOrigins,
      credentials: true,
    })
  );
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  app.use("/api/auth", authRouter);
  app.use("/api/conversations", conversationRouter);
  app.use("/api/users", userRouter);
  app.use("/api/servers", serversRouter);
  app.use("/api/friends", friendsRouter);
  app.use("/api/messages", messagesRouter);
  app.use("/api/upload", uploadRouter);
  app.use("/api/calls", callsRouter);
  app.use("/api/groups", groupsRouter);
  app.use("/uploads", express.static(UPLOAD_DIR));

  app.use((_req, res) => res.status(404).json({ error: "Not found" }));
  app.use(errorHandler);

  const httpServer = http.createServer(app);
  initSocket(httpServer);

  httpServer.listen(env.port, () => {
    console.log(`Chatty server listening on http://localhost:${env.port}`);
  });
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
