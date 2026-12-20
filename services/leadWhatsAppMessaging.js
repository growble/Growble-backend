const sendWhatsAppMessage = require("../utils/whatsappSender");
const getWhatsAppAccessToken = require("../utils/whatsappAccessToken");

const CUSTOMER_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

function getLastInboundMessageAt(lead) {
  let latestInboundAt = null;
  for (const message of lead.conversation || []) {
    if (message.role !== "user" || !message.createdAt) continue;

    const createdAt = new Date(message.createdAt);
    if (
      Number.isFinite(createdAt.getTime()) &&
      (!latestInboundAt || createdAt > latestInboundAt)
    ) {
      latestInboundAt = createdAt;
    }
  }
  return latestInboundAt;
}

function hasOpenCustomerServiceWindow(lead, now = new Date()) {
  const lastInboundAt = getLastInboundMessageAt(lead);
  if (!lastInboundAt) return false;

  const elapsed = new Date(now).getTime() - lastInboundAt.getTime();
  return elapsed >= 0 && elapsed < CUSTOMER_SERVICE_WINDOW_MS;
}

async function sendLeadWhatsAppFollowUp({ user, lead, message, now }) {
  if (lead.whatsappOptedOut === true) {
    throw new Error("This lead opted out of WhatsApp messages. Reconfirm consent before messaging.");
  }

  const accessToken = getWhatsAppAccessToken(user.whatsapp);
  const commonOptions = {
    phone: lead.phone,
    accessToken,
    phoneNumberId: user.whatsapp.phoneNumberId
  };

  if (hasOpenCustomerServiceWindow(lead, now)) {
    if (typeof message !== "string" || !message.trim()) {
      throw new Error("A free-form WhatsApp message is required inside the customer service window.");
    }

    const content = message.trim();
    return {
      providerMessageId: await sendWhatsAppMessage({
        ...commonOptions,
        message: content
      }),
      messageType: "text",
      conversationContent: content
    };
  }

  if (lead.whatsappOptIn !== true) {
    throw new Error("No WhatsApp opt-in is recorded for this lead. Get consent and update the lead before sending a business-initiated message.");
  }

  const templateName = user.whatsapp?.followUpTemplateName;
  const templateLanguage = user.whatsapp?.followUpTemplateLanguage;
  if (!templateName || !templateLanguage) {
    throw new Error("Configure an approved WhatsApp follow-up template before messaging this lead outside the 24-hour window.");
  }

  const leadName = String(lead.name || "").trim();
  if (!leadName) {
    throw new Error("A lead name is required for the approved WhatsApp template.");
  }

  return {
    providerMessageId: await sendWhatsAppMessage({
      ...commonOptions,
      template: {
        name: templateName,
        language: templateLanguage,
        parameters: [leadName]
      }
    }),
    messageType: "template",
    conversationContent: `[Approved WhatsApp template: ${templateName}]`
  };
}

module.exports = {
  getLastInboundMessageAt,
  hasOpenCustomerServiceWindow,
  sendLeadWhatsAppFollowUp
};
