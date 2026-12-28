const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: [true, "Username is required"],
      unique: true,
      trim: true,
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [8, "Password must be at least 8 characters long"],
    },
    mailid: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    displayName: {
      type: String,
      trim: true,
      maxlength: 60,
      default: "",
    },
    avatarUrl: {
      type: String,
      default: "",
    },
    avatarPublicId: {
      type: String,
      default: "",
    },
    birthdate: {
      type: String,
      default: "",
    },
    age: {
      type: Number,
      default: null,
    },
    gender: {
      type: String,
      default: "",
    },
    country: {
      type: String,
      default: "",
    },
    timezone: {
      type: String,
      default: "Asia/Kolkata",
    },
    profileCompleted: {
      type: Boolean,
      default: false,
    },
    theme: {
      type: String,
      default: "cafe-mocha",
    },
    settings: {
      type: Object,
      default: {
        themeMode: "manual",
        manualTheme: "cafe-mocha",
        plan: "free",
        activityPresence: {
          showStudyStatus: true,
          showFocusTimer: true,
          showSpotify: false,
          showVoiceRoom: true,
          spotifyOnDashboard: true,
          spotifyOnProfile: false,
          visibility: "private",
        },
        privacy: {
          allowFriendRequests: true,
          shareStudyStats: false,
        },
      },
    },
    profileData: {
      type: Object,
      default: {},
    },
    usernameChanges: {
      date: { type: String, default: "" },
      count: { type: Number, default: 0 },
    },
    otp: {
      type: Number,
      default: null,
    },
    otpPurpose: {
      type: String,
      enum: ["verification", "password-reset", null],
      default: null,
    },
    otpExpiry: {
      type: Date,
      default: null,
    },
    otpRequestedAt: {
      type: Date,
      default: null,
    },
    otpAttempts: {
      type: Number,
      default: 0,
    },
    deletionRequestedAt: {
      type: Date,
      default: null,
    },
    deletionScheduledFor: {
      type: Date,
      default: null,
      index: true,
    },
  },
  { timestamps: true, minimize: false }
);

module.exports = mongoose.model("USER", userSchema);
