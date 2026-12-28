const http = require("http");
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");
require("dotenv").config();

const { getConfigurationError, MODEL_NAME } = require("./config/gemini");
const { isCloudinaryConfigured } = require("./config/cloudinary");
const { isMailConfigured } = require("./nodemailer/sentMail");
const { purgeExpiredDeletedAccounts } = require("./utils/accountCleanup");
const StudyRoom = require("./Models/studyRoomSchema");

const app = express();

// Middlewares
const allowedOrigins = (process.env.CLIENT_URL || "")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : true,
    credentials: true,
  })
);
app.use(express.json({ limit: "15mb" }));
app.use(express.text({ type: "text/plain", limit: "64kb" }));
app.use(express.urlencoded({ extended: true, limit: "15mb" }));

// Routes
app.use("/auth", require("./Route/authRoute"));
app.use("/user", require("./Route/userRoute"));
app.use("/workspace", require("./Route/workspaceRoute"));
app.use("/schedule", require("./Route/scheduleRoute"));
app.use("/notes", require("./Route/notesRoute"));
app.use("/uploads", require("./Route/uploadRoute"));
app.use("/rooms", require("./Route/roomRoute"));
app.use("/community", require("./Route/communityRoute"));
app.use("/ai", require("./Route/aiRoute"));

// Health check endpoint
app.get("/health", (req, res) => {
  res.status(200).json({
    status: "OK",
    database: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
    aiConfigured: !getConfigurationError(),
    aiModel: MODEL_NAME,
    cloudinaryConfigured: isCloudinaryConfigured(),
    emailConfigured: isMailConfigured(),
    time: new Date().toISOString(),
  });
});

// MongoDB Connection
const connectDatabase = async () => {
  if (!process.env.CONNECTION) {
    throw new Error("CONNECTION is not defined in the environment variables");
  }

  await mongoose.connect(process.env.CONNECTION);
  console.log("MongoDB connected");
};

// Handle requests to routes that do not exist.
app.use((req, res) => {
  res.status(404).json({ error: `Route ${req.method} ${req.originalUrl} not found` });
});

// Keep unexpected errors (including Multer file upload errors) returning clean JSON.
app.use((error, req, res, _next) => {
  if (error?.name === "MulterError") {
    const msg =
      error.code === "LIMIT_FILE_SIZE"
        ? "File is too large. Maximum allowed size is 10 MB."
        : error.message;
    return res.status(400).json({ error: msg });
  }
  if (error?.message && error.message.includes("Only image files")) {
    return res.status(400).json({ error: error.message });
  }
  console.error("Unhandled server error:", error);
  return res.status(error.status || 500).json({
    error: error.status ? error.message : "Internal server error",
  });
});

// Create HTTP server + Socket.IO for real-time Discord-like chat, friends, servers & study rooms
const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: allowedOrigins.length > 0 ? allowedOrigins : true,
    credentials: true,
  },
});

const onlineUsers = new Map(); // userId -> Set<socketId>
const userStatuses = new Map(); // userId -> { status: 'online'|'idle'|'dnd'|'offline', shareStatus: boolean, activity: string }
const studyRoomState = new Map(); // roomId -> { hostSocketIds: Set<string>, peers: Map<string, PeerMeta>, pendingKnocks: Map<string, KnockMeta> }
app.set("io", io);
app.set("onlineUsers", onlineUsers);
app.set("userStatuses", userStatuses);
app.set("studyRoomState", studyRoomState);

function getOrCreateRoomState(roomId) {
  let state = studyRoomState.get(roomId);
  if (!state) {
    state = {
      hostSocketIds: new Set(),
      peers: new Map(),
      pendingKnocks: new Map(),
    };
    studyRoomState.set(roomId, state);
  }
  return state;
}

