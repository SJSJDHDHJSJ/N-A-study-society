const express = require("express");
const StudyWorkspace = require("../Models/studyWorkspaceSchema");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

const ALLOWED_FIELDS = [
  "dailyGoals",
  "goalStreak",
  "lastGoalStreakDate",
  "cafeQuests",
  "deadlines",
  "waterCount",
  "waterDate",
  "cafeMood",
  "focusSubject",
  "timerHistory",
  "activitySessions",
  "customVideos",
  "youtubeVideoId",
  "youtubeLoop",
  "spotifyEmbeds",
  "activeSpotifyEmbed",
];

// GET /workspace
router.get("/", authMiddleware, async (req, res) => {
  try {
    let workspace = await StudyWorkspace.findOne({ userId: req.user.userId });
    if (!workspace) {
      workspace = await StudyWorkspace.create({ userId: req.user.userId });
    }
    return res.status(200).json({ workspace });
  } catch (error) {
    console.error("Get workspace error:", error);
    return res.status(500).json({ error: "Failed to load study workspace." });
  }
});

// PUT /workspace
router.put("/", authMiddleware, async (req, res) => {
  try {
    const patch = {};
    for (const key of ALLOWED_FIELDS) {
      if (req.body && req.body[key] !== undefined) {
        patch[key] = req.body[key];
      }
    }

    const workspace = await StudyWorkspace.findOneAndUpdate(
      { userId: req.user.userId },
      { $set: patch },
      { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }
    );

    return res.status(200).json({ workspace });
  } catch (error) {
    console.error("Save workspace error:", error);
    return res.status(500).json({ error: "Failed to save study workspace." });
  }
});

module.exports = router;
