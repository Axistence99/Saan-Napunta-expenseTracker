(function (global) {
  "use strict";

  const STORAGE_KEY = "saan-napunta-saved-purchases";
  const MAX_SAVED_PURCHASES = 100;
  const ALLOWED_CATEGORIES = new Set([
    "food", "transport", "bills", "load", "groceries", "school", "health", "fun", "other"
  ]);

  function cleanText(value, maxLength) {
    if (typeof value !== "string") return "";
    return value.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, maxLength);
  }

  function cleanPurchase(purchase) {
    if (!purchase || typeof purchase !== "object") return null;
    const id = cleanText(purchase.id, 80);
    const item = cleanText(purchase.item, 60);
    const amount = Number(purchase.amount);
    if (!id || !item || !Number.isFinite(amount) || amount <= 0 || amount > 10000000) return null;
    if (!ALLOWED_CATEGORIES.has(purchase.category)) return null;

    return {
      id,
      item,
      amount: Math.round(amount * 100) / 100,
      category: purchase.category,
      note: cleanText(purchase.note, 200)
    };
  }

  function list() {
    try {
      const stored = JSON.parse(global.localStorage.getItem(STORAGE_KEY) || "[]");
      if (!Array.isArray(stored)) return [];
      return stored.map(cleanPurchase).filter(Boolean).slice(0, MAX_SAVED_PURCHASES);
    } catch (error) {
      throw new Error("Could not read saved purchases.", { cause: error });
    }
  }

  function save(purchase) {
    const savedPurchases = list();
    if (savedPurchases.length >= MAX_SAVED_PURCHASES) {
      throw new Error("You can save up to 100 purchases. Remove one first.");
    }
    const id = global.crypto && global.crypto.randomUUID
      ? global.crypto.randomUUID()
      : `purchase-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const cleanedPurchase = cleanPurchase({ ...purchase, id });
    if (!cleanedPurchase || cleanedPurchase.amount <= 0) throw new Error("Check the purchase details.");
    savedPurchases.push(cleanedPurchase);
    global.localStorage.setItem(STORAGE_KEY, JSON.stringify(savedPurchases));
    return cleanedPurchase;
  }

  function remove(id) {
    const savedPurchases = list();
    const remainingPurchases = savedPurchases.filter((purchase) => purchase.id !== id);
    global.localStorage.setItem(STORAGE_KEY, JSON.stringify(remainingPurchases));
  }

  function clear() {
    global.localStorage.removeItem(STORAGE_KEY);
  }

  global.SaanSavedPurchases = { list, save, remove, clear };
})(window);
