const express = require("express");
const authMiddleware = require("../middleware/authMiddleware");
const upload = require("../middleware/uploadMiddleware");
const {
  uploadImage,
  uploadMediaFile,
  getMyUploads,
  deleteUpload,
} = require("../controllers/uploadController");

const router = express.Router();

router.post("/image", authMiddleware, upload.single("image"), uploadImage);
router.post("/file", authMiddleware, upload.uploadMedia.single("file"), uploadMediaFile);
router.get("/", authMiddleware, getMyUploads);
router.delete("/:id", authMiddleware, deleteUpload);

module.exports = router;
