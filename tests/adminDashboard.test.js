const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

test("admin dashboard initializes and registers the WhatsApp test-message handler", async () => {
  const source = fs.readFileSync(
    path.join(__dirname, "..", "public", "admin.js"),
    "utf8"
  );
  const elements = new Map();
  const listeners = new Map();
  let ready;

  function getElement(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        addEventListener(eventName, handler) {
          listeners.set(`${id}:${eventName}`, handler);
        },
        replaceChildren() {},
        insertRow() {
          return {
            insertCell() {
              return {};
            }
          };
        },
        appendChild() {},
        style: {},
        dataset: {},
        value: "",
        textContent: "",
        disabled: false,
        hidden: false
      });
    }
    return elements.get(id);
  }

  const responseData = {
    "/api/admin/stats": {
      users: { total: 0, activeLast7Days: 0, whatsappConnected: 0, aiConfigured: 0 },
      leads: { total: 0, byStatus: [] },
      plans: [],
      usage: { aiReplies: 0, followUps: 0 }
    },
    "/api/admin/users?": {
      users: [],
      pagination: { total: 0, page: 1, pages: 0 }
    },
    "/api/admin/whatsapp/owned": {
      connected: false,
      phoneNumber: "",
      displayName: ""
    }
  };
  const context = {
    document: {
      addEventListener(eventName, handler) {
        if (eventName === "DOMContentLoaded") ready = handler;
      },
      getElementById: getElement
    },
    localStorage: {
      getItem(key) {
        return key === "token" ? "test-token" : "admin";
      },
      clear() {}
    },
    window: {
      location: {},
      confirm() {
        return true;
      }
    },
    fetch: async url => {
      const key = url.startsWith("/api/admin/users?")
        ? "/api/admin/users?"
        : url;
      return {
        status: 200,
        ok: true,
        async json() {
          return responseData[key];
        }
      };
    },
    URLSearchParams,
    setTimeout,
    clearTimeout,
    console
  };

  vm.runInNewContext(source, context);
  assert.equal(typeof ready, "function");
  ready();
  await new Promise(resolve => setImmediate(resolve));

  assert.equal(
    typeof listeners.get("whatsappTestForm:submit"),
    "function"
  );
  assert.equal(
    typeof listeners.get("refreshBtn:click"),
    "function"
  );
});
