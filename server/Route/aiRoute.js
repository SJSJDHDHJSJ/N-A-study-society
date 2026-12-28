const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const upload = require("../middleware/uploadMiddleware");
const {
  getAiStatus,
  studyChat,
  generateFlashcards,
  scanNotesWithAi,
  getDailyStudyBrief,
  quizWeakSpots,
  evaluateMentalCheckIn,
  scanMealWithAi,
  cycleMealChat,
  breakdownTaskWithAi,
  generateExamPlan,
  buildScheduleWithAi,
  evaluateFeynmanExplanation,
  summarizeStudyLink,
  studyRoomCoach,
} = require("../controllers/aiController");

const router = express.Router();

router.get("/status", authMiddleware, getAiStatus);
router.post("/study-chat", authMiddleware, studyChat);
router.post("/generate-flashcards", authMiddleware, generateFlashcards);
router.post("/scan-notes", authMiddleware, upload.single("image"), scanNotesWithAi);
router.get("/daily-study-brief", authMiddleware, getDailyStudyBrief);
router.post("/quiz-weak-spots", authMiddleware, quizWeakSpots);
router.post("/mental-evaluation", authMiddleware, evaluateMentalCheckIn);
router.post("/scan-meal", authMiddleware, upload.single("image"), scanMealWithAi);
router.post("/cycle-meal-chat", authMiddleware, cycleMealChat);
router.post("/breakdown-task", authMiddleware, breakdownTaskWithAi);
router.post("/exam-plan", authMiddleware, generateExamPlan);
router.post("/build-schedule", authMiddleware, buildScheduleWithAi);
router.post("/feynman-check", authMiddleware, evaluateFeynmanExplanation);
router.post("/summarize-link", authMiddleware, summarizeStudyLink);
router.post("/room-coach", authMiddleware, studyRoomCoach);

module.exports = router;
