const mongoose = require("mongoose");

const uploadSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "USER",
      required: true,
      index: true,
    },
    url: {
      type: String,
      required: true,
    },
    public_id: {
      type: String,
      required: true,
    },
    kind: {
      type: String,
      enum: [
        "avatar",
        "note-image",
        "sticker",
        "graph",
        "ai-scan",
        "journal-cover",
        "journal-sticker",
        "video",
        "document",
        "other",
      ],
      default: "other",
    },
    resourceType: {
      type: String,
      enum: ["image", "video", "raw"],
      default: "image",
    },
    mimeType: {
      type: String,
      default: "",
    },
    bytes: {
      type: Number,
      default: 0,
    },
    originalName: {
      type: String,
      default: "",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Upload", uploadSchema);
