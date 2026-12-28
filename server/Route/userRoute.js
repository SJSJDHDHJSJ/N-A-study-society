const express = require("express");
const bcrypt = require("bcrypt");
const User = require("../Models/userSchema");
const authMiddleware = require("../middleware/authMiddleware");
const { sanitizeUser } = require("./authRoute");

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;
const MIN_PASSWORD_LENGTH = 8;
const DELETION_GRACE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

function getTodayDateKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
}

// 1. GET USER PROFILE
router.get("/profile", authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select("-password -otp -otpExpiry");
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }
    return res.status(200).json({ user: sanitizeUser(user) });
  } catch (error) {
    console.error("Get profile error:", error);
    return res.status(500).json({ error: "Failed to fetch profile" });
  }
});

// 2. UPDATE PROFILE, SETTINGS, QUESTIONNAIRE & WELLNESS DATA
router.put("/profile", authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const {
      displayName,
      firstName,
      username,
      email,
      mailid,
      birthdate,
      age,
      gender,
      country,
      timezone,
      theme,
      profileCompleted,
      settings,
      profileData,
      currentPassword,
      newPassword,
    } = req.body || {};

    // Optional username update with 3-per-day cap
    if (typeof username === "string" && username.trim() && username.trim() !== user.username) {
      const cleanUsername = username.trim();
      if (!USERNAME_REGEX.test(cleanUsername)) {
        return res.status(400).json({
          error: "Username must be 3–20 letters, numbers, or underscores.",
        });
      }
      const todayKey = getTodayDateKey();
      const changesToday =
        user.usernameChanges?.date === todayKey ? Number(user.usernameChanges.count || 0) : 0;
      if (changesToday >= 3) {
        return res.status(429).json({
          error: "You can change your username up to 3 times per day.",
        });
      }
      const taken = await User.findOne({
        _id: { $ne: user._id },
        username: new RegExp(`^${cleanUsername.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
      });
      if (taken) {
        return res.status(409).json({ error: "This username is already taken." });
      }
      user.username = cleanUsername;
      user.usernameChanges = { date: todayKey, count: changesToday + 1 };
    }

    // Optional email update with strict regex check
    const nextEmail = String(mailid || email || "").trim().toLowerCase();
    if (nextEmail && nextEmail !== user.mailid) {
      if (!EMAIL_REGEX.test(nextEmail)) {
        return res.status(400).json({ error: "Please enter a valid email address." });
      }
      const takenEmail = await User.findOne({ _id: { $ne: user._id }, mailid: nextEmail });
      if (takenEmail) {
        return res.status(409).json({ error: "An account with this email already exists." });
      }
      user.mailid = nextEmail;
    }

    // Optional password update (min 8 chars)
    if (typeof newPassword === "string" && newPassword.length > 0) {
      if (newPassword.length < MIN_PASSWORD_LENGTH) {
        return res.status(400).json({
          error: `New password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
        });
      }
      if (!currentPassword) {
        return res.status(400).json({ error: "Enter your current password to set a new one." });
      }
      const valid = await bcrypt.compare(currentPassword, user.password);
      if (!valid) {
        return res.status(401).json({ error: "Current password is incorrect." });
      }
      user.password = await bcrypt.hash(newPassword, 11);
    }

    if (typeof displayName === "string") user.displayName = displayName.trim().slice(0, 60);
    else if (typeof firstName === "string") user.displayName = firstName.trim().slice(0, 60);

    if (typeof birthdate === "string") user.birthdate = birthdate;
    if (age !== undefined) user.age = age === null ? null : Number(age);
    if (typeof gender === "string") user.gender = gender;
    if (typeof country === "string") user.country = country;
    if (typeof timezone === "string" && timezone.trim()) user.timezone = timezone.trim();
    if (typeof theme === "string" && theme.trim()) user.theme = theme.trim();
    if (typeof profileCompleted === "boolean") user.profileCompleted = profileCompleted;

    if (settings && typeof settings === "object") {
      user.settings = {
        ...(user.settings || {}),
        ...settings,
        activityPresence: {
          ...(user.settings?.activityPresence || {}),
          ...(settings.activityPresence || {}),
        },
        privacy: {
          ...(user.settings?.privacy || {}),
          ...(settings.privacy || {}),
        },
      };
      user.markModified("settings");
    }

    if (profileData && typeof profileData === "object") {
      user.profileData = {
        ...(user.profileData || {}),
        ...profileData,
      };
      user.markModified("profileData");
    }

    await user.save();

    return res.status(200).json({
      message: "Profile updated",
      user: sanitizeUser(user),
    });
  } catch (error) {
    console.error("Update profile error:", error);
    return res.status(500).json({ error: "Failed to update profile" });
  }
});

// 3. UPDATE THEME PREFERENCE
router.put("/theme", authMiddleware, async (req, res) => {
  try {
    const { theme } = req.body;
    const user = await User.findByIdAndUpdate(
      req.user.userId,
      { theme, "settings.manualTheme": theme },
      { returnDocument: "after" }
    ).select("-password -otp -otpExpiry");

    if (!user) return res.status(404).json({ error: "User not found" });

    return res.status(200).json({
      message: "Theme preference updated",
      theme: user.theme,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Failed to update theme" });
  }
});

// 4. COMPLETE ONBOARDING QUESTIONNAIRE
router.put("/complete-onboarding", authMiddleware, async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(
      req.user.userId,
      { profileCompleted: true },
      { returnDocument: "after" }
    ).select("-password -otp -otpExpiry");

    if (!user) return res.status(404).json({ error: "User not found" });

    return res.status(200).json({
      message: "Onboarding completed",
      profileCompleted: user.profileCompleted,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Failed to update onboarding status" });
  }
});

// 5. SCHEDULE ACCOUNT DELETION (30-day grace period — user can restore by logging in within 30 days)
router.delete("/account", authMiddleware, async (req, res) => {
  try {
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!password) {
      return res.status(400).json({
        error: "Please enter your password to confirm account deletion.",
      });
    }

    const user = await User.findById(req.user.userId);
    if (!user) return res.status(404).json({ error: "User not found." });

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      return res.status(401).json({ error: "Incorrect password. Account deletion was cancelled." });
    }

    const now = new Date();
    const scheduledFor = new Date(now.getTime() + DELETION_GRACE_MS);
    user.deletionRequestedAt = now;
    user.deletionScheduledFor = scheduledFor;
    await user.save();

    return res.status(200).json({
      message:
        "Your account is scheduled for permanent deletion in 30 days. You can restore it anytime before then by logging back in.",
      deletionScheduledFor: scheduledFor.toISOString(),
    });
  } catch (error) {
    console.error("Schedule account deletion error:", error);
    return res.status(500).json({ error: "Failed to schedule account deletion." });
  }
});

module.exports = router;
