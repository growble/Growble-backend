console.log("index.js loaded ✅");
document.addEventListener("DOMContentLoaded", () => {

// =====================
// BASIC AUTH GUARD
// =====================
const token = localStorage.getItem("token");
const role = localStorage.getItem("role");

if (!token || role !== "user") {
  localStorage.clear();
  window.location.href = "/login.html";
}

const accountDetailsToggle = document.getElementById("accountDetailsToggle");
const userMini = document.getElementById("userMini");
accountDetailsToggle.addEventListener("click", () => {
  const isExpanded = accountDetailsToggle.getAttribute("aria-expanded") === "true";
  accountDetailsToggle.setAttribute("aria-expanded", String(!isExpanded));
  accountDetailsToggle.textContent = isExpanded
    ? "Show account details"
    : "Hide account details";
  userMini.hidden = isExpanded;
});

// =====================
// LOGOUT
// =====================
document.getElementById("logoutBtn").addEventListener("click", () => {
  localStorage.removeItem("token");
  localStorage.removeItem("role");
  window.location.href = "/login.html";
});

// =====================
// MODAL open/close (index.html modal ids)
// =====================
const modal = document.getElementById("addLeadModal");
const importLeadsModal = document.getElementById("importLeadsModal");
const editModal = document.getElementById("editLeadModal");
const followUpDraftModal = document.getElementById("followUpDraftModal");
const lostReasonModal = document.getElementById("lostReasonModal");
const lostReasonSelect = document.getElementById("lostReasonSelect");
const confirmLostBtn = document.getElementById("confirmLostBtn");
const cancelLostBtn = document.getElementById("cancelLostBtn");
const lostReason = document.getElementById("lostReason");
const statusSelect = document.getElementById("editLeadStatus");

// ✅ delete modal
const deleteModal = document.getElementById("deleteModal");
const deleteLeadDetails = document.getElementById("deleteLeadDetails");
const confirmDeleteBtn = document.getElementById("confirmDeleteBtn");
const cancelDeleteBtn = document.getElementById("cancelDeleteBtn");

let deletingLeadId = null;
let deletingLeadIds = null;
let generatedFollowUpLeadId = null;
let selectedLeadIds = new Set();
let visibleLeadIds = [];
let bulkLeadOperation = false;
const MAX_SELECTED_LEADS = 500;
let crmConfig = null;


document.getElementById("addLeadBtn").addEventListener("click", () => {
  modal.classList.remove("hidden");
});

document.getElementById("importLeadsBtn").addEventListener("click", () => {
  importLeadsModal.classList.remove("hidden");
});
document.getElementById("closeImportLeads").addEventListener("click", () => {
  importLeadsModal.classList.add("hidden");
});

document.getElementById("closeLeadModal").addEventListener("click", () => {
  modal.classList.add("hidden");
});

document.getElementById("closeEditModal").addEventListener("click", () => {
  editModal.classList.add("hidden");
});
document.getElementById("closeFollowUpDraft").addEventListener("click", () => {
  generatedFollowUpLeadId = null;
  followUpDraftModal.classList.add("hidden");
});
document.getElementById("openFollowUpInWhatsApp").addEventListener("click", () => {
  const lead = leads.find(item => item._id === generatedFollowUpLeadId);
  const message = document.getElementById("followUpDraftText").value.trim();
  const phone = (lead?.phone || "").replace(/\D/g, "");
  if (!phone || !message) {
    showToast({
      title: "⚠ Check the draft",
      message: "A valid lead phone number and a message are required.",
      duration: 4000
    });
    return;
  }

  window.open(
    `https://wa.me/${phone}?text=${encodeURIComponent(message)}`,
    "_blank",
    "noopener,noreferrer"
  );
  generatedFollowUpLeadId = null;
  followUpDraftModal.classList.add("hidden");
});
cancelDeleteBtn.addEventListener("click", () => {
  deletingLeadId = null;
  deletingLeadIds = null;
  deleteModal.classList.add("hidden");
  confirmDeleteBtn.textContent = "🗑️ Yes, Delete";
});
confirmDeleteBtn.addEventListener("click", async () => {
  const isBulkDelete = Array.isArray(deletingLeadIds) && deletingLeadIds.length > 0;
  if (!deletingLeadId && !isBulkDelete) return;
  const singleLeadId = deletingLeadId;

  confirmDeleteBtn.disabled = true;
  bulkLeadOperation = isBulkDelete;
  updateBulkLeadControls();
  try {
    const request = {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` }
    };
    if (isBulkDelete) {
      request.headers["Content-Type"] = "application/json";
      request.body = JSON.stringify({ ids: deletingLeadIds });
    }
    const res = await fetch(
      isBulkDelete ? "/api/leads/bulk" : `/api/leads/${deletingLeadId}`,
      request
    );

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      showToast({
        title: "❌ Delete failed",
        message: data?.message || "Could not delete lead",
        duration: 4500
      });
      return;
    }

    deleteModal.classList.add("hidden");
    deletingLeadId = null;
    deletingLeadIds = null;
    if (isBulkDelete) selectedLeadIds.clear();
    else selectedLeadIds.delete(singleLeadId);

    showToast({
      title: "🗑️ Lead Deleted",
      message: isBulkDelete
        ? `${data.deleted || 0} selected lead(s) removed.`
        : "Lead removed successfully.",
      duration: 3500
    });

    await loadLeads();
  } catch (err) {
    console.error(err);
    showToast({
      title: "❌ Error",
      message: "Server error while deleting lead",
      duration: 4500
    });
  } finally {
    confirmDeleteBtn.disabled = false;
    confirmDeleteBtn.textContent = deletingLeadIds?.length
      ? `Delete ${deletingLeadIds.length} leads`
      : "🗑️ Yes, Delete";
    bulkLeadOperation = false;
    updateBulkLeadControls();
  }
});

document.getElementById("selectVisibleLeads").addEventListener("change", event => {
  if (event.target.checked) {
    for (const id of visibleLeadIds) {
      if (selectedLeadIds.has(id)) continue;
      if (selectedLeadIds.size >= MAX_SELECTED_LEADS) break;
      selectedLeadIds.add(id);
    }
    if (visibleLeadIds.some(id => !selectedLeadIds.has(id))) {
      showToast({
        title: "Selection limit",
        message: "Bulk actions support up to 500 leads at a time.",
        duration: 4000
      });
    }
  } else {
    visibleLeadIds.forEach(id => selectedLeadIds.delete(id));
  }
  renderUI();
});
document.getElementById("leadsBody").addEventListener("change", event => {
  if (!event.target.classList.contains("lead-select")) return;
  const id = event.target.dataset.leadId;
  if (
    event.target.checked &&
    !selectedLeadIds.has(id) &&
    selectedLeadIds.size >= MAX_SELECTED_LEADS
  ) {
    event.target.checked = false;
    showToast({
      title: "Selection limit",
      message: "Bulk actions support up to 500 leads at a time.",
      duration: 4000
    });
    return;
  }
  if (event.target.checked) selectedLeadIds.add(id);
  else selectedLeadIds.delete(id);
  renderUI();
});
document.getElementById("bulkStatusButton").addEventListener("click", updateSelectedLeadStatus);
document.getElementById("bulkDeleteButton").addEventListener("click", deleteSelectedLeads);
document.getElementById("clearLeadSelection").addEventListener("click", () => {
  selectedLeadIds.clear();
  renderUI();
});


// =====================
// DOM refs (pipeline counts)
// =====================
const countTotal = document.getElementById("countTotal");
const countNew = document.getElementById("countNew");
const countQualified = document.getElementById("countQualified");
const countProposal = document.getElementById("countProposal");
const countNegotiation = document.getElementById("countNegotiation");
const countClosedWon = document.getElementById("countClosedWon");
const countClosedLost = document.getElementById("countClosedLost");
const conversionRate = document.getElementById("conversionRate");
// =====================
// STATE
// =====================
let leads = [];
let editingLeadId = null;
let currentUserPlan = null;
let pendingLostUpdate = false;
let leadImportUsage = { used: 0, limit: 0 };

// =====================
// HELPERS
// =====================
function escapeHtml(str) {
  return String(str || "").replace(/[&<>"']/g, (m) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  }[m]));
}

function updateLeadImportUsage() {
  const usageLabel = document.getElementById("leadImportUsage");
  if (!usageLabel) return;
  const remaining = Math.max(0, leadImportUsage.limit - leadImportUsage.used);
  usageLabel.textContent =
    `${leadImportUsage.used}/${leadImportUsage.limit} leads imported this month · ${remaining} remaining`;
}

function formatDate(dateStr) {
  if (!dateStr) return "-";
  try {
    return new Date(dateStr).toISOString().slice(0, 10);
  } catch (e) {
    return String(dateStr).slice(0, 10);
  }
}

function daysDiff(dateStr) {
  if (!dateStr) return 9999;
  const d = new Date(dateStr);
  const t = new Date();

  const d0 = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const t0 = new Date(t.getFullYear(), t.getMonth(), t.getDate());

  const diff = Math.round((d0 - t0) / (1000 * 60 * 60 * 24));
  return diff;
}

function statusBadge(status) {
  const labels = {
    new: "New",
    qualified: "Qualified",
    proposal: "Proposal",
    negotiation: "Negotiation",
    closed_won: "Closed Won",
    closed_lost: "Closed Lost"
  };
  if (labels[status]) {
    return `<span class="badge b-${status.replace("_", "-")}">${labels[status]}</span>`;
  }
  return `<span class="badge">Unknown</span>`;
}
function followupRowClass(dateStr) {
  if (!dateStr) return "";

  const diff = daysDiff(dateStr);

  if (diff < 0) return "followup-overdue";
  if (diff === 0) return "followup-today";
  return "followup-upcoming";
}
function showFollowupPopup() {
  const today = new Date();
  const todayKey = "followup_toast_shown_" + today.toDateString();

  // ✅ show only once per day
  if (localStorage.getItem(todayKey)) return;

  // ✅ support all possible follow-up keys
  const getFollowupDate = (l) =>
    l.nextFollowUpAt || l.nextFollowup || l.nextFollowupAt || null;

  const todayCount = leads.filter(l => daysDiff(getFollowupDate(l)) === 0).length;
  const missedCount = leads.filter(l => daysDiff(getFollowupDate(l)) < 0).length;

  if (todayCount === 0 && missedCount === 0) return;

  let msg = "";
  if (todayCount > 0) msg += `✅ ${todayCount} follow-up(s) today\n`;
  if (missedCount > 0) msg += `⚠️ ${missedCount} overdue follow-up(s)\n`;

  // ✅ mark shown
  localStorage.setItem(todayKey, "yes");

  showToast({
    title: "📌 Follow-ups Summary",
    message: msg.trim(),
    duration: 6000
  });
}
let cachedTemplates = null;

async function fetchTemplates() {
  if (cachedTemplates) return cachedTemplates;

  try {
    const res = await fetch("/api/templates", {
      headers: {
        Authorization: `Bearer ${localStorage.getItem("token")}`
      }
    });

    cachedTemplates = await res.json();
    return cachedTemplates;

  } catch (err) {
    console.error("Template fetch error:", err);
    return {};
  }
}

function replaceVariables(template, lead) {
  return template
    .replace(/{name}/g, lead.name || "there")
    .replace(/{phone}/g, lead.phone || "");
}

async function getWhatsAppMessage(lead) {

  const defaultTemplates = {
    new: `Hello {name},\n\nThanks for reaching out to us.

How can we help with your inquiry?`,
    qualified: `Hello {name},\n\nThanks for sharing what you are looking for.

Would you like to discuss the next step?`,
    proposal: `Hello {name},\n\nI've shared the proposal for your review.

Please let me know if you have any questions.`,
    negotiation: `Hello {name},\n\nI'm following up on the proposal.

What would help us agree on the next step?`,
    closed_won: `Hello {name},\n\nThank you for choosing us. We look forward to working with you.`,
    closed_lost: `Hello {name},\n\nThank you for considering us. If your plans change, we're happy to reconnect.`
  };

  const savedTemplates = await fetchTemplates();
  const legacyTemplates = {
    qualified: savedTemplates.contacted || savedTemplates.interested,
    proposal: savedTemplates.interested,
    negotiation: savedTemplates.interested,
    closed_won: savedTemplates.closed,
    closed_lost: savedTemplates.lost
  };

  let template =
    savedTemplates[lead.status] ||
    legacyTemplates[lead.status] ||
    defaultTemplates[lead.status] ||
    "Hello {name}";

  // 🔥 auto greeting if missing
  if (!template.toLowerCase().includes("{name}")) {
    template = `Hi {name},\n\n` + template;
  }

  return replaceVariables(template, lead);
}
window.sendWhatsApp = async function sendWhatsApp(id) {

  // Prevent accidental duplicate WhatsApp openings
  if (window.__whatsappOpening) return;
  window.__whatsappOpening = true;

  try {

    const lead = leads.find(l => l._id === id);
    if (!lead) return;

    const message = await getWhatsAppMessage(lead);

    const phone = (lead.phone || "").replace(/\D/g, "");

    if (!phone) {
      showToast({
        title: "⚠ Invalid Phone",
        message: "This lead does not have a valid phone number.",
        duration: 4000
      });
      return;
    }

    const url =
      "https://wa.me/" +
      phone +
      "?text=" +
      encodeURIComponent(message);

    window.open(url, "_blank");

  } finally {

    // Allow another WhatsApp click after a short delay
    setTimeout(() => {
      window.__whatsappOpening = false;
    }, 1000);

  }
};

window.generateLeadFollowUp = async function generateLeadFollowUp(id, button) {
  const lead = leads.find(item => item._id === id);
  const phone = (lead?.phone || "").replace(/\D/g, "");
  if (!lead || !phone) {
    showToast({
      title: "⚠ Invalid Phone",
      message: "This lead does not have a valid phone number.",
      duration: 4000
    });
    return;
  }

  const originalButtonText = button.textContent;
  button.disabled = true;
  button.textContent = "Generating...";
  try {
    const response = await fetch(`/api/leads/${id}/generate-followup`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` }
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result.message || "Could not generate a follow-up draft.");
    }

    generatedFollowUpLeadId = id;
    document.getElementById("followUpDraftText").value = result.message;
    followUpDraftModal.classList.remove("hidden");
    await loadUser();
  } catch (error) {
    showToast({
      title: "❌ Draft generation failed",
      message: error.message || "Could not generate a follow-up draft.",
      duration: 5000
    });
  } finally {
    button.disabled = false;
    button.textContent = originalButtonText;
  }
};

window.showToast = function ({ title = "Notification", message = "", duration = 4500 } = {}) {
  const container = document.getElementById("toastContainer");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = "toast";

  toast.innerHTML = `
    <div class="toast-row">
      <div class="toast-title">${escapeHtml(title)}</div>
      <div class="toast-close">✕</div>
    </div>
    <div class="toast-body">${escapeHtml(message)}</div>
  `;

  container.appendChild(toast);

  // close btn
  toast.querySelector(".toast-close").addEventListener("click", () => {
    toast.remove();
  });

  // auto remove
  setTimeout(() => {
    if (toast.parentNode) toast.remove();
  }, duration);
}
window.sendTodayFollowups = async function () {

  const todayLeads = leads.filter(l => {
    const diff = daysDiff(l.nextFollowUpAt);
    return diff <= 0; // today or missed
  });

  if (todayLeads.length === 0) {
    showToast({
      title: "No follow-ups",
      message: "Set a follow-up date to today or earlier on a lead before sending due follow-ups.",
      duration: 4000
    });
    return;
  }

  const button = document.querySelector(
    '#quickActionsBox button[onclick="sendTodayFollowups()"]'
  );

  if (button) {
    button.disabled = true;
    button.innerHTML = "📲 Sending...";
  }

  try {

    const res = await fetch("/api/leads/send-followups", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${localStorage.getItem("token")}`,
        "Content-Type": "application/json"
      }
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data?.message || "Failed to send follow-ups");
    }
    await loadLeads();
    const firstFailure = data.results?.find(result => result.status === "failed");
    const resultMessage = firstFailure
      ? `${data.message} ${firstFailure.name || "Lead"}: ${firstFailure.reason}`
      : data.message || "Follow-ups sent successfully.";
    showToast({
      title: data.failed ? "⚠️ WhatsApp Follow-up Failed" : "✅ WhatsApp Follow-ups",
      message: resultMessage,
      duration: data.failed ? 10000 : 6000
    });

  } catch (err) {

    console.error("Bulk WhatsApp follow-up error:", err);

    showToast({
      title: "❌ WhatsApp Error",
      message: err.message || "Failed to send WhatsApp follow-ups.",
      duration: 6000
    });

  } finally {

    if (button) {
      button.disabled = false;
      button.innerHTML = "📲 Send WhatsApp follow-ups";
    }

  }

};

// =====================
// USER INFO (/api/user/me)
// =====================
async function loadUser() {
  try {
    const res = await fetch("/api/user/me", {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` }
    });

    const data = await res.json();
const usage =
data.usage || {};
leadImportUsage = {
  used: usage.leadImportsUsed || 0,
  limit: usage.leadImportsLimit || 0
};
updateLeadImportUsage();

console.log(
"Usage:",
usage
);
// 🔔 PLAN MESSAGES
if (data.planExpired) {
  showToast({
    title: "⚠ Plan Expired",
    message: "Your Growble plan has expired. You are now on Free Plan.",
    duration: 6000
  });
}

if (data.planExpiringSoon) {
  showToast({
    title: "⏳ Plan Expiring Soon",
    message: `Your plan will expire in ${data.planExpiringSoon} day(s).`,
    duration: 6000
  });
}

    const name = data?.user?.name || "User";
    const email = data?.user?.email || "";
    const plan = data?.user?.plan || "free";
    const workspace = data?.workspace || {};
    const teamBtn = document.getElementById("teamBtn");
    if (teamBtn) {
      teamBtn.hidden = !workspace.isOwner && !data.user.workspaceOwner;
    }
    const billingBtn = document.getElementById("billingBtn");
    if (billingBtn) {
      billingBtn.hidden = !workspace.isOwner;
    }
const businessName =
data?.user?.businessName || "";

const businessType =
data?.user?.businessType || "";

const offer =
data?.user?.offer || "";

const tone =
data?.user?.tone || "";

const knowledgeBase =
data?.user?.knowledgeBase || "";
    currentUserPlan = plan;
const aiBox =
document.getElementById(
"aiBusinessContent"
);

if(aiBox){

aiBox.innerHTML =

`
<div>

Business:
<b>
${escapeHtml(businessName)}
</b>

</div>

<div>

Industry:
${escapeHtml(businessType)}

</div>

<div>

Offer:
${escapeHtml(offer)}

</div>

<div>

Tone:
${escapeHtml(tone)}

</div>

<div>

Knowledge:
${
knowledgeBase
? "AI trained ✅"
: "Not trained ❌"
}

</div>
`;

}

    
// ✅ Handle Upgrade Button Visibility
const upgradeContainer = document.getElementById("upgradeBtnContainer");

if (upgradeContainer) {
  if (workspace.isOwner) {
    upgradeContainer.innerHTML = `
      <button class="btn btn-outline"
        onclick="window.location.href='/pricing.html'">
        ${plan === "free" ? "View plans" : "Renew / change plan"}
      </button>
    `;
  } else {
    upgradeContainer.innerHTML = "";
  }
}

    document.getElementById("userMini").innerHTML = `
<b><span id="accountNameDisplay">${escapeHtml(name)}</span></b> • ${escapeHtml(email)}
<br>
<button type="button" class="btn btn-outline" id="editAccountNameButton" style="margin-top:8px">
  Change account name
</button>
<form class="account-name-form" id="accountNameForm" hidden>
  <label for="accountNameInput">Account name
    <input id="accountNameInput" type="text" maxlength="80" autocomplete="name" required>
  </label>
  <div class="account-name-actions">
    <button type="submit" class="btn btn-primary" id="saveAccountNameButton">Save name</button>
    <button type="button" class="btn btn-outline" id="cancelAccountNameButton">Cancel</button>
  </div>
  <div class="account-name-status" id="accountNameStatus" role="status" aria-live="polite"></div>
</form>
<br>
Plan: <b style="color:#00d4ff">${escapeHtml({
  free: "Free",
  starter: "Starter",
  pro: "Pro AI",
  agent: "AI Sales Agent"
}[plan] || "Free")}</b>
${workspace.isOwner ? `<br>Workspace seats: ${workspace.memberCount}/${Number.isFinite(workspace.seatLimit) ? workspace.seatLimit : "Unlimited"}` : `<br>Workspace owner: ${escapeHtml(workspace.ownerName || "")}`}

<br>

${data.user.planExpiresAt
  ? `Expires: <b>${escapeHtml(formatDate(data.user.planExpiresAt))}</b><br>`
  : ""}

🤖 AI Replies:
${usage.aiRepliesUsed || 0}/${usage.aiRepliesLimit || 0}
${usage.aiReplyCreditsRemaining ? `<br>➕ Top-up credits: ${usage.aiReplyCreditsRemaining}` : ""}

<br>

${usage.aiQualificationLimit ? `🎯 AI Qualification:
${usage.aiQualificationUsed || 0}/${usage.aiQualificationLimit}<br>` : ""}

<br>

📥 Lead imports:
${usage.leadImportsUsed || 0}/${usage.leadImportsLimit || 0}
<br>

📲 Follow-ups:
${usage.followUpsUsed || 0}/${usage.followUpsLimit || 0}
${workspace.isOwner && ["starter", "pro", "agent"].includes(plan)
  ? `<br><button type="button" class="btn btn-outline" style="margin-top:8px" onclick="window.location.href='/payment.html?product=ai-reply-pack'">Buy 100 AI reply credits · ₹99</button>`
  : ""}
`;

    const editAccountNameButton = document.getElementById("editAccountNameButton");
    const accountNameForm = document.getElementById("accountNameForm");
    const accountNameInput = document.getElementById("accountNameInput");
    const accountNameStatus = document.getElementById("accountNameStatus");
    const accountNameDisplay = document.getElementById("accountNameDisplay");
    accountNameInput.value = name;

    editAccountNameButton.addEventListener("click", () => {
      accountNameStatus.textContent = "";
      accountNameForm.hidden = false;
      accountNameInput.focus();
      accountNameInput.select();
    });

    document.getElementById("cancelAccountNameButton").addEventListener("click", () => {
      accountNameForm.hidden = true;
      accountNameStatus.textContent = "";
      accountNameInput.value = accountNameDisplay.textContent;
    });

    accountNameForm.addEventListener("submit", async event => {
      event.preventDefault();
      const saveButton = document.getElementById("saveAccountNameButton");
      const updatedName = accountNameInput.value.trim().replace(/\s+/g, " ");
      if (!updatedName) {
        accountNameStatus.textContent = "Enter an account name.";
        return;
      }

      saveButton.disabled = true;
      accountNameStatus.textContent = "Saving...";
      try {
        const response = await fetch("/api/user/name", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({ name: updatedName })
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(result.message || "Could not update account name.");
        }

        accountNameDisplay.textContent = result.user.name;
        accountNameInput.value = result.user.name;
        accountNameForm.hidden = true;
        accountNameStatus.textContent = "";
        showToast({
          title: "Account name updated",
          message: "Your account name has been saved.",
          duration: 4000
        });
      } catch (error) {
        console.error("Account name update failed:", error);
        accountNameStatus.textContent = error.message || "Could not update account name.";
      } finally {
        saveButton.disabled = false;
      }
    });

    // Keep quick actions aligned with each plan's feature access.
    const quickActionsBox = document.getElementById("quickActionsBox");

if (quickActionsBox) {
  const canUseAiReplies = ["starter", "pro", "agent"].includes(plan);
  const canSendFollowups = ["starter", "pro", "agent"].includes(plan);
  const actions = [];

  if (canSendFollowups) {
    actions.push(`
      <button type="button" class="btn btn-primary"
        style="width:100%;margin-top:10px"
        onclick="event.stopPropagation(); sendTodayFollowups()">
        📲 Send WhatsApp follow-ups
      </button>
      <button class="btn btn-outline"
        style="width:100%;margin-top:10px"
        onclick="openTemplateEditor()">
        ✏ Edit WhatsApp Message Drafts
      </button>
    `);
  }

  if (canUseAiReplies) {
    actions.push(`
      <button class="btn btn-primary"
        style="width:100%;margin-top:10px"
        onclick="openAIGenerator()">
        🤖 Generate WhatsApp Message
      </button>
    `);
  }

  if (!canSendFollowups) {
    actions.push(`
      <button class="btn btn-outline"
        style="width:100%;margin-top:10px"
        onclick="window.location.href='/pricing.html'">
        Unlock paid-plan follow-up automation
      </button>
    `);
  }

  quickActionsBox.innerHTML = actions.join("");

}
  } catch (err) {
    document.getElementById("userMini").innerText = "Unable to load user info.";
  }
}

async function loadWhatsAppStatus() {
  const statusLabel = document.getElementById("whatsappIntegrationStatus");
  if (!statusLabel) return;

  try {
    const response = await fetch("/api/meta/status", {
      headers: { Authorization: `Bearer ${token}` }
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.message || "Could not load WhatsApp status.");
    }

    if (data.connected && data.whatsapp?.connected) {
      const phoneNumber = data.whatsapp.phoneNumber;
      statusLabel.textContent = phoneNumber
        ? `WhatsApp connected · ${phoneNumber}`
        : "WhatsApp connected";
    } else {
      statusLabel.textContent = "Connect WhatsApp Business";
    }
  } catch (error) {
    console.error("WhatsApp status load failed:", error);
    statusLabel.textContent = "WhatsApp status unavailable";
  }
}

// =====================
// LOAD LEADS (/api/leads)
// =====================
async function loadLeads() {
  try {
    const res = await fetch("/api/leads", {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` }
    });

    const data = await res.json();

    if (!res.ok) {
      leads = [];
      showToast({
  title: "⚠ Error Loading Leads",
  message: data?.message || "Failed to load leads",
  duration: 4500
});
      return;
    }

    // backend returns array directly
    leads = Array.isArray(data) ? data : (data?.leads || []);
console.log("First lead:", leads[0]);
renderUI();
showFollowupPopup(); // ✅ toast after dashboard open
  } catch (err) {
    console.error(err);
    leads = [];
    showToast({
  title: "❌ Server Error",
  message: "Server error while loading leads",
  duration: 4500
});
  }
}

// =====================
// PIPELINE COUNTS
// =====================
function renderPipelineCounts(list) {

  const total = list.length;
  const newCount = list.filter(l => l.status === "new").length;
  const qualified = list.filter(l => l.status === "qualified").length;
  const proposal = list.filter(l => l.status === "proposal").length;
  const negotiation = list.filter(l => l.status === "negotiation").length;
  const closedWon = list.filter(l => l.status === "closed_won").length;
  const closedLost = list.filter(l => l.status === "closed_lost").length;
  const missed = list.filter(l => daysDiff(l.nextFollowUpAt) < 0).length;


  countTotal.innerText = total;
  countNew.innerText = newCount;
  countQualified.innerText = qualified;
  countProposal.innerText = proposal;
  countNegotiation.innerText = negotiation;
  countClosedWon.innerText = closedWon;
  countClosedLost.innerText = closedLost;
  document.getElementById("countMissed").innerText = missed;

  let conversion = 0;

  if (total > 0) {
    conversion = Math.round((closedWon / total) * 100);
  }

  conversionRate.innerText = conversion + "%";
}
function renderLostAnalytics(list){

  const box = document.getElementById("lostAnalyticsBox");
  if(!box) return;

  // show box only when rendering
  box.style.display = "block";

  // wait for plan
  if(currentUserPlan === null){
    box.style.display = "none";
    return;
  }

  // ⏳ Wait until plan is loaded
  if(!currentUserPlan) return;

  // 🔒 Free plan lock
  if (
  currentUserPlan !== "pro" &&
  currentUserPlan !== "agent"
){
    box.innerHTML = `
      <div style="
        padding:15px;
        border-radius:12px;
        background:rgba(0,0,0,0.35);
        border:1px solid rgba(255,255,255,0.08);
        text-align:center;
      ">
        <div style="font-size:24px;margin-bottom:6px;">🔒</div>
        <div style="font-weight:700;margin-bottom:6px;">
          Lost Lead Analytics
        </div>
        <div style="font-size:12px;opacity:0.75;margin-bottom:10px;">
          Available in Growble Pro
        </div>
        <button class="btn btn-primary"
          onclick="window.location.href='/payment.html'">
          Upgrade to Pro
        </button>
      </div>
    `;
    return;
  }

  // 🔒 LOCK FOR FREE USERS
  if (
  currentUserPlan !== "pro" &&
  currentUserPlan !== "agent"
) {
    box.innerHTML = `
      <div style="
        padding:15px;
        border-radius:12px;
        background:rgba(0,0,0,0.35);
        border:1px solid rgba(255,255,255,0.08);
        text-align:center;
      ">
        <div style="font-size:24px;margin-bottom:6px;">🔒</div>
        <div style="font-weight:700;margin-bottom:6px;">
          Lost Lead Analytics
        </div>
        <div style="font-size:12px;opacity:0.75;margin-bottom:10px;">
          Available in Growble Pro
        </div>
        <button class="btn btn-primary"
          onclick="window.location.href='/payment.html'">
          Upgrade to Pro
        </button>
      </div>
    `;
    return;
  }
  const reasons = {
    expensive:0,
    competitor:0,
    not_interested:0,
    no_response:0
  };

  list.forEach(l=>{
    if(l.status === "closed_lost" && l.lostReason){
      if(reasons[l.lostReason] !== undefined){
        reasons[l.lostReason]++;
      }
    }
  });

  const totalLost =
    reasons.expensive +
    reasons.competitor +
    reasons.not_interested +
    reasons.no_response;

  if(totalLost === 0){
    box.innerHTML = `<span class="small">No lost lead data yet.</span>`;
    return;
  }

  box.innerHTML = `
    <div>Too Expensive: <b>${reasons.expensive}</b></div>
    <div>Joined Competitor: <b>${reasons.competitor}</b></div>
    <div>Not Interested: <b>${reasons.not_interested}</b></div>
    <div>No Response: <b>${reasons.no_response}</b></div>
  `;
}

// =====================
// FOLLOW-UP CALENDAR
// =====================
function renderCalendar(list) {
  const todayBox = document.getElementById("todayBox");
  const weekBox = document.getElementById("weekBox");
  todayBox.innerHTML = "";
  weekBox.innerHTML = "";

  const todayLeads = list.filter(l => daysDiff(l.nextFollowUpAt) === 0);
  const weekLeads = list.filter(l => {
    const diff = daysDiff(l.nextFollowUpAt);
    return diff >= 1 && diff <= 7;
  });

  if (todayLeads.length === 0) {
    todayBox.innerHTML = `<div class="small">No follow-ups due today.</div>`;
  } else {
    todayLeads.forEach(l => {
      todayBox.innerHTML += `
        <div class="cal-task">
          <b>${escapeHtml(l.name)}</b><br/>
          <span class="small">${formatDate(l.nextFollowUpAt)} • ${escapeHtml(l.note || "")}</span>
        </div>
      `;
    });
  }

  if (weekLeads.length === 0) {
    weekBox.innerHTML = `<div class="small">No follow-ups this week.</div>`;
  } else {
    weekLeads.forEach(l => {
      weekBox.innerHTML += `
        <div class="cal-task">
          <b>${escapeHtml(l.name)}</b><br/>
          <span class="small">${formatDate(l.nextFollowUpAt)} • ${escapeHtml(l.note || "")}</span>
        </div>
      `;
    });
  }
}

// =====================
// RENDER UI
// =====================
function updateBulkLeadControls() {
  const selectedCount = selectedLeadIds.size;
  const visibleSelectedCount = visibleLeadIds.filter(id => selectedLeadIds.has(id)).length;
  const selectVisible = document.getElementById("selectVisibleLeads");
  document.getElementById("selectedLeadCount").textContent = `${selectedCount} selected`;
  document.getElementById("bulkStatusButton").disabled =
    selectedCount === 0 || bulkLeadOperation;
  document.getElementById("bulkDeleteButton").disabled =
    selectedCount === 0 || bulkLeadOperation;
  document.getElementById("clearLeadSelection").disabled =
    selectedCount === 0 || bulkLeadOperation;
  selectVisible.disabled = visibleLeadIds.length === 0 || bulkLeadOperation;
  selectVisible.checked =
    visibleLeadIds.length > 0 && visibleSelectedCount === visibleLeadIds.length;
  selectVisible.indeterminate =
    visibleSelectedCount > 0 && visibleSelectedCount < visibleLeadIds.length;
  document.querySelectorAll("#leadsBody .lead-select").forEach(checkbox => {
    checkbox.disabled = bulkLeadOperation;
  });
}

function renderUI() {
  const availableLeadIds = new Set(leads.map(lead => String(lead._id)));
  for (const id of selectedLeadIds) {
    if (!availableLeadIds.has(id)) selectedLeadIds.delete(id);
  }

  const search = document.getElementById("searchInput").value.toLowerCase();
  const status = document.getElementById("statusFilter").value;
  const follow = document.getElementById("followupFilter").value;

  let filtered = leads.filter(l =>
    (l.name || "").toLowerCase().includes(search) ||
    (l.phone || "").toLowerCase().includes(search)
  );

  if (status !== "all") {
    filtered = filtered.filter(l => l.status === status);
  }

  if (follow !== "all") {
    filtered = filtered.filter(l => {
      const diff = daysDiff(l.nextFollowUpAt);
      if (follow === "today") return diff === 0;
      if (follow === "week") return diff >= 0 && diff <= 7;
      if (follow === "missed") return diff < 0;
      return true;
    });
  }
// ✅ Sort leads
filtered.sort((a, b) => {

  // 1️⃣ Lost leads always go to bottom
  if (a.status === "closed_lost" && b.status !== "closed_lost") return 1;
  if (a.status !== "closed_lost" && b.status === "closed_lost") return -1;

  // 2️⃣ Otherwise sort by follow-up date
  const da = a.nextFollowUpAt ? new Date(a.nextFollowUpAt).getTime() : Infinity;
  const db = b.nextFollowUpAt ? new Date(b.nextFollowUpAt).getTime() : Infinity;

  return da - db;
});
  visibleLeadIds = filtered.map(lead => String(lead._id));

  renderPipelineCounts(filtered);
  renderLostAnalytics(leads);

  // table
  const tbody = document.getElementById("leadsBody");
  tbody.innerHTML = "";

  filtered.forEach(l => {
    const diff = daysDiff(l.nextFollowUpAt);

    const followText =
      l.nextFollowUpAt
        ? (diff === 0 ? "Today" : (diff < 0 ? `${Math.abs(diff)} days missed` : `In ${diff} days`))
        : "-";

    const tr = document.createElement("tr");
tr.className = followupRowClass(l.nextFollowUpAt);


    tr.innerHTML = `
  <td>
    <input class="lead-select" type="checkbox" data-lead-id="${String(l._id)}"
      aria-label="Select ${escapeHtml(l.name)}"
      ${selectedLeadIds.has(String(l._id)) ? "checked" : ""}
      style="width:auto;" />
  </td>
  <td>
    <b>${escapeHtml(l.name)}</b><br/>
    <span class="small">📞 ${escapeHtml(l.phone || "")}</span><br/>
    ${
      l.email
        ? `<span class="small">✉️ ${escapeHtml(l.email)}</span><br/>`
        : ""
    }
    ${
      l.lastContactedAt
        ? `<span class="small" style="opacity:0.6">
             🕒 Last contacted: ${formatDate(l.lastContactedAt)}
           </span><br/>`
        : ""
    }
    <span class="small">
      ${escapeHtml(
        l.notes
          ? (l.notes.length > 40
              ? l.notes.substring(0, 40) + "..."
              : l.notes)
          : ""
      )}
${["pro", "agent"].includes(currentUserPlan) ? `
<div style="margin-top:6px;font-size:12px;">
  🧠 ${escapeHtml(l.aiLeadTemperature || "cold")} • 🎯 ${l.aiScore || 0}/100 • ${escapeHtml(l.aiSentiment || "neutral")}
  <br>${escapeHtml(l.aiSummary || "")}
  <br>Next: ${escapeHtml(l.aiNextAction || "")}
</div>
` : ""}
    </span>
  </td>
  <td>${statusBadge(l.status)}</td>
  <td>
    <b>${formatDate(l.nextFollowUpAt)}</b><br/>
    <span class="small">${followText}</span>
  </td>
  <td>
  <div class="lead-actions ${["starter", "pro", "agent"].includes(currentUserPlan) ? "" : "lead-actions-free"}">

    <button class="btn btn-outline"
      onclick="openEditLead('${l._id}')">
      Edit
    </button>

    <button type="button" class="btn btn-primary"
      onclick="event.stopPropagation(); sendWhatsApp('${l._id}')">
      WhatsApp
    </button>

    ${["starter", "pro", "agent"].includes(currentUserPlan) ? `
    <button type="button" class="btn btn-outline"
      onclick="event.stopPropagation(); generateLeadFollowUp('${l._id}', this)">
      Generate follow-up
    </button>
    ` : ""}

    <button class="btn btn-danger"
      onclick="deleteLead('${l._id}')">
      Delete
    </button>

  </div>
</td>
`;

    tbody.appendChild(tr);
  });

  updateBulkLeadControls();

  // calendar uses ALL leads
  renderCalendar(leads);
}

// =====================
// FILTER EVENTS
// =====================
document.getElementById("searchInput").addEventListener("input", renderUI);
document.getElementById("statusFilter").addEventListener("change", renderUI);
document.getElementById("followupFilter").addEventListener("change", renderUI);

document.getElementById("addLeadTaskButton").addEventListener("click", async () => {
  if (!editingLeadId) return;
  const title = document.getElementById("newLeadTaskTitle").value.trim();
  if (!title) {
    showToast({ title: "Task title required", message: "Enter a title for the task.", duration: 3000 });
    return;
  }
  try {
    const response = await fetch(`/api/crm/leads/${editingLeadId}/tasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        title,
        dueAt: document.getElementById("newLeadTaskDue").value || null,
        assignedTo: document.getElementById("editLeadOwner").value || null
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || "Could not add task.");
    document.getElementById("newLeadTaskTitle").value = "";
    document.getElementById("newLeadTaskDue").value = "";
    await openEditLead(editingLeadId);
    await loadCrmFeatures();
  } catch (error) {
    showToast({ title: "❌ Task failed", message: error.message, duration: 4000 });
  }
});

// =====================
// ADD LEAD (POST /api/leads)
// =====================
document.getElementById("addLeadForm").addEventListener("submit", async (e) => {
  e.preventDefault();

  const payload = {
    name: document.getElementById("leadName").value.trim(),
    phone: document.getElementById("leadPhone").value.trim(),
    email: document.getElementById("leadEmail").value.trim(),
    whatsappOptIn: document.getElementById("leadWhatsAppOptIn").checked,
    notes: document.getElementById("leadNote").value.trim(),
    status: document.getElementById("leadStatus").value,
    nextFollowUpAt: document.getElementById("followupDate").value || null,
    dealValue: document.getElementById("leadDealValue").value || 0,
    expectedCloseDate: document.getElementById("leadExpectedCloseDate").value || null,
    campaign: document.getElementById("leadCampaign").value.trim(),
    lostReason: lostReasonSelect.value || null,
  };

  try {
    const res = await fetch("/api/leads", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    });

    const data = await res.json();

    if (!res.ok) {
  showToast({
    title: "❌ Cannot Add Lead",
    message: data?.message || "Failed to add lead",
    duration: 4500
  });
  return;
}

    showToast({
  title: "✅ Lead Added",
  message: data.qualificationStatus === "unavailable"
    ? "Lead saved, but AI scoring could not run. Try again later."
    : data.qualificationStatus === "limit_reached"
      ? "Lead saved. Your monthly AI qualification limit has been reached."
      : "New lead saved successfully.",
  duration: 3500
});

modal.classList.add("hidden");
document.getElementById("addLeadForm").reset();

await loadLeads();

  } catch (err) {
    console.error(err);
    showToast({
  title: "❌ Server Error",
  message: "Something went wrong on server",
  duration: 4500
});
  }
});

document.getElementById("importLeadsForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const fileInput = document.getElementById("leadImportFile");
  const submitButton = document.getElementById("importLeadsSubmit");
  const file = fileInput.files[0];
  if (!file) return;

  const formData = new FormData();
  formData.append("file", file);
  submitButton.disabled = true;
  submitButton.textContent = "Uploading...";

  try {
    const response = await fetch("/api/leads/import", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: formData
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (result.used !== undefined && result.limit !== undefined) {
        leadImportUsage = { used: result.used, limit: result.limit };
        updateLeadImportUsage();
      }
      showToast({
        title: "❌ Import failed",
        message: (result.message || "Could not import leads.") +
          (result.updatedFollowUps ? ` ${result.updatedFollowUps} follow-up date(s) updated.` : ""),
        duration: 5000
      });
      return;
    }

    const summary = [
      `${result.imported || 0} imported`,
      `${result.skippedDuplicates || 0} duplicates skipped`,
      `${result.invalidRows || 0} invalid rows`
    ];
    if (result.updatedFollowUps) {
      summary.push(`${result.updatedFollowUps} follow-up date(s) updated`);
    }
    if (result.skippedByLimit) {
      summary.push(`${result.skippedByLimit} skipped because the monthly limit was reached`);
    }
    if (result.failedRows) {
      summary.push(`${result.failedRows} failed while saving`);
    }
    if (result.statusesDefaulted) {
      summary.push(`${result.statusesDefaulted} status value(s) not recognized; set to New`);
    }
    const rowIssues = (result.issues || []).slice(0, 3).map(issue =>
      `Row ${issue.row}: ${issue.errors.join(", ")}`
    );
    showToast({
      title: "✅ Lead import complete",
      message: summary.join(" · ") + (rowIssues.length ? `\n${rowIssues.join("\n")}` : ""),
      duration: 6000
    });
    importLeadsModal.classList.add("hidden");
    document.getElementById("importLeadsForm").reset();
    leadImportUsage = {
      used: result.used || 0,
      limit: result.limit || 0
    };
    updateLeadImportUsage();
    await Promise.all([loadLeads(), loadUser()]);
  } catch (error) {
    console.error("Lead import error:", error);
    showToast({
      title: "❌ Import failed",
      message: "A server error occurred while importing leads.",
      duration: 5000
    });
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Upload Leads";
  }
});

// =====================
// EDIT LEAD (open modal)
// =====================
window.openEditLead = async function openEditLead(id) {
  const cachedLeadIndex = leads.findIndex(x => x._id === id);
  if (cachedLeadIndex === -1) {
  showToast({
    title: "⚠ Error",
    message: "Lead not found",
    duration: 4000
  });
  return;
}

  let lead = leads[cachedLeadIndex];
  try {
    const requestHeaders = { "Content-Type": "application/json" };
    requestHeaders["Author" + "ization"] = "Be" + "arer " + token;
    const res = await fetch(`/api/leads/${id}`, {
      headers: requestHeaders
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      throw new Error(data.message || "Could not load this lead.");
    }

    lead = data;
    leads[cachedLeadIndex] = lead;
  } catch (error) {
    console.error("Load lead conversation error:", error);
    showToast({
      title: "❌ Could not load messages",
      message: error.message || "Please try again.",
      duration: 4000
    });
    return;
  }

  editingLeadId = id;

  document.getElementById("editLeadName").value = lead.name || "";
  document.getElementById("editLeadPhone").value = lead.phone || "";
  document.getElementById("editLeadEmail").value = lead.email || "";
  document.getElementById("editLeadWhatsAppOptIn").checked = lead.whatsappOptIn === true;
  document.getElementById("editLeadNote").value = lead.notes || "";
  document.getElementById("editLeadStatus").value = lead.status || "new";
  document.getElementById("editLeadDealValue").value = lead.dealValue || 0;
  document.getElementById("editLeadExpectedCloseDate").value =
    lead.expectedCloseDate ? formatDate(lead.expectedCloseDate) : "";
  document.getElementById("editLeadCampaign").value = lead.campaign || "";
  document.getElementById("editLeadOwner").value =
    lead.owner ? String(lead.owner) : "";

  document.getElementById("editFollowupDate").value =
    lead.nextFollowUpAt ? formatDate(lead.nextFollowUpAt) : "";

  editModal.classList.remove("hidden");
const conversationBox = document.getElementById("conversationBox");
conversationBox.innerHTML = "";

if (lead.conversation && lead.conversation.length > 0) {
  lead.conversation.slice(-100).forEach(item => {
    const isCustomer = item.role === "user";
    const timestamp = item.createdAt
      ? new Date(item.createdAt).toLocaleString()
      : "";

    conversationBox.innerHTML += `
      <div style="
        margin-bottom:10px;
        padding:10px 12px;
        border-radius:12px;
        background:${isCustomer ? "rgba(255,255,255,0.07)" : "rgba(0,212,255,0.10)"};
        border:1px solid ${isCustomer ? "rgba(255,255,255,0.10)" : "rgba(0,212,255,0.18)"};
        white-space:pre-wrap;
        overflow-wrap:anywhere;
      ">
        <div style="font-size:11px;font-weight:700;margin-bottom:5px;color:${isCustomer ? "#dce8f5" : "#00d4ff"}">
          ${isCustomer ? "Customer" : "Growble"}
          <span style="float:right;opacity:0.65;font-weight:400">${escapeHtml(timestamp)}</span>
        </div>
        <div>${escapeHtml(item.content)}</div>
      </div>
    `;
  });
} else {
  conversationBox.innerHTML = "<span class='small'>No WhatsApp messages recorded for this lead yet.</span>";
}

const humanTakeoverControls = document.getElementById("humanTakeoverControls");
const humanTakeoverButton = document.getElementById("humanTakeoverButton");
const humanReplyForm = document.getElementById("humanReplyForm");
const humanReplyText = document.getElementById("humanReplyText");
const canUseHumanTakeover =
  currentUserPlan === "pro" || currentUserPlan === "agent";
humanTakeoverControls.style.display = canUseHumanTakeover ? "block" : "none";
humanTakeoverButton.textContent = lead.humanTakeover
  ? "Resume AI replies"
  : "Take over conversation";
humanReplyForm.style.display = lead.humanTakeover ? "block" : "none";
humanTakeoverButton.onclick = async () => {
  try {
    const res = await fetch(`/api/leads/${id}/human-takeover`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ enabled: !lead.humanTakeover })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || "Could not update human takeover.");
    }
    await window.openEditLead(id);
  } catch (error) {
    showToast({
      title: "❌ Could not update takeover",
      message: error.message,
      duration: 4000
    });
  }
};
document.getElementById("sendHumanReplyButton").onclick = async () => {
  const message = humanReplyText.value.trim();
  if (!message) return;

  try {
    const res = await fetch(`/api/leads/${id}/send-whatsapp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ message })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || "Could not send the manual reply.");
    }
    humanReplyText.value = "";
    await window.openEditLead(id);
    showToast({
      title: "✅ Reply sent",
      message: "Your manual WhatsApp reply was sent.",
      duration: 3500
    });
  } catch (error) {
    showToast({
      title: "❌ Reply failed",
      message: error.message,
      duration: 4000
    });
  }
};

