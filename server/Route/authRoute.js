const express = require("express");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const User = require("../Models/userSchema");
const sendMail = require("../nodemailer/sentMail");
const authMiddleware = require("../middleware/authMiddleware");
const { purgeUserCompletely } = require("../utils/accountCleanup");

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,20}$/;
const MIN_PASSWORD_LENGTH = 8;
const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const OTP_COOLDOWN_MS = 30 * 1000; // 30 seconds
const REGISTER_REPEAT_COOLDOWN_MS = 15 * 1000; // 15 seconds
const MAX_OTP_ATTEMPTS = 5;

// Short-lived in-memory stores:
// - Pending signups are NEVER written to MongoDB User collection until OTP is verified.
// - Pending logins never issue a JWT until the login/restore OTP is verified.
const pendingSignups = new Map(); // emailLower -> signup payload + OTP
const pendingLogins = new Map(); // challengeId -> login/restore challenge + OTP

function cleanupExpiredPending() {
  const now = Date.now();
  for (const [key, entry] of pendingSignups.entries()) {
    if (!entry || now > entry.otpExpiry) pendingSignups.delete(key);
  }
  for (const [key, entry] of pendingLogins.entries()) {
    if (!entry || now > entry.otpExpiry) pendingLogins.delete(key);
  }
}

const cleanupInterval = setInterval(cleanupExpiredPending, 2 * 60 * 1000);
if (typeof cleanupInterval.unref === "function") cleanupInterval.unref();

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const generateToken = (user) => {
  return jwt.sign(
    { userId: user._id, username: user.username },
    process.env.JWT_SECRET || "study_cafe_jwt_secret_key_2026",
    { expiresIn: "7d" }
  );
};

