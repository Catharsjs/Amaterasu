// Run with: node scripts/check-email.cjs
/* eslint-disable @typescript-eslint/no-require-imports -- Exercise the TS email helper with real Nodemailer and a local SMTP server. */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const net = require("node:net");
const vm = require("node:vm");
const ts = require("typescript");

async function main() {
  const deliveries = [];
  const connections = new Set();
  const server = net.createServer((socket) => {
    connections.add(socket);
    socket.on("close", () => connections.delete(socket));
    socket.on("error", () => {});
    socket.setTimeout(5000, () => socket.destroy());
    socket.setEncoding("utf8");
    socket.write("220 localhost test SMTP\r\n");
    let buffer = "";
    let receivingData = false;
    let message = [];
    let recipients = [];
    socket.on("data", (chunk) => {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf("\r\n")) !== -1) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (receivingData) {
          if (line === ".") {
            deliveries.push({ recipients, message: message.join("\r\n") });
            receivingData = false;
            message = [];
            recipients = [];
            socket.write("250 Message accepted\r\n");
          } else {
            message.push(line.replace(/^\.\./, "."));
          }
        } else if (/^(EHLO|HELO) /i.test(line)) {
          socket.write("250 localhost\r\n");
        } else if (/^MAIL FROM:/i.test(line)) {
          socket.write("250 Sender accepted\r\n");
        } else if (/^RCPT TO:/i.test(line)) {
          recipients.push(line.slice("RCPT TO:".length).trim());
          socket.write("250 Recipient accepted\r\n");
        } else if (line === "DATA") {
          receivingData = true;
          socket.write("354 End with a single dot\r\n");
        } else if (line === "QUIT") {
          socket.end("221 Goodbye\r\n");
        } else {
          socket.write("502 Command not implemented\r\n");
        }
      }
    });
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  try {
    // Never read the developer's environment or contact a real SMTP provider.
    const environment = {
      NODE_ENV: "production",
      EMAIL_DEV_MODE: "true",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: String(server.address().port),
      SMTP_AUTH: "false",
      SMTP_FROM: "Amaterasu <sender@example.test>",
    };
    const loggedCodes = [];
    const testModule = { exports: {} };
    const source = fs.readFileSync("app/lib/email.ts", "utf8");
    const compiled = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    }).outputText;
    vm.runInNewContext(compiled, {
      module: testModule,
      exports: testModule.exports,
      require,
      process: { env: environment },
      console: { info: (message) => loggedCodes.push(message) },
    });
    const email = testModule.exports;
    assert.equal(email.emailDevMode(), false, "Production must ignore development codes");
    await assert.rejects(
      email.sendVerificationEmail("verify@example.test", "123456"),
      "Production SMTP must require STARTTLS",
    );
    environment.NODE_ENV = "test";
    environment.EMAIL_DEV_MODE = "false";
    await email.sendVerificationEmail("verify@example.test", "123456");
    await email.sendPasswordResetEmail("reset@example.test", "654321");
    await email.sendAccountDeletionEmail("delete@example.test", "345678");
    assert.equal(deliveries.length, 3);
    assert.deepEqual(deliveries[0].recipients, ["<verify@example.test>"]);
    assert.deepEqual(deliveries[1].recipients, ["<reset@example.test>"]);
    assert.deepEqual(deliveries[2].recipients, ["<delete@example.test>"]);
    for (const [index, code] of ["123456", "654321", "345678"].entries()) {
      const message = deliveries[index].message;
      // Unicode messages can use base64 or quoted-printable MIME bodies.
      const decodedParts = message.split(/\r\n--[^\r\n]+\r\n/).map((part) => {
        const separator = part.indexOf("\r\n\r\n");
        const headers = part.slice(0, separator);
        const body = part.slice(separator + 4).split(/\r\n--/)[0];
        return /Content-Transfer-Encoding: base64/i.test(headers)
          ? Buffer.from(body.replace(/\s/g, ""), "base64").toString("utf8")
          : body.replace(/=\r\n/g, "");
      });
      assert.ok(decodedParts.some((part) => part.includes(code)));
      assert.match(message, /multipart\/alternative/);
      assert.match(message, /Content-Type: text\/plain/);
      assert.match(message, /Content-Type: text\/html/);
    }
    assert.equal(loggedCodes.length, 0);
    environment.NODE_ENV = "development";
    environment.EMAIL_DEV_MODE = "true";
    assert.equal(email.emailDevMode(), true);
    await email.sendVerificationEmail("preview@example.test", "111111");
    await email.sendPasswordResetEmail("preview@example.test", "222222");
    await email.sendAccountDeletionEmail("preview@example.test", "333333");
    assert.equal(deliveries.length, 3, "Development codes must skip SMTP");
    assert.equal(loggedCodes.length, 2);
    console.log(
      "PASS: verification/reset email through real Nodemailer and local SMTP, recipient envelopes, text/HTML bodies, production development-code guard.",
    );
  } finally {
    for (const socket of connections) socket.destroy();
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
