const cron = require("node-cron");
const Lead = require("../models/Lead");
const User = require("../models/User");
const { sendWhatsAppMessage } = require("./whatsappService");
const getWhatsAppAccessToken = require("../utils/whatsappAccessToken");

const PLAN_LIMITS =
require("../config/planLimits");

const startFollowUpScheduler = () => {
  cron.schedule("* * * * *", async () => {
    console.log("🕐 Scheduler tick", new Date().toISOString());

    try {
      const now = new Date();

      const leads = await Lead.find({
        status: "follow-up",
        nextFollowUpAt: { $lte: now }
      });

      console.log(`🔎 Leads found: ${leads.length}`);

      for (const lead of leads) {
        const user = await User.findById(lead.user);

        if (!user) {
          console.log(`⚠️ User not found for lead ${lead._id}`);
          continue;
        }

        // 🔁 Monthly reset
        if (now >= user.automationUsage.resetAt) {
user.usage.followUps = 0;
user.usage.aiReplies = 0;
user.usage.aiQualification = 0;
          user.automationUsage.count = 0;
          user.automationUsage.resetAt = new Date(
            now.getFullYear(),
            now.getMonth() + 1,
            1
          );
        }

        const limit =
PLAN_LIMITS[user.plan]
.followUps;

        if (limit === 0) {
          console.log(`🚫 Blocked (plan=${user.plan})`);
          lead.nextFollowUpAt = null;
          await lead.save();
          await user.save();
          continue;
        }

        if (user.automationUsage.count >= limit) {
          console.log(`⛔ Limit reached (${limit})`);
          lead.nextFollowUpAt = null;
          await lead.save();
          await user.save();
          continue;
        }

        const message = `Hi ${lead.name}, this is a reminder from Growble regarding your enquiry.`;

// Skip users who haven't connected WhatsApp yet
if (
  !user.whatsapp ||
  !user.whatsapp.connected ||
  !user.whatsapp.accessToken ||
  !user.whatsapp.phoneNumberId
) {
  console.log(
    `⚠️ WhatsApp not connected for user ${user._id}. Skipping follow-up.`
  );
  continue;
}

await sendWhatsAppMessage({
  phone: lead.phone,
  message,
  accessToken: getWhatsAppAccessToken(user.whatsapp),
  phoneNumberId: user.whatsapp.phoneNumberId
});

        user.automationUsage.count += 1;

user.usage.followUps += 1;

        console.log(
          `✅ WhatsApp sent | Usage ${user.automationUsage.count}/${limit}`
        );

        lead.nextFollowUpAt = null;
        await lead.save();
        await user.save();
      }
    } catch (error) {
      console.error("❌ Scheduler error:", error);
    }
  });

  console.log("⏳ Follow-up scheduler started");
};
module.exports = startFollowUpScheduler;