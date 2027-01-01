const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const sourcePath = path.join(__dirname, "../web/js/app.js");
const source = fs.readFileSync(sourcePath, "utf8");

function createForm() {
  const purchase = { id: "lunch", item: "Lunch", amount: 125, category: "food", note: "Meal" };
  const elements = {
    savedPurchaseSelect: { value: "lunch" },
    savedPurchaseActions: { hidden: true },
    amountInput: { value: "" },
    itemInput: { value: "" },
    noteInput: { value: "" },
    dateInput: { value: "2027-01-01" },
    timeInput: { value: "12:30" },
    entryForm: {}
  };
  let changeHandler;
  elements.savedPurchaseSelect.addEventListener = (eventName, handler) => {
    if (eventName === "change") changeHandler = handler;
  };

  const context = {
    window: { SaanSavedPurchases: { list: () => [purchase] } },
    $: (id) => elements[id],
    selectedCategory: "other",
    entryDirty: false,
    clearFieldErrors() {},
    renderChips() {},
    refreshStepperState() {},
    toast() {},
    console
  };
  vm.createContext(context);
  const functionsStart = source.indexOf("function updateSavedPurchaseActions()");
  const functionsEnd = source.indexOf("function removeSavedPurchase()", functionsStart);
  assert.ok(functionsStart >= 0 && functionsEnd > functionsStart);
  vm.runInContext(source.slice(functionsStart, functionsEnd), context);
  const listenerStart = source.indexOf('$("savedPurchaseSelect").addEventListener("change"');
  const listenerEnd = source.indexOf('$("savePurchaseTemplate").addEventListener', listenerStart);
  assert.ok(listenerStart >= 0 && listenerEnd > listenerStart);
  vm.runInContext(source.slice(listenerStart, listenerEnd), context);
  return { elements, context, change: () => changeHandler() };
}

test("selecting a saved purchase fills expense details without changing date or time", () => {
  const form = createForm();
  form.change();
  assert.equal(form.elements.amountInput.value, 125);
  assert.equal(form.elements.itemInput.value, "Lunch");
  assert.equal(form.elements.noteInput.value, "Meal");
  assert.equal(form.context.selectedCategory, "food");
  assert.equal(form.context.entryDirty, true);
  assert.equal(form.elements.dateInput.value, "2027-01-01");
  assert.equal(form.elements.timeInput.value, "12:30");
  assert.equal(form.elements.savedPurchaseActions.hidden, false);
});

test("clearing the selection leaves the expense draft unchanged", () => {
  const form = createForm();
  form.change();
  form.elements.savedPurchaseSelect.value = "";
  form.change();
  assert.equal(form.elements.itemInput.value, "Lunch");
  assert.equal(form.elements.savedPurchaseActions.hidden, true);
});
