const express = require("express");
const auth = require("../middleware/authMiddleware");
const YearlyGoalTracker = require("../models/YearlyGoalTracker");

const router = express.Router();
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];
const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const REVIEW_FIELDS = ["wins", "obstacles", "lessons", "priority", "support"];
const GOAL_TEXT_LIMITS = {
  lifeArea: 80,
  goal: 250,
  why: 500,
  measure: 300,
  startDate: 10,
  targetDate: 10,
  nextAction: 300
};
const MONTHLY_TEXT_LIMITS = {
  monthlyGoal: 300,
  outcome: 760,
  actions: 1210,
  notes: 1210
};
const LEGACY_MONTHLY_TEXT_LIMITS = {
  goalId: 5,
  outcome: 250,
  actions: 400,
  notes: 400
};
const REVIEW_TEXT_LIMIT = 600;
const GOAL_ID_PATTERN = /^G-(?:0[1-9]|1\d|20)$/;
const LEGACY_GOAL_ID_PATTERN = /^(?:|G-(?:0[1-9]|1\d|20))$/;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isText(value, maxLength) {
  return typeof value === "string" && value.length <= maxLength;
}

function isDate(value) {
  if (value === "") return true;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isCount(value, max = 3000000) {
  return value === "" || (Number.isInteger(value) && value >= 0 && value <= max);
}

function sanitizeTrackerData(data) {
  if (!isRecord(data) || ![1, 2, 3, 4].includes(data.version) ||
      !Array.isArray(data.goals) || data.goals.length !== 20 ||
      !Array.isArray(data.monthly) || data.monthly.length !== (data.version >= 3 ? 12 : 36) ||
      !Array.isArray(data.habits) || data.habits.length !== 8 ||
      !Array.isArray(data.reviews) || data.reviews.length !== 4) {
    return null;
  }
  const isLegacyData = data.version === 1;
  const isPerGoalData = data.version === 4;

  const goals = [];
  for (let index = 0; index < data.goals.length; index += 1) {
    const goal = data.goals[index];
    if (!isRecord(goal) || goal.id !== `G-${String(index + 1).padStart(2, "0")}` ||
        !Object.entries(GOAL_TEXT_LIMITS).every(([field, limit]) => isText(goal[field], limit)) ||
        !isDate(goal.startDate) || !isDate(goal.targetDate) ||
        !Number.isInteger(goal.progress) || goal.progress < 0 || goal.progress > 100) {
      return null;
    }
    goals.push({
      id: goal.id,
      lifeArea: goal.lifeArea,
      goal: goal.goal,
      why: goal.why,
      measure: goal.measure,
      startDate: goal.startDate,
      targetDate: goal.targetDate,
      progress: goal.progress,
      nextAction: goal.nextAction
    });
  }

  const monthly = [];
  if (isPerGoalData) {
    for (let index = 0; index < data.monthly.length; index += 1) {
      const entry = data.monthly[index];
      if (!isRecord(entry) || entry.month !== MONTHS[index] ||
          !Array.isArray(entry.goalIds) || entry.goalIds.length > 20 ||
          !entry.goalIds.every((goalId) => typeof goalId === "string" && GOAL_ID_PATTERN.test(goalId)) ||
          new Set(entry.goalIds).size !== entry.goalIds.length ||
          !isRecord(entry.goalProgress) || Object.entries(entry.goalProgress).length > 21 ||
          !Object.entries(entry.goalProgress).every(([goalId, progress]) =>
            (goalId === "_unassigned" || GOAL_ID_PATTERN.test(goalId)) &&
            isRecord(progress) &&
            Object.entries(MONTHLY_TEXT_LIMITS).every(([field, limit]) => isText(progress[field], limit)) &&
            isCount(progress.planned) && isCount(progress.completed) &&
            Array.isArray(progress.dailyProgress) && progress.dailyProgress.length === MONTH_LENGTHS[index] &&
            progress.dailyProgress.every((checked) => typeof checked === "boolean"))) {
        return null;
      }
      monthly.push({
        month: entry.month,
        goalIds: [...entry.goalIds],
        goalProgress: Object.fromEntries(Object.entries(entry.goalProgress).map(([goalId, progress]) =>
          [goalId, { ...progress, dailyProgress: [...progress.dailyProgress] }]))
      });
    }
  } else if (data.version === 3) {
    for (let index = 0; index < data.monthly.length; index += 1) {
      const entry = data.monthly[index];
      if (!isRecord(entry) || entry.month !== MONTHS[index] ||
          !Array.isArray(entry.goalIds) || entry.goalIds.length > 20 ||
          !entry.goalIds.every((goalId) => typeof goalId === "string" && GOAL_ID_PATTERN.test(goalId)) ||
          new Set(entry.goalIds).size !== entry.goalIds.length ||
          !Object.entries({ outcome: 760, actions: 1210, notes: 1210 })
            .every(([field, limit]) => isText(entry[field], limit)) ||
          !isCount(entry.planned) || !isCount(entry.completed) ||
          !Array.isArray(entry.dailyProgress) || entry.dailyProgress.length !== MONTH_LENGTHS[index] ||
          !entry.dailyProgress.every((checked) => typeof checked === "boolean")) {
        return null;
      }
      const goalId = entry.goalIds[0] || "_unassigned";
      monthly.push({
        month: entry.month,
        goalIds: [...entry.goalIds],
        goalProgress: {
          [goalId]: {
            monthlyGoal: "",
            outcome: entry.outcome,
            actions: entry.actions,
            planned: entry.planned,
            completed: entry.completed,
            notes: entry.notes,
            dailyProgress: [...entry.dailyProgress]
          }
        }
      });
    }
  } else {
    for (let monthIndex = 0; monthIndex < MONTHS.length; monthIndex += 1) {
      const entries = data.monthly.slice(monthIndex * 3, monthIndex * 3 + 3);
      if (!entries.every((entry) => isRecord(entry) && entry.month === MONTHS[monthIndex] &&
          Object.entries(LEGACY_MONTHLY_TEXT_LIMITS).every(([field, limit]) => isText(entry[field], limit)) &&
          LEGACY_GOAL_ID_PATTERN.test(entry.goalId) &&
          isCount(entry.planned, 1000000) && isCount(entry.completed, 1000000) &&
          (isLegacyData || (Array.isArray(entry.dailyProgress) &&
            entry.dailyProgress.length === MONTH_LENGTHS[monthIndex] &&
            entry.dailyProgress.every((checked) => typeof checked === "boolean"))))) {
        return null;
      }
      const goalProgress = {};
      entries.forEach((entry) => {
        const goalId = entry.goalId || "_unassigned";
        const progress = goalProgress[goalId] || (goalProgress[goalId] = {
          monthlyGoal: "",
          outcome: "",
          actions: "",
          planned: "",
          completed: "",
          notes: "",
          dailyProgress: Array(MONTH_LENGTHS[monthIndex]).fill(false)
        });
        ["outcome", "actions", "notes"].forEach((field) => {
          if (entry[field]) progress[field] = progress[field] ? `${progress[field]}\n${entry[field]}` : entry[field];
        });
        ["planned", "completed"].forEach((field) => {
          if (entry[field] !== "") progress[field] = (progress[field] === "" ? 0 : progress[field]) + entry[field];
        });
        if (!isLegacyData) {
          entry.dailyProgress.forEach((checked, dayIndex) => {
            progress.dailyProgress[dayIndex] = progress.dailyProgress[dayIndex] || checked;
          });
        }
      });
      monthly.push({
        month: MONTHS[monthIndex],
        goalIds: [...new Set(entries.flatMap((entry) => entry.goalId ? [entry.goalId] : []))],
        goalProgress
      });
    }
  }

  const habits = [];
  for (const habit of data.habits) {
    if (!isRecord(habit) || !isText(habit.name, 80) ||
        !Array.isArray(habit.months) || habit.months.length !== 12 ||
        !habit.months.every((days, index) =>
          Number.isInteger(days) && days >= 0 && days <= MONTH_LENGTHS[index])) {
      return null;
    }
    const daily = isLegacyData
      ? MONTHS.map((_, monthIndex) => Array(MONTH_LENGTHS[monthIndex]).fill(false))
      : habit.daily;
    if (!Array.isArray(daily) || daily.length !== 12 ||
        !daily.every((monthDays, index) => Array.isArray(monthDays) &&
          monthDays.length === MONTH_LENGTHS[index] &&
          monthDays.every((checked) => typeof checked === "boolean"))) {
      return null;
    }
    habits.push({
      name: habit.name,
      months: [...habit.months],
      daily: daily.map((monthDays) => [...monthDays])
    });
  }

  const reviews = [];
  for (let index = 0; index < data.reviews.length; index += 1) {
    const review = data.reviews[index];
    if (!isRecord(review) || !REVIEW_FIELDS.every((field) => isText(review[field], REVIEW_TEXT_LIMIT))) {
      return null;
    }
    reviews.push(Object.fromEntries(REVIEW_FIELDS.map((field) => [field, review[field]])));
  }

  return { version: 4, goals, monthly, habits, reviews };
}

router.get("/", auth, async (req, res) => {
  try {
    const tracker = await YearlyGoalTracker.findOne({ user: req.user._id }).lean();
    const data = tracker ? sanitizeTrackerData(tracker.data) : null;
    if (tracker && !data) {
      return res.status(500).json({
        success: false,
        message: "Your saved tracker data could not be read."
      });
    }
    if (tracker && tracker.data.version !== 4) {
      await YearlyGoalTracker.findOneAndUpdate(
        { user: req.user._id },
        { $set: { data } },
        { new: true, runValidators: true }
      );
    }
    return res.json({
      success: true,
      userId: String(req.user._id),
      data
    });
  } catch (error) {
    console.error("Load yearly goal tracker error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not load your saved tracker."
    });
  }
});

router.put("/", auth, async (req, res) => {
  const data = sanitizeTrackerData(req.body && req.body.data);
  if (!data) {
    return res.status(400).json({
      success: false,
      message: "Tracker data is invalid. Check the fields and try again."
    });
  }

  try {
    let tracker;
    try {
      tracker = await YearlyGoalTracker.findOneAndUpdate(
        { user: req.user._id },
        { $set: { data } },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
      tracker = await YearlyGoalTracker.findOneAndUpdate(
        { user: req.user._id },
        { $set: { data } },
        { new: true, runValidators: true }
      );
    }
    return res.json({
      success: true,
      userId: String(req.user._id),
      data: tracker.data
    });
  } catch (error) {
    console.error("Save yearly goal tracker error:", error);
    return res.status(500).json({
      success: false,
      message: "Could not save your tracker. Your local copy is still available."
    });
  }
});

module.exports = router;