function parseBeaconOrJsonBody(body) {
  if (!body) return {};
  if (typeof body === "string") {
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  return body;
}

async function findUserByIdentifier(rawIdentifier) {
  const clean = String(rawIdentifier || "").trim();
  if (!clean) return null;
  return User.findOne({
    $or: [
      { username: new RegExp(`^${escapeRegex(clean)}$`, "i") },
      { mailid: clean.toLowerCase() },
    ],
  });
}

function sanitizeUser(user) {
  return {
    id: user._id.toString(),
    username: user.username,
    mailid: user.mailid,
    email: user.mailid,
    isVerified: user.isVerified !== false,
    displayName: user.displayName || user.username,
    photoURL: user.avatarUrl || "",
    avatarUrl: user.avatarUrl || "",
    birthdate: user.birthdate || "",
    age: user.age ?? null,
    gender: user.gender || "",
    country: user.country || "",
    timezone: user.timezone || "Asia/Kolkata",
    theme: user.theme || "cafe-mocha",
    profileCompleted: Boolean(user.profileCompleted),
    settings: user.settings || {},
    profileData: user.profileData || {},
    usernameChanges: user.usernameChanges || { date: "", count: 0 },
    deletionScheduledFor: user.deletionScheduledFor
      ? user.deletionScheduledFor.toISOString()
      : null,
    status: user.deletionScheduledFor ? "scheduled-deletion" : "active",
  };
}

function calculateAge(dob) {
  if (!dob) return null;
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age -= 1;
  return age;
}

function generateSixDigitOtp() {
  return Math.floor(100000 + Math.random() * 900000);
}

function getCooldownSecondsLeft(lastRequestedAt, cooldownMs = OTP_COOLDOWN_MS) {
  if (!lastRequestedAt) return 0;
  const elapsed = Date.now() - new Date(lastRequestedAt).getTime();
  return elapsed < cooldownMs ? Math.ceil((cooldownMs - elapsed) / 1000) : 0;
}

// 1. REGISTER STEP 1 — Validate fields, send 6-digit email OTP, hold in temporary memory ONLY (NOT stored in MongoDB yet)
router.post("/register", async (req, res) => {
  try {
    cleanupExpiredPending();

    const { username, mailid, email, password, dob, birthdate, gender, displayName } = req.body || {};
    const rawEmail = String(mailid || email || "").trim().toLowerCase();
    const cleanUsername = String(username || "").trim();
    const rawPassword = typeof password === "string" ? password : "";

    if (!rawEmail) {
      return res.status(400).json({ error: "Email address is required." });
    }
    if (!EMAIL_REGEX.test(rawEmail)) {
      return res.status(400).json({
        error: "Please enter a valid email address (e.g. name@example.com).",
      });
    }
    if (!cleanUsername) {
      return res.status(400).json({ error: "Username is required." });
    }
    if (!USERNAME_REGEX.test(cleanUsername)) {
      return res.status(400).json({
        error: "Username must be 3–20 characters using only letters, numbers, and underscores.",
      });
    }
    if (!rawPassword || !rawPassword.trim() || rawPassword.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
      });
    }

    // Check MongoDB for an existing verified account with this email
    const existingByEmail = await User.findOne({ mailid: rawEmail });
    if (existingByEmail) {
      if (existingByEmail.isVerified === false) {
        await User.findByIdAndDelete(existingByEmail._id);
      } else if (
        existingByEmail.deletionScheduledFor &&
        new Date() >= new Date(existingByEmail.deletionScheduledFor)
      ) {
        await purgeUserCompletely(existingByEmail._id);
      } else {
        return res.status(409).json({
          code: "EMAIL_EXISTS",
          error: existingByEmail.deletionScheduledFor
            ? "An account with this email already exists (scheduled for deletion). Please log in to restore it."
            : "An account with this email already exists. Please log in.",
        });
      }
    }

    // Check MongoDB for an existing verified account with this username
    const existingByUsername = await User.findOne({
      username: new RegExp(`^${escapeRegex(cleanUsername)}$`, "i"),
    });
    if (existingByUsername) {
      if (existingByUsername.isVerified === false) {
        await User.findByIdAndDelete(existingByUsername._id);
      } else if (
        existingByUsername.deletionScheduledFor &&
        new Date() >= new Date(existingByUsername.deletionScheduledFor)
      ) {
        await purgeUserCompletely(existingByUsername._id);
      } else {
        return res.status(409).json({
          code: "USERNAME_EXISTS",
          error: "This username is already taken. Please choose another.",
        });
      }
    }

    // Prevent rapid double-submit spam for the same pending email
    const existingPending = pendingSignups.get(rawEmail);
    if (existingPending) {
      const waitSecs = getCooldownSecondsLeft(
        existingPending.otpRequestedAt,
        REGISTER_REPEAT_COOLDOWN_MS
      );
      if (waitSecs > 0) {
        return res.status(200).json({
          requiresVerification: true,
          mailid: rawEmail,
          username: existingPending.username,
          message: `A verification code was just sent to ${rawEmail}. Check your inbox or resend in ${waitSecs}s.`,
        });
      }
    }

    const hashedPassword = await bcrypt.hash(rawPassword, 11);
    const cleanBirthdate = String(birthdate || dob || "").trim();
    const otp = generateSixDigitOtp();

    try {
      await sendMail(rawEmail, otp, "verification");
    } catch (mailError) {
      console.error("Verification email error:", mailError);
      return res.status(500).json({
        error:
          mailError?.message ||
          "Could not send verification email. Make sure EMAIL_USER and PASS (Gmail App Password) are set in server/.env.",
      });
    }

    // Hold ONLY in temporary memory until verified — account is NOT stored in MongoDB yet!
    pendingSignups.set(rawEmail, {
      username: cleanUsername,
      mailid: rawEmail,
      displayName: (displayName || cleanUsername).trim(),
      hashedPassword,
      birthdate: cleanBirthdate,
      age: calculateAge(cleanBirthdate),
      gender: String(gender || "").trim(),
      otp: String(otp),
      otpExpiry: Date.now() + OTP_EXPIRY_MS,
      otpRequestedAt: Date.now(),
      otpAttempts: 0,
    });

    return res.status(200).json({
      requiresVerification: true,
      mailid: rawEmail,
      username: cleanUsername,
      message: `We sent a 6-digit verification code to ${rawEmail}. Your account will only be created once you verify.`,
    });
  } catch (error) {
    console.error("Register Error:", error);
    return res.status(500).json({ error: "Registration failed. Please try again." });
  }
});

