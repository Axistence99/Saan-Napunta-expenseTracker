(function (global) {
  "use strict";

  const STORAGE_KEY = "saan-napunta-recurring";
  const FREQUENCIES = new Set(["daily", "weekly", "monthly", "yearly"]);

  function nextDate(currentDate, frequency, anchorDay) {
    const parts = currentDate.split("-").map(Number);
    const year = parts[0];
    const month = parts[1] - 1;
    const day = parts[2];
    const date = new Date(year, month, day, 12);
    if (frequency === "daily") date.setDate(date.getDate() + 1);
    else if (frequency === "weekly") date.setDate(date.getDate() + 7);
    else if (frequency === "monthly" || frequency === "yearly") {
      const targetMonth = month + (frequency === "monthly" ? 1 : 12);
      const lastDay = new Date(year, targetMonth + 1, 0).getDate();
      date.setDate(1);
      date.setMonth(targetMonth);
      date.setDate(Math.min(anchorDay || day, lastDay));
    } else throw new Error("Unsupported frequency.");
    const yyyy = String(date.getFullYear()).padStart(4, "0");
    const mm = String(date.getMonth() + 1).padStart(2, "0");
    const dd = String(date.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  function isValidDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parts = value.split("-").map(Number);
    const date = new Date(parts[0], parts[1] - 1, parts[2], 12);
    return date.getFullYear() === parts[0] && date.getMonth() === parts[1] - 1 && date.getDate() === parts[2];
  }

  function isValidReminder(item) {
    if (!item || typeof item !== "object") return false;
    if (typeof item.id !== "string" || !/^r[a-z0-9]{1,80}$/.test(item.id)) return false;
    if (typeof item.item !== "string" || !item.item.trim() || item.item.length > 60) return false;
    if (typeof item.note !== "string" || item.note.length > 200) return false;
    if (item.anchorDay !== undefined && (!Number.isInteger(item.anchorDay) || item.anchorDay < 1 || item.anchorDay > 31)) return false;
    if (typeof item.category !== "string" || !["food", "transport", "bills", "load", "groceries", "school", "health", "fun", "other"].includes(item.category)) return false;
    if (typeof item.amount !== "number" || !Number.isFinite(item.amount) || item.amount <= 0 || item.amount > 10000000) return false;
    return FREQUENCIES.has(item.frequency) && isValidDate(item.dueDate);
  }

  function list() {
    const data = JSON.parse(global.localStorage.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(data) || data.some((item) => !isValidReminder(item))) {
      throw new Error("Could not read recurring expenses.");
    }
    return data;
  }

  function saveAll(items) {
    global.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  }

  function add(purchase, frequency, dueDate) {
    if (!FREQUENCIES.has(frequency) || !isValidDate(dueDate)) {
      throw new Error("Choose a frequency and a valid date.");
    }
    const items = list();
    if (items.length >= 100) throw new Error("You can add up to 100 recurring expenses.");
    const id = `r${Date.now()}${Math.random().toString(36).slice(2)}`;
    const reminder = { id, item: purchase.item, amount: purchase.amount, category: purchase.category,
      note: purchase.note, frequency, dueDate, anchorDay: Number(dueDate.slice(8, 10)) };
    if (!isValidReminder(reminder)) throw new Error("Check the recurring expense details.");
    items.push(reminder);
    saveAll(items);
  }

  function remove(id) {
    saveAll(list().filter((item) => item.id !== id));
  }

  function advance(id) {
    const items = list();
    const item = items.find((candidate) => candidate.id === id);
    if (!item) return;
    item.dueDate = nextDate(item.dueDate, item.frequency, item.anchorDay);
    saveAll(items);
  }

  function clear() {
    global.localStorage.removeItem(STORAGE_KEY);
  }

  global.SaanRecurring = { list, add, remove, advance, clear, nextDate };
})(window);