function cleanupSocketFromRoom(ioInstance, socket, roomId) {
  const state = studyRoomState.get(roomId);
  if (!state) return;
  const wasHost = state.hostSocketIds.delete(socket.id);
  const removedPeer = state.peers.get(socket.id);
  state.peers.delete(socket.id);
  state.pendingKnocks.delete(socket.id);

  socket.leave(`studyroom:${roomId}`);
  socket.leave(`studyroom_wait:${roomId}`);

  if (removedPeer) {
    ioInstance.to(`studyroom:${roomId}`).emit("studyroom:peer_left", {
      socketId: socket.id,
      userId: removedPeer.userId,
    });
  }

  if (wasHost) {
    const hostOnline = state.hostSocketIds.size > 0;
    ioInstance.to(`studyroom:${roomId}`).emit("studyroom:host_status", { hostOnline });
    ioInstance.to(`studyroom_wait:${roomId}`).emit("studyroom:host_status", { hostOnline });
    ioInstance.to(`studyroom:${roomId}`).emit("studyroom:knocks_update", {
      knocks: Array.from(state.pendingKnocks.values()),
    });
  } else {
    for (const hSid of state.hostSocketIds) {
      ioInstance.to(hSid).emit("studyroom:knocks_update", {
        knocks: Array.from(state.pendingKnocks.values()),
      });
    }
  }

  if (
    state.peers.size === 0 &&
    state.hostSocketIds.size === 0 &&
    state.pendingKnocks.size === 0
  ) {
    studyRoomState.delete(roomId);
  }
}

function buildPublicPresenceSnapshot() {
  const onlineUserIds = [];
  const statuses = {};
  for (const [uid, sockets] of onlineUsers.entries()) {
    if (!sockets || sockets.size === 0) continue;
    const meta = userStatuses.get(uid) || { status: "online", shareStatus: true, activity: "" };
    if (!meta.shareStatus || meta.status === "offline") {
      statuses[uid] = { status: "offline", activity: "" };
      continue;
    }
    onlineUserIds.push(uid);
    statuses[uid] = { status: meta.status, activity: meta.activity || "" };
  }
  return { onlineUserIds, statuses };
}

const JWT_SECRET = process.env.JWT_SECRET || "study_cafe_jwt_secret_key_2026";

io.use((socket, next) => {
  const token = socket.handshake.auth?.token || "";
  if (!token) return next();
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    socket.user = { userId: String(decoded.userId), username: decoded.username || "Student" };
  } catch (err) {
    console.warn("Socket.IO JWT verification failed:", err?.message || err);
  }
  return next();
});

