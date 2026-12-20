const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

const OWNER_ID = "workspace-owner";
const workspaceOwner = {
  _id: OWNER_ID,
  role: "user",
  plan: "pro",
  whatsapp: {
    connected: true,
    followUpTemplateName: "",
    followUpTemplateLanguage: "en_US"
  },
  saved: false,
  async save() {
    this.saved = true;
  }
};

const authPath = require.resolve("../middleware/authMiddleware");
const routesPath = require.resolve("../routes/meta.routes");
const originalAuthModule = require.cache[authPath];
require.cache[authPath] = {
  id: authPath,
  filename: authPath,
  loaded: true,
  exports: (req, res, next) => {
    req.user = { _id: req.get("x-user-id") || OWNER_ID };
    req.workspaceOwner = workspaceOwner;
    next();
  }
};
delete require.cache[routesPath];
const metaRoutes = require("../routes/meta.routes");
delete require.cache[authPath];
if (originalAuthModule) {
  require.cache[authPath] = originalAuthModule;
}

test("only the workspace owner can save validated approved follow-up template settings", async t => {
  const app = express();
  app.use(express.json());
  app.use("/api/meta", metaRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));

  const url = `http://127.0.0.1:${server.address().port}/api/meta/follow-up-template`;
  const memberResponse = await fetch(url, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      "x-user-id": "workspace-member"
    },
    body: JSON.stringify({ name: "follow_up_lead", language: "en_US" })
  });
  assert.equal(memberResponse.status, 403);
  assert.equal(workspaceOwner.whatsapp.followUpTemplateName, "");

  const invalidResponse = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Follow Up!", language: "en_US" })
  });
  assert.equal(invalidResponse.status, 400);
  assert.equal(workspaceOwner.whatsapp.followUpTemplateName, "");

  const ownerResponse = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "follow_up_lead", language: "en_US" })
  });
  const result = await ownerResponse.json();

  assert.equal(ownerResponse.status, 200);
  assert.equal(result.success, true);
  assert.equal(workspaceOwner.whatsapp.followUpTemplateName, "follow_up_lead");
  assert.equal(workspaceOwner.whatsapp.followUpTemplateLanguage, "en_US");
  assert.equal(workspaceOwner.saved, true);
});
