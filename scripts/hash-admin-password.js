const crypto = require("node:crypto");

if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function") {
  console.error("Run this script in an interactive terminal so the password can be hidden.");
  process.exit(1);
}

process.stdout.write("New admin password (minimum 12 characters): ");
process.stdin.setRawMode(true);
process.stdin.resume();
let password = "";

function finish() {
  process.stdin.setRawMode(false);
  process.stdin.pause();
  process.stdout.write("\n");
  if (password.length < 12) {
    console.error("Use at least 12 characters.");
    process.exitCode = 1;
    return;
  }
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  password = "";
  console.log("ADMIN_PASSWORD_HASH=scrypt$" + salt + "$" + hash);
}

process.stdin.on("data", (chunk) => {
  for (const byte of chunk) {
    if (byte === 3) {
      process.stdin.setRawMode(false);
      process.stdout.write("\nCancelled.\n");
      process.exit(130);
    }
    if (byte === 13 || byte === 10) return finish();
    if (byte === 127 || byte === 8) password = password.slice(0, -1);
    else if (byte >= 32 && byte <= 126) password += String.fromCharCode(byte);
  }
});
