const mongoose = require("mongoose");

const friendRequestSchema = new mongoose.Schema(
  {
    fromUserId: { type: mongoose.Schema.Types.ObjectId, ref: "USER", required: true, index: true },
    fromUsername: { type: String, required: true, trim: true },
    fromDisplayName: { type: String, default: "", trim: true },
    toUserId: { type: mongoose.Schema.Types.ObjectId, ref: "USER", required: true, index: true },
    toUsername: { type: String, required: true, trim: true },
    toDisplayName: { type: String, default: "", trim: true },
    status: { type: String, enum: ["pending", "accepted", "declined"], default: "pending" },
  },
  { timestamps: true }
);

const friendshipSchema = new mongoose.Schema(
  {
    users: [{ type: mongoose.Schema.Types.ObjectId, ref: "USER", required: true }],
  },
  { timestamps: true }
);
friendshipSchema.index({ users: 1 });

const channelSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ["text", "study"], default: "text" },
    topic: { type: String, default: "", trim: true },
  },
  { _id: false }
);

const studyServerSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "USER", required: true },
    ownerName: { type: String, default: "Student", trim: true },
    isPublic: { type: Boolean, default: true, index: true },
    inviteCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    iconText: { type: String, default: "SC", trim: true },
    members: [{ type: mongoose.Schema.Types.ObjectId, ref: "USER", index: true }],
    channels: { type: [channelSchema], default: [] },
  },
  { timestamps: true }
);

const conversationSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["dm", "group"], default: "dm" },
    name: { type: String, default: "", trim: true },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "USER", default: null },
    members: [{ type: mongoose.Schema.Types.ObjectId, ref: "USER", index: true }],
    dmKey: { type: String, default: "", index: true },
  },
  { timestamps: true }
);

const channelMessageSchema = new mongoose.Schema(
  {
    scopeKey: { type: String, required: true, index: true }, // e.g. "server:<id>:<channelId>", "conv:<convId>"
    senderId: { type: mongoose.Schema.Types.ObjectId, ref: "USER", required: true },
    senderName: { type: String, required: true, trim: true },
    senderUsername: { type: String, default: "", trim: true },
    content: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

const FriendRequest = mongoose.model("FriendRequest", friendRequestSchema);
const Friendship = mongoose.model("Friendship", friendshipSchema);
const StudyServer = mongoose.model("StudyServer", studyServerSchema);
const Conversation = mongoose.model("Conversation", conversationSchema);
const ChannelMessage = mongoose.model("ChannelMessage", channelMessageSchema);

module.exports = {
  FriendRequest,
  Friendship,
  StudyServer,
  Conversation,
  ChannelMessage,
};
