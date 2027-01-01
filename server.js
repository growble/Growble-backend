require("dotenv").config();

const startAutomationCron = require("./cron/automationCron");
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const path = require("path");
const fs = require("fs");

if (!fs.existsSync("./uploads")) {
  fs.mkdirSync("./uploads", { recursive: true });
}
require("./cron/followUp");
const uploadBrochure=

require(
"./routes/uploadBrochure"
);


/* 🔹 ROUTES */
const usageRoutes = require("./routes/usageRoutes");
const adminRoutes = require("./routes/adminRoutes");
const authRoutes = require("./routes/authRoutes");
const leadRoutes = require("./routes/leadRoutes");
const paymentRoutes = require("./routes/payment.routes");
const razorpayWebhookRoutes = require("./routes/razorpayWebhook.routes");
const userRoutes = require("./routes/user.routes");
const yearlyGoalTrackerRoutes = require("./routes/yearlyGoalTracker.routes");
const supportRoutes = require("./routes/support.routes");
const publicAssistantRoutes = require("./routes/publicAssistant.routes");
const metaRoutes = require("./routes/meta.routes");
const teamRoutes = require("./routes/team.routes");

/* 🔹 MIDDLEWARES */
const authMiddleware = require("./middleware/authMiddleware");

const app = express();

/* 🔹 GLOBAL MIDDLEWARE */
app.use(cors());

/* 🔹 HEALTH CHECK */
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "landing.html"));
});

/* 🔹 STATIC FILES (PAYMENT PAGE) */
app.use("/vendor/jspdf", express.static(path.join(__dirname, "node_modules", "jspdf", "dist")));
app.use("/vendor/pdfjs", express.static(path.join(__dirname, "node_modules", "pdfjs-dist", "build")));
app.use(express.static("public"));

app.get("/payment", (req, res) => {
  res.sendFile(path.join(__dirname, "public/payment.html"));
});

/* 🔹 RAZORPAY WEBHOOK (RAW BODY) */
app.use("/api/webhook", razorpayWebhookRoutes);

/* 🔹 JSON FOR REST APIS */
app.use(express.json({
  verify: (req, res, buffer) => {
    req.rawBody = Buffer.from(buffer);
  }
}));

/* 🔹 ADMIN PANEL STATIC */
app.use("/admin-panel", express.static("admin"));

/* 🔹 ROUTES */
app.use("/api/auth", authRoutes);
app.use("/api/leads", leadRoutes);
app.use("/api/usage", usageRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/payment", paymentRoutes);
app.use("/api/user", userRoutes);
app.use("/api/yearly-goals", yearlyGoalTrackerRoutes);
app.use("/api/support", supportRoutes);
app.use("/api/public-assistant", publicAssistantRoutes);
app.use("/api/team", teamRoutes);
app.use("/api/crm", require("./routes/crmRoutes"));
app.use("/api/templates", require("./routes/templateRoutes"));
app.use("/api/ai", require("./routes/aiRoutes"));
app.use("/webhook", require("./routes/webhook"));
app.use(

"/api/upload-brochure",

uploadBrochure

);
app.use("/api/knowledge-documents", uploadBrochure);
app.use("/api/meta", metaRoutes);

/* 🔹 PROTECTED TEST ROUTE */
app.get("/api/protected", authMiddleware, (req, res) => {
  res.json({
    message: "You are authorized",
    user: req.user
  });
});

/* 🔹 DATABASE + SCHEDULER */
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log("MongoDB connected successfully");
  })
  .catch((err) => {
    console.error("MongoDB connection failed ❌", err);
  });
app.get("/health", (req, res) => {
  res.status(200).send("Growble server running");
});

/* 🔹 START SERVER */
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
