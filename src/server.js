require("dotenv").config();
const express=require("express"),path=require("node:path"),helmet=require("helmet"),rateLimit=require("express-rate-limit");
const {Pool}=require("pg"),crypto=require("node:crypto");
const app=express(),pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.PGSSL==="true"?{rejectUnauthorized:false}:undefined});
app.set("view engine","ejs");app.set("views",path.join(__dirname,"views"));
app.use(helmet({contentSecurityPolicy:false}));app.use(express.urlencoded({extended:true,limit:"30kb"}));app.use(express.static(path.join(__dirname,"public")));app.use(rateLimit({windowMs:15*60*1000,limit:80}));
const athletics={BOYS:["100m","200m","400m","800m","1500m","4 x 100m Relay","4 x 400m Relay","High Jump","Long Jump","Triple Jump","Shot Put","Discus Throw","Javelin Throw"],GIRLS:["100m","200m","400m","800m","4 x 100m Relay","High Jump","Long Jump","Triple Jump","Shot Put","Discus Throw"]};
const games={BOYS:["Chess","Volleyball","Kabaddi","Table Tennis","Badminton","Ball Badminton","Kho-Kho","Cricket"],GIRLS:["Chess","Volleyball","Kabaddi","Table Tennis","Badminton","Kho-Kho"]};
const createTableSql="CREATE TABLE IF NOT EXISTS registrations (\n id BIGSERIAL PRIMARY KEY, reference VARCHAR(40) UNIQUE NOT NULL, full_name VARCHAR(100) NOT NULL,\n date_of_birth DATE NOT NULL, gender VARCHAR(10) NOT NULL CHECK(gender IN ('BOYS','GIRLS')),\n mobile VARCHAR(10) NOT NULL, email VARCHAR(254) NOT NULL, institution_name VARCHAR(160) NOT NULL,\n district VARCHAR(100) NOT NULL, branch VARCHAR(100) NOT NULL, admission_number VARCHAR(60) NOT NULL,\n academic_year VARCHAR(10) NOT NULL CHECK(academic_year IN ('FIRST','SECOND','THIRD')), admission_date DATE NOT NULL,\n parent_name VARCHAR(100) NOT NULL, parent_mobile VARCHAR(10) NOT NULL,\n stage VARCHAR(12) NOT NULL CHECK(stage IN ('REGIONAL','STATE')),\n sports_category VARCHAR(12) NOT NULL CHECK(sports_category IN ('ATHLETICS','GAMES')),\n selected_events TEXT[] NOT NULL, fee_amount_paise INTEGER NOT NULL, terms_accepted BOOLEAN NOT NULL DEFAULT FALSE,\n is_regular_student BOOLEAN NOT NULL DEFAULT FALSE, previous_participations SMALLINT NOT NULL DEFAULT 0,\n regional_event VARCHAR(100), regional_position VARCHAR(40), created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()\n);\nALTER TABLE registrations ADD COLUMN IF NOT EXISTS is_regular_student BOOLEAN NOT NULL DEFAULT FALSE;\nALTER TABLE registrations ADD COLUMN IF NOT EXISTS previous_participations SMALLINT NOT NULL DEFAULT 0;\nALTER TABLE registrations ADD COLUMN IF NOT EXISTS regional_event VARCHAR(100);\nALTER TABLE registrations ADD COLUMN IF NOT EXISTS regional_position VARCHAR(40);\nCREATE INDEX IF NOT EXISTS registrations_institution_idx ON registrations(institution_name);\nCREATE INDEX IF NOT EXISTS registrations_district_idx ON registrations(district);\nCREATE INDEX IF NOT EXISTS registrations_created_at_idx ON registrations(created_at);\nCREATE INDEX IF NOT EXISTS registrations_admission_number_idx ON registrations(admission_number);";
app.get("/",(req,res)=>res.render("home",{college:process.env.COLLEGE_NAME||"Andhra Polytechnic, Kakinada"}));
app.get("/terms",(req,res)=>res.render("terms"));app.get("/register",(req,res)=>res.render("register",{error:null,athletics,games}));
app.post("/register",async(req,res,next)=>{try{
const b=req.body,events=[].concat(b.selectedEvents||[]),gender=b.gender,category=b.sportsCategory,stage=b.stage,year=b.academicYear;
const reject=(reason)=>res.status(400).render("register",{error:reason,athletics,games});
const allowed=category==="ATHLETICS"?athletics[gender]:category==="GAMES"?games[gender]:null;
if(!b.fullName?.trim()||!b.dateOfBirth||!["BOYS","GIRLS"].includes(gender)||!allowed||!events.length||events.some(e=>!allowed.includes(e)))return reject("Complete all required fields and select valid events.");
if(!/^[6-9][0-9]{9}$/.test(b.mobile||"")||!/^[6-9][0-9]{9}$/.test(b.parentMobile||"")||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email||""))return reject("Enter valid contact details.");
if(!b.institutionName?.trim()||!b.district?.trim()||!b.branch?.trim()||!b.admissionNumber?.trim()||!b.parentName?.trim())return reject("Complete all academic and parent/guardian details.");
if(b.regularStudent!=="on")return reject("Not eligible: IPSGM registration is only for bonafide regular students of recognised Andhra Pradesh Polytechnics.");
if(!b.admissionDate||Number.isNaN(Date.parse(b.admissionDate))||new Date(b.admissionDate)>new Date("2026-06-01T23:59:59Z"))return reject("Not eligible: you must have joined your Polytechnic on or before 1 June 2026.");
if(!["STATE","REGIONAL"].includes(stage)||!["FIRST","SECOND","THIRD"].includes(year))return reject("Choose a valid competition stage and academic year.");
const previous=Number(b.previousParticipations);
if(!Number.isInteger(previous)||previous<0||previous>3)return reject("Enter a valid number of previous IPSGM participations (0 to 3).");
const participationLimit={FIRST:3,SECOND:2,THIRD:1}[year];
if(stage==="STATE"&&(!b.regionalEvent?.trim()||!b.regionalPosition?.trim()))return reject("Not eligible for State-level registration: provide the Regional event and qualifying position. Regional participation and a qualifying position are required.");
if(category==="ATHLETICS"){const track=new Set(["100m","200m","400m","800m","1500m","4 x 100m Relay","4 x 400m Relay"]),t=events.filter(e=>track.has(e)).length,f=events.length-t,valid=gender==="BOYS"?events.length<=5&&((t===3&&f===2)||(t===2&&f===3)):events.length<=4&&((t===2&&f===2)||(t===3&&f===1));if(!valid)return reject("Not eligible: athletics selection exceeds the permitted event combination for your category.");}
if(b.termsAccepted!=="on")return reject("Accept the terms and conditions to continue.");
const client=await pool.connect();
try{
await client.query("BEGIN");
await client.query("SELECT pg_advisory_xact_lock(hashtext($1))",[b.admissionNumber.trim().toLowerCase()]);
const existing=await client.query("SELECT institution_name, COUNT(*)::int AS participation_count, BOOL_OR(stage=$2) AS already_registered_for_stage, MIN(previous_participations)::int AS declared_previous_participations FROM registrations WHERE LOWER(admission_number)=LOWER($1) GROUP BY institution_name",[b.admissionNumber.trim(),stage]);
if(existing.rows.some(r=>r.institution_name.toLowerCase()!==b.institutionName.trim().toLowerCase())){await client.query("ROLLBACK");return reject("Not eligible: this admission number is already registered under a different institution. Institution details cannot be changed.");}
if(existing.rows.some(r=>r.declared_previous_participations!==previous)){await client.query("ROLLBACK");return reject("Your declared previous IPSGM participation count differs from an earlier registration. Contact the organising team to correct your record.");}\nconst priorCount=existing.rows.reduce((n,r)=>n+r.participation_count,0);
if(existing.rows.some(r=>r.already_registered_for_stage)){await client.query("ROLLBACK");return reject("This student already has a registration for this competition stage. Duplicate registration is not allowed.");}
const totalParticipation=previous+priorCount+1;
if(totalParticipation>participationLimit){await client.query("ROLLBACK");return reject("Not eligible: your participation limit for "+year.toLowerCase()+" year is "+participationLimit+". Your declared previous participations plus this registration would be "+totalParticipation+".");}
const fee=stage==="STATE"?60000:40000,reference="AP-"+crypto.randomUUID().slice(0,8).toUpperCase();
await client.query("INSERT INTO registrations(reference,full_name,date_of_birth,gender,mobile,email,institution_name,district,branch,admission_number,academic_year,admission_date,parent_name,parent_mobile,stage,sports_category,selected_events,fee_amount_paise,terms_accepted,is_regular_student,previous_participations,regional_event,regional_position) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,TRUE,TRUE,$19,$20,$21)",[reference,b.fullName.trim(),b.dateOfBirth,gender,b.mobile,b.email,b.institutionName.trim(),b.district.trim(),b.branch.trim(),b.admissionNumber.trim(),year,b.admissionDate,b.parentName.trim(),b.parentMobile,stage,category,events,fee,previous,stage==="STATE"?b.regionalEvent.trim():null,stage==="STATE"?b.regionalPosition.trim():null]);
await client.query("COMMIT");
res.render("success",{registration:{reference,stage,feeAmountPaise:fee}});
}catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
}catch(err){next(err)}});
app.use((err,req,res,next)=>{console.error(err);res.status(500).send("Registration could not be saved. Check the database connection and try again.");});
async function start(){await pool.query(createTableSql);const srv=app.listen(process.env.PORT||3000,()=>console.log("IPSGM registration running"));async function stop(){srv.close(async()=>{await pool.end();process.exit(0)})}process.on("SIGTERM",stop);process.on("SIGINT",stop);}
start().catch(e=>{console.error("Unable to connect to PostgreSQL:",e.message);process.exit(1)});
