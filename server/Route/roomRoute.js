const express = require("express");
const crypto = require("crypto");
const StudyRoom = require("../Models/studyRoomSchema");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();
const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

function isRoomExpired(room) {
  if (!room) return true;
  if (room.expiresAt && new Date(room.expiresAt).getTime() <= Date.now()) return true;
  if (!room.expiresAt && room.createdAt) {
    return new Date(room.createdAt).getTime() + THREE_DAYS_MS <= Date.now();
  }
  return false;
}

function getRoomExpiryDate(room) {
  if (room?.expiresAt) return new Date(room.expiresAt);
  const base = room?.createdAt ? new Date(room.createdAt).getTime() : Date.now();
  return new Date(base + THREE_DAYS_MS);
}

function isHostOnlineInRoom(req, code) {
  const stateMap = req.app.get("studyRoomState");
  const state = stateMap?.get(code);
  return Boolean(state && state.hostSocketIds && state.hostSocketIds.size > 0);
}

function formatRoomMeta(req, room, userId) {
  const uid = String(userId || "");
  const isHost = Boolean(room.hostUserId && String(room.hostUserId) === uid);
  const isApproved =
    isHost || (room.approvedUsers || []).some((id) => String(id) === uid);
  return {
    roomId: room.roomId,
    roomName: room.roomName || room.roomId,
    hostName: room.hostName || "Student",
    visibility: room.visibility || "public",
    active: Boolean(room.active),
    expiresAt: getRoomExpiryDate(room).toISOString(),
    expired: isRoomExpired(room),
    isHost,
    isApproved,
    hostOnline: isHostOnlineInRoom(req, room.roomId),
  };
}

async function generateUniqueRoomCode() {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const candidate = crypto.randomBytes(4).toString("hex").toUpperCase();
    const exists = await StudyRoom.exists({ roomId: candidate, active: true });
    if (!exists) return candidate;
  }
  return `SC${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

// GET /rooms/public -> active, unexpired public study rooms
router.get("/public", authMiddleware, async (req, res) => {
  try {
    const now = new Date();
    const rooms = await StudyRoom.find({
      visibility: "public",
      active: true,
      $or: [{ expiresAt: { $gt: now } }, { expiresAt: { $exists: false } }],
    })
      .sort({ updatedAt: -1 })
      .limit(30)
      .select("roomId roomName hostName hostUserId visibility active expiresAt createdAt updatedAt");

    const filtered = rooms
      .filter((r) => !isRoomExpired(r))
      .map((r) => ({
        roomId: r.roomId,
        roomName: r.roomName || r.roomId,
        hostName: r.hostName || "Student",
        visibility: r.visibility,
        active: r.active,
        expiresAt: getRoomExpiryDate(r).toISOString(),
        hostOnline: isHostOnlineInRoom(req, r.roomId),
        isHost: String(r.hostUserId || "") === String(req.user.userId),
      }));

    return res.status(200).json({ rooms: filtered });
  } catch (error) {
    console.error("List rooms error:", error);
    return res.status(500).json({ error: "Failed to load public study rooms." });
  }
});

// GET /rooms/my-rooms -> host's own unexpired rooms (both active and deactivated, so links can be reopened or deleted)
router.get("/my-rooms", authMiddleware, async (req, res) => {
  try {
    const now = new Date();
    const rooms = await StudyRoom.find({
      hostUserId: req.user.userId,
      $or: [{ expiresAt: { $gt: now } }, { expiresAt: { $exists: false } }],
    })
      .sort({ updatedAt: -1 })
      .limit(20)
      .select("roomId roomName hostName hostUserId visibility active expiresAt createdAt approvedUsers");

    const filtered = rooms
      .filter((r) => !isRoomExpired(r))
      .map((r) => ({
        ...formatRoomMeta(req, r, req.user.userId),
        approvedCount: Math.max(0, (r.approvedUsers || []).length - 1),
      }));

    return res.status(200).json({ rooms: filtered });
  } catch (error) {
    console.error("My rooms error:", error);
    return res.status(500).json({ error: "Failed to load your rooms." });
  }
});

// GET /rooms/check/:roomId -> pre-join preview metadata (expiry, hostOnline, isApproved, isHost)
router.get("/check/:roomId", authMiddleware, async (req, res) => {
  try {
    const code = String(req.params.roomId || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "");
    if (!code) return res.status(400).json({ error: "Room code is required." });

    const room = await StudyRoom.findOne({ roomId: code }).select(
      "roomId roomName hostName hostUserId visibility active expiresAt createdAt approvedUsers"
    );
    if (!room || !room.active) {
      return res.status(404).json({ error: `Room "${code}" does not exist or has been ended.` });
    }
    if (isRoomExpired(room)) {
      room.active = false;
      await room.save();
      return res.status(410).json({
        error: "This invite link has expired (study room links last 3 days).",
        expired: true,
      });
    }

    return res.status(200).json({ room: formatRoomMeta(req, room, req.user.userId) });
  } catch (error) {
    console.error("Check room error:", error);
    return res.status(500).json({ error: "Failed to inspect room." });
  }
});

// POST /rooms -> create a brand-new room (3-day link) OR enter/check an existing room
router.post("/", authMiddleware, async (req, res) => {
  try {
    const mode = req.body?.mode === "join" ? "join" : "create";
    const requestedCode = String(req.body?.roomId || "")
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "")
      .slice(0, 16);
    const roomName = String(req.body?.roomName || "").trim().slice(0, 60);
    const hostName = String(req.body?.hostName || req.user.username || "Student").trim().slice(0, 40);
    const visibility = req.body?.visibility === "private" ? "private" : "public";

    if (mode === "join") {
      if (!requestedCode) return res.status(400).json({ error: "Room code is required to join." });
      const room = await StudyRoom.findOne({ roomId: requestedCode });
      if (!room || !room.active) {
        return res.status(404).json({ error: `Room "${requestedCode}" is not active or has been ended.` });
      }
      if (isRoomExpired(room)) {
        room.active = false;
        await room.save();
        return res.status(410).json({
          error: "This invite link has expired (study room links last 3 days).",
          expired: true,
        });
      }

      const meta = formatRoomMeta(req, room, req.user.userId);

      // Host always enters immediately
      if (meta.isHost) {
        return res.status(200).json({
          status: "admitted",
          isHost: true,
          room: {
            ...meta,
            messages: (room.messages || []).slice(-100),
          },
        });
      }

      // Approved guest enters directly ONLY if the host is currently in the room
      if (meta.isApproved) {
        if (meta.hostOnline) {
          return res.status(200).json({
            status: "admitted",
            isHost: false,
            room: {
              ...meta,
              messages: (room.messages || []).slice(-100),
            },
          });
        }
        return res.status(200).json({
          status: "waiting_for_host",
          isHost: false,
          room: meta,
        });
      }

      // First-time guest must ask the host to join (works for BOTH public & private rooms!)
      return res.status(200).json({
        status: meta.hostOnline ? "knock_required" : "waiting_for_host",
        isHost: false,
        room: meta,
      });
    }

    // Creating a new room: enforce unique code & 3-day expiry
    const code = await generateUniqueRoomCode();
    const finalName = roomName || `${hostName}'s Study Room`;
    const expiresAt = new Date(Date.now() + THREE_DAYS_MS);
    const room = await StudyRoom.create({
      roomId: code,
      roomName: finalName,
      hostUserId: req.user.userId,
      hostName,
      visibility,
      active: true,
      expiresAt,
      approvedUsers: [req.user.userId],
      messages: [
        {
          id: `welcome-${Date.now()}`,
          userName: "Study Cafe",
          message: `Welcome to ${finalName} (${code}). This link stays valid for 3 days.`,
          createdAt: new Date(),
        },
      ],
    });

    return res.status(201).json({
      status: "admitted",
      isHost: true,
      room: {
        ...formatRoomMeta(req, room, req.user.userId),
        messages: (room.messages || []).slice(-100),
      },
    });
  } catch (error) {
    console.error("Join/create room error:", error);
    return res.status(500).json({ error: "Failed to enter room." });
  }
});

