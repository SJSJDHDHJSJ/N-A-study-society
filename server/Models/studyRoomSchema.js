const mongoose = require("mongoose");

const studyRoomSchema = new mongoose.Schema(
  {
    roomId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    roomName: {
      type: String,
      default: "",
      trim: true,
    },
    hostUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "USER",
      default: null,
    },
    hostName: {
      type: String,
      default: "Student",
      trim: true,
    },
    visibility: {
      type: String,
      enum: ["public", "private"],
      default: "public",
    },
    active: {
      type: Boolean,
      default: true,
    },
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      index: true,
    },
    approvedUsers: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "USER" }],
      default: [],
    },
    messages: {
      type: [
        {
          id: String,
          userName: String,
          message: String,
          createdAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("StudyRoom", studyRoomSchema);
