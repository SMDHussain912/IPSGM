require("dotenv").config();

const express = require("express");
const path = require("node:path");
const crypto = require("node:crypto");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const morgan = require("morgan");
const supabase = require("./db");
const { buildXlsx } = require("./xlsx");
const allowedColleges = require("./allowed-colleges.json");
const collegeByCode = new Map(allowedColleges.map((college) => [college.code, college]));
const sessionCookieName = "ipsgm_college_session";
const collegeSessionTableReady = supabase.query(`CREATE TABLE IF NOT EXISTS ipsgm_college_sessions (college_code VARCHAR(3) PRIMARY KEY, token_hash CHAR(64) NOT NULL, expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);

const competitionYear = Number(process.env.IPSGM_YEAR || 2026);
const app = express();

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be configured.");
}


app.set("trust proxy", 1);
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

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
};

const games = {
  BOYS: [
    "Chess",
    "Table Tennis (Singles)",
    "Badminton (Singles)",
  ],
};

const staffGames = {
  MEN: [
    "Table Tennis - Singles",
    "Badminton - Singles",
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
};

// Official IPSGM 2026-27 roster limits from the supplied guidelines (page 14).
// Relay entry forms specify four participants per relay (pages 16-18).
const staffTeamEvents = {
  MEN: ["Table Tennis - Doubles", "Badminton - Doubles", "Cricket"],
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
  "Cricket": { playing: 11, substitutes: 4 },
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


function readCookie(req, name) {
  const item = String(req.headers.cookie || "").split(";").map((part) => part.trim()).find((part) => part.startsWith(name + "="));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : "";
}
function pinCollegeCode(pin) {
  const match = String(pin || "").toUpperCase().match(/^\d{2}(\d{3})-?[A-Z]{1,3}-?\d{3}$/);
  return match ? match[1] : "";
}
function teamCollegeCode(team) {
  const members = [...(team.playing_members || []), ...(team.substitutes || [])];
  if (!members.length) return "";
  const codes = members.map((member) => pinCollegeCode(member.pin_no));
  return codes.every((code) => code && code === codes[0]) ? codes[0] : "";
}
function recordBelongsToCollege(row, type, code, collegeName) {
  if (type === "team") return teamCollegeCode(row) === code;
  if (type === "student") return pinCollegeCode(row.pin_no) === code;
  return String(row.institution_name || "").trim() === collegeName;
}
app.use(async (req, res, next) => {
  const protectedPath = req.path === "/participants" || req.path === "/participants/delete" ||
    req.path === "/participants/export" || req.path === "/register" || req.path === "/team-register";
  const choicePath = req.path === "/register-choice" || req.path === "/register-choice/type" ||
    req.path === "/register-choice/category";
  if (!protectedPath && !choicePath) return next();
  try {
    await collegeSessionTableReady;
    const token = readCookie(req, sessionCookieName);
    if (!/^[a-f0-9]{64}$/i.test(token)) {
      if (protectedPath) {
        res.clearCookie(sessionCookieName, { path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production" });
        return res.redirect(302, req.path.startsWith("/participants") ? "/register-choice?next=participants" : "/register-choice");
      }
      return next();
    }
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const result = await supabase.query("SELECT college_code, expires_at FROM ipsgm_college_sessions WHERE token_hash = $1 AND expires_at > NOW() LIMIT 1", [tokenHash]);
    const session = result.rows[0];
    if (!session || !collegeByCode.has(session.college_code)) {
      res.clearCookie(sessionCookieName, { path: "/", sameSite: "lax", secure: process.env.NODE_ENV === "production" });
      if (protectedPath) return res.redirect(302, req.path.startsWith("/participants") ? "/register-choice?next=participants" : "/register-choice");
      return next();
    }
    req.collegeSession = { ...collegeByCode.get(session.college_code), expiresAt: session.expires_at };
    res.locals.collegeSession = req.collegeSession;
    return next();
  } catch (error) { next(error); }
});
app.post("/college-session/start", async (req, res, next) => {
  try {
    await collegeSessionTableReady;
    const code = String(req.body.collegeCode || "").trim();
    const college = collegeByCode.get(code);
    if (!college) return res.status(400).json({ error: "Select one of the 25 approved Polytechnics." });
    let token = readCookie(req, sessionCookieName);
    if (/^[a-f0-9]{64}$/i.test(token)) {
      const currentHash = crypto.createHash("sha256").update(token).digest("hex");
      const current = await supabase.query("SELECT college_code FROM ipsgm_college_sessions WHERE token_hash = $1 AND expires_at > NOW() LIMIT 1", [currentHash]);
      if (current.rows[0] && current.rows[0].college_code !== code) {
        await supabase.query("DELETE FROM ipsgm_college_sessions WHERE token_hash = $1", [currentHash]);
        token = "";
      }
    } else {
      token = "";
    }
    if (!token) token = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const claim = await supabase.query(
      "INSERT INTO ipsgm_college_sessions (college_code, token_hash, expires_at) VALUES ($1, $2, NOW() + INTERVAL '1 hour') ON CONFLICT (college_code) DO UPDATE SET token_hash = EXCLUDED.token_hash, expires_at = EXCLUDED.expires_at, created_at = NOW() WHERE ipsgm_college_sessions.expires_at <= NOW() OR ipsgm_college_sessions.token_hash = EXCLUDED.token_hash RETURNING expires_at",
      [code, tokenHash]
    );
    if (!claim.rows.length) return res.status(409).json({ error: "This Polytechnic already has an active one-hour session in another browser. Try again after it expires." });
    res.cookie(sessionCookieName, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 60 * 60 * 1000 });
    res.set("Cache-Control", "no-store");
    return res.json({ ok: true, college: college.name, code, expiresAt: claim.rows[0].expires_at });
  } catch (error) {
    console.error("College session start failed:", error);
    res.set("Cache-Control", "no-store");
    return res.status(500).json({ error: "Could not start the one-hour session. The server could not save the session. Please try again; if it continues, contact the IPSGM administrator." });
  }
});

app.get("/favicon.ico", (req, res) => res.redirect(301, "/favicon.svg"));

app.get("/college-viewer", (req, res) => res.redirect("/participants"));

app.get("/participants", async (req, res, next) => {
  try {
    const [
      { data: students, error: e1 },
      { data: staff, error: e2 },
      { data: teams, error: e3 },
    ] = await Promise.all([
      supabase.from("registrations").select("*").order("id", { ascending: false }),
      supabase.from("staff_registrations").select("*").eq("institution_name", req.collegeSession.name).order("id", { ascending: false }),
      supabase.from("team_registrations").select("*").order("id", { ascending: false }),
    ]);
    if (e1) throw e1;
    if (e2) throw e2;
    if (e3) throw e3;
    res.set("Cache-Control", "no-store");
    res.render("participants", {
      students: (students || []).filter((row) => recordBelongsToCollege(row, "student", req.collegeSession.code, req.collegeSession.name)),
      staff: (staff || []).filter((row) => recordBelongsToCollege(row, "staff", req.collegeSession.code, req.collegeSession.name)),
      teams: (teams || []).filter((row) => recordBelongsToCollege(row, "team", req.collegeSession.code, req.collegeSession.name)),
      collegeSession: req.collegeSession,
    });
  } catch (err) {
    next(err);
  }
});

app.post("/participants/delete", async (req, res, next) => {
  try {
    const { type, reference } = req.body;
    const safeType = type === "team" ? "team" : type === "staff" ? "staff" : "student";
    const table = safeType === "team" ? "team_registrations" : safeType === "staff" ? "staff_registrations" : "registrations";
    if (reference) {
      const { data: row, error: readError } = await supabase.from(table).select("*").eq("reference", String(reference)).maybeSingle();
      if (readError) throw readError;
      if (!row || !recordBelongsToCollege(row, safeType, req.collegeSession.code, req.collegeSession.name)) return res.status(403).send("You can only remove registrations belonging to your active Polytechnic session.");
      const { error } = await supabase.from(table).delete().eq("reference", String(reference));
      if (error) throw error;
    }
    res.redirect("/participants");
  } catch (err) {
    next(err);
  }
});

app.get("/participants/export", async (req, res, next) => {
  try {
    const exportType = String(req.query.type || "students");
    const college = req.collegeSession.name;
    const fmtGender = (g) => (g === "BOYS" ? "BOY" : g);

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
        ? ["CFMS ID", "Full Name", "Gender", "Designation", "College", "District", "Events", "Fee"]
        : ["PIN Number", "Full Name", "Gender", "College", "Branch", "Academic Year", "Body Weight (kg)", "Athletics", "Games", "Fee"],
      mapRow: (r) => {
        const list = r.selected_events || [];
        const fee = isStaff ? 500 : 400;
        const ath = list.filter((e) => e.startsWith("ATHLETICS|")).map((e) => e.slice(10)).join(", ");
        const gam = list.filter((e) => e.startsWith("GAMES|")).map((e) => e.slice(6)).join(", ");
        return {
          fee,
          cells: isStaff
            ? [r.cfms_id, r.full_name, fmtGender(r.gender), r.designation, r.institution_name, r.district, list.join(", "), fee]
            : [r.pin_no, r.full_name, fmtGender(r.gender), r.institution_name, r.branch, r.academic_year ?? "", r.body_weight_kg ?? "", ath, gam, fee],
        };
      },
    });

    const teamSpec = (isStaffTeams) => ({
      title: `IPSGM 2026–27 · ${isStaffTeams ? "Staff" : "Student"} Team Registrations` + (college ? ` (${college})` : " (All Colleges)"),
      headers: [
        "Reference", "Team Name", "Event", "Gender", "College",
        "Captain Name", isStaffTeams ? "Captain CFMS ID" : "Captain PIN",
        "Playing Players", "Substitutes", "Fee",
      ],
      mapRow: (r) => {
        const cap = r.captain || {};
        const fmtMember = (m) =>
          isStaffTeams
            ? `${m.full_name || ""} (${m.cfms_id || ""}, ${m.designation || ""})`
            : `${m.full_name || ""} (${m.pin_no || ""})`;
        const memberCount = (r.playing_members || []).length + (r.substitutes || []).length;
        const fee = memberCount * (isStaffTeams ? 500 : 400);
        return {
          fee,
          cells: [
            r.reference, r.team_name, r.event_name, r.gender, r.institution_name,
            cap.full_name || "", isStaffTeams ? (cap.cfms_id || "") : (cap.pin_no || ""),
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
      const fetchTable = (table) => supabase.from(table).select("*").order("id", { ascending: false });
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
      const collegeStudents = (stuRows || []).filter((row) => recordBelongsToCollege(row, "student", req.collegeSession.code, college));
      const collegeStaff = (stfRows || []).filter((row) => recordBelongsToCollege(row, "staff", req.collegeSession.code, college));
      const collegeTeams = (tmRows || []).filter((row) => recordBelongsToCollege(row, "team", req.collegeSession.code, college));
      const stuTeams = collegeTeams.filter((t) => t.participation_type !== "STAFF_TEAM");
      const stfTeams = collegeTeams.filter((t) => t.participation_type === "STAFF_TEAM");
      const sp1 = individualSpec(false), sp2 = individualSpec(true), sp3 = teamSpec(false), sp4 = teamSpec(true);
      const s1 = buildSheetRows("Individual Student Registrations", sp1.headers, collegeStudents, sp1.mapRow);
      const s2 = buildSheetRows("Individual Staff Registrations", sp2.headers, collegeStaff, sp2.mapRow);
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
        .select("*")
        .eq("participation_type", isStaffTeams ? "STAFF_TEAM" : "TEAM")
        .order("id", { ascending: false });
      const { data, error } = await query;
      if (error) throw error;
      const rows = (data || []).filter((row) => recordBelongsToCollege(row, "team", req.collegeSession.code, college));
      const spec = teamSpec(isStaffTeams);
      const { sheetRows } = buildSheetRows(spec.title, spec.headers, rows, spec.mapRow);
      return sendWorkbook(`ipsgm-${exportType}${slug}.xlsx`, sheetRows, isStaffTeams ? "Staff Teams" : "Student Teams");
    }

    const isStaff = exportType === "staff";
    let query = supabase
      .from(isStaff ? "staff_registrations" : "registrations")
      .select("*")
      .order("id", { ascending: false });
    const { data, error } = await query;
    if (error) throw error;
    const rows = (data || []).filter((row) => recordBelongsToCollege(row, isStaff ? "staff" : "student", req.collegeSession.code, college));
    const spec = individualSpec(isStaff);
    const { sheetRows } = buildSheetRows(spec.title, spec.headers, rows, spec.mapRow);
    return sendWorkbook(`ipsgm-${isStaff ? "staff" : "students"}${slug}.xlsx`, sheetRows, isStaff ? "Staff" : "Students");
  } catch (err) {
    next(err);
  }
});

app.get("/", (req, res) =>
  res.render("home", { college: "Andhra Polytechnic, Kakinada" })
);
app.get("/terms", (req, res) => res.render("terms"));
app.get("/register-choice", (req, res) => {
  res.set("Cache-Control", "no-store");
  res.render("register-choice", { step: "college" });
});
app.get("/register-choice/type", (req, res) => {
  res.set("Cache-Control", "no-store");
  res.render("register-choice", { step: "type" });
});
app.get("/register-choice/category", (req, res) => {
  res.set("Cache-Control", "no-store");
  res.render("register-choice", { step: "category" });
});

app.get("/register", async (req, res, next) => {
  try {
    res.set("Cache-Control", "no-store");
    let prefill = null;
    if (req.query.edit) {
      const { data, error } = await supabase
        .from("registrations")
        .select("*")
        .eq("reference", String(req.query.edit).trim())
        .maybeSingle();
      if (error) throw error;
      if (data && pinCollegeCode(data.pin_no) !== req.collegeSession.code) return res.status(403).send("This registration does not belong to your active Polytechnic session.");
      prefill = data
        ? { ...data, body_weight_kg: req.query.w || data.body_weight_kg || "" }
        : null;
    }
    res.render("register", {
      error: null,
      athletics,
      games,
      competitionYear,
      prefill,
    });
  } catch (err) {
    next(err);
  }
});

app.get("/team-register", async (req, res, next) => {
  try {
    res.set("Cache-Control", "no-store");
    if (req.query.type === "staff") return res.redirect(302, "/register-choice");
    let prefill = null;
    if (req.query.edit) {
      const { data, error } = await supabase
        .from("team_registrations")
        .select("*")
        .eq("reference", String(req.query.edit).trim())
        .maybeSingle();
      if (error) throw error;
      if (data && teamCollegeCode(data) !== req.collegeSession.code) return res.status(403).send("This team does not belong to your active Polytechnic session.");
      if (data) {
        prefill = {
          reference: data.reference,
          participation_type: data.participation_type,
          team_name: data.team_name,
          event_name: data.event_name,
          gender: data.gender,
          institution_name: data.institution_name,
          district: data.district,
          members: data.playing_members || [],
          substitutes: data.substitutes || [],
        };
      }
    }
    res.render("team-register", { error: null, teamEvents, teamRosterRules, staffTeamEvents, staffTeamRosterRules, prefill });
  } catch (err) {
    next(err);
  }
});

app.post("/team-register", async (req, res, next) => {
  try {
    const b = req.body;
    const editRef = String(b.editReference || "").trim();
    if (b.participationType && b.participationType !== "TEAM") {
      return res.status(400).send("Staff registration is not available on this portal.");
    }
    const participationType = "TEAM";
    const gender = "BOYS";
    const eventName = String(b.eventName || "").trim();
    const isStaffTeam = false;
    if (b.gender !== "BOYS") {
      return res.status(400).send("Only Boys student teams can register.");
    }
    const eventCatalog = teamEvents;
    const rosterCatalog = teamRosterRules;
    const readRoster = (prefix) => {
      const names = [].concat(b[prefix + "Name"] || []);
      const pins = [].concat(b[prefix + "Pin"] || []);
      const values = (field) => [].concat(b[prefix + field] || []);
      return names.map((name, i) => ({
        full_name: String(name || "").trim(),
        pin_no: String(pins[i] || "").trim().toUpperCase(),
        date_of_birth: String(values("Dob")[i] || "").trim(),
        mobile: String(values("Mobile")[i] || "").trim(),
        branch: String(values("Branch")[i] || "").trim().toUpperCase(),
        academic_year: String(values("Year")[i] || "").trim(),
      }));
    };
    const members = readRoster("member");
    const substitutes = readRoster("substitute");
    const reject = (message) =>
      res.status(400).render("team-register", {
        error: message,
        teamEvents,
        teamRosterRules,
        prefill: {
          reference: editRef,
          participation_type: participationType,
          team_name: b.teamName || "",
          event_name: eventName,
          gender,
          institution_name: b.institutionName || "",
          college_code: b.collegeCode || "",
          members,
          substitutes,
        },
      });

    const allowed = eventCatalog[gender];
    if (!b.teamName?.trim() || !allowed || !allowed.includes(eventName)) {
      return reject("Enter the team name, choose a gender and select a valid team event.");
    }
    if (!b.institutionName?.trim() || b.collegeCode !== req.collegeSession.code) {
      return reject("The selected Polytechnic does not match your active one-hour session.");
    }
    if (editRef) {
      const { data: existing, error: existingError } = await supabase.from("team_registrations").select("*").eq("reference", editRef).maybeSingle();
      if (existingError) throw existingError;
      if (!existing || teamCollegeCode(existing) !== req.collegeSession.code) return res.status(403).send("This team does not belong to your active Polytechnic session.");
    }
    const rosterRule = rosterCatalog[eventName];
    if (!rosterRule || members.length !== rosterRule.playing || substitutes.length !== rosterRule.substitutes) {
      return reject("This event requires exactly " + (rosterRule?.playing ?? 0) + " playing player(s) and " + (rosterRule?.substitutes ?? 0) + " substitute(s).");
    }
    const seenPins = new Set();
    let teamCollegeCode = null;
    for (const [i, member] of [...members, ...substitutes].entries()) {
      if (!member.full_name) {
        return reject("Member " + (i + 1) + ": enter a full name.");
      }
      const dobMatch = member.date_of_birth.match(/^\\d{4}-\\d{2}-\\d{2}$/);
      const dobDate = dobMatch ? new Date(member.date_of_birth + "T00:00:00Z") : null;
      const dobCutoff = new Date("2026-12-28T00:00:00Z");
      const minDob = new Date(dobCutoff);
      minDob.setUTCFullYear(minDob.getUTCFullYear() - 21);
      if (!dobDate || Number.isNaN(dobDate.getTime()) || dobDate.toISOString().slice(0,10) !== member.date_of_birth || dobDate <= minDob) {
        return reject("Member " + (i + 1) + ": date of birth must show an age below 21 on 28 December 2026.");
      }
      if (!/^[0-9]{10}$/.test(member.mobile)) {
        return reject("Member " + (i + 1) + ": enter a valid 10-digit mobile number.");
      }
      if (!["CIV","MEC","AUT","EEE","ECE","CME","CAI"].includes(member.branch)) {
        return reject("Member " + (i + 1) + ": enter a valid diploma branch code (CIV, MEC, AUT, EEE, ECE, CME or CAI).");
      }
      if (!["1","2","3"].includes(member.academic_year)) {
        return reject("Member " + (i + 1) + ": enter academic year 1, 2 or 3.");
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
        return reject("Member " + (i + 1) + ": enter a valid Polytechnic PIN number (e.g. 24010-CM-001 or 26010CS001).");
      }
      if (b.collegeCode && b.collegeCode !== "OTHER" && pinMatch[2] !== b.collegeCode) {
        return reject("Member " + (i + 1) + ": the PIN number does not match the selected college.");
      }
      const joiningYear = 2000 + Number(pinMatch[1]);
      const yearDifference = competitionYear - joiningYear;
      if (yearDifference < 0 || yearDifference > 2) {
        return reject("Member " + (i + 1) + ": only students in their first three academic years are eligible.");
      }
      const expectedAcademicYear = String(yearDifference + 1);
      if (member.academic_year !== expectedAcademicYear) {
        return reject("Member " + (i + 1) + ": academic year does not match the joining year in the PIN.");
      }
      const allowedBranchCodes = pinBranchAliases[member.branch] || [];
      if (!allowedBranchCodes.includes(pinMatch[3])) {
        return reject("Member " + (i + 1) + ": selected diploma branch does not match the branch code in the PIN.");
      }
      if (teamCollegeCode && teamCollegeCode !== pinMatch[2]) {
        return reject("All team members must have PIN numbers from the same Polytechnic college code.");
      }
      teamCollegeCode = pinMatch[2];
      const normPin = normalizePin(member.pin_no);
      if (seenPins.has(normPin)) {
        return reject("Same PIN number cannot be registered more than once in the same team.");
      }
      seenPins.add(normPin);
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
        const memberships = (existingTeams || []).filter((team) => (!editRef || team.reference !== editRef) && [...(team.playing_members || []), ...(team.substitutes || [])].some((entry) => normalizePin(entry.pin_no) === key));
        const sportsCount = (individual?.selected_events || []).filter((event) => String(event).startsWith("ATHLETICS|")).length;
        const gamesCount = (individual?.selected_events || []).filter((event) => String(event).startsWith("GAMES|")).length + memberships.length;
        const sportsLimit = 5;
        if (sportsCount > sportsLimit || gamesCount + 1 > 2) return reject(member.full_name + " (" + member.pin_no + ") has reached the event limit. Combined individual + team limit: " + sportsLimit + " Athletics events and 2 Games.");
      }
    }

    if ((!isStaffTeam && b.regularStudent !== "on") || (isStaffTeam && b.staffEligibility !== "on") || b.termsAccepted !== "on") {
      return reject(isStaffTeam ? "Confirm that all listed members are eligible Department of Higher Education staff and accept the registration conditions." : "Confirm that all listed members are bonafide regular students and accept the registration conditions.");
    }

    const reference = editRef || ("TM-" + crypto.randomUUID().slice(0, 8).toUpperCase());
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
      institution_name: req.collegeSession.name,
      district: "",
      playing_members: playingMembers,
      substitutes: substituteMembers,
      captain,
    };
    const { error } = editRef
      ? await supabase.from("team_registrations").update(teamPayload).eq("reference", editRef)
      : await supabase.from("team_registrations").insert({ reference, ...teamPayload });
    if (error) throw error;

    const totalMembers = members.length + substitutes.length;
    const feePerMemberPaise = 40000;
    const teamFeePaise = totalMembers * feePerMemberPaise;

    const details = [
      ["Team Name", b.teamName.trim()],
      ["Event", eventName],
      ["Gender", gender],
      ["College / Institution", b.institutionName.trim()],
      ["Registration Fee", `₹${Math.round(teamFeePaise / 100).toLocaleString("en-IN")} (${totalMembers} × ₹${400})`],
      ["Playing Players", members.map((m) => m.full_name + " (" + (m.pin_no) + ")")],
    ];
    if (substitutes.length) {
      details.push(["Substitutes", substitutes.map((m) => m.full_name + " (" + (m.pin_no) + ")")]);
    }

    res.render("success", {
      registration: {
        reference,
        stage: isStaffTeam ? "STAFF_TEAM" : "TEAM",
        feeAmountPaise: teamFeePaise,
        status: editRef
          ? (isStaffTeam ? "Staff Team Registration Updated" : "Team Registration Updated")
          : (isStaffTeam ? "Staff Team Registration Submitted" : "Team Registration Submitted"),
        details,
      },
    });
  } catch (err) {
    next(err);
  }
});

app.get("/staff-register", (req, res) => res.redirect(302, "/register-choice"));
app.post("/staff-register", (req, res) => res.redirect(302, "/register-choice"));

app.post("/register", async (req, res, next) => {
  try {
    const b = req.body;
    const rawEvents = [].concat(b.selectedEvents || []);
    const gender = "BOYS";
    const pin = (b.pinNo || "").trim().toUpperCase();
    const editRef = (b.editReference || "").trim();
    if (editRef) {
      const { data: existing, error: existingError } = await supabase.from("registrations").select("*").eq("reference", editRef).maybeSingle();
      if (existingError) throw existingError;
      if (!existing || pinCollegeCode(existing.pin_no) !== req.collegeSession.code) return res.status(403).send("This registration does not belong to your active Polytechnic session.");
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
        prefill: {
          reference: editRef,
          full_name: b.fullName || "",
          date_of_birth: b.dateOfBirth || "",
          gender: gender || "",
          mobile: b.mobile || "",
          institution_name: b.institutionName || "",
          branch: b.branch || "",
          academic_year: b.academicYear || "",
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
      gender !== "BOYS" ||
      !events.length ||
      events.some((e) => !validEvent(e))
    ) {
      return reject(
        "Complete all required fields and select valid Athletics/Games events."
      );
    }
    const dob = String(b.dateOfBirth || "").trim();
    const mobile = String(b.mobile || "").trim();
    const dobDate = /^\d{4}-\d{2}-\d{2}$/.test(dob) ? new Date(dob + "T00:00:00Z") : null;
    const cutoff = new Date("2026-12-28T00:00:00Z");
    const ageLimit = new Date(cutoff);
    ageLimit.setUTCFullYear(ageLimit.getUTCFullYear() - 21);
    if (!dobDate || Number.isNaN(dobDate.getTime()) || dobDate.toISOString().slice(0, 10) !== dob || dobDate <= ageLimit) return reject("Not eligible: students must be below 21 years of age on 28 December 2026.");
    if (!/^[0-9]{10}$/.test(mobile)) return reject("Enter a valid 10-digit mobile number.");

    if (
      !b.institutionName?.trim() ||
      b.collegeCode !== req.collegeSession.code ||
      !b.branch?.trim() ||
      !b.branchCode?.trim()
    ) {
      return reject("Select your College and branch, and enter your academic year.");
    }

    const pinMatch = pin.match(/^(\d{2})(\d{3})-?([A-Z]{1,3})-?(\d{3})$/);
    if (!pinMatch) {
      return reject("Enter a valid PIN number (e.g. 26010CS001 or 24010-CM-009).");
    }

    const branchMatch =
      b.branchCode === "OTHER" ||
      pinMatch[3] === b.branchCode ||
      (pinBranchAliases[b.branchCode] || []).includes(pinMatch[3]);
    if (
      (b.collegeCode !== "OTHER" && pinMatch[2] !== b.collegeCode) ||
      !branchMatch
    ) {
      return reject(
        "The selected College and branch must match the college and branch codes in your PIN number."
      );
    }

    const joiningYear = 2000 + Number(pinMatch[1]);
    const academicYear = String(b.academicYear || "").trim();
    const expectedAcademicYear = competitionYear - joiningYear + 1;
    if (!["1", "2", "3"].includes(academicYear) || Number(academicYear) !== expectedAcademicYear) {
      return reject("Academic year must match the year indicated by your Polytechnic PIN.");
    }
    const yearsSinceJoining = competitionYear - joiningYear;
    if (yearsSinceJoining < 0 || yearsSinceJoining > 2) {
      return reject(
        "Not eligible: your PIN indicates that you joined in " +
          joiningYear +
          ". Students can participate only during their first three academic years."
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
    const trackEvents = new Set(["100m", "200m", "400m", "800m", "1500m", "4 x 100m Relay", "4 x 400m Relay"]);
    const trackCount = athEvents.filter((e) => trackEvents.has(e.name)).length;
    const fieldCount = athEvents.length - trackCount;
    const gamesCount = events.filter((e) => e.category === "GAMES").length;
    if (
      (!athEvents.length && !gamesCount) ||
      trackCount > 3 ||
      fieldCount > 2 ||
      athEvents.length > 5 ||
      gamesCount > 2
    ) {
      return reject("Boys may select up to 3 Track events, 2 Field events (5 Athletics total), and 2 Games.");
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
      date_of_birth: dob,
      gender,
      mobile,
      institution_name: req.collegeSession.name,
      district: "",
      branch: b.branch.trim(),
      academic_year: Number(academicYear),
      pin_no: pin,
      sports_categories: categories,
      selected_events: events.map((e) => e.category + "|" + e.name),
      body_weight_kg: Number(b.bodyWeightKg),
    };

    const { error: insertError } = editRef
      ? await supabase
          .from("registrations")
          .update(payload)
          .eq("reference", editRef)
      : await supabase.from("registrations").insert({ reference, ...payload });

    if (insertError) {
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

    const details = [
      ["Full Name", b.fullName.trim()],
      ["Date of Birth", dob],
      ["Mobile Number", mobile],
      ["PIN Number", pin],
      ["Gender", "Boys"],
      ["College", b.institutionName.trim()],
      ["Branch", b.branch.trim()],
      ["Academic Year", academicYear],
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
