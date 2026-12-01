const test = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");
const { registerPhoneNumber } = require("../services/meta.service");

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