// POST /rooms/:roomId/approve -> host approves a guest permanently for this room's 3-day lifetime
router.post("/:roomId/approve", authMiddleware, async (req, res) => {
  try {
    const code = String(req.params.roomId || "").trim().toUpperCase();
    const targetUserId = String(req.body?.userId || "").trim();
    if (!targetUserId) return res.status(400).json({ error: "userId is required." });

    const room = await StudyRoom.findOne({ roomId: code, active: true });
    if (!room || isRoomExpired(room)) {
      return res.status(404).json({ error: "Active room not found or expired." });
    }
    if (String(room.hostUserId || "") !== String(req.user.userId)) {
      return res.status(403).json({ error: "Only the room host can admit participants." });
    }
    if (!room.approvedUsers.some((id) => String(id) === targetUserId)) {
      room.approvedUsers.push(targetUserId);
      await room.save();
    }
    return res.status(200).json({ ok: true, approvedUserId: targetUserId });
  } catch (error) {
    console.error("Approve user error:", error);
    return res.status(500).json({ error: "Failed to approve participant." });
  }
});

// POST /rooms/:roomId/remove -> host removes a guest and revokes their approval
router.post("/:roomId/remove", authMiddleware, async (req, res) => {
  try {
    const code = String(req.params.roomId || "").trim().toUpperCase();
    const targetUserId = String(req.body?.userId || "").trim();
    if (!targetUserId) return res.status(400).json({ error: "userId is required." });

    const room = await StudyRoom.findOne({ roomId: code });
    if (!room) return res.status(404).json({ error: "Room not found." });
    if (String(room.hostUserId || "") !== String(req.user.userId)) {
      return res.status(403).json({ error: "Only the room host can remove participants." });
    }
    room.approvedUsers = (room.approvedUsers || []).filter(
      (id) => String(id) !== targetUserId
    );
    await room.save();
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("Remove user error:", error);
    return res.status(500).json({ error: "Failed to remove participant." });
  }
});

