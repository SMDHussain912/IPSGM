require("dotenv").config();
const express=require("express"), path=require("node:path"), helmet=require("helmet"), rateLimit=require("express-rate-limit");
const {PrismaClient}=require("@prisma/client");
const prisma=new PrismaClient();
const app=express();
app.set("view engine","ejs"); app.set("views",path.join(__dirname,"views"));
app.use(helmet({contentSecurityPolicy:false})); app.use(express.urlencoded({extended:true,limit:"30kb"}));
app.use(express.static(path.join(__dirname,"public")));
app.use(rateLimit({windowMs:15*60*1000,limit:80}));
const athletics={BOYS:["100m","200m","400m","800m","1500m","4 x 100m Relay","4 x 400m Relay","High Jump","Long Jump","Triple Jump","Shot Put","Discus Throw","Javelin Throw"],GIRLS:["100m","200m","400m","800m","4 x 100m Relay","High Jump","Long Jump","Triple Jump","Shot Put","Discus Throw"]};
const games={BOYS:["Chess","Volleyball","Kabaddi","Table Tennis","Badminton","Ball Badminton","Kho-Kho","Cricket"],GIRLS:["Chess","Volleyball","Kabaddi","Table Tennis","Badminton","Kho-Kho"]};
app.get("/",(req,res)=>res.render("home",{college:process.env.COLLEGE_NAME||"Andhra Polytechnic, Kakinada"}));
app.get("/terms",(req,res)=>res.render("terms"));
app.get("/register",(req,res)=>res.render("register",{error:null,athletics,games}));
app.post("/register",async(req,res,next)=>{try{
 const b=req.body, events=[].concat(b.selectedEvents||[]), gender=b.gender, category=b.sportsCategory;
 const allowed=category==="ATHLETICS"?athletics[gender]:games[gender];
 if(!b.fullName||!b.dateOfBirth||!["BOYS","GIRLS"].includes(gender)||!allowed||!events.length||events.some(e=>!allowed.includes(e))) return res.status(400).render("register",{error:"Complete all required fields and select valid events.",athletics,games});
 if(!/^[6-9][0-9]{9}$/.test(b.mobile)||!/^[6-9][0-9]{9}$/.test(b.parentMobile)||!/^\S+@\S+\.\S+$/.test(b.email)) return res.status(400).render("register",{error:"Enter valid contact details.",athletics,games});
 if(new Date(b.admissionDate)>new Date("2026-06-01T23:59:59Z")) return res.status(400).render("register",{error:"Admission must be on or before 1 June 2026.",athletics,games});
 if(category==="ATHLETICS"){
  const track=new Set(["100m","200m","400m","800m","1500m","4 x 100m Relay","4 x 400m Relay"]), t=events.filter(e=>track.has(e)).length, f=events.length-t;
  const valid=gender==="BOYS"?events.length<=5&&((t===3&&f===2)||(t===2&&f===3)):events.length<=4&&((t===2&&f===2)||(t===3&&f===1));
  if(!valid)return res.status(400).render("register",{error:"Athletics event combination exceeds or does not match the published limits.",athletics,games});
 }
 if(b.termsAccepted!=="on")return res.status(400).render("register",{error:"Accept the terms to continue.",athletics,games});
 const fee=b.stage==="STATE"?60000:40000, reference="AP-"+Date.now().toString(36).toUpperCase();
 const registration=await prisma.registration.create({data:{reference,fullName:b.fullName.trim(),dateOfBirth:new Date(b.dateOfBirth),gender,mobile:b.mobile,email:b.email,institutionName:b.institutionName.trim(),district:b.district.trim(),branch:b.branch.trim(),admissionNumber:b.admissionNumber.trim(),academicYear:b.academicYear,admissionDate:new Date(b.admissionDate),parentName:b.parentName.trim(),parentMobile:b.parentMobile,stage:b.stage,sportsCategory:category,selectedEvents:events,feeAmountPaise:fee,termsAccepted:true}});
 res.render("success",{registration});
 }catch(e){next(e)}});
app.use((err,req,res,next)=>{console.error(err);res.status(500).send("Registration could not be saved. Please try again later.");});
const server=app.listen(process.env.PORT||3000,()=>console.log("IPSGM registration running"));
async function stop(){server.close(async()=>{await prisma.$disconnect();process.exit(0)})}
process.on("SIGTERM",stop);process.on("SIGINT",stop);