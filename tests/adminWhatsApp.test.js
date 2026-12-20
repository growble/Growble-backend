const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");

const authPath = require.resolve("../middleware/authMiddleware");
const routesPath = require.resolve("../routes/adminRoutes");
const originalAuthModule = require.cache[authPath];
require.cache[authPath] = {
  id: authPath,
  filename: authPath,
  loaded: true,
  exports: (req, res, next) => {
    const user = {
      _id: req.get("x-user-id") || "growble-admin",
      role: req.get("x-role") || "admin",
      whatsapp: {
        connected: false,
        phoneNumber: "",
        displayName: ""
      }
    };
    req.user = user;
    req.workspaceOwner = user;
    next();
  }
};
delete require.cache[routesPath];
const adminRoutes = require("../routes/adminRoutes");
delete require.cache[authPath];
if (originalAuthModule) {
  require.cache[authPath] = originalAuthModule;
}

const metaService = require("../services/meta.service");

test("owner WhatsApp provisioning is admin-only and targets only the admin workspace", async t => {
  const originalConnect = metaService.connectOwnedBusiness;
  const originalEncryptionKey = process.env.META_TOKEN_ENCRYPTION_KEY;
  process.env.META_TOKEN_ENCRYPTION_KEY = "b".repeat(64);
  let connectArguments;
  metaService.connectOwnedBusiness = async (credentials, userId) => {
    connectArguments = { credentials, userId };
    return {
      connected: true,
      phoneNumber: "+91 85217 87745",
      displayName: "Growble"
    };
  };

  const app = express();
  app.use(express.json());
  app.use("/api/admin", adminRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));

  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    metaService.connectOwnedBusiness = originalConnect;
    if (originalEncryptionKey === undefined) {
      delete process.env.META_TOKEN_ENCRYPTION_KEY;
    } else {
      process.env.META_TOKEN_ENCRYPTION_KEY = originalEncryptionKey;
    }
  });

  const baseUrl = `http://127.0.0.1:${server.address().port}/api/admin/whatsapp/owned`;
  const denied = await fetch(baseUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-role": "user"
    },
    body: JSON.stringify({
      wabaId: "123",
      phoneNumberId: "456",
      accessToken: "a-system-user-token-long-enough"
    })
  });
  assert.equal(denied.status, 403);
  assert.equal(connectArguments, undefined);

  const connected = await fetch(baseUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      wabaId: "123",
      phoneNumberId: "456",
      accessToken: "a-system-user-token-long-enough"
    })
  });
  const result = await connected.json();

  assert.equal(connected.status, 200);
  assert.equal(result.success, true);
  assert.equal(result.data.phoneNumber, "+91 85217 87745");
  assert.deepEqual(connectArguments, {
    credentials: {
      wabaId: "123",
      phoneNumberId: "456",
      accessToken: "a-system-user-token-long-enough"
    },
    userId: "growble-admin"
  });
});