// GET /rooms/:roomId/messages -> poll room messages
router.get("/:roomId/messages", authMiddleware, async (req, res) => {
  try {
    const code = String(req.params.roomId || "").trim().toUpperCase();
    const room = await StudyRoom.findOne({ roomId: code, active: true }).select("messages expiresAt createdAt");
    if (!room) return res.status(404).json({ error: "Room not found." });
    if (isRoomExpired(room)) {
      return res.status(410).json({ error: "This invite link has expired." });
    }
    return res.status(200).json({ messages: (room.messages || []).slice(-100) });
  } catch (error) {
    console.error("Get room messages error:", error);
    return res.status(500).json({ error: "Failed to load chat messages." });
  }
});

// POST /rooms/:roomId/messages -> post a chat message
router.post("/:roomId/messages", authMiddleware, async (req, res) => {
  try {
    const code = String(req.params.roomId || "").trim().toUpperCase();
    const text = String(req.body?.message || "").trim().slice(0, 1000);
    if (!text) return res.status(400).json({ error: "Message cannot be empty." });

    const msg = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userName: String(req.body?.userName || req.user.username || "Student").trim().slice(0, 40),
      message: text,
      createdAt: new Date(),
    };

    const room = await StudyRoom.findOneAndUpdate(
      { roomId: code, active: true },
      { $push: { messages: { $each: [msg], $slice: -150 } } },
      { returnDocument: "after" }
    );
    if (!room) return res.status(404).json({ error: "Active room not found." });

    return res.status(201).json({ message: msg });
  } catch (error) {
    console.error("Send room message error:", error);
    return res.status(500).json({ error: "Failed to send message." });
  }
});

function broadcastRoomClosed(req, code, message) {
  const io = req.app.get("io");
  const stateMap = req.app.get("studyRoomState");
  if (io) {
    io.to(`studyroom:${code}`).emit("studyroom:ended", { roomId: code, message });
    io.to(`studyroom_wait:${code}`).emit("studyroom:ended", { roomId: code, message });
  }
  stateMap?.delete(code);
}

// POST /rooms/:roomId/deactivate -> host pauses/deactivates link (can be reactivated before 3 days)
router.post("/:roomId/deactivate", authMiddleware, async (req, res) => {
  try {
    const code = String(req.params.roomId || "").trim().toUpperCase();
    const room = await StudyRoom.findOne({ roomId: code });
    if (!room) return res.status(404).json({ error: "Room not found." });
    if (String(room.hostUserId || "") !== String(req.user.userId)) {
      return res.status(403).json({ error: "Only the room host can deactivate this link." });
    }
    room.active = false;
    await room.save();
    broadcastRoomClosed(req, code, "The host paused/deactivated this room link.");
    return res.status(200).json({ ok: true, active: false, message: "Room link deactivated." });
  } catch (error) {
    console.error("Deactivate room error:", error);
    return res.status(500).json({ error: "Failed to deactivate room link." });
  }
});

// POST /rooms/:roomId/reactivate -> host reopens an unexpired deactivated link
router.post("/:roomId/reactivate", authMiddleware, async (req, res) => {
  try {
    const code = String(req.params.roomId || "").trim().toUpperCase();
    const room = await StudyRoom.findOne({ roomId: code });
    if (!room) return res.status(404).json({ error: "Room not found." });
    if (String(room.hostUserId || "") !== String(req.user.userId)) {
      return res.status(403).json({ error: "Only the room host can reactivate this link." });
    }
    if (isRoomExpired(room)) {
      return res.status(410).json({
        error: "This room link has expired (links last 3 days) and cannot be reopened.",
        expired: true,
      });
    }
    room.active = true;
    await room.save();
    return res.status(200).json({ ok: true, active: true, message: "Room link reactivated!" });
  } catch (error) {
    console.error("Reactivate room error:", error);
    return res.status(500).json({ error: "Failed to reactivate room link." });
  }
});

// DELETE /rooms/:roomId -> deactivate link by default, OR permanently delete with ?permanent=true
router.delete("/:roomId", authMiddleware, async (req, res) => {
  try {
    const code = String(req.params.roomId || "").trim().toUpperCase();
    const permanent = String(req.query.permanent || "") === "true";
    const room = await StudyRoom.findOne({ roomId: code });
    if (!room) return res.status(404).json({ error: "Room not found." });

    if (room.hostUserId && String(room.hostUserId) !== String(req.user.userId)) {
      return res.status(403).json({ error: "Only the room host can delete this room." });
    }

    if (permanent) {
      await StudyRoom.deleteOne({ _id: room._id });
      broadcastRoomClosed(req, code, "The host permanently deleted this room link.");
      return res.status(200).json({ ok: true, deleted: true, message: "Room link permanently deleted." });
    }

    room.active = false;
    await room.save();
    broadcastRoomClosed(req, code, "The host ended/deactivated this room link.");
    return res.status(200).json({ ok: true, active: false, message: "Room link deactivated." });
  } catch (error) {
    console.error("End/delete room error:", error);
    return res.status(500).json({ error: "Failed to end room." });
  }
});

module.exports = router;
