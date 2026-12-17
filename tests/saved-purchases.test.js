const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function createStorage() {
  const values = new Map();
  return {
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, String(value)); },
    removeItem(key) { values.delete(key); }
  };
}

function loadPurchases(storage) {
  const window = { localStorage: storage };
  const sourcePath = path.join(__dirname, "../web/js/saved-purchases/storage.js");
  const source = fs.readFileSync(sourcePath, "utf8");
  vm.runInNewContext(source, { window, Date, Math, Set });
  return window.SaanSavedPurchases;
}

test("saved purchases persist only reusable fields and can be removed", () => {
  const storage = createStorage();
  const purchases = loadPurchases(storage);
  const saved = purchases.save({
    item: "  Lunch  ", amount: 120.50, category: "food", note: "  With friends ",
    date: "2026-01-01", spentTime: "12:00", photos: ["private image"]
  });
  const loaded = loadPurchases(storage).list();
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].id, saved.id);
  assert.equal(loaded[0].item, "Lunch");
  assert.equal(loaded[0].note, "With friends");
  assert.equal(loaded[0].date, undefined);
  assert.equal(loaded[0].photos, undefined);
  purchases.remove(saved.id);
  assert.equal(purchases.list().length, 0);
});

test("rejects invalid templates and clears all saved purchases", () => {
  const purchases = loadPurchases(createStorage());
  assert.throws(() => purchases.save({ item: "", amount: 50, category: "food" }));
  assert.throws(() => purchases.save({ item: "Lunch", amount: 0, category: "food" }));
  assert.throws(() => purchases.save({ item: "Lunch", amount: 50, category: "invalid" }));
  purchases.save({ item: "Lunch", amount: 50, category: "food" });
  purchases.clear();
  assert.equal(purchases.list().length, 0);
});

test("surfaces storage failures and ignores invalid stored records", () => {
  const storage = createStorage();
  storage.setItem("saan-napunta-saved-purchases", JSON.stringify([{ id: "x", item: "X", amount: -1, category: "food" }]));
  const purchases = loadPurchases(storage);
  assert.equal(purchases.list().length, 0);
  storage.setItem("saan-napunta-saved-purchases", "invalid json");
  assert.throws(() => purchases.list(), /Could not read/);
});
