const axios = require("axios");

const GRAPH_VERSION = "v26.0";

const sendWhatsAppMessage = async ({
  phone,
  message,
  template,
  accessToken,
  phoneNumberId
}) => {

  if (!accessToken) {
    throw new Error("Missing WhatsApp Access Token");
  }

  if (!phoneNumberId) {
    throw new Error("Missing Phone Number ID");
  }

  const recipientPhone = String(phone || "").replace(/\D/g, "");
  if (recipientPhone.length < 8 || recipientPhone.length > 15) {
    throw new Error("WhatsApp recipient phone number must be 8 to 15 digits, including its country code.");
  }

  let payload;
  if (template) {
    if (
      typeof template.name !== "string" ||
      !/^[a-z0-9_]{1,128}$/.test(template.name) ||
      typeof template.language !== "string" ||
      !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(template.language) ||
      !Array.isArray(template.parameters) ||
      template.parameters.length > 1 ||
      template.parameters.some(parameter =>
        typeof parameter !== "string" ||
        !parameter.trim() ||
        parameter.length > 256
      )
    ) {
      throw new Error("WhatsApp template details are invalid.");
    }

    payload = {
      messaging_product: "whatsapp",
      to: recipientPhone,
      type: "template",
      template: {
        name: template.name,
        language: { code: template.language },
        ...(template.parameters.length
          ? {
              components: [{
                type: "body",
                parameters: template.parameters.map(text => ({
                  type: "text",
                  text
                }))
              }]
            }
          : {})
      }
    };
  } else {
    if (typeof message !== "string" || !message.trim() || message.length > 4096) {
      throw new Error("WhatsApp message must contain between 1 and 4,096 characters.");
    }

    payload = {
      messaging_product: "whatsapp",
      to: recipientPhone,
      type: "text",
      text: {
        body: message
      }
    };
  }

  try {

    const response = await axios.post(
      `https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`,
      payload,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json"
        }
      }
    );

    console.log("✅ WhatsApp sent:", recipientPhone);
    return response.data.messages?.[0]?.id || null;

  } catch (err) {
    const metaError = err.response?.data?.error;
    console.error("WhatsApp Graph API Error:", metaError || err.message);

    const sendError = new Error(
      metaError?.message || err.message || "WhatsApp message could not be sent."
    );
    if (metaError?.code !== undefined) {
      sendError.code = metaError.code;
    }
    if (metaError?.error_subcode !== undefined) {
      sendError.subcode = metaError.error_subcode;
    }

    throw sendError;
  }
};

module.exports = sendWhatsAppMessage;