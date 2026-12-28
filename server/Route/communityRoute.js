const express = require("express");
const crypto = require("crypto");
const authMiddleware = require("../middleware/authMiddleware");
const User = require("../Models/userSchema");
const {
  FriendRequest,
  Friendship,
  StudyServer,
  Conversation,
  ChannelMessage,
} = require("../Models/communitySchema");

const router = express.Router();

function makeInviteCode() {
  return crypto.randomBytes(3).toString("hex").toUpperCase();
}

function makeSlug(name) {
  return (
    String(name || "general")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "general"
  );
}

function makeDmKey(idA, idB) {
  return [String(idA), String(idB)].sort().join(":");
}

async function formatUserLite(userId) {
  const u = await User.findById(userId).select("username displayName avatarUrl");
  if (!u) return null;
  return {
    id: u._id.toString(),
    username: u.username || "",
    displayName: u.displayName || u.username || "Student",
    avatarUrl: u.avatarUrl || "",
  };
}

function emitToUser(req, userId, event, payload) {
  const io = req.app.get("io");
  if (!io) return;
  io.to(`user:${String(userId)}`).emit(event, payload);
}

// GET /community/bootstrap
router.get("/bootstrap", authMiddleware, async (req, res) => {
  try {
    const meId = String(req.user.userId);
    const [friendships, incomingReqs, outgoingReqs, myServers, publicServers, conversations] =
      await Promise.all([
        Friendship.find({ users: meId }),
        FriendRequest.find({ toUserId: meId, status: "pending" }).sort({ createdAt: -1 }),
        FriendRequest.find({ fromUserId: meId, status: "pending" }).sort({ createdAt: -1 }),
        StudyServer.find({ members: meId }).sort({ updatedAt: -1 }),
        StudyServer.find({ isPublic: true }).sort({ updatedAt: -1 }).limit(30),
        Conversation.find({ members: meId }).sort({ updatedAt: -1 }),
      ]);

    const friendIds = friendships
      .map((f) => f.users.map((id) => String(id)).find((id) => id !== meId))
      .filter(Boolean);

    const uniqueUserIds = new Set(friendIds);
    for (const c of conversations) {
      for (const m of c.members) uniqueUserIds.add(String(m));
    }

    const userDocs = await User.find({ _id: { $in: Array.from(uniqueUserIds) } }).select(
      "username displayName avatarUrl"
    );
    const userMap = new Map();
    for (const u of userDocs) {
      userMap.set(u._id.toString(), {
        id: u._id.toString(),
        username: u.username || "",
        displayName: u.displayName || u.username || "Student",
        avatarUrl: u.avatarUrl || "",
      });
    }

    const onlineMap = req.app.get("onlineUsers");
    const statusMap = req.app.get("userStatuses");
    const onlineUserIds = [];
    const userStatuses = {};
    if (onlineMap) {
      for (const [uid, sockets] of onlineMap.entries()) {
        if (!sockets || sockets.size === 0) continue;
        const meta = statusMap?.get(uid) || { status: "online", shareStatus: true, activity: "" };
        if (!meta.shareStatus || meta.status === "offline") {
          userStatuses[uid] = { status: "offline", activity: "" };
        } else {
          onlineUserIds.push(uid);
          userStatuses[uid] = { status: meta.status, activity: meta.activity || "" };
        }
      }
    }

    const formatServer = (s) => ({
      id: s._id.toString(),
      name: s.name,
      description: s.description,
      ownerId: String(s.ownerId),
      ownerName: s.ownerName,
      isPublic: Boolean(s.isPublic),
      inviteCode: s.inviteCode,
      iconText: s.iconText || s.name.slice(0, 2).toUpperCase(),
      memberCount: (s.members || []).length,
      joined: (s.members || []).some((m) => String(m) === meId),
      channels: s.channels || [],
    });

    const formattedConvs = conversations.map((c) => {
      const members = (c.members || []).map((id) => userMap.get(String(id))).filter(Boolean);
      const other = c.type === "dm" ? members.find((m) => m.id !== meId) : null;
      return {
        id: c._id.toString(),
        type: c.type,
        name: c.type === "dm" ? other?.displayName || other?.username || "Direct Message" : c.name || "Study Group",
        members,
        otherUserId: other?.id || null,
        updatedAt: c.updatedAt,
      };
    });

    return res.status(200).json({
      meId,
      friends: friendIds.map((id) => userMap.get(id)).filter(Boolean),
      incomingRequests: incomingReqs.map((r) => ({
        id: r._id.toString(),
        fromUserId: String(r.fromUserId),
        fromUsername: r.fromUsername,
        fromDisplayName: r.fromDisplayName || r.fromUsername,
        createdAt: r.createdAt,
      })),
      outgoingRequests: outgoingReqs.map((r) => ({
        id: r._id.toString(),
        toUserId: String(r.toUserId),
        toUsername: r.toUsername,
        toDisplayName: r.toDisplayName || r.toUsername,
        createdAt: r.createdAt,
      })),
      myServers: myServers.map(formatServer),
      publicServers: publicServers.map(formatServer),
      conversations: formattedConvs,
      onlineUserIds,
      userStatuses,
    });
  } catch (error) {
    console.error("Community bootstrap error:", error);
    return res.status(500).json({ error: "Failed to load community hub." });
  }
});

