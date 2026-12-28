const mongoose = require("mongoose");

const scheduleSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "USER",
      required: true,
      unique: true,
      index: true,
    },
    weekdayTable: {
      type: Object,
      default: null,
    },
    weekendTable: {
      type: Object,
      default: null,
    },
    weekdayRoutine: {
      type: Array,
      default: null,
    },
    weekendRoutine: {
      type: Array,
      default: null,
    },
    templates: {
      type: Array,
      default: [],
    },
    studyHabits: {
      type: Array,
      default: [],
    },
    routineHabits: {
      type: Array,
      default: [],
    },
    subjectsTracker: {
      type: Array,
      default: [],
    },
  },
  { timestamps: true, minimize: false }
);

module.exports = mongoose.model("Schedule", scheduleSchema);
