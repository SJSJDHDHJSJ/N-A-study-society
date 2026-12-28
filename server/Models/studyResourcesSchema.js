const mongoose = require("mongoose");

const studyResourcesSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "USER",
      required: true,
      unique: true,
      index: true,
    },
    activePages: {
      type: Array,
      default: [],
    },
    resourceLinks: {
      type: Array,
      default: [],
    },
    flashcards: {
      type: Array,
      default: [],
    },
  },
  { timestamps: true, minimize: false }
);

module.exports = mongoose.model("StudyResources", studyResourcesSchema);
