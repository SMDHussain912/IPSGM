/**
 * Create missing IPSGM college portal accounts from the local data/colleges.json file.
 * Add college names to that JSON array before running this script.
 *
 * Run: node scripts/create-college-accounts.js
 * Required .env: SUPABASE_URL, SUPABASE_SECRET_KEY (server-only secret key)
 * Optional .env: IPSGM_YEAR=2026
 *
 * The generated CSV contains temporary plaintext passwords. Keep it private,
 * deliver credentials securely, then delete it after distribution.
 */
require("dotenv").config();
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { createClient } = require("@supabase/supabase-js");

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseSecretKey = process.env.SUPABASE_SECRET_KEY;
if (!supabaseUrl || !supabaseSecretKey) {
  throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY must be set in .env");
}
const academicYear = "2026";
const year = academicYear.slice(-2);
const usernamePrefix = `ipsgm${year}-`;
const PAGE_SIZE = 1000;
const supabase = createClient(supabaseUrl, supabaseSecretKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

function normalizeCollegeName(value) {
  return String(value || "").normalize("NFKC").replace(/\s+/g, " ").trim();
}
function csvCell(value) {
  return '"' + String(value ?? "").replace(/"/g, '""') + '"';
}
function makeTemporaryPassword(collegeCode) {
  return `IPSGM@${collegeCode}@${academicYear}`;
}
function makePasswordHash(password) {
  const salt = crypto.randomBytes(32).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}
async function readExistingAccounts() {
  const accounts = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase.from("college_accounts")
      .select("institution_name, username").range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(
      `Could not read college_accounts. Apply the college_accounts migration first. Details: ${error.message}`
    );
    accounts.push(...(data || []));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return accounts;
}
async function main() {
  const collegesFile = path.resolve(__dirname, "..", "data", "colleges.json");
  let configuredColleges;
  try {
    configuredColleges = JSON.parse(await fs.promises.readFile(collegesFile, "utf8"));
  } catch (error) {
    throw new Error(`Could not read ${collegesFile}: ${error.message}`);
  }
  if (!Array.isArray(configuredColleges)) {
    throw new Error("data/colleges.json must contain a JSON array of college objects with name and three-digit code fields.");
  }
  const collegesByKey = new Map();
  for (const entry of configuredColleges) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry) || typeof entry.name !== "string") {
      throw new Error('Each data/colleges.json item must be an object like {"name":"College name","code":"010"}.');
    }
    const name = normalizeCollegeName(entry.name);
    const code = String(entry.code || "").trim();
    if (!name) continue;
    if (!/^\\d{3}$/.test(code)) {
      throw new Error(`College "${name}" has no valid three-digit code in data/colleges.json.`);
    }
    const key = name.toLocaleLowerCase("en-IN");
    if (!collegesByKey.has(key)) collegesByKey.set(key, { name, code });
  }
  const colleges = [...collegesByKey.values()].sort((a, b) =>
    a.name.localeCompare(b.name, "en-IN", { sensitivity: "base" })
  );
  if (!colleges.length) {
    console.log("No college entries found in data/colleges.json. No accounts created.");
    return;
  }
  const existingAccounts = await readExistingAccounts();
  const existingCollegeKeys = new Set(existingAccounts.map(row =>
    normalizeCollegeName(row.institution_name).toLocaleLowerCase("en-IN")
  ));
  const existingUsernames = new Set(existingAccounts.map(row => String(row.username).toLowerCase()));
  const sequencePattern = new RegExp(`^${usernamePrefix}(\\d+)$`, "i");
  let sequence = existingAccounts.reduce((max, row) => {
    const match = String(row.username || "").match(sequencePattern);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  const pending = colleges.filter(college =>
    !existingCollegeKeys.has(college.name.toLocaleLowerCase("en-IN"))
  );
  if (!pending.length) {
    console.log(`Found ${colleges.length} colleges; all already have accounts. Nothing to create.`);
    return;
  }

  // College codes come directly from data/colleges.json; no registration PINs are needed.
  const codeByCollege = new Map(pending.map(college => [
    college.name.toLocaleLowerCase("en-IN"),
    college.code
  ]));

  const outputDir = path.resolve(__dirname, "..", "private");
  fs.mkdirSync(outputDir, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(outputDir, 0o700); } catch {}
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const credentialsPath = path.join(outputDir, `college-credentials-${timestamp}.csv`);
  const credentialsFile = await fs.promises.open(credentialsPath, "wx", 0o600);
  let created = 0;
  let skipped = 0;
  try {
    await credentialsFile.writeFile("college_name,username,temporary_password\n");
    await credentialsFile.sync();
    for (const college of pending) {
      const institutionName = college.name;
      sequence += 1;
      let username = `${usernamePrefix}${String(sequence).padStart(3, "0")}`;
      while (existingUsernames.has(username.toLowerCase())) {
        sequence += 1;
        username = `${usernamePrefix}${String(sequence).padStart(3, "0")}`;
      }
      const collegeCode = codeByCollege.get(institutionName.toLocaleLowerCase("en-IN"));
      const temporaryPassword = makeTemporaryPassword(collegeCode);
      const { data, error } = await supabase.from("college_accounts").insert({
        institution_name: institutionName,
        username: username.toLowerCase(),
        password_hash: makePasswordHash(temporaryPassword),
        must_change_credentials: true,
        is_active: true,
        session_version: 1,
      }).select("id, username, institution_name").single();
      if (error) {
        if (error.code === "23505") {
          console.warn(`Skipped "${institutionName}" because a matching account was created concurrently.`);
          skipped += 1;
          continue;
        }
        throw new Error(`Failed to create account for "${institutionName}": ${error.message}`);
      }
      const line = [
        csvCell(data.institution_name),
        csvCell(data.username.toUpperCase()),
        csvCell(temporaryPassword),
      ].join(",") + "\n";
      await credentialsFile.writeFile(line);
      await credentialsFile.sync();
      existingUsernames.add(data.username.toLowerCase());
      created += 1;
      console.log(`Created account for ${data.institution_name} (${data.username.toUpperCase()}).`);
    }
  } finally {
    await credentialsFile.close();
    try { fs.chmodSync(credentialsPath, 0o600); } catch {}
  }
  console.log("");
  console.log(`Colleges found: ${colleges.length}`);
  console.log(`Accounts created: ${created}`);
  console.log(`Skipped due to concurrent creation: ${skipped}`);
  console.log(`Credentials CSV: ${credentialsPath}`);
  console.log("IMPORTANT: This CSV contains temporary passwords. Do not commit or share it publicly.");
}
main().catch(error => {
  console.error(error.message || error);
  process.exitCode = 1;
});
