const mongoose = require("mongoose");

const notebookSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "USER",
      required: true,
      index: true,
    },
    clientId: {
      type: String,
      default: "",
      index: true,
    },
    title: {
      type: String,
      default: "Untitled Notebook",
      trim: true,
    },
    folder: {
      type: String,
      default: "General",
    },
    pinned: {
      type: Boolean,
      default: false,
    },
    inRecycleBin: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    pages: {
      type: Array,
      default: [],
    },
  },
  { timestamps: true, minimize: false }
);

module.exports = mongoose.model("Notebook", notebookSchema);
