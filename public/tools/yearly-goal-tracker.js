(() => {
  "use strict";

  const STORAGE_KEY = "growble-yearly-goal-tracker-2027-v1";
  const MONTHS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  const HABIT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const HABIT_MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const GOAL_FIELDS = ["lifeArea", "goal", "why", "measure", "startDate", "targetDate", "progress", "nextAction"];
  const MONTHLY_FIELDS = ["goalId", "outcome", "actions", "planned", "completed", "notes"];
  const GOAL_ID_PATTERN = /^(?:|G-(?:0[1-9]|1\d|20))$/;
  const REVIEW_FIELDS = ["wins", "obstacles", "lessons", "priority", "support"];
  const GOAL_AREAS = ["Career", "Business", "Finance", "Health", "Learning", "Relationships", "Personal development"];
  const QUARTERS = ["Q1 (Jan–Mar)", "Q2 (Apr–Jun)", "Q3 (Jul–Sep)", "Q4 (Oct–Dec)"];
  const today = new Date();
  const todayDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const year = 2027;

  const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);

  function makeDefaultData() {
    return {
      version: 1,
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
      monthly: MONTHS.flatMap((month) => Array.from({ length: 3 }, () => ({
        month,
        goalId: "",
        outcome: "",
        actions: "",
        planned: "",
        completed: "",
        notes: ""
      }))),
      habits: Array.from({ length: 8 }, (_, index) => ({
        name: `Habit ${index + 1}`,
        months: Array(12).fill(0)
      })),
      reviews: QUARTERS.map(() => Object.fromEntries(REVIEW_FIELDS.map((field) => [field, ""])))
    };
  }

  function validateData(value) {
    if (!value || value.version !== 1 || !Array.isArray(value.goals) || value.goals.length !== 20 ||
        !Array.isArray(value.monthly) || value.monthly.length !== 36 ||
        !Array.isArray(value.habits) || value.habits.length !== 8 ||
        !Array.isArray(value.reviews) || value.reviews.length !== 4) {
      throw new Error("This file is not a valid Yearly Goal Tracker backup.");
    }
    const hasFields = (object, fields) => object && typeof object === "object" &&
      fields.every((field) => Object.prototype.hasOwnProperty.call(object, field));
    const isText = (object, fields) => fields.every((field) => typeof object[field] === "string");
    const isCount = (value, max = 1000000) => value === "" ||
      (Number.isInteger(value) && value >= 0 && value <= max);
    const isDateOrEmpty = (value) => value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value);
    if (!value.goals.every((goal, index) => hasFields(goal, ["id", ...GOAL_FIELDS]) &&
        goal.id === `G-${String(index + 1).padStart(2, "0")}` &&
        isText(goal, GOAL_FIELDS.filter((field) => field !== "progress")) &&
        isDateOrEmpty(goal.startDate) && isDateOrEmpty(goal.targetDate) &&
        Number.isInteger(goal.progress) && goal.progress >= 0 && goal.progress <= 100) ||
        !value.monthly.every((entry, index) => hasFields(entry, ["month", ...MONTHLY_FIELDS]) &&
          entry.month === MONTHS[Math.floor(index / 3)] &&
          isText(entry, ["goalId", "outcome", "actions", "notes"]) &&
          GOAL_ID_PATTERN.test(entry.goalId) &&
          isCount(entry.planned) && isCount(entry.completed)) ||
        !value.habits.every((habit) => hasFields(habit, ["name", "months"]) &&
          typeof habit.name === "string" && Array.isArray(habit.months) && habit.months.length === 12 &&
          habit.months.every((days, index) => Number.isInteger(days) && days >= 0 && days <= HABIT_MONTH_LENGTHS[index])) ||
        !value.reviews.every((review) => hasFields(review, REVIEW_FIELDS) && isText(review, REVIEW_FIELDS))) {
      throw new Error("This file is incomplete or has an unsupported format.");
    }
    return value;
  }

  const saveState = document.getElementById("saveState");
  let data;
  let hasStoredData = false;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    hasStoredData = Boolean(stored);
    data = stored ? validateData(JSON.parse(stored)) : makeDefaultData();
  } catch (error) {
    data = makeDefaultData();
    saveState.textContent = "Could not read saved data; starting a fresh tracker";
    saveState.dataset.error = "true";
    console.error("Could not load the saved goal tracker:", error);
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      saveState.textContent = "Saved in this browser";
      saveState.dataset.error = "false";
    } catch (error) {
      saveState.textContent = "Could not save — download a backup";
      saveState.dataset.error = "true";
      console.error("Could not save the goal tracker:", error);
    }
  }

  const goalOptions = (selectedId = "") => `<option value=""${selectedId === "" ? " selected" : ""}>Select goal</option>${data.goals.map((goal) => {
    const description = goal.goal.trim() ? ` — ${goal.goal.trim()}` : "";
    return `<option value="${goal.id}"${goal.id === selectedId ? " selected" : ""}>${goal.id}${escapeHtml(description)}</option>`;
  }).join("")}`;

  function fieldMarkup(label, collection, index, field, value, options = {}) {
    const common = `data-collection="${collection}" data-index="${index}" data-field="${field}" aria-label="${escapeHtml(label)}"`;
    if (options.select) {
      return `<select ${common}>${options.select.map((option) =>
        `<option value="${escapeHtml(option.value)}"${option.value === value ? " selected" : ""}>${escapeHtml(option.label)}</option>`
      ).join("")}</select>`;
    }
    if (options.textarea) {
      return `<textarea ${common} rows="2">${escapeHtml(value)}</textarea>`;
    }
    const type = options.type || "text";
    const min = options.min === undefined ? "" : ` min="${options.min}"`;
    const max = options.max === undefined ? "" : ` max="${options.max}"`;
    const step = options.step === undefined ? "" : ` step="${options.step}"`;
    const readonly = options.readonly ? " readonly" : "";
    return `<input type="${type}" value="${escapeHtml(value)}" ${common}${min}${max}${step}${readonly}>`;
  }

  function renderGoals() {
    const rows = data.goals.map((goal, index) => `<tr data-goal-row="${index}">
      <td>${fieldMarkup("Goal ID", "goals", index, "id", goal.id, { readonly: true })}</td>
      <td>${fieldMarkup("Life area", "goals", index, "lifeArea", goal.lifeArea, {
        select: [{ value: "", label: "Choose area" }, ...GOAL_AREAS.map((area) => ({ value: area, label: area })), ...(goal.lifeArea && !GOAL_AREAS.includes(goal.lifeArea) ? [{ value: goal.lifeArea, label: goal.lifeArea }] : [])]
      })}</td>
      <td>${fieldMarkup("Yearly goal", "goals", index, "goal", goal.goal)}</td>
      <td>${fieldMarkup("Why it matters", "goals", index, "why", goal.why, { textarea: true })}</td>
      <td>${fieldMarkup("Success measure or target", "goals", index, "measure", goal.measure, { textarea: true })}</td>
      <td>${fieldMarkup("Start date", "goals", index, "startDate", goal.startDate, { type: "date" })}</td>
      <td>${fieldMarkup("Target date", "goals", index, "targetDate", goal.targetDate, { type: "date" })}</td>
      <td>${fieldMarkup("Progress percentage", "goals", index, "progress", goal.progress, { type: "number", min: 0, max: 100, step: 1 })}</td>
      <td><span class="status" data-status="${index}"></span></td>
      <td>${fieldMarkup("Next action", "goals", index, "nextAction", goal.nextAction, { textarea: true })}</td>
    </tr>`).join("");
    document.getElementById("goalsBody").innerHTML = rows;
    updateGoalStatuses();
    refreshGoalOptions();
  }

  function renderMonthly() {
    document.getElementById("monthlyBody").innerHTML = data.monthly.map((entry, index) => `<tr>
      <td class="month-cell">${entry.month}</td>
      <td><select data-collection="monthly" data-index="${index}" data-field="goalId" aria-label="${entry.month} goal">
        ${goalOptions(entry.goalId)}
      </select></td>
      <td>${fieldMarkup(`${entry.month} milestone`, "monthly", index, "outcome", entry.outcome, { textarea: true })}</td>
      <td>${fieldMarkup(`${entry.month} key actions`, "monthly", index, "actions", entry.actions, { textarea: true })}</td>
      <td>${fieldMarkup(`${entry.month} planned actions`, "monthly", index, "planned", entry.planned, { type: "number", min: 0, step: 1 })}</td>
      <td>${fieldMarkup(`${entry.month} completed actions`, "monthly", index, "completed", entry.completed, { type: "number", min: 0, step: 1 })}</td>
      <td class="percent-cell" data-completion="${index}"></td>
      <td>${fieldMarkup(`${entry.month} notes and learning`, "monthly", index, "notes", entry.notes, { textarea: true })}</td>
    </tr>`).join("");
    updateMonthlyCompletions();
  }

  function renderHabits() {
    document.getElementById("habitsBody").innerHTML = data.habits.map((habit, index) => `<tr>
      <td>${fieldMarkup("Habit name", "habits", index, "name", habit.name)}</td>
      ${habit.months.map((days, monthIndex) => `<td>${fieldMarkup(`${habit.name} ${HABIT_MONTHS[monthIndex]} days`, "habits", index, `month${monthIndex}`, days, { type: "number", min: 0, max: HABIT_MONTH_LENGTHS[monthIndex], step: 1 })}</td>`).join("")}
      <td class="total-cell" data-habit-total="${index}"></td><td class="total-cell" data-habit-average="${index}"></td>
    </tr>`).join("");
    updateHabitTotals();
  }

  function renderReviews() {
    document.getElementById("reviewsGrid").innerHTML = data.reviews.map((review, index) => `<article class="review-card">
      <h3>${QUARTERS[index]}</h3>
      <label>Wins &amp; Progress${fieldMarkup(`${QUARTERS[index]} wins and progress`, "reviews", index, "wins", review.wins, { textarea: true })}</label>
      <label>What Didn't Work?${fieldMarkup(`${QUARTERS[index]} what did not work`, "reviews", index, "obstacles", review.obstacles, { textarea: true })}</label>
      <label>Lessons Learned${fieldMarkup(`${QUARTERS[index]} lessons learned`, "reviews", index, "lessons", review.lessons, { textarea: true })}</label>
      <label>Priority for Next Quarter${fieldMarkup(`${QUARTERS[index]} next-quarter priority`, "reviews", index, "priority", review.priority, { textarea: true })}</label>
      <label>Support / Resources Needed${fieldMarkup(`${QUARTERS[index]} support or resources`, "reviews", index, "support", review.support, { textarea: true })}</label>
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
      if (totalElement) totalElement.textContent = String(total);
      if (averageElement) averageElement.textContent = (total / 12).toFixed(1);
    });
    updateSummary();
  }

  function updateSummary() {
    const active = data.goals.filter((goal) => Number(goal.progress) > 0 && Number(goal.progress) < 100).length;
    const complete = data.goals.filter((goal) => Number(goal.progress) >= 100).length;
    const planned = data.monthly.reduce((sum, item) => sum + (Number(item.planned) || 0), 0);
    const completed = data.monthly.reduce((sum, item) => sum + Math.min(Number(item.completed) || 0, Number(item.planned) || 0), 0);
    const habitDays = data.habits.reduce((sum, habit) => sum + habit.months.reduce((monthSum, days) => monthSum + (Number(days) || 0), 0), 0);
    document.getElementById("summaryActive").textContent = String(active);
    document.getElementById("summaryComplete").textContent = String(complete);
    document.getElementById("summaryActions").textContent = `${planned ? Math.round(completed / planned * 100) : 0}%`;
    document.getElementById("summaryHabits").textContent = String(habitDays);
  }

  function refreshGoalOptions() {
    document.querySelectorAll('select[data-collection="monthly"][data-field="goalId"]').forEach((select, index) => {
      const selected = data.monthly[index].goalId;
      select.innerHTML = goalOptions();
      select.value = selected;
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
      if (key === "goal") refreshGoalOptions();
    } else if (collection === "monthly" && MONTHLY_FIELDS.includes(key)) {
      data.monthly[rowIndex][key] = ["planned", "completed"].includes(key) ? readNumber(field.value, 0, 1000000) : field.value;
      if (["planned", "completed"].includes(key) && field.value !== "") field.value = data.monthly[rowIndex][key];
      if (key === "planned" || key === "completed") updateMonthlyCompletions();
    } else if (collection === "habits" && key === "name") {
      data.habits[rowIndex].name = field.value;
      document.querySelectorAll(`[data-collection="habits"][data-index="${rowIndex}"]`).forEach((habitField) => {
        if (habitField.dataset.field === "name") return;
        const monthIndex = Number(habitField.dataset.field.slice(5));
        habitField.setAttribute("aria-label", `${field.value} ${HABIT_MONTHS[monthIndex]} days`);
      });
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
    const field = event.target.closest('[data-collection="monthly"][data-field="goalId"]');
    if (!field) return;
    data.monthly[Number(field.dataset.index)].goalId = field.value;
    persist();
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
    if (!window.confirm("Reset this tracker and remove all saved goals, actions, habits, and reviews from this browser?")) return;
    data = makeDefaultData();
    renderAll();
    persist();
  });

  renderAll();
  if (!hasStoredData) persist();
})();
