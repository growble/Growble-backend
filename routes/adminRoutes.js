const express = require("express");
const router = express.Router();
const mongoose = require("mongoose");

const User = require("../models/User");
const Lead = require("../models/Lead.js");
const PLAN_LIMITS = require("../config/PlanLimits");
const extendPlan = require("../utils/extendPlan");
const metaService = require("../services/meta.service");
const sendWhatsAppMessage = require("../utils/whatsappSender");
const getWhatsAppAccessToken = require("../utils/whatsappAccessToken");

const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");

/**
 * 🔹 GET ADMIN DASHBOARD STATS
 * GET /api/admin/stats
 */
router.get(
  "/stats",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const customerFilter = { role: "user" };
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

      const [
        totalUsers,
        activeUsersLast7Days,
        connectedWhatsAppUsers,
        aiConfiguredUsers,
        planStats,
        totalLeads,
        leadsByStatus,
        monthlyUsage,
        recentUsers
      ] = await Promise.all([
        User.countDocuments(customerFilter),
        User.countDocuments({
          ...customerFilter,
          lastLogin: { $gte: sevenDaysAgo }
        }),
        User.countDocuments({
          ...customerFilter,
          "whatsapp.connected": true
        }),
        User.countDocuments({
          ...customerFilter,
          aiSetupCompleted: true
        }),

        User.aggregate([
          { $match: customerFilter },
          { $group: { _id: "$plan", count: { $sum: 1 } } }
        ]),

        Lead.countDocuments(),

        Lead.aggregate([
          { $group: { _id: "$status", count: { $sum: 1 } } }
        ]),

        User.aggregate([
          { $match: customerFilter },
          {
            $group: {
              _id: null,
              aiReplies: {
                $sum: {
                  $cond: [
                    { $gt: ["$automationUsage.usage.resetAt", new Date()] },
                    { $ifNull: ["$automationUsage.usage.aiReplies", 0] },
                    0
                  ]
                }
              },
              followUps: {
                $sum: {
                  $cond: [
                    { $gt: ["$automationUsage.usage.resetAt", new Date()] },
                    { $ifNull: ["$automationUsage.usage.followUps", 0] },
                    0
                  ]
                }
              }
            }
          }
        ]),

        User.find(customerFilter)
          .sort({ createdAt: -1 })
          .limit(5)
          .select("name email plan createdAt")
      ]);

      res.json({
        users: {
          total: totalUsers,
          activeLast7Days: activeUsersLast7Days,
          whatsappConnected: connectedWhatsAppUsers,
          aiConfigured: aiConfiguredUsers
        },
        leads: {
          total: totalLeads,
          byStatus: leadsByStatus
        },
        plans: planStats,
        usage: {
          aiReplies: monthlyUsage[0]?.aiReplies || 0,
          followUps: monthlyUsage[0]?.followUps || 0
        },
        recentUsers
      });
    } catch (err) {
      console.error("Admin stats error:", err);
      res.status(500).json({
        message: "Failed to load admin stats"
      });
    }
  }
);
/**
 * GET /api/admin/users
 * List all users (Admin only)
 */
