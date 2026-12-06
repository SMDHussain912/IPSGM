const A={BOYS:["100m","200m","400m","800m","1500m","4 x 100m Relay","4 x 400m Relay","High Jump","Long Jump","Triple Jump","Shot Put","Discus Throw","Javelin Throw"],GIRLS:["100m","200m","400m","800m","4 x 100m Relay","High Jump","Long Jump","Triple Jump","Shot Put","Discus Throw"]},TRACK=new Set(["100m","200m","400m","800m","1500m","4 x 100m Relay","4 x 400m Relay"]),G={BOYS:["Chess","Volleyball","Kabaddi","Table Tennis (Singles)","Table Tennis (Doubles)","Badminton (Singles)","Badminton (Doubles)","Ball Badminton","Kho-Kho","Cricket"],GIRLS:["Chess","Volleyball","Kabaddi","Table Tennis (Singles)","Table Tennis (Doubles)","Badminton (Singles)","Badminton (Doubles)","Kho-Kho"]};
const gender=document.querySelector("#gender"),athBox=document.querySelector("#athleticsEvents"),gameBox=document.querySelector("#gamesEvents"),weightWrap=document.querySelector("#weightWrap"),weightInput=document.querySelector("#bodyWeightKg"),catalog=window.IPSGM_CATALOG||{colleges:[],branches:[]};
function updateWeight(){const cb=gameBox.querySelector('input[value="GAMES|Kabaddi"]'),on=!!cb?.checked;weightInput.max=on?"80":"200";weightInput.placeholder=on?"Maximum 80 kg for Kabaddi":"Enter weight in kg";}
function athAllowed(t,f){return t+f<=(gender.value==="GIRLS"?2:3);}
function updateEventLimits(){const aLimit=gender.value==="GIRLS"?2:3,gLimit=2,aChecked=[...athBox.querySelectorAll('input[type="checkbox"]:checked')],tSel=aChecked.filter(c=>TRACK.has(c.value.slice(10))).length,fSel=aChecked.length-tSel,gSelected=gameBox.querySelectorAll('input[type="checkbox"]:checked').length;athBox.querySelectorAll('input[type="checkbox"]').forEach(c=>{const isT=TRACK.has(c.value.slice(10));c.disabled=!c.checked&&!athAllowed(tSel+(isT?1:0),fSel+(isT?0:1));c.closest(".event").classList.toggle("disabled",c.disabled);});gameBox.querySelectorAll('input[type="checkbox"]').forEach(c=>{c.disabled=!c.checked&&gSelected>=gLimit;c.closest(".event").classList.toggle("disabled",c.disabled);});const ac=document.querySelector("#athleticsCount"),gc=document.querySelector("#gamesCount");if(ac)ac.textContent=aChecked.length+"/"+aLimit+" selected";if(gc)gc.textContent=gSelected+"/"+gLimit+" selected";}
function drawEvents(){for(const [box,items,category] of [[athBox,A[gender.value]||[],"ATHLETICS"],[gameBox,G[gender.value]||[],"GAMES"]]){box.replaceChildren();if(!gender.value){box.textContent="Choose gender first.";continue;}items.forEach(name=>{const l=document.createElement("label"),c=document.createElement("input"),s=document.createElement("span");l.className="event";c.type="checkbox";c.name="selectedEvents";c.value=category+"|"+name;s.textContent=name;l.append(c,s);box.append(l);c.addEventListener("change",()=>{updateEventLimits();if(category==="GAMES"&&name==="Kabaddi")updateWeight();});});}}
gender.addEventListener("change",()=>{drawEvents();updateEventLimits();});
function searchableSelect(cfg){return window.IPSGM_SEARCH_SELECT(cfg);}
const collegeInput=document.querySelector("#collegeSearch"),collegeList=document.querySelector("#collegeOptions"),branchInput=document.querySelector("#branchSearch"),branchList=document.querySelector("#branchOptions"),pin=document.querySelector("#pinNo");
const institution=document.querySelector("#institutionName"),collegeCode=document.querySelector("#collegeCode"),district=document.querySelector("#district"),branchName=document.querySelector("#branchName"),branchCode=document.querySelector("#branchCode");
const collegePicker=searchableSelect({input:collegeInput,list:collegeList,options:catalog.colleges,onChoose:o=>{institution.value=o.name;collegeCode.value=o.code;district.value=o.district||"";},onClear:()=>{institution.value="";collegeCode.value="";}});
const branchPicker=searchableSelect({input:branchInput,list:branchList,options:catalog.branches,onChoose:o=>{branchName.value=o.name;branchCode.value=o.code;},onClear:()=>{branchName.value="";branchCode.value="";}});
function selectFromPin(){const match=pin.value.trim().toUpperCase().match(/^(\d{2})(\d{3})-([A-Z]{1,3})-(\d{3})$/);if(!match)return;const college=catalog.colleges.find(o=>o.code===match[2]),branch=catalog.branches.find(o=>o.code===match[3]);if(college&&!collegeInput.readOnly){collegeInput.value=college.name;institution.value=college.name;collegeCode.value=college.code;district.value=college.district||"";}if(branch){branchInput.value=branch.name;branchName.value=branch.name;branchCode.value=branch.code;}}
pin.addEventListener("input",selectFromPin);
document.querySelector("form").addEventListener("submit",e=>{collegePicker.commitIfTyped();branchPicker.commitIfTyped();const selected=[...document.querySelectorAll('input[name="selectedEvents"]:checked')].map(x=>x.value),aSel=selected.filter(x=>x.startsWith("ATHLETICS|")),gCount=selected.filter(x=>x.startsWith("GAMES|")).length,aLimit=gender.value==="GIRLS"?2:3;if(!aSel.length&&!gCount){e.preventDefault();alert("Select at least 1 Athletics event or 1 Game.");athBox.querySelector("input")?.focus();return;}if(aSel.length>aLimit||gCount>2){e.preventDefault();alert(gender.value==="GIRLS"?"Girls may select up to 2 Athletics events and up to 2 Games.":"Boys may select up to 3 Athletics events and up to 2 Games.");athBox.querySelector("input")?.focus();return;}if(!institution.value||!collegeCode.value){e.preventDefault();alert("Choose your Polytechnic from the searchable dropdown list.");collegeInput.focus();return;}if(!branchName.value||!branchCode.value){e.preventDefault();alert("Choose your diploma branch from the searchable dropdown list.");branchInput.focus();return;}const m=pin.value.trim().toUpperCase().match(/^(\d{2})(\d{3})-([A-Z]{1,3})-(\d{3})$/);if(!m||m[2]!==collegeCode.value||m[3]!==branchCode.value){e.preventDefault();alert("Your selected Polytechnic and branch must match the college and branch codes in your PIN number.");pin.focus();}});

