const cron = require("node-cron");
const Lead = require("../models/Lead");
const User = require("../models/User");
const followUps = require("../config/followUps");
const sendWhatsAppMessage = require("../utils/whatsappSender");
const getWhatsAppAccessToken = require("../utils/whatsappAccessToken");
const planExpiryGuard = require("../services/planExpiryGuard");
const { hasPlanFeature } = require("../utils/planEntitlements");
const {
  hasRemainingUsage,
  recordPlanUsage,
  resetMonthlyUsage
} = require("../utils/planUsage");

cron.schedule("* * * * *", async () => {
  console.log("⏰ Smart follow-up running...");

  try {
    const leads = await Lead.find({ replied: false });
    const now = new Date();

    for (const lead of leads) {
      const step = lead.followUpStep || 0;
      if (step >= followUps.length) continue;

      const followUp = followUps[step];
      const lastTime = lead.lastMessageAt || lead.createdAt;
      const nextTime = new Date(lastTime.getTime() + followUp.delay);
      if (now < nextTime) continue;

      const leadOwner = await User.findById(lead.workspaceOwner || lead.user);
      const user = leadOwner;
      if (!user) continue;

      await planExpiryGuard(user);
      if (!user.isActive) continue;
      if (
        lead.humanTakeover &&
        hasPlanFeature(user.plan, "advancedAnalytics")
      ) {
        continue;
      }

      if (resetMonthlyUsage(user, now)) {
        await user.save();
      }

      if (!hasRemainingUsage(user, "followUps")) continue;

      if (
        !user.whatsapp?.connected ||
        !user.whatsapp.accessToken ||
        !user.whatsapp.phoneNumberId
      ) {
        continue;
      }

      let message = followUp.message.replace("{{name}}", lead.name);
      if (hasPlanFeature(user.plan, "aiSalesAgent")) {
        if (!hasRemainingUsage(user, "aiReplies")) continue;
        const generateMessage = require("../utils/aiMessage");
        message = await generateMessage({
          message: `Write a short, context-aware WhatsApp follow-up to ${lead.name}. Use the conversation and lead details. Do not repeat previous messages or invent business facts. Ask one natural next-step question.`,
          user,
          lead
        });
      }
      const providerMessageId = await sendWhatsAppMessage({
        phone: lead.phone,
        message,
        accessToken: getWhatsAppAccessToken(user.whatsapp),
        phoneNumberId: user.whatsapp.phoneNumberId
      });

      await recordPlanUsage(user, "followUps");
      lead.conversation.push({
        role: "assistant",
        content: message,
        providerMessageId
      });
      lead.followUpStep += 1;
      lead.lastMessageAt = new Date();
      await lead.save();

      console.log(`✅ Step ${step} sent to ${lead.name}`);
    }
  } catch (error) {
    console.error("Smart follow-up scheduler error:", error);
  }
});