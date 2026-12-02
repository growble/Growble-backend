const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const User = require("../models/User");

const authPath = require.resolve("../middleware/authMiddleware");
const routesPath = require.resolve("../routes/user.routes");
const originalAuthModule = require.cache[authPath];
require.cache[authPath] = {
  id: authPath,
  filename: authPath,
  loaded: true,
  exports: (req, res, next) => {
    req.user = { _id: "user-123" };
    next();
  }
};
delete require.cache[routesPath];
const userRoutes = require("../routes/user.routes");
delete require.cache[authPath];
if (originalAuthModule) {
  require.cache[authPath] = originalAuthModule;
}

test("authenticated users can change their account name with validated input", async t => {
  const originalFindByIdAndUpdate = User.findByIdAndUpdate;
  const updates = [];
  User.findByIdAndUpdate = (userId, update, options) => {
    updates.push({ userId, update, options });
    return {
      select: async () => ({
        _id: userId,
        name: update.$set.name
      })
    };
  };

  const app = express();
  app.use(express.json());
  app.use("/api/user", userRoutes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));

  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    User.findByIdAndUpdate = originalFindByIdAndUpdate;
  });

  const url = `http://127.0.0.1:${server.address().port}/api/user/name`;
  const emptyResponse = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "   " })
  });
  assert.equal(emptyResponse.status, 400);

  const longResponse = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "a".repeat(81) })
  });
  assert.equal(longResponse.status, 400);
  assert.equal(updates.length, 0);

  const response = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "  Ada   Lovelace  " })
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    success: true,
    user: {
      _id: "user-123",
      name: "Ada Lovelace"
    }
  });
  assert.deepEqual(updates, [{
    userId: "user-123",
    update: { $set: { name: "Ada Lovelace" } },
    options: { new: true, runValidators: true }
  }]);
});