(() => {
  const form = document.querySelector("form[data-selected-events]");
  if (!form) return;
  try {
    const def = JSON.parse(localStorage.getItem("ipsgm_default_college") || "null");
    if (def?.name) {
      const matched = catalog.colleges.find(c => c.name === def.name) || def;
      if (!collegeInput.value && !institution.value) {
        collegeInput.value = matched.name;
        institution.value = matched.name;
        collegeCode.value = matched.code || "";
        if (matched.district && !district.value) district.value = matched.district;
      }
      if (institution.value === matched.name) {
        if (!collegeCode.value && matched.code) collegeCode.value = matched.code;
        collegeInput.readOnly = true;
        collegeInput.setAttribute("aria-readonly", "true");
      }
    }
  } catch {}
  if (pin.value) selectFromPin();
  if (gender.value) {
    drawEvents();
    const saved = JSON.parse(form.dataset.selectedEvents || "[]");
    document.querySelectorAll('input[name="selectedEvents"]').forEach(cb => {
      if (saved.includes(cb.value)) cb.checked = true;
    });
    updateEventLimits();
    updateWeight();
  }
})();

/* Numeric-only enforcement & inline condition feedback */
(() => {
  const showMsg = (el, msg) => {
    el.setCustomValidity(msg);
    let hint = el.parentElement.querySelector(".field-err");
    if (!hint) { hint = document.createElement("small"); hint.className = "field-err"; el.parentElement.append(hint); }
    hint.textContent = msg;
    hint.hidden = !msg;
  };
  const mob = document.querySelector('input[name="mobile"]');
  if (mob) {
    mob.addEventListener("input", () => {
      mob.value = mob.value.replace(/\D/g, "").slice(0, 10);
      showMsg(mob, mob.value && !/^[6-9][0-9]{9}$/.test(mob.value) ? "Enter a valid 10-digit mobile number starting with 6–9." : "");
    });
  }
  const dob = document.querySelector('input[name="dateOfBirth"]');
  if (dob) {
    dob.addEventListener("change", () => {
      if (!dob.value) return showMsg(dob, "");
      const d = new Date(dob.value + "T00:00:00Z");
      const msg = d <= new Date("2005-06-01T00:00:00Z")
        ? "Not eligible: participant must be under 21 years as of 1 June 2026."
        : d >= new Date("2026-06-01T00:00:00Z") ? "Enter a valid date of birth." : "";
      showMsg(dob, msg);
    });
  }
  if (weightInput) {
    const checkWeight = () => {
      if (!weightInput.value) return showMsg(weightInput, "");
      const w = Number(weightInput.value), kab = !!gameBox.querySelector('input[value="GAMES|Kabaddi"]:checked');
      showMsg(weightInput, w <= 0 || w > (kab ? 80 : 200) ? (kab ? "Kabaddi body weight must be between 1 and 80 kg." : "Enter a valid body weight (1–200 kg).") : "");
    };
    weightInput.addEventListener("input", checkWeight);
    gameBox.addEventListener("change", checkWeight);
  }
})();
