document.addEventListener("DOMContentLoaded", () => {
  const token = localStorage.getItem("token");
  if (!token || localStorage.getItem("role") !== "admin") {
    localStorage.clear();
    window.location.href = "/login.html";
    return;
  }

  const elements = {
    error: document.getElementById("adminError"),
    success: document.getElementById("adminSuccess"),
    totalUsers: document.getElementById("totalUsers"),
    activeUsers: document.getElementById("activeUsers"),
    totalLeads: document.getElementById("totalLeads"),
    connectedUsers: document.getElementById("connectedUsers"),
    aiConfigured: document.getElementById("aiConfigured"),
    aiRepliesUsed: document.getElementById("aiRepliesUsed"),
    followUpsUsed: document.getElementById("followUpsUsed"),
    ownedWhatsAppStatus: document.getElementById("ownedWhatsAppStatus"),
    ownedWhatsAppForm: document.getElementById("ownedWhatsAppForm"),
    ownedWabaId: document.getElementById("ownedWabaId"),
    ownedPhoneNumberId: document.getElementById("ownedPhoneNumberId"),
    ownedAccessToken: document.getElementById("ownedAccessToken"),
    saveOwnedWhatsAppBtn: document.getElementById("saveOwnedWhatsAppBtn"),
    disconnectOwnedWhatsAppBtn: document.getElementById("disconnectOwnedWhatsAppBtn"),
    whatsappTestForm: document.getElementById("whatsappTestForm"),
    whatsappTestPhone: document.getElementById("whatsappTestPhone"),
    whatsappTestMessage: document.getElementById("whatsappTestMessage"),
    whatsappTestConfirmation: document.getElementById("whatsappTestConfirmation"),
    sendWhatsAppTestBtn: document.getElementById("sendWhatsAppTestBtn"),
    usersBody: document.getElementById("usersBody"),
    userCount: document.getElementById("userCount"),
    pageLabel: document.getElementById("pageLabel"),
    previousPage: document.getElementById("previousPage"),
    nextPage: document.getElementById("nextPage"),
    search: document.getElementById("searchInput"),
    plan: document.getElementById("planFilter"),
    status: document.getElementById("statusFilter"),
    planDialog: document.getElementById("planDialog"),
    planForm: document.getElementById("planForm"),
    planSelect: document.getElementById("planSelect"),
    planDays: document.getElementById("planDays"),
    planUserSummary: document.getElementById("planUserSummary"),
    planDialogError: document.getElementById("planDialogError"),
    savePlanBtn: document.getElementById("savePlanBtn")
  };

  let currentPage = 1;
  let totalPages = 1;
  let searchTimer;
  let planChart;
  let leadChart;
  let usageChart;
  let ownedWhatsAppConnected = false;

  function showError(message) {
    elements.success.textContent = "";
    elements.success.style.display = "none";
    elements.error.textContent = message;
    elements.error.style.display = "block";
  }

  function showSuccess(message) {
    elements.error.textContent = "";
    elements.error.style.display = "none";
    elements.success.textContent = message;
    elements.success.style.display = "block";
  }

  function clearError() {
    elements.error.textContent = "";
    elements.error.style.display = "none";
    elements.success.textContent = "";
    elements.success.style.display = "none";
  }

  async function request(url, options = {}) {
    const response = await fetch(url, {
      ...options,
      headers: {
        ...(options.headers || {}),
        Authorization: "Bearer " + token
      }
    });
    const data = await response.json().catch(() => ({}));

    if (response.status === 401 || response.status === 403) {
      localStorage.clear();
      window.location.href = "/login.html";
      throw new Error("Your admin session has expired.");
    }

    if (!response.ok) {
      throw new Error(data.message || "The request could not be completed.");
    }

    return data;
  }

  function makeChart(canvasId, currentChart, config) {
    if (!window.Chart) return currentChart;
    const canvas = document.getElementById(canvasId);
    if (currentChart) currentChart.destroy();
    return new Chart(canvas, config);
  }

  function buildCharts(data) {
    planChart = makeChart("planChart", planChart, {
      type: "doughnut",
      data: {
        labels: data.plans.map(item => item._id || "Unknown"),
        datasets: [{
          data: data.plans.map(item => item.count),
          backgroundColor: ["#64748b", "#00d4ff", "#1f9d55", "#a855f7"]
        }]
      },
      options: {
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom", labels: { color: "#dce8f5" } } }
      }
    });

    const leadStatuses = ["new", "qualified", "proposal", "negotiation", "closed_won", "closed_lost"];
    const leadCounts = new Map(
      data.leads.byStatus.map(item => [item._id, item.count])
    );
    leadChart = makeChart("leadChart", leadChart, {
      type: "bar",
      data: {
        labels: leadStatuses.map(status => ({
          new: "New",
          qualified: "Qualified",
          proposal: "Proposal",
          negotiation: "Negotiation",
          closed_won: "Closed Won",
          closed_lost: "Closed Lost"
        }[status])),
        datasets: [{
          label: "Leads",
          data: leadStatuses.map(status => leadCounts.get(status) || 0),
          backgroundColor: "#00d4ff",
          borderRadius: 6
        }]
      },
      options: {
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: "#c5d2df" }, grid: { display: false } },
          y: { beginAtZero: true, ticks: { color: "#c5d2df", precision: 0 } }
        }
      }
    });

    usageChart = makeChart("usageChart", usageChart, {
      type: "bar",
      data: {
        labels: ["AI replies", "Follow-ups"],
        datasets: [{
          label: "Used this month",
          data: [data.usage.aiReplies, data.usage.followUps],
          backgroundColor: ["#a855f7", "#00d4ff"],
          borderRadius: 6
        }]
      },
      options: {
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: "#c5d2df" }, grid: { display: false } },
          y: { beginAtZero: true, ticks: { color: "#c5d2df", precision: 0 } }
        }
      }
    });
  }

  async function loadStats() {
    try {
      const data = await request("/api/admin/stats");
      elements.totalUsers.textContent = data.users.total;
      elements.activeUsers.textContent = data.users.activeLast7Days;
      elements.totalLeads.textContent = data.leads.total;
      elements.connectedUsers.textContent = data.users.whatsappConnected;
      elements.aiConfigured.textContent = data.users.aiConfigured;
      elements.aiRepliesUsed.textContent = data.usage.aiReplies;
      elements.followUpsUsed.textContent = data.usage.followUps;
      buildCharts(data);
    } catch (error) {
      console.error("Admin stats fetch failed:", error);
      showError(error.message || "Could not load dashboard analytics.");
    }
  }

  async function loadOwnedWhatsApp() {
    try {
      const data = await request("/api/admin/whatsapp/owned");
      ownedWhatsAppConnected = data.connected;
      elements.ownedWhatsAppStatus.textContent = data.connected
        ? `Connected: ${data.phoneNumber || "WhatsApp number"}${data.displayName ? ` · ${data.displayName}` : ""}`
        : "No Growble-owned WhatsApp number is connected.";
      elements.disconnectOwnedWhatsAppBtn.hidden = !data.connected;
      elements.sendWhatsAppTestBtn.disabled = !data.connected;
    } catch (error) {
      console.error("Growble WhatsApp status fetch failed:", error);
      ownedWhatsAppConnected = false;
      elements.ownedWhatsAppStatus.textContent = "Could not load the WhatsApp connection status.";
      elements.sendWhatsAppTestBtn.disabled = true;
      showError(error.message || "Could not load the WhatsApp connection status.");
    }
  }

  async function connectOwnedWhatsApp(event) {
    event.preventDefault();
    elements.saveOwnedWhatsAppBtn.disabled = true;
    elements.saveOwnedWhatsAppBtn.textContent = "Connecting…";
    try {
      const data = await request("/api/admin/whatsapp/owned", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          wabaId: elements.ownedWabaId.value.trim(),
          phoneNumberId: elements.ownedPhoneNumberId.value.trim(),
          accessToken: elements.ownedAccessToken.value
        })
      });
      elements.ownedAccessToken.value = "";
      clearError();
      showSuccess(data.message);
      await loadOwnedWhatsApp();
    } catch (error) {
      console.error("Growble WhatsApp connection failed:", error);
      showError(error.message || "Could not connect Growble's WhatsApp number.");
    } finally {
      elements.saveOwnedWhatsAppBtn.disabled = false;
      elements.saveOwnedWhatsAppBtn.textContent = "Connect Growble number";
    }
  }

  async function disconnectOwnedWhatsApp() {
    if (!window.confirm("Disconnect Growble's WhatsApp number from this admin workspace? The number will remain in Meta.")) {
      return;
    }

    async function sendWhatsAppTestMessage(event) {
      event.preventDefault();
      if (!window.confirm("Send this real WhatsApp message to the selected recipient?")) {
        return;
      }

      elements.sendWhatsAppTestBtn.disabled = true;
      elements.sendWhatsAppTestBtn.textContent = "Sending…";
      try {
        const data = await request("/api/admin/whatsapp/test-message", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            phone: elements.whatsappTestPhone.value.trim(),
            message: elements.whatsappTestMessage.value.trim(),
            confirmed: elements.whatsappTestConfirmation.checked
          })
        });
        elements.whatsappTestForm.reset();
        clearError();
        showSuccess(data.message + (data.messageId ? ` Message ID: ${data.messageId}` : ""));
      } catch (error) {
        console.error("WhatsApp test message failed:", error);
        showError(error.message || "Could not send the WhatsApp test message.");
      } finally {
        elements.sendWhatsAppTestBtn.textContent = "Send test message";
        elements.sendWhatsAppTestBtn.disabled = !ownedWhatsAppConnected;
      }
    }

    elements.disconnectOwnedWhatsAppBtn.disabled = true;
    try {
      const data = await request("/api/admin/whatsapp/owned", {
        method: "DELETE"
      });
      clearError();
      showSuccess(data.message);
      await loadOwnedWhatsApp();
    } catch (error) {
      console.error("Growble WhatsApp disconnection failed:", error);
      showError(error.message || "Could not disconnect Growble's WhatsApp number.");
    } finally {
      elements.disconnectOwnedWhatsAppBtn.disabled = false;
    }
  }

  function appendTextCell(row, value, secondary = []) {
    const cell = document.createElement("td");
    cell.textContent = value || "—";
    const details = Array.isArray(secondary) ? secondary : [secondary];
    details.filter(Boolean).forEach(detail => {
      const note = document.createElement("span");
      note.className = "subtle";
      note.textContent = detail;
      cell.appendChild(note);
    });
    row.appendChild(cell);
    return cell;
  }

  function appendBadgeCell(row, label, className) {
    const cell = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = "badge " + className;
    badge.textContent = label;
    cell.appendChild(badge);
    row.appendChild(cell);
  }

  function appendPlanCell(row, user) {
    const cell = document.createElement("td");
    const badge = document.createElement("span");
    badge.className = "badge plan";
    badge.textContent = user.plan || "free";
    cell.appendChild(badge);

    if (user.planExpiresAt) {
      const expiry = document.createElement("span");
      expiry.className = "subtle";
      expiry.textContent = `Expires ${new Date(user.planExpiresAt).toLocaleDateString()}`;
      cell.appendChild(expiry);
    }

    row.appendChild(cell);
  }

  function renderUsers(users) {
    elements.usersBody.replaceChildren();

    if (!users.length) {
      const row = elements.usersBody.insertRow();
      const cell = row.insertCell();
      cell.colSpan = 8;
      cell.className = "empty-state";
      cell.textContent = "No customer accounts match these filters.";
      return;
    }

    users.forEach(user => {
      const row = document.createElement("tr");
      appendTextCell(row, user.name, [user.businessName, user.email]);
      appendPlanCell(row, user);
      appendTextCell(
        row,
        `${user.usage.aiReplies.used} / ${user.usage.aiReplies.limit}`,
        "AI replies this month"
      );
      appendTextCell(
        row,
        `${user.usage.followUps.used} / ${user.usage.followUps.limit}`,
        "Follow-ups this month"
      );
      appendBadgeCell(
        row,
        user.whatsapp?.connected ? "Connected" : "Not connected",
        user.whatsapp?.connected ? "connected" : "not-connected"
      );
      appendBadgeCell(
        row,
        user.aiSetupCompleted ? "Trained" : "Not trained",
        user.aiSetupCompleted ? "connected" : "not-connected"
      );
      appendBadgeCell(
        row,
        user.isActive ? "Active" : "Suspended",
        user.isActive ? "active" : "suspended"
      );

      const actionCell = document.createElement("td");
      actionCell.className = "action-buttons";
      const button = document.createElement("button");
      button.type = "button";
      button.className = `btn ${user.isActive ? "btn-suspend" : "btn-activate"}`;
      button.textContent = user.isActive ? "Suspend" : "Activate";
      button.dataset.userId = user._id;
      button.dataset.active = String(user.isActive);
      button.dataset.action = "toggle-status";

      const planButton = document.createElement("button");
      planButton.type = "button";
      planButton.className = "btn";
      planButton.textContent = "Manage plan";
      planButton.dataset.userId = user._id;
      planButton.dataset.action = "manage-plan";
      planButton.dataset.name = user.name || user.email;
      planButton.dataset.plan = user.plan || "free";
      planButton.dataset.expiresAt = user.planExpiresAt || "";

      actionCell.append(button, planButton);
      row.appendChild(actionCell);
      elements.usersBody.appendChild(row);
    });
  }

  async function loadUsers(page = 1) {
    currentPage = page;
    const params = new URLSearchParams({
      page: String(page),
      limit: "10",
      search: elements.search.value.trim(),
      plan: elements.plan.value,
      status: elements.status.value
    });

    try {
      const data = await request(`/api/admin/users?${params}`);
      renderUsers(data.users);
      totalPages = Math.max(data.pagination.pages, 1);
      elements.userCount.textContent =
        `${data.pagination.total} customer account${data.pagination.total === 1 ? "" : "s"}`;
      elements.pageLabel.textContent =
        `Page ${data.pagination.page} of ${totalPages}`;
      elements.previousPage.disabled = currentPage <= 1;
      elements.nextPage.disabled = currentPage >= totalPages;
    } catch (error) {
      console.error("Admin users fetch failed:", error);
      showError(error.message || "Could not load customer accounts.");
      elements.usersBody.replaceChildren();
      const row = elements.usersBody.insertRow();
      const cell = row.insertCell();
      cell.colSpan = 8;
      cell.className = "empty-state";
      cell.textContent = "Customer accounts could not be loaded.";
    }
  }

  async function toggleUser(button) {
    const isActive = button.dataset.active === "true";
    const action = isActive ? "suspend" : "activate";
    if (!window.confirm(`Are you sure you want to ${action} this account?`)) {
      return;
    }

    button.disabled = true;
    try {
      await request(`/api/admin/users/${encodeURIComponent(button.dataset.userId)}/suspend`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !isActive })
      });
      clearError();
      await Promise.all([loadUsers(currentPage), loadStats()]);
    } catch (error) {
      console.error("Update customer status failed:", error);
      showError(error.message || "Could not update this account.");
      button.disabled = false;
    }
  }

  function openPlanDialog(button) {
    const currentPlan = button.dataset.plan;
    elements.planSelect.value =
      ["starter", "pro", "agent"].includes(currentPlan) ? currentPlan : "starter";
    elements.planDays.value = "30";
    elements.planUserSummary.textContent =
      `${button.dataset.name} · current plan: ${currentPlan}` +
      (button.dataset.expiresAt
        ? ` · expires ${new Date(button.dataset.expiresAt).toLocaleDateString()}`
        : " · no active expiry");
    elements.planDialogError.textContent = "";
    elements.planDialogError.style.display = "none";
    elements.planDialog.showModal();
  }

  async function savePlan(event) {
    event.preventDefault();
    const userId = elements.planForm.dataset.userId;
    const plan = elements.planSelect.value;
    const daysToAdd = Number(elements.planDays.value);
    elements.savePlanBtn.disabled = true;
    elements.planDialogError.textContent = "";
    elements.planDialogError.style.display = "none";

    try {
      const data = await request(`/api/admin/users/${encodeURIComponent(userId)}/plan`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, daysToAdd })
      });
      elements.planDialog.close();
      clearError();
      showSuccess(data.message);
      await Promise.all([loadUsers(currentPage), loadStats()]);
    } catch (error) {
      console.error("Update customer plan failed:", error);
      elements.planDialogError.textContent =
        error.message || "Could not update this customer's plan.";
      elements.planDialogError.style.display = "block";
    } finally {
      elements.savePlanBtn.disabled = false;
    }
  }

  document.getElementById("logoutBtn").addEventListener("click", () => {
    localStorage.clear();
    window.location.href = "/login.html";
  });

  document.getElementById("refreshBtn").addEventListener("click", () => {
    clearError();
    loadStats();
    loadUsers(currentPage);
  });

  elements.previousPage.addEventListener("click", () => {
    if (currentPage > 1) loadUsers(currentPage - 1);
  });
  elements.nextPage.addEventListener("click", () => {
    if (currentPage < totalPages) loadUsers(currentPage + 1);
  });
  elements.usersBody.addEventListener("click", event => {
    const button = event.target.closest("button[data-user-id]");
    if (!button) return;
    if (button.dataset.action === "manage-plan") {
      elements.planForm.dataset.userId = button.dataset.userId;
      openPlanDialog(button);
    } else if (button.dataset.action === "toggle-status") {
      toggleUser(button);
    }
  });
  elements.planForm.addEventListener("submit", savePlan);
  elements.ownedWhatsAppForm.addEventListener("submit", connectOwnedWhatsApp);
  elements.disconnectOwnedWhatsAppBtn.addEventListener("click", disconnectOwnedWhatsApp);
  elements.whatsappTestForm.addEventListener("submit", sendWhatsAppTestMessage);
  document.getElementById("cancelPlanBtn").addEventListener("click", () => {
    elements.planDialog.close();
  });

  function applyFilters() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      clearError();
      loadUsers(1);
    }, 250);
  }

  elements.search.addEventListener("input", applyFilters);
  elements.plan.addEventListener("change", applyFilters);
  elements.status.addEventListener("change", applyFilters);

  loadStats();
  loadUsers();
  loadOwnedWhatsApp();
});
