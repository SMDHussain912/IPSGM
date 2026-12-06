const crypto = require("node:crypto");
const readline = require("node:readline");
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = label => new Promise(resolve => rl.question(label, resolve));
(async () => {
 try {
  const college = (await ask("Exact college name (must match registrations): ")).trim();
  const username = (await ask("Temporary username (5-40 chars): ")).trim().toLowerCase();
  const password = await ask("Temporary password (12+ chars): ");
  if (!college || college.length > 160) throw new Error("College name is required (max 160 characters).");
  if (!/^[a-z0-9._-]{5,40}$/.test(username)) throw new Error("Username must be 5-40 lowercase letters, numbers, dots, underscores or hyphens.");
  if (password.length < 12 || password.length > 200) throw new Error("Temporary password must be 12-200 characters.");
  const salt = crypto.randomBytes(32).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  const quote = value => "'" + value.replace(/'/g, "''") + "'";
  console.log("\\nRun this SQL in Supabase SQL Editor after college-auth.sql:\\n");
  console.log("INSERT INTO public.colleges (institution_name) VALUES (" + quote(college) + ") ON CONFLICT DO NOTHING;");
  console.log("INSERT INTO public.college_accounts (college_id, username, institution_name, password_hash, must_change_credentials) SELECT c.id, " + [quote(username), "c.institution_name", quote("scrypt$" + salt + "$" + hash), "TRUE"].join(", ") + " FROM public.colleges c WHERE lower(trim(c.institution_name)) = lower(trim(" + quote(college) + "));");
  console.log("\\nDeliver temporary credentials privately. Both username and password must be changed at first login.");
 } catch (error) { console.error(error.message); process.exitCode = 1; }
 finally { rl.close(); }
})();
