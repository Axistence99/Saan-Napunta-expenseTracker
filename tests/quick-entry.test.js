const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../web/js/app.js"), "utf8");

function loadFunctions() {
  const elements = {
    amountInput: { value: "" },
    itemInput: { value: "" },
    noteInput: { value: "" },
    dateInput: { value: "2027-01-01" },
    timeInput: { value: "09:00" },
    entryForm: {}
  };
  const ledger = [
    { item: "Lunch", amount: 100, category: "food", date: "2026-12-01", created: 1 },
    { item: "lunch", amount: 120, category: "food", date: "2026-12-02", created: 2 },
    { item: "Bus", amount: 25, category: "transport", date: "2026-12-03", created: 3 },
    { item: "Pending", amount: 10, category: "food", date: "2026-12-03", pending: true }
  ];
  const context = {
    $: (id) => elements[id],
    liveEntries: () => ledger,
    selectedCategory: "other",
    entryDirty: false,
    clearFieldErrors() {},
    renderChips() {},
    refreshStepperState() {}
  };
  const start = source.indexOf("function applyPurchaseDetails(");
  const end = source.indexOf("function addPurchaseButton(", start);
  assert.ok(start >= 0 && end > start);
  vm.runInNewContext(source.slice(start, end), context);
  return { context, elements };
}

test("reusing an expense fills editable fields but keeps the new date and time", () => {
  const { context, elements } = loadFunctions();
  context.applyPurchaseDetails({ amount: 80, item: "Coffee", note: "Hot", category: "food" });
  assert.equal(elements.amountInput.value, 80);
  assert.equal(elements.itemInput.value, "Coffee");
  assert.equal(elements.noteInput.value, "Hot");
  assert.equal(context.selectedCategory, "food");
  assert.equal(context.entryDirty, true);
  assert.equal(elements.dateInput.value, "2027-01-01");
  assert.equal(elements.timeInput.value, "09:00");
});

test("frequent suggestions use the most recent details and ignore pending entries", () => {
  const { context } = loadFunctions();
  const purchases = context.getFrequentPurchases();
  assert.equal(purchases.length, 2);
  assert.equal(purchases[0].item, "lunch");
  assert.equal(purchases[0].amount, 120);
  assert.equal(purchases[1].item, "Bus");
});

test("saved purchases section stays hidden until there is something to reuse", () => {
  const elements = {
    savedPurchaseSelect: { disabled: true },
    frequentPurchases: { childElementCount: 0 },
    savedPurchasesSection: { hidden: false }
  };
  const context = { $: (id) => elements[id] };
  const start = source.indexOf("function updateSavedPurchasesVisibility()");
  const end = source.indexOf("function updateSavedPurchaseActions()", start);
  assert.ok(start >= 0 && end > start);
  vm.runInNewContext(source.slice(start, end), context);

  context.updateSavedPurchasesVisibility();
  assert.equal(elements.savedPurchasesSection.hidden, true);
  elements.frequentPurchases.childElementCount = 1;
  context.updateSavedPurchasesVisibility();
  assert.equal(elements.savedPurchasesSection.hidden, false);
  elements.frequentPurchases.childElementCount = 0;
  elements.savedPurchaseSelect.disabled = false;
  context.updateSavedPurchasesVisibility();
  assert.equal(elements.savedPurchasesSection.hidden, false);
});
