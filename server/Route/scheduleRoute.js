const express = require("express");
const Schedule = require("../Models/scheduleSchema");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

const ALLOWED_FIELDS = [
  "weekdayTable",
  "weekendTable",
  "weekdayRoutine",
  "weekendRoutine",
  "templates",
  "studyHabits",
  "routineHabits",
  "subjectsTracker",
];

// GET /schedule
router.get("/", authMiddleware, async (req, res) => {
  try {
    let schedule = await Schedule.findOne({ userId: req.user.userId });
    if (!schedule) {
      schedule = await Schedule.create({ userId: req.user.userId });
    }
    return res.status(200).json({ schedule });
  } catch (error) {
    console.error("Get schedule error:", error);
    return res.status(500).json({ error: "Failed to load schedule." });
  }
});

// PUT /schedule
router.put("/", authMiddleware, async (req, res) => {
  try {
    const patch = {};
    for (const key of ALLOWED_FIELDS) {
      if (req.body && req.body[key] !== undefined) {
        patch[key] = req.body[key];
      }
    }

    const schedule = await Schedule.findOneAndUpdate(
      { userId: req.user.userId },
      { $set: patch },
      { returnDocument: "after", upsert: true, setDefaultsOnInsert: true }
    );

    return res.status(200).json({ schedule });
  } catch (error) {
    console.error("Save schedule error:", error);
    return res.status(500).json({ error: "Failed to save schedule." });
  }
});

module.exports = router;
