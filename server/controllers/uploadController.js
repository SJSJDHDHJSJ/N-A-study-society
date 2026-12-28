const { cloudinary, isCloudinaryConfigured } = require("../config/cloudinary");
const Upload = require("../Models/uploadSchema");
const User = require("../Models/userSchema");

const ALLOWED_KINDS = new Set([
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
]);

function uploadBufferToCloudinary(buffer, options) {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(options, (err, result) => {
      if (err) return reject(err);
      return resolve(result);
    });
    stream.end(buffer);
  });
}

const uploadImage = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "Please select an image file to upload." });
    }

    if (!isCloudinaryConfigured()) {
      return res.status(503).json({
        error:
          "Cloudinary is not configured yet. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in server/.env.",
      });
    }

    const requestedKind = String(req.body?.kind || "note-image").trim();
    const kind = ALLOWED_KINDS.has(requestedKind) ? requestedKind : "other";
    const folder = `study_cafe/${kind}`;

    const b64 = Buffer.from(req.file.buffer).toString("base64");
    const dataURI = `data:${req.file.mimetype};base64,${b64}`;

    const result = await cloudinary.uploader.upload(dataURI, {
      folder,
      resource_type: "image",
    });

    const record = await Upload.create({
      userId: req.user.userId,
      url: result.secure_url,
      public_id: result.public_id,
      kind,
      originalName: req.file.originalname || "",
    });

    // If uploading a profile avatar, update user record and delete previous Cloudinary avatar
    if (kind === "avatar") {
      const user = await User.findById(req.user.userId);
      if (user) {
        if (user.avatarPublicId && user.avatarPublicId !== result.public_id) {
          await cloudinary.uploader.destroy(user.avatarPublicId).catch(() => {});
        }
        user.avatarUrl = result.secure_url;
        user.avatarPublicId = result.public_id;
        await user.save();
      }
    }

    return res.status(200).json({
      message: "Image uploaded successfully to Cloudinary",
      image: {
        id: record._id.toString(),
        url: record.url,
        public_id: record.public_id,
        kind: record.kind,
        originalName: record.originalName,
        createdAt: record.createdAt,
      },
    });
  } catch (error) {
    console.error("Cloudinary upload error:", error);
    return res.status(500).json({
      error: error.message || "Failed to upload image to Cloudinary.",
    });
  }
};

const uploadMediaFile = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "Please select a file to upload." });
    }

    if (!isCloudinaryConfigured()) {
      return res.status(503).json({
        error:
          "Cloudinary is not configured yet. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in server/.env.",
      });
    }

    const requestedKind = String(req.body?.kind || "document").trim();
    const kind = ALLOWED_KINDS.has(requestedKind) ? requestedKind : "other";
    const folder = `study_cafe/${kind}`;

    const mime = String(req.file.mimetype || "").toLowerCase();
    const resourceType = mime.startsWith("video/")
      ? "video"
      : mime.startsWith("image/")
      ? "image"
      : "raw";

    const result = await uploadBufferToCloudinary(req.file.buffer, {
      folder,
      resource_type: resourceType === "raw" ? "raw" : "auto",
      use_filename: true,
      unique_filename: true,
    });

    const record = await Upload.create({
      userId: req.user.userId,
      url: result.secure_url,
      public_id: result.public_id,
      kind,
      resourceType: result.resource_type || resourceType,
      mimeType: req.file.mimetype || "",
      bytes: result.bytes || req.file.size || 0,
      originalName: req.file.originalname || "",
    });

    return res.status(200).json({
      message: "File uploaded successfully to Cloudinary",
      file: {
        id: record._id.toString(),
        url: record.url,
        public_id: record.public_id,
        kind: record.kind,
        resourceType: record.resourceType,
        mimeType: record.mimeType,
        bytes: record.bytes,
        originalName: record.originalName,
        createdAt: record.createdAt,
      },
    });
  } catch (error) {
    console.error("Cloudinary file upload error:", error);
    return res.status(500).json({
      error: error.message || "Failed to upload file to Cloudinary.",
    });
  }
};

const getMyUploads = async (req, res) => {
  try {
    const filter = { userId: req.user.userId };
    if (req.query.kind && ALLOWED_KINDS.has(req.query.kind)) {
      filter.kind = req.query.kind;
    }
    const uploads = await Upload.find(filter).sort({ createdAt: -1 }).limit(100);
    return res.status(200).json({ uploads });
  } catch (error) {
    console.error("List uploads error:", error);
    return res.status(500).json({ error: "Failed to fetch uploads." });
  }
};

const deleteUpload = async (req, res) => {
  try {
    const record = await Upload.findOne({ _id: req.params.id, userId: req.user.userId });
    if (!record) {
      return res.status(404).json({ error: "Upload not found." });
    }

    if (record.public_id && isCloudinaryConfigured()) {
      await cloudinary.uploader
        .destroy(record.public_id, { resource_type: record.resourceType || "image" })
        .catch((err) => {
          console.warn("Could not delete asset from Cloudinary:", err?.message);
        });
    }

    await Upload.findByIdAndDelete(record._id);
    return res.status(200).json({ message: "Image deleted from Cloudinary and database." });
  } catch (error) {
    console.error("Delete upload error:", error);
    return res.status(500).json({ error: "Failed to delete upload." });
  }
};

module.exports = {
  uploadImage,
  uploadMediaFile,
  getMyUploads,
  deleteUpload,
};
