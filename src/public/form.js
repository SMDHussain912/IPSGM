const A = {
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

const TRACK = new Set([
  "100m",
  "200m",
  "400m",
  "800m",
  "1500m",
  "4 x 100m Relay",
  "4 x 400m Relay",
]);

const G = {
  BOYS: [
    "Chess",
    "Table Tennis (Singles)",
    "Badminton (Singles)",
  ],
  GIRLS: [
    "Chess",
    "Table Tennis (Singles)",
    "Badminton (Singles)",
  ],
};

const gender = document.querySelector("#gender");
const athBox = document.querySelector("#athleticsEvents");
const gameBox = document.querySelector("#gamesEvents");
const weightInput = document.querySelector("#bodyWeightKg");
const catalog = window.IPSGM_CATALOG || { colleges: [], branches: [] };

function updateWeight() {
  const cb = gameBox.querySelector('input[value="GAMES|Kabaddi"]');
  const on = !!cb?.checked;
  weightInput.max = on ? "80" : "200";
  weightInput.placeholder = on
    ? "Maximum 80 kg for Kabaddi"
    : "Enter weight in kg";
}

function athAllowed(t, f) {
  return t + f <= (gender.value === "GIRLS" ? 2 : 3);
}

function updateEventLimits() {
  const aLimit = gender.value === "GIRLS" ? 2 : 3;
  const gLimit = 2;
  const aChecked = [
    ...athBox.querySelectorAll('input[type="checkbox"]:checked'),
  ];
  const tSel = aChecked.filter((c) => TRACK.has(c.value.slice(10))).length;
  const fSel = aChecked.length - tSel;
  const gSelected = gameBox.querySelectorAll(
    'input[type="checkbox"]:checked'
  ).length;

  athBox.querySelectorAll('input[type="checkbox"]').forEach((c) => {
    const isT = TRACK.has(c.value.slice(10));
    c.disabled =
      !c.checked && !athAllowed(tSel + (isT ? 1 : 0), fSel + (isT ? 0 : 1));
    c.closest(".event").classList.toggle("disabled", c.disabled);
  });

  gameBox.querySelectorAll('input[type="checkbox"]').forEach((c) => {
    c.disabled = !c.checked && gSelected >= gLimit;
    c.closest(".event").classList.toggle("disabled", c.disabled);
  });

  const ac = document.querySelector("#athleticsCount");
  const gc = document.querySelector("#gamesCount");
  if (ac) ac.textContent = aChecked.length + "/" + aLimit + " selected";
  if (gc) gc.textContent = gSelected + "/" + gLimit + " selected";
}

function drawEvents() {
  for (const [box, items, category] of [
    [athBox, A[gender.value] || [], "ATHLETICS"],
    [gameBox, G[gender.value] || [], "GAMES"],
  ]) {
    box.replaceChildren();
    if (!gender.value) {
      box.textContent = "Choose gender first.";
      continue;
    }
    items.forEach((name) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      const span = document.createElement("span");
      label.className = "event";
      input.type = "checkbox";
      input.name = "selectedEvents";
      input.value = category + "|" + name;
      span.textContent = name;
      label.append(input, span);
      box.append(label);
      input.addEventListener("change", () => {
        updateEventLimits();
        if (category === "GAMES" && name === "Kabaddi") updateWeight();
      });
    });
  }
}

gender.addEventListener("change", () => {
  drawEvents();
  updateEventLimits();
});

function searchableSelect(cfg) {
  return window.IPSGM_SEARCH_SELECT(cfg);
}

const collegeInput = document.querySelector("#collegeSearch");
const collegeList = document.querySelector("#collegeOptions");
const branchInput = document.querySelector("#branchSearch");
const branchList = document.querySelector("#branchOptions");
const pin = document.querySelector("#pinNo");

const institution = document.querySelector("#institutionName");
const collegeCode = document.querySelector("#collegeCode");
const district = document.querySelector("#district");
const branchName = document.querySelector("#branchName");
const branchCode = document.querySelector("#branchCode");

const collegePicker = searchableSelect({
  input: collegeInput,
  list: collegeList,
  options: catalog.colleges,
  appendOther: true,
  otherPlaceholder: "Enter college name...",
  onChoose: (o) => {
    if (o.isOther) {
      institution.value = "";
      collegeCode.value = "OTHER";
    } else {
      institution.value = o.name;
      collegeCode.value = o.code;
      district.value = o.district || "";
    }
  },
  onManualInput: (v) => {
    institution.value = v.trim();
    collegeCode.value = "OTHER";
  },
  onClear: () => {
    institution.value = "";
    collegeCode.value = "";
  },
});

const branchPicker = searchableSelect({
  input: branchInput,
  list: branchList,
  options: catalog.branches,
  appendOther: true,
  otherPlaceholder: "Enter diploma branch name...",
  onChoose: (o) => {
    if (o.isOther) {
      branchName.value = "";
      branchCode.value = "OTHER";
    } else {
      branchName.value = o.name;
      branchCode.value = o.code;
    }
  },
  onManualInput: (v) => {
    branchName.value = v.trim();
    branchCode.value = "OTHER";
  },
  onClear: () => {
    branchName.value = "";
    branchCode.value = "";
  },
});

