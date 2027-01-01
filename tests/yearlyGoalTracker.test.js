const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const YearlyGoalTracker = require("../models/YearlyGoalTracker");

const authPath = require.resolve("../middleware/authMiddleware");
const routesPath = require.resolve("../routes/yearlyGoalTracker.routes");
const originalAuthModule = require.cache[authPath];
require.cache[authPath] = {
  id: authPath,
  filename: authPath,
  loaded: true,
  exports: (req, res, next) => {
    req.user = { _id: "user-123" };
    next();
  }
};
delete require.cache[routesPath];
const yearlyGoalTrackerRoutes = require("../routes/yearlyGoalTracker.routes");
delete require.cache[authPath];
if (originalAuthModule) {
  require.cache[authPath] = originalAuthModule;
}

const months = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];
const monthLengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

function makeTrackerData() {
  return {
    version: 4,
    goals: Array.from({ length: 20 }, (_, index) => ({
      id: `G-${String(index + 1).padStart(2, "0")}`,
      lifeArea: "",
      goal: "",
      why: "",
      measure: "",
      startDate: "",
      targetDate: "",
      progress: 0,
      nextAction: ""
    })),
    monthly: months.map((month) => ({
      month,
      goalIds: [],
      goalProgress: {}
    })),
    habits: Array.from({ length: 8 }, (_, index) => ({
      name: `Habit ${index + 1}`,
      months: Array(12).fill(0),
      daily: months.map((_, monthIndex) => Array(monthLengths[monthIndex]).fill(false))
    })),
    reviews: Array.from({ length: 4 }, () => ({
      wins: "",
      obstacles: "",
      lessons: "",
      priority: "",
      support: ""
    }))
  };
}

function makeLegacyTrackerData() {
  const data = makeTrackerData();
  data.version = 1;
  data.monthly = months.flatMap((month) => Array.from({ length: 3 }, () => ({
    month,
    goalId: "",
    outcome: "",
    actions: "",
    planned: "",
    completed: "",
    notes: ""
  })));
  data.monthly[0].goalId = "G-01";
  data.monthly[0].outcome = "First outcome";
  data.monthly[0].planned = 2;
  data.monthly[0].completed = 1;
  data.monthly[1].goalId = "G-02";
  data.monthly[1].outcome = "Second outcome";
  data.monthly[1].planned = 3;
  data.monthly[1].completed = 2;
  data.habits.forEach((habit) => delete habit.daily);
  data.habits[0].months[0] = 15;
  return data;
}

function makeDailyTrackerData() {
  const data = makeLegacyTrackerData();
  data.version = 2;
  data.monthly.forEach((entry, index) => {
    const monthIndex = Math.floor(index / 3);
    entry.dailyProgress = Array(monthLengths[monthIndex]).fill(false);
    if (index === 0) entry.dailyProgress[0] = true;
    if (index === 1) entry.dailyProgress[1] = true;
  });
  data.habits.forEach((habit) => {
    habit.daily = months.map((_, monthIndex) => Array(monthLengths[monthIndex]).fill(false));
  });
  data.habits[0].daily[0][4] = true;
  return data;
}

function makeSharedMonthlyTrackerData() {
  const data = makeTrackerData();
  data.version = 3;
  data.monthly = months.map((month, monthIndex) => ({
    month,
    goalIds: monthIndex === 0 ? ["G-01", "G-02"] : [],
    outcome: monthIndex === 0 ? "Shared prior outcome" : "",
    actions: monthIndex === 0 ? "Shared prior actions" : "",
    planned: monthIndex === 0 ? 6 : "",
    completed: monthIndex === 0 ? 4 : "",
    notes: monthIndex === 0 ? "Shared prior notes" : "",
    dailyProgress: Array(monthLengths[monthIndex]).fill(false)
  }));
  return data;
}

test("authenticated tracker API loads and saves only the current user's validated data", async (t) => {
  const originalFindOne = YearlyGoalTracker.findOne;
  const originalFindOneAndUpdate = YearlyGoalTracker.findOneAndUpdate;
  const trackerData = makeTrackerData();
  const writes = [];
  YearlyGoalTracker.findOne = (filter) => {
    assert.deepEqual(filter, { user: "user-123" });
    return { lean: async () => ({ data: trackerData }) };
  };
  YearlyGoalTracker.findOneAndUpdate = async (filter, update, options) => {
    writes.push({ filter, update, options });
    return { data: update.$set.data };
  };

  const app = express();
  app.use(express.json());
  app.use("/api/yearly-goals", yearlyGoalTrackerRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    YearlyGoalTracker.findOne = originalFindOne;
    YearlyGoalTracker.findOneAndUpdate = originalFindOneAndUpdate;
  });

  const url = `http://127.0.0.1:${server.address().port}/api/yearly-goals`;
  const headers = { "Content-Type": "application/json" };
  const loadResponse = await fetch(url, { headers });
  assert.equal(loadResponse.status, 200);
  assert.deepEqual(await loadResponse.json(), {
    success: true,
    userId: "user-123",
    data: trackerData
  });

  const updatedData = makeTrackerData();
  updatedData.goals[0].goal = "Read 12 books";
  updatedData.goals[0].progress = 25;
  updatedData.monthly[0].goalIds = ["G-01"];
  updatedData.monthly[0].goalProgress["G-01"] = {
    monthlyGoal: "Read one book",
    outcome: "Finish the first book",
    actions: "Read 20 pages daily",
    planned: 20,
    completed: 8,
    notes: "Keep reading before bed",
    dailyProgress: Array(monthLengths[0]).fill(false)
  };
  updatedData.monthly[0].goalProgress["G-01"].dailyProgress[0] = true;
  const saveResponse = await fetch(url, {
    method: "PUT",
    headers,
    body: JSON.stringify({ data: updatedData })
  });
  assert.equal(saveResponse.status, 200);
  assert.deepEqual(await saveResponse.json(), {
    success: true,
    userId: "user-123",
    data: updatedData
  });
  assert.deepEqual(writes, [{
    filter: { user: "user-123" },
    update: { $set: { data: updatedData } },
    options: { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  }]);

  const invalidData = makeTrackerData();
  invalidData.goals[0].progress = 101;
  const invalidResponse = await fetch(url, {
    method: "PUT",
    headers,
    body: JSON.stringify({ data: invalidData })
  });
  assert.equal(invalidResponse.status, 400);
  assert.equal(writes.length, 1);
});

test("loading shared monthly progress moves it to the first linked goal during migration", async (t) => {
  const originalFindOne = YearlyGoalTracker.findOne;
  const originalFindOneAndUpdate = YearlyGoalTracker.findOneAndUpdate;
  const oldData = makeSharedMonthlyTrackerData();
  let migratedData;
  YearlyGoalTracker.findOne = () => ({ lean: async () => ({ data: oldData }) });
  YearlyGoalTracker.findOneAndUpdate = async (filter, update) => {
    assert.deepEqual(filter, { user: "user-123" });
    migratedData = update.$set.data;
    return { data: migratedData };
  };

  const app = express();
  app.use(express.json());
  app.use("/api/yearly-goals", yearlyGoalTrackerRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    YearlyGoalTracker.findOne = originalFindOne;
    YearlyGoalTracker.findOneAndUpdate = originalFindOneAndUpdate;
  });

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/yearly-goals`);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.data.version, 4);
  assert.equal(result.data.monthly[0].goalProgress["G-01"].monthlyGoal, "");
  assert.equal(result.data.monthly[0].goalProgress["G-01"].outcome, "Shared prior outcome");
  assert.equal(result.data.monthly[0].goalProgress["G-01"].planned, 6);
  assert.equal(result.data.monthly[0].goalProgress["G-02"], undefined);
  assert.deepEqual(migratedData, result.data);
});

test("loading legacy tracker records merges each month's rows without inventing daily check-ins", async (t) => {
  const originalFindOne = YearlyGoalTracker.findOne;
  const originalFindOneAndUpdate = YearlyGoalTracker.findOneAndUpdate;
  const legacyData = makeLegacyTrackerData();
  const migrations = [];
  YearlyGoalTracker.findOne = () => ({ lean: async () => ({ data: legacyData }) });
  YearlyGoalTracker.findOneAndUpdate = async (filter, update, options) => {
    migrations.push({ filter, update, options });
    return { data: update.$set.data };
  };

  const app = express();
  app.use(express.json());
  app.use("/api/yearly-goals", yearlyGoalTrackerRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    YearlyGoalTracker.findOne = originalFindOne;
    YearlyGoalTracker.findOneAndUpdate = originalFindOneAndUpdate;
  });

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/yearly-goals`);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.data.version, 4);
  assert.equal(result.data.habits[0].months[0], 15);
  assert.equal(result.data.habits[0].daily[0].length, 31);
  assert.equal(result.data.habits[0].daily[0].some(Boolean), false);
  assert.equal(result.data.monthly[0].goalProgress["G-01"].dailyProgress.length, 31);
  assert.equal(result.data.monthly[0].goalProgress["G-01"].dailyProgress.some(Boolean), false);
  assert.deepEqual(result.data.monthly[0].goalIds, ["G-01", "G-02"]);
  assert.equal(result.data.monthly[0].goalProgress["G-01"].outcome, "First outcome");
  assert.equal(result.data.monthly[0].goalProgress["G-01"].planned, 2);
  assert.equal(result.data.monthly[0].goalProgress["G-01"].completed, 1);
  assert.equal(result.data.monthly[0].goalProgress["G-02"].outcome, "Second outcome");
  assert.equal(result.data.monthly[0].goalProgress["G-02"].planned, 3);
  assert.equal(result.data.monthly[0].goalProgress["G-02"].completed, 2);
  assert.equal(migrations.length, 1);
  assert.deepEqual(migrations[0].filter, { user: "user-123" });
});

test("loading daily-check-in tracker records merges rows and preserves checked dates", async (t) => {
  const originalFindOne = YearlyGoalTracker.findOne;
  const originalFindOneAndUpdate = YearlyGoalTracker.findOneAndUpdate;
  const oldData = makeDailyTrackerData();
  let migratedData;
  YearlyGoalTracker.findOne = () => ({ lean: async () => ({ data: oldData }) });
  YearlyGoalTracker.findOneAndUpdate = async (filter, update) => {
    assert.deepEqual(filter, { user: "user-123" });
    migratedData = update.$set.data;
    return { data: migratedData };
  };

  const app = express();
  app.use(express.json());
  app.use("/api/yearly-goals", yearlyGoalTrackerRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    YearlyGoalTracker.findOne = originalFindOne;
    YearlyGoalTracker.findOneAndUpdate = originalFindOneAndUpdate;
  });

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/yearly-goals`);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.data.version, 4);
  assert.deepEqual(result.data.monthly[0].goalProgress["G-01"].dailyProgress.slice(0, 3), [true, false, false]);
  assert.deepEqual(result.data.monthly[0].goalProgress["G-02"].dailyProgress.slice(0, 3), [false, true, false]);
  assert.equal(result.data.habits[0].daily[0][4], true);
  assert.deepEqual(migratedData, result.data);
});
