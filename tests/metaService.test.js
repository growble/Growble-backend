const test = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");
const User = require("../models/User");
const { registerPhoneNumber, connectOwnedBusiness } = require("../services/meta.service");
const getWhatsAppAccessToken = require("../utils/whatsappAccessToken");

test("phone registration sends the WhatsApp product and six-digit PIN to Meta", async () => {
  const originalAdapter = axios.defaults.adapter;
  let requestConfig;

  axios.defaults.adapter = async config => {
    requestConfig = config;
    return {
      data: { success: true },
      status: 200,
      statusText: "OK",
      headers: {},
      config
    };
  };

  try {
    const result = await registerPhoneNumber("test-access-token", "123456", "654321");

    assert.deepEqual(result, { success: true });
    assert.equal(
      requestConfig.url,
      "https://graph.facebook.com/v26.0/123456/register"
    );
    assert.deepEqual(JSON.parse(requestConfig.data), {
      messaging_product: "whatsapp",
      pin: "654321"
    });
  } finally {
    axios.defaults.adapter = originalAdapter;
  }
});

test("owner connection verifies WABA ownership, subscribes without re-registering, and encrypts the token", async () => {
  const originalAdapter = axios.defaults.adapter;
  const originalFindById = User.findById;
  const originalEncryptionKey = process.env.META_TOKEN_ENCRYPTION_KEY;
  process.env.META_TOKEN_ENCRYPTION_KEY = "a".repeat(64);

  const accessToken = "system-user-access-token-for-growble";
  const requests = [];
  let saved = false;
  const user = {
    role: "admin",
    whatsapp: {},
    async save() {
      saved = true;
    }
  };
  User.findById = async userId => {
    assert.equal(userId, "growble-admin");
    return user;
  };
  axios.defaults.adapter = async config => {
    requests.push(config);
    const data = config.url.endsWith("/phone_numbers")
      ? {
          data: [{
            id: "phone-123",
            display_phone_number: "+91 85217 87745",
            verified_name: "Growble"
          }]
        }
      : { success: true };
    return {
      data,
      status: 200,
      statusText: "OK",
      headers: {},
      config
    };
  };

  try {
    const result = await connectOwnedBusiness({
      wabaId: "waba-456",
      phoneNumberId: "phone-123",
      accessToken
    }, "growble-admin");

    assert.equal(result.phoneNumber, "+91 85217 87745");
    assert.equal(result.displayName, "Growble");
    assert.equal(saved, true);
    assert.match(user.whatsapp.accessToken, /^enc:v1:/);
    assert.notEqual(user.whatsapp.accessToken, accessToken);
    assert.equal(getWhatsAppAccessToken(user.whatsapp), accessToken);
    assert.equal(requests.length, 2);
    assert.equal(requests[0].url, "https://graph.facebook.com/v26.0/waba-456/phone_numbers");
    assert.equal(requests[1].url, "https://graph.facebook.com/v26.0/waba-456/subscribed_apps");
    assert.equal(
      requests.some(config => config.url.endsWith("/register")),
      false
    );
  } finally {
    axios.defaults.adapter = originalAdapter;
    User.findById = originalFindById;
    if (originalEncryptionKey === undefined) {
      delete process.env.META_TOKEN_ENCRYPTION_KEY;
    } else {
      process.env.META_TOKEN_ENCRYPTION_KEY = originalEncryptionKey;
    }
  }
});

test("owner connection rejects a phone number that is not in the selected WABA", async () => {
  const originalAdapter = axios.defaults.adapter;
  const originalFindById = User.findById;
  const originalEncryptionKey = process.env.META_TOKEN_ENCRYPTION_KEY;
  process.env.META_TOKEN_ENCRYPTION_KEY = "a".repeat(64);
  let lookupCount = 0;
  User.findById = async () => {
    lookupCount++;
    return {
      role: "admin",
      whatsapp: {},
      async save() {
        assert.fail("A phone outside the selected WABA must not be saved.");
      }
    };
  };
  axios.defaults.adapter = async config => ({
    data: { data: [] },
    status: 200,
    statusText: "OK",
    headers: {},
    config
  });

  try {
    await assert.rejects(
      connectOwnedBusiness({
        wabaId: "waba-456",
        phoneNumberId: "not-in-this-waba",
        accessToken: "system-user-access-token-for-growble"
      }, "growble-admin"),
      /not found in the selected WhatsApp Business Account/
    );
    assert.equal(lookupCount, 1);
  } finally {
    axios.defaults.adapter = originalAdapter;
    User.findById = originalFindById;
    if (originalEncryptionKey === undefined) {
      delete process.env.META_TOKEN_ENCRYPTION_KEY;
    } else {
      process.env.META_TOKEN_ENCRYPTION_KEY = originalEncryptionKey;
    }
  }
});
