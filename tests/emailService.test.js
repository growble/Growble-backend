const test = require("node:test");
const assert = require("node:assert/strict");

const mailerModulePath = require.resolve("nodemailer");
const serviceModulePath = require.resolve("../services/emailService");
const environmentKeys = [
  "EMAIL_USER",
  "EMAIL_PASS",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_SECURE"
];

function loadEmailService(environment) {
  const previousEnvironment = Object.fromEntries(
    environmentKeys.map(key => [key, process.env[key]])
  );
  const originalMailerModule = require.cache[mailerModulePath];
  const originalServiceModule = require.cache[serviceModulePath];
  let transportOptions;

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
  delete require.cache[serviceModulePath];

  const service = require(serviceModulePath);

  return {
    service,
    getTransportOptions: () => transportOptions,
    restore() {
      environmentKeys.forEach(key => {
        if (previousEnvironment[key] === undefined) delete process.env[key];
        else process.env[key] = previousEnvironment[key];
      });
      delete require.cache[serviceModulePath];
      if (originalServiceModule) require.cache[serviceModulePath] = originalServiceModule;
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