router.get(
  "/users",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const {
        page = 1,
        limit = 10,
        search = "",
        plan,
        status
      } = req.query;

      const parsedPage = Math.max(Number.parseInt(page, 10) || 1, 1);
      const parsedLimit = Math.min(
        Math.max(Number.parseInt(limit, 10) || 10, 1),
        100
      );
      const query = { role: "user" };

      // 🔍 Search by name or email
      if (typeof search === "string" && search.trim()) {
        const searchExpression = search.trim().replace(
          /[.*+?^${}()|[\]\\]/g,
          "\\$&"
        );
        query.$or = [
          { name: { $regex: searchExpression, $options: "i" } },
          { email: { $regex: searchExpression, $options: "i" } },
          { businessName: { $regex: searchExpression, $options: "i" } }
        ];
      }

      // 🎯 Filters
      if (["free", "starter", "pro", "agent"].includes(plan)) {
        query.plan = plan;
      }
      if (status === "active") query.isActive = true;
      if (status === "suspended") query.isActive = false;

      const users = await User.find(query)
        .select(
          "name email businessName plan planExpiresAt isActive lastLogin createdAt automationUsage.usage.aiReplies automationUsage.usage.followUps automationUsage.usage.resetAt whatsapp.connected aiSetupCompleted"
        )
        .sort({ createdAt: -1 })
        .skip((parsedPage - 1) * parsedLimit)
        .limit(parsedLimit);

      const total = await User.countDocuments(query);
      const usersWithUsage = users.map(user => {
        const userObject = user.toObject();
        const limits = PLAN_LIMITS[user.plan] || PLAN_LIMITS.free;
        const usage = user.automationUsage?.usage || {};
        const usageIsCurrent = usage.resetAt && usage.resetAt > new Date();

        return {
          ...userObject,
          usage: {
            aiReplies: {
              used: usageIsCurrent ? usage.aiReplies || 0 : 0,
              limit: limits.aiReplies
            },
            followUps: {
              used: usageIsCurrent ? usage.followUps || 0 : 0,
              limit: limits.followUps
            }
          }
        };
      });

      res.json({
        users: usersWithUsage,
        pagination: {
          total,
          page: parsedPage,
          pages: Math.ceil(total / parsedLimit)
        }
      });
    } catch (err) {
      console.error("List users error:", err);
      res.status(500).json({
        message: "Failed to fetch users"
      });
    }
  }
);
/**
 * PATCH /api/admin/users/:id/suspend
 * Suspend / Unsuspend user
 */
router.patch(
  "/users/:id/suspend",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const { isActive } = req.body;

      if (typeof isActive !== "boolean") {
        return res.status(400).json({
          message: "isActive must be true or false"
        });
      }

      const user = await User.findByIdAndUpdate(
        req.params.id,
        { isActive },
        { new: true }
      );

      if (!user) {
        return res.status(404).json({
          message: "User not found"
        });
      }

      res.json({
        success: true,
        message: isActive
          ? "User activated successfully"
          : "User suspended successfully",
        user: {
          id: user._id,
          isActive: user.isActive
        }
      });
    } catch (err) {
      console.error("Suspend user error:", err);
      res.status(500).json({
        message: "Failed to update user status"
      });
    }
  }
);

/**
 * PATCH /api/admin/users/:id/plan
 * Change a customer's paid plan and extend its expiry.
 */
router.patch(
  "/users/:id/plan",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    try {
      const { plan, daysToAdd } = req.body;
      const parsedDays = Number(daysToAdd);

      if (!["starter", "pro", "agent"].includes(plan)) {
        return res.status(400).json({
          message: "Plan must be starter, pro, or agent"
        });
      }

      if (
        !Number.isInteger(parsedDays) ||
        parsedDays < 1 ||
        parsedDays > 3650
      ) {
        return res.status(400).json({
          message: "daysToAdd must be a whole number between 1 and 3650"
        });
      }

      if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
        return res.status(400).json({
          message: "Invalid user ID"
        });
      }

      const user = await User.findOne({
        _id: req.params.id,
        role: "user"
      });

      if (!user) {
        return res.status(404).json({
          message: "User not found"
        });
      }

      user.plan = plan;
      user.planExpiresAt = extendPlan(user.planExpiresAt, parsedDays);
      await user.save();

      res.json({
        success: true,
        message: `${plan} plan extended by ${parsedDays} days`,
        user: {
          id: user._id,
          plan: user.plan,
          planExpiresAt: user.planExpiresAt
        }
      });
    } catch (err) {
      console.error("Update customer plan error:", err);
      res.status(500).json({
        message: "Failed to update customer plan"
      });
    }
  }
);

router.get(
  "/whatsapp/owned",
  authMiddleware,
  adminMiddleware,
  (req, res) => {
    const whatsapp = req.user.whatsapp || {};
    res.json({
      success: true,
      connected: Boolean(whatsapp.connected),
      phoneNumber: whatsapp.phoneNumber || "",
      displayName: whatsapp.displayName || ""
    });
  }
);

