const jwt = require("jsonwebtoken");
const User = require("../Models/userSchema");
require("dotenv").config();

const authMiddleware = async (req, res, next) => {
  let token = req.headers.authorization;

  if (!token) {
    return res.status(401).json({
      error: "Access denied. Please log in to continue.",
    });
  }

  if (token.startsWith("Bearer ")) {
    token = token.split(" ")[1];
  }

  try {
    const verified = jwt.verify(
      token,
      process.env.JWT_SECRET || "study_cafe_jwt_secret_key_2026"
    );

    const user = await User.findById(verified.userId).select(
      "_id username isVerified deletionScheduledFor"
    );
    if (!user) {
      return res.status(401).json({
        error: "Your session is no longer valid. Please log in again.",
      });
    }
    if (user.deletionScheduledFor) {
      return res.status(401).json({
        code: "ACCOUNT_SCHEDULED_DELETION",
        error: "This account is scheduled for deletion. Log in to restore it.",
      });
    }
    if (user.isVerified === false) {
      return res.status(403).json({
        code: "EMAIL_NOT_VERIFIED",
        error: "Please verify your email address to continue.",
      });
    }

    req.user = verified;
    return next();
  } catch {
    return res.status(401).json({
      error: "Invalid or expired session. Please log in again.",
    });
  }
};

module.exports = authMiddleware;
