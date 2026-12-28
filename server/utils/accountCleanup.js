const User = require("../Models/userSchema");
const StudyWorkspace = require("../Models/studyWorkspaceSchema");
const Schedule = require("../Models/scheduleSchema");
const Notebook = require("../Models/notebookSchema");
const StudyResources = require("../Models/studyResourcesSchema");
const Upload = require("../Models/uploadSchema");
const StudyRoom = require("../Models/studyRoomSchema");
const { cloudinary, isCloudinaryConfigured } = require("../config/cloudinary");

async function purgeUserCompletely(userId) {
  if (!userId) return;

  if (isCloudinaryConfigured()) {
    const [uploads, userDoc] = await Promise.all([
      Upload.find({ userId }),
      User.findById(userId).select("avatarPublicId"),
    ]);
    const publicIds = new Set(uploads.map((u) => u.public_id).filter(Boolean));
    if (userDoc?.avatarPublicId) publicIds.add(userDoc.avatarPublicId);
    await Promise.all(
      Array.from(publicIds).map((pid) =>
        cloudinary.uploader.destroy(pid).catch(() => {})
      )
    );
  }

  await Promise.all([
    StudyWorkspace.deleteOne({ userId }),
    Schedule.deleteOne({ userId }),
    Notebook.deleteMany({ userId }),
    StudyResources.deleteOne({ userId }),
    Upload.deleteMany({ userId }),
    StudyRoom.updateMany({ hostUserId: userId }, { $set: { active: false } }),
    User.findByIdAndDelete(userId),
  ]);
}

async function purgeExpiredDeletedAccounts() {
  try {
    // Also remove any leftover unverified legacy documents so no unverified email stays stored
    const staleUnverified = await User.deleteMany({ isVerified: false });
    if (staleUnverified.deletedCount > 0) {
      console.log(
        `[cleanup] Removed ${staleUnverified.deletedCount} leftover unverified account record(s).`
      );
    }

    const expiredUsers = await User.find({
      deletionScheduledFor: { $ne: null, $lte: new Date() },
    }).select("_id");

    for (const user of expiredUsers) {
      await purgeUserCompletely(user._id);
    }

    if (expiredUsers.length > 0) {
      console.log(`[cleanup] Permanently deleted ${expiredUsers.length} expired account(s).`);
    }
  } catch (err) {
    console.error("[cleanup] Failed to purge expired accounts:", err?.message || err);
  }
}

module.exports = {
  purgeUserCompletely,
  purgeExpiredDeletedAccounts,
};
