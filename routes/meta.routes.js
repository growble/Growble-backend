const express = require("express");
const router = express.Router();

const authMiddleware = require("../middleware/authMiddleware");
const metaService = require("../services/meta.service");
const facebookLeadAdsService = require("../services/facebookLeadAds.service");
const { hasPlanFeature } = require("../utils/planEntitlements");
const getWhatsAppAccessToken = require("../utils/whatsappAccessToken");

function requireLeadAdsPlan(req, res, next) {
  if (!hasPlanFeature(req.workspaceOwner.plan, "facebookLeadAds")) {
    return res.status(403).json({
      success: false,
      message: "Facebook Lead Ads integration is available on Pro and Agent plans."
    });
  }
  next();
}

function requireWhatsAppPlan(req, res, next) {
  if (!hasPlanFeature(req.workspaceOwner.plan, "whatsapp")) {
    return res.status(403).json({
      success: false,
      message: "WhatsApp integration is available on paid plans."
    });
  }
  next();
}

router.get(
  "/facebook-leads/config",
  authMiddleware,
  requireLeadAdsPlan,
  (req, res) => {
    const configurationId = process.env.META_CONFIGURATION_ID || "";
    if (
      !process.env.META_APP_ID ||
      !process.env.META_APP_SECRET ||
      !/^\d+$/.test(configurationId) ||
      !/^[a-f0-9]{64}$/i.test(process.env.META_TOKEN_ENCRYPTION_KEY || "")
    ) {
      return res.status(503).json({
        success: false,
        message: "Facebook Lead Ads integration requires META_APP_ID, META_APP_SECRET, a numeric META_CONFIGURATION_ID, and a valid META_TOKEN_ENCRYPTION_KEY."
      });
    }

    res.json({
      success: true,
      appId: process.env.META_APP_ID,
      configurationId
    });
  }
);

router.get(
  "/facebook-leads/status",
  authMiddleware,
  (req, res) => {
    const pages = req.workspaceOwner.facebookLeadAds?.pages || [];
    res.json({
      success: true,
      canConnect: hasPlanFeature(req.workspaceOwner.plan, "facebookLeadAds"),
      pages: pages.map(({ pageId, pageName, connectedAt }) => ({
        pageId,
        pageName,
        connectedAt
      }))
    });
  }
);

router.post(
  "/facebook-leads/pages",
  authMiddleware,
  requireLeadAdsPlan,
  async (req, res) => {
    try {
      const { accessToken } = req.body || {};
      if (
        typeof accessToken !== "string" ||
        accessToken.length < 20 ||
        accessToken.length > 4096
      ) {
        return res.status(400).json({
          success: false,
          message: "Facebook authorization is missing or invalid."
        });
      }

      const pages = await facebookLeadAdsService.listAvailablePages(accessToken);
      res.json({ success: true, pages });
    } catch (error) {
      console.error("Facebook Lead Ads page lookup failed:", error.message);
      res.status(400).json({
        success: false,
        message: error.message || "Could not load your Facebook Pages."
      });
    }
  }
);

router.post(
  "/facebook-leads/connect",
  authMiddleware,
  requireLeadAdsPlan,
  async (req, res) => {
    try {
      const { accessToken, pageIds } = req.body || {};
      if (
        typeof accessToken !== "string" ||
        accessToken.length < 20 ||
        accessToken.length > 4096
      ) {
        return res.status(400).json({
          success: false,
          message: "Facebook authorization is missing or invalid."
        });
      }

      const result = await facebookLeadAdsService.connectPages(
        accessToken,
        pageIds,
        req.workspaceOwner._id
      );
      res.json({
        success: true,
        message: result.failed.length
          ? `${result.connected.length} Page(s) connected; ${result.failed.length} could not be connected.`
          : "Facebook Lead Ads connected. New leads will appear in your Growble dashboard.",
        data: result
      });
    } catch (error) {
      console.error("Facebook Lead Ads connection failed:", error.message);
      res.status(400).json({
        success: false,
        message: error.message || "Could not connect Facebook Lead Ads."
      });
    }
  }
);

router.delete(
  "/facebook-leads/pages/:pageId",
  authMiddleware,
  async (req, res) => {
    try {
      await facebookLeadAdsService.disconnectPage(
        req.params.pageId,
        req.workspaceOwner._id
      );
      res.json({
        success: true,
        message: "Facebook Page disconnected."
      });
    } catch (error) {
      console.error("Facebook Lead Ads disconnection failed:", error.message);
      res.status(400).json({
        success: false,
        message: error.message || "Could not disconnect Facebook Page."
      });
    }
  }
);

router.get("/status", authMiddleware, (req, res) => {
  res.json({
    success: true,
    connected: req.workspaceOwner.whatsapp.connected,
    whatsapp: {
      connected: req.workspaceOwner.whatsapp.connected,
      phoneNumber: req.workspaceOwner.whatsapp.phoneNumber,
      displayName: req.workspaceOwner.whatsapp.displayName,
      connectedAt: req.workspaceOwner.whatsapp.connectedAt
    }
  });
});