// POST /community/friends/request -> send friend request by username
router.post("/friends/request", authMiddleware, async (req, res) => {
  try {
    const raw = String(req.body?.username || "").trim().replace(/^@/, "");
    if (!raw) return res.status(400).json({ error: "Enter a username to add." });

    const target = await User.findOne({
      username: new RegExp(`^${raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
    }).select("username displayName status");

    if (!target) return res.status(404).json({ error: `No user found with username "@${raw}".` });
    if (String(target._id) === String(req.user.userId)) {
      return res.status(400).json({ error: "You cannot add yourself as a friend." });
    }

    const me = await User.findById(req.user.userId).select("username displayName");
    const alreadyFriends = await Friendship.findOne({
      users: { $all: [req.user.userId, target._id] },
    });
    if (alreadyFriends) return res.status(409).json({ error: "You are already friends!" });

    const existingReq = await FriendRequest.findOne({
      status: "pending",
      $or: [
        { fromUserId: req.user.userId, toUserId: target._id },
        { fromUserId: target._id, toUserId: req.user.userId },
      ],
    });
    if (existingReq) {
      return res.status(409).json({ error: "A friend request is already pending between you." });
    }

    const request = await FriendRequest.create({
      fromUserId: me._id,
      fromUsername: me.username,
      fromDisplayName: me.displayName || me.username,
      toUserId: target._id,
      toUsername: target.username,
      toDisplayName: target.displayName || target.username,
      status: "pending",
    });

    emitToUser(req, target._id, "community:friend_request", {
      id: request._id.toString(),
      fromUsername: me.username,
      fromDisplayName: me.displayName || me.username,
    });

    return res.status(201).json({
      message: `Friend request sent to @${target.username}.`,
      request: {
        id: request._id.toString(),
        toUserId: target._id.toString(),
        toUsername: target.username,
        toDisplayName: target.displayName || target.username,
      },
    });
  } catch (error) {
    console.error("Friend request error:", error);
    return res.status(500).json({ error: "Could not send friend request." });
  }
});

// POST /community/friends/respond -> accept or decline
router.post("/friends/respond", authMiddleware, async (req, res) => {
  try {
    const { requestId, action } = req.body || {};
    const reqDoc = await FriendRequest.findOne({
      _id: requestId,
      toUserId: req.user.userId,
      status: "pending",
    });
    if (!reqDoc) return res.status(404).json({ error: "Friend request not found." });

    if (action === "accept") {
      reqDoc.status = "accepted";
      await reqDoc.save();
      const exists = await Friendship.findOne({
        users: { $all: [reqDoc.fromUserId, reqDoc.toUserId] },
      });
      if (!exists) {
        await Friendship.create({ users: [reqDoc.fromUserId, reqDoc.toUserId] });
      }
      emitToUser(req, reqDoc.fromUserId, "community:refresh", { kind: "friend_accepted" });
      return res.status(200).json({ message: `You and @${reqDoc.fromUsername} are now friends!` });
    }

    reqDoc.status = "declined";
    await reqDoc.save();
    return res.status(200).json({ message: "Friend request declined." });
  } catch (error) {
    console.error("Respond friend request error:", error);
    return res.status(500).json({ error: "Could not update friend request." });
  }
});

// DELETE /community/friends/:friendId
router.delete("/friends/:friendId", authMiddleware, async (req, res) => {
  try {
    const friendId = req.params.friendId;
    await Friendship.deleteMany({ users: { $all: [req.user.userId, friendId] } });
    emitToUser(req, friendId, "community:refresh", { kind: "friend_removed" });
    return res.status(200).json({ message: "Friend removed." });
  } catch (error) {
    console.error("Remove friend error:", error);
    return res.status(500).json({ error: "Could not remove friend." });
  }
});

// POST /community/servers -> create public or private study server
router.post("/servers", authMiddleware, async (req, res) => {
  try {
    const name = String(req.body?.name || "").trim().slice(0, 48);
    if (!name) return res.status(400).json({ error: "Server name is required." });
    const description = String(req.body?.description || "").trim().slice(0, 160);
    const isPublic = req.body?.isPublic !== false;
    const me = await User.findById(req.user.userId).select("username displayName");
    const inviteCode = makeInviteCode();

    const server = await StudyServer.create({
      name,
      description,
      ownerId: me._id,
      ownerName: me.displayName || me.username || "Student",
      isPublic,
      inviteCode,
      iconText: name
        .split(/\s+/)
        .map((w) => w[0])
        .join("")
        .toUpperCase()
        .slice(0, 2) || "SC",
      members: [me._id],
      channels: [
        { id: "general", name: "general", type: "text", topic: "Welcome and daily check-ins" },
        { id: "study-notes", name: "study-notes", type: "text", topic: "Share summaries, links & resources" },
        { id: "focus-lounge", name: "Focus Lounge", type: "study", topic: "Hop in for live study sessions" },
      ],
    });

    return res.status(201).json({
      server: {
        id: server._id.toString(),
        name: server.name,
        description: server.description,
        ownerId: String(server.ownerId),
        ownerName: server.ownerName,
        isPublic: server.isPublic,
        inviteCode: server.inviteCode,
        iconText: server.iconText,
        memberCount: 1,
        joined: true,
        channels: server.channels,
      },
    });
  } catch (error) {
    console.error("Create server error:", error);
    return res.status(500).json({ error: "Could not create server." });
  }
});

// POST /community/servers/join -> join by serverId (public) or inviteCode (private/public)
router.post("/servers/join", authMiddleware, async (req, res) => {
  try {
    const { serverId, inviteCode } = req.body || {};
    let server = null;
    if (inviteCode) {
      server = await StudyServer.findOne({ inviteCode: String(inviteCode).trim().toUpperCase() });
    } else if (serverId) {
      server = await StudyServer.findOne({ _id: serverId, isPublic: true });
    }
    if (!server) return res.status(404).json({ error: "Server not found or invalid invite code." });

    const meId = String(req.user.userId);
    if (!server.members.some((m) => String(m) === meId)) {
      server.members.push(req.user.userId);
      await server.save();
    }

    return res.status(200).json({
      message: `Joined ${server.name}!`,
      server: {
        id: server._id.toString(),
        name: server.name,
        description: server.description,
        ownerId: String(server.ownerId),
        ownerName: server.ownerName,
        isPublic: server.isPublic,
        inviteCode: server.inviteCode,
        iconText: server.iconText,
        memberCount: server.members.length,
        joined: true,
        channels: server.channels,
      },
    });
  } catch (error) {
    console.error("Join server error:", error);
    return res.status(500).json({ error: "Could not join server." });
  }
});

// POST /community/servers/:serverId/channels -> add channel
router.post("/servers/:serverId/channels", authMiddleware, async (req, res) => {
  try {
    const name = String(req.body?.name || "").trim().slice(0, 32);
    if (!name) return res.status(400).json({ error: "Channel name is required." });
    const type = req.body?.type === "study" ? "study" : "text";
    const topic = String(req.body?.topic || "").trim().slice(0, 120);

    const server = await StudyServer.findById(req.params.serverId);
    if (!server) return res.status(404).json({ error: "Server not found." });
    if (!server.members.some((m) => String(m) === String(req.user.userId))) {
      return res.status(403).json({ error: "Join this server first." });
    }

    const channel = {
      id: `${makeSlug(name)}-${Date.now().toString(36).slice(-3)}`,
      name: type === "text" ? makeSlug(name) : name,
      type,
      topic,
    };
    server.channels.push(channel);
    await server.save();

    const io = req.app.get("io");
    if (io) io.to(`server:${server._id.toString()}`).emit("community:refresh", { kind: "channel_added" });

    return res.status(201).json({ channel });
  } catch (error) {
    console.error("Add channel error:", error);
    return res.status(500).json({ error: "Could not add channel." });
  }
});

// POST /community/servers/:serverId/invite -> invite a user by username
router.post("/servers/:serverId/invite", authMiddleware, async (req, res) => {
  try {
    const raw = String(req.body?.username || "").trim().replace(/^@/, "");
    if (!raw) return res.status(400).json({ error: "Enter a username to invite." });

    const server = await StudyServer.findById(req.params.serverId);
    if (!server) return res.status(404).json({ error: "Server not found." });
    if (!server.members.some((m) => String(m) === String(req.user.userId))) {
      return res.status(403).json({ error: "You must be a member to invite friends." });
    }

    const target = await User.findOne({
      username: new RegExp(`^${raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
    }).select("username displayName");
    if (!target) return res.status(404).json({ error: `User "@${raw}" not found.` });

    if (!server.members.some((m) => String(m) === String(target._id))) {
      server.members.push(target._id);
      await server.save();
    }

    emitToUser(req, target._id, "community:server_invite", {
      serverId: server._id.toString(),
      serverName: server.name,
      inviteCode: server.inviteCode,
    });
    return res.status(200).json({ message: `Added @${target.username} to ${server.name}!` });
  } catch (error) {
    console.error("Server invite error:", error);
    return res.status(500).json({ error: "Could not invite user." });
  }
});

// POST /community/conversations/dm -> open or create DM
router.post("/conversations/dm", authMiddleware, async (req, res) => {
  try {
    const { friendId } = req.body || {};
    if (!friendId) return res.status(400).json({ error: "Friend ID is required." });
    const dmKey = makeDmKey(req.user.userId, friendId);

    let conv = await Conversation.findOne({ type: "dm", dmKey });
    if (!conv) {
      conv = await Conversation.create({
        type: "dm",
        members: [req.user.userId, friendId],
        dmKey,
      });
    }
    const other = await formatUserLite(friendId);
    return res.status(200).json({
      conversation: {
        id: conv._id.toString(),
        type: "dm",
        name: other?.displayName || other?.username || "Direct Message",
        members: [other].filter(Boolean),
        otherUserId: other?.id || null,
      },
    });
  } catch (error) {
    console.error("Open DM error:", error);
    return res.status(500).json({ error: "Could not open DM." });
  }
});

// POST /community/conversations/group -> create group chat
router.post("/conversations/group", authMiddleware, async (req, res) => {
  try {
    const name = String(req.body?.name || "").trim().slice(0, 48);
    const memberIds = Array.isArray(req.body?.memberIds) ? req.body.memberIds : [];
    const unique = Array.from(new Set([String(req.user.userId), ...memberIds.map(String)]));
    if (!name) return res.status(400).json({ error: "Group name is required." });
    if (unique.length < 2) return res.status(400).json({ error: "Add at least one friend to the group." });

    const conv = await Conversation.create({
      type: "group",
      name,
      ownerId: req.user.userId,
      members: unique,
    });
    for (const id of unique) {
      if (id !== String(req.user.userId)) {
        emitToUser(req, id, "community:refresh", { kind: "group_added" });
      }
    }
    return res.status(201).json({
      conversation: {
        id: conv._id.toString(),
        type: "group",
        name: conv.name,
        members: [],
      },
    });
  } catch (error) {
    console.error("Create group error:", error);
    return res.status(500).json({ error: "Could not create group chat." });
  }
});

// GET /community/messages/:scopeKey
router.get("/messages/:scopeKey", authMiddleware, async (req, res) => {
  try {
    const scopeKey = decodeURIComponent(req.params.scopeKey || "");
    const messages = await ChannelMessage.find({ scopeKey })
      .sort({ createdAt: -1 })
      .limit(80);
    return res.status(200).json({
      messages: messages.reverse().map((m) => ({
        id: m._id.toString(),
        scopeKey: m.scopeKey,
        senderId: String(m.senderId),
        senderName: m.senderName,
        senderUsername: m.senderUsername,
        content: m.content,
        createdAt: m.createdAt,
      })),
    });
  } catch (error) {
    console.error("Get messages error:", error);
    return res.status(500).json({ error: "Failed to load messages." });
  }
});

// POST /community/messages -> persist message & emit live via Socket.IO
router.post("/messages", authMiddleware, async (req, res) => {
  try {
    const scopeKey = String(req.body?.scopeKey || "").trim();
    const content = String(req.body?.content || "").trim().slice(0, 1500);
    if (!scopeKey || !content) {
      return res.status(400).json({ error: "Message content is required." });
    }
    const me = await User.findById(req.user.userId).select("username displayName");
    const saved = await ChannelMessage.create({
      scopeKey,
      senderId: me._id,
      senderName: me.displayName || me.username || "Student",
      senderUsername: me.username || "",
      content,
    });
    const payload = {
      id: saved._id.toString(),
      scopeKey: saved.scopeKey,
      senderId: String(saved.senderId),
      senderName: saved.senderName,
      senderUsername: saved.senderUsername,
      content: saved.content,
      createdAt: saved.createdAt,
    };

    const io = req.app.get("io");
    if (io) io.to(`scope:${scopeKey}`).emit("chat:message", payload);

    return res.status(201).json({ message: payload });
  } catch (error) {
    console.error("Send message error:", error);
    return res.status(500).json({ error: "Failed to send message." });
  }
});

module.exports = router;