const PIN_BRANCH_ALIASES = {
  CIV: ["C"],
  MEC: ["M"],
  AUT: ["A"],
  EEE: ["EE"],
  ECE: ["EC"],
  CME: ["CM", "CS"],
  CAI: ["CS"],
};

const branchMatchesPin = (code, pinBranch) =>
  pinBranch === code || (PIN_BRANCH_ALIASES[code] || []).includes(pinBranch);

function selectFromPin() {
  const match = pin.value
    .trim()
    .toUpperCase()
    .match(/^(\d{2})(\d{3})-?([A-Z]{1,3})-?(\d{3})$/);
  if (!match) return;

  const college = catalog.colleges.find((o) => o.code === match[2]);
  const branch = catalog.branches.find((o) =>
    branchMatchesPin(o.code, match[3])
  );

  if (college && !collegeInput.readOnly && collegeCode.value !== "OTHER") {
    collegeInput.value = college.name;
    institution.value = college.name;
    collegeCode.value = college.code;
    district.value = college.district || "";
  }
  if (branch && branchCode.value !== "OTHER") {
    branchInput.value = branch.name;
    branchName.value = branch.name;
    branchCode.value = branch.code;
  }
}

pin.addEventListener("input", () => {
  const err = document.querySelector(".registration-card > .error");
  if (err && /PIN/i.test(err.textContent)) err.remove();
  selectFromPin();
});
window.addEventListener("pageshow", (e) => {
  if (e.persisted) document.querySelector(".registration-card > .error")?.remove();
});

function validateStudentForm() {
  collegePicker.commitIfTyped();
  branchPicker.commitIfTyped();
  const form = document.querySelector("form");
  for (const el of form.querySelectorAll('input:not([type="checkbox"]), select')) {
    if (!el.checkValidity()) {
      el.reportValidity();
      el.focus();
      return false;
    }
  }
  const selected = [
    ...document.querySelectorAll('input[name="selectedEvents"]:checked'),
  ].map((x) => x.value);
  const aSel = selected.filter((x) => x.startsWith("ATHLETICS|"));
  const gCount = selected.filter((x) => x.startsWith("GAMES|")).length;
  const aLimit = gender.value === "GIRLS" ? 2 : 3;

  if (!aSel.length && !gCount) {
    alert("Select at least 1 Athletics event or 1 Game.");
    athBox.querySelector("input")?.focus();
    return false;
  }
  if (aSel.length > aLimit || gCount > 2) {
    alert(
      gender.value === "GIRLS"
        ? "Girls may select up to 2 Athletics events and up to 2 Games."
        : "Boys may select up to 3 Athletics events and up to 2 Games."
    );
    athBox.querySelector("input")?.focus();
    return false;
  }
  if (!institution.value || !collegeCode.value) {
    alert(
      "Choose your Polytechnic from the searchable dropdown list or enter it under Other."
    );
    collegeInput.focus();
    return false;
  }
  if (!branchName.value || !branchCode.value) {
    alert(
      "Choose your diploma branch from the searchable dropdown list or enter it under Other."
    );
    branchInput.focus();
    return false;
  }

  const m = pin.value
    .trim()
    .toUpperCase()
    .match(/^(\d{2})(\d{3})-?([A-Z]{1,3})-?(\d{3})$/);
  const collegeOk =
    collegeCode.value === "OTHER" || m?.[2] === collegeCode.value;
  const branchOk =
    branchCode.value === "OTHER" ||
    (m && branchMatchesPin(branchCode.value, m[3]));

  if (!m || !collegeOk || !branchOk) {
    alert(
      "Your selected Polytechnic and branch must match the college and branch codes in your PIN number."
    );
    pin.focus();
    return false;
  }
  return true;
}

document.querySelector("form").addEventListener("submit", (e) => {
  if (!validateStudentForm()) e.preventDefault();
});

