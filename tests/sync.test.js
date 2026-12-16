const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function loadSync(hostname, options = {}) {
  const window = {
    location: { hostname },
    addEventListener() {},
    ...options
  };
  const sourcePath = path.join(__dirname, "../web/js/sync.js");
  const source = fs.readFileSync(sourcePath, "utf8");
  vm.runInNewContext(source, { window, console, Date, Map, Set });
  return window.SaanSync;
}

test("merges records by newest timestamp and keeps the local record on a tie", () => {
  const sync = loadSync("example.com");
  const local = [{ id: "one", updatedAt: 5 }, { id: "two", updatedAt: 9 }];
  const remote = [{ id: "one", updatedAt: 8 }, { id: "two", updatedAt: 9 }];
  const merged = sync.mergeLedgers(local, remote);

  assert.equal(merged.length, 2);
  assert.equal(merged[0], remote[0]);
  assert.equal(merged[1], local[1]);
});

test("ignores invalid records and removes expired tombstones", () => {
  const sync = loadSync("example.com");
  const recentDeletion = { id: "recent", updatedAt: Date.now(), deleted: true };
  const oldDeletion = { id: "old", updatedAt: 1, deleted: true };
  const oldEntry = { id: "kept", updatedAt: 1 };
  const merged = sync.mergeLedgers([null, {}, recentDeletion, oldDeletion, oldEntry], []);

  assert.deepEqual(Array.from(merged, (entry) => entry.id), ["recent", "kept"]);
});

test("compares ledger records independently of order", () => {
  const sync = loadSync("example.com");
  const first = { id: "one", updatedAt: 1 };
  const second = { id: "two", created: 2, deleted: true };

  assert.equal(sync.sameLedger([first, second], [second, first]), true);
  assert.equal(sync.sameLedger([first], [second]), false);
  assert.equal(sync.sameLedger([first], [first, second]), false);
});

test("only enables the demo adapter locally or with explicit opt-in", () => {
  assert.equal(loadSync("example.com").state().adapter, "offline");
  assert.equal(loadSync("localhost").state().adapter, "mock");
  assert.equal(loadSync("127.0.0.1").state().adapter, "mock");
  assert.equal(loadSync("example.com", { SAAN_ENABLE_DEMO_SYNC: true }).state().adapter, "mock");
});