// 2. REGISTER STEP 2 — Verify OTP and ONLY NOW create & store the user in MongoDB
router.post("/verify-email", async (req, res) => {
  try {
    cleanupExpiredPending();

    const rawEmail = String(req.body?.identifier || req.body?.email || "")
      .trim()
      .toLowerCase();
    const cleanOtp = String(req.body?.otp || "").trim();

    if (!rawEmail || !/^\d{6}$/.test(cleanOtp)) {
      return res.status(400).json({
        error: "Please enter the valid 6-digit verification code.",
      });
    }

    const pending = pendingSignups.get(rawEmail);
    if (!pending) {
      return res.status(400).json({
        code: "SIGNUP_SESSION_EXPIRED",
        error: "Your sign-up verification session expired or was cancelled. Please sign up again.",
      });
    }

    if (Date.now() > pending.otpExpiry) {
      pendingSignups.delete(rawEmail);
      return res.status(400).json({
        code: "SIGNUP_SESSION_EXPIRED",
        error: "Verification code expired. Please sign up again.",
      });
    }

    if (pending.otp !== cleanOtp) {
      pending.otpAttempts += 1;
      if (pending.otpAttempts >= MAX_OTP_ATTEMPTS) {
        pendingSignups.delete(rawEmail);
        return res.status(429).json({
          code: "SIGNUP_SESSION_EXPIRED",
          error: "Too many incorrect attempts. Please go through sign-up again.",
        });
      }
      return res.status(400).json({
        error: `Incorrect verification code. ${MAX_OTP_ATTEMPTS - pending.otpAttempts} attempt(s) left.`,
      });
    }

    // Re-check DB uniqueness right before storing the verified account
    const existingEmail = await User.findOne({ mailid: pending.mailid });
    if (existingEmail && existingEmail.isVerified !== false) {
      pendingSignups.delete(rawEmail);
      return res.status(409).json({
        code: "EMAIL_EXISTS",
        error: "An account with this email already exists. Please log in.",
      });
    }
    const existingUsername = await User.findOne({
      username: new RegExp(`^${escapeRegex(pending.username)}$`, "i"),
    });
    if (existingUsername && existingUsername.isVerified !== false) {
      pendingSignups.delete(rawEmail);
      return res.status(409).json({
        code: "USERNAME_EXISTS",
        error: "This username was just taken. Please sign up again with another username.",
      });
    }

    // Create the verified User document in MongoDB ONLY AFTER OTP verification succeeds
    const user = new User({
      username: pending.username,
      mailid: pending.mailid,
      password: pending.hashedPassword,
      isVerified: true,
      displayName: pending.displayName,
      birthdate: pending.birthdate,
      age: pending.age,
      gender: pending.gender,
    });

    await user.save();
    pendingSignups.delete(rawEmail);

    const token = generateToken(user);
    return res.status(201).json({
      message: "Email verified and account created! Welcome to Study Cafe.",
      token,
      user: sanitizeUser(user),
    });
  } catch (error) {
    console.error("Verify email error:", error);
    return res.status(500).json({ error: "Email verification failed." });
  }
});

// 3. RESEND SIGNUP VERIFICATION OTP (only while pending signup session is active)
router.post("/resend-verification", async (req, res) => {
  try {
    cleanupExpiredPending();

    const rawEmail = String(req.body?.identifier || req.body?.email || "")
      .trim()
      .toLowerCase();
    if (!rawEmail) {
      return res.status(400).json({ error: "Email address is required." });
    }

    const pending = pendingSignups.get(rawEmail);
    if (!pending || Date.now() > pending.otpExpiry) {
      pendingSignups.delete(rawEmail);
      return res.status(404).json({
        code: "SIGNUP_SESSION_EXPIRED",
        error: "Your sign-up session expired or was cancelled. Please fill out the sign-up form again.",
      });
    }

    const waitSecs = getCooldownSecondsLeft(pending.otpRequestedAt, OTP_COOLDOWN_MS);
    if (waitSecs > 0) {
      return res.status(429).json({
        error: `Please wait ${waitSecs} seconds before requesting another verification code.`,
      });
    }

    const otp = generateSixDigitOtp();
    await sendMail(pending.mailid, otp, "verification");

    pending.otp = String(otp);
    pending.otpExpiry = Date.now() + OTP_EXPIRY_MS;
    pending.otpRequestedAt = Date.now();
    pending.otpAttempts = 0;

    return res.status(200).json({
      message: `A new 6-digit verification code was sent to ${pending.mailid}.`,
      mailid: pending.mailid,
    });
  } catch (error) {
    console.error("Resend verification error:", error);
    return res.status(500).json({
      error: error?.message || "Failed to resend verification email.",
    });
  }
});

// 4. CANCEL PENDING SIGNUP (called when user clicks Edit Email or closes/exits before verifying)
router.post("/cancel-pending-signup", (req, res) => {
  const payload = parseBeaconOrJsonBody(req.body);
  const rawEmail = String(payload.email || payload.identifier || "")
    .trim()
    .toLowerCase();
  if (rawEmail) {
    pendingSignups.delete(rawEmail);
  }
  return res.status(200).json({ ok: true });
});

// 5. LOGIN — Direct login for accounts whose email was already verified during sign-up
router.post("/login", async (req, res) => {
  try {
    cleanupExpiredPending();

    const loginKey = String(req.body?.identifier || req.body?.username || req.body?.email || "").trim();
    const rawPassword = typeof req.body?.password === "string" ? req.body.password : "";

    if (!loginKey) {
      return res.status(400).json({ error: "Please enter your email address or username." });
    }
    if (loginKey.includes("@") && !EMAIL_REGEX.test(loginKey)) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }
    if (!rawPassword) {
      return res.status(400).json({ error: "Please enter your password." });
    }

    const user = await findUserByIdentifier(loginKey);
    if (!user) {
      return res.status(404).json({
        code: "ACCOUNT_NOT_FOUND",
        error: "There is no account with this email or username. Please sign up first.",
      });
    }

    // Never allow unverified legacy records to exist or log in
    if (user.isVerified === false) {
      await User.findByIdAndDelete(user._id);
      return res.status(404).json({
        code: "ACCOUNT_NOT_FOUND",
        error: "There is no verified account with this email or username. Please sign up first.",
      });
    }

    // If past 30-day deletion window, permanently delete right now
    if (user.deletionScheduledFor && new Date() >= new Date(user.deletionScheduledFor)) {
      await purgeUserCompletely(user._id);
      return res.status(404).json({
        code: "ACCOUNT_NOT_FOUND",
        error:
          "This account was permanently deleted after the 30-day grace period. Please sign up to create a new account.",
      });
    }

    const isMatch = await bcrypt.compare(rawPassword, user.password);
    if (!isMatch) {
      return res.status(401).json({
        code: "WRONG_PASSWORD",
        error: "Incorrect password. Please try again or use Forgot password.",
      });
    }

    // If within 30-day scheduled deletion grace period, ask user if they want to restore first
    if (user.deletionScheduledFor) {
      const msLeft = new Date(user.deletionScheduledFor).getTime() - Date.now();
      const daysRemaining = Math.max(1, Math.ceil(msLeft / (24 * 60 * 60 * 1000)));
      return res.status(403).json({
        code: "ACCOUNT_SCHEDULED_DELETION",
        deletionScheduledFor: user.deletionScheduledFor.toISOString(),
        daysRemaining,
        mailid: user.mailid,
        username: user.username,
        error: `Your account is scheduled for permanent deletion in ${daysRemaining} day(s). Restore it now to keep your Study Cafe data.`,
      });
    }

    const token = generateToken(user);
    return res.status(200).json({
      message: "Login successful.",
      token,
      user: sanitizeUser(user),
    });
  } catch (error) {
    console.error("Login Error:", error);
    return res.status(500).json({ error: "Login failed. Please try again." });
  }
});

