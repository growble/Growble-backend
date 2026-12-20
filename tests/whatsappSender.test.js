const test = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");
const sendWhatsAppMessage = require("../utils/whatsappSender");

test("WhatsApp sender normalizes the recipient to country-code digits", async () => {
  const originalAdapter = axios.defaults.adapter;
  let requestConfig;

  axios.defaults.adapter = async config => {
    requestConfig = config;
    return {
      data: { messages: [{ id: "wamid.test" }] },
      status: 200,
      statusText: "OK",
      headers: {},
      config
    };
  };

  try {
    const messageId = await sendWhatsAppMessage({
      phone: "+1 (650) 555-0100",
      message: "Hello",
      accessToken: "test-access-token",
      phoneNumberId: "123456"
    });

    assert.equal(messageId, "wamid.test");
    assert.equal(JSON.parse(requestConfig.data).to, "16505550100");
  } finally {
    axios.defaults.adapter = originalAdapter;
  }
});

test("WhatsApp sender preserves the Indian country code in +91 numbers", async () => {
  const originalAdapter = axios.defaults.adapter;
  let requestConfig;

  axios.defaults.adapter = async config => {
    requestConfig = config;
    return {
      data: { messages: [{ id: "wamid.india-test" }] },
      status: 200,
      statusText: "OK",
      headers: {},
      config
    };
  };

  try {
    await sendWhatsAppMessage({
      phone: "+91 98765-43210",
      message: "Hello",
      accessToken: "test-access-token",
      phoneNumberId: "123456"
    });

    assert.equal(JSON.parse(requestConfig.data).to, "919876543210");
  } finally {
    axios.defaults.adapter = originalAdapter;
  }
});

test("WhatsApp sender sends a named template with its body parameter", async () => {
  const originalAdapter = axios.defaults.adapter;
  let requestConfig;

  axios.defaults.adapter = async config => {
    requestConfig = config;
    return {
      data: { messages: [{ id: "wamid.template-test" }] },
      status: 200,
      statusText: "OK",
      headers: {},
      config
    };
  };

  try {
    const messageId = await sendWhatsAppMessage({
      phone: "+91 98765 43210",
      template: {
        name: "follow_up_lead",
        language: "en_US",
        parameters: ["Avery"]
      },
      accessToken: "test-access-token",
      phoneNumberId: "123456"
    });

    assert.equal(messageId, "wamid.template-test");
    assert.deepEqual(JSON.parse(requestConfig.data), {
      messaging_product: "whatsapp",
      to: "919876543210",
      type: "template",
      template: {
        name: "follow_up_lead",
        language: { code: "en_US" },
        components: [{
          type: "body",
          parameters: [{ type: "text", text: "Avery" }]
        }]
      }
    });
  } finally {
    axios.defaults.adapter = originalAdapter;
  }
});

test("WhatsApp sender rejects recipient numbers outside international length", async () => {
  await assert.rejects(
    sendWhatsAppMessage({
      phone: "12345",
      message: "Hello",
      accessToken: "test-access-token",
      phoneNumberId: "123456"
    }),
    /8 to 15 digits, including its country code/
  );
});
