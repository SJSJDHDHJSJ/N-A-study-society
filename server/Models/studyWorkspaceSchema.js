const mongoose = require("mongoose");

const studyWorkspaceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "USER",
      required: true,
      unique: true,
      index: true,
    },
    dailyGoals: {
      type: Array,
      default: [],
    },
    goalStreak: {
      type: Number,
      default: 0,
    },
    lastGoalStreakDate: {
      type: String,
      default: "",
    },
    cafeQuests: {
      type: Array,
      default: [],
    },
    deadlines: {
      type: Array,
      default: [],
    },
    waterCount: {
      type: Number,
      default: 0,
      min: 0,
      max: 8,
    },
    waterDate: {
      type: String,
      default: "",
    },
    cafeMood: {
      type: String,
      default: "focused",
    },
    focusSubject: {
      type: String,
      default: "",
    },
    timerHistory: {
      type: Array,
      default: [],
    },
    activitySessions: {
      type: Array,
      default: [],
    },
    customVideos: {
      type: Array,
      default: [],
    },
    youtubeVideoId: {
      type: String,
      default: "",
    },
    youtubeLoop: {
      type: Boolean,
      default: true,
    },
    spotifyEmbeds: {
      type: Array,
      default: [],
    },
    activeSpotifyEmbed: {
      type: Object,
      default: null,
    },
  },
  { timestamps: true, minimize: false }
);

module.exports = mongoose.model("StudyWorkspace", studyWorkspaceSchema);