io.on("connection", (socket) => {
  const uid = socket.user?.userId;
  if (uid) {
    socket.join(`user:${uid}`);
    if (!onlineUsers.has(uid)) onlineUsers.set(uid, new Set());
    onlineUsers.get(uid).add(socket.id);
    if (!userStatuses.has(uid)) {
      userStatuses.set(uid, { status: "online", shareStatus: true, activity: "" });
    }
    io.emit("presence:update", buildPublicPresenceSnapshot());
  }

  socket.on("presence:set", ({ status, shareStatus, activity }) => {
    if (!uid) return;
    const validStatus = ["online", "idle", "dnd", "offline"].includes(status) ? status : "online";
    const current = userStatuses.get(uid) || { status: "online", shareStatus: true, activity: "" };
    userStatuses.set(uid, {
      status: validStatus,
      shareStatus: typeof shareStatus === "boolean" ? shareStatus : current.shareStatus,
      activity: typeof activity === "string" ? activity.trim().slice(0, 64) : current.activity,
    });
    io.emit("presence:update", buildPublicPresenceSnapshot());
  });

  socket.on("scope:join", (scopeKey) => {
    if (typeof scopeKey === "string" && scopeKey.trim()) {
      socket.join(`scope:${scopeKey.trim()}`);
    }
  });

  socket.on("scope:leave", (scopeKey) => {
    if (typeof scopeKey === "string" && scopeKey.trim()) {
      socket.leave(`scope:${scopeKey.trim()}`);
    }
  });

  socket.on("server:join_room", (serverId) => {
    if (typeof serverId === "string" && serverId.trim()) {
      socket.join(`server:${serverId.trim()}`);
    }
  });

  socket.on("typing:update", ({ scopeKey, isTyping, name }) => {
    if (!scopeKey) return;
    socket.to(`scope:${scopeKey}`).emit("typing:update", {
      scopeKey,
      isTyping: Boolean(isTyping),
      name: String(name || socket.user?.username || "Someone").slice(0, 40),
      userId: uid || socket.id,
    });
  });

  socket.on("studyroom:join", async (payload) => {
    const isObj = payload && typeof payload === "object";
    const clean = String(isObj ? payload.roomId : payload || "").trim().toUpperCase();
    if (!clean) return;

    const userName = String((isObj && payload.userName) || socket.user?.username || "Student").slice(0, 40);
    const userId = uid || String((isObj && payload.userId) || socket.id);
    const initialState = (isObj && payload.state) || {};

    let isHost = false;
    let allowed = false;
    let hostOnline = false;

    try {
      const roomDoc = await StudyRoom.findOne({ roomId: clean }).select(
        "hostUserId approvedUsers active expiresAt createdAt"
      );
      if (roomDoc && roomDoc.active) {
        const expMs = roomDoc.expiresAt
          ? new Date(roomDoc.expiresAt).getTime()
          : new Date(roomDoc.createdAt).getTime() + 3 * 24 * 60 * 60 * 1000;
        if (expMs <= Date.now()) {
          socket.emit("studyroom:expired", {
            roomId: clean,
            message: "This invite link has expired (links last 3 days).",
          });
          return;
        }
        isHost = Boolean(uid && String(roomDoc.hostUserId || "") === String(uid));
        const isApproved =
          isHost ||
          Boolean(uid && (roomDoc.approvedUsers || []).some((id) => String(id) === String(uid)));
        const rState = getOrCreateRoomState(clean);
        hostOnline = isHost || rState.hostSocketIds.size > 0;
        allowed = isHost || (isApproved && hostOnline);
        if (!allowed) {
          socket.join(`studyroom_wait:${clean}`);
          socket.emit("studyroom:host_status", { hostOnline });
          if (!isApproved) {
            socket.emit("studyroom:access_denied", {
              roomId: clean,
              reason: "knock_required",
            });
          } else {
            socket.emit("studyroom:access_denied", {
              roomId: clean,
              reason: "waiting_for_host",
            });
          }
          return;
        }
      } else {
        // Offline/local room fallback
        allowed = true;
      }
    } catch {
      allowed = true;
    }

    const state = getOrCreateRoomState(clean);
    socket.leave(`studyroom_wait:${clean}`);
    state.pendingKnocks.delete(socket.id);
    socket.join(`studyroom:${clean}`);

    if (!socket.joinedStudyRooms) socket.joinedStudyRooms = new Set();
    socket.joinedStudyRooms.add(clean);

    const existingPeers = Array.from(state.peers.values()).filter(
      (p) => p.socketId !== socket.id
    );

    const peerMeta = {
      socketId: socket.id,
      userId,
      userName,
      isHost,
      audioEnabled: initialState.audioEnabled !== false,
      videoEnabled: initialState.videoEnabled !== false,
      screenSharing: Boolean(initialState.screenSharing),
      handRaised: Boolean(initialState.handRaised),
      speaking: false,
    };
    state.peers.set(socket.id, peerMeta);

    if (isHost) {
      state.hostSocketIds.add(socket.id);
      io.to(`studyroom:${clean}`).emit("studyroom:host_status", { hostOnline: true });
      io.to(`studyroom_wait:${clean}`).emit("studyroom:host_status", { hostOnline: true });
      socket.emit("studyroom:knocks_update", {
        knocks: Array.from(state.pendingKnocks.values()),
      });
    }

    socket.emit("studyroom:peers", { roomId: clean, peers: existingPeers });
    socket.to(`studyroom:${clean}`).emit("studyroom:peer_joined", peerMeta);
  });

  socket.on("studyroom:watch_wait", async ({ roomId }) => {
    const clean = String(roomId || "").trim().toUpperCase();
    if (!clean) return;
    socket.join(`studyroom_wait:${clean}`);
    if (!socket.joinedStudyRooms) socket.joinedStudyRooms = new Set();
    socket.joinedStudyRooms.add(clean);
    const state = studyRoomState.get(clean);
    socket.emit("studyroom:host_status", {
      hostOnline: Boolean(state && state.hostSocketIds.size > 0),
    });
  });

  socket.on("studyroom:knock", async ({ roomId, userName }) => {
    const clean = String(roomId || "").trim().toUpperCase();
    if (!clean) return;
    const state = getOrCreateRoomState(clean);
    socket.join(`studyroom_wait:${clean}`);
    if (!socket.joinedStudyRooms) socket.joinedStudyRooms = new Set();
    socket.joinedStudyRooms.add(clean);

    const knockMeta = {
      socketId: socket.id,
      userId: uid || socket.id,
      userName: String(userName || socket.user?.username || "Guest").slice(0, 40),
      requestedAt: new Date().toISOString(),
    };
    state.pendingKnocks.set(socket.id, knockMeta);

    if (state.hostSocketIds.size > 0) {
      for (const hSid of state.hostSocketIds) {
        io.to(hSid).emit("studyroom:knock_request", knockMeta);
        io.to(hSid).emit("studyroom:knocks_update", {
          knocks: Array.from(state.pendingKnocks.values()),
        });
      }
      socket.emit("studyroom:knock_queued", { roomId: clean, hostOnline: true });
    } else {
      socket.emit("studyroom:knock_queued", { roomId: clean, hostOnline: false });
    }
  });

  socket.on("studyroom:admit", async ({ roomId, targetSocketId, targetUserId }) => {
    const clean = String(roomId || "").trim().toUpperCase();
    const state = studyRoomState.get(clean);
    if (!state || !state.hostSocketIds.has(socket.id)) return;

    const knock = state.pendingKnocks.get(targetSocketId);
    const approveUid = String(targetUserId || knock?.userId || "");
    if (approveUid && /^[a-f\d]{24}$/i.test(approveUid)) {
      try {
        await StudyRoom.updateOne(
          { roomId: clean },
          { $addToSet: { approvedUsers: approveUid } }
        );
      } catch (err) {
        console.error("Failed to persist approved user:", err?.message || err);
      }
    }

    state.pendingKnocks.delete(targetSocketId);
    io.to(targetSocketId).emit("studyroom:admitted", { roomId: clean });
    for (const hSid of state.hostSocketIds) {
      io.to(hSid).emit("studyroom:knocks_update", {
        knocks: Array.from(state.pendingKnocks.values()),
      });
    }
  });

  socket.on("studyroom:deny", ({ roomId, targetSocketId }) => {
    const clean = String(roomId || "").trim().toUpperCase();
    const state = studyRoomState.get(clean);
    if (!state || !state.hostSocketIds.has(socket.id)) return;

    state.pendingKnocks.delete(targetSocketId);
    io.to(targetSocketId).emit("studyroom:denied", {
      roomId: clean,
      message: "The host declined your request to join this room.",
    });
    for (const hSid of state.hostSocketIds) {
      io.to(hSid).emit("studyroom:knocks_update", {
        knocks: Array.from(state.pendingKnocks.values()),
      });
    }
  });

  socket.on("studyroom:kick", async ({ roomId, targetSocketId, targetUserId }) => {
    const clean = String(roomId || "").trim().toUpperCase();
    const state = studyRoomState.get(clean);
    if (!state || !state.hostSocketIds.has(socket.id)) return;

    if (targetUserId && /^[a-f\d]{24}$/i.test(String(targetUserId))) {
      try {
        await StudyRoom.updateOne(
          { roomId: clean },
          { $pull: { approvedUsers: targetUserId } }
        );
      } catch {
        // Non-fatal
      }
    }

    io.to(targetSocketId).emit("studyroom:kicked", {
      roomId: clean,
      message: "You were removed from the room by the host.",
    });
    const targetSocket = io.sockets.sockets.get(targetSocketId);
    if (targetSocket) cleanupSocketFromRoom(io, targetSocket, clean);
  });

  socket.on("studyroom:end", ({ roomId }) => {
    const clean = String(roomId || "").trim().toUpperCase();
    const state = studyRoomState.get(clean);
    if (!state || !state.hostSocketIds.has(socket.id)) return;
    io.to(`studyroom:${clean}`).emit("studyroom:ended", {
      roomId: clean,
      message: "The host ended this study room.",
    });
    io.to(`studyroom_wait:${clean}`).emit("studyroom:ended", {
      roomId: clean,
      message: "The host ended this study room.",
    });
    studyRoomState.delete(clean);
  });

  socket.on("studyroom:peer_state", ({ roomId, state: patch }) => {
    const clean = String(roomId || "").trim().toUpperCase();
    const rState = studyRoomState.get(clean);
    if (!rState || !rState.peers.has(socket.id)) return;
    const prev = rState.peers.get(socket.id);
    const updated = {
      ...prev,
      ...(typeof patch?.audioEnabled === "boolean" ? { audioEnabled: patch.audioEnabled } : {}),
      ...(typeof patch?.videoEnabled === "boolean" ? { videoEnabled: patch.videoEnabled } : {}),
      ...(typeof patch?.screenSharing === "boolean" ? { screenSharing: patch.screenSharing } : {}),
      ...(typeof patch?.handRaised === "boolean" ? { handRaised: patch.handRaised } : {}),
      ...(typeof patch?.speaking === "boolean" ? { speaking: patch.speaking } : {}),
    };
    rState.peers.set(socket.id, updated);
    socket.to(`studyroom:${clean}`).emit("studyroom:peer_state", updated);
  });

  // Point-to-point WebRTC signaling (audio/video/screen flow straight peer-to-peer with zero server lag)
  socket.on("webrtc:offer", ({ targetSocketId, offer, roomId }) => {
    if (!targetSocketId || !offer) return;
    io.to(targetSocketId).emit("webrtc:offer", {
      fromSocketId: socket.id,
      offer,
      roomId: String(roomId || "").toUpperCase(),
    });
  });

  socket.on("webrtc:answer", ({ targetSocketId, answer, roomId }) => {
    if (!targetSocketId || !answer) return;
    io.to(targetSocketId).emit("webrtc:answer", {
      fromSocketId: socket.id,
      answer,
      roomId: String(roomId || "").toUpperCase(),
    });
  });

  socket.on("webrtc:ice-candidate", ({ targetSocketId, candidate, roomId }) => {
    if (!targetSocketId || !candidate) return;
    io.to(targetSocketId).emit("webrtc:ice-candidate", {
      fromSocketId: socket.id,
      candidate,
      roomId: String(roomId || "").toUpperCase(),
    });
  });

  socket.on("studyroom:leave", (roomId) => {
    const clean = String(roomId || "").trim().toUpperCase();
    if (!clean) return;
    cleanupSocketFromRoom(io, socket, clean);
    socket.joinedStudyRooms?.delete(clean);
  });

  socket.on("studyroom:message", ({ roomId, message }) => {
    const clean = String(roomId || "").trim().toUpperCase();
    if (!clean || !message) return;
    socket.to(`studyroom:${clean}`).emit("studyroom:message", message);
  });

  socket.on("disconnect", () => {
    if (socket.joinedStudyRooms) {
      for (const roomId of Array.from(socket.joinedStudyRooms)) {
        cleanupSocketFromRoom(io, socket, roomId);
      }
      socket.joinedStudyRooms.clear();
    }
    if (uid && onlineUsers.has(uid)) {
      const set = onlineUsers.get(uid);
      set.delete(socket.id);
      if (set.size === 0) onlineUsers.delete(uid);
      io.emit("presence:update", buildPublicPresenceSnapshot());
    }
  });
});

// Start Server
const PORT = process.env.PORT || 3300;
const startServer = async () => {
  try {
    await connectDatabase();
    await purgeExpiredDeletedAccounts();
    setInterval(purgeExpiredDeletedAccounts, 6 * 60 * 60 * 1000);
    httpServer.listen(PORT, () => {
      console.log(`Study Cafe Server + Socket.IO running on port ${PORT}`);
      console.log(
        `Gemini AI: ${getConfigurationError() ? "not configured" : `ready (${MODEL_NAME})`}`
      );
      console.log(
        `Cloudinary: ${isCloudinaryConfigured() ? "ready" : "not configured"}`
      );
      console.log(
        `Email OTP: ${isMailConfigured() ? "ready" : "not configured"}`
      );
    });
  } catch (error) {
    console.error("Unable to start server:", error.message);
    process.exit(1);
  }
};

startServer();
