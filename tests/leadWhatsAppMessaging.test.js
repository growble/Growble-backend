const test = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");
const {
  hasOpenCustomerServiceWindow,
  sendLeadWhatsAppFollowUp
} = require("../services/leadWhatsAppMessaging");

const user = {
  whatsapp: {
    accessToken: "test-access-token",
    phoneNumberId: "123456",
    followUpTemplateName: "follow_up_lead",
    followUpTemplateLanguage: "en_US"
  }
};

function createAdapter() {
  const requests = [];
  return {
    requests,
    adapter: async config => {
      requests.push(config);
      return {
        data: { messages: [{ id: "wamid.follow-up-test" }] },
        status: 200,
        statusText: "OK",
        headers: {},
        config
      };
    }
  };
}

test("customer-initiated messages open a 24-hour free-form service window", () => {
  const now = new Date("2026-12-20T12:00:00Z");
  assert.equal(hasOpenCustomerServiceWindow({
    conversation: [{
      role: "user",
      createdAt: new Date(now.getTime() - 23 * 60 * 60 * 1000)
    }]
  }, now), true);
  assert.equal(hasOpenCustomerServiceWindow({
    conversation: [{
      role: "user",
      createdAt: new Date(now.getTime() - 24 * 60 * 60 * 1000)
    }]
  }, now), false);
  assert.equal(hasOpenCustomerServiceWindow({
    conversation: [{
      role: "assistant",
      createdAt: new Date(now.getTime() - 1000)
    }]
  }, now), false);
});

test("free-form follow-up inside the service window does not require recorded opt-in", async () => {
  const originalAdapter = axios.defaults.adapter;
  const mock = createAdapter();
  axios.defaults.adapter = mock.adapter;
  const now = new Date();

  try {
    const result = await sendLeadWhatsAppFollowUp({
      user,
      lead: {
        name: "Avery",
        phone: "+91 98765 43210",
        whatsappOptIn: false,
        conversation: [{
          role: "user",
          createdAt: new Date(now.getTime() - 60 * 60 * 1000)
        }]
      },
      message: "Following up as requested.",
      now
    });

    assert.equal(result.messageType, "text");
    assert.equal(result.conversationContent, "Following up as requested.");
    assert.equal(JSON.parse(mock.requests[0].data).type, "text");
  } finally {
    axios.defaults.adapter = originalAdapter;
  }
});

test("business-initiated follow-up requires recorded WhatsApp opt-in", async () => {
  const originalAdapter = axios.defaults.adapter;
  const mock = createAdapter();
  axios.defaults.adapter = mock.adapter;
  const now = new Date();

  try {
    await assert.rejects(
      sendLeadWhatsAppFollowUp({
        user,
        lead: {
          name: "Avery",
          phone: "+91 98765 43210",
          whatsappOptIn: false,
          conversation: []
        },
        now
      }),
      /No WhatsApp opt-in is recorded/
    );
    assert.equal(mock.requests.length, 0);
  } finally {
    axios.defaults.adapter = originalAdapter;
  }
});

test("an explicit WhatsApp opt-out blocks messages even inside the service window", async () => {
  const originalAdapter = axios.defaults.adapter;
  const mock = createAdapter();
  axios.defaults.adapter = mock.adapter;
  const now = new Date();

  try {
    await assert.rejects(
      sendLeadWhatsAppFollowUp({
        user,
        lead: {
          name: "Avery",
          phone: "+91 98765 43210",
          whatsappOptIn: true,
          whatsappOptedOut: true,
          conversation: [{
            role: "user",
            createdAt: new Date(now.getTime() - 60 * 60 * 1000)
          }]
        },
        message: "Following up.",
        now
      }),
      /opted out of WhatsApp messages/
    );
    assert.equal(mock.requests.length, 0);
  } finally {
    axios.defaults.adapter = originalAdapter;
  }
});

test("business-initiated follow-up uses the configured approved name template", async () => {
  const originalAdapter = axios.defaults.adapter;
  const mock = createAdapter();
  axios.defaults.adapter = mock.adapter;

  try {
    const result = await sendLeadWhatsAppFollowUp({
      user,
      lead: {
        name: "Avery",
        phone: "+91 98765 43210",
        whatsappOptIn: true,
        conversation: []
      }
    });
    const payload = JSON.parse(mock.requests[0].data);

    assert.equal(result.messageType, "template");
    assert.equal(result.conversationContent, "[Approved WhatsApp template: follow_up_lead]");
    assert.equal(payload.type, "template");
    assert.equal(payload.template.name, "follow_up_lead");
    assert.deepEqual(payload.template.components[0].parameters, [
      { type: "text", text: "Avery" }
    ]);
  } finally {
    axios.defaults.adapter = originalAdapter;
  }
});
