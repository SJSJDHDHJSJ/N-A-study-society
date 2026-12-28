const multer = require("multer");

const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  if (file.mimetype && file.mimetype.startsWith("image/")) {
    cb(null, true);
  } else {
    cb(new Error("Only image files (JPEG, PNG, WEBP, GIF, etc.) are allowed."), false);
  }
};

const MEDIA_DOC_EXT_RE = /\.(pdf|docx?|pptx?|xlsx?|txt|md|csv|json|mp4|webm|mov|m4v|mkv|ogg)$/i;

const mediaFileFilter = (req, file, cb) => {
  const mime = String(file.mimetype || "").toLowerCase();
  const name = String(file.originalname || "");
  if (
    mime.startsWith("image/") ||
    mime.startsWith("video/") ||
    mime === "application/pdf" ||
    mime.includes("wordprocessingml") ||
    mime.includes("presentationml") ||
    mime.includes("spreadsheetml") ||
    mime.startsWith("text/") ||
    mime === "application/json" ||
    mime === "application/msword" ||
    MEDIA_DOC_EXT_RE.test(name)
  ) {
    cb(null, true);
  } else {
    cb(new Error("Unsupported file type. Allowed: images, videos, PDF, DOCX, PPTX, XLSX, TXT, CSV, MD."), false);
  }
};

const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB
  },
  fileFilter,
});

const uploadMedia = multer({
  storage,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100 MB for videos & documents
  },
  fileFilter: mediaFileFilter,
});

upload.uploadMedia = uploadMedia;
module.exports = upload;
