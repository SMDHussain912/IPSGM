const crypto = require("node:crypto");
const readline = require("node:readline");

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question("New admin password (input is visible): ", (password) => {
  rl.close();
  if (password.length < 12) {
    console.error("Use at least 12 characters.");
    process.exitCode = 1;
    return;
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  console.log("\nADMIN_PASSWORD_HASH=scrypt$" + salt + "$" + hash);
});
