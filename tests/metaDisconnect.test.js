const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

const OWNER_ID = "owner-123";
const workspaceOwner = createWorkspaceOwner();

function createWorkspaceOwner() {
  return {
    _id: OWNER_ID,
    whatsapp: {
      connected: true,
      businessId: "business-1",
      businessAccountId: "account-1",
      wabaId: "waba-1",
      phoneNumberId: "phone-1",
      phoneNumber: "+1 555 123 4567",
      accessToken: "secret-token",
      verifyToken: "verify-token",
      displayName: "Growble",
      connectedAt: new Date(),
      lastSyncedAt: new Date()
    },
    saved: false,
    async save() {
      this.saved = true;
    }
  };
}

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

test("only the workspace owner can disconnect WhatsApp and clear saved credentials", async t => {
  const app = express();
  app.use("/api/meta", metaRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));

  const memberResponse = await fetch(
    `http://127.0.0.1:${server.address().port}/api/meta/disconnect`,
    {
      method: "DELETE",
      headers: { "x-user-id": "member-456" }
    }
  );
  assert.equal(memberResponse.status, 403);
  assert.equal(workspaceOwner.whatsapp.connected, true);
  assert.equal(workspaceOwner.saved, false);

  const ownerResponse = await fetch(
    `http://127.0.0.1:${server.address().port}/api/meta/disconnect`,
    { method: "DELETE" }
  );
  const result = await ownerResponse.json();

  assert.equal(ownerResponse.status, 200);
  assert.equal(result.success, true);
  assert.equal(workspaceOwner.saved, true);
  assert.equal(workspaceOwner.whatsapp.connected, false);
  assert.equal(workspaceOwner.whatsapp.phoneNumberId, "");
  assert.equal(workspaceOwner.whatsapp.accessToken, "");
});