// 6. RESTORE ACCOUNT STEP 1 — Verify password & send 6-digit restore OTP (still requires OTP before logging in!)
router.post("/restore-account", async (req, res) => {
  try {
    cleanupExpiredPending();

    const loginKey = String(req.body?.identifier || req.body?.username || req.body?.email || "").trim();
    const rawPassword = typeof req.body?.password === "string" ? req.body.password : "";

    if (!loginKey || !rawPassword) {
      return res.status(400).json({
        error: "Email/username and password are required to restore your account.",
      });
    }

    const user = await findUserByIdentifier(loginKey);
    if (!user || user.isVerified === false) {
      return res.status(404).json({
        code: "ACCOUNT_NOT_FOUND",
        error: "There is no account with this email or username.",
      });
    }

    if (user.deletionScheduledFor && new Date() >= new Date(user.deletionScheduledFor)) {
      await purgeUserCompletely(user._id);
      return res.status(410).json({
        error: "The 30-day restore window has expired and this account was permanently deleted.",
      });
    }

    const isMatch = await bcrypt.compare(rawPassword, user.password);
    if (!isMatch) {
      return res.status(401).json({ error: "Incorrect password." });
    }

    const otp = generateSixDigitOtp();
    try {
      await sendMail(user.mailid, otp, "restore");
    } catch (mailError) {
      console.error("Restore OTP email error:", mailError);
      return res.status(500).json({
        error: mailError?.message || "Could not send restore verification code.",
      });
    }

    const challengeId = crypto.randomUUID();
    pendingLogins.set(challengeId, {
      userId: user._id.toString(),
      mailid: user.mailid,
      username: user.username,
      purpose: "restore",
      otp: String(otp),
      otpExpiry: Date.now() + OTP_EXPIRY_MS,
      otpRequestedAt: Date.now(),
      otpAttempts: 0,
    });

    return res.status(200).json({
      requiresLoginOtp: true,
      challengeId,
      mailid: user.mailid,
      purpose: "restore",
      message: `We sent a 6-digit restore code to ${user.mailid}. Enter it below to restore your account and sign in.`,
    });
  } catch (error) {
    console.error("Restore account error:", error);
    return res.status(500).json({ error: "Could not restore account. Please try again." });
  }
});

// 7. LOGIN / RESTORE STEP 2 — Verify 6-digit OTP and issue JWT
router.post("/verify-login-otp", async (req, res) => {
  try {
    cleanupExpiredPending();

    const challengeId = String(req.body?.challengeId || "").trim();
    const cleanOtp = String(req.body?.otp || "").trim();

    if (!challengeId || !/^\d{6}$/.test(cleanOtp)) {
      return res.status(400).json({ error: "Please enter the valid 6-digit verification code." });
    }

    const pending = pendingLogins.get(challengeId);
    if (!pending) {
      return res.status(400).json({
        code: "LOGIN_OTP_EXPIRED",
        error: "Your login verification session expired. Please log in again.",
      });
    }

    if (Date.now() > pending.otpExpiry) {
      pendingLogins.delete(challengeId);
      return res.status(400).json({
        code: "LOGIN_OTP_EXPIRED",
        error: "Login verification code expired. Please log in again.",
      });
    }

    if (pending.otp !== cleanOtp) {
      pending.otpAttempts += 1;
      if (pending.otpAttempts >= MAX_OTP_ATTEMPTS) {
        pendingLogins.delete(challengeId);
        return res.status(429).json({
          code: "LOGIN_OTP_EXPIRED",
          error: "Too many incorrect attempts. Please log in again.",
        });
      }
      return res.status(400).json({
        error: `Incorrect verification code. ${MAX_OTP_ATTEMPTS - pending.otpAttempts} attempt(s) left.`,
      });
    }

    const user = await User.findById(pending.userId);
    if (!user || user.isVerified === false) {
      pendingLogins.delete(challengeId);
      return res.status(404).json({
        code: "ACCOUNT_NOT_FOUND",
        error: "Account no longer exists. Please sign up.",
      });
    }

    const wasRestore = pending.purpose === "restore";
    if (wasRestore) {
      if (user.deletionScheduledFor && new Date() >= new Date(user.deletionScheduledFor)) {
        pendingLogins.delete(challengeId);
        await purgeUserCompletely(user._id);
        return res.status(410).json({
          error: "The 30-day restore window expired and this account was permanently deleted.",
        });
      }
      user.deletionScheduledFor = null;
      user.deletionRequestedAt = null;
      await user.save();
    } else if (user.deletionScheduledFor) {
      pendingLogins.delete(challengeId);
      return res.status(403).json({
        error: "Account is scheduled for deletion. Please restore it first.",
      });
    }

    pendingLogins.delete(challengeId);
    const token = generateToken(user);

    return res.status(200).json({
      message: wasRestore
        ? "Your account has been restored! Welcome back to Study Cafe."
        : "Login verified successfully.",
      token,
      user: sanitizeUser(user),
      restored: wasRestore,
    });
  } catch (error) {
    console.error("Verify login OTP error:", error);
    return res.status(500).json({ error: "Login verification failed. Please try again." });
  }
});

// 8. RESEND LOGIN / RESTORE OTP
router.post("/resend-login-otp", async (req, res) => {
  try {
    cleanupExpiredPending();

    const challengeId = String(req.body?.challengeId || "").trim();
    const pending = pendingLogins.get(challengeId);

    if (!pending || Date.now() > pending.otpExpiry) {
      if (challengeId) pendingLogins.delete(challengeId);
      return res.status(404).json({
        code: "LOGIN_OTP_EXPIRED",
        error: "Your login verification session expired. Please log in again.",
      });
    }

    const waitSecs = getCooldownSecondsLeft(pending.otpRequestedAt, OTP_COOLDOWN_MS);
    if (waitSecs > 0) {
      return res.status(429).json({
        error: `Please wait ${waitSecs} seconds before requesting another code.`,
      });
    }

    const otp = generateSixDigitOtp();
    await sendMail(pending.mailid, otp, pending.purpose);

    pending.otp = String(otp);
    pending.otpExpiry = Date.now() + OTP_EXPIRY_MS;
    pending.otpRequestedAt = Date.now();
    pending.otpAttempts = 0;

    return res.status(200).json({
      message: `A new 6-digit code was sent to ${pending.mailid}.`,
      mailid: pending.mailid,
    });
  } catch (error) {
    console.error("Resend login OTP error:", error);
    return res.status(500).json({
      error: error?.message || "Failed to resend verification code.",
    });
  }
});

// 9. CANCEL PENDING LOGIN CHALLENGE
router.post("/cancel-pending-login", (req, res) => {
  const payload = parseBeaconOrJsonBody(req.body);
  const challengeId = String(payload.challengeId || "").trim();
  if (challengeId) {
    pendingLogins.delete(challengeId);
  }
  return res.status(200).json({ ok: true });
});

// 10. CHECK AUTH / GET PROFILE (Protected)
router.get("/profile", authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select("-password -otp -otpExpiry");
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    return res.status(200).json({
      message: "Protected Route Accessed",
      user: sanitizeUser(user),
    });
  } catch (error) {
    console.error("Profile Error:", error);
    return res.status(500).json({ error: "Failed to fetch profile" });
  }
});

// 11. FORGOT PASSWORD (Send OTP)
router.post("/forgotpassword", async (req, res) => {
  try {
    const identifier = String(req.body?.username || req.body?.email || req.body?.identifier || "").trim();

    if (!identifier) {
      return res.status(400).json({ error: "Please enter your email or username." });
    }
    if (identifier.includes("@") && !EMAIL_REGEX.test(identifier)) {
      return res.status(400).json({ error: "Please enter a valid email address." });
    }

    const user = await findUserByIdentifier(identifier);
    if (!user || user.isVerified === false) {
      return res.status(404).json({
        code: "ACCOUNT_NOT_FOUND",
        error: "There is no account with this email or username. Please sign up first.",
      });
    }

    const waitSecs = getCooldownSecondsLeft(user.otpRequestedAt, OTP_COOLDOWN_MS);
    if (waitSecs > 0) {
      return res.status(429).json({
        error: `Please wait ${waitSecs} seconds before requesting another OTP.`,
      });
    }

    const otp = generateSixDigitOtp();
    user.otp = otp;
    user.otpPurpose = "password-reset";
    user.otpExpiry = new Date(Date.now() + OTP_EXPIRY_MS);
    user.otpRequestedAt = new Date();
    user.otpAttempts = 0;

    await sendMail(user.mailid, otp, "password-reset");
    await user.save();

    return res.status(200).json({
      message: `OTP sent to ${user.mailid}`,
      mailid: user.mailid,
      username: user.username,
    });
  } catch (error) {
    console.error("Forgot Password Error:", error);
    return res.status(500).json({
      error: error?.message || "Failed to send OTP email. Check email settings in server/.env.",
    });
  }
});

// 12. VERIFY PASSWORD RESET OTP
router.post("/verify-otp", async (req, res) => {
  try {
    const identifier = String(req.body?.username || req.body?.email || req.body?.identifier || "").trim();
    const cleanOtp = String(req.body?.otp || "").trim();

    if (!identifier || !/^\d{6}$/.test(cleanOtp)) {
      return res.status(400).json({ error: "Email/username and 6-digit OTP are required." });
    }

    const user = await findUserByIdentifier(identifier);
    if (!user || !user.otp || !user.otpExpiry || user.otpPurpose !== "password-reset") {
      return res.status(400).json({ error: "No active OTP request found. Please request a new one." });
    }

    if (new Date() > new Date(user.otpExpiry)) {
      user.otp = null;
      user.otpPurpose = null;
      user.otpExpiry = null;
      user.otpAttempts = 0;
      await user.save();
      return res.status(400).json({ error: "OTP has expired. Please request a new code." });
    }

    if (String(user.otp) !== cleanOtp) {
      user.otpAttempts = Number(user.otpAttempts || 0) + 1;
      if (user.otpAttempts >= MAX_OTP_ATTEMPTS) {
        user.otp = null;
        user.otpPurpose = null;
        user.otpExpiry = null;
        user.otpAttempts = 0;
        await user.save();
        return res.status(429).json({ error: "Too many wrong attempts. Request a new OTP." });
      }
      await user.save();
      return res.status(400).json({
        error: `Invalid OTP code. ${MAX_OTP_ATTEMPTS - user.otpAttempts} attempt(s) left.`,
      });
    }

    return res.status(200).json({ message: "OTP verified successfully" });
  } catch (error) {
    console.error("Verify OTP Error:", error);
    return res.status(500).json({ error: "OTP verification failed." });
  }
});

// 13. RESET PASSWORD (Min 8 characters)
router.post("/reset-password", async (req, res) => {
  try {
    const identifier = String(req.body?.username || req.body?.email || req.body?.identifier || "").trim();
    const cleanOtp = String(req.body?.otp || "").trim();
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

    if (!identifier || !/^\d{6}$/.test(cleanOtp) || !newPassword) {
      return res.status(400).json({ error: "All fields are required (including a 6-digit OTP)." });
    }

    if (!newPassword.trim() || newPassword.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        error: `New password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
      });
    }

    const user = await findUserByIdentifier(identifier);
    if (!user || !user.otp || !user.otpExpiry || user.otpPurpose !== "password-reset") {
      return res.status(400).json({ error: "Session expired or no active OTP. Please request a new one." });
    }

    if (new Date() > new Date(user.otpExpiry)) {
      user.otp = null;
      user.otpPurpose = null;
      user.otpExpiry = null;
      user.otpAttempts = 0;
      await user.save();
      return res.status(400).json({ error: "OTP has expired. Please request a new code." });
    }

    if (String(user.otp) !== cleanOtp) {
      user.otpAttempts = Number(user.otpAttempts || 0) + 1;
      if (user.otpAttempts >= MAX_OTP_ATTEMPTS) {
        user.otp = null;
        user.otpPurpose = null;
        user.otpExpiry = null;
        user.otpAttempts = 0;
        await user.save();
        return res.status(429).json({ error: "Too many wrong attempts. Request a new OTP." });
      }
      await user.save();
      return res.status(400).json({
        error: `Invalid OTP code. ${MAX_OTP_ATTEMPTS - user.otpAttempts} attempt(s) left.`,
      });
    }

    user.password = await bcrypt.hash(newPassword, 11);
    user.otp = null;
    user.otpPurpose = null;
    user.otpExpiry = null;
    user.otpAttempts = 0;
    await user.save();

    return res.status(200).json({
      message: "Password reset successful! You can now log in.",
    });
  } catch (error) {
    console.error("Reset Password Error:", error);
    return res.status(500).json({ error: "Password reset failed." });
  }
});

module.exports = router;
module.exports.sanitizeUser = sanitizeUser;
