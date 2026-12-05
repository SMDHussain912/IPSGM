const A={BOYS:["100m","200m","400m","800m","1500m","4 x 100m Relay","4 x 400m Relay","High Jump","Long Jump","Triple Jump","Shot Put","Discus Throw","Javelin Throw"],GIRLS:["100m","200m","400m","800m","4 x 100m Relay","High Jump","Long Jump","Triple Jump","Shot Put","Discus Throw"]},TRACK=new Set(["100m","200m","400m","800m","1500m","4 x 100m Relay","4 x 400m Relay"]),G={BOYS:["Chess","Volleyball","Kabaddi","Table Tennis (Singles)","Table Tennis (Doubles)","Badminton (Singles)","Badminton (Doubles)","Ball Badminton","Kho-Kho","Cricket"],GIRLS:["Chess","Volleyball","Kabaddi","Table Tennis (Singles)","Table Tennis (Doubles)","Badminton (Singles)","Badminton (Doubles)","Kho-Kho"]};
const gender=document.querySelector("#gender"),athBox=document.querySelector("#athleticsEvents"),gameBox=document.querySelector("#gamesEvents"),weightWrap=document.querySelector("#weightWrap"),weightInput=document.querySelector("#bodyWeightKg"),catalog=window.IPSGM_CATALOG||{colleges:[],branches:[]};
function updateWeight(){const cb=gameBox.querySelector('input[value="GAMES|Kabaddi"]'),on=!!cb?.checked;weightInput.max=on?"80":"200";weightInput.placeholder=on?"Maximum 80 kg for Kabaddi":"Enter weight in kg";}
function athAllowed(t,f){return gender.value==="BOYS"?(t+f<=5&&Math.max(t,f)<=3&&Math.min(t,f)<=2):(t+f<=4&&t<=2&&f<=2);}
function updateEventLimits(){const aLimit=gender.value==="BOYS"?5:4,gLimit=2,aChecked=[...athBox.querySelectorAll('input[type="checkbox"]:checked')],tSel=aChecked.filter(c=>TRACK.has(c.value.slice(10))).length,fSel=aChecked.length-tSel,gSelected=gameBox.querySelectorAll('input[type="checkbox"]:checked').length;athBox.querySelectorAll('input[type="checkbox"]').forEach(c=>{const isT=TRACK.has(c.value.slice(10));c.disabled=!c.checked&&!athAllowed(tSel+(isT?1:0),fSel+(isT?0:1));c.closest(".event").classList.toggle("disabled",c.disabled);});gameBox.querySelectorAll('input[type="checkbox"]').forEach(c=>{c.disabled=!c.checked&&gSelected>=gLimit;c.closest(".event").classList.toggle("disabled",c.disabled);});const ac=document.querySelector("#athleticsCount"),gc=document.querySelector("#gamesCount");if(ac)ac.textContent=aChecked.length+"/"+aLimit+" ("+tSel+"T+"+fSel+"F)";if(gc)gc.textContent=gSelected+"/"+gLimit+" selected";}
function drawEvents(){for(const [box,items,category] of [[athBox,A[gender.value]||[],"ATHLETICS"],[gameBox,G[gender.value]||[],"GAMES"]]){box.replaceChildren();if(!gender.value){box.textContent="Choose gender first.";continue;}items.forEach(name=>{const l=document.createElement("label"),c=document.createElement("input"),s=document.createElement("span");l.className="event";c.type="checkbox";c.name="selectedEvents";c.value=category+"|"+name;s.textContent=name;l.append(c,s);box.append(l);c.addEventListener("change",()=>{updateEventLimits();if(category==="GAMES"&&name==="Kabaddi")updateWeight();});});}}
gender.addEventListener("change",()=>{drawEvents();updateEventLimits();});
function searchableSelect({input,list,options,onChoose}){let active=-1;function render(){const q=input.value.trim().toLocaleLowerCase();const filtered=options.filter(o=>(o.name+" "+o.code+" "+(o.district||"")).toLocaleLowerCase().includes(q));list.replaceChildren();filtered.forEach((o,index)=>{const button=document.createElement("button");button.type="button";button.className="search-option";button.setAttribute("role","option");button.setAttribute("aria-selected",String(index===active));const name=document.createElement("span");name.textContent=o.name;const meta=document.createElement("small");meta.textContent=[o.code,o.district].filter(Boolean).join(" · ");button.append(name,meta);button.addEventListener("mousedown",e=>e.preventDefault());button.addEventListener("click",()=>{input.value=o.name;onChoose(o);list.classList.remove("open");active=-1});list.append(button)});if(!filtered.length){const empty=document.createElement("p");empty.className="search-empty";empty.textContent="No matching option found.";list.append(empty)}list.classList.add("open");}input.addEventListener("focus",render);input.addEventListener("input",()=>{active=-1;render()});input.addEventListener("keydown",e=>{const items=[...list.querySelectorAll("button")];if(e.key==="ArrowDown"){e.preventDefault();active=Math.min(active+1,items.length-1);items.forEach((el,i)=>el.setAttribute("aria-selected",String(i===active)))}else if(e.key==="ArrowUp"){e.preventDefault();active=Math.max(active-1,0);items.forEach((el,i)=>el.setAttribute("aria-selected",String(i===active)))}else if(e.key==="Enter"&&list.classList.contains("open")&&items.length){e.preventDefault();items[Math.max(active,0)].click()}else if(e.key==="Escape")list.classList.remove("open")});document.addEventListener("pointerdown",e=>{if(!input.parentElement.contains(e.target))list.classList.remove("open")});return {render};}
const collegeInput=document.querySelector("#collegeSearch"),collegeList=document.querySelector("#collegeOptions"),branchInput=document.querySelector("#branchSearch"),branchList=document.querySelector("#branchOptions"),pin=document.querySelector("#pinNo");
const institution=document.querySelector("#institutionName"),collegeCode=document.querySelector("#collegeCode"),district=document.querySelector("#district"),branchName=document.querySelector("#branchName"),branchCode=document.querySelector("#branchCode");
const collegePicker=searchableSelect({input:collegeInput,list:collegeList,options:catalog.colleges,onChoose:o=>{institution.value=o.name;collegeCode.value=o.code;district.value=o.district||"";}});
const branchPicker=searchableSelect({input:branchInput,list:branchList,options:catalog.branches,onChoose:o=>{branchName.value=o.name;branchCode.value=o.code;}});
collegeInput.addEventListener("input",()=>{institution.value="";collegeCode.value="";});
branchInput.addEventListener("input",()=>{branchName.value="";branchCode.value="";});
function selectFromPin(){const match=pin.value.match(/^(\d{2})(\d{3})-([A-Z]{1,3})-(\d{3})$/);if(!match)return;const college=catalog.colleges.find(o=>o.code===match[2]),branch=catalog.branches.find(o=>o.code===match[3]);if(college){collegeInput.value=college.name;institution.value=college.name;collegeCode.value=college.code;district.value=college.district||"";}if(branch){branchInput.value=branch.name;branchName.value=branch.name;branchCode.value=branch.code;}}
pin.addEventListener("input",()=>{const v=pin.value.replace(/[^0-9a-z]/gi,"").toUpperCase();pin.value=v.length>8?v.slice(0,5)+"-"+v.slice(5,-3)+"-"+v.slice(-3):v.length>5?v.slice(0,5)+"-"+v.slice(5):v;selectFromPin();});
document.querySelector("form").addEventListener("submit",e=>{const selected=[...document.querySelectorAll('input[name="selectedEvents"]:checked')].map(x=>x.value),aSel=selected.filter(x=>x.startsWith("ATHLETICS|")),tCount=aSel.filter(x=>TRACK.has(x.slice(10))).length,fCount=aSel.length-tCount,gCount=selected.filter(x=>x.startsWith("GAMES|")).length;if(!athAllowed(tCount,fCount)||gCount>2){e.preventDefault();alert("Your selection exceeds the allowed Athletics (3:2 / 2:2) or Games (2) limit.");return;}if(!selected.length){e.preventDefault();alert("Select at least one Athletics or Games event.");return;}if(!institution.value||!collegeCode.value||!branchName.value||!branchCode.value){e.preventDefault();alert("Choose your Polytechnic and diploma branch from the searchable dropdown lists.");return;}const m=pin.value.match(/^(\d{2})(\d{3})-([A-Z]{1,3})-(\d{3})$/);if(!m||m[2]!==collegeCode.value||m[3]!==branchCode.value){e.preventDefault();alert("Your selected Polytechnic and branch must match the college and branch codes in your PIN number.");}});

(() => {
  const form = document.querySelector("form[data-selected-events]");
  if (!form) return;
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
