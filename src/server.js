require("dotenv").config();

const express = require("express");
const path = require("node:path");
const crypto = require("node:crypto");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const morgan = require("morgan");
const { createClient } = require("@supabase/supabase-js");
const { buildXlsx } = require("./xlsx");

const competitionYear = Number(process.env.IPSGM_YEAR || 2026);
const app = express();

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) {
  throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY must be configured.");
}

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  }
);

app.set("trust proxy", 1);
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// Derive the college-session signing key from the existing Supabase secret.
// No separate session-secret environment variable is required.
const sessionSecret = crypto.createHash("sha256")
  .update("IPSGM_COLLEGE_SESSION_V1:")
  .update(process.env.SUPABASE_SECRET_KEY)
  .digest("hex");

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function requireSameOrigin(req, res, next) {
  const host = req.get("host");
  if (!host) return res.status(403).send("Request host could not be verified.");

  // Prefer the explicit Origin header. Some browser/proxy request paths omit it;
  // in that case validate Referer, then fall back to Fetch Metadata.
  const origin = req.get("origin");
  const referer = req.get("referer");
  const fetchSite = String(req.get("sec-fetch-site") || "").toLowerCase();

  try {
    // The literal "null" is an opaque origin, not a parseable site origin.
    // Treat it as absent and validate with Referer / Fetch Metadata instead.
    if (origin && origin.toLowerCase() !== "null") {
      const parsed = new URL(origin);
      if (parsed.host !== host || !["http:", "https:"].includes(parsed.protocol)) {
        return res.status(403).send("Cross-origin request blocked.");
      }
      return next();
    }

    if (referer) {
      const parsed = new URL(referer);
      if (parsed.host !== host || !["http:", "https:"].includes(parsed.protocol)) {
        return res.status(403).send("Cross-origin request blocked.");
      }
      return next();
    }

    if (fetchSite === "same-origin") return next();
    return res.status(403).send("Request origin could not be verified.");
  } catch {
    return res.status(403).send("Invalid request origin.");
  }
}

app.use((req, res, next) => {
  res.locals.isCollege = Boolean(readCollegeSession(req));
  res.locals.currentPath = req.path;
  next();
});

app.use(morgan(process.env.NODE_ENV === "production" ? "combined" : "dev"));
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.urlencoded({ extended: true, limit: "30kb" }));
app.use(express.static(path.join(__dirname, "public")));
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 150,
    skip: (req) => req.method !== "POST",
    validate: { forwardedHeader: false },
  })
);

const athletics = {
  BOYS: [
    "100m",
    "200m",
    "400m",
    "800m",
    "1500m",
    "4 x 100m Relay",
    "4 x 400m Relay",
    "High Jump",
    "Long Jump",
    "Triple Jump",
    "Shot Put",
    "Discus Throw",
    "Javelin Throw",
  ],
  GIRLS: [
    "100m",
    "200m",
    "400m",
    "800m",
    "4 x 100m Relay",
    "High Jump",
    "Long Jump",
    "Triple Jump",
    "Shot Put",
    "Discus Throw",
  ],
};

const games = {
  BOYS: [
    "Chess",
    "Table Tennis (Singles)",
    "Table Tennis (Doubles)",
    "Badminton (Singles)",
    "Badminton (Doubles)",
  ],
  GIRLS: [
    "Chess",
    "Table Tennis (Singles)",
    "Table Tennis (Doubles)",
    "Badminton (Singles)",
    "Badminton (Doubles)",
  ],
};

const staffGames = {
  MEN: [
    "Table Tennis - Singles",
    "Table Tennis - Doubles",
    "Badminton - Singles",
    "Badminton - Doubles",
    "Cricket",
  ],
  WOMEN: [
    "Table Tennis - Singles",
    "Table Tennis - Doubles",
    "Badminton - Singles",
    "Badminton - Doubles",
  ],
};

// Events that require a team entry. Individual-only events stay in /register.
const teamEvents = {
  BOYS: [
    "Volleyball",
    "Kabaddi",
    "Table Tennis (Doubles)",
    "Badminton (Doubles)",
    "Ball Badminton",
    "Kho-Kho",
    "Cricket",
  ],
  GIRLS: [
    "Volleyball",
    "Kabaddi",
    "Table Tennis (Doubles)",
    "Badminton (Doubles)",
    "Kho-Kho",
  ],
};

// Official IPSGM 2026-27 roster limits from the supplied guidelines (page 14).
// Relay entry forms specify four participants per relay (pages 16-18).
const staffTeamEvents = {
  MEN: ["Table Tennis - Doubles", "Badminton - Doubles", "Cricket"],
  WOMEN: ["Table Tennis - Doubles", "Badminton - Doubles"],
};
const staffTeamRosterRules = {
  "Table Tennis - Doubles": { playing: 2, substitutes: 0 },
  "Badminton - Doubles": { playing: 2, substitutes: 0 },
  "Cricket": { playing: 11, substitutes: 4 },
};
const teamRosterRules = {
  "Volleyball": { playing: 6, substitutes: 6 },
  "Kabaddi": { playing: 7, substitutes: 5 },
  "Ball Badminton": { playing: 5, substitutes: 5 },
  "Kho-Kho": { playing: 9, substitutes: 3 },
  "Table Tennis (Doubles)": { playing: 2, substitutes: 0 },
  "Badminton (Doubles)": { playing: 2, substitutes: 0 },
};

// Student event limits are shared across individual and team registrations.
const normalizePin = (value) => String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
async function getTeamEntriesForPin(pin) {
  const { data, error } = await supabase.from("team_registrations").select("reference, gender, event_name, playing_members, substitutes").eq("participation_type", "TEAM");
  if (error) throw error;
  const key = normalizePin(pin);
  return (data || []).filter((team) => [...(team.playing_members || []), ...(team.substitutes || [])].some((member) => normalizePin(member.pin_no) === key));
}

const pinBranchAliases = {
  CIV: ["C"],
  MEC: ["M"],
  AUT: ["A"],
  EEE: ["EE"],
  ECE: ["EC"],
  CME: ["CM", "CS"],
  CAI: ["CS"],
};

const csvCell = (v) => {
  const s = String(v ?? "");
  const safe = /^[=+\-@]/.test(s) ? "'" + s : s;
  return '"' + safe.replace(/"/g, '""') + '"';
};


const COLLEGE_SESSION_COOKIE = "ipsgm_college_session";
const COLLEGE_SESSION_TTL_SECONDS = 8 * 60 * 60;

async function auditCollegeEvent(req, account, eventType, outcome, details = {}) {
  const { error } = await supabase.from("security_audit_logs").insert({
    actor_type: "COLLEGE",
    actor_account_id: account?.id || null,
    college_id: account?.college_id || null,
    event_type: eventType,
    outcome,
    ip_address: req.ip || null,
    user_agent: String(req.get("user-agent") || "").slice(0, 1000) || null,
    details
  });
  if (error) throw error;
}

function readCollegeSession(req) {
  if (!sessionSecret || sessionSecret.length < 32) return null;
  const token = String(req.headers.cookie || "").split(";").map(v => v.trim())
    .find(v => v.startsWith(COLLEGE_SESSION_COOKIE + "="))?.slice(COLLEGE_SESSION_COOKIE.length + 1);
  if (!token) return null;
  const [encoded, signature, extra] = token.split(".");
  if (!encoded || !signature || extra) return null;
  const expected = crypto.createHmac("sha256", sessionSecret).update(encoded).digest("base64url");
  if (!safeEqual(signature, expected)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (!payload.id || !Number.isInteger(payload.exp) || payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}

function signCollegeSession(account) {
  const encoded = Buffer.from(JSON.stringify({
    id: account.id,
    version: account.session_version,
    exp: Math.floor(Date.now() / 1000) + COLLEGE_SESSION_TTL_SECONDS
  })).toString("base64url");
  const signature = crypto.createHmac("sha256", sessionSecret).update(encoded).digest("base64url");
  return encoded + "." + signature;
}

async function loadCollegeAccount(req) {
  const session = readCollegeSession(req);
  if (!session) return null;
  const { data, error } = await supabase.from("college_accounts")
    .select("id, college_id, username, institution_name, password_hash, must_change_credentials, is_active, session_version")
    .eq("id", session.id).maybeSingle();
  if (error) throw error;
  if (!data || !data.is_active || data.session_version !== session.version) return null;
  return data;
}

async function requireCollegeAuth(req, res, next) {
  try {
    const account = await loadCollegeAccount(req);
    if (!account) {
      res.clearCookie(COLLEGE_SESSION_COOKIE, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/" });
      return res.redirect("/college/login");
    }
    req.collegeAccount = account;
    res.set("Cache-Control", "no-store");
    if (account.must_change_credentials && req.path !== "/college/setup") return res.redirect("/college/setup");
    if (!account.must_change_credentials && req.path === "/college/setup") return res.redirect("/college/dashboard");
    return next();
  } catch (err) { next(err); }
}

function setCollegeSession(res, account) {
  res.cookie(COLLEGE_SESSION_COOKIE, signCollegeSession(account), {
    httpOnly: true, secure: process.env.NODE_ENV === "production",
    sameSite: "strict", path: "/", maxAge: COLLEGE_SESSION_TTL_SECONDS * 1000
  });
}

const collegeLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: "draft-8",
  legacyHeaders: false, message: "Too many login attempts. Try again in 15 minutes."
});

app.get("/college/login", (req, res) => {
  res.set("Cache-Control", "no-store");
  res.render("college-login", { error: null });
});

app.post("/college/login", collegeLoginLimiter, requireSameOrigin, async (req, res, next) => {
  try {
    const username = String(req.body.username || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const { data: account, error } = await supabase.from("college_accounts")
      .select("id, username, institution_name, password_hash, must_change_credentials, is_active, session_version")
      .eq("username", username).maybeSingle();
    if (error) throw error;
    const validHash = account?.password_hash || "scrypt$00000000000000000000000000000000$" + "0".repeat(128);
    const parts = validHash.split("$");
    let passwordValid = false;
    if (parts.length === 3 && parts[0] === "scrypt" &&
        /^[a-f0-9]{32,128}$/i.test(parts[1]) && /^[a-f0-9]{128}$/i.test(parts[2])) {
      const actual = crypto.scryptSync(password, parts[1], 64).toString("hex");
      passwordValid = safeEqual(actual, parts[2]);
    }
    if (!account || !account.is_active || !passwordValid) {
      await auditCollegeEvent(req, account, "LOGIN", "FAILURE");
      return res.status(401).render("college-login", { error: "Invalid username or password." });
    }
    await auditCollegeEvent(req, account, "LOGIN", "SUCCESS");
    await supabase.from("college_accounts").update({ last_login_at: new Date().toISOString() }).eq("id", account.id);
    setCollegeSession(res, account);
    return res.redirect(account.must_change_credentials ? "/college/setup" : "/college/dashboard");
  } catch (err) { next(err); }
});

app.get("/college/setup", requireCollegeAuth, (req, res) => {
  res.render("college-setup", { error: null, currentUsername: req.collegeAccount.username });
});

app.post("/college/setup", requireCollegeAuth, requireSameOrigin, async (req, res, next) => {
  try {
    const username = String(req.body.username || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const confirm = String(req.body.confirmPassword || "");
    if (!/^[A-Za-z0-9._-]{5,40}$/.test(username) || username === req.collegeAccount.username) {
      return res.status(400).render("college-setup", { error: "Choose a new username (5–40 letters, numbers, dots, underscores or hyphens).", currentUsername: req.collegeAccount.username });
    }
    if (password.length < 12 || password.length > 200 || !/[a-z]/.test(password) ||
        !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
      return res.status(400).render("college-setup", { error: "Password must be 12–200 characters and include uppercase, lowercase, number and symbol.", currentUsername: req.collegeAccount.username });
    }
    if (password !== confirm) {
      return res.status(400).render("college-setup", { error: "Passwords do not match.", currentUsername: req.collegeAccount.username });
    }
    const oldHashParts = String(req.collegeAccount.password_hash || "").split("$");
    if (oldHashParts.length === 3 && oldHashParts[0] === "scrypt") {
      const oldHash = crypto.scryptSync(password, oldHashParts[1], 64).toString("hex");
      if (safeEqual(oldHash, oldHashParts[2])) {
        return res.status(400).render("college-setup", { error: "Your new password must be different from the temporary password.", currentUsername: req.collegeAccount.username });
      }
    }
    const salt = crypto.randomBytes(32).toString("hex");
    const hash = crypto.scryptSync(password, salt, 64).toString("hex");
    const { data: updated, error } = await supabase.from("college_accounts")
      .update({ username, password_hash: "scrypt$" + salt + "$" + hash, must_change_credentials: false, session_version: req.collegeAccount.session_version + 1, credentials_changed_at: new Date().toISOString() })
      .eq("id", req.collegeAccount.id).eq("must_change_credentials", true)
      .select("id, college_id, username, institution_name, must_change_credentials, is_active, session_version").maybeSingle();
    if (error) {
      if (error.code === "23505") return res.status(409).render("college-setup", { error: "That username is already in use. Choose another.", currentUsername: req.collegeAccount.username });
      throw error;
    }
    if (!updated) return res.status(409).send("Account setup has already been completed. Sign in again.");
    await auditCollegeEvent(req, updated, "CREDENTIALS_CHANGED", "SUCCESS");
    setCollegeSession(res, updated);
    return res.redirect("/college/dashboard");
  } catch (err) { next(err); }
});

app.get("/college/dashboard", requireCollegeAuth, (req, res) => {
  res.set("Cache-Control", "no-store");
  return res.render("college-dashboard", {
    collegeName: req.collegeAccount.institution_name
  });
});

app.get("/participants", requireCollegeAuth, async (req, res, next) => {
 try {
  const collegeName=req.collegeAccount.institution_name;
  const [students,staff,teams]=await Promise.all([
   supabase.from("registrations").select("id, reference, full_name, date_of_birth, gender, mobile, institution_name, district, branch, pin_no, selected_events, body_weight_kg").eq("institution_name",collegeName).order("id",{ascending:false}),
   supabase.from("staff_registrations").select("id, reference, cfms_id, full_name, gender, designation, mobile, institution_name, district, selected_events").eq("institution_name",collegeName).order("id",{ascending:false}),
   supabase.from("team_registrations").select("id, reference, participation_type, team_name, event_name, gender, institution_name, district, playing_members, substitutes, captain").eq("institution_name",collegeName).order("id",{ascending:false})
  ]);
  for(const r of [students,staff,teams])if(r.error)throw r.error;
  res.set("Cache-Control","no-store");
  res.render("participants",{collegeName,students:students.data||[],staff:staff.data||[],teams:teams.data||[]});
 }catch(err){next(err);}
});
app.post("/participants/delete", requireCollegeAuth, requireSameOrigin, async (req,res,next)=>{
 try{
  const type=String(req.body.type||""),reference=String(req.body.reference||"").trim();
  const table=type==="team"?"team_registrations":type==="staff"?"staff_registrations":type==="student"?"registrations":null;
  if(!table||!reference||reference.length>80)return res.status(400).send("Invalid registration reference.");
  const {data,error}=await supabase.from(table).delete().eq("reference",reference).eq("institution_name",req.collegeAccount.institution_name).select("reference").maybeSingle();
  if(error)throw error;if(!data)return res.status(404).send("Registration not found in your college.");
  return res.redirect("/participants");
 }catch(err){next(err);}
});
app.get("/participants/export", requireCollegeAuth, async (req, res, next) => {
  try {
    const exportType = String(req.query.type || "students");
    const allowedExportTypes = new Set(["students", "staff", "student-teams", "staff-teams", "all"]);
    if (!allowedExportTypes.has(exportType)) {
      return res.status(400).send("Invalid export category.");
    }
    const requestedCollege = String(req.query.college || "").trim();
    const college = req.collegeAccount.institution_name;
    if (requestedCollege && requestedCollege !== college) {
      return res.status(403).send("You can export registrations only for your own college.");
    }
    const fmtDob = (d) =>
      /^\d{4}-\d{2}-\d{2}$/.test(d || "") ? d.split("-").reverse().join("-") : d || "";
    const fmtGender = (g) => (g === "BOYS" ? "BOY" : g === "GIRLS" ? "GIRL" : g);

    const buildSheetRows = (title, headers, rows, mapRow) => {
      const sheetRows = [
        { style: 1, cells: [title], mergeCols: headers.length, height: 26 },
        { style: 2, cells: headers, height: 22 },
      ];
      const feeIdx = headers.indexOf("Fee");
      let totalFee = 0;
      const pushRow = (r) => {
        const { cells, fee } = mapRow(r);
        totalFee += fee;
        sheetRows.push({ style: 0, cells });
        return fee;
      };
      if (college) {
        rows.forEach(pushRow);
        const totalRow = new Array(headers.length).fill("");
        totalRow[feeIdx - 1] = "Total Fee";
        totalRow[feeIdx] = totalFee;
        sheetRows.push({ style: 3, cells: totalRow, height: 20 });
      } else {
        const byCol = new Map();
        for (const r of rows) {
          const k = r.institution_name || "Unknown";
          if (!byCol.has(k)) byCol.set(k, []);
          byCol.get(k).push(r);
        }
        for (const colName of [...byCol.keys()].sort()) {
          let colTotal = 0;
          for (const r of byCol.get(colName)) colTotal += pushRow(r);
          const sub = new Array(headers.length).fill("");
          sub[feeIdx - 1] = "Total Fee (" + colName + ")";
          sub[feeIdx] = colTotal;
          sheetRows.push({ style: 3, cells: sub, height: 20 }, { cells: [] });
        }
        const grand = new Array(headers.length).fill("");
        grand[feeIdx - 1] = "Grand Total";
        grand[feeIdx] = totalFee;
        sheetRows.push({ style: 3, cells: grand, height: 22 });
      }
      return { sheetRows, totalFee };
    };

    const individualSpec = (isStaff) => ({
      title: `IPSGM 2026–27 · Individual ${isStaff ? "Staff" : "Student"} Registrations` + (college ? ` (${college})` : " (All Colleges)"),
      headers: isStaff
        ? ["CFMS ID", "Full Name", "Gender", "Designation", "Mobile", "College", "District", "Events", "Fee"]
        : ["PIN Number", "Full Name", "Date of Birth", "Gender", "Mobile", "College", "District", "Branch", "Body Weight (kg)", "Athletics", "Games", "Fee"],
      mapRow: (r) => {
        const list = r.selected_events || [];
        const fee = isStaff ? 500 : 400;
        const ath = list.filter((e) => e.startsWith("ATHLETICS|")).map((e) => e.slice(10)).join(", ");
        const gam = list.filter((e) => e.startsWith("GAMES|")).map((e) => e.slice(6)).join(", ");
        return {
          fee,
          cells: isStaff
            ? [r.cfms_id, r.full_name, fmtGender(r.gender), r.designation, r.mobile, r.institution_name, r.district, list.join(", "), fee]
            : [r.pin_no, r.full_name, fmtDob(r.date_of_birth), fmtGender(r.gender), r.mobile, r.institution_name, r.district, r.branch, r.body_weight_kg ?? "", ath, gam, fee],
        };
      },
    });

    const teamSpec = (isStaffTeams) => ({
      title: `IPSGM 2026–27 · ${isStaffTeams ? "Staff" : "Student"} Team Registrations` + (college ? ` (${college})` : " (All Colleges)"),
      headers: [
        "Reference", "Team Name", "Event", "Gender", "College", "District",
        "Captain Name", isStaffTeams ? "Captain CFMS ID" : "Captain PIN", "Captain Mobile",
        "Playing Players", "Substitutes", "Fee",
      ],
      mapRow: (r) => {
        const cap = r.captain || {};
        const fmtMember = (m) =>
          isStaffTeams
            ? `${m.full_name || ""} (${m.cfms_id || ""}, ${m.designation || ""}, ${m.mobile || ""})`
            : `${m.full_name || ""} (${m.pin_no || ""}, ${m.mobile || ""})`;
        const memberCount = (r.playing_members || []).length + (r.substitutes || []).length;
        const fee = memberCount * (isStaffTeams ? 500 : 400);
        return {
          fee,
          cells: [
            r.reference, r.team_name, r.event_name, r.gender, r.institution_name, r.district,
            cap.full_name || "", isStaffTeams ? (cap.cfms_id || "") : (cap.pin_no || ""), cap.mobile || "",
            (r.playing_members || []).map(fmtMember).join("; "),
            (r.substitutes || []).map(fmtMember).join("; "),
            fee,
          ],
        };
      },
    });

    const slug = college
      ? "-" + college.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 40)
      : "";
    const sendWorkbook = (filename, rows, sheetName) => {
      const buf = buildXlsx(rows, sheetName);
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      return res.send(buf);
    };

    if (exportType === "all") {
      const fetchTable = (table) => {
        const columns = table === "registrations"
          ? "id, reference, full_name, date_of_birth, gender, mobile, institution_name, district, branch, pin_no, selected_events, body_weight_kg"
          : table === "staff_registrations"
            ? "id, reference, cfms_id, full_name, gender, designation, mobile, institution_name, district, selected_events"
            : "id, reference, participation_type, team_name, event_name, gender, institution_name, district, playing_members, substitutes, captain";
        let q = supabase.from(table).select(columns).order("id", { ascending: false });
        q = q.eq("institution_name", college);
        return q;
      };
      const [
        { data: stuRows, error: e1 },
        { data: stfRows, error: e2 },
        { data: tmRows, error: e3 },
      ] = await Promise.all([
        fetchTable("registrations"),
        fetchTable("staff_registrations"),
        fetchTable("team_registrations"),
      ]);
      if (e1 || e2 || e3) throw e1 || e2 || e3;
      const stuTeams = (tmRows || []).filter((t) => t.participation_type !== "STAFF_TEAM");
      const stfTeams = (tmRows || []).filter((t) => t.participation_type === "STAFF_TEAM");
      const sp1 = individualSpec(false), sp2 = individualSpec(true), sp3 = teamSpec(false), sp4 = teamSpec(true);
      const s1 = buildSheetRows("Individual Student Registrations", sp1.headers, stuRows || [], sp1.mapRow);
      const s2 = buildSheetRows("Individual Staff Registrations", sp2.headers, stfRows || [], sp2.mapRow);
      const s3 = buildSheetRows("Student Team Registrations", sp3.headers, stuTeams, sp3.mapRow);
      const s4 = buildSheetRows("Staff Team Registrations", sp4.headers, stfTeams, sp4.mapRow);
      const totalCollegeFee = s1.totalFee + s2.totalFee + s3.totalFee + s4.totalFee;
      const allRows = [
        { style: 1, cells: ["IPSGM 2026–27 · All Registrations" + (college ? ` (${college})` : " (All Colleges)")], mergeCols: 12, height: 28 },
        { cells: [] },
        ...s1.sheetRows, { cells: [] },
        ...s2.sheetRows, { cells: [] },
        ...s3.sheetRows, { cells: [] },
        ...s4.sheetRows, { cells: [] },
        { style: 3, cells: ["Total College Fee" + (college ? ` (${college})` : ""), totalCollegeFee], height: 24 },
      ];
      return sendWorkbook(`ipsgm-all-registrations${slug}.xlsx`, allRows, "All Registrations");
    }

    const isTeamExport = exportType === "student-teams" || exportType === "staff-teams";
    if (isTeamExport) {
      const isStaffTeams = exportType === "staff-teams";
      let query = supabase
        .from("team_registrations")
        .select("id, reference, participation_type, team_name, event_name, gender, institution_name, district, playing_members, substitutes, captain")
        .eq("participation_type", isStaffTeams ? "STAFF_TEAM" : "TEAM")
        .order("id", { ascending: false });
      query = query.eq("institution_name", college);
      const { data, error } = await query;
      if (error) throw error;
      const spec = teamSpec(isStaffTeams);
      const { sheetRows } = buildSheetRows(spec.title, spec.headers, data || [], spec.mapRow);
      return sendWorkbook(`ipsgm-${exportType}${slug}.xlsx`, sheetRows, isStaffTeams ? "Staff Teams" : "Student Teams");
    }

    const isStaff = exportType === "staff";
    let query = supabase
      .from(isStaff ? "staff_registrations" : "registrations")
      .select(isStaff
        ? "id, reference, cfms_id, full_name, gender, designation, mobile, institution_name, district, selected_events"
        : "id, reference, full_name, date_of_birth, gender, mobile, institution_name, district, branch, pin_no, selected_events, body_weight_kg")
      .order("id", { ascending: false });
    if (college) query = query.eq("institution_name", college);
    const { data, error } = await query;
    if (error) throw error;
    const spec = individualSpec(isStaff);
    const { sheetRows } = buildSheetRows(spec.title, spec.headers, data || [], spec.mapRow);
    return sendWorkbook(`ipsgm-${isStaff ? "staff" : "students"}${slug}.xlsx`, sheetRows, isStaff ? "Staff" : "Students");
  } catch (err) {
    next(err);
  }
});

app.post("/college/logout", requireCollegeAuth, requireSameOrigin, async (req, res, next) => {
  try {
    const { error } = await supabase.from("college_accounts").update({ session_version: req.collegeAccount.session_version + 1 }).eq("id", req.collegeAccount.id);
    if (error) throw error;
    await auditCollegeEvent(req, req.collegeAccount, "LOGOUT", "SUCCESS");
    res.clearCookie(COLLEGE_SESSION_COOKIE, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/" });
    res.redirect("/college/login");
  } catch (err) { next(err); }
});

app.get("/favicon.ico", (req, res) => res.redirect(301, "/favicon.svg"));

app.use("/participants", (req, res) => res.status(404).send("Not found."));

app.get("/", (req, res) => {
  res.set("Cache-Control", "no-store");
  return res.render("home");
});
app.get("/terms", (req, res) => res.render("terms"));
app.get("/register-choice", requireCollegeAuth, (req, res) => {
  res.set("Cache-Control", "no-store");
  res.render("register-choice", { collegeName: req.collegeAccount.institution_name });
});

app.get("/register", requireCollegeAuth, async (req, res, next) => {
  try {
    res.set("Cache-Control", "no-store");
    let prefill = null;
    if (req.query.edit) {
      const { data, error } = await supabase
        .from("registrations")
        .select("*")
        .eq("reference", String(req.query.edit))
        .eq("institution_name", req.collegeAccount.institution_name)
        .maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).send("Student registration not found in your college.");
      prefill = { ...data, body_weight_kg: req.query.w || data.body_weight_kg || "" };
    }
    res.render("register", {
      error: null,
      athletics,
      games,
      competitionYear,
      prefill,
      collegeName: req.collegeAccount.institution_name,
    });
  } catch (err) {
    next(err);
  }
});

app.get("/team-register", requireCollegeAuth, async (req, res, next) => {
  try {
    res.set("Cache-Control", "no-store");
    let prefill = req.query.type === "staff" ? { participation_type: "STAFF_TEAM" } : null;
    if (req.query.edit) {
      const editRef = String(req.query.edit).trim();
      if (editRef.length > 80) return res.status(400).send("Invalid team reference.");
      const { data, error } = await supabase.from("team_registrations")
        .select("reference, participation_type, team_name, event_name, gender, institution_name, district, playing_members, substitutes")
        .eq("reference", editRef).eq("institution_name", req.collegeAccount.institution_name).maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).send("Team registration not found in your college.");
      const firstStudentPin = (data.playing_members || []).find(member => member.pin_no)?.pin_no || "";
      const pinMatch = String(firstStudentPin).match(/^\\d{2}(\\d{3})/);
      prefill = {
        reference: data.reference,
        participation_type: data.participation_type,
        team_name: data.team_name,
        event_name: data.event_name,
        gender: data.gender,
        institution_name: data.institution_name,
        college_code: pinMatch ? pinMatch[1] : "",
        district: data.district,
        members: data.playing_members || [],
        substitutes: data.substitutes || [],
      };
    }
    res.render("team-register", { error: null, teamEvents, teamRosterRules, staffTeamEvents, staffTeamRosterRules, prefill });
  } catch (err) {
    next(err);
  }
});

app.post("/team-register", requireCollegeAuth, requireSameOrigin, async (req, res, next) => {
  try {
    const b = req.body;
    const institutionName = req.collegeAccount.institution_name;
    const editRef = String(b.editReference || "").trim();
    let existingTeam = null;
    if (editRef) {
      if (editRef.length > 80) return res.status(400).send("Invalid team reference.");
      const { data, error } = await supabase.from("team_registrations")
        .select("reference, participation_type")
        .eq("reference", editRef).eq("institution_name", institutionName).maybeSingle();
      if (error) throw error;
      if (!data) return res.status(404).send("Team registration not found.");
      existingTeam = data;
    }
    const participationType = b.participationType === "STAFF_TEAM" ? "STAFF_TEAM" : "TEAM";
    if (existingTeam && existingTeam.participation_type !== participationType) {
      return res.status(400).send("A team registration cannot change its participation category.");
    }
    const gender = b.gender;
    const eventName = String(b.eventName || "").trim();
    const isStaffTeam = participationType === "STAFF_TEAM";
    const eventCatalog = isStaffTeam ? staffTeamEvents : teamEvents;
    const rosterCatalog = isStaffTeam ? staffTeamRosterRules : teamRosterRules;
    const readRoster = (prefix) => {
      const names = [].concat(b[prefix + "Name"] || []);
      const pins = [].concat(b[prefix + "Pin"] || []);
      const mobiles = [].concat(b[prefix + "Mobile"] || []);
      return names.map((name, i) => ({
        full_name: String(name || "").trim(),
        pin_no: String(pins[i] || "").trim().toUpperCase(),
        cfms_id: String([].concat(b[prefix + "Cfms"] || [])[i] || "").trim(),
        designation: String([].concat(b[prefix + "Designation"] || [])[i] || "").trim(),
        mobile: String(mobiles[i] || "").trim(),
      }));
    };
    const members = readRoster("member");
    const substitutes = readRoster("substitute");
    const reject = (message) =>
      res.status(400).render("team-register", {
        error: message,
        teamEvents,
        teamRosterRules,
        staffTeamEvents,
        staffTeamRosterRules,
        prefill: {
          reference: editRef || "",
          participation_type: participationType,
          team_name: b.teamName || "",
          event_name: eventName,
          gender,
          institution_name: institutionName,
          college_code: b.collegeCode || "",
          district: b.district || "",
          members,
          substitutes,
        },
      });

    const allowed = eventCatalog[gender];
    if (!b.teamName?.trim() || !allowed || !allowed.includes(eventName)) {
      return reject("Enter the team name, choose a gender and select a valid team event.");
    }
    if (!b.district?.trim()) {
      return reject("Enter the district.");
    }
    const rosterRule = rosterCatalog[eventName];
    if (!rosterRule || members.length !== rosterRule.playing || substitutes.length !== rosterRule.substitutes) {
      return reject("This event requires exactly " + (rosterRule?.playing ?? 0) + " playing player(s) and " + (rosterRule?.substitutes ?? 0) + " substitute(s).");
    }
    const seenPins = new Set();
    let teamCollegeCode = null;
    for (const [i, member] of [...members, ...substitutes].entries()) {
      if (!member.full_name || !/^[6-9][0-9]{9}$/.test(member.mobile)) {
        return reject("Member " + (i + 1) + ": enter a full name and valid 10-digit mobile number.");
      }
      if (isStaffTeam) {
        if (!/^\d{8}$/.test(member.cfms_id) || !member.designation) {
          return reject("Staff member " + (i + 1) + ": enter an 8-digit CFMS ID and designation.");
        }
        if (seenPins.has(member.cfms_id)) {
          return reject("A CFMS ID cannot appear more than once in the same staff team.");
        }
        seenPins.add(member.cfms_id);
        continue;
      }
      const pinMatch = member.pin_no.match(/^(\d{2})(\d{3})-?([A-Z]{1,3})-?(\d{3})$/);
      if (!pinMatch) {
        return reject("Member " + (i + 1) + ": enter a valid Polytechnic PIN number.");
      }
      const selectedCollegeCode = String(b.collegeCode || "").trim().toUpperCase();
      if (
        (selectedCollegeCode !== "OTHER" && !/^\d{3}$/.test(selectedCollegeCode)) ||
        (selectedCollegeCode !== "OTHER" && pinMatch[2] !== selectedCollegeCode)
      ) {
        return reject("The selected college must match the college code in every student PIN.");
      }
      const joiningYear = 2000 + Number(pinMatch[1]);
      if (competitionYear - joiningYear < 0 || competitionYear - joiningYear > 2) {
        return reject("Member " + (i + 1) + ": only students in their first three academic years are eligible.");
      }
      if (teamCollegeCode && teamCollegeCode !== pinMatch[2]) {
        return reject("All team members must have PIN numbers from the same Polytechnic college code.");
      }
      teamCollegeCode = pinMatch[2];
      if (seenPins.has(member.pin_no)) {
        return reject("A PIN number cannot appear more than once in the same team.");
      }
      seenPins.add(member.pin_no);
    }
    // Count individual selections and team memberships together for every student.
    if (!isStaffTeam) {
      const { data: individualRows, error: individualError } = await supabase.from("registrations").select("pin_no, gender, selected_events");
      if (individualError) throw individualError;
      const { data: existingTeams, error: teamsError } = await supabase.from("team_registrations").select("reference, gender, event_name, playing_members, substitutes").eq("participation_type", "TEAM");
      if (teamsError) throw teamsError;
      for (const member of [...members, ...substitutes]) {
        const key = normalizePin(member.pin_no);
        const individual = (individualRows || []).find((row) => normalizePin(row.pin_no) === key);
        const memberships = (existingTeams || []).filter((team) => team.reference !== editRef && [...(team.playing_members || []), ...(team.substitutes || [])].some((entry) => normalizePin(entry.pin_no) === key));
        const sportsCount = (individual?.selected_events || []).filter((event) => String(event).startsWith("ATHLETICS|")).length;
        const gamesCount = (individual?.selected_events || []).filter((event) => String(event).startsWith("GAMES|")).length + memberships.length;
        const sportsLimit = gender === "GIRLS" ? 2 : 3;
        if (sportsCount > sportsLimit || gamesCount + 1 > 2) return reject(member.full_name + " (" + member.pin_no + ") has reached the event limit. Combined individual + team limit: " + sportsLimit + " sports and 2 games.");
      }
    }

    if ((!isStaffTeam && b.regularStudent !== "on") || (isStaffTeam && b.staffEligibility !== "on") || b.termsAccepted !== "on") {
      return reject(isStaffTeam ? "Confirm that all listed members are eligible Department of Higher Education staff and accept the registration conditions." : "Confirm that all listed members are bonafide regular students and accept the registration conditions.");
    }

    const reference = editRef || ((isStaffTeam ? "TS-" : "TM-") + crypto.randomUUID().slice(0, 8).toUpperCase());
    const playingMembers = members.map((member, index) => ({
      ...member,
      role: index === 0 ? "CAPTAIN" : "PLAYER",
    }));
    const substituteMembers = substitutes.map((member) => ({
      ...member,
      role: "SUBSTITUTE",
    }));
    const captain = playingMembers[0];
    const teamPayload = {
      participation_type: participationType,
      team_name: b.teamName.trim(),
      event_name: eventName,
      gender,
      institution_name: req.collegeAccount.institution_name,
      district: b.district.trim(),
      playing_members: playingMembers,
      substitutes: substituteMembers,
      captain,
    };
    const { data: savedTeam, error } = editRef
      ? await supabase.from("team_registrations").update(teamPayload).eq("reference", editRef).eq("institution_name", institutionName).select("reference").maybeSingle()
      : await supabase.from("team_registrations").insert({ reference, ...teamPayload }).select("reference").maybeSingle();
    if (error) {
      if (error.code === "P0001") return reject(error.message);
      throw error;
    }
    if (!savedTeam) return res.status(404).send("Team registration not found.");

    res.render("success", {
      registration: {
        reference,
        stage: isStaffTeam ? "STAFF_TEAM" : "TEAM",
        feeAmountPaise: 0,
        status: editRef
          ? (isStaffTeam ? "Staff Team Registration Updated" : "Team Registration Updated")
          : (isStaffTeam ? "Staff Team Registration Submitted" : "Team Registration Submitted"),
        details: [
          ["Team Name", b.teamName.trim()],
          ["Event", eventName],
          ["Gender", gender],
          ["College / Institution", institutionName],
          ["District", b.district.trim()],
          ["Playing Players", members.map((m) => m.full_name + " (" + (isStaffTeam ? m.cfms_id : m.pin_no) + ")")],
          ["Substitutes", substitutes.map((m) => m.full_name + " (" + (isStaffTeam ? m.cfms_id : m.pin_no) + ")")],
        ],
      },
    });
  } catch (err) {
    next(err);
  }
});

app.get("/staff-register", requireCollegeAuth, async (req, res, next) => {
  try {
    res.set("Cache-Control", "no-store");
    let prefill = null;
    if (req.query.edit) {
      const { data, error } = await supabase
        .from("staff_registrations")
        .select("*")
        .eq("reference", String(req.query.edit))
        .eq("institution_name", req.collegeAccount.institution_name).maybeSingle();
      if (error) throw error;
      prefill = data;
    }
    res.render("staff-register", { error: null, staffGames, prefill });
  } catch (err) {
    next(err);
  }
});

app.post("/staff-register", requireCollegeAuth, requireSameOrigin, async (req, res, next) => {
  try {
    const b = req.body;
    const events = [].concat(b.selectedEvents || []);
    const gender = b.gender;
    const editRef = (b.editReference || "").trim();
    const institutionName = req.collegeAccount.institution_name;
    if (editRef) {
      const { data: ownedRecord, error: ownershipError } = await supabase.from("staff_registrations")
        .select("reference").eq("reference", editRef).eq("institution_name", institutionName).maybeSingle();
      if (ownershipError) throw ownershipError;
      if (!ownedRecord) return res.status(404).send("Staff registration not found in your college.");
    }
    const reject = (reason) =>
      res
        .status(400)
        .render("staff-register", { error: reason, staffGames, prefill: null });

    const allowed = staffGames[gender];
    if (!/^[0-9]{8}$/.test(b.cfmsId || "")) {
      return reject("Enter your 8-digit CFMS ID.");
    }
    if (
      !b.fullName?.trim() ||
      !allowed ||
      !events.length ||
      events.some((e) => !allowed.includes(e))
    ) {
      return reject("Complete all required fields and select valid staff events.");
    }
    if (!b.designation?.trim() || !b.institutionName?.trim() || !b.district?.trim()) {
      return reject("Enter your designation, college/institution and district.");
    }
    if (!/^[6-9][0-9]{9}$/.test(b.mobile || "")) {
      return reject("Enter a valid 10-digit mobile number.");
    }
    if (b.eligibilityConfirmed !== "on") {
      return reject(
        "Confirm that you belong to an eligible Department of Higher Education staff category."
      );
    }

    const fee = 50000;
    const reference =
      editRef || "ST-" + crypto.randomUUID().slice(0, 8).toUpperCase();

    let lookup = supabase
      .from("staff_registrations")
      .select("id")
      .eq("cfms_id", b.cfmsId);
    if (editRef) lookup = lookup.neq("reference", editRef);
    const { data: existing, error: lookupError } = await lookup.maybeSingle();
    if (lookupError) throw lookupError;
    if (existing) {
      return reject(
        "This CFMS ID has already been registered. Contact the organising college if you need to correct your entry."
      );
    }

    const payload = {
      cfms_id: b.cfmsId,
      full_name: b.fullName.trim(),
      gender,
      designation: b.designation.trim(),
      mobile: b.mobile,
      institution_name: req.collegeAccount.institution_name,
      district: b.district.trim(),
      selected_events: events,
      eligibility_confirmed: true,
    };

    const { error: insertError } = editRef
      ? await supabase
          .from("staff_registrations")
          .update(payload)
          .eq("reference", editRef).eq("institution_name", institutionName)
      : await supabase
          .from("staff_registrations")
          .insert({ reference, ...payload });

    if (insertError) {
      if (
        insertError.code === "23505" &&
        insertError.message?.includes("staff_registrations_cfms_id_key")
      ) {
        return reject("This CFMS ID has already been registered.");
      }
      throw insertError;
    }

    res.render("success", {
      registration: {
        reference,
        stage: "STAFF",
        feeAmountPaise: fee,
        status: editRef ? "Updated & Submitted" : "Eligible & Submitted",
        details: [
          ["CFMS ID", b.cfmsId],
          ["Full Name", b.fullName.trim()],
          ["Gender", gender],
          ["Designation", b.designation.trim()],
          ["Mobile", b.mobile],
          ["College / Institution", b.institutionName.trim()],
          ["District", b.district.trim()],
          ["Selected Events", events],
        ],
      },
    });
  } catch (err) {
    next(err);
  }
});

app.post("/register", requireCollegeAuth, requireSameOrigin, async (req, res, next) => {
  try {
    const b = req.body;
    const rawEvents = [].concat(b.selectedEvents || []);
    const gender = b.gender;
    const pin = (b.pinNo || "").trim().toUpperCase();
    const editRef = (b.editReference || "").trim();
    const institutionName = req.collegeAccount.institution_name;
    if (editRef) {
      const { data: ownedRecord, error: ownershipError } = await supabase.from("registrations")
        .select("reference").eq("reference", editRef).eq("institution_name", institutionName).maybeSingle();
      if (ownershipError) throw ownershipError;
      if (!ownedRecord) return res.status(404).send("Student registration not found in your college.");
    }

    const events = rawEvents.map((v) => {
      const i = v.indexOf("|");
      return i < 0
        ? { category: "", name: v }
        : { category: v.slice(0, i), name: v.slice(i + 1) };
    });
    const categories = [...new Set(events.map((e) => e.category))];

    const reject = (reason) =>
      res.status(400).render("register", {
        error: reason,
        athletics,
        games,
        competitionYear,
        collegeName: institutionName,
        prefill: {
          reference: editRef,
          full_name: b.fullName || "",
          date_of_birth: b.dateOfBirth || "",
          gender: gender || "",
          mobile: b.mobile || "",
          institution_name: req.collegeAccount.institution_name,
          district: b.district || "",
          branch: b.branch || "",
          pin_no: pin,
          body_weight_kg: b.bodyWeightKg || "",
          selected_events: rawEvents,
        },
      });

    const validEvent = (e) =>
      e.category === "ATHLETICS"
        ? athletics[gender]?.includes(e.name)
        : e.category === "GAMES"
          ? games[gender]?.includes(e.name)
          : false;

    if (!editRef && new Date() > new Date("2026-12-23T17:00:00+05:30")) {
      return reject(
        "Regional level registration closed on 23 December 2026 at 5:00 PM."
      );
    }
    if (
      !b.fullName?.trim() ||
      !b.dateOfBirth ||
      !["BOYS", "GIRLS"].includes(gender) ||
      !events.length ||
      events.some((e) => !validEvent(e))
    ) {
      return reject(
        "Complete all required fields and select valid Athletics/Games events."
      );
    }
    if (!/^[6-9][0-9]{9}$/.test(b.mobile || "")) {
      return reject("Enter a valid 10-digit mobile number.");
    }
    if (
      !b.district?.trim() ||
      !b.branch?.trim() ||
      !b.collegeCode?.trim() ||
      !b.branchCode?.trim()
    ) {
      return reject("Select your College and branch from the searchable lists.");
    }

    const pinMatch = pin.match(/^(\d{2})(\d{3})-?([A-Z]{1,3})-?(\d{3})$/);
    if (!pinMatch) {
      return reject("Enter a valid PIN number (e.g. 26010CS001 or 24010-CM-009).");
    }

    const branchMatch =
      b.branchCode === "OTHER" ||
      pinMatch[3] === b.branchCode ||
      (pinBranchAliases[b.branchCode] || []).includes(pinMatch[3]);
    if (!branchMatch) {
      return reject(
        "The selected College and branch must match the college and branch codes in your PIN number."
      );
    }

    const joiningYear = 2000 + Number(pinMatch[1]);
    const yearsSinceJoining = competitionYear - joiningYear;
    if (yearsSinceJoining < 0 || yearsSinceJoining > 2) {
      return reject(
        "Not eligible: your PIN indicates that you joined in " +
          joiningYear +
          ". Students can participate only during their first three academic years."
      );
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.dateOfBirth)) {
      return reject("Enter a valid date of birth.");
    }
    if (
      new Date(b.dateOfBirth + "T00:00:00Z") <= new Date("2005-06-01T00:00:00Z")
    ) {
      return reject(
        "Not eligible: participants must be under 21 years of age as of 1 June 2026."
      );
    }

    const hasKabaddi = events.some(
      (e) => e.category === "GAMES" && e.name === "Kabaddi"
    );
    if (
      !b.bodyWeightKg ||
      !/^\d{1,3}(\.\d{1,2})?$/.test(b.bodyWeightKg) ||
      Number(b.bodyWeightKg) <= 0 ||
      Number(b.bodyWeightKg) > 200
    ) {
      return reject("Enter a valid body weight in kg.");
    }
    if (hasKabaddi && Number(b.bodyWeightKg) > 80) {
      return reject("For Kabaddi, the maximum permitted weight is 80 kg.");
    }
    if (b.regularStudent !== "on") {
      return reject(
        "Registration is only for bonafide regular students of recognised Andhra Pradesh Polytechnics."
      );
    }

    const athEvents = events.filter((e) => e.category === "ATHLETICS");
    const athLimit = gender === "GIRLS" ? 2 : 3;
    const gamesCount = events.filter((e) => e.category === "GAMES").length;
    if (
      (!athEvents.length && !gamesCount) ||
      athEvents.length > athLimit ||
      gamesCount > 2
    ) {
      return reject(
        gender === "GIRLS"
          ? "Select at least 1 Athletics event or 1 Game (Girls max: 2 Athletics, 2 Games)."
          : "Select at least 1 Athletics event or 1 Game (Boys max: 3 Athletics, 2 Games)."
      );
    }
    // Team-game entries also consume the participant's shared Games allowance.
    const teamEntries = await getTeamEntriesForPin(pin);
    if (gamesCount + teamEntries.length > 2) return reject("Your individual and team registrations together may include at most 2 Games. You already have " + teamEntries.length + " team game(s) registered.");
    if (b.termsAccepted !== "on") {
      return reject("Accept the terms and conditions to continue.");
    }

    const fee = 40000;
    const reference =
      editRef || "AP-" + crypto.randomUUID().slice(0, 8).toUpperCase();

    const canonicalPin = `${pinMatch[1]}${pinMatch[2]}-${pinMatch[3]}-${pinMatch[4]}`;
    const compactPin = `${pinMatch[1]}${pinMatch[2]}${pinMatch[3]}${pinMatch[4]}`;
    let lookup = supabase
      .from("registrations")
      .select("id")
      .in("pin_no", [canonicalPin, compactPin])
      .limit(1);
    if (editRef) lookup = lookup.neq("reference", editRef);
    const { data: existingRows, error: lookupError } = await lookup;
    if (lookupError) throw lookupError;
    if (existingRows?.length) {
      return reject("This PIN number is already registered for the Regional meet.");
    }

    const payload = {
      full_name: b.fullName.trim(),
      date_of_birth: b.dateOfBirth,
      gender,
      mobile: b.mobile,
      institution_name: req.collegeAccount.institution_name,
      district: b.district.trim(),
      branch: b.branch.trim(),
      pin_no: pin,
      sports_categories: categories,
      selected_events: events.map((e) => e.category + "|" + e.name),
      body_weight_kg: Number(b.bodyWeightKg),
    };

    const { error: insertError } = editRef
      ? await supabase
          .from("registrations")
          .update(payload)
          .eq("reference", editRef).eq("institution_name", institutionName)
      : await supabase.from("registrations").insert({ reference, ...payload });

    if (insertError) {
      if (insertError.code === "P0001") return reject(insertError.message);
      if (
        insertError.code === "23505" &&
        (insertError.message?.includes("registrations_pin_unique") ||
          insertError.message?.includes("registrations_pin_stage_unique"))
      ) {
        return reject(
          "This PIN number is already registered for the Regional meet."
        );
      }
      throw insertError;
    }

    const dob = new Date(b.dateOfBirth + "T00:00:00Z");
    const refDate = new Date("2026-06-01T00:00:00Z");
    let age = refDate.getUTCFullYear() - dob.getUTCFullYear();
    if (
      refDate.getUTCMonth() < dob.getUTCMonth() ||
      (refDate.getUTCMonth() === dob.getUTCMonth() &&
        refDate.getUTCDate() < dob.getUTCDate())
    ) {
      age--;
    }

    const details = [
      ["Full Name", b.fullName.trim()],
      ["PIN Number", pin],
      ["Date of Birth", b.dateOfBirth],
      ["Age", age + " years"],
      ["Gender", gender],
      ["Mobile", b.mobile],
      ["College", b.institutionName.trim()],
      ["District", b.district.trim()],
      ["Branch", b.branch.trim()],
      ["Body Weight (kg)", b.bodyWeightKg],
      ["Selected Events", events.map((e) => e.category + ": " + e.name)],
    ];

    res.render("success", {
      registration: {
        reference,
        stage: "REGIONAL",
        feeAmountPaise: fee,
        bodyWeightKg: b.bodyWeightKg,
        status: editRef ? "Updated & Submitted" : "Eligible & Submitted",
        details,
      },
    });
  } catch (err) {
    next(err);
  }
});

app.use((err, req, res, next) => {
  console.error(err);
  res
    .status(500)
    .send(
      "Registration could not be saved. Check the database connection and try again."
    );
});

module.exports = app;

if (require.main === module) {
  app.listen(process.env.PORT || 3000, () =>
    console.log("IPSGM Regional registration running")
  );
}
