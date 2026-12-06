/**
 * Create missing IPSGM college portal accounts from existing college names in
 * registrations, staff_registrations, and team_registrations.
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
const year = String(process.env.IPSGM_YEAR || new Date().getFullYear()).slice(-2);
if (!/^\d{2}$/.test(year)) throw new Error("IPSGM_YEAR must be a valid year.");
const usernamePrefix = `ipsgm${year}-`;
const PAGE_SIZE = 1000;
const sourceTables = ["registrations", "staff_registrations", "team_registrations"];
const supabase = createClient(supabaseUrl, supabaseSecretKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

function normalizeCollegeName(value) {
  return String(value || "").normalize("NFKC").replace(/\s+/g, " ").trim();
}
function csvCell(value) {
  return '"' + String(value ?? "").replace(/"/g, '""') + '"';
}
function collegeCodeFromPin(value) {
  const match = String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "")
    .match(/^\\d{2}(\\d{3})[A-Z]{1,3}\\d{3}$/);
  return match ? match[1] : null;
}
async function readCollegeCodes() {
  const codesByCollege = new Map();
  const addCode = (institutionName, pin) => {
    const name = normalizeCollegeName(institutionName);
    const code = collegeCodeFromPin(pin);
    if (!name || !code) return;
    const key = name.toLocaleLowerCase("en-IN");
    if (!codesByCollege.has(key)) codesByCollege.set(key, new Set());
    codesByCollege.get(key).add(code);
  };

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase.from("registrations")
      .select("institution_name, pin_no").range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(`Could not read college codes from registrations: ${error.message}`);
    for (const row of data || []) addCode(row.institution_name, row.pin_no);
    if (!data || data.length < PAGE_SIZE) break;
  }

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase.from("team_registrations")
      .select("institution_name, playing_members, substitutes").range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(`Could not read college codes from team registrations: ${error.message}`);
    for (const row of data || []) {
      for (const member of [...(row.playing_members || []), ...(row.substitutes || [])]) {
        addCode(row.institution_name, member.pin_no);
      }
    }
    if (!data || data.length < PAGE_SIZE) break;
  }
  return codesByCollege;
}
function makeTemporaryPassword(collegeCode) {
  return `IPSGM@${collegeCode}@${academicYear}`;
}
function makePasswordHash(password) {
  const salt = crypto.randomBytes(32).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}
async function readAllCollegeNames(table) {
  const names = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase.from(table).select("institution_name")
      .not("institution_name", "is", null).range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(`Could not read ${table}: ${error.message}`);
    for (const row of data || []) {
      const name = normalizeCollegeName(row.institution_name);
      if (name) names.push(name);
    }
    if (!data || data.length < PAGE_SIZE) break;
  }
  return names;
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
  const sourceRows = await Promise.all(sourceTables.map(readAllCollegeNames));
  const collegesByKey = new Map();
  for (const name of sourceRows.flat()) {
    const key = name.toLocaleLowerCase("en-IN");
    if (!collegesByKey.has(key)) collegesByKey.set(key, name);
  }
  const colleges = [...collegesByKey.values()].sort((a, b) =>
    a.localeCompare(b, "en-IN", { sensitivity: "base" })
  );
  if (!colleges.length) {
    console.log("No college names found in registration tables. No accounts created.");
    return;
  }
  const collegeCodes = await readCollegeCodes();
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
  const pending = colleges.filter(name =>
    !existingCollegeKeys.has(name.toLocaleLowerCase("en-IN"))
  );
  if (!pending.length) {
    console.log(`Found ${colleges.length} colleges; all already have accounts. Nothing to create.`);
    return;
  }

  // Validate every pending college before creating any account.
  const codeByCollege = new Map();
  for (const institutionName of pending) {
    const key = institutionName.toLocaleLowerCase("en-IN");
    const codes = collegeCodes.get(key);
    if (!codes || codes.size !== 1) {
      const detail = !codes || codes.size === 0
        ? "no three-digit code could be derived from a student PIN"
        : `multiple college codes were found: ${[...codes].join(", ")}`;
      throw new Error(`Cannot create credentials for "${institutionName}": ${detail}.`);
    }
    codeByCollege.set(key, [...codes][0]);
  }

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
    for (const institutionName of pending) {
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