router.post(
  "/whatsapp/owned",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    if (String(req.workspaceOwner._id) !== String(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: "Connect the Growble number from the platform admin account."
      });
    }

    const { wabaId, phoneNumberId, accessToken } = req.body || {};
    if (
      typeof wabaId !== "string" ||
      !/^\d{1,32}$/.test(wabaId) ||
      typeof phoneNumberId !== "string" ||
      !/^\d{1,32}$/.test(phoneNumberId) ||
      typeof accessToken !== "string" ||
      accessToken.length < 20 ||
      accessToken.length > 4096
    ) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid WABA ID, phone number ID, and system-user access token."
      });
    }

    if (!/^[a-f0-9]{64}$/i.test(process.env.META_TOKEN_ENCRYPTION_KEY || "")) {
      return res.status(503).json({
        success: false,
        message: "WhatsApp credential encryption is not configured. Set META_TOKEN_ENCRYPTION_KEY."
      });
    }

    try {
      const data = await metaService.connectOwnedBusiness(
        { wabaId, phoneNumberId, accessToken },
        req.user._id
      );
      return res.json({
        success: true,
        message: "Growble's WhatsApp number connected successfully.",
        data
      });
    } catch (error) {
      console.error("Growble-owned WhatsApp connection failed:", error.message);
      return res.status(400).json({
        success: false,
        message: error.message || "Could not connect Growble's WhatsApp number."
      });
    }
  }
);

router.delete(
  "/whatsapp/owned",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    if (String(req.workspaceOwner._id) !== String(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: "Disconnect the Growble number from the platform admin account."
      });
    }

    try {
      req.user.whatsapp = {
        connected: false,
        businessId: "",
        businessAccountId: "",
        wabaId: "",
        phoneNumberId: "",
        phoneNumber: "",
        accessToken: "",
        verifyToken: "",
        displayName: "",
        connectedAt: null,
        lastSyncedAt: null
      };
      await req.user.save();
      return res.json({
        success: true,
        message: "Growble's WhatsApp number was disconnected from this admin workspace."
      });
    } catch (error) {
      console.error("Growble-owned WhatsApp disconnection failed:", error);
      return res.status(500).json({
        success: false,
        message: "Could not disconnect Growble's WhatsApp number."
      });
    }
  }
);

router.post(
  "/whatsapp/test-message",
  authMiddleware,
  adminMiddleware,
  async (req, res) => {
    if (String(req.workspaceOwner._id) !== String(req.user._id)) {
      return res.status(403).json({
        success: false,
        message: "Send test messages from the platform admin account."
      });
    }

    const { phone, message, confirmed } = req.body || {};
    const recipient = typeof phone === "string"
      ? phone.replace(/\D/g, "")
      : "";
    const text = typeof message === "string" ? message.trim() : "";
    if (recipient.length < 8 || recipient.length > 15) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid recipient phone number with country code."
      });
    }
    if (!text || text.length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Enter a message between 1 and 1,000 characters."
      });
    }
    if (confirmed !== true) {
      return res.status(400).json({
        success: false,
        message: "Confirm recipient opt-in and the 24-hour messaging window before sending."
      });
    }

    const whatsapp = req.user.whatsapp;
    if (
      !whatsapp?.connected ||
      !whatsapp.accessToken ||
      !whatsapp.phoneNumberId
    ) {
      return res.status(400).json({
        success: false,
        message: "Connect Growble's WhatsApp number before sending a test message."
      });
    }

    try {
      const messageId = await sendWhatsAppMessage({
        phone: recipient,
        message: text,
        accessToken: getWhatsAppAccessToken(whatsapp),
        phoneNumberId: whatsapp.phoneNumberId
      });
      return res.json({
        success: true,
        message: "WhatsApp test message accepted by Meta.",
        messageId
      });
    } catch (error) {
      console.error("WhatsApp test message failed:", error.message);
      return res.status(502).json({
        success: false,
        message: error.message || "Meta could not send the WhatsApp test message."
      });
    }
  }
);

module.exports = router;
