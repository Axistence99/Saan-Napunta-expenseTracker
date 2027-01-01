/**
 * Saan Napunta? — expense tracker
 *
 * Rendering pipeline:
 *   storage (async)  ->  aggregate cache  ->  render
 *
 * - Skeleton shaders cover any frame where aggregates are not cached yet.
 * - Mutations render optimistically and roll back if the write fails.
 * - Aggregates are memoised per month and invalidated by a data version counter.
 */

const ENTRIES_KEY = "saan-napunta-entries";
const CONFIG_KEY = "saan-napunta-config";
const SCHEMA_VERSION = 4;
/**
 * Locked to the Philippine peso for now. The config field and every formatting path stay
 * currency-aware, so enabling more later means extending this list and restoring the
 * picker — no changes to storage, sync or the aggregate cache.
 */
const CURRENCY = "\u20b1";
const CURRENCIES = [CURRENCY];
const THEMES = {
  gradient: "Goldrora",
  monochrome: "Monochrome",
  cash: "Philippine Cash",
  light: "Light",
  dark: "Dark"
};
const THEME_COLORS = {
  gradient: "#07050b",
  monochrome: "#050505",
  cash: "#061116",
  light: "#eee8de",
  dark: "#07080b"
};

const DEFAULT_CONFIG = {
  schemaVersion: SCHEMA_VERSION,
  firstName: "",
  lastName: "",
  birthdate: "",
  province: "",
  sexAtBirth: "",
  occupation: "",
  name: "", // legacy display name, kept in sync with firstName
  budget: 0,          // legacy single budget, retained for storage compatibility
  budgetPeriod: "month",
  budgetDefaults: { day: 0, week: 0, month: 0, year: 0 }, // independent defaults for each scope
  budgets: {}, // exact-period budgets keyed by range, e.g. "m:2026-08" or "d:2026-08-23"
  currency: CURRENCY,
  theme: "cash",
  lastScope: "month",
  weekStart: 1,
  onboarded: false
};

const PERIODS = {
  day: { label: "Daily", noun: "today", window: "Today", perDay: 1 },
  week: { label: "Weekly", noun: "this week", window: "This week", perDay: 7 },
  month: { label: "Monthly", noun: "this month", window: "This month", perDay: 30.44 },
  year: { label: "Yearly", noun: "this year", window: "This year", perDay: 365.25 }
};
const WRITE_LATENCY_MS = 90;
const CACHE_LIMIT = 24;

/** 24x24 stroke icon paths, rendered with currentColor. */
const ICONS = {
  food: '<path d="M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M17.5 3c-1.6 1.4-2.5 3.4-2.5 5.5 0 1.6.7 2.5 2.5 2.5V3ZM17.5 11v10"/>',
  transport: '<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9H4V6ZM4 15h16v2a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-2ZM4 9h16M7.5 18v2M16.5 18v2"/>',
  bills: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/>',
  load: '<path d="M4 20v-3M9 20v-7M14 20v-11M19 20V4"/>',
  groceries: '<path d="M3 4h2l2.4 10.4a2 2 0 0 0 2 1.6h7.2a2 2 0 0 0 2-1.6L21 8H6M10.5 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM17.5 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"/>',
  school: '<path d="M12 4 2 9l10 5 10-5-10-5ZM6 12v4c0 1.6 2.7 3 6 3s6-1.4 6-3v-4"/>',
  health: '<path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 8v8M8 12h8"/>',
  fun: '<path d="M6 8h12a4 4 0 0 1 4 4v1a3 3 0 0 1-5.2 2L15 14H9l-1.8 1A3 3 0 0 1 2 13v-1a4 4 0 0 1 4-4ZM7 11v3M5.5 12.5h3M16 11h.01M18 13h.01"/>',
  other: '<path d="M20.6 13.4 13 21a1.4 1.4 0 0 1-2 0l-8-8V4h9l8.6 8.6a1.4 1.4 0 0 1 0 .8ZM7.5 7.5h.01"/>',
  settings: '<path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"/><path d="m19.4 14.6.9.5a1.5 1.5 0 0 1 .6 2l-1 1.7a1.5 1.5 0 0 1-2 .6l-.9-.5a7.6 7.6 0 0 1-1.8 1v1a1.5 1.5 0 0 1-1.5 1.5h-2A1.5 1.5 0 0 1 10.2 21v-1a7.6 7.6 0 0 1-1.8-1l-.9.5a1.5 1.5 0 0 1-2-.6l-1-1.7a1.5 1.5 0 0 1 .6-2l.9-.5a7.6 7.6 0 0 1 0-2.1l-.9-.5a1.5 1.5 0 0 1-.6-2l1-1.7a1.5 1.5 0 0 1 2-.6l.9.5a7.6 7.6 0 0 1 1.8-1V3a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 15.3 3v1a7.6 7.6 0 0 1 1.8 1l.9-.5a1.5 1.5 0 0 1 2 .6l1 1.7a1.5 1.5 0 0 1-.6 2l-.9.5a7.6 7.6 0 0 1 0 2.1Z"/>'
};

/** Renders an inline SVG for a named icon. */
function icon(name, size = 20) {
  const paths = ICONS[name] || ICONS.other;
  return `<svg class="icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
}

const CATEGORIES = [
  { id: "food", label: "Food" },
  { id: "transport", label: "Transport" },
  { id: "bills", label: "Bills" },
  { id: "load", label: "Load / Data" },
  { id: "groceries", label: "Groceries" },
  { id: "school", label: "School" },
  { id: "health", label: "Health" },
  { id: "fun", label: "Fun" },
  { id: "other", label: "Other" }
];


/**
 * All 82 Philippine provinces grouped by their 18 administrative regions
 * (PSGC, after the 2024 creation of the Negros Island Region), plus NCR, which is
 * not a province but is where a large share of users live.
 */
const PROVINCES = [
  ["National Capital Region", ["Metro Manila"]],
  ["Cordillera Administrative Region", ["Abra", "Apayao", "Benguet", "Ifugao", "Kalinga", "Mountain Province"]],
  ["Region I — Ilocos", ["Ilocos Norte", "Ilocos Sur", "La Union", "Pangasinan"]],
  ["Region II — Cagayan Valley", ["Batanes", "Cagayan", "Isabela", "Nueva Vizcaya", "Quirino"]],
  ["Region III — Central Luzon", ["Aurora", "Bataan", "Bulacan", "Nueva Ecija", "Pampanga", "Tarlac", "Zambales"]],
  ["Region IV-A — Calabarzon", ["Batangas", "Cavite", "Laguna", "Quezon", "Rizal"]],
  ["Mimaropa", ["Marinduque", "Occidental Mindoro", "Oriental Mindoro", "Palawan", "Romblon"]],
  ["Region V — Bicol", ["Albay", "Camarines Norte", "Camarines Sur", "Catanduanes", "Masbate", "Sorsogon"]],
  ["Region VI — Western Visayas", ["Aklan", "Antique", "Capiz", "Guimaras", "Iloilo"]],
  ["Negros Island Region", ["Negros Occidental", "Negros Oriental", "Siquijor"]],
  ["Region VII — Central Visayas", ["Bohol", "Cebu"]],
  ["Region VIII — Eastern Visayas", ["Biliran", "Eastern Samar", "Leyte", "Northern Samar", "Samar", "Southern Leyte"]],
  ["Region IX — Zamboanga Peninsula", ["Zamboanga del Norte", "Zamboanga del Sur", "Zamboanga Sibugay"]],
  ["Region X — Northern Mindanao", ["Bukidnon", "Camiguin", "Lanao del Norte", "Misamis Occidental", "Misamis Oriental"]],
  ["Region XI — Davao", ["Davao de Oro", "Davao del Norte", "Davao del Sur", "Davao Occidental", "Davao Oriental"]],
  ["Region XII — Soccsksargen", ["Cotabato", "Sarangani", "South Cotabato", "Sultan Kudarat"]],
  ["Region XIII — Caraga", ["Agusan del Norte", "Agusan del Sur", "Dinagat Islands", "Surigao del Norte", "Surigao del Sur"]],
  ["BARMM", ["Basilan", "Lanao del Sur", "Maguindanao del Norte", "Maguindanao del Sur", "Sulu", "Tawi-Tawi"]]
];

/** Insertion order drives the dropdown order in both the profile step and Settings. */
const OCCUPATIONS = {
  student: "Student",
  employee: "Employee",
  entrepreneur: "Entrepreneur",
  undisclosed: "Prefer not to say",
  na: "N/A"
};
const PROVINCE_SET = new Set(PROVINCES.flatMap(([, list]) => list));
const SEXES = { female: "Female", male: "Male", undisclosed: "Prefer not to say" };

/** Fills a <select> from an id-to-label map, with a leading placeholder. */
function fillOptions(select, map, selected = "", placeholder = "Select") {
  select.innerHTML = `<option value="">${placeholder}</option>`;
  Object.entries(map).forEach(([value, label]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    select.appendChild(option);
  });
  select.value = selected;
}

/** Fills a <select> with optgroup-ed provinces. */
function fillProvinces(select, selected = "") {
  select.innerHTML = '<option value="">Select your province</option>';
  PROVINCES.forEach(([region, list]) => {
    const group = document.createElement("optgroup");
    group.label = region;
    list.forEach((name) => {
      const option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      group.appendChild(option);
    });
    select.appendChild(group);
  });
  select.value = selected;
}

const $ = (id) => document.getElementById(id);
const catById = (id) => CATEGORIES.find((c) => c.id === id) || CATEGORIES[CATEGORIES.length - 1];

let config = { ...DEFAULT_CONFIG };
let entries = [];
let selectedCategory = "food";
let draftPhotos = [];
let editingId = null;
let entryDirty = false;
let recurringDraftId = null;
let lastRecurringNotificationDate = "";
let view = { scope: "month", anchor: todayKey() };
let ready = false;

/* ============================================================
   Storage — promise based so the UI never assumes it is instant
   ============================================================ */

/** Migrates the original single-budget profile into independent scope containers. */
function migrateConfigV1ToV2(raw) {
  const next = { ...raw };
  if (!next.budgetDefaults || typeof next.budgetDefaults !== "object") next.budgetDefaults = {};
  if (!next.budgets || typeof next.budgets !== "object") next.budgets = {};
  return { ...next, schemaVersion: 2 };
}

/** Adds the profile/theme fields introduced after the first budget migration. */
function migrateConfigV2ToV3(raw) {
  return {
    ...raw,
    birthdate: raw.birthdate || "",
    sexAtBirth: raw.sexAtBirth || "",
    theme: THEMES[raw.theme] ? raw.theme : "cash",
    schemaVersion: 3
  };
}

/** Adds the persisted Home range scope used as the next-launch landing view. */
function migrateConfigV3ToV4(raw) {
  return {
    ...raw,
    lastScope: SCOPES.includes(raw.lastScope) ? raw.lastScope : "month",
    schemaVersion: 4
  };
}

/** Runs every required migration in order and safely normalizes unknown version values. */
function migrateConfig(raw) {
  let next = raw && typeof raw === "object" ? { ...raw } : {};
  let version = Number.isInteger(Number(next.schemaVersion)) ? Number(next.schemaVersion) : 1;
  if (version < 2) {
    next = migrateConfigV1ToV2(next);
    version = 2;
  }
  if (version < 3) {
    next = migrateConfigV2ToV3(next);
    version = 3;
  }
  if (version < 4) next = migrateConfigV3ToV4(next);
  return { ...next, schemaVersion: SCHEMA_VERSION };
}

const storage = {
  readConfig() {
    try {
      const stored = JSON.parse(localStorage.getItem(CONFIG_KEY) || "{}");
      const raw = { ...DEFAULT_CONFIG, ...migrateConfig(stored) };
      return sanitiseConfig(raw);
    } catch {
      return { ...DEFAULT_CONFIG };
    }
  },

  readEntries() {
    try {
      const parsed = JSON.parse(localStorage.getItem(ENTRIES_KEY) || "[]");
      if (!Array.isArray(parsed)) return [];
      return parsed.map(normaliseEntry).filter(Boolean);
    } catch {
      return [];
    }
  },

  writeEntries(list) {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        try {
          localStorage.setItem(ENTRIES_KEY, JSON.stringify(list.map(stripRuntimeFlags)));
          resolve();
        } catch (error) {
          reject(error);
        }
      }, WRITE_LATENCY_MS);
    });
  },

  writeConfig(next) {
    return new Promise((resolve, reject) => {
      try {
        localStorage.setItem(CONFIG_KEY, JSON.stringify(next));
        resolve();
      } catch (error) {
        reject(error);
      }
    });
  }
};

/** Clamps independent daily, weekly, monthly and yearly default budgets. */
function sanitiseDefaults(raw) {
  const source = raw.budgetDefaults && typeof raw.budgetDefaults === "object" ? raw.budgetDefaults : {};
  const clean = { day: 0, week: 0, month: 0, year: 0 };
  SCOPES.forEach((scope) => {
    clean[scope] = clampNumber(source[scope], 0, LIMITS.maxBudget) ?? 0;
  });

  const legacy = clampNumber(raw.budget, 0, LIMITS.maxBudget) ?? 0;
  const legacyScope = PERIODS[raw.budgetPeriod] ? raw.budgetPeriod : "month";
  if (legacy > 0 && !SCOPES.some((scope) => clean[scope] > 0)) clean[legacyScope] = legacy;
  return clean;
}

/** Keeps only well-formed override keys with in-range amounts. */
function sanitiseBudgets(raw) {
  if (!raw || typeof raw !== "object") return {};
  const clean = {};
  Object.entries(raw).forEach(([key, value]) => {
    if (!/^[dwmy]:[\d-]+$/.test(key)) return;
    const amount = clampNumber(value, 0, LIMITS.maxBudget);
    if (amount !== null) clean[key] = amount;
  });
  return clean;
}

/** Anything stored can be edited by hand or arrive from another device; re-check it. */
function sanitiseConfig(raw) {
  const firstName = cleanText(raw.firstName || raw.name, LIMITS.name);
  return {
    schemaVersion: SCHEMA_VERSION,
    firstName: validateName(firstName, "x") ? "" : firstName,
    lastName: (() => {
      const value = cleanText(raw.lastName, LIMITS.name);
      return validateName(value, "x") ? "" : value;
    })(),
    name: validateName(firstName, "x") ? "" : firstName,
    birthdate: validateBirthdate(raw.birthdate) ? "" : raw.birthdate || "",
    province: PROVINCE_SET.has(raw.province) ? raw.province : "",
    sexAtBirth: SEXES[raw.sexAtBirth] ? raw.sexAtBirth : "",
    occupation: OCCUPATIONS[raw.occupation] ? raw.occupation : "",
    currency: CURRENCY,
    budget: clampNumber(raw.budget, 0, LIMITS.maxBudget) ?? 0,
    budgetPeriod: PERIODS[raw.budgetPeriod] ? raw.budgetPeriod : "month",
    budgetDefaults: sanitiseDefaults(raw),
    budgets: sanitiseBudgets(raw.budgets),
    theme: THEMES[raw.theme] ? raw.theme : "cash",
    lastScope: SCOPES.includes(raw.lastScope) ? raw.lastScope : "month",
    weekStart: Number(raw.weekStart) === 0 ? 0 : 1,
    onboarded: Boolean(raw.onboarded)
  };
}

/** Returns a persistable entry without optimistic UI-only flags. */
function stripRuntimeFlags({ pending, failed, ...rest }) {
  return rest;
}

/** Rejects impossible calendar dates instead of allowing JavaScript Date rollover. */
function isValidIsoDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(year, month - 1, day);
  return parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day;
}

/** Whitelists and validates every persisted or synchronized entry field. */
function normaliseEntry(entry) {
  if (!entry || typeof entry !== "object") return null;
  const id = String(entry.id || "");
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return null;
  const created = Number(entry.created || 0);
  const updatedAt = Number(entry.updatedAt || created || 0);
  if (!Number.isFinite(created) || !Number.isFinite(updatedAt) || created < 0 || updatedAt < 0) return null;

  if (entry.deleted === true) {
    return { id, created, deleted: true, updatedAt };
  }

  const amount = clampNumber(entry.amount, 0, LIMITS.maxAmount);
  const date = String(entry.date || "");
  if (amount === null || amount <= 0 || !isValidIsoDay(date)) return null;

  return {
    id,
    amount,
    category: catById(entry.category).id,
    merchant: cleanText(entry.merchant, LIMITS.merchant),
    item: cleanText(entry.item, LIMITS.item),
    note: cleanText(entry.note, LIMITS.note),
    date,
    spentTime: /^([01]\d|2[0-3]):[0-5]\d$/.test(entry.spentTime || "") ? entry.spentTime : "",
    created,
    updatedAt,
    deleted: false,
    photoCount: Math.trunc(clampNumber(entry.photoCount, 0, MAX_PHOTOS) ?? 0)
  };
}

/** Tombstones stay in storage so deletions propagate to other devices. */
function tombstone(entry) {
  return { id: entry.id, created: entry.created, deleted: true, updatedAt: Date.now() };
}

/** Entries excluding tombstones. */
function liveEntries() {
  return entries.filter((e) => !e.deleted);
}


/* ============================================================
   Input limits and validation
   ============================================================ */

const LIMITS = {
  minAge: 13,
  maxAge: 120,
  maxAmount: 10000000,     // 10M in one expense
  maxBudget: 100000000,    // 100M for a yearly budget
  entryPastYears: 10,      // how far back an expense may be dated
  maxPhotoBytes: 12 * 1024 * 1024,
  name: 32,
  item: 60,
  note: 200,
  merchant: 40
};

/** Letters (any script), marks, spaces and the punctuation real names use. */
const NAME_PATTERN = /^[\p{L}][\p{L}\p{M}'.\-\s]*$/u;

/** Returns today shifted backward by a whole number of years as an ISO date. */
function shiftYears(years) {
  const date = new Date();
  date.setFullYear(date.getFullYear() - years);
  return dayKey(date);
}

/** Collapses whitespace and strips control characters. */
function cleanText(value, max) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** Parses a finite number and clamps it to the accepted storage range. */
function clampNumber(value, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.min(max, Math.max(min, number));
}

/** Whole years between a date string and today; null when unparseable. */
function ageFrom(isoDay) {
  if (!isoDay) return null;
  const [year, month, day] = isoDay.split("-").map(Number);
  if (!year || !month || !day) return null;
  const birth = new Date(year, month - 1, day);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - year;
  const beforeBirthday =
    now.getMonth() < month - 1 || (now.getMonth() === month - 1 && now.getDate() < day);
  if (beforeBirthday) age -= 1;
  return age;
}

/** Validates optional birthdates against the supported age window. */
function validateBirthdate(value) {
  if (!value) return null; // optional
  if (!isValidIsoDay(value)) return "That date does not look right.";
  if (value > todayKey()) return "Birthdate cannot be in the future.";
  const age = ageFrom(value);
  if (age === null) return "That date does not look right.";
  if (age > LIMITS.maxAge) return `Please check the year — that is over ${LIMITS.maxAge} years ago.`;
  if (age < LIMITS.minAge) return `You need to be at least ${LIMITS.minAge} to use this app.`;
  return null;
}

/** Validates a profile name while allowing real-world letters and punctuation. */
function validateName(value, label) {
  if (!value) return null;
  if (value.length > LIMITS.name) return `${label} is too long.`;
  if (!NAME_PATTERN.test(value)) return `${label} can only contain letters, spaces, hyphens and apostrophes.`;
  return null;
}

/** Rejects missing, future or excessively old expense dates. */
function validateEntryDate(value) {
  if (!value) return "Pick a date.";
  if (!isValidIsoDay(value)) return "That date does not look right.";
  if (value > todayKey()) return "You cannot log an expense in the future.";
  if (value < shiftYears(LIMITS.entryPastYears)) {
    return `Expenses older than ${LIMITS.entryPastYears} years cannot be added.`;
  }
  return null;
}

/** Validates the editable time and prevents a future clock time when the date is today. */
function validateEntryTime(dateValue, timeValue) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(timeValue || "")) return "Pick a valid time.";
  if (dateValue === todayKey() && timeValue > currentTimeKey()) {
    return "You cannot log an expense at a future time.";
  }
  return null;
}

/** Parses and validates an expense or budget amount, returning either a value or error. */
function validateAmount(raw, { max = LIMITS.maxAmount, allowZero = false } = {}) {
  const value = Number(raw);
  if (!Number.isFinite(value)) return { error: "Enter a number." };
  if (value < 0) return { error: "Amount cannot be negative." };
  if (!allowZero && value <= 0) return { error: "Enter an amount greater than zero." };
  if (value > max) return { error: `That is over the ${money(max)} limit.` };
  return { value: Math.round(value * 100) / 100 };
}

/** Marks a field invalid and shows the reason underneath it. */
function setFieldError(field, message) {
  const node = typeof field === "string" ? $(field) : field;
  if (!node) return;
  node.classList.toggle("invalid", Boolean(message));
  node.setAttribute("aria-invalid", String(Boolean(message)));

  const holder = node.closest("label") || node.parentElement;
  let hint = holder?.querySelector(":scope > .field-error");
  if (message) {
    if (!hint) {
      hint = document.createElement("span");
      hint.className = "field-error";
      hint.setAttribute("role", "alert");
      holder.appendChild(hint);
    }
    hint.textContent = message;
  } else if (hint) {
    hint.remove();
  }
}

/** Removes all validation messages and invalid styling inside a form section. */
function clearFieldErrors(scope) {
  scope.querySelectorAll(".field-error").forEach((node) => node.remove());
  scope.querySelectorAll(".invalid").forEach((node) => {
    node.classList.remove("invalid");
    node.removeAttribute("aria-invalid");
  });
}

/** Applies min/max attributes so the native pickers cannot offer bad values. */
function applyInputLimits() {
  const birthdate = $("birthdate");
  birthdate.max = shiftYears(LIMITS.minAge);
  birthdate.min = shiftYears(LIMITS.maxAge);
  const profileBirthdate = $("birthdateProfileInput");
  profileBirthdate.max = shiftYears(LIMITS.minAge);
  profileBirthdate.min = shiftYears(LIMITS.maxAge);

  const entryDate = $("dateInput");
  entryDate.max = todayKey();
  entryDate.min = shiftYears(LIMITS.entryPastYears);

  $("amountInput").max = String(LIMITS.maxAmount);
  $("onboardBudget").max = String(LIMITS.maxBudget);
  $("rangeBudgetInput").max = String(LIMITS.maxBudget);
  Object.values(PROFILE_BUDGET_FIELDS).forEach((id) => {
    $(id).max = String(LIMITS.maxBudget);
  });
  $("itemInput").maxLength = LIMITS.item;
  $("noteInput").maxLength = LIMITS.note;
  [$("firstName"), $("lastName"), $("firstNameInput"), $("lastNameInput")].forEach((node) => {
    node.maxLength = LIMITS.name;
  });
  syncTimeInputLimit();
}

/** Limits today's time picker to now while leaving past dates unrestricted. */
function syncTimeInputLimit() {
  const time = $("timeInput");
  if (!time) return;
  if ($("dateInput").value === todayKey()) time.max = currentTimeKey();
  else time.removeAttribute("max");
}

/* ============================================================
   Media store
   Photos live in their own bucket keyed by entry id. They are excluded from the ledger
   and therefore from sync: a receipt photo would exceed both the localStorage quota and
   a Firestore document limit.
   ============================================================ */

const MEDIA_KEY = "saan-napunta-media";
const MAX_PHOTOS = 3;
const MAX_EDGE_PX = 1200;
const JPEG_QUALITY = 0.72;

/** Only inline images are ever accepted, whatever storage happens to contain. */
function isPhoto(src) {
  return typeof src === "string" && src.startsWith("data:image/");
}

const media = {
  all() {
    try {
      return JSON.parse(localStorage.getItem(MEDIA_KEY) || "{}");
    } catch {
      return {};
    }
  },
  get(id) {
    return (this.all()[id] || []).filter(isPhoto);
  },
  set(id, photos) {
    photos = photos.filter(isPhoto);
    const bucket = this.all();
    if (photos.length) bucket[id] = photos;
    else delete bucket[id];
    try {
      localStorage.setItem(MEDIA_KEY, JSON.stringify(bucket));
      return true;
    } catch {
      return false;
    }
  },
  remove(id) {
    this.set(id, []);
  }
};

/** Downscales and re-encodes a picked image so a receipt costs about 100 KB, not 4 MB. */
function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read failed"));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("decode failed"));
      image.onload = () => {
        const scale = Math.min(1, MAX_EDGE_PX / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", JPEG_QUALITY));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ============================================================
   Budget periods
   ============================================================ */

function dayKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/* ============================================================
   View ranges — day / week / month / year
   ============================================================ */

const SCOPES = ["day", "week", "month", "year"];
const PROFILE_BUDGET_FIELDS = {
  day: "defaultBudgetDay",
  week: "defaultBudgetWeek",
  month: "defaultBudgetMonth",
  year: "defaultBudgetYear"
};
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];

/** Parses a local YYYY-MM-DD key without introducing UTC timezone shifts. */
function parseDay(key) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Returns a copy of a Date moved by the requested number of calendar days. */
function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

/** Finds the configured Sunday or Monday start for the week containing a date. */
function startOfWeek(date) {
  const weekStart = Number(config.weekStart) === 0 ? 0 : 1;
  const shift = (date.getDay() - weekStart + 7) % 7;
  return addDays(date, -shift);
}

/**
 * Describes the window a given scope covers around an anchor day.
 * `key` doubles as the aggregate-cache key and the budget-override key.
 */
function rangeFor(scope, anchorDay) {
  const anchor = parseDay(anchorDay);
  let start;
  let end;
  let key;
  let label;

  if (scope === "day") {
    start = anchor;
    end = anchor;
    key = `d:${dayKey(anchor)}`;
    label = prettyDay(dayKey(anchor));
  } else if (scope === "week") {
    start = startOfWeek(anchor);
    end = addDays(start, 6);
    key = `w:${dayKey(start)}`;
    const sameMonth = start.getMonth() === end.getMonth();
    label = sameMonth
      ? `${MONTH_NAMES[start.getMonth()].slice(0, 3)} ${start.getDate()}–${end.getDate()}, ${end.getFullYear()}`
      : `${MONTH_NAMES[start.getMonth()].slice(0, 3)} ${start.getDate()} – ${MONTH_NAMES[end.getMonth()].slice(0, 3)} ${end.getDate()}, ${end.getFullYear()}`;
  } else if (scope === "year") {
    start = new Date(anchor.getFullYear(), 0, 1);
    end = new Date(anchor.getFullYear(), 11, 31);
    key = `y:${anchor.getFullYear()}`;
    label = String(anchor.getFullYear());
  } else {
    start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
    key = `m:${monthKey(anchor)}`;
    label = `${MONTH_NAMES[anchor.getMonth()]} ${anchor.getFullYear()}`;
  }

  const startKey = dayKey(start);
  const endKey = dayKey(end);
  const today = todayKey();
  const totalDays = Math.round((end - start) / 86400000) + 1;
  const isCurrent = today >= startKey && today <= endKey;
  const elapsed = isCurrent
    ? Math.round((parseDay(today) - start) / 86400000) + 1
    : today > endKey
      ? totalDays
      : 0;

  return {
    scope,
    key,
    start: startKey,
    end: endKey,
    label,
    totalDays,
    elapsed: Math.max(1, elapsed),
    daysRemaining: Math.max(1, totalDays - Math.max(1, elapsed) + 1),
    isCurrent,
    isFuture: startKey > today
  };
}

/** Steps the anchor one whole period backwards or forwards. */
function shiftAnchor(scope, anchorDay, delta) {
  const anchor = parseDay(anchorDay);
  if (scope === "day") return dayKey(addDays(anchor, delta));
  if (scope === "week") return dayKey(addDays(anchor, delta * 7));
  if (scope === "year") return dayKey(new Date(anchor.getFullYear() + delta, anchor.getMonth(), 1));
  const shifted = new Date(anchor.getFullYear(), anchor.getMonth() + delta, 1);
  return dayKey(shifted);
}

/** Inclusive [start, end] day keys for the active budget window containing `date`. */
function periodWindow(period = config.budgetPeriod, date = new Date()) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const end = new Date(start);

  if (period === "week") {
    const weekStart = Number(config.weekStart) === 0 ? 0 : 1;
    const shift = (start.getDay() - weekStart + 7) % 7;
    start.setDate(start.getDate() - shift);
    end.setTime(start.getTime());
    end.setDate(start.getDate() + 6);
  } else if (period === "month") {
    start.setDate(1);
    end.setTime(new Date(date.getFullYear(), date.getMonth() + 1, 0).getTime());
  } else if (period === "year") {
    start.setMonth(0, 1);
    end.setTime(new Date(date.getFullYear(), 11, 31).getTime());
  }

  const totalDays = Math.round((end - start) / 86400000) + 1;
  const elapsed = Math.min(totalDays, Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()) - start) / 86400000) + 1);
  // daysRemaining counts today, so "1 day left" on the final day reads correctly.
  const daysRemaining = Math.max(1, totalDays - elapsed + 1);
  return {
    start: dayKey(start),
    end: dayKey(end),
    totalDays,
    elapsed,
    daysRemaining,
    isLastDay: daysRemaining === 1
  };
}

/** Spend inside the active budget window plus the values the meter needs. */
function periodStats() {
  const period = config.budgetPeriod || "month";
  const meta = PERIODS[period] || PERIODS.month;
  const win = periodWindow(period);
  const list = liveEntries().filter((e) => e.date >= win.start && e.date <= win.end);
  const total = list.reduce((acc, e) => acc + Number(e.amount), 0);
  const budget = Number(config.budget) || 0;

  return {
    period,
    meta,
    window: win,
    list,
    total,
    budget,
    left: budget - total,
    ratio: budget > 0 ? Math.min(1, total / budget) : 0,
    safePerDay: budget > 0 ? (budget - total) / win.daysRemaining : 0,
    today: liveEntries().filter((e) => e.date === todayKey()).reduce((a, e) => a + Number(e.amount), 0)
  };
}

/**
 * Resolves an exact-period custom budget first, then the default for that same scope.
 * Defaults never convert across scopes: daily cannot become weekly, monthly or yearly.
 */
function budgetForRange(range) {
  const custom = Number((config.budgets || {})[range.key]) || 0;
  if (custom > 0) return { amount: custom, source: "custom" };
  const fallback = Number((config.budgetDefaults || {})[range.scope]) || 0;
  return fallback > 0
    ? { amount: fallback, source: "default" }
    : { amount: 0, source: "none" };
}

/** Writes or removes one exact-period budget, then repaints and persists config. */
async function setRangeBudget(rangeKey, amount) {
  const budgets = { ...(config.budgets || {}) };
  if (amount === null) delete budgets[rangeKey];
  else budgets[rangeKey] = amount;
  config = { ...config, budgets };
  invalidate();
  render({ allowSkeleton: false });
  await storage.writeConfig(config);
}

/* ============================================================
   Aggregate cache
   ============================================================ */

let dataVersion = 0;
const aggregateCache = new Map();
const cacheStats = { hits: 0, misses: 0 };

/** Advances the data version and clears cached aggregates after a ledger mutation. */
function invalidate() {
  dataVersion += 1;
  aggregateCache.clear();
}

/** Memoised per (range key, dataVersion). Ranges are day, week, month or year. */
function aggregatesFor(range) {
  const cacheKey = `${range.key}|${dataVersion}`;
  if (aggregateCache.has(cacheKey)) {
    cacheStats.hits += 1;
    const cached = aggregateCache.get(cacheKey);
    aggregateCache.delete(cacheKey);
    aggregateCache.set(cacheKey, cached);
    return cached;
  }

  cacheStats.misses += 1;
  const list = liveEntries()
    .filter((e) => e.date >= range.start && e.date <= range.end)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.created - a.created));

  const total = list.reduce((acc, e) => acc + Number(e.amount), 0);
  const byDay = new Map();
  const byMonth = new Map();

  list.forEach((entry) => {
    const amount = Number(entry.amount);
    byDay.set(entry.date, (byDay.get(entry.date) || 0) + amount);
    const m = entry.date.slice(0, 7);
    byMonth.set(m, (byMonth.get(m) || 0) + amount);
  });

  const value = {
    range,
    list,
    total,
    byDay,
    byMonth,
    today: byDay.get(todayKey()) || 0,
    dailyAverage: total / Math.max(1, range.isCurrent ? range.elapsed : range.totalDays),
    computedAt: Date.now()
  };

  aggregateCache.set(cacheKey, value);
  if (aggregateCache.size > CACHE_LIMIT) {
    aggregateCache.delete(aggregateCache.keys().next().value);
  }
  return value;
}

/** Checks whether aggregates for the current data version and range are warm. */
function isCached(range) {
  return aggregateCache.has(`${range.key}|${dataVersion}`);
}

/** Warms the adjacent periods while the browser is idle so stepping through is instant. */
function prefetchNeighbours(range) {
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 200));
  idle(() => {
    [-1, 1].forEach((delta) => {
      aggregatesFor(rangeFor(range.scope, shiftAnchor(range.scope, view.anchor, delta)));
    });
  });
}

/* ============================================================
   Helpers
   ============================================================ */

function monthKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

/** Returns the browser-local current day as YYYY-MM-DD. */
function todayKey() {
  const now = new Date();
  return `${monthKey(now)}-${String(now.getDate()).padStart(2, "0")}`;
}

/** Returns the browser-local current clock time as a 24-hour HH:MM form value. */
function currentTimeKey() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

/** Converts a stored 24-hour HH:MM time into the device's readable local clock format. */
function prettyTime(value) {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value || "")) return "";
  const [hour, minute] = value.split(":").map(Number);
  return new Date(2000, 0, 1, hour, minute).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit"
  });
}

/** Formats a numeric value using the locked Philippine peso symbol. */
function money(value) {
  return config.currency + Number(value || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

/** Turns YYYY-MM into a localized full month and year label. */
function prettyMonth(key) {
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleString(undefined, { month: "long", year: "numeric" });
}

/** Turns YYYY-MM-DD into Today, Yesterday or a compact localized date. */
function prettyDay(key) {
  const [year, month, day] = key.split("-").map(Number);
  if (key === todayKey()) return "Today";
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (key === `${monthKey(yesterday)}-${String(yesterday.getDate()).padStart(2, "0")}`) return "Yesterday";
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric"
  });
}

/** Escapes untrusted text before inserting it into an HTML template string. */
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
}

/** Updates the hidden live region for screen-reader status announcements. */
function announce(message) {
  $("status").textContent = message;
}

/** Displays a temporary status message and replaces any previous toast. */
function toast(message, tone = "info") {
  document.querySelector(".toast")?.remove();
  const node = document.createElement("p");
  node.className = `toast ${tone}`;
  node.textContent = message;
  document.body.appendChild(node);
  setTimeout(() => node.remove(), 2400);
  announce(message);
}

/* ============================================================
   Tooltips — one floating node, delegated, keyboard accessible
   ============================================================ */

const tooltip = (() => {
  const node = document.createElement("div");
  node.className = "tooltip";
  node.setAttribute("role", "tooltip");
  node.id = "app-tooltip";
  node.hidden = true;
  document.body.appendChild(node);

  let anchor = null;

  /** Positions and reveals the reusable tooltip for a target element. */
function show(target) {
    const text = target.getAttribute("data-tip");
    if (!text) return;
    anchor = target;
    node.textContent = text;
    node.hidden = false;
    target.setAttribute("aria-describedby", node.id);

    const rect = target.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    const margin = 10;
    let left = rect.left + rect.width / 2 - box.width / 2;
    left = Math.max(margin, Math.min(left, window.innerWidth - box.width - margin));
    let top = rect.top - box.height - 8;
    node.classList.toggle("below", top < margin);
    if (top < margin) top = rect.bottom + 8;

    node.style.left = `${Math.round(left)}px`;
    node.style.top = `${Math.round(top)}px`;
  }

  /** Hides the reusable tooltip and clears its current owner. */
function hide() {
    node.hidden = true;
    anchor?.removeAttribute("aria-describedby");
    anchor = null;
  }

  document.addEventListener("pointerover", (event) => {
    const target = event.target.closest("[data-tip]");
    if (target) show(target);
    else if (anchor && !anchor.contains(event.target)) hide();
  });
  document.addEventListener("focusin", (event) => {
    const target = event.target.closest("[data-tip]");
    if (target) show(target);
  });
  document.addEventListener("focusout", hide);
  document.addEventListener("pointerdown", (event) => {
    // Touch input has no hover state, so a tap reveals the tooltip briefly.
    const target = event.target.closest("[data-tip]");
    if (target && event.pointerType === "touch") {
      show(target);
      setTimeout(hide, 2200);
    } else {
      hide();
    }
  });
  window.addEventListener("scroll", hide, { passive: true });

  return { hide };
})();

/* ============================================================
   Skeleton shaders
   ============================================================ */

function bar(width, height = 14, radius = 8) {
  return `<span class="sk" style="width:${width};height:${height}px;border-radius:${radius}px"></span>`;
}

/** Draws shimmer placeholders while stored data or aggregates are loading. */
function paintSkeleton() {
  $("monthTotal").innerHTML = bar("62%", 40, 12);
  $("budgetLeft").innerHTML = bar("120px", 11);
  $("budgetCap").innerHTML = bar("90px", 11);
  $("budgetFill").style.width = "0%";
  ["todayTotal", "entryCount"].forEach((id) => {
    $(id).innerHTML = bar("70%", 16);
  });

  $("entriesEmpty").hidden = true;
  $("entries").innerHTML = [1, 2, 3, 4]
    .map(
      () => `<li class="sk-row entry">
        <span class="sk sk-dot"></span>
        <span class="meta">${bar("58%", 13)}${bar("38%", 10)}</span>
        <span class="value">${bar("58px", 13)}</span>
      </li>`
    )
    .join("");
}

/* ============================================================
   Rendering
   ============================================================ */

function renderRangeNav(range) {
  document.querySelectorAll("#scopeTabs button").forEach((tab) => {
    const active = tab.dataset.scope === view.scope;
    tab.setAttribute("aria-selected", String(active));
    tab.classList.toggle("on", active);
  });

  $("monthLabel").textContent = range.isCurrent
    ? { day: "Today", week: "This week", month: "This month", year: "This year" }[range.scope]
    : range.label;
  $("monthLabel").setAttribute("data-tip", `${range.label} · ${range.start} to ${range.end}`);

  // Never navigate into a period that has not started yet.
  const nextRange = rangeFor(range.scope, shiftAnchor(range.scope, view.anchor, 1));
  $("rangeNext").disabled = nextRange.isFuture;
  $("rangeToday").hidden = range.isCurrent;
}

/** Renders the active range total, budget meter, greeting and compact statistics. */
function renderSummary(agg) {
  const greeting = $("greeting");
  if (greeting) {
    const who = config.firstName || config.name || "";
    greeting.innerHTML = who ? `Hi, <b>${escapeHtml(who)}</b>` : "";
    greeting.hidden = !who;
    if (who) {
      greeting.setAttribute(
        "data-tip",
        [[config.firstName, config.lastName].filter(Boolean).join(" "), config.province,
          OCCUPATIONS[config.occupation]].filter(Boolean).join(" · ") + " — edit in Profile"
      );
    }
  }

  const range = agg.range;
  renderRangeNav(range);

  $("monthTotal").textContent = money(agg.total);
  $("monthTotal").setAttribute(
    "data-tip",
    `${agg.list.length} ${agg.list.length === 1 ? "entry" : "entries"} in ${range.label} · cache ${cacheStats.hits} hits / ${cacheStats.misses} recomputes`
  );
  $("rangeCount").textContent = agg.list.length
    ? `${agg.list.length} in ${range.label}`
    : "";

  $("todayTotal").textContent = money(agg.today);
  $("entryCount").textContent = String(agg.list.length);
  $("todayTotal").parentElement.setAttribute("data-tip", `Spent so far on ${prettyDay(todayKey())}`);
  $("entryCount").parentElement.setAttribute("data-tip", `Expenses recorded in ${range.label}`);

  const { amount: budget, source } = budgetForRange(range);
  const fill = $("budgetFill");
  const track = fill.parentElement;
  const meter = $("budgetMeter");
  const scopeWord = { day: "today", week: "this week", month: "this month", year: "this year" }[range.scope];
  const budgetButton = $("editRangeBudget");
  budgetButton.classList.toggle("budget-cta", source === "none");
  budgetButton.textContent = source === "custom"
    ? `Custom budget for ${range.label} — change`
    : source === "default"
      ? `Set a custom budget for ${range.label}`
      : `SET A BUDGET FOR THIS ${range.scope.toUpperCase()}`;

  if (budget <= 0) {
    fill.style.width = "0%";
    track.classList.remove("over");
    $("budgetLeft").textContent = "No budget set";
    $("budgetCap").textContent = "No custom or default budget";
    meter.setAttribute("data-tip", `No budget applies to ${range.label}`);
    return;
  }

  const ratio = Math.min(1, agg.total / budget);
  fill.style.width = `${ratio * 100}%`;
  track.classList.toggle("over", agg.total > budget);

  const left = budget - agg.total;
  $("budgetLeft").innerHTML = left >= 0
    ? `${money(left)} left ${range.isCurrent ? scopeWord : ""}`.trim()
    : `<span class="over">${money(Math.abs(left))} over budget</span>`;
  // Keep the meter clean: default amounts are configured in Profile and do not need a
  // repeated "Default ₱…" label on every Home view. Exact custom amounts stay visible.
  $("budgetCap").textContent = source === "custom" ? `Custom ${money(budget)}` : "";

  const perDay = left / range.daysRemaining;
  meter.setAttribute(
    "data-tip",
    left >= 0
      ? `${Math.round((agg.total / budget) * 100)}% used · ${money(agg.total)} of ${money(budget)} for ${range.label}` +
        (range.isCurrent && range.scope !== "day"
          ? range.daysRemaining === 1
            ? ` · last day · ${money(left)} to spend`
            : ` · ${range.daysRemaining} days left · ${money(Math.max(0, perDay))}/day to stay under`
          : "") +
        (source === "custom" ? " · custom for this exact period" : ` · default for each ${range.scope}`)
      : `${money(Math.abs(left))} over the ${money(budget)} budget for ${range.label}`
  );
}

const PHOTO_ICON =
  '<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" ' +
  'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  '<rect x="3" y="6" width="18" height="14" rx="2"/><circle cx="12" cy="13" r="3.2"/>' +
  '<path d="M8 6l1.5-2h5L16 6"/></svg>';

let photoPeekId = null;

/** Shows attached receipt thumbnails beside a hovered row or as a touch-friendly modal. */
function showPhotoPeek(entry, anchor, modal = false) {
  const photos = media.get(entry.id);
  if (!photos.length) return false;

  photoPeekId = entry.id;
  const peek = $("photoPeek");
  const card = peek.querySelector(".photo-peek-card");
  peek.classList.toggle("modal", modal);
  card.setAttribute("aria-modal", String(modal));
  $("photoPeekLabel").textContent = entry.item || catById(entry.category).label;
  const grid = $("photoPeekGrid");
  grid.innerHTML = "";

  photos.forEach((src, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "photo-peek-thumb";
    button.setAttribute("aria-label", `Open attached photo ${index + 1}`);
    const image = document.createElement("img");
    image.src = src;
    image.alt = `Attached expense photo ${index + 1}`;
    button.appendChild(image);
    button.addEventListener("click", () => openLightbox(src));
    grid.appendChild(button);
  });

  tooltip.hide();
  peek.hidden = false;
  if (modal) {
    document.body.classList.add("photo-peek-open");
    setTimeout(() => $("closePhotoPeek").focus(), 0);
  } else if (anchor) {
    const target = anchor.getBoundingClientRect();
    const width = Math.min(310, window.innerWidth - 24);
    card.style.left = `${Math.max(12, Math.min(window.innerWidth - width - 12, target.left))}px`;
    card.style.top = `${target.top > 230 ? Math.max(12, target.top - 206) : Math.min(window.innerHeight - 190, target.bottom + 8)}px`;
  }
  return true;
}

/** Closes the hover preview or long-press modal and clears temporary positioning. */
function closePhotoPeek() {
  const peek = $("photoPeek");
  if (peek.hidden) return;
  peek.hidden = true;
  peek.classList.remove("modal");
  peek.querySelector(".photo-peek-card").removeAttribute("style");
  document.body.classList.remove("photo-peek-open");
  photoPeekId = null;
}

/** Adds desktop hover and touch long-press photo behavior without replacing normal row taps. */
function wireRecentPhotoPreview(button, entry) {
  let hoverTimer = null;
  let longPressTimer = null;
  let suppressNextClick = false;
  const hasLocalPhotos = () => entry.photoCount > 0 && media.get(entry.id).length > 0;

  button.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "mouse" || !hasLocalPhotos()) return;
    hoverTimer = setTimeout(() => showPhotoPeek(entry, button, false), 320);
  });
  button.addEventListener("pointerleave", () => {
    clearTimeout(hoverTimer);
    if (!$("photoPeek").classList.contains("modal") && photoPeekId === entry.id) closePhotoPeek();
  });
  button.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" || !hasLocalPhotos()) return;
    longPressTimer = setTimeout(() => {
      suppressNextClick = true;
      showPhotoPeek(entry, null, true);
      navigator.vibrate?.(18);
    }, 520);
  });
  ["pointerup", "pointercancel", "pointerleave"].forEach((type) => {
    button.addEventListener(type, () => clearTimeout(longPressTimer));
  });
  button.addEventListener("contextmenu", (event) => {
    if (suppressNextClick) event.preventDefault();
  });
  button.addEventListener("click", (event) => {
    if (suppressNextClick) {
      event.preventDefault();
      suppressNextClick = false;
      return;
    }
    openDetailSheet(entry.id);
  });
}

/** Renders active-range expenses grouped by day, or by month in Year view. */
function renderEntries(agg) {
  const target = $("entries");
  $("entriesEmpty").hidden = agg.list.length > 0;
  $("entriesEmpty").textContent = agg.range.isCurrent
    ? "Tap + to record your first expense."
    : `No expenses recorded in ${agg.range.label}.`;
  target.innerHTML = "";

  const groupByMonth = agg.range.scope === "year";
  let currentGroup = null;
  agg.list.forEach((entry) => {
    const groupKey = groupByMonth ? entry.date.slice(0, 7) : entry.date;
    if (groupKey !== currentGroup) {
      currentGroup = groupKey;
      const subtotal = groupByMonth ? agg.byMonth.get(groupKey) : agg.byDay.get(groupKey);
      const divider = document.createElement("li");
      divider.className = "day-divider";
      divider.innerHTML =
        `<span>${groupByMonth ? prettyMonth(groupKey) : prettyDay(groupKey)}</span>` +
        `<span>${money(subtotal || 0)}</span>`;
      target.appendChild(divider);
    }

    const meta = catById(entry.category);
    const li = document.createElement("li");
    li.className = entry.pending ? "row pending" : entry.failed ? "row failed" : "row";

    const title = entry.item || entry.merchant || meta.label;
    const subtitle = [
      entry.spentTime ? prettyTime(entry.spentTime) : "",
      entry.item && entry.merchant ? entry.merchant : "",
      entry.note
    ].filter(Boolean).join(" · ") || meta.label;

    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute(
      "data-tip",
      entry.pending
        ? "Saving to this device…"
        : [prettyDay(entry.date), meta.label, entry.merchant, entry.note]
            .filter(Boolean)
            .join(" · ") + " — tap to view"
    );
    button.innerHTML = `
      <span class="glyph">${icon(meta.id)}</span>
      <span class="meta">
        <b>${escapeHtml(title)}</b>
        <span>${entry.pending ? "Saving…" : escapeHtml(subtitle)}</span>
      </span>
      <span class="amount">${money(entry.amount)}${
        entry.photoCount ? `<small class="photo-badge">${PHOTO_ICON}${entry.photoCount}</small>` : ""
      }</span>`;
    wireRecentPhotoPreview(button, entry);
    li.appendChild(button);
    target.appendChild(li);
  });
}

/** Single entry point. Shows skeletons for any month whose aggregates are cold. */
function render({ allowSkeleton = true } = {}) {
  const range = rangeFor(view.scope, view.anchor);

  if (!ready || (allowSkeleton && !isCached(range))) {
    paintSkeleton();
    renderRangeNav(range);
    if (ready) requestAnimationFrame(() => paint(aggregatesFor(range)));
    return;
  }

  paint(aggregatesFor(range));
}

/** Paints every data-driven screen section from one aggregate result. */
function paint(agg) {
  renderSummary(agg);
  renderEntries(agg);
  syncRangeBudgetField(agg.range);
  $("amountSymbol").textContent = config.currency;
  $("weekStartSelect").value = String(config.weekStart);
  renderThemeOptions();
  $("firstNameInput").value = config.firstName || config.name || "";
  $("lastNameInput").value = config.lastName || "";
  if (!$("provinceInput").options.length) fillProvinces($("provinceInput"));
  $("provinceInput").value = config.province || "";
  if (!$("occupationInput").options.length) fillOptions($("occupationInput"), OCCUPATIONS);
  $("occupationInput").value = config.occupation || "";
  $("birthdateProfileInput").value = config.birthdate || "";
  $("sexAtBirthInput").value = config.sexAtBirth || "";
  SCOPES.forEach((scope) => {
    const amount = Number((config.budgetDefaults || {})[scope]) || 0;
    $(PROFILE_BUDGET_FIELDS[scope]).value = amount > 0 ? String(amount) : "";
  });
  renderRecordsView();
  renderProfileView();

  prefetchNeighbours(agg.range);
}

/* ============================================================
   Entry sheet
   ============================================================ */

/* ============================================================
   Expense detail
   ============================================================ */

let detailId = null;

/** Formats a stored millisecond timestamp for expense detail metadata. */
function formatStamp(ms) {
  if (!ms) return "";
  return new Date(ms).toLocaleString(undefined, {
    month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit"
  });
}

/** Formats the original record timestamp as a compact local clock time. */
function recordedTime(ms) {
  if (!ms) return "";
  return new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** Builds one escaped definition-list row for the expense detail sheet. */
function detailRow(term, value) {
  return `<div><dt>${escapeHtml(term)}</dt><dd>${escapeHtml(value)}</dd></div>`;
}

/** Loads one saved expense into the read-only detail sheet. */
function openDetailSheet(id) {
  const entry = entries.find((e) => e.id === id);
  if (!entry || entry.deleted) return;
  if (entry.pending) {
    toast("Still saving that one — try again in a moment.");
    return;
  }

  detailId = id;
  const meta = catById(entry.category);

  $("detailTitle").textContent = entry.item || entry.merchant || meta.label;
  $("detailIcon").innerHTML = icon(meta.id, 22);
  $("detailAmount").textContent = money(entry.amount);

  const rows = [
    ["Category", meta.label],
    ["Date", prettyDay(entry.date)]
  ];
  if (entry.spentTime) rows.push(["Time of spending", prettyTime(entry.spentTime)]);
  if (entry.merchant) rows.push(["Where", entry.merchant]);
  if (entry.item) rows.push(["Item", entry.item]);
  rows.push(["Description", entry.note || "—"]);
  $("detailRows").innerHTML = rows.map(([t, v]) => detailRow(t, v)).join("");

  renderDetailPhotos(id);

  const edited = entry.updatedAt && entry.created && entry.updatedAt - entry.created > 60000;
  $("detailMeta").textContent = [
    entry.created ? `Added ${formatStamp(entry.created)}` : "",
    edited ? `Edited ${formatStamp(entry.updatedAt)}` : ""
  ].filter(Boolean).join(" · ");

  $("detailSheet").hidden = false;
}

/**
 * Photos come from storage, so the src is set as a property and checked for the data:
 * prefix rather than interpolated into markup, where a crafted value could break out.
 */
function renderDetailPhotos(id) {
  const photos = media.get(id);
  const wrap = $("detailPhotos");
  const grid = $("detailPhotoGrid");
  wrap.hidden = photos.length === 0;
  grid.innerHTML = "";

  photos.forEach((src, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "detail-photo";
    button.setAttribute("aria-label", `View photo ${index + 1}`);
    const img = document.createElement("img");
    img.src = src;
    img.alt = `Expense photo ${index + 1}`;
    button.appendChild(img);
    button.addEventListener("click", () => openLightbox(src));
    grid.appendChild(button);
  });
}

/** Closes the detail sheet and clears the selected detail ID. */
function closeDetailSheet() {
  $("detailSheet").hidden = true;
  detailId = null;
}

/** Shows one validated receipt image in the full-screen lightbox. */
function openLightbox(src) {
  $("lightboxImage").src = src;
  $("lightbox").hidden = false;
}

/** Closes the receipt lightbox and clears its image source. */
function closeLightbox() {
  $("lightbox").hidden = true;
  $("lightboxImage").removeAttribute("src");
}

$("closeDetail").addEventListener("click", closeDetailSheet);
$("lightboxClose").addEventListener("click", closeLightbox);
$("lightbox").addEventListener("click", (event) => {
  if (event.target !== $("lightboxImage")) closeLightbox();
});
$("closePhotoPeek").addEventListener("click", closePhotoPeek);
$("photoPeek").addEventListener("click", (event) => {
  if (event.target === $("photoPeek")) closePhotoPeek();
});
window.addEventListener("scroll", () => {
  if (!$("photoPeek").hidden && !$("photoPeek").classList.contains("modal")) closePhotoPeek();
}, { passive: true });

$("editFromDetail").addEventListener("click", () => {
  const id = detailId;
  closeDetailSheet();
  openEntrySheet(id);
});

$("repeatFromDetail").addEventListener("click", () => {
  const originalEntry = entries.find((entry) => entry.id === detailId && !entry.deleted);
  if (!originalEntry || originalEntry.pending) return;

  closeDetailSheet();
  openEntrySheet();
  applyPurchaseDetails(originalEntry);
});

$("deleteFromDetail").addEventListener("click", () => {
  const id = detailId;
  if (!id) return;
  const entry = entries.find((e) => e.id === id);
  const what = entry?.item || catById(entry?.category).label;
  if (!confirm(`Delete "${what}" for ${money(entry.amount)}?`)) return;
  closeDetailSheet();
  commit(() => {
    entries = entries.map((e) => (e.id === id ? tombstone(e) : e));
    media.remove(id);
    return null;
  }, { success: "Entry deleted.", failure: "Delete failed — the entry is back." });
});

/** Builds category selection chips and marks the current draft category. */
function renderChips() {
  const wrap = $("categoryChips");
  wrap.innerHTML = "";
  CATEGORIES.forEach((cat) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.setAttribute("aria-pressed", String(cat.id === selectedCategory));
    chip.setAttribute("data-tip", `Tag this expense as ${cat.label}`);
    chip.innerHTML = `${icon(cat.id, 16)}${cat.label}`;
    chip.addEventListener("click", () => {
      if (selectedCategory !== cat.id) entryDirty = true;
      selectedCategory = cat.id;
      renderChips();
    });
    wrap.appendChild(chip);
  });
}

/** Repaints receipt thumbnails, remove actions and remaining photo capacity. */
function renderPhotoStrip() {
  const strip = $("photoStrip");
  strip.querySelectorAll(".photo-thumb").forEach((node) => node.remove());
  const adder = strip.querySelector(".photo-add");

  draftPhotos.forEach((src, index) => {
    const cell = document.createElement("div");
    cell.className = "photo-thumb";
    const img = document.createElement("img");
    img.src = src;                       // property, not markup: no escaping hazard
    img.alt = `Attached photo ${index + 1}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "photo-remove";
    remove.setAttribute("aria-label", `Remove photo ${index + 1}`);
    remove.innerHTML = "&times;";
    cell.append(img, remove);
    remove.addEventListener("click", () => {
      draftPhotos.splice(index, 1);
      entryDirty = true;
      renderPhotoStrip();
    });
    strip.insertBefore(cell, adder);
  });

  adder.hidden = draftPhotos.length >= MAX_PHOTOS;
  $("photoHint").textContent = draftPhotos.length
    ? `${draftPhotos.length}/${MAX_PHOTOS} · stays on this device`
    : "Receipts stay on this device";
}

function updateSavedPurchasesVisibility() {
  const hasSavedPurchases = !$("savedPurchaseSelect").disabled;
  const hasFrequentPurchases = $("frequentPurchases").childElementCount > 0;
  $("savedPurchasesSection").hidden = !hasSavedPurchases && !hasFrequentPurchases;
}

function updateSavedPurchaseActions() {
  const hasSelection = Boolean($("savedPurchaseSelect").value);
  $("savedPurchaseActions").hidden = !hasSelection;
}

function renderSavedPurchases(selectedId = "") {
  const select = $("savedPurchaseSelect");
  select.replaceChildren();

  try {
    const savedPurchases = window.SaanSavedPurchases.list();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = savedPurchases.length ? "Choose a purchase" : "No saved purchases yet";
    select.appendChild(placeholder);

    savedPurchases.forEach((purchase) => {
      const option = document.createElement("option");
      option.value = purchase.id;
      option.textContent = `${purchase.item} · ${money(purchase.amount)}`;
      select.appendChild(option);
    });
    select.value = selectedId;
    if (select.selectedIndex < 0) select.value = "";
    const hasSavedPurchases = savedPurchases.length > 0;
    select.disabled = !hasSavedPurchases;
  } catch (error) {
    const placeholder = document.createElement("option");
    placeholder.textContent = "Saved purchases unavailable";
    placeholder.value = "";
    select.appendChild(placeholder);
    select.disabled = true;
    $("savedPurchaseActions").hidden = true;
    toast("Could not read saved purchases on this device.", "error");
    console.error(error);
  }

  updateSavedPurchaseActions();
  updateSavedPurchasesVisibility();
}

function savePurchaseTemplate() {
  const item = cleanText($("itemInput").value, LIMITS.item);
  if (!item) {
    toast("Enter an item name to save this purchase.", "error");
    $("itemInput").focus();
    return;
  }

  const amountCheck = validateAmount($("amountInput").value);
  if (amountCheck.error) {
    toast(amountCheck.error, "error");
    $("amountInput").focus();
    return;
  }

  try {
    const savedPurchase = window.SaanSavedPurchases.save({
      item,
      amount: amountCheck.value,
      category: selectedCategory,
      note: cleanText($("noteInput").value, LIMITS.note)
    });
    renderSavedPurchases(savedPurchase.id);
    toast("Purchase saved on this device.", "ok");
  } catch (error) {
    toast(error.message || "Could not save this purchase.", "error");
  }
}

function applyPurchaseDetails(purchase) {
  $("amountInput").value = purchase.amount;
  $("itemInput").value = purchase.item;
  $("noteInput").value = purchase.note;
  selectedCategory = purchase.category;
  clearFieldErrors($("entryForm"));
  renderChips();
  refreshStepperState();
  entryDirty = true;
}

function getFrequentPurchases() {
  const purchasesByName = new Map();
  liveEntries().forEach((entry) => {
    if (!entry.item || entry.pending) return;
    const key = `${entry.item.toLocaleLowerCase()}|${entry.category}`;
    const existing = purchasesByName.get(key);
    if (!existing) {
      purchasesByName.set(key, { purchase: entry, count: 1 });
      return;
    }
    existing.count += 1;
    if (entry.date > existing.purchase.date ||
        (entry.date === existing.purchase.date && entry.created > existing.purchase.created)) {
      existing.purchase = entry;
    }
  });
  return [...purchasesByName.values()]
    .sort((first, second) => second.count - first.count)
    .map((result) => result.purchase);
}

function addPurchaseButton(container, purchase) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "chip";
  button.textContent = `${purchase.item} · ${money(purchase.amount)}`;
  button.addEventListener("click", () => {
    applyPurchaseDetails(purchase);
    $("itemSuggestionsSection").hidden = true;
  });
  container.appendChild(button);
}

function renderFrequentPurchases() {
  const container = $("frequentPurchases");
  container.replaceChildren();
  getFrequentPurchases().slice(0, 4).forEach((purchase) => {
    addPurchaseButton(container, purchase);
  });
  updateSavedPurchasesVisibility();
}

function renderItemSuggestions() {
  const container = $("itemSuggestions");
  const section = $("itemSuggestionsSection");
  const query = $("itemInput").value.trim().toLocaleLowerCase();
  container.replaceChildren();
  if (!query) {
    section.hidden = true;
    return;
  }

  let savedPurchases = [];
  try {
    savedPurchases = window.SaanSavedPurchases.list();
  } catch (error) {
    console.warn("Could not load saved purchases for suggestions", error);
  }
  const candidates = [...savedPurchases, ...getFrequentPurchases()];
  const seenNames = new Set();
  for (const purchase of candidates) {
    const name = purchase.item.toLocaleLowerCase();
    const key = `${name}|${purchase.category}`;
    if (!name.includes(query) || seenNames.has(key)) continue;
    seenNames.add(key);
    addPurchaseButton(container, purchase);
    if (seenNames.size === 5) break;
  }
  section.hidden = seenNames.size === 0;
}

function useSavedPurchase() {
  try {
    const selectedId = $("savedPurchaseSelect").value;
    const purchase = window.SaanSavedPurchases.list().find((saved) => saved.id === selectedId);
    if (!purchase) {
      renderSavedPurchases();
      toast("That saved purchase is no longer available.", "error");
      return;
    }

    applyPurchaseDetails(purchase);
  } catch (error) {
    toast("Could not read saved purchases on this device.", "error");
    console.error(error);
  }
}

function removeSavedPurchase() {
  const select = $("savedPurchaseSelect");
  if (!select.value) return;
  if (!confirm("Remove this saved purchase? Existing expenses won't be changed.")) return;

  try {
    window.SaanSavedPurchases.remove(select.value);
    renderSavedPurchases();
    toast("Saved purchase removed.", "ok");
  } catch (error) {
    toast("Could not remove this saved purchase.", "error");
    console.error(error);
  }
}

/** Opens a blank expense editor or prefills it from an existing record. */
function openEntrySheet(id = null) {
  editingId = id;
  const entry = id ? entries.find((e) => e.id === id) : null;
  if (entry?.pending) {
    toast("Still saving that one — try again in a moment.");
    return;
  }

  selectedCategory = entry ? entry.category : "food";
  draftPhotos = entry ? media.get(entry.id).slice() : [];

  $("entryTitle").textContent = entry ? "Edit expense" : "Add expense";
  $("amountInput").value = entry ? entry.amount : "";
  $("itemInput").value = entry?.item || "";
  $("noteInput").value = entry?.note || "";
  $("dateInput").value = entry ? entry.date : todayKey();
  $("timeInput").value = entry?.spentTime || (entry ? "" : currentTimeKey());
  syncTimeInputLimit();
  $("saveEntry").textContent = entry ? "Save changes" : "Save expense";
  $("deleteEntry").hidden = !entry;

  clearFieldErrors($("entryForm"));
  renderSavedPurchases();
  renderFrequentPurchases();
  $("itemSuggestionsSection").hidden = true;
  renderChips();
  renderQuickAmounts();
  refreshStepperState();
  renderPhotoStrip();
  entryDirty = false;
  recurringDraftId = null;
  $("recurringFrequency").value = "";
  $("recurringDisclosure").open = false;
  $("entrySheet").hidden = false;
  pushAppLayer("entry");
  setTimeout(() => {
    if ($("devBanner").hidden && !$("entrySheet").hidden) $("amountInput").focus();
  }, 60);
}

/** Closes the editor after the caller has handled any unsaved-draft decision. */
function closeEntrySheet() {
  $("entrySheet").hidden = true;
  tooltip.hide();
  editingId = null;
  draftPhotos = [];
  entryDirty = false;
  recurringDraftId = null;
}

/** Opens the theme-aware discard confirmation and moves focus to its safe action. */
function showDiscardChangesDialog() {
  $("discardChangesModal").hidden = false;
  document.body.classList.add("discard-dialog-open");
  setTimeout(() => $("keepEditing").focus(), 0);
}

/** Returns to the current expense draft without changing any entered values. */
function keepEditingExpense() {
  $("discardChangesModal").hidden = true;
  document.body.classList.remove("discard-dialog-open");
  setTimeout(() => $("amountInput").focus(), 0);
}

/** Discards the draft, closes the editor, and removes its temporary history entry. */
function discardExpenseChanges() {
  $("discardChangesModal").hidden = true;
  document.body.classList.remove("discard-dialog-open");
  const ownsHistory = history.state?.saanLayer === "entry";
  closeEntrySheet();
  if (ownsHistory) history.back();
}

/** Uses the editor's history entry so mobile Back and the close button behave identically. */
function closeEntryFromUi() {
  if (entryDirty) {
    showDiscardChangesDialog();
    return;
  }
  if (history.state?.saanLayer === "entry") history.back();
  else closeEntrySheet();
}

/** Removes a saved/deleted editor layer without asking to discard an already committed draft. */
function closeCommittedEntry() {
  const ownsHistory = history.state?.saanLayer === "entry";
  closeEntrySheet();
  if (ownsHistory) history.back();
}

/* ============================================================
   Optimistic mutations
   ============================================================ */

/**
 * Applies `mutate` to the in-memory list, repaints immediately, then persists.
 * If the write throws (quota, private mode) the previous list is restored.
 */
async function commit(mutate, { success, failure }) {
  const snapshot = entries.map((e) => ({ ...e }));
  const touchedId = mutate();
  invalidate();
  render({ allowSkeleton: false });

  try {
    await storage.writeEntries(entries);
    if (touchedId) {
      entries = entries.map((e) => (e.id === touchedId ? stripRuntimeFlags(e) : e));
      invalidate();
      render({ allowSkeleton: false });
    }
    if (success) toast(success, "ok");
    window.SaanSync?.notifyLocalChange();
    return true;
  } catch (error) {
    entries = snapshot;
    invalidate();
    render({ allowSkeleton: false });
    toast(failure || "Could not save — storage is full or blocked.", "error");
    console.error(error);
    return false;
  }
}

$("entryForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = $("entryForm");
  clearFieldErrors(form);

  const check = validateAmount($("amountInput").value);
  if (check.error) {
    setFieldError("amountInput", check.error);
    toast(check.error, "error");
    $("amountInput").focus();
    return;
  }
  const amount = check.value;

  const dateValue = $("dateInput").value || todayKey();
  const dateError = validateEntryDate(dateValue);
  if (dateError) {
    setFieldError("dateInput", dateError);
    toast(dateError, "error");
    $("dateInput").focus();
    return;
  }

  const timeValue = $("timeInput").value;
  const timeError = validateEntryTime(dateValue, timeValue);
  if (timeError) {
    setFieldError("timeInput", timeError);
    toast(timeError, "error");
    $("timeInput").focus();
    return;
  }

  // The merchant field is no longer captured; preserve whatever an existing record carries.
  const existing = editingId ? entries.find((e) => e.id === editingId) : null;
  const merchant = cleanText(existing?.merchant, LIMITS.merchant);
  const payload = {
    amount,
    category: selectedCategory,
    merchant,
    item: cleanText($("itemInput").value, LIMITS.item),
    note: cleanText($("noteInput").value, LIMITS.note),
    date: dateValue,
    spentTime: timeValue,
    photoCount: draftPhotos.length
  };

  const wasEditing = editingId;
  const completedRecurringId = recurringDraftId;
  const photos = draftPhotos.slice();
  view = { ...view, anchor: payload.date };
  closeCommittedEntry();

  commit(
    () => {
      if (wasEditing) {
        entries = entries.map((e) =>
          e.id === wasEditing ? { ...e, ...payload, updatedAt: Date.now(), pending: true } : e
        );
        savePhotos(wasEditing, photos);
        return wasEditing;
      }
      const id = `e${Date.now()}${Math.random().toString(16).slice(2, 6)}`;
      const now = Date.now();
      entries.push({ id, created: now, updatedAt: now, pending: true, ...payload });
      savePhotos(id, photos);
      if (navigator.vibrate) navigator.vibrate(25);
      return id;
    },
    {
      success: wasEditing
        ? "Expense updated."
        : `Recorded ${money(amount)}${merchant ? ` at ${merchant}` : ""}.`,
      failure: "Save failed — the entry was rolled back."
    }
  ).then((saved) => {
    if (!saved || !completedRecurringId) return;
    try {
      window.SaanRecurring.advance(completedRecurringId);
      renderRecurringExpenses();
    } catch (error) {
      toast("Expense saved, but its reminder could not be updated.", "error");
      console.error(error);
    }
  });
});

/** Photos live outside the ledger, so a quota failure must not cost the expense. */
function savePhotos(id, photos) {
  if (!photos.length) {
    media.remove(id);
    return;
  }
  if (!media.set(id, photos)) {
    toast("Expense saved, but there was no room for the photos.", "error");
    entries = entries.map((e) => (e.id === id ? { ...e, photoCount: 0 } : e));
  }
}

$("deleteEntry").addEventListener("click", () => {
  const id = editingId;
  if (!id) return;
  closeCommittedEntry();
  commit(() => {
    entries = entries.map((e) => (e.id === id ? tombstone(e) : e));
    media.remove(id);
    return null;
  }, { success: "Entry deleted.", failure: "Delete failed — the entry is back." });
});

/* ============================================================
   Settings and wiring
   ============================================================ */

/** Shows the blocking development disclosure once on every application start. */
function showDevelopmentNotice() {
  $("devBanner").hidden = false;
  document.body.classList.add("development-notice-open");
  setTimeout(() => $("dismissDevBanner").focus(), 0);
}

/** Acknowledges the disclosure for this page lifetime only. */
function dismissDevelopmentNotice() {
  $("devBanner").hidden = true;
  document.body.classList.remove("development-notice-open");
  if (!$("entrySheet").hidden) $("amountInput").focus();
}

$("dismissDevBanner").addEventListener("click", dismissDevelopmentNotice);

/* ---------- amount steppers ---------- */

const QUICK_AMOUNTS = [20, 50, 100, 500];

/** Steps by a sensible amount for the current value rather than a fixed 0.01. */
function amountStep(value) {
  if (value < 100) return 10;
  if (value < 1000) return 50;
  if (value < 10000) return 100;
  return 500;
}

/** Moves the amount up or down using a scale-appropriate step. */
function nudgeAmount(direction) {
  const field = $("amountInput");
  const current = Number(field.value) || 0;
  // Stepping down uses the band below the current value so 100 goes to 90, not 50.
  const step = amountStep(direction > 0 ? current : Math.max(0, current - 0.01));
  const next = Math.max(0, Math.min(LIMITS.maxAmount, Math.round((current + direction * step) * 100) / 100));
  field.value = next ? String(next) : "";
  entryDirty = true;
  setFieldError(field, null);
  refreshStepperState();
  if (navigator.vibrate) navigator.vibrate(8);
}

/** Disables amount controls when they reach zero or the configured maximum. */
function refreshStepperState() {
  const current = Number($("amountInput").value) || 0;
  $("amountDown").disabled = current <= 0;
  $("amountUp").disabled = current >= LIMITS.maxAmount;
}

/** Press and hold to repeat, accelerating after the first few steps. */
function bindHold(button, direction) {
  let timer = null;
  let delay = 380;

  const stop = () => {
    clearTimeout(timer);
    timer = null;
    delay = 380;
  };
  const tick = () => {
    nudgeAmount(direction);
    delay = Math.max(70, delay * 0.72);
    timer = setTimeout(tick, delay);
  };

  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    nudgeAmount(direction);
    timer = setTimeout(tick, delay);
  });
  ["pointerup", "pointerleave", "pointercancel", "blur"].forEach((type) =>
    button.addEventListener(type, stop)
  );
}

bindHold($("amountDown"), -1);
bindHold($("amountUp"), 1);
$("amountInput").addEventListener("input", refreshStepperState);

/** Creates the preset amount-addition buttons below the stepper. */
function renderQuickAmounts() {
  const wrap = $("quickAmounts");
  wrap.innerHTML = "";
  QUICK_AMOUNTS.forEach((value) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "quick-amount";
    chip.textContent = `+${money(value).replace(".00", "")}`;
    chip.setAttribute("data-tip", `Add ${money(value)} to the amount`);
    chip.addEventListener("click", () => {
      const current = Number($("amountInput").value) || 0;
      $("amountInput").value = String(Math.min(LIMITS.maxAmount, current + value));
      entryDirty = true;
      setFieldError($("amountInput"), null);
      refreshStepperState();
    });
    wrap.appendChild(chip);
  });
}

$("savedPurchaseSelect").addEventListener("change", () => {
  updateSavedPurchaseActions();
  if ($("savedPurchaseSelect").value) useSavedPurchase();
});
$("savePurchaseTemplate").addEventListener("click", savePurchaseTemplate);
$("removeSavedPurchase").addEventListener("click", removeSavedPurchase);

$("addButton").addEventListener("click", () => openEntrySheet());
$("itemInput").addEventListener("input", renderItemSuggestions);

$("photoInput").addEventListener("change", async (event) => {
  const picked = [...event.target.files];
  event.target.value = "";

  const rejected = picked.filter(
    (file) => !file.type.startsWith("image/") || file.size > LIMITS.maxPhotoBytes
  );
  if (rejected.length) {
    toast(
      rejected.some((f) => !f.type.startsWith("image/"))
        ? "Only image files can be attached."
        : "That image is too large to attach.",
      "error"
    );
  }

  const room = MAX_PHOTOS - draftPhotos.length;
  const usable = picked.filter((file) => !rejected.includes(file));
  if (usable.length > room) toast(`Only ${MAX_PHOTOS} photos per expense.`);
  const files = usable.slice(0, room);
  if (!files.length) return;
  try {
    const encoded = await Promise.all(files.map(compressImage));
    draftPhotos = draftPhotos.concat(encoded).slice(0, MAX_PHOTOS);
    entryDirty = true;
    renderPhotoStrip();
  } catch {
    toast("Could not read that image.", "error");
  }
});
function markEntryDirty(event) {
  if ($("entrySheet").hidden || event.target.id === "savedPurchaseSelect") return;
  entryDirty = true;
}

$("entryForm").addEventListener("input", markEntryDirty);
$("entryForm").addEventListener("change", markEntryDirty);
$("dateInput").addEventListener("change", syncTimeInputLimit);
$("closeEntry").addEventListener("click", closeEntryFromUi);
$("keepEditing").addEventListener("click", keepEditingExpense);
$("discardChanges").addEventListener("click", discardExpenseChanges);
$("discardChangesModal").addEventListener("click", (event) => {
  if (event.target === $("discardChangesModal")) keepEditingExpense();
});
$("closeSettings").addEventListener("click", closeSettingsFromUi);

$("scopeTabs").addEventListener("click", async (event) => {
  const tab = event.target.closest("button[data-scope]");
  if (!tab || tab.dataset.scope === view.scope) return;
  view = { scope: tab.dataset.scope, anchor: view.anchor };
  config = { ...config, lastScope: view.scope };
  render();
  try {
    await storage.writeConfig(config);
  } catch {
    toast("Could not remember the selected view.", "error");
  }
});

$("rangePrev").addEventListener("click", () => {
  view = { ...view, anchor: shiftAnchor(view.scope, view.anchor, -1) };
  render();
});

$("rangeNext").addEventListener("click", () => {
  const next = shiftAnchor(view.scope, view.anchor, 1);
  if (rangeFor(view.scope, next).isFuture) return;
  view = { ...view, anchor: next };
  render();
});

$("rangeToday").addEventListener("click", () => {
  view = { ...view, anchor: todayKey() };
  render();
});

/* ---------- per-period budget ---------- */

function syncRangeBudgetField(range) {
  const override = (config.budgets || {})[range.key];
  $("rangeBudgetInput").value = Number.isFinite(override) ? String(override) : "";
  $("clearRangeBudget").hidden = !Number.isFinite(override);
}

$("editRangeBudget").addEventListener("click", () => {
  const form = $("rangeBudgetForm");
  form.hidden = !form.hidden;
  if (!form.hidden) $("rangeBudgetInput").focus();
});

$("rangeBudgetForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const range = rangeFor(view.scope, view.anchor);
  const check = validateAmount($("rangeBudgetInput").value, { max: LIMITS.maxBudget });
  if (check.error) {
    setFieldError("rangeBudgetInput", check.error);
    toast(check.error, "error");
    return;
  }
  setFieldError("rangeBudgetInput", null);
  $("rangeBudgetForm").hidden = true;
  await setRangeBudget(range.key, check.value);
  toast(`Budget for ${range.label} set to ${money(check.value)}.`, "ok");
});

$("clearRangeBudget").addEventListener("click", async () => {
  const range = rangeFor(view.scope, view.anchor);
  $("rangeBudgetForm").hidden = true;
  await setRangeBudget(range.key, null);
  const fallback = Number((config.budgetDefaults || {})[range.scope]) || 0;
  toast(fallback > 0
    ? `Custom budget removed. Your ${PERIODS[range.scope].label.toLowerCase()} default now applies.`
    : `Budget removed for ${range.label}.`);
});

$("profileForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  clearFieldErrors(event.currentTarget);

  const firstName = cleanText($("firstNameInput").value, LIMITS.name);
  const lastName = cleanText($("lastNameInput").value, LIMITS.name);
  const birthdate = $("birthdateProfileInput").value;
  const province = PROVINCE_SET.has($("provinceInput").value) ? $("provinceInput").value : "";
  const sexAtBirth = SEXES[$("sexAtBirthInput").value] ? $("sexAtBirthInput").value : "";
  const occupation = OCCUPATIONS[$("occupationInput").value] ? $("occupationInput").value : "";
  const budgetDefaults = {};
  const budgetChecks = SCOPES.map((scope) => {
    const field = $(PROFILE_BUDGET_FIELDS[scope]);
    const raw = field.value.trim();
    const check = validateAmount(raw === "" ? 0 : raw, { max: LIMITS.maxBudget, allowZero: true });
    budgetDefaults[scope] = check.error ? 0 : check.value;
    return [field, check.error || null];
  });

  const checks = [
    [$("firstNameInput"), !firstName ? "Enter your first name." : validateName(firstName, "First name")],
    [$("lastNameInput"), validateName(lastName, "Last name")],
    [$("birthdateProfileInput"), validateBirthdate(birthdate)],
    ...budgetChecks
  ];
  const invalid = checks.find(([, problem]) => problem);
  checks.forEach(([field, problem]) => setFieldError(field, problem));
  if (invalid) {
    invalid[0].focus();
    toast(invalid[1], "error");
    return;
  }

  config = {
    ...config,
    name: firstName,
    firstName,
    lastName,
    birthdate,
    province,
    sexAtBirth,
    occupation,
    budgetDefaults
  };
  await storage.writeConfig(config);
  render({ allowSkeleton: false });
  toast("Profile saved.", "ok");
});

/** Applies a validated visual theme without changing any expense or profile data. */
function applyTheme(theme) {
  const selected = THEMES[theme] ? theme : "cash";
  document.body.dataset.theme = selected;
  document.documentElement.style.colorScheme = selected === "light" ? "light" : "dark";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[selected]);
}

/** Updates theme cards so their visible and accessible selection states stay synchronized. */
function renderThemeOptions() {
  document.querySelectorAll("#themeOptions [data-theme-option]").forEach((button) => {
    const selected = button.dataset.themeOption === config.theme;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-checked", String(selected));
  });
}

$("themeOptions").addEventListener("click", async (event) => {
  const option = event.target.closest("[data-theme-option]");
  if (!option || option.dataset.themeOption === config.theme) return;
  config = { ...config, theme: option.dataset.themeOption };
  applyTheme(config.theme);
  renderThemeOptions();
  await storage.writeConfig(config);
  toast(`${THEMES[config.theme]} theme applied.`, "ok");
});

$("weekStartSelect").addEventListener("change", async (event) => {
  config = { ...config, weekStart: Number(event.target.value) };
  await storage.writeConfig(config);
});

/** Opens developer information above Settings and moves keyboard focus into the dialog. */
function openAboutDeveloper() {
  $("aboutDeveloperModal").hidden = false;
  document.body.classList.add("about-open");
  setTimeout(() => $("closeAboutDeveloper").focus(), 0);
}

/** Closes developer information and returns focus to its Settings option. */
function closeAboutDeveloper() {
  $("aboutDeveloperModal").hidden = true;
  document.body.classList.remove("about-open");
  $("aboutDeveloperButton").focus();
}

$("aboutDeveloperButton").addEventListener("click", openAboutDeveloper);
$("closeAboutDeveloper").addEventListener("click", closeAboutDeveloper);
$("aboutDeveloperDone").addEventListener("click", closeAboutDeveloper);
$("aboutDeveloperModal").addEventListener("click", (event) => {
  if (event.target === $("aboutDeveloperModal")) closeAboutDeveloper();
});

$("clearButton").addEventListener("click", () => {
  if (!confirm("Erase every expense and saved purchase stored in this browser?")) return;
  commit(() => {
    entries = liveEntries().map(tombstone);
    localStorage.removeItem(MEDIA_KEY);
    window.SaanSavedPurchases.clear();
    window.SaanRecurring.clear();
    renderRecurringExpenses();
    return null;
  }, { success: "All data erased.", failure: "Could not erase the data." });
});

[$("entrySheet"), $("settingsPanel"), $("detailSheet")].forEach((sheet) => {
  sheet.addEventListener("click", (event) => {
    if (event.target === sheet) {
      if (sheet === $("entrySheet")) closeEntryFromUi();
      else if (sheet === $("settingsPanel")) closeSettingsFromUi();
      else sheet.hidden = true;
      tooltip.hide();
    }
  });
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!$("discardChangesModal").hidden) {
      keepEditingExpense();
      return;
    }
    if (!$("devBanner").hidden) {
      dismissDevelopmentNotice();
      return;
    }
    if (!$("lightbox").hidden) {
      closeLightbox();
      return;
    }
    if (!$("photoPeek").hidden) {
      closePhotoPeek();
      return;
    }
    if (!$("calendarModal").hidden) {
      closeCalendarModal();
      return;
    }
    if (!$("aboutDeveloperModal").hidden) {
      closeAboutDeveloper();
      return;
    }
    if (!$("settingsPanel").hidden) {
      closeSettingsFromUi();
      return;
    }
    if (!$("entrySheet").hidden) {
      closeEntryFromUi();
      return;
    }
    closeDetailSheet();
    tooltip.hide();
  }
});

/* ============================================================
   Bottom navigation, records calendar and profile
   ============================================================ */

let activeAppView = "home";
let appHistoryReady = false;
let recordsDays = new Set([todayKey()]);
let recordsMonth = todayKey().slice(0, 7);
let recordsAnalytics = { scope: "month", anchor: todayKey() };

/** Updates bottom-navigation selection and aria-current state. */
function setBottomNavState(name) {
  document.querySelectorAll("#bottomNav [data-nav]").forEach((button) => {
    const on = button.dataset.nav === name;
    button.classList.toggle("on", on);
    if (on) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  });
}

/** Stores the current tab in browser history so mobile Back returns to the previous tab. */
function pushAppHistory(viewName, settingsOpen = false) {
  if (!appHistoryReady) return;
  const state = history.state || {};
  if (state.saanView === viewName && Boolean(state.saanSettings) === settingsOpen && !state.saanLayer) return;
  history.pushState({ ...state, saanView: viewName, saanSettings: settingsOpen, saanLayer: null }, "");
}

/** Adds an editor/detail layer so hardware Back closes it before leaving the installed app. */
function pushAppLayer(layerName) {
  if (!appHistoryReady || history.state?.saanLayer === layerName) return;
  history.pushState({ ...(history.state || {}), saanView: activeAppView, saanSettings: false, saanLayer: layerName }, "");
}

/** Shows one main tab, optionally recording the navigation as a browser history entry. */
function showAppView(name, { fromHistory = false } = {}) {
  if (!$(name + "View")) return;
  const changed = activeAppView !== name || !$("settingsPanel").hidden;
  activeAppView = name;
  document.querySelectorAll(".app-view").forEach((section) => {
    section.hidden = section.dataset.view !== name;
  });
  $("settingsPanel").hidden = true;
  setBottomNavState(name);
  if (name === "records") renderRecordsView();
  if (name === "profile") renderProfileView();
  if (!fromHistory && changed) pushAppHistory(name, false);
  window.scrollTo({ top: 0, behavior: fromHistory ? "auto" : "smooth" });
}

/** Opens Settings and adds it to history so mobile Back closes it first. */
function openSettingsFromNav({ fromHistory = false } = {}) {
  const alreadyOpen = !$("settingsPanel").hidden;
  $("settingsPanel").hidden = false;
  setBottomNavState("settings");
  if (!fromHistory && !alreadyOpen) pushAppHistory(activeAppView, true);
}

/** Restores navigation highlight after the Settings sheet closes. */
function restoreBottomNavState() {
  setBottomNavState(activeAppView);
}

/** Closes Settings through browser history when it owns the current history entry. */
function closeSettingsFromUi() {
  if (history.state?.saanSettings) history.back();
  else {
    $("settingsPanel").hidden = true;
    restoreBottomNavState();
  }
  tooltip.hide();
}

/** Restores the previous in-app tab instead of allowing mobile Back to exit immediately. */
window.addEventListener("popstate", (event) => {
  const state = event.state;
  if (!state || !state.saanView) return;

  /* Hardware Back first asks about a dirty editor and recreates its layer while deciding. */
  if (!$("entrySheet").hidden) {
    if (entryDirty) {
      pushAppLayer("entry");
      showDiscardChangesDialog();
      return;
    }
    closeEntrySheet();
  }

  $("settingsPanel").hidden = true;
  showAppView(state.saanView, { fromHistory: true });
  if (state.saanSettings) openSettingsFromNav({ fromHistory: true });
});

/** Formats graph-axis values into compact peso labels such as ₱1.2k. */
function compactMoney(value) {
  const amount = Number(value) || 0;
  if (amount >= 1000000) return `${config.currency}${(amount / 1000000).toFixed(1)}m`;
  if (amount >= 1000) return `${config.currency}${(amount / 1000).toFixed(amount >= 10000 ? 0 : 1)}k`;
  return `${config.currency}${Math.round(amount)}`;
}

/** Builds graph buckets appropriate to the selected analytics scope. */
function trendPointsFor(range, entries) {
  const byDay = new Map();
  entries.forEach((entry) => byDay.set(entry.date, (byDay.get(entry.date) || 0) + entry.amount));

  if (range.scope === "day") {
    return [{ key: range.start, label: String(parseDay(range.start).getDate()), total: byDay.get(range.start) || 0 }];
  }

  if (range.scope === "week" || range.scope === "month") {
    const points = [];
    for (let date = parseDay(range.start); dayKey(date) <= range.end; date = addDays(date, 1)) {
      const key = dayKey(date);
      points.push({
        key,
        label: range.scope === "week"
          ? date.toLocaleDateString(undefined, { weekday: "narrow" })
          : String(date.getDate()),
        total: byDay.get(key) || 0
      });
    }
    return points;
  }

  return Array.from({ length: 12 }, (_, index) => {
    const key = `${parseDay(range.start).getFullYear()}-${String(index + 1).padStart(2, "0")}`;
    const total = entries
      .filter((entry) => entry.date.startsWith(`${key}-`))
      .reduce((sum, entry) => sum + entry.amount, 0);
    return { key: null, monthKey: key, label: MONTH_NAMES[index].slice(0, 3), total };
  });
}

/** Renders a bar graph for one day, week, month or year analytics range. */
function renderSpendingChart(range, entries) {
  const holder = $("spendingChart");
  const points = trendPointsFor(range, entries);
  const total = entries.reduce((sum, entry) => sum + entry.amount, 0);
  const maximum = Math.max(1, ...points.map((point) => point.total));
  const currentBuckets = range.scope === "year"
    ? parseDay(todayKey()).getMonth() + 1
    : range.scope === "day"
      ? 1
      : Math.min(points.length, range.elapsed);
  const averageBuckets = range.isCurrent ? currentBuckets : points.length;
  const average = total / Math.max(1, averageBuckets);
  const left = 34;
  const top = 12;
  const width = 318;
  const height = 118;
  const baseline = top + height;
  const slot = width / Math.max(1, points.length);
  const barWidth = Math.max(5, Math.min(26, slot - 3));
  const labelIndexes = points.length <= 12
    ? new Set(points.map((_, index) => index))
    : new Set([0, Math.floor((points.length - 1) / 2), points.length - 1]);

  const grid = [0, 0.5, 1].map((ratio) => {
    const y = baseline - height * ratio;
    return `<line class="chart-grid-line" x1="${left}" y1="${y}" x2="${left + width}" y2="${y}" />
      <text class="chart-y-label" x="${left - 5}" y="${y + 3}" text-anchor="end">${compactMoney(maximum * ratio)}</text>`;
  }).join("");

  const bars = points.map((point, index) => {
    const x = left + index * slot + (slot - barWidth) / 2;
    const barHeight = point.total > 0 ? Math.max(2, (point.total / maximum) * height) : 0;
    const y = baseline - barHeight;
    const selected = Boolean(point.key && recordsDays.has(point.key));
    const future = Boolean(point.key && point.key > todayKey());
    const interactive = Boolean(point.key && !future);
    const classes = ["chart-day", selected ? "selected" : "", point.total > 0 ? "has-spend" : "", future ? "future" : ""]
      .filter(Boolean).join(" ");
    const periodLabel = point.key ? prettyDay(point.key) : prettyMonth(point.monthKey);
    return `<g class="${classes}" ${interactive ? `data-chart-date="${point.key}" tabindex="0" role="button"` : ""} aria-label="${periodLabel}, ${money(point.total)} spent${selected ? ", selected" : ""}">
      <title>${periodLabel} · ${money(point.total)}</title>
      <rect class="chart-hit" x="${left + index * slot}" y="${top}" width="${slot}" height="${height}" />
      ${barHeight ? `<rect class="chart-bar" x="${x}" y="${y}" width="${barWidth}" height="${barHeight}" rx="2" />` : ""}
      ${selected && !barHeight ? `<circle class="chart-zero-selected" cx="${x + barWidth / 2}" cy="${baseline - 3}" r="2.5" />` : ""}
      ${labelIndexes.has(index) ? `<text class="chart-x-label" x="${x + barWidth / 2}" y="${baseline + 17}" text-anchor="middle">${point.label}</text>` : ""}
    </g>`;
  }).join("");

  const averageY = average > 0 ? baseline - Math.min(height, (average / maximum) * height) : baseline;
  const averageLine = average > 0 && points.length > 1
    ? `<line class="chart-average-line" x1="${left}" y1="${averageY}" x2="${left + width}" y2="${averageY}" />
       <text class="chart-average-label" x="${left + width - 2}" y="${Math.max(top + 8, averageY - 4)}" text-anchor="end">Avg</text>`
    : "";

  holder.innerHTML = `<svg viewBox="0 0 360 154" role="group" aria-label="Spending trend bars">${grid}${averageLine}${bars}</svg>`;
  holder.setAttribute("aria-label", `${range.label} spending graph. Total ${money(total)}.`);
  $("spendingChartPeriod").textContent = range.label;
  $("spendingChartTotal").textContent = money(total);
  $("spendingChartHint").textContent = range.scope === "year"
    ? "Each bar represents one month in the selected year."
    : total > 0
      ? "Select a bar to add or remove that date from the records below."
      : `No spending recorded for ${range.label}.`;

  holder.querySelectorAll("[data-chart-date]").forEach((bar) => {
    const toggle = () => {
      const key = bar.dataset.chartDate;
      if (recordsDays.has(key)) recordsDays.delete(key);
      else recordsDays.add(key);
      recordsMonth = key.slice(0, 7);
      renderRecordsView();
    };
    bar.addEventListener("click", toggle);
    bar.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        toggle();
      }
    });
  });
}

/** Updates analytics tabs, period label and previous/next button availability. */
function renderAnalyticsNav(range) {
  document.querySelectorAll("#analyticsScopeTabs [data-analytics-scope]").forEach((tab) => {
    const active = tab.dataset.analyticsScope === recordsAnalytics.scope;
    tab.classList.toggle("on", active);
    tab.setAttribute("aria-selected", String(active));
  });
  $("analyticsRangeLabel").textContent = range.isCurrent
    ? { day: "Today", week: "This week", month: "This month", year: "This year" }[range.scope]
    : range.label;
  const next = rangeFor(range.scope, shiftAnchor(range.scope, recordsAnalytics.anchor, 1));
  $("analyticsNext").disabled = next.isFuture;
}

/** Opens the mobile calendar dialog without changing the selected dates. */
function openCalendarModal() {
  $("calendarModal").hidden = false;
  document.body.classList.add("calendar-open");
  $("chooseDatesButton").setAttribute("aria-expanded", "true");
  setTimeout(() => $("closeCalendar").focus(), 0);
}

/** Closes the calendar dialog and returns focus to its trigger. */
function closeCalendarModal() {
  $("calendarModal").hidden = true;
  document.body.classList.remove("calendar-open");
  $("chooseDatesButton").setAttribute("aria-expanded", "false");
  $("chooseDatesButton").focus();
}

function populateRecordSearchCategories() {
  const select = $("recordSearchCategory");
  CATEGORIES.forEach((category) => {
    const option = document.createElement("option");
    option.value = category.id;
    option.textContent = category.label;
    select.appendChild(option);
  });
}

function renderRecordSearch() {
  const query = $("recordSearchInput").value.trim().toLocaleLowerCase();
  const category = $("recordSearchCategory").value;
  const fromDate = $("recordSearchFrom").value;
  const toDate = $("recordSearchTo").value;
  const activeFilterCount = [category, fromDate, toDate].filter(Boolean).length;
  $("recordSearchFiltersLabel").textContent = activeFilterCount
    ? `Filters (${activeFilterCount})`
    : "Filters";
  const results = $("recordSearchResults");
  results.replaceChildren();

  if (!query && !category && !fromDate && !toDate) {
    $("recordSearchStatus").textContent = "Search or choose a filter.";
    return;
  }
  if (fromDate && toDate && fromDate > toDate) {
    $("recordSearchStatus").textContent = "The start date must be before the end date.";
    return;
  }

  const matches = liveEntries().filter((entry) => {
    if (category && entry.category !== category) return false;
    if (fromDate && entry.date < fromDate) return false;
    if (toDate && entry.date > toDate) return false;
    const searchableText = `${entry.item} ${entry.note} ${entry.merchant}`.toLocaleLowerCase();
    return !query || searchableText.includes(query);
  });
  matches.sort((first, second) => second.date.localeCompare(first.date) || second.created - first.created);
  $("recordSearchStatus").textContent = `${matches.length} ${matches.length === 1 ? "expense" : "expenses"} found.`;
  matches.forEach((entry) => {
    const row = document.createElement("li");
    row.className = "row";
    const button = document.createElement("button");
    button.type = "button";
    const title = entry.item || catById(entry.category).label;
    button.innerHTML = `<span class="glyph">${icon(entry.category)}</span>
      <span class="meta"><b>${escapeHtml(title)}</b><span>${escapeHtml(prettyDay(entry.date))}</span></span>
      <span class="amount">${money(entry.amount)}</span>`;
    button.addEventListener("click", () => openDetailSheet(entry.id));
    row.appendChild(button);
    results.appendChild(row);
  });
}

populateRecordSearchCategories();
["recordSearchInput", "recordSearchCategory", "recordSearchFrom", "recordSearchTo"].forEach((id) => {
  $(id).addEventListener("input", renderRecordSearch);
  $(id).addEventListener("change", renderRecordSearch);
});

/** Recalculates scoped analytics, the popup calendar and combined selected-date records. */
function renderRecordsView() {
  if (!$("calendarGrid")) return;
  const analyticsRange = rangeFor(recordsAnalytics.scope, recordsAnalytics.anchor);
  const allEntries = liveEntries();
  renderRecordSearch();
  const analyticsEntries = allEntries.filter((entry) => entry.date >= analyticsRange.start && entry.date <= analyticsRange.end);
  const analyticsTotal = analyticsEntries.reduce((sum, entry) => sum + entry.amount, 0);
  const averageDays = analyticsRange.isCurrent ? analyticsRange.elapsed : analyticsRange.totalDays;
  const byCategory = new Map();

  analyticsEntries.forEach((entry) => {
    const current = byCategory.get(entry.category) || { total: 0, count: 0 };
    current.total += entry.amount;
    current.count += 1;
    byCategory.set(entry.category, current);
  });
  const categoryRows = [...byCategory.entries()].sort((a, b) => b[1].total - a[1].total);

  renderAnalyticsNav(analyticsRange);
  $("analyticsMonthTotal").textContent = money(analyticsTotal);
  $("analyticsDailyAverage").textContent = money(analyticsTotal / Math.max(1, averageDays));
  $("analyticsTransactionCount").textContent = String(analyticsEntries.length);
  renderSpendingChart(analyticsRange, analyticsEntries);
  $("analyticsPeriodLabel").textContent = analyticsRange.label;
  $("analyticsEmpty").hidden = categoryRows.length > 0;
  $("analyticsEmpty").textContent = `No spending data for ${analyticsRange.label}.`;
  $("analyticsCategories").innerHTML = categoryRows.map(([categoryId, stat]) => {
    const category = catById(categoryId);
    const share = analyticsTotal ? Math.round((stat.total / analyticsTotal) * 100) : 0;
    return `<li>
      <span class="analytics-category-icon">${icon(category.id)}</span>
      <span class="analytics-category-main">
        <span><b>${escapeHtml(category.label)}</b><small>${stat.count} ${stat.count === 1 ? "expense" : "expenses"}</small></span>
        <span class="analytics-bar"><i style="width:${share}%"></i></span>
      </span>
      <span class="analytics-category-value"><b>${money(stat.total)}</b><small>${share}%</small></span>
    </li>`;
  }).join("");

  const [year, month] = recordsMonth.split("-").map(Number);
  const first = new Date(year, month - 1, 1);
  const gridStart = addDays(first, -first.getDay());
  const totals = new Map();
  allEntries.forEach((entry) => totals.set(entry.date, (totals.get(entry.date) || 0) + entry.amount));

  $("calendarMonth").textContent = `${MONTH_NAMES[month - 1]} ${year}`;
  const nextMonth = new Date(year, month, 1);
  $("calendarNext").disabled = dayKey(nextMonth).slice(0, 7) > todayKey().slice(0, 7);

  const grid = $("calendarGrid");
  grid.innerHTML = "";
  for (let index = 0; index < 42; index += 1) {
    const date = addDays(gridStart, index);
    const key = dayKey(date);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "calendar-day";
    button.dataset.date = key;
    button.textContent = String(date.getDate());
    button.setAttribute("role", "gridcell");
    button.setAttribute("aria-label", `${prettyDay(key)}${totals.has(key) ? `, ${money(totals.get(key))} spent` : ""}`);
    button.classList.toggle("outside", date.getMonth() !== month - 1);
    button.classList.toggle("today", key === todayKey());
    button.classList.toggle("selected", recordsDays.has(key));
    button.setAttribute("aria-selected", String(recordsDays.has(key)));
    button.classList.toggle("has-spend", totals.has(key));
    button.classList.toggle("future", key > todayKey());
    button.disabled = key > todayKey();
    button.addEventListener("click", () => {
      if (recordsDays.has(key)) recordsDays.delete(key);
      else recordsDays.add(key);
      recordsMonth = key.slice(0, 7);
      renderRecordsView();
    });
    grid.appendChild(button);
  }

  const selected = allEntries
    .filter((entry) => recordsDays.has(entry.date))
    .sort((a, b) => a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1);
  const total = selected.reduce((sum, entry) => sum + entry.amount, 0);
  const selectedKeys = [...recordsDays].sort();
  const selectionLabel = selectedKeys.length === 0
    ? "No dates selected"
    : selectedKeys.length === 1
      ? prettyDay(selectedKeys[0])
      : `${selectedKeys.length} dates selected`;
  $("recordsDateLabel").textContent = selectionLabel;
  $("chooseDatesSummary").textContent = selectionLabel;
  $("recordsDayTotal").textContent = money(total);
  $("recordsDayCount").textContent = String(selected.length);
  const categoryCount = new Set(selected.map((entry) => entry.category)).size;
  $("recordsCategoryCount").textContent = categoryCount
    ? `${categoryCount} ${categoryCount === 1 ? "category" : "categories"}`
    : "";
  $("recordsEmpty").hidden = selected.length > 0;
  $("recordsEmpty").textContent = recordsDays.size
    ? "No expenses recorded on the selected dates."
    : "Select one or more dates to view their combined records.";

  const list = $("recordsEntries");
  list.innerHTML = "";
  selected.forEach((entry) => {
    const category = catById(entry.category);
    const title = entry.item || entry.merchant || category.label;
    const subtitle = [
      prettyDay(entry.date),
      entry.spentTime ? `Spent ${prettyTime(entry.spentTime)}` : "",
      recordedTime(entry.created) ? `Recorded ${recordedTime(entry.created)}` : "",
      category.label,
      entry.note
    ].filter(Boolean).join(" · ");
    const li = document.createElement("li");
    li.className = "row";
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = `<span class="glyph">${icon(category.id)}</span>
      <span class="meta"><b>${escapeHtml(title)}</b><span>${escapeHtml(subtitle)}</span></span>
      <span class="amount">${money(entry.amount)}${entry.photoCount ? `<small class="photo-badge">${PHOTO_ICON}${entry.photoCount}</small>` : ""}</span>`;
    button.addEventListener("click", () => openDetailSheet(entry.id));
    li.appendChild(button);
    list.appendChild(li);
  });
}

/** Refreshes the Profile header from the current sanitized config. */
function renderProfileView() {
  if (!$("profileName")) return;
  const first = config.firstName || config.name || "";
  const fullName = [first, config.lastName].filter(Boolean).join(" ");
  $("profileAvatar").textContent = (first || config.lastName || "?").charAt(0).toUpperCase();
  $("profileName").textContent = fullName || "Your profile";
  $("profileSubtitle").textContent = [
    OCCUPATIONS[config.occupation],
    config.province
  ].filter(Boolean).join(" · ") || "Stored privately on this device";
}

document.querySelectorAll("#bottomNav [data-nav]").forEach((button) => {
  button.addEventListener("click", () => {
    if (button.dataset.nav === "settings") openSettingsFromNav();
    else showAppView(button.dataset.nav);
  });
});

$("analyticsScopeTabs").addEventListener("click", (event) => {
  const tab = event.target.closest("[data-analytics-scope]");
  if (!tab) return;
  recordsAnalytics = { scope: tab.dataset.analyticsScope, anchor: recordsAnalytics.anchor };
  renderRecordsView();
});
$("analyticsPrev").addEventListener("click", () => {
  recordsAnalytics = {
    ...recordsAnalytics,
    anchor: shiftAnchor(recordsAnalytics.scope, recordsAnalytics.anchor, -1)
  };
  renderRecordsView();
});
$("analyticsNext").addEventListener("click", () => {
  const next = shiftAnchor(recordsAnalytics.scope, recordsAnalytics.anchor, 1);
  if (!rangeFor(recordsAnalytics.scope, next).isFuture) {
    recordsAnalytics = { ...recordsAnalytics, anchor: next };
    renderRecordsView();
  }
});

$("chooseDatesButton").addEventListener("click", openCalendarModal);
$("closeCalendar").addEventListener("click", closeCalendarModal);
$("calendarDone").addEventListener("click", closeCalendarModal);
$("calendarModal").addEventListener("click", (event) => {
  if (event.target === $("calendarModal")) closeCalendarModal();
});

$("calendarPrev").addEventListener("click", () => {
  const [year, month] = recordsMonth.split("-").map(Number);
  recordsMonth = monthKey(new Date(year, month - 2, 1));
  renderRecordsView();
});
$("calendarNext").addEventListener("click", () => {
  const [year, month] = recordsMonth.split("-").map(Number);
  const next = monthKey(new Date(year, month, 1));
  if (next <= todayKey().slice(0, 7)) recordsMonth = next;
  renderRecordsView();
});
$("recordsToday").addEventListener("click", () => {
  const today = todayKey();
  recordsDays = new Set([today]);
  recordsMonth = today.slice(0, 7);
  recordsAnalytics = { ...recordsAnalytics, anchor: today };
  renderRecordsView();
});
/* Static tooltips that never change */
$("addButton").setAttribute("data-tip", "Record a new expense");
$("rangePrev").setAttribute("data-tip", "Previous period");
$("rangeNext").setAttribute("data-tip", "Next period");
$("scopeTabs").setAttribute("data-tip", "View by day, week, month or year");



/* ============================================================
   Onboarding — profile + budget period + amount
   ============================================================ */

const PRESETS = {
  day: [150, 250, 400, 600],
  week: [1000, 2000, 3500, 5000],
  month: [5000, 10000, 15000, 25000],
  year: [60000, 120000, 250000, 500000]
};

let draft = {
  firstName: "",
  lastName: "",
  birthdate: "",
  province: "",
  sexAtBirth: "",
  occupation: "",
  currency: CURRENCY,
  period: "month",
  budget: 0
};
let onboardStep = 1;

/** Displays one onboarding step and updates its progress indicators. */
function showStep(step) {
  onboardStep = step;
  document.querySelectorAll("#onboard .step").forEach((node) => {
    node.hidden = Number(node.dataset.step) !== step;
  });
  document.querySelectorAll(".onboard-progress .dot").forEach((dot) => {
    dot.classList.toggle("on", Number(dot.dataset.step) === step);
  });
  if (step === 4) {
    $("onboardGoogle").hidden = Boolean(window.SaanSync?.state().user);
  }
  if (step === 3) {
    $("amountSub").textContent = `How much can you spend per ${draft.period}?`;
    $("onboardSymbol").textContent = CURRENCY;
    renderPresets();
    renderEquivalent();
    setTimeout(() => $("onboardBudget").focus(), 80);
  }
}

/** Marks the onboarding budget-period card selected by the user. */
function renderPeriodCards() {
  document.querySelectorAll(".period-card").forEach((card) => {
    card.setAttribute("aria-pressed", String(card.dataset.period === draft.period));
  });
}

/** Builds budget presets appropriate to the selected onboarding period. */
function renderPresets() {
  const wrap = $("budgetPresets");
  wrap.innerHTML = "";
  (PRESETS[draft.period] || PRESETS.month).forEach((value) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "preset";
    button.textContent = draft.currency + value.toLocaleString();
    button.addEventListener("click", () => {
      $("onboardBudget").value = String(value);
      draft.budget = value;
      renderEquivalent();
    });
    wrap.appendChild(button);
  });
}

/** Makes the non-repeating budget behavior explicit during onboarding. */
function renderEquivalent() {
  const amount = Number($("onboardBudget").value) || 0;
  const node = $("budgetEquivalent");
  if (!amount) {
    node.textContent = "";
    return;
  }
  const range = rangeFor(draft.period, todayKey());
  node.textContent = `Applies only to ${range.label}. Other days, weeks, months and years stay unset.`;
}

/** Persists the completed profile and optional exact-period onboarding budget. */
async function finishOnboarding({ budget }) {
  const amount = Math.max(0, budget || 0);
  const range = rangeFor(draft.period, todayKey());
  const budgets = { ...(config.budgets || {}) };
  if (amount > 0) budgets[range.key] = amount;

  config = {
    ...config,
    firstName: draft.firstName,
    lastName: draft.lastName,
    birthdate: draft.birthdate,
    province: draft.province,
    sexAtBirth: draft.sexAtBirth,
    occupation: draft.occupation,
    name: draft.firstName,
    currency: draft.currency,
    budgetPeriod: draft.period,
    budget: 0,
    budgets,
    onboarded: true
  };
  await storage.writeConfig(config);
  invalidate();
  $("onboard").hidden = true;
  render({ allowSkeleton: false });
  toast(
    amount > 0
      ? `Budget for ${range.label} set to ${money(amount)}.`
      : "You can set a budget for any period from Home.",
    "ok"
  );
  applyLaunchRoute();
}

/** Attaches validation, navigation, budget and optional sign-in handlers. */
function wireOnboarding() {
  $("stepOneNext").addEventListener("click", () => {
    const step = document.querySelector('.step[data-step="1"]');
    clearFieldErrors(step);

    const firstName = cleanText($("firstName").value, LIMITS.name);
    const lastName = cleanText($("lastName").value, LIMITS.name);
    const birthdate = $("birthdate").value;

    const problems = [
      ["firstName", firstName ? validateName(firstName, "First name") : "Enter your first name, or tap Skip for now."],
      ["lastName", validateName(lastName, "Last name")],
      ["birthdate", validateBirthdate(birthdate)]
    ].filter(([, message]) => message);

    if (problems.length) {
      problems.forEach(([id, message]) => setFieldError(id, message));
      $(problems[0][0]).focus();
      toast(problems[0][1], "error");
      return;
    }

    draft.firstName = firstName;
    draft.lastName = lastName;
    draft.birthdate = birthdate;
    draft.province = PROVINCE_SET.has($("province").value) ? $("province").value : "";
    draft.sexAtBirth = SEXES[$("sexAtBirth").value] ? $("sexAtBirth").value : "";
    draft.occupation = OCCUPATIONS[$("occupation").value] ? $("occupation").value : "";
    draft.currency = CURRENCY;
    showStep(2);
  });

  // Live feedback while typing, so errors clear as soon as they are fixed.
  $("birthdate").addEventListener("change", (event) =>
    setFieldError("birthdate", validateBirthdate(event.target.value))
  );
  ["firstName", "lastName"].forEach((id) => {
    $(id).addEventListener("input", (event) =>
      setFieldError(id, validateName(cleanText(event.target.value, LIMITS.name), "Name"))
    );
  });

  $("skipOnboarding").addEventListener("click", () => finishOnboarding({ budget: 0 }));

  $("periodGrid").addEventListener("click", (event) => {
    const card = event.target.closest(".period-card");
    if (!card) return;
    draft.period = card.dataset.period;
    renderPeriodCards();
  });

  $("stepTwoBack").addEventListener("click", () => showStep(1));
  $("stepTwoNext").addEventListener("click", () => showStep(3));
  $("stepThreeBack").addEventListener("click", () => showStep(2));
  $("onboardBudget").addEventListener("input", renderEquivalent);
  $("noBudget").addEventListener("click", () => {
    draft.budget = 0;
    showStep(4);
  });

  $("finishOnboarding").addEventListener("click", () => {
    const check = validateAmount($("onboardBudget").value, { max: LIMITS.maxBudget });
    if (check.error) {
      setFieldError("onboardBudget", check.error);
      toast(check.error, "error");
      return;
    }
    setFieldError("onboardBudget", null);
    draft.budget = check.value;
    showStep(4);
  });

  $("onboardGoogle").addEventListener("click", async (event) => {
    event.currentTarget.disabled = true;
    try {
      await window.SaanSync.signIn();
      await finishOnboarding({ budget: draft.budget });
    } catch {
      toast("Sign-in cancelled. You can do this later in Settings.");
    } finally {
      event.currentTarget.disabled = false;
    }
  });

  $("finishNoSync").addEventListener("click", () => finishOnboarding({ budget: draft.budget }));

  renderPeriodCards();
}

/** Opens onboarding only for profiles that have not completed or skipped it. */
function maybeShowOnboarding() {
  if (config.onboarded) return false;
  draft = {
    firstName: config.firstName || "",
    lastName: config.lastName || "",
    birthdate: config.birthdate || "",
    province: config.province || "",
    sexAtBirth: config.sexAtBirth || "",
    occupation: config.occupation || "",
    currency: config.currency || "\u20b1",
    period: config.budgetPeriod || "month",
    budget: config.budget || 0
  };
  $("firstName").value = draft.firstName;
  $("lastName").value = draft.lastName;
  $("birthdate").value = draft.birthdate;
  fillProvinces($("province"), draft.province);
  fillOptions($("occupation"), OCCUPATIONS, draft.occupation);
  $("sexAtBirth").value = draft.sexAtBirth;
  $("onboard").hidden = false;
  showStep(1);
  setTimeout(() => $("firstName").focus(), 120);
  return true;
}

/* ============================================================
   Sync + account UI  (optional — the app is fully usable signed out)
   ============================================================ */

const STATUS_LABEL = {
  "offline-only": "Local only",
  connecting: "Connecting",
  syncing: "Syncing",
  synced: "Synced",
  queued: "Queued",
  error: "Sync issue"
};

/** Reflects account and synchronization state in the header and Settings sheet. */
function renderSyncState(state) {
  const signedIn = Boolean(state.user);
  const signInAvailable = state.adapter !== "offline";
  const detail = window.SaanSync.state().description;

  // Header pill
  const pill = $("syncPill");
  pill.hidden = !signedIn;
  $("syncPillText").textContent = STATUS_LABEL[state.status] || "Synced";
  $("syncPillDot").className = `sync-dot ${state.status === "synced" ? "synced" : state.status}`;
  pill.setAttribute("data-tip", detail);

  // Settings card
  $("accountIntro").hidden = signedIn;
  $("googleSignIn").hidden = signedIn || !signInAvailable;
  $("accountCard").hidden = !signedIn;
  $("syncRow").hidden = !signedIn;
  $("signOutButton").hidden = !signedIn;

  if (signedIn) {
    $("accountAvatar").textContent = state.user.initial || "?";
    $("accountName").textContent = state.user.name || "Signed in";
    $("accountEmail").textContent = state.user.email || "";
    $("syncDetail").textContent = detail;
    $("syncDot").className = `sync-dot ${state.status === "synced" ? "synced" : state.status}`;
  }
}

/** Applied by the sync engine after a merge: replaces the ledger and repaints. */
async function adoptLedger(merged) {
  entries = Array.isArray(merged) ? merged.map(normaliseEntry).filter(Boolean) : [];
  await storage.writeEntries(entries);
  invalidate();
  render({ allowSkeleton: false });
}

/** Connects the optional sync engine to local ledger reads, writes and controls. */
function wireSync() {
  const sync = window.SaanSync;
  if (!sync) return;

  sync.configure({
    readLocal: () => entries.map(stripRuntimeFlags),
    writeLocal: adoptLedger
  });

  if (sync.state().adapter === "offline") {
    $("accountIntro").querySelector("strong").textContent = "Offline mode";
    $("accountIntro").querySelector(".panel-note").textContent =
      "Cloud sign-in is not configured. Expenses stay in this browser and every tracking feature still works offline.";
    $("onboardGoogle").hidden = true;
  }

  sync.subscribe(renderSyncState);

  $("googleSignIn").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const user = await sync.signIn();
      toast(`Signed in as ${user.email}. Your expenses will sync.`, "ok");
    } catch {
      toast("Sign-in cancelled.", "error");
    } finally {
      button.disabled = false;
    }
  });

  $("signOutButton").addEventListener("click", async () => {
    await sync.signOut();
    toast("Signed out. Your data stays on this device.");
  });

  $("syncNow").addEventListener("click", () => sync.syncNow());
  $("syncPill").addEventListener("click", () => openSettingsFromNav());

  sync.init();
}

function downloadLedgerBackup() {
  if (entries.some((entry) => entry.pending)) {
    toast("Wait for the current expense to finish saving.", "error");
    return;
  }
  const backup = window.SaanLedgerBackup.createBackup(entries.map(stripRuntimeFlags));
  const file = new Blob([backup], { type: "application/json" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = `saan-napunta-expenses-${todayKey()}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function mergeLedgerBackup(event) {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    toast("Backup must be 10 MB or smaller.", "error");
    return;
  }
  try {
    const text = await file.text();
    const imported = window.SaanLedgerBackup.parseBackup(text, normaliseEntry);
    if (!confirm(`Merge ${imported.length} expense records? Newer versions win. Photos and settings aren't included.`)) return;
    if (entries.some((entry) => entry.pending)) throw new Error("Wait for the current expense to finish saving.");
    const merged = window.SaanLedgerBackup.mergeEntries(entries, imported);
    const localPhotos = media.all();
    const restored = merged.map((entry) => {
      if (entry.deleted) return entry;
      const photos = localPhotos[entry.id];
      const photoCount = Array.isArray(photos) ? photos.filter(isPhoto).length : 0;
      return { ...entry, photoCount: Math.min(MAX_PHOTOS, photoCount) };
    });
    localStorage.setItem(ENTRIES_KEY, JSON.stringify(restored.map(stripRuntimeFlags)));
    entries = restored;
    invalidate();
    render({ allowSkeleton: false });
    window.SaanSync?.notifyLocalChange();
    toast("Expense backup merged.", "ok");
  } catch (error) {
    console.error(error);
    toast(error.message || "Could not read this backup.", "error");
  }
}

function addRecurringExpense() {
  const item = cleanText($("itemInput").value, LIMITS.item);
  const amount = validateAmount($("amountInput").value);
  const frequency = $("recurringFrequency").value;
  const dueDate = $("dateInput").value;
  if (!item || amount.error || !frequency || !isValidIsoDay(dueDate)) {
    toast("Enter an item and amount, then choose a repeat frequency and date.", "error");
    return;
  }
  try {
    window.SaanRecurring.add({ item, amount: amount.value, category: selectedCategory,
      note: cleanText($("noteInput").value, LIMITS.note) }, frequency, dueDate);
    $("recurringFrequency").value = "";
    $("recurringDisclosure").open = false;
    renderRecurringExpenses();
    toast("Recurring reminder saved on this device.", "ok");
  } catch (error) {
    toast(error.message || "Could not save the reminder.", "error");
  }
}

function renderRecurringExpenses() {
  const dueList = $("dueExpenses");
  const settingsList = $("recurringSettingsList");
  dueList.replaceChildren();
  settingsList.replaceChildren();
  let recurring;
  try {
    recurring = window.SaanRecurring.list();
  } catch (error) {
    $("dueExpensesPanel").hidden = true;
    console.error(error);
    return;
  }
  const due = recurring.filter((item) => item.dueDate <= todayKey());
  $("dueExpensesPanel").hidden = due.length === 0;
  due.forEach((item) => {
    const row = document.createElement("div");
    row.className = "recurring-row";
    const label = document.createElement("span");
    label.textContent = `${item.item} · ${money(item.amount)} · due ${item.dueDate}`;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "text-button";
    button.textContent = "Review";
    button.addEventListener("click", () => {
      openEntrySheet();
      applyPurchaseDetails(item);
      recurringDraftId = item.id;
    });
    row.append(label, button);
    dueList.appendChild(row);
  });
  recurring.forEach((item) => {
    const row = document.createElement("div");
    row.className = "recurring-row";
    const label = document.createElement("span");
    label.textContent = `${item.item} · ${item.frequency} · next ${item.dueDate}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "text-button danger";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove recurring reminder for ${item.item}`);
    remove.addEventListener("click", () => {
      if (!confirm("Remove this recurring reminder? Recorded expenses won't be changed.")) return;
      try {
        window.SaanRecurring.remove(item.id);
        renderRecurringExpenses();
      } catch (error) {
        toast("Could not remove the reminder.", "error");
      }
    });
    row.append(label, remove);
    settingsList.appendChild(row);
  });
}

async function enableRecurringNotifications() {
  if (!("Notification" in window)) {
    toast("Notifications aren't supported in this browser.", "error");
    return;
  }
  try {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      toast("Notifications are not enabled.");
      return;
    }
    toast("Notifications enabled for reminders while the app is open.", "ok");
    checkRecurringNotifications();
  } catch (error) {
    toast("Could not enable notifications in this browser.", "error");
    console.warn(error);
  }
}

function checkRecurringNotifications() {
  renderRecurringExpenses();
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  if ($("dueExpensesPanel").hidden || lastRecurringNotificationDate === todayKey()) return;
  lastRecurringNotificationDate = todayKey();
  if (navigator.serviceWorker && navigator.serviceWorker.controller) {
    navigator.serviceWorker.ready.then((registration) => {
      return registration.showNotification("Expense reminder", { body: "Open the app to review your recurring expenses." });
    }).catch((error) => console.warn("Could not show reminder", error));
    return;
  }
  try {
    new Notification("Expense reminder", { body: "Open the app to review your recurring expenses." });
  } catch (error) {
    console.warn("Could not show reminder", error);
  }
}

$("downloadLedgerBackup").addEventListener("click", downloadLedgerBackup);
$("chooseLedgerBackup").addEventListener("click", () => $("ledgerBackupFile").click());
$("ledgerBackupFile").addEventListener("change", mergeLedgerBackup);
$("addRecurringExpense").addEventListener("click", addRecurringExpense);
$("enableRecurringNotifications").addEventListener("click", enableRecurringNotifications);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && ready) checkRecurringNotifications();
});

/* ============================================================
   PWA launch routes and offline shell
   ============================================================ */

/** Handles manifest shortcut URLs after the profile is ready. */
function applyLaunchRoute() {
  if (!config.onboarded) return;
  const url = new URL(window.location.href);
  if (url.searchParams.get("view") === "records") showAppView("records");
  if (url.searchParams.get("action") === "add") openEntrySheet();
  if (url.searchParams.has("view") || url.searchParams.has("action")) {
    url.searchParams.delete("view");
    url.searchParams.delete("action");
    history.replaceState(history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }
}

/** Hides installation guidance when the app already runs from an installed Home Screen shell. */
function updateInstallLinkVisibility() {
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: fullscreen)").matches ||
    navigator.standalone === true;
  if ($("installAppLink")) $("installAppLink").hidden = Boolean(standalone);
}

window.addEventListener("appinstalled", updateInstallLinkVisibility);
window.matchMedia?.("(display-mode: standalone)").addEventListener?.("change", updateInstallLinkVisibility);
window.matchMedia?.("(display-mode: fullscreen)").addEventListener?.("change", updateInstallLinkVisibility);

/** Registers the same-origin service worker used for offline reopening. */
function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
  navigator.serviceWorker.register("./sw.js").catch((error) => {
    console.warn("[pwa] service worker registration failed", error);
  });
}

/* ============================================================
   Boot
   ============================================================ */

(async function boot() {
  paintSkeleton();
  announce("Loading your ledger…");

  const [loadedConfig, loadedEntries] = await Promise.all([
    Promise.resolve(storage.readConfig()),
    Promise.resolve(storage.readEntries())
  ]);

  config = loadedConfig;
  entries = loadedEntries;
  view = { scope: config.lastScope, anchor: todayKey() };
  applyTheme(config.theme);
  history.replaceState({ ...(history.state || {}), saanView: "home", saanSettings: false }, "");
  appHistoryReady = true;

  // If anything had to be corrected on read, write the clean version straight back.
  if (localStorage.getItem(CONFIG_KEY) && localStorage.getItem(CONFIG_KEY) !== JSON.stringify(config)) {
    storage.writeConfig(config);
  }
  ready = true;
  invalidate();

  // Hold the skeleton briefly so the load transition is visible rather than a flash.
  setTimeout(() => {
    document.body.classList.add("loaded");
    render({ allowSkeleton: false });
    announce("Saan Napunta? ready.");
    applyInputLimits();
    wireSync();
    wireOnboarding();
    const onboardingShown = maybeShowOnboarding();
    if (!onboardingShown) applyLaunchRoute();
    registerServiceWorker();
    updateInstallLinkVisibility();
    showDevelopmentNotice();
    checkRecurringNotifications();
    setInterval(checkRecurringNotifications, 60000);
  }, 260);
})();

