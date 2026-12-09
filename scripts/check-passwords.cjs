// Run with: node scripts/check-passwords.cjs
/* eslint-disable @typescript-eslint/no-require-imports -- Tests execute actual TS password helpers. */
const fs = require("node:fs"),
  path = require("node:path"),
  vm = require("node:vm");
const assert = require("node:assert/strict"),
  ts = require("typescript");
function load(file) {
  const filename = path.resolve(file),
    testModule = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const localRequire = (name) =>
    name.startsWith(".") ? load(path.resolve(path.dirname(filename), `${name}.ts`)) : require(name);
  vm.runInNewContext(code, {
    module: testModule,
    exports: testModule.exports,
    require: localRequire,
    Buffer,
  });
  return testModule.exports;
}
async function main() {
  const { validPassword, passwordTypes, passwordStrength } = load("app/lib/auth-validation.ts");
  const { hashPassword, verifyPassword } = load("app/lib/password.ts");
  for (let code = 32; code <= 126; code++)
    assert.equal(validPassword("Aa123456789012!" + String.fromCharCode(code)), true);
  const passwords = [
    "Abc1234!",
    "shortPass123!",
    "a".repeat(62) + "A!",
    "\u754c".repeat(62) + "A!",
    "\u{1f600}".repeat(62) + "A!",
    "  A memorable password with spaces!  ",
    "A memorable phrase with spaces!",
  ];
  for (const password of passwords) {
    assert.equal(validPassword(password), true);
    const stored = await hashPassword(password);
    assert.equal(await verifyPassword(password, stored), true);
    const last = Array.from(password);
    last[last.length - 1] = "X";
    assert.equal(
      await verifyPassword(last.join(""), stored),
      false,
      "Every character, including those beyond byte 72, must matter",
    );
  }
  const password = "\u754c".repeat(59) + "Las1!";
  const first = await hashPassword(password),
    second = await hashPassword(password);
  assert.notEqual(first, second, "Each hash needs a fresh salt");
  assert.equal(await verifyPassword("\u754c".repeat(59) + "Las2!", first), false);
  const spaced = await hashPassword("  Remember this phrase!  ");
  assert.equal(await verifyPassword("Remember this phrase!", spaced), false);
  for (const invalid of [
    "Password123456789!",
    "Aa12345",
    "ABCDEFGH",
    "Uppercase123",
    "Uppercase 123",
    "a".repeat(64),
    "12345678",
    "a".repeat(64) + "1",
    "\u{1f600}".repeat(64) + "A",
    "a".repeat(10) + "\ud800",
    null,
  ])
    assert.equal(validPassword(invalid), false);
  assert.equal(validPassword("lowercase!123"), true);
  assert.equal(validPassword("lowercase123"), false);
  await assert.rejects(hashPassword("a".repeat(129)));
  assert.equal(await verifyPassword("a".repeat(129), first), false);
  assert.equal(await verifyPassword(password, "scrypt-v1$bad$hash"), false);
  const legacy = await require("bcryptjs").hash("LegacyPass123!", 4);
  assert.equal(await verifyPassword("LegacyPass123!", legacy), true);
  assert.equal(await verifyPassword("WrongPassword!", legacy), false);
  for (const [password, types] of [
    ["12345678", 1],
    ["abc12345", 2],
    ["Abc12345", 3],
    ["Abc1234!", 4],
  ])
    assert.equal(passwordTypes(password), types);
  for (const [value, level] of [
    ["", 0],
    ["abc", 1],
    ["Abc1234!", 2],
    ["LongerAbc123!", 3],
    ["LongerUniquePassphrase123!", 4],
  ])
    assert.equal(passwordStrength(value), level);
  console.log(
    "PASS: 8-64 characters, common-password rejection, strength meter, Unicode, spaces, no truncation, legacy bcrypt.",
  );
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