router.get(
  "/follow-up-template",
  authMiddleware,
  requireWhatsAppPlan,
  (req, res) => {
    const whatsapp = req.workspaceOwner.whatsapp || {};
    return res.json({
      success: true,
      templateName: whatsapp.followUpTemplateName || "",
      language: whatsapp.followUpTemplateLanguage || "en_US",
      canEdit: String(req.user._id) === String(req.workspaceOwner._id)
    });
  }
);

router.put(
  "/follow-up-template",
  authMiddleware,
  requireWhatsAppPlan,
  async (req, res) => {
    if (String(req.user._id) !== String(req.workspaceOwner._id)) {
      return res.status(403).json({
        success: false,
        message: "Only the workspace owner can configure the WhatsApp follow-up template."
      });
    }

    if (
      typeof req.body?.name !== "string" ||
      typeof req.body?.language !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Template name and language must be strings."
      });
    }

    const name = req.body.name.trim();
    const language = req.body.language.trim();
    if (
      (name && !/^[a-z0-9_]{1,128}$/.test(name)) ||
      (language && !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(language)) ||
      Boolean(name) !== Boolean(language)
    ) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid approved template name and language code, or clear both fields."
      });
    }

    if (!req.workspaceOwner.whatsapp?.connected) {
      return res.status(400).json({
        success: false,
        message: "Connect WhatsApp before configuring a follow-up template."
      });
    }

    try {
      req.workspaceOwner.whatsapp.followUpTemplateName = name;
      req.workspaceOwner.whatsapp.followUpTemplateLanguage = language || "en_US";
      await req.workspaceOwner.save();
      return res.json({
        success: true,
        message: name
          ? "Approved follow-up template settings saved."
          : "Follow-up template settings cleared."
      });
    } catch (error) {
      console.error("Save WhatsApp follow-up template error:", error);
      return res.status(500).json({
        success: false,
        message: "Could not save WhatsApp follow-up template settings."
      });
    }
  }
);

router.delete("/disconnect", authMiddleware, async (req, res) => {
  const workspaceOwner = req.workspaceOwner;
  if (String(req.user._id) !== String(workspaceOwner._id)) {
    return res.status(403).json({
      success: false,
      message: "Only the workspace owner can disconnect WhatsApp."
    });
  }

  try {
    workspaceOwner.whatsapp = {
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
    await workspaceOwner.save();

    res.json({
      success: true,
      message: "WhatsApp was disconnected from Growble. The number remains in Meta."
    });
  } catch (error) {
    console.error("WhatsApp disconnection failed:", error);
    res.status(500).json({
      success: false,
      message: "Could not disconnect WhatsApp from Growble."
    });
  }
});

router.post("/register-phone", authMiddleware, requireWhatsAppPlan, async (req, res) => {
  const pin = req.body?.pin;
  const whatsapp = req.workspaceOwner.whatsapp;

  if (typeof pin !== "string" || !/^\d{6}$/.test(pin)) {
    return res.status(400).json({
      success: false,
      message: "Enter a valid six-digit WhatsApp Business PIN."
    });
  }
  if (!whatsapp?.connected || !whatsapp.accessToken || !whatsapp.phoneNumberId) {
    return res.status(400).json({
      success: false,
      message: "Connect a WhatsApp Business number before registering it."
    });
  }

  try {
    await metaService.registerPhoneNumber(
      getWhatsAppAccessToken(whatsapp),
      whatsapp.phoneNumberId,
      pin
    );
    return res.json({
      success: true,
      message: "WhatsApp phone number registered successfully."
    });
  } catch (error) {
    console.error("WhatsApp phone registration failed:", error.message);
    return res.status(400).json({
      success: false,
      message: error.message || "Could not register the WhatsApp phone number."
    });
  }
});

router.post("/exchange-code", authMiddleware, requireWhatsAppPlan, async (req, res) => {
  try {
    const { code, wabaId, phoneNumberId, businessId, pin } = req.body || {};

    if (
      typeof code !== "string" ||
      code.length > 4096 ||
      !/^\d{1,32}$/.test(String(wabaId || "")) ||
      !/^\d{1,32}$/.test(String(phoneNumberId || "")) ||
      (businessId && !/^\d{1,32}$/.test(String(businessId))) ||
      typeof pin !== "string" ||
      !/^\d{6}$/.test(pin)
    ) {
      return res.status(400).json({
        success: false,
        message: "Meta authorization, WhatsApp account details, or the six-digit phone PIN are missing or invalid."
      });
    }

    const result = await metaService.connectCustomer(
      { code, wabaId, phoneNumberId, businessId, pin },
      req.workspaceOwner._id
    );

    return res.json({
      success: true,
      message: "WhatsApp connected successfully.",
      data: result
    });

  } catch (err) {

    console.error(err);

    return res.status(500).json({
      success: false,
      message: err.message
    });

  }
});

module.exports = router;