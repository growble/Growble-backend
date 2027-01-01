(() => {
  "use strict";

  const STORAGE_KEY = "growble-yearly-goal-tracker-2027-v1";
  const MONTHS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const HABIT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const HABIT_MONTH_LENGTHS = MONTH_LENGTHS;
  const GOAL_FIELDS = ["lifeArea", "goal", "why", "measure", "startDate", "targetDate", "progress", "nextAction"];
  const MONTHLY_FIELDS = ["outcome", "actions", "planned", "completed", "notes"];
  const GOAL_ID_PATTERN = /^G-(?:0[1-9]|1\d|20)$/;
  const REVIEW_FIELDS = ["wins", "obstacles", "lessons", "priority", "support"];
  const GOAL_TEXT_LIMITS = { lifeArea: 80, goal: 250, why: 500, measure: 300, startDate: 10, targetDate: 10, nextAction: 300 };
  const MONTHLY_TEXT_LIMITS = { outcome: 760, actions: 1210, notes: 1210 };
  const REVIEW_TEXT_LIMIT = 600;
  const QUARTERS = ["Q1 (Jan–Mar)", "Q2 (Apr–Jun)", "Q3 (Jul–Sep)", "Q4 (Oct–Dec)"];
  const today = new Date();
  const todayDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const year = 2027;

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);

  function makeDefaultData() {
    return {
      version: 3,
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
      monthly: MONTHS.map((month, monthIndex) => ({
        month,
        goalIds: [],
        outcome: "",
        actions: "",
        planned: "",
        completed: "",
        notes: "",
        dailyProgress: Array(MONTH_LENGTHS[monthIndex]).fill(false)
      })),
      habits: Array.from({ length: 8 }, (_, index) => ({
        name: `Habit ${index + 1}`,
        months: Array(12).fill(0),
        daily: MONTHS.map((_, monthIndex) => Array(MONTH_LENGTHS[monthIndex]).fill(false))
      })),
      reviews: QUARTERS.map(() => Object.fromEntries(REVIEW_FIELDS.map((field) => [field, ""])))
    };
  }

  function validateData(value) {
    if (!value || ![1, 2, 3].includes(value.version) || !Array.isArray(value.goals) || value.goals.length !== 20 ||
        !Array.isArray(value.monthly) || !Array.isArray(value.habits) ||
        !Array.isArray(value.reviews) || value.reviews.length !== 4 ||
        value.habits.length !== 8 ||
        value.monthly.length !== (value.version === 3 ? 12 : 36)) {
      throw new Error("This file is not a valid Yearly Goal Tracker backup.");
    }
    const hasFields = (object, fields) => object && typeof object === "object" &&
      fields.every((field) => Object.prototype.hasOwnProperty.call(object, field));
    const isText = (object, limits) => Object.entries(limits).every(([field, maxLength]) =>
      typeof object[field] === "string" && object[field].length <= maxLength);
    const isCount = (value, max = 3000000) => value === "" ||
      (Number.isInteger(value) && value >= 0 && value <= max);
    const isDateOrEmpty = (value) => {
      if (value === "") return true;
      if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
      const parsed = new Date(`${value}T00:00:00.000Z`);
      return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
    };

    let data = value;
    if (value.version < 3) {
      const oldMonthlyTextLimits = { goalId: 5, outcome: 250, actions: 400, notes: 400 };
      const validOldRows = value.monthly.every((entry, index) => {
        const monthIndex = Math.floor(index / 3);
        return hasFields(entry, ["month", "goalId", "outcome", "actions", "planned", "completed", "notes"]) &&
          entry.month === MONTHS[monthIndex] &&
          isText(entry, oldMonthlyTextLimits) &&
          (entry.goalId === "" || GOAL_ID_PATTERN.test(entry.goalId)) &&
          isCount(entry.planned, 1000000) && isCount(entry.completed, 1000000) &&
          (value.version === 1 || (Array.isArray(entry.dailyProgress) &&
            entry.dailyProgress.length === MONTH_LENGTHS[monthIndex] &&
            entry.dailyProgress.every((checked) => typeof checked === "boolean")));
      });
      if (!validOldRows) {
        throw new Error("This file is incomplete or has an unsupported format.");
      }

      const monthly = MONTHS.map((month, monthIndex) => {
        const entries = value.monthly.slice(monthIndex * 3, monthIndex * 3 + 3);
        const dailyProgress = Array(MONTH_LENGTHS[monthIndex]).fill(false);
        if (value.version === 2) {
          entries.forEach((entry) => entry.dailyProgress.forEach((checked, dayIndex) => {
            dailyProgress[dayIndex] = dailyProgress[dayIndex] || checked;
          }));
        }
        const total = (field) => {
          const counts = entries.map((entry) => entry[field]).filter((count) => count !== "");
          return counts.length ? counts.reduce((sum, count) => sum + count, 0) : "";
        };
        const text = (field) => entries.map((entry) => entry[field]).filter(Boolean).join("\n");
        return {
          month,
          goalIds: [...new Set(entries.flatMap((entry) => entry.goalId ? [entry.goalId] : []))],
          outcome: text("outcome"),
          actions: text("actions"),
          planned: total("planned"),
          completed: total("completed"),
          notes: text("notes"),
          dailyProgress
        };
      });
      data = {
        ...value,
        version: 3,
        monthly,
        habits: value.habits.map((habit) => ({
          ...habit,
          daily: value.version === 1
            ? MONTHS.map((_, monthIndex) => Array(MONTH_LENGTHS[monthIndex]).fill(false))
            : habit && habit.daily
        }))
      };
    }

    if (!data.goals.every((goal, index) => hasFields(goal, ["id", ...GOAL_FIELDS]) &&
        goal.id === `G-${String(index + 1).padStart(2, "0")}` &&
        isText(goal, GOAL_TEXT_LIMITS) &&
        isDateOrEmpty(goal.startDate) && isDateOrEmpty(goal.targetDate) &&
        Number.isInteger(goal.progress) && goal.progress >= 0 && goal.progress <= 100) ||
        !data.monthly.every((entry, index) => hasFields(entry, ["month", "goalIds", ...MONTHLY_FIELDS, "dailyProgress"]) &&
          entry.month === MONTHS[index] &&
          Array.isArray(entry.goalIds) && entry.goalIds.length <= 20 &&
          entry.goalIds.every((goalId) => GOAL_ID_PATTERN.test(goalId)) &&
          new Set(entry.goalIds).size === entry.goalIds.length &&
          isText(entry, MONTHLY_TEXT_LIMITS) &&
          isCount(entry.planned) && isCount(entry.completed) &&
          Array.isArray(entry.dailyProgress) &&
          entry.dailyProgress.length === MONTH_LENGTHS[index] &&
          entry.dailyProgress.every((checked) => typeof checked === "boolean")) ||
        !data.habits.every((habit) => hasFields(habit, ["name", "months", "daily"]) &&
          typeof habit.name === "string" && habit.name.length <= 80 &&
          Array.isArray(habit.months) && habit.months.length === 12 &&
          habit.months.every((days, index) => Number.isInteger(days) && days >= 0 && days <= HABIT_MONTH_LENGTHS[index]) &&
          Array.isArray(habit.daily) && habit.daily.length === 12 &&
          habit.daily.every((monthDays, index) => Array.isArray(monthDays) &&
            monthDays.length === MONTH_LENGTHS[index] && monthDays.every((checked) => typeof checked === "boolean"))) ||
        !data.reviews.every((review) => hasFields(review, REVIEW_FIELDS) &&
          REVIEW_FIELDS.every((field) => typeof review[field] === "string" && review[field].length <= REVIEW_TEXT_LIMIT))) {
      throw new Error("This file is incomplete or has an unsupported format.");
    }
    return data;
  }

  const ANONYMOUS_STORAGE_KEY = `${STORAGE_KEY}-anonymous-v1`;
  const STORAGE_OWNER_KEY = `${STORAGE_KEY}-owner`;
  const saveState = document.getElementById("saveState");
  const loginLink = document.getElementById("loginLink");
  function getToken() {
    try {
      return localStorage.getItem("token");
    } catch (error) {
      console.error("Could not read the login session:", error);
      return null;
    }
  }

  function readStoredData(key) {
    try {
      const stored = localStorage.getItem(key);
      return stored ? validateData(JSON.parse(stored)) : null;
    } catch (error) {
      console.error("Could not read saved goal tracker data:", error);
      return null;
    }
  }

  function readStorageValue(key) {
    try {
      return localStorage.getItem(key);
    } catch (error) {
      console.error("Could not read goal tracker storage metadata:", error);
      return null;
    }
  }

  const initialToken = getToken();
  const existingOwner = readStorageValue(STORAGE_OWNER_KEY);
  const legacyData = readStoredData(STORAGE_KEY);
  const anonymousData = readStoredData(ANONYMOUS_STORAGE_KEY) || (!existingOwner ? legacyData : null);
  let data = initialToken ? makeDefaultData() : (anonymousData || makeDefaultData());
  let currentUserId = null;
  let activeToken = initialToken;
  let accountSyncReady = false;
  let saveTimer = null;
  let remoteWrites = Promise.resolve();

  function userStorageKey(userId) {
    return `${STORAGE_KEY}-user-${encodeURIComponent(userId)}`;
  }

  function userSyncStateKey(userId) {
    return `${userStorageKey(userId)}-sync-state`;
  }

  function hasPendingLocalSync(userId) {
    try {
      const state = readStorageValue(userSyncStateKey(userId));
      return state ? JSON.parse(state).pending === true : false;
    } catch (error) {
      console.error("Could not read the tracker sync state:", error);
      return false;
    }
  }

  function saveLocalCopy(pendingSync = false) {
    const key = currentUserId ? userStorageKey(currentUserId) : ANONYMOUS_STORAGE_KEY;
    try {
      localStorage.setItem(key, JSON.stringify(data));
      if (currentUserId) {
        localStorage.setItem(userSyncStateKey(currentUserId), JSON.stringify({ pending: pendingSync }));
      }
      return true;
    } catch (error) {
      console.error("Could not save the local goal tracker copy:", error);
      return false;
    }
  }

  async function requestAccountTracker(method, token, snapshot) {
    const options = {
      method,
      headers: { Authorization: `Bearer ${token}` }
    };
    if (snapshot) {
      options.headers["Content-Type"] = "application/json";
      options.body = JSON.stringify({ data: snapshot });
    }
    const response = await fetch("/api/yearly-goals", options);
    let result = null;
    try {
      result = await response.json();
    } catch (error) {
      throw new Error("The tracker service returned an unreadable response.");
    }
    if (!response.ok) {
      throw new Error(result && result.message ? result.message : `Tracker request failed (${response.status}).`);
    }
    return result;
  }

  function setTrackerDisabled(disabled) {
    document.querySelectorAll(
      "#panel-goals input, #panel-goals select, #panel-goals textarea, " +
      "#panel-monthly input, #panel-monthly select, #panel-monthly textarea, " +
      "#panel-habits input, #panel-habits select, #panel-habits textarea, " +
      "#panel-reviews input, #panel-reviews select, #panel-reviews textarea, " +
      "#exportButton, #importButton, #importFile, #resetButton"
    ).forEach((control) => {
      control.disabled = disabled;
    });
  }

  function scheduleAccountSave() {
    if (!currentUserId || !accountSyncReady) return;
    clearTimeout(saveTimer);
    saveState.textContent = "Saved on this device — syncing to your account…";
    saveState.dataset.error = "false";
    const snapshot = JSON.parse(JSON.stringify(data));
    const token = activeToken;
    const userId = currentUserId;
    saveTimer = setTimeout(() => {
      remoteWrites = remoteWrites.catch(() => {}).then(async () => {
        const result = await requestAccountTracker("PUT", token, snapshot);
        if (result.userId !== userId) throw new Error("Tracker was saved to an unexpected account.");
        if (activeToken === token && currentUserId === userId) {
          const currentSnapshot = JSON.stringify(snapshot) === JSON.stringify(data);
          if (currentSnapshot) saveLocalCopy(false);
          saveState.textContent = currentSnapshot
            ? "Synced to your Growble account"
            : "Saved on this device — syncing latest changes…";
          saveState.dataset.error = "false";
        }
      }).catch((error) => {
        if (activeToken === token && currentUserId === userId) {
          saveState.textContent = `Could not sync — ${error.message} Your local copy is saved.`;
          saveState.dataset.error = "true";
        }
        console.error("Could not sync the goal tracker:", error);
      });
    }, 650);
  }

  function persist() {
    const savedLocally = saveLocalCopy(Boolean(currentUserId && accountSyncReady));
    if (currentUserId && accountSyncReady) {
      scheduleAccountSave();
    } else if (!getToken()) {
      saveState.textContent = savedLocally
        ? "Saved in this browser — log in to sync"
        : "Could not save — download a backup";
      saveState.dataset.error = String(!savedLocally);
    }
  }

  async function loadAccountTracker(token) {
    try {
      const result = await requestAccountTracker("GET", token);
      if (getToken() !== token) return;
      if (!result || typeof result.userId !== "string" || !result.userId) {
        throw new Error("Your account could not be identified.");
      }

      const userId = result.userId;
      const serverData = result.data === null ? null : validateData(result.data);
      const cachedUserData = readStoredData(userStorageKey(userId));
      const pendingLocalSync = cachedUserData && hasPendingLocalSync(userId);
      const owner = readStorageValue(STORAGE_OWNER_KEY);
      const unclaimedLocalData = owner && owner !== userId ? null : (anonymousData || legacyData);
      const needsSync = !serverData || result.data.version !== 3 || Boolean(pendingLocalSync);
      data = pendingLocalSync
        ? cachedUserData
        : (serverData || cachedUserData || unclaimedLocalData || makeDefaultData());
      currentUserId = userId;
      activeToken = token;
      accountSyncReady = true;
      try {
        localStorage.setItem(STORAGE_OWNER_KEY, userId);
      } catch (error) {
        console.error("Could not mark the local tracker owner:", error);
      }

      renderAll();
      setTrackerDisabled(false);
      loginLink.hidden = true;
      saveLocalCopy(needsSync);
      if (!needsSync) {
        saveState.textContent = "Synced to your Growble account";
        saveState.dataset.error = "false";
        return;
      }

      saveState.textContent = "Saving your tracker to your Growble account…";
      const initialSnapshot = JSON.parse(JSON.stringify(data));
      const initialWrite = remoteWrites.catch(() => {})
        .then(() => requestAccountTracker("PUT", token, initialSnapshot));
      remoteWrites = initialWrite.catch(() => {});
      try {
        const saved = await initialWrite;
        if (getToken() === token && currentUserId === userId && saved.userId === userId) {
          const currentSnapshot = JSON.stringify(initialSnapshot) === JSON.stringify(data);
          if (currentSnapshot) saveLocalCopy(false);
          saveState.textContent = currentSnapshot
            ? "Synced to your Growble account"
            : "Saved on this device — syncing latest changes…";
          saveState.dataset.error = "false";
        }
      } catch (error) {
        if (getToken() === token && currentUserId === userId) {
          saveState.textContent = `Could not sync — ${error.message} Your local copy is saved.`;
          saveState.dataset.error = "true";
        }
        console.error("Could not migrate the goal tracker to the account:", error);
      }
    } catch (error) {
      if (getToken() !== token) return;
      accountSyncReady = false;
      currentUserId = null;
      setTrackerDisabled(true);
      loginLink.hidden = false;
      loginLink.textContent = "Log in again";
      saveState.textContent = `Could not load your account tracker — ${error.message}`;
      saveState.dataset.error = "true";
      console.error("Could not load the account goal tracker:", error);
    }
  }

  function activateSession(token) {
    clearTimeout(saveTimer);
    currentUserId = null;
    accountSyncReady = false;
    activeToken = token;
    if (token) {
      data = makeDefaultData();
      renderAll();
      setTrackerDisabled(true);
      loginLink.hidden = true;
      saveState.textContent = "Loading your account tracker…";
      saveState.dataset.error = "false";
      loadAccountTracker(token);
      return;
    }

    const owner = readStorageValue(STORAGE_OWNER_KEY);
    data = readStoredData(ANONYMOUS_STORAGE_KEY) || (!owner ? legacyData : null) || makeDefaultData();
    renderAll();
    setTrackerDisabled(false);
    loginLink.hidden = false;
    loginLink.textContent = "Log in to sync";
    persist();
  }

  function monthlyGoalSummary(entry) {
    return entry.goalIds.length ? entry.goalIds.join(", ") : "Select goals";
  }

  function fieldMarkup(label, collection, index, field, value, options = {}) {
    const common = `data-collection="${collection}" data-index="${index}" data-field="${field}" aria-label="${escapeHtml(label)}"`;
    if (options.select) {
      return `<select ${common}>${options.select.map((option) =>
        `<option value="${escapeHtml(option.value)}"${option.value === value ? " selected" : ""}>${escapeHtml(option.label)}</option>`
      ).join("")}</select>`;
    }
    if (options.textarea) {
      const maxLength = options.maxLength === undefined ? "" : ` maxlength="${options.maxLength}"`;
      return `<textarea ${common} rows="2"${maxLength}>${escapeHtml(value)}</textarea>`;
    }
    const type = options.type || "text";
    const min = options.min === undefined ? "" : ` min="${options.min}"`;
    const max = options.max === undefined ? "" : ` max="${options.max}"`;
    const step = options.step === undefined ? "" : ` step="${options.step}"`;
    const maxLength = options.maxLength === undefined ? "" : ` maxlength="${options.maxLength}"`;
    const readonly = options.readonly ? " readonly" : "";
    return `<input type="${type}" value="${escapeHtml(value)}" ${common}${min}${max}${step}${maxLength}${readonly}>`;
  }

  function renderGoals() {
    const rows = data.goals.map((goal, index) => `<tr data-goal-row="${index}">
      <td>${fieldMarkup("Goal ID", "goals", index, "id", goal.id, { readonly: true })}</td>
      <td>${fieldMarkup("Life area", "goals", index, "lifeArea", goal.lifeArea, { maxLength: GOAL_TEXT_LIMITS.lifeArea })}</td>
      <td>${fieldMarkup("Yearly goal", "goals", index, "goal", goal.goal, { maxLength: GOAL_TEXT_LIMITS.goal })}</td>
      <td>${fieldMarkup("Why it matters", "goals", index, "why", goal.why, { textarea: true, maxLength: GOAL_TEXT_LIMITS.why })}</td>
      <td>${fieldMarkup("Success measure or target", "goals", index, "measure", goal.measure, { textarea: true, maxLength: GOAL_TEXT_LIMITS.measure })}</td>
      <td>${fieldMarkup("Start date", "goals", index, "startDate", goal.startDate, { type: "date" })}</td>
      <td>${fieldMarkup("Target date", "goals", index, "targetDate", goal.targetDate, { type: "date" })}</td>
      <td>${fieldMarkup("Progress percentage", "goals", index, "progress", goal.progress, { type: "number", min: 0, max: 100, step: 1 })}</td>
      <td><span class="status" data-status="${index}"></span></td>
      <td>${fieldMarkup("Next action", "goals", index, "nextAction", goal.nextAction, { textarea: true, maxLength: GOAL_TEXT_LIMITS.nextAction })}</td>
    </tr>`).join("");
    document.getElementById("goalsBody").innerHTML = rows;
    updateGoalStatuses();
    refreshGoalOptions();
  }

  function renderMonthly() {
    document.getElementById("monthlyBody").innerHTML = data.monthly.map((entry, index) => `<tr>
      <td class="month-cell">${entry.month}</td>
      <td><details class="goal-picker">
        <summary data-monthly-goal-summary="${index}">${escapeHtml(monthlyGoalSummary(entry))}</summary>
        <div class="goal-options">${data.goals.map((goal) => `<label>
          <input type="checkbox" data-monthly-goals-index="${index}" data-goal-id="${goal.id}"${entry.goalIds.includes(goal.id) ? " checked" : ""}>
          <span data-monthly-goal-label="${goal.id}">${goal.id}${goal.goal.trim() ? ` — ${escapeHtml(goal.goal)}` : ""}</span>
        </label>`).join("")}</div>
      </details></td>
      <td>${fieldMarkup(`${entry.month} milestone`, "monthly", index, "outcome", entry.outcome, { textarea: true, maxLength: MONTHLY_TEXT_LIMITS.outcome })}</td>
      <td>${fieldMarkup(`${entry.month} key actions`, "monthly", index, "actions", entry.actions, { textarea: true, maxLength: MONTHLY_TEXT_LIMITS.actions })}</td>
      <td>${fieldMarkup(`${entry.month} planned actions`, "monthly", index, "planned", entry.planned, { type: "number", min: 0, step: 1 })}</td>
      <td>${fieldMarkup(`${entry.month} completed actions`, "monthly", index, "completed", entry.completed, { type: "number", min: 0, step: 1 })}</td>
      <td class="percent-cell" data-completion="${index}"></td>
      <td>${fieldMarkup(`${entry.month} notes and learning`, "monthly", index, "notes", entry.notes, { textarea: true, maxLength: MONTHLY_TEXT_LIMITS.notes })}</td>
    </tr>`).join("");
    updateMonthlyCompletions();
    renderMonthlyDailyTracker();
  }

  function renderHabits() {
    document.getElementById("habitsBody").innerHTML = data.habits.map((habit, index) => `<tr>
      <td>${fieldMarkup("Habit name", "habits", index, "name", habit.name, { maxLength: 80 })}</td>
      ${habit.months.map((days, monthIndex) => `<td>${fieldMarkup(`${habit.name} ${HABIT_MONTHS[monthIndex]} days`, "habits", index, `month${monthIndex}`, days, { type: "number", min: 0, max: HABIT_MONTH_LENGTHS[monthIndex], step: 1 })}</td>`).join("")}
      <td class="total-cell" data-habit-total="${index}"></td><td class="total-cell" data-habit-average="${index}"></td>
      <td class="total-cell" data-habit-daily-total="${index}"></td><td class="total-cell" data-habit-daily-average="${index}"></td>
    </tr>`).join("");
    updateHabitTotals();
    renderDailyHabitTracker();
  }

  function renderMonthlyDailyTracker() {
    const monthSelect = document.getElementById("monthlyDailyMonth");
    if (!monthSelect.options.length) {
      monthSelect.innerHTML = MONTHS.map((month, index) =>
        `<option value="${index}">${month}</option>`
      ).join("");
    }

    const monthIndex = Number(monthSelect.value) || 0;
    const entry = data.monthly[monthIndex];
    document.getElementById("monthlyDailyDays").innerHTML = entry.dailyProgress.map((checked, dayIndex) =>
      `<label class="daily-day${checked ? " is-checked" : ""}">
        <input type="checkbox" data-monthly-index="${monthIndex}" data-day-index="${dayIndex}"
          aria-label="${entry.month} ${dayIndex + 1} progress"${checked ? " checked" : ""}>
        <span>${dayIndex + 1}</span>
      </label>`
    ).join("");
    updateMonthlyDailyCount(monthIndex);
  }

  function updateMonthlyDailyCount(monthIndex = Number(document.getElementById("monthlyDailyMonth").value) || 0) {
    const entry = data.monthly[monthIndex];
    const checkedCount = entry.dailyProgress.filter(Boolean).length;
    document.getElementById("monthlyDailyCount").textContent =
      `${checkedCount} of ${entry.dailyProgress.length} days checked for ${entry.month}`;
  }

  function renderDailyHabitTracker() {
    const monthSelect = document.getElementById("habitDailyMonth");
    if (!monthSelect.options.length) {
      monthSelect.innerHTML = MONTHS.map((month, index) =>
        `<option value="${index}">${month}</option>`
      ).join("");
    }
    const monthIndex = Number(monthSelect.value) || 0;
    const dayCount = MONTH_LENGTHS[monthIndex];
    document.getElementById("habitDailyGrid").innerHTML = data.habits.map((habit, habitIndex) => {
      const checkedDays = habit.daily[monthIndex].filter(Boolean).length;
      const dailyBoxes = habit.daily[monthIndex].map((checked, dayIndex) =>
        `<label class="daily-day${checked ? " is-checked" : ""}">
          <input type="checkbox" data-habit-day-index="${habitIndex}" data-month-index="${monthIndex}" data-day-index="${dayIndex}"
            aria-label="${escapeHtml(habit.name)} ${MONTHS[monthIndex]} ${dayIndex + 1}"${checked ? " checked" : ""}>
          <span>${dayIndex + 1}</span>
        </label>`
      ).join("");
      return `<div class="daily-habit-row">
        <div class="daily-habit-heading"><strong>${escapeHtml(habit.name)}</strong>
          <span data-habit-daily-count="${habitIndex}">${checkedDays} of ${dayCount} days checked</span>
        </div>
        <div class="daily-days" role="group" aria-label="${escapeHtml(habit.name)} daily check-ins for ${MONTHS[monthIndex]}">${dailyBoxes}</div>
      </div>`;
    }).join("");
  }

  function renderReviews() {
    document.getElementById("reviewsGrid").innerHTML = data.reviews.map((review, index) => `<article class="review-card">
      <h3>${QUARTERS[index]}</h3>
      <label>Wins &amp; Progress${fieldMarkup(`${QUARTERS[index]} wins and progress`, "reviews", index, "wins", review.wins, { textarea: true, maxLength: REVIEW_TEXT_LIMIT })}</label>
      <label>What Didn't Work?${fieldMarkup(`${QUARTERS[index]} what did not work`, "reviews", index, "obstacles", review.obstacles, { textarea: true, maxLength: REVIEW_TEXT_LIMIT })}</label>
      <label>Lessons Learned${fieldMarkup(`${QUARTERS[index]} lessons learned`, "reviews", index, "lessons", review.lessons, { textarea: true, maxLength: REVIEW_TEXT_LIMIT })}</label>
      <label>Priority for Next Quarter${fieldMarkup(`${QUARTERS[index]} next-quarter priority`, "reviews", index, "priority", review.priority, { textarea: true, maxLength: REVIEW_TEXT_LIMIT })}</label>
      <label>Support / Resources Needed${fieldMarkup(`${QUARTERS[index]} support or resources`, "reviews", index, "support", review.support, { textarea: true, maxLength: REVIEW_TEXT_LIMIT })}</label>
    </article>`).join("");
  }

  function updateGoalStatuses() {
    data.goals.forEach((goal, index) => {
      const progress = Math.min(100, Math.max(0, Number(goal.progress) || 0));
      let label = "Not started";
      let className = "status";
      if (progress >= 100) {
        label = "Complete";
        className += " status-complete";
      } else if (goal.targetDate && goal.targetDate < todayDate) {
        label = "Overdue";
        className += " status-overdue";
      } else if (progress > 0) {
        label = "In progress";
        className += " status-progress";
      }
      const element = document.querySelector(`[data-status="${index}"]`);
      if (element) {
        element.textContent = label;
        element.className = className;
      }
    });
    updateSummary();
  }

  function updateMonthlyCompletions() {
    data.monthly.forEach((entry, index) => {
      const planned = Math.max(0, Number(entry.planned) || 0);
      const completed = Math.max(0, Number(entry.completed) || 0);
      const percent = planned === 0 ? 0 : Math.round(Math.min(completed, planned) / planned * 100);
      const element = document.querySelector(`[data-completion="${index}"]`);
      if (element) element.textContent = `${percent}%`;
    });
    updateSummary();
  }

  function updateHabitTotals() {
    data.habits.forEach((habit, index) => {
      const total = habit.months.reduce((sum, days) => sum + (Number(days) || 0), 0);
      const totalElement = document.querySelector(`[data-habit-total="${index}"]`);
      const averageElement = document.querySelector(`[data-habit-average="${index}"]`);
      const dailyTotalElement = document.querySelector(`[data-habit-daily-total="${index}"]`);
      const dailyAverageElement = document.querySelector(`[data-habit-daily-average="${index}"]`);
      const dailyTotal = habit.daily.reduce((monthSum, days) =>
        monthSum + days.filter(Boolean).length, 0);
      if (totalElement) totalElement.textContent = String(total);
      if (averageElement) averageElement.textContent = (total / 12).toFixed(1);
      if (dailyTotalElement) dailyTotalElement.textContent = String(dailyTotal);
      if (dailyAverageElement) dailyAverageElement.textContent = (dailyTotal / 12).toFixed(1);
    });
    updateSummary();
  }

  function updateSummary() {
    const active = data.goals.filter((goal) => Number(goal.progress) > 0 && Number(goal.progress) < 100).length;
    const complete = data.goals.filter((goal) => Number(goal.progress) >= 100).length;
    const planned = data.monthly.reduce((sum, item) => sum + (Number(item.planned) || 0), 0);
    const completed = data.monthly.reduce((sum, item) => sum + Math.min(Number(item.completed) || 0, Number(item.planned) || 0), 0);
    const habitDays = data.habits.reduce((sum, habit) =>
      sum + habit.daily.reduce((monthSum, days) => monthSum + days.filter(Boolean).length, 0), 0);
    document.getElementById("summaryActive").textContent = String(active);
    document.getElementById("summaryComplete").textContent = String(complete);
    document.getElementById("summaryActions").textContent = `${planned ? Math.round(completed / planned * 100) : 0}%`;
    document.getElementById("summaryHabits").textContent = String(habitDays);
  }

  function refreshGoalOptions() {
    document.querySelectorAll("[data-monthly-goal-label]").forEach((label) => {
      const goal = data.goals.find((item) => item.id === label.dataset.monthlyGoalLabel);
      if (goal) label.textContent = `${goal.id}${goal.goal.trim() ? ` — ${goal.goal}` : ""}`;
    });
    document.querySelectorAll("[data-monthly-goal-summary]").forEach((summary) => {
      summary.textContent = monthlyGoalSummary(data.monthly[Number(summary.dataset.monthlyGoalSummary)]);
    });
  }

  function renderAll() {
    renderGoals();
    renderMonthly();
    renderHabits();
    renderReviews();
    updateSummary();
  }

  document.querySelectorAll("[data-tab]").forEach((tab) => {
    tab.addEventListener("click", () => selectTab(tab));
    tab.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const tabs = Array.from(document.querySelectorAll("[data-tab]"));
      const direction = event.key === "ArrowRight" ? 1 : -1;
      const next = tabs[(tabs.indexOf(tab) + direction + tabs.length) % tabs.length];
      selectTab(next);
      next.focus();
    });
  });

  function selectTab(selectedTab) {
    document.querySelectorAll("[data-tab]").forEach((tab) => {
      const selected = tab === selectedTab;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      document.getElementById(tab.getAttribute("aria-controls")).hidden = !selected;
    });
  }

  function readNumber(value, min, max) {
    if (value === "") return "";
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return Math.min(max, Math.max(min, Math.round(number)));
  }

  document.addEventListener("input", (event) => {
    const field = event.target.closest("[data-collection]");
    if (!field) return;
    const { collection, index, field: key } = field.dataset;
    const rowIndex = Number(index);
    if (collection === "goals" && GOAL_FIELDS.includes(key)) {
      data.goals[rowIndex][key] = key === "progress" ? readNumber(field.value, 0, 100) : field.value;
      if (key === "progress" && field.value !== "") field.value = data.goals[rowIndex].progress;
      if (key === "progress" || key === "targetDate") updateGoalStatuses();
      if (key === "goal") {
        refreshGoalOptions();
        renderMonthlyDailyTracker();
      }
    } else if (collection === "monthly" && MONTHLY_FIELDS.includes(key)) {
      data.monthly[rowIndex][key] = ["planned", "completed"].includes(key) ? readNumber(field.value, 0, 3000000) : field.value;
      if (["planned", "completed"].includes(key) && field.value !== "") field.value = data.monthly[rowIndex][key];
      if (key === "planned" || key === "completed") updateMonthlyCompletions();
    } else if (collection === "habits" && key === "name") {
      data.habits[rowIndex].name = field.value;
      document.querySelectorAll(`[data-collection="habits"][data-index="${rowIndex}"]`).forEach((habitField) => {
        if (habitField.dataset.field === "name") return;
        const monthIndex = Number(habitField.dataset.field.slice(5));
        habitField.setAttribute("aria-label", `${field.value} ${HABIT_MONTHS[monthIndex]} days`);
      });
      renderDailyHabitTracker();
    } else if (collection === "habits" && /^month\d+$/.test(key)) {
      const monthIndex = Number(key.slice(5));
      data.habits[rowIndex].months[monthIndex] = readNumber(field.value, 0, HABIT_MONTH_LENGTHS[monthIndex]);
      if (field.value !== "") field.value = data.habits[rowIndex].months[monthIndex];
      updateHabitTotals();
    } else if (collection === "reviews" && REVIEW_FIELDS.includes(key)) {
      data.reviews[rowIndex][key] = field.value;
    }
    persist();
  });

  document.addEventListener("change", (event) => {
    const goalCheckbox = event.target.closest("[data-monthly-goals-index]");
    if (goalCheckbox) {
      const monthIndex = Number(goalCheckbox.dataset.monthlyGoalsIndex);
      data.monthly[monthIndex].goalIds = Array.from(
        document.querySelectorAll(`[data-monthly-goals-index="${monthIndex}"]:checked`),
        (checkbox) => checkbox.dataset.goalId
      );
      const summary = document.querySelector(`[data-monthly-goal-summary="${monthIndex}"]`);
      summary.textContent = monthlyGoalSummary(data.monthly[monthIndex]);
      persist();
      return;
    }

    const monthlyDay = event.target.closest("[data-monthly-index]");
    if (monthlyDay) {
      const monthIndex = Number(monthlyDay.dataset.monthlyIndex);
      const dayIndex = Number(monthlyDay.dataset.dayIndex);
      data.monthly[monthIndex].dailyProgress[dayIndex] = monthlyDay.checked;
      monthlyDay.closest(".daily-day").classList.toggle("is-checked", monthlyDay.checked);
      updateMonthlyDailyCount(monthIndex);
      persist();
      return;
    }

    const habitDay = event.target.closest("[data-habit-day-index]");
    if (habitDay) {
      const habitIndex = Number(habitDay.dataset.habitDayIndex);
      const monthIndex = Number(habitDay.dataset.monthIndex);
      const dayIndex = Number(habitDay.dataset.dayIndex);
      data.habits[habitIndex].daily[monthIndex][dayIndex] = habitDay.checked;
      habitDay.closest(".daily-day").classList.toggle("is-checked", habitDay.checked);
      const checkedDays = data.habits[habitIndex].daily[monthIndex].filter(Boolean).length;
      document.querySelector(`[data-habit-daily-count="${habitIndex}"]`).textContent =
        `${checkedDays} of ${MONTH_LENGTHS[monthIndex]} days checked`;
      updateHabitTotals();
      persist();
      return;
    }

    if (event.target.id === "monthlyDailyMonth") {
      renderMonthlyDailyTracker();
      return;
    }
    if (event.target.id === "habitDailyMonth") {
      renderDailyHabitTracker();
      return;
    }

  });

  document.getElementById("exportButton").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `growble-yearly-goal-tracker-${year}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  });

  const importFile = document.getElementById("importFile");
  document.getElementById("importButton").addEventListener("click", () => importFile.click());
  importFile.addEventListener("change", async () => {
    const file = importFile.files && importFile.files[0];
    if (!file) return;
    try {
      const imported = validateData(JSON.parse(await file.text()));
      data = imported;
      renderAll();
      persist();
      saveState.textContent = "Backup restored";
      saveState.dataset.error = "false";
    } catch (error) {
      saveState.textContent = error instanceof SyntaxError ? "Could not read backup — choose a valid JSON file" : error.message;
      saveState.dataset.error = "true";
    } finally {
      importFile.value = "";
    }
  });

  document.getElementById("resetButton").addEventListener("click", () => {
    if (!window.confirm("Reset this tracker and clear its saved goals, actions, habits, and reviews?")) return;
    data = makeDefaultData();
    renderAll();
    persist();
  });

  window.addEventListener("storage", (event) => {
    if ((event.key === "token" || event.key === null) && getToken() !== activeToken) {
      activateSession(getToken());
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && getToken() !== activeToken) activateSession(getToken());
  });

  renderAll();
  if (initialToken) {
    setTrackerDisabled(true);
    loginLink.hidden = true;
    saveState.textContent = "Loading your account tracker…";
    loadAccountTracker(initialToken);
  } else {
    setTrackerDisabled(false);
    loginLink.hidden = false;
    persist();
  }
})();
