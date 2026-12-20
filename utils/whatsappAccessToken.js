const { decryptMetaToken } = require("./metaTokenCrypto");

function getWhatsAppAccessToken(whatsapp) {
  const accessToken = whatsapp?.accessToken;
  if (typeof accessToken !== "string" || !accessToken) {
    return "";
  }

  return accessToken.startsWith("enc:v1:")
    ? decryptMetaToken(accessToken)
    : accessToken;
}

module.exports = getWhatsAppAccessToken;
