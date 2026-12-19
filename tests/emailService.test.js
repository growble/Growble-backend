const test = require("node:test");
const assert = require("node:assert/strict");

const mailerModulePath = require.resolve("nodemailer");
const axiosModulePath = require.resolve("axios");
const serviceModulePath = require.resolve("../services/emailService");
const environmentKeys = [
  "EMAIL_USER",
  "EMAIL_PASS",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_SECURE",
  "EMAIL_PROVIDER",
  "RESEND_API_KEY"
];

function loadEmailService(environment) {
  const previousEnvironment = Object.fromEntries(
    environmentKeys.map(key => [key, process.env[key]])
  );
  const originalMailerModule = require.cache[mailerModulePath];
  const originalAxiosModule = require.cache[axiosModulePath];
  const originalServiceModule = require.cache[serviceModulePath];
  let transportOptions;
  const axiosCalls = [];

  environmentKeys.forEach(key => {
    delete process.env[key];
    if (environment[key] !== undefined) process.env[key] = environment[key];
  });

  require.cache[mailerModulePath] = {
    id: mailerModulePath,
    filename: mailerModulePath,
    loaded: true,
    exports: {
      createTransport(options) {
        transportOptions = options;
        return { sendMail: async () => {} };
      }
    }
  };
  require.cache[axiosModulePath] = {
    id: axiosModulePath,
    filename: axiosModulePath,
    loaded: true,
    exports: {
      post: async (...args) => {
        axiosCalls.push(args);
      }
    }
  };
  delete require.cache[serviceModulePath];

  const service = require(serviceModulePath);

  return {
    service,
    getTransportOptions: () => transportOptions,
    getAxiosCalls: () => axiosCalls,
    restore() {
      environmentKeys.forEach(key => {
        if (previousEnvironment[key] === undefined) delete process.env[key];
        else process.env[key] = previousEnvironment[key];
      });
      delete require.cache[serviceModulePath];
      if (originalServiceModule) require.cache[serviceModulePath] = originalServiceModule;
      if (originalAxiosModule) require.cache[axiosModulePath] = originalAxiosModule;
      else delete require.cache[axiosModulePath];
      if (originalMailerModule) require.cache[mailerModulePath] = originalMailerModule;
      else delete require.cache[mailerModulePath];
    }
  };
}

test("configures Titan SMTP with SSL on port 465 by default", () => {
  const mailer = loadEmailService({
    EMAIL_USER: "team@example.com",
    EMAIL_PASS: "mailbox-password",
    SMTP_HOST: "smtpout.secureserver.net",
    SMTP_PORT: "465"
  });

  try {
    assert.deepEqual(mailer.getTransportOptions(), {
      host: "smtpout.secureserver.net",
      port: 465,
      secure: true,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: {
        user: "team@example.com",
        pass: "mailbox-password"
      }
    });

    assert.equal(mailer.service.isConfigured(), true);
  } finally {
    mailer.restore();
  }
});

test("sends through the Resend HTTPS API when selected", async () => {
  const mailer = loadEmailService({
    EMAIL_PROVIDER: "resend",
    EMAIL_USER: "support@growble.app",
    RESEND_API_KEY: "test-api-key"
  });

  try {
    await mailer.service.sendPasswordResetEmail(
      "person@example.com",
      "https://growble.app/reset-password.html?token=test-token"
    );

    assert.equal(mailer.service.isConfigured(), true);
    assert.equal(mailer.getAxiosCalls().length, 1);
    assert.equal(mailer.getAxiosCalls()[0][0], "https://api.resend.com/emails");
    assert.deepEqual(mailer.getAxiosCalls()[0][2], {
      headers: {
        Authorization: "Bearer test-api-key",
        "Content-Type": "application/json"
      },
      timeout: 15000
    });
    assert.equal(mailer.getAxiosCalls()[0][1].to, "person@example.com");
    assert.equal(mailer.getAxiosCalls()[0][1].from, '"Growble" <support@growble.app>');
  } finally {
    mailer.restore();
  }
});

test("requires a Resend API key when Resend is selected", () => {
  const mailer = loadEmailService({
    EMAIL_PROVIDER: "resend",
    EMAIL_USER: "support@growble.app"
  });

  try {
    assert.equal(mailer.service.isConfigured(), false);
  } finally {
    mailer.restore();
  }
});

test("supports Titan STARTTLS on port 587", () => {
  const mailer = loadEmailService({
    EMAIL_USER: "team@example.com",
    EMAIL_PASS: "mailbox-password",
    SMTP_HOST: "smtpout.secureserver.net",
    SMTP_PORT: "587",
    SMTP_SECURE: "false"
  });

  try {
    assert.equal(mailer.getTransportOptions().port, 587);
    assert.equal(mailer.getTransportOptions().secure, false);
  } finally {
    mailer.restore();
  }
});
