require("dotenv").config();
const express=require("express"),path=require("node:path"),helmet=require("helmet"),rateLimit=require("express-rate-limit");
const {Pool}=require("pg"),crypto=require("node:crypto");
const competitionYear=Number(process.env.IPSGM_YEAR||2026);
const app=express(),pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.PGSSL==="true"?{rejectUnauthorized:false}:undefined});
app.set("view engine","ejs");app.set("views",path.join(__dirname,"views"));
app.use(helmet({contentSecurityPolicy:false}));app.use(express.urlencoded({extended:true,limit:"30kb"}));app.use(express.static(path.join(__dirname,"public")));app.use(rateLimit({windowMs:15*60*1000,limit:80}));
const athletics={BOYS:["100m","200m","400m","800m","1500m","4 x 100m Relay","4 x 400m Relay","High Jump","Long Jump","Triple Jump","Shot Put","Discus Throw","Javelin Throw"],GIRLS:["100m","200m","400m","800m","4 x 100m Relay","High Jump","Long Jump","Triple Jump","Shot Put","Discus Throw"]};
const games={BOYS:["Chess","Volleyball","Kabaddi","Table Tennis","Badminton","Ball Badminton","Kho-Kho","Cricket"],GIRLS:["Chess","Volleyball","Kabaddi","Table Tennis","Badminton","Kho-Kho"]};
const staffGames={MEN:["Table Tennis - Singles","Table Tennis - Doubles","Badminton - Singles","Badminton - Doubles","Cricket"],WOMEN:["Table Tennis - Singles","Table Tennis - Doubles","Badminton - Singles","Badminton - Doubles"]};
const createTableSql=`CREATE TABLE IF NOT EXISTS registrations (
 id BIGSERIAL PRIMARY KEY, reference VARCHAR(40) UNIQUE NOT NULL, full_name VARCHAR(100) NOT NULL,
 date_of_birth DATE NOT NULL, gender VARCHAR(10) NOT NULL CHECK(gender IN ('BOYS','GIRLS')),
 mobile VARCHAR(10) NOT NULL, email VARCHAR(254) NOT NULL, institution_name VARCHAR(160) NOT NULL,
 district VARCHAR(100) NOT NULL, branch VARCHAR(100) NOT NULL, pin_no VARCHAR(20) NOT NULL,
 stage VARCHAR(12) NOT NULL DEFAULT 'INSTITUTION' CHECK(stage IN ('INSTITUTION','REGIONAL','STATE')),
 sports_category VARCHAR(12) NOT NULL CHECK(sports_category IN ('ATHLETICS','GAMES')),
 selected_events TEXT[] NOT NULL, fee_amount_paise INTEGER NOT NULL, terms_accepted BOOLEAN NOT NULL DEFAULT FALSE,
 is_regular_student BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE registrations ADD COLUMN IF NOT EXISTS pin_no VARCHAR(20);
ALTER TABLE registrations ALTER COLUMN stage SET DEFAULT 'INSTITUTION';
ALTER TABLE registrations DROP CONSTRAINT IF EXISTS registrations_stage_check;
ALTER TABLE registrations ADD CONSTRAINT registrations_stage_check CHECK(stage IN ('INSTITUTION','REGIONAL','STATE'));
ALTER TABLE registrations DROP COLUMN IF EXISTS admission_number;
ALTER TABLE registrations DROP COLUMN IF EXISTS academic_year;
ALTER TABLE registrations DROP COLUMN IF EXISTS admission_date;
ALTER TABLE registrations DROP COLUMN IF EXISTS parent_name;
ALTER TABLE registrations DROP COLUMN IF EXISTS parent_mobile;
CREATE UNIQUE INDEX IF NOT EXISTS registrations_pin_stage_unique ON registrations(pin_no,stage) WHERE pin_no IS NOT NULL;
CREATE INDEX IF NOT EXISTS registrations_institution_idx ON registrations(institution_name);
CREATE INDEX IF NOT EXISTS registrations_district_idx ON registrations(district);
CREATE INDEX IF NOT EXISTS registrations_created_at_idx ON registrations(created_at);
CREATE INDEX IF NOT EXISTS registrations_pin_no_idx ON registrations(pin_no);
CREATE TABLE IF NOT EXISTS staff_registrations (
 id BIGSERIAL PRIMARY KEY, reference VARCHAR(40) UNIQUE NOT NULL, cfms_id CHAR(8) NOT NULL UNIQUE,
 full_name VARCHAR(100) NOT NULL, gender VARCHAR(8) NOT NULL CHECK(gender IN ('MEN','WOMEN')),
 designation VARCHAR(100) NOT NULL, mobile VARCHAR(10) NOT NULL, email VARCHAR(254) NOT NULL,
 institution_name VARCHAR(160) NOT NULL, district VARCHAR(100) NOT NULL,
 selected_events TEXT[] NOT NULL, fee_amount_paise INTEGER NOT NULL,
 eligibility_confirmed BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS staff_registrations_institution_idx ON staff_registrations(institution_name);
`;
app.get("/",(req,res)=>res.render("home",{college:"Andhra Polytechnic, Kakinada"}));
app.get("/terms",(req,res)=>res.render("terms"));
app.get("/register-choice",(req,res)=>res.render("register-choice"));
app.get("/register",(req,res)=>res.render("register",{error:null,athletics,games,competitionYear}));
app.get("/staff-register",(req,res)=>res.render("staff-register",{error:null,staffGames}));
app.post("/staff-register",async(req,res,next)=>{try{
 const b=req.body,events=[].concat(b.selectedEvents||[]),gender=b.gender;
 const reject=reason=>res.status(400).render("staff-register",{error:reason,staffGames});
 const allowed=staffGames[gender];
 if(!/^[0-9]{8}$/.test(b.cfmsId||""))return reject("Enter your 8-digit CFMS ID.");
 if(!b.fullName?.trim()||!allowed||!events.length||events.some(e=>!allowed.includes(e)))return reject("Complete all required fields and select valid staff events.");
 if(!b.designation?.trim()||!b.institutionName?.trim()||!b.district?.trim())return reject("Enter your designation, college/institution and district.");
 if(!/^[6-9][0-9]{9}$/.test(b.mobile||"")||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email||""))return reject("Enter a valid mobile number and email address.");
 if(b.eligibilityConfirmed!=="on")return reject("Confirm that you belong to an eligible Department of Higher Education staff category.");
 const client=await pool.connect();
 try{
  await client.query("BEGIN");
  const existing=await client.query("SELECT id FROM staff_registrations WHERE cfms_id=$1 LIMIT 1",[b.cfmsId]);
  if(existing.rowCount){await client.query("ROLLBACK");return reject("This CFMS ID has already been registered. Contact the organising college if you need to correct your entry.");}
  const fee=0,reference="ST-"+crypto.randomUUID().slice(0,8).toUpperCase();
  await client.query("INSERT INTO staff_registrations(reference,cfms_id,full_name,gender,designation,mobile,email,institution_name,district,selected_events,fee_amount_paise,eligibility_confirmed) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,TRUE)",[reference,b.cfmsId,b.fullName.trim(),gender,b.designation.trim(),b.mobile,b.email,b.institutionName.trim(),b.district.trim(),events,fee]);
  await client.query("COMMIT");
  res.render("success",{registration:{reference,stage:"STAFF",feeAmountPaise:fee}});
 }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
 }catch(err){next(err)}
});
app.post("/register",async(req,res,next)=>{try{
 const b=req.body,events=[].concat(b.selectedEvents||[]),gender=b.gender,category=b.sportsCategory,pin=(b.pinNo||"").trim().toUpperCase();
 const reject=reason=>res.status(400).render("register",{error:reason,athletics,games,competitionYear});
 const allowed=category==="ATHLETICS"?athletics[gender]:category==="GAMES"?games[gender]:null;
 if(!b.fullName?.trim()||!b.dateOfBirth||!["BOYS","GIRLS"].includes(gender)||!allowed||!events.length||events.some(e=>!allowed.includes(e)))return reject("Complete all required fields and select valid events.");
 if(!/^[6-9][0-9]{9}$/.test(b.mobile||"")||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email||""))return reject("Enter a valid mobile number and email address.");
 if(!b.institutionName?.trim()||!b.district?.trim()||!b.branch?.trim()||!b.collegeCode?.trim()||!b.branchCode?.trim())return reject("Select your College and branch from the searchable lists.");
 const pinMatch=pin.match(/^(\d{2})(\d{3})-([A-Z]{1,3})-(\d{3})$/);
 if(!pinMatch)return reject("Enter a valid PIN number in the format 26010-CM-001.");
 if(pinMatch[2]!==b.collegeCode||pinMatch[3]!==b.branchCode)return reject("The selected College and branch must match the college and branch codes in your PIN number.");
 const joiningYear=2000+Number(pinMatch[1]),yearsSinceJoining=competitionYear-joiningYear;
 if(yearsSinceJoining<0||yearsSinceJoining>2)return reject("Not eligible: your PIN indicates that you joined in "+joiningYear+". Students can participate only during their first three academic years.");
 if(!/^\d{4}-\d{2}-\d{2}$/.test(b.dateOfBirth))return reject("Enter a valid date of birth.");
 if(b.regularStudent!=="on")return reject("Registration is only for bonafide regular students of recognised Andhra Pradesh Polytechnics.");
 if(category==="ATHLETICS"){const track=new Set(["100m","200m","400m","800m","1500m","4 x 100m Relay","4 x 400m Relay"]),t=events.filter(e=>track.has(e)).length,f=events.length-t,valid=gender==="BOYS"?events.length<=5&&((t===3&&f===2)||(t===2&&f===3)):events.length<=4&&((t===2&&f===2)||(t===3&&f===1));if(!valid)return reject("Not eligible: athletics selection exceeds the permitted event combination for your category.");}
 if(b.termsAccepted!=="on")return reject("Accept the terms and conditions to continue.");
 const client=await pool.connect();
 try{
  await client.query("BEGIN");await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[pin]);
  const existing=await client.query("SELECT id FROM registrations WHERE pin_no=$1 AND stage='INSTITUTION' LIMIT 1",[pin]);
  if(existing.rowCount){await client.query("ROLLBACK");return reject("This PIN number is already registered for the Institutional meet.");}
  const fee=0,reference="AP-"+crypto.randomUUID().slice(0,8).toUpperCase();
  await client.query("INSERT INTO registrations(reference,full_name,date_of_birth,gender,mobile,email,institution_name,district,branch,pin_no,stage,sports_category,selected_events,fee_amount_paise,terms_accepted,is_regular_student) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'INSTITUTION',$11,$12,$13,TRUE,TRUE)",[reference,b.fullName.trim(),b.dateOfBirth,gender,b.mobile,b.email,b.institutionName.trim(),b.district.trim(),b.branch.trim(),pin,category,events,fee]);
  await client.query("COMMIT");res.render("success",{registration:{reference,stage:"INSTITUTION",feeAmountPaise:fee}});
 }catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
 }catch(err){next(err)}
});
app.use((err,req,res,next)=>{console.error(err);res.status(500).send("Registration could not be saved. Check the database connection and try again.");});
async function start(){await pool.query(createTableSql);const srv=app.listen(process.env.PORT||3000,()=>console.log("IPSGM Institutional registration running"));async function stop(){srv.close(async()=>{await pool.end();process.exit(0)})}process.on("SIGTERM",stop);process.on("SIGINT",stop);}
start().catch(e=>{console.error("Unable to connect to PostgreSQL:",e.message);process.exit(1)});