// Render activity log (PRO only)
const logBox = document.getElementById("activityLogBox");
const activitySection = document.getElementById("activitySection");

if (
  currentUserPlan !== "pro" &&
  currentUserPlan !== "agent"
) {

  activitySection.style.display = "block";

  logBox.innerHTML = `
    <div style="
      padding:15px;
      border-radius:12px;
      background:rgba(0,0,0,0.25);
      border:1px solid rgba(255,255,255,0.08);
      text-align:center;
    ">
      <div style="font-size:22px;margin-bottom:8px;">🔒</div>
      <div style="font-weight:600;margin-bottom:6px;">
        Activity Log is available in Pro Plan
      </div>
      <div style="font-size:12px;opacity:0.7;margin-bottom:12px;">
        Track every status change, follow-up update and automation history.
      </div>
      <button 
        class="btn btn-primary"
        onclick="window.location.href='/payment.html'">
        Upgrade to Pro
      </button>
    </div>
  `;

} else {

  activitySection.style.display = "block";
  logBox.innerHTML = "";

  if (lead.activityLog && lead.activityLog.length > 0) {
    lead.activityLog.slice().reverse().forEach(item => {
      logBox.innerHTML += `
        <div style="
          font-size:12px;
          margin-bottom:8px;
          padding:8px;
          border-radius:8px;
          background:rgba(255,255,255,0.05);
        ">
          ${item.action}<br/>
          <span style="opacity:0.6">${formatDate(item.date)}</span>
        </div>
      `;
    });
  } else {
    logBox.innerHTML = "<span class='small'>No activity yet.</span>";
  }
}

    const tasksBox = document.getElementById("tasksBox");
    tasksBox.innerHTML = "";
    if (lead.tasks && lead.tasks.length) {
      lead.tasks.slice().reverse().forEach(task => {
        const row = document.createElement("div");
        row.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px;margin-bottom:6px;border-radius:8px;background:rgba(255,255,255,.05)";
        row.innerHTML = `
          <span>${task.completed ? "✅" : "⭕"} ${escapeHtml(task.title)}<br/>
          <span class="small">${task.dueAt ? formatDate(task.dueAt) : "No due date"}</span></span>
          <button type="button" class="btn btn-outline" data-task-id="${task._id}">
            ${task.completed ? "Reopen" : "Complete"}
          </button>
        `;
        row.querySelector("button").addEventListener("click", async () => {
          try {
            await fetch(`/api/crm/leads/${id}/tasks/${task._id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
              body: JSON.stringify({ completed: !task.completed })
            }).then(async response => {
              const data = await response.json();
              if (!response.ok) throw new Error(data.message || "Could not update task.");
            });
            await openEditLead(id);
            await loadCrmFeatures();
          } catch (error) {
            showToast({ title: "❌ Task update failed", message: error.message, duration: 4000 });
          }
        });
        tasksBox.append(row);
      });
    } else {
      tasksBox.innerHTML = "<span class='small'>No tasks yet.</span>";
    }
};

// =====================
// EDIT LEAD (submit PUT)
// =====================
document.getElementById("editLeadForm").addEventListener("submit", async (e) => {
  e.preventDefault();
const status = document.getElementById("editLeadStatus").value;

if(status === "closed_lost" && !pendingLostUpdate){
  lostReasonModal.classList.remove("hidden");
  return;
}
  if (!editingLeadId) return;

  const payload = {
    name: document.getElementById("editLeadName").value.trim(),
    phone: document.getElementById("editLeadPhone").value.trim(),
    email: document.getElementById("editLeadEmail").value.trim(),
    whatsappOptIn: document.getElementById("editLeadWhatsAppOptIn").checked,
    notes: document.getElementById("editLeadNote").value.trim(),
    status: document.getElementById("editLeadStatus").value,
    nextFollowUpAt: document.getElementById("editFollowupDate").value || null,
    owner: document.getElementById("editLeadOwner").value || null,
    dealValue: document.getElementById("editLeadDealValue").value || 0,
    expectedCloseDate: document.getElementById("editLeadExpectedCloseDate").value || null,
    campaign: document.getElementById("editLeadCampaign").value.trim(),
    lostReason: lostReasonSelect.value || null
  };

  try {
    const res = await fetch(`/api/leads/${editingLeadId}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json();

    if (!res.ok) {
  showToast({
    title: "❌ Update Failed",
    message: data?.message || "Failed to update lead",
    duration: 4500
  });
  return;
}

    editModal.classList.add("hidden");
editingLeadId = null;

showToast({
  title: "✏️ Lead Updated",
  message: data.qualificationStatus === "unavailable"
    ? "Changes saved, but AI scoring could not run. Try again later."
    : data.qualificationStatus === "limit_reached"
      ? "Changes saved. Your monthly AI qualification limit has been reached."
      : "Changes saved successfully.",
  duration: 3500
});

await loadLeads();

  } catch (err) {
    console.error(err);
    showToast({
  title: "❌ Server Error",
  message: "Server error updating lead",
  duration: 4500
});
  }
});

// =====================
// DELETE LEAD
// =====================
async function updateSelectedLeadStatus() {
  const ids = Array.from(selectedLeadIds);
  const status = document.getElementById("bulkLeadStatus").value;
  if (!ids.length) return;
  if (!status) {
    showToast({
      title: "Choose a pipeline stage",
      message: "Select the new stage before updating leads.",
      duration: 3500
    });
    return;
  }

  bulkLeadOperation = true;
  updateBulkLeadControls();
  try {
    const response = await fetch("/api/leads/bulk-status", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ ids, status })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(result.message || "Could not update selected leads.");
    }

    selectedLeadIds.clear();
    document.getElementById("bulkLeadStatus").value = "";
    showToast({
      title: "✅ Pipeline stages updated",
      message: result.message || `${result.updated || 0} lead(s) updated.`,
      duration: 4000
    });
    await loadLeads();
  } catch (error) {
    showToast({
      title: "❌ Update failed",
      message: error.message || "Could not update selected leads.",
      duration: 5000
    });
  } finally {
    bulkLeadOperation = false;
    updateBulkLeadControls();
  }
}

function deleteSelectedLeads() {
  const ids = Array.from(selectedLeadIds);
  if (!ids.length) return;

  deletingLeadId = null;
  deletingLeadIds = ids;
  deleteLeadDetails.textContent =
    `Delete ${ids.length} selected lead(s)? This action cannot be undone.`;
  confirmDeleteBtn.textContent = `Delete ${ids.length} leads`;
  deleteModal.classList.remove("hidden");
}

window.deleteLead = function deleteLead(id) {
  const lead = leads.find(x => x._id === id);
  if (!lead) return;

  deletingLeadId = id;
  deletingLeadIds = null;
  confirmDeleteBtn.textContent = "🗑️ Yes, Delete";

  deleteLeadDetails.innerHTML = `
    <div style="font-weight:900;color:#00d4ff;margin-bottom:6px;">${lead.name || "Unnamed Lead"}</div>
    <div style="font-size:13px;opacity:0.85;">📞 ${lead.phone || "-"}</div>
    <div style="font-size:12px;opacity:0.7;margin-top:6px;">Status: ${lead.status || "-"}</div>
  `;

  deleteModal.classList.remove("hidden");
};
window.openTemplateEditor = async function () {

  if (!["starter", "pro", "agent"].includes(currentUserPlan)) {
    showToast({
      title: "🔒 Starter Feature",
      message: "WhatsApp templates are available on paid plans.",
      duration: 4000
    });
    return;
  }

  try {
    const res = await fetch("/api/templates", {
      headers: {
        Authorization: `Bearer ${localStorage.getItem("token")}`
      }
    });

    const templates = await res.json();

    document.getElementById("tplNew").value = templates.new || "";
    document.getElementById("tplQualified").value = templates.qualified || templates.contacted || "";
    document.getElementById("tplProposal").value = templates.proposal || templates.interested || "";
    document.getElementById("tplNegotiation").value = templates.negotiation || templates.interested || "";
    document.getElementById("tplClosedWon").value = templates.closed_won || templates.closed || "";
    document.getElementById("tplClosedLost").value = templates.closed_lost || templates.lost || "";

    document.getElementById("templateModal").classList.remove("hidden");

  } catch (err) {
    console.error(err);

    showToast({
      title: "❌ Error",
      message: "Failed to load templates",
      duration: 4000
    });
  }
};
window.saveTemplates = async function () {

  const templates = {
    new: document.getElementById("tplNew").value.trim(),
    qualified: document.getElementById("tplQualified").value.trim(),
    proposal: document.getElementById("tplProposal").value.trim(),
    negotiation: document.getElementById("tplNegotiation").value.trim(),
    closed_won: document.getElementById("tplClosedWon").value.trim(),
    closed_lost: document.getElementById("tplClosedLost").value.trim()
  };

  try {
    const res = await fetch("/api/templates", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${localStorage.getItem("token")}`
      },
      body: JSON.stringify({ templates })
    });

    if (!res.ok) throw new Error("Failed to save");

    document.getElementById("templateModal").classList.add("hidden");

    showToast({
      title: "Templates Saved",
      message: "Saved 🚀",
      duration: 4000
    });

  } catch (err) {
    console.error(err);

    showToast({
      title: "❌ Error",
      message: "Failed to save templates",
      duration: 4000
    });
  }
};
window.closeTemplateModal = function () {
  document.getElementById("templateModal").classList.add("hidden");
};
confirmLostBtn.addEventListener("click", () => {

  const reason = lostReasonSelect.value;

  if(!reason){
    showToast({
      title:"Reason Required",
      message:"Please select why the lead was lost.",
      duration:4000
    });
    return;
  }

  pendingLostUpdate = true;

  lostReasonModal.classList.add("hidden");

  document.getElementById("editLeadForm").dispatchEvent(
    new Event("submit")
  );

});
cancelLostBtn.addEventListener("click", () => {

  pendingLostUpdate = false;
  lostReasonModal.classList.add("hidden");

});
window.openAIGenerator = function () {
  document.getElementById("aiModal").classList.remove("hidden");
};

window.closeAIModal = function () {
  document.getElementById("aiModal").classList.add("hidden");
};

window.generateAI = async function () {

  const prompt = document.getElementById("aiPrompt").value.trim();

  if (!prompt) {
    showToast({
      title: "⚠ Enter prompt",
      message: "Describe situation first",
      duration: 3000
    });
    return;
  }

  const resultBox = document.getElementById("aiResult");
  const generateButton = document.getElementById("aiGenerateBtn");
  const originalButtonText = generateButton.textContent;
  resultBox.value = "Generating...";
  generateButton.disabled = true;
  generateButton.textContent = "Generating...";

  try {
    const res = await fetch("/api/ai/generate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${localStorage.getItem("token")}`
      },
      body: JSON.stringify({ prompt })
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      throw new Error(data.message || "Could not generate a message.");
    }

    if (typeof data.message !== "string" || !data.message.trim()) {
      throw new Error("AI returned an empty message. Please try again.");
    }

    resultBox.value = data.message;

  } catch (err) {
    console.error(err);

    resultBox.value = "";

    showToast({
      title: "❌ AI Error",
      message: err.message || "Could not generate a message. Please try again.",
      duration: 4000
    });
  } finally {
    generateButton.disabled = false;
    generateButton.textContent = originalButtonText;
  }
};

// =====================
// INIT
// =====================
const CRM_STAGE_LABELS = {
  new: "New",
  qualified: "Qualified",
  proposal: "Proposal",
  negotiation: "Negotiation",
  closed_won: "Closed Won",
  closed_lost: "Closed Lost"
};

function renderCrmWorkflows(workflows, canManage) {
  const list = document.getElementById("crmWorkflowList");
  const form = document.getElementById("crmWorkflowForm");
  if (!list || !form) return;

  form.hidden = !canManage;
  if (!workflows.length) {
    list.innerHTML = "<span class=\"small\">No workflows created yet.</span>";
    return;
  }

  list.replaceChildren();
  workflows.forEach(workflow => {
    const row = document.createElement("div");
    row.className = "crm-workflow-row";
    const actionLabel = {
      create_task: "Create task",
      send_email: "Send email",
      assign_owner: "Assign owner"
    }[workflow.action] || workflow.action;
    const trigger = workflow.whenStatus
      ? `Stage: ${CRM_STAGE_LABELS[workflow.whenStatus] || workflow.whenStatus}`
      : "All lead changes";
    const details = document.createElement("div");
    details.innerHTML =
      `<b>${escapeHtml(workflow.name)}</b><br>` +
      `<span class="small">${escapeHtml(trigger)} · ${escapeHtml(actionLabel)}${workflow.enabled ? "" : " · Disabled"}</span>`;
    row.append(details);

    if (canManage) {
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "btn btn-outline";
      toggle.textContent = workflow.enabled ? "Disable" : "Enable";
      toggle.addEventListener("click", async () => {
        try {
          const response = await fetch(`/api/crm/workflows/${encodeURIComponent(workflow._id)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ enabled: !workflow.enabled })
          });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(data.message || "Could not update workflow.");
          await loadCrmFeatures();
        } catch (error) {
          showToast({ title: "Workflow update failed", message: error.message, duration: 4000 });
        }
      });
      row.append(toggle);
    }
    list.append(row);
  });
}

const crmWorkflowForm = document.getElementById("crmWorkflowForm");
crmWorkflowForm?.addEventListener("submit", async event => {
  event.preventDefault();
  const formData = new FormData(crmWorkflowForm);
  const action = formData.get("action");
  const payload = {
    name: formData.get("name"),
    whenStatus: formData.get("whenStatus"),
    action,
    taskTitle: action === "create_task" ? formData.get("taskTitle") : "",
    emailSubject: action === "send_email" ? formData.get("emailSubject") : "",
    emailBody: action === "send_email" ? formData.get("emailBody") : "",
    assignTo: action === "assign_owner" ? formData.get("assignTo") : null
  };
  try {
    const response = await fetch("/api/crm/workflows", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.message || "Could not create workflow.");
    crmWorkflowForm.reset();
    showToast({ title: "Workflow created", message: `${payload.name} is ready.`, duration: 3500 });
    await loadCrmFeatures();
  } catch (error) {
    showToast({ title: "Workflow creation failed", message: error.message, duration: 4500 });
  }
});

async function loadCrmFeatures() {
  try {
    const [configResponse, analyticsResponse] = await Promise.all([
      fetch("/api/crm/config", {
        headers: { Authorization: `Bearer ${token}` }
      }),
      fetch("/api/crm/analytics", {
        headers: { Authorization: `Bearer ${token}` }
      })
    ]);
    const [config, analytics] = await Promise.all([
      configResponse.json(),
      analyticsResponse.json()
    ]);
    if (!configResponse.ok || !analyticsResponse.ok) return;

    crmConfig = config;
    const ownerSelect = document.getElementById("editLeadOwner");
    ownerSelect.replaceChildren();
    const unassigned = document.createElement("option");
    unassigned.value = "";
    unassigned.textContent = "Unassigned";
    ownerSelect.append(unassigned);
    config.members.forEach(member => {
      const option = document.createElement("option");
      option.value = member._id;
      option.textContent = member.name || member.email;
      ownerSelect.append(option);
    });

    const assignSelect = document.querySelector("#crmWorkflowForm select[name=\"assignTo\"]");
    assignSelect.replaceChildren();
    const unassignedWorkflowOwner = document.createElement("option");
    unassignedWorkflowOwner.value = "";
    unassignedWorkflowOwner.textContent = "Choose owner";
    assignSelect.append(unassignedWorkflowOwner);
    config.members.forEach(member => {
      const option = document.createElement("option");
      option.value = member._id;
      option.textContent = member.name || member.email;
      assignSelect.append(option);
    });

    renderCrmWorkflows(config.workflows || [], config.canManage);

    const campaignText = analytics.campaigns
      .filter(item => item._id)
      .slice(0, 3)
      .map(item => `${item._id}: ${item.count}`)
      .join(" · ") || "No campaign data";
    const sourceText = analytics.sources
      .slice(0, 3)
      .map(item => `${item._id || "other"}: ${item.count}`)
      .join(" · ") || "No source data";
    document.getElementById("crmAnalyticsContent").innerHTML = `
      <div>Open pipeline value: <b>₹${Number(analytics.openDealValue || 0).toLocaleString("en-IN")}</b></div>
      <div style="margin-top:5px">Closing this month: <b>${analytics.closingThisMonth || 0}</b></div>
      <div style="margin-top:5px">Overdue tasks: <b>${analytics.overdueTaskCount || 0}</b></div>
      <div style="margin-top:8px">Sources: ${escapeHtml(sourceText)}</div>
      <div style="margin-top:5px">Campaigns: ${escapeHtml(campaignText)}</div>
    `;
  } catch (error) {
    console.error("CRM feature load error:", error);
  }
}

(async function init() {
  await loadUser();
  await loadLeads();
  await loadCrmFeatures();
  await loadWhatsAppStatus();
})();
});