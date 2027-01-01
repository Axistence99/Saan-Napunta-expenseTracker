const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function loadModule(relativePath) {
  const values = new Map();
  const window = {
    localStorage: {
      getItem(key) { return values.get(key) ?? null; },
      setItem(key, value) { values.set(key, String(value)); },
      removeItem(key) { values.delete(key); }
    }
  };
  const source = fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
  vm.runInNewContext(source, { window, Date, Math, Set, Map });
  return window;
}

function normaliseEntry(entry) {
  if (!entry || !entry.id || !Number.isFinite(entry.updatedAt)) return null;
  return entry;
}

test("backup preserves entries and merges newer versions without losing current records", () => {
  const backup = loadModule("web/js/backup/ledger.js").SaanLedgerBackup;
  const current = [{ id: "a", updatedAt: 10, amount: 20 }, { id: "b", updatedAt: 5, deleted: true }];
  const imported = [{ id: "a", updatedAt: 11, amount: 30 }, { id: "b", updatedAt: 4, amount: 10 }, { id: "c", updatedAt: 1 }];
  const parsed = backup.parseBackup(backup.createBackup(imported), normaliseEntry);
  const merged = backup.mergeEntries(current, parsed);
  assert.equal(merged.length, 3);
  assert.equal(merged.find((entry) => entry.id === "a").amount, 30);
  assert.equal(merged.find((entry) => entry.id === "b").deleted, true);
});

test("backup rejects invalid versions, malformed entries and duplicate IDs", () => {
  const backup = loadModule("web/js/backup/ledger.js").SaanLedgerBackup;
  assert.throws(() => backup.parseBackup('{"version":2}', normaliseEntry));
  assert.throws(() => backup.parseBackup(backup.createBackup([{ id: "a", updatedAt: 1 }, { id: "a", updatedAt: 2 }]), normaliseEntry));
  assert.throws(() => backup.parseBackup(backup.createBackup([{ id: "" }]), normaliseEntry));
});

test("recurring reminders handle month and leap-year boundaries", () => {
  const recurring = loadModule("web/js/recurring/schedule.js").SaanRecurring;
  assert.equal(recurring.nextDate("2028-01-31", "monthly"), "2028-02-29");
  assert.equal(recurring.nextDate("2028-02-29", "yearly"), "2029-02-28");
  assert.equal(recurring.nextDate("2028-02-29", "monthly", 31), "2028-03-31");
  assert.equal(recurring.nextDate("2026-12-28", "weekly"), "2027-01-04");
  assert.throws(() => recurring.nextDate("2027-01-01", "invalid"));
});

test("recurring reminders persist, advance once, and can be removed", () => {
  const recurring = loadModule("web/js/recurring/schedule.js").SaanRecurring;
  recurring.add({ item: "Lunch", amount: 100, category: "food", note: "" }, "weekly", "2027-01-01");
  const item = recurring.list()[0];
  recurring.advance(item.id);
  assert.equal(recurring.list()[0].dueDate, "2027-01-08");
  recurring.remove(item.id);
  assert.equal(recurring.list().length, 0);
});