(() => {
  const previewBtn = document.getElementById("previewStudentBtn");
  const layer = document.getElementById("studentPreview");
  const content = document.getElementById("studentPreviewContent");
  if (!previewBtn || !layer || !content) return;
  const val = (name) => document.querySelector(`[name="${name}"]`)?.value?.trim() || "—";
  const addSection = (title, items) => {
    const sec = document.createElement("section");
    sec.className = "preview-section";
    const h = document.createElement("h3");
    h.textContent = title;
    const ul = document.createElement("ul");
    items.forEach((t) => {
      const li = document.createElement("li");
      li.textContent = t;
      ul.append(li);
    });
    sec.append(h, ul);
    content.append(sec);
  };
  const closePreview = () => {
    layer.hidden = true;
    document.body.classList.remove("team-preview-open");
    previewBtn.focus();
  };
  previewBtn.addEventListener("click", () => {
    if (!validateStudentForm()) return;
    content.replaceChildren();
    addSection("Student details", [
      "Full name: " + val("fullName"),
      "Date of birth: " + val("dateOfBirth"),
      "Gender: " + (gender.options[gender.selectedIndex]?.text || val("gender")),
      "Mobile: " + val("mobile"),
      "College: " + (institution.value.trim() || "—"),
      "Diploma branch: " + (branchName.value.trim() || "—"),
      "District: " + val("district"),
      "Polytechnic PIN: " + val("pinNo").toUpperCase(),
      "Body weight (kg): " + val("bodyWeightKg"),
      "Competition stage: Regional Level · 28 Dec 2026 – 2 Jan 2027",
      "Registration fee: ₹400",
    ]);
    const events = [
      ...document.querySelectorAll('input[name="selectedEvents"]:checked'),
    ].map((x) => x.value.replace("|", ": "));
    addSection("Selected events", events.length ? events : ["None"]);
    layer.hidden = false;
    document.body.classList.add("team-preview-open");
    document.getElementById("closeStudentPreview")?.focus();
  });
  document.getElementById("closeStudentPreview")?.addEventListener("click", closePreview);
  document.getElementById("editStudentDetails")?.addEventListener("click", closePreview);
  layer.addEventListener("click", (e) => {
    if (e.target === layer) closePreview();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !layer.hidden) closePreview();
  });
})();

(() => {
  const form = document.querySelector("form[data-selected-events]");
  if (!form) return;

  try {
    const def = JSON.parse(
      sessionStorage.getItem("ipsgm_default_college") || "null"
    );
    if (def?.name) {
      const matched =
        catalog.colleges.find((c) => c.name === def.name) || def;
      if (!collegeInput.value && !institution.value) {
        collegeInput.value = matched.name;
        institution.value = matched.name;
        collegeCode.value = matched.code || "OTHER";
        if (matched.district && !district.value) {
          district.value = matched.district;
        }
      }
      if (institution.value === matched.name) {
        if (!collegeCode.value && matched.code) {
          collegeCode.value = matched.code;
        }
        collegeInput.readOnly = true;
        collegeInput.setAttribute("aria-readonly", "true");
      }
    }
  } catch {}

  if (institution.value && !collegeInput.readOnly) {
    const foundCol = catalog.colleges.find(
      (c) => c.name === institution.value
    );
    if (foundCol) {
      collegeCode.value = foundCol.code;
    } else {
      collegeCode.value = "OTHER";
      collegePicker.setManual(true);
    }
  }

  if (branchName.value) {
    const foundBr = catalog.branches.find((b) => b.name === branchName.value);
    if (foundBr) {
      branchCode.value = foundBr.code;
    } else {
      branchCode.value = "OTHER";
      branchPicker.setManual(true);
    }
  }

  if (pin.value) selectFromPin();

  if (gender.value) {
    drawEvents();
    const saved = JSON.parse(form.dataset.selectedEvents || "[]");
    document
      .querySelectorAll('input[name="selectedEvents"]')
      .forEach((cb) => {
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
    if (!hint) {
      hint = document.createElement("small");
      hint.className = "field-err";
      el.parentElement.append(hint);
    }
    hint.textContent = msg;
    hint.hidden = !msg;
  };

  const mob = document.querySelector('input[name="mobile"]');
  if (mob) {
    mob.addEventListener("input", () => {
      mob.value = mob.value.replace(/\D/g, "").slice(0, 10);
      showMsg(
        mob,
        mob.value && !/^[6-9][0-9]{9}$/.test(mob.value)
          ? "Enter a valid 10-digit mobile number starting with 6–9."
          : ""
      );
    });
  }

  const dob = document.querySelector('input[name="dateOfBirth"]');
  if (dob) {
    dob.addEventListener("change", () => {
      if (!dob.value) return showMsg(dob, "");
      const d = new Date(dob.value + "T00:00:00Z");
      const msg =
        d <= new Date("2005-06-01T00:00:00Z")
          ? "Not eligible: participant must be under 21 years as of 1 June 2026."
          : d >= new Date("2026-06-01T00:00:00Z")
            ? "Enter a valid date of birth."
            : "";
      showMsg(dob, msg);
    });
  }

  if (weightInput) {
    const checkWeight = () => {
      if (!weightInput.value) return showMsg(weightInput, "");
      const w = Number(weightInput.value);
      const kab = !!gameBox.querySelector(
        'input[value="GAMES|Kabaddi"]:checked'
      );
      showMsg(
        weightInput,
        w <= 0 || w > (kab ? 80 : 200)
          ? kab
            ? "Kabaddi body weight must be between 1 and 80 kg."
            : "Enter a valid body weight (1–200 kg)."
          : ""
      );
    };
    weightInput.addEventListener("input", checkWeight);
    gameBox.addEventListener("change", checkWeight);
  }
})();
