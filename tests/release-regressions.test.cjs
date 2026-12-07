const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const read = name => fs.readFileSync(path.join(__dirname, "..", name), "utf8");

test("the release shell stays hidden with missing scripts or an older controlling worker", async () => {
  const html = read("index.html");
  const worker = read("service-worker.js");
  const bootstrap = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const required = [...html.matchAll(/<script src="([^"]+)" data-stride-required defer>/g)].map(match => match[1]);
  const v4Assets = ["./active-workout.js", "./history.js", "./style.css"];
  const stylesheet = html.match(/id="stride-styles" rel="stylesheet" href="([^"]+)"/)[1];
  assert.ok(required.length >= 3);
  for (const asset of [...required, stylesheet]) {
    assert.ok(!v4Assets.includes(asset));
    assert.ok(worker.includes(JSON.stringify(asset)));
    assert.ok(read(asset).length > 0);
  }
  assert.match(html, /<main[^>]+data-stride-shell hidden/);
  assert.match(bootstrap, new RegExp(worker.match(/CACHE_PREFIX \+ "(v\d+)"/)[1]));
  for (const [missing, workerVersion] of [[-1, null], [0, null], [1, null], [2, null], [-1, "stride-app-v4"], [-1, "stride-app-v12"]]) {
    const shell = { hidden: true };
    const startup = { hidden: false };
    const retry = { hidden: true, addEventListener() {} };
    const message = {};
    class MockChannel {
      constructor() {
        this.port1 = { close() {} };
        this.port2 = { reply: data => this.port1.onmessage({ data }) };
      }
    }
    await vm.runInNewContext(bootstrap, {
      showSection() {},
      exerciseCollection: [],
      setTimeout,
      clearTimeout,
      MessageChannel: MockChannel,
      navigator: { serviceWorker: { controller: workerVersion && {
        postMessage: (_, [port]) => port.reply(workerVersion)
      } } },
      document: {
        addEventListener: (_, ready) => ready(),
        querySelectorAll: selector => selector.startsWith("script")
          ? required.map((_, index) => ({ hasAttribute: () => index !== missing }))
          : [shell],
        querySelector: selector => ({
          "#stride-styles": { sheet: {} },
          "#stride-startup": startup,
          "#stride-startup-message": message,
          "#stride-retry": retry
        })[selector]
      }
    });
    const blocked = missing !== -1 || workerVersion === "stride-app-v4";
    assert.equal(shell.hidden, blocked);
    assert.equal(startup.hidden, !blocked);
    assert.equal(retry.hidden, missing === -1);
  }
});

test("duration components are validated and notes leave recorded set positions intact", () => {
  const fields = new Map();
  const context = vm.createContext({
    assert,
    window: { addEventListener() {} },
    document: {
      addEventListener() {},
      querySelectorAll: () => [],
      querySelector(selector) {
        if (!fields.has(selector)) {
          fields.set(selector, { hidden: true, addEventListener() {}, querySelectorAll: () => [] });
        }
        return fields.get(selector);
      }
    }
  });
  vm.runInContext(read("history.v12.js"), context);
  vm.runInContext(`
    assert.equal(parseWorkoutDuration("2", "15", "30"), 8130);
    assert.equal(parseWorkoutDuration("0", "59", "59"), 3599);
    assert.equal(parseWorkoutDuration("0", "0", "0"), 0);
    for (const value of ["", " ", "-1", "0.5", "60", "99", "no", "1e1"]) {
      assert.ok(Number.isNaN(parseWorkoutDuration("0", value, "0")), value);
      assert.ok(Number.isNaN(parseWorkoutDuration("0", "0", value)), value);
    }
    assert.ok(Number.isNaN(parseWorkoutDuration("1000", "0", "0")));
    historyEditOriginal = {
      name: "Start", finishedAt: 1765288000123, startedAt: 1765287000000, durationSeconds: 1000,
      exercises: [{ name: "Bench press", unit: "reps", sets: [{ id: "saved", setNumber: 2, weight: 40, amount: 8 }] }]
    };
    historyEditDraft = cloneHistoryRecord(historyEditOriginal);
    for (const [field, value] of Object.entries({
      name: "Start", date: localDateTimeValue(historyEditOriginal.finishedAt), hours: "0", minutes: "16", seconds: "40"
    })) {
      document.querySelector("#history-edit-" + field).value = value;
    }
    setWorkoutNote(historyEditDraft, "Keep set 2");
    assert.equal(validateHistoryDraft(), "");
    assert.equal(historyEditDraft.finishedAt, historyEditOriginal.finishedAt);
    assert.equal(historyEditDraft.startedAt, historyEditOriginal.startedAt);
    const sets = historyEditDraft.exercises[0].sets;
    assert.equal(sets[0].id, "saved");
    assert.equal(recordedSetNumber(sets[0], 0), 2);
    assert.equal(nextRecordedSetNumber(sets), 3);
    sets.push({ setNumber: 3 });
    removeRecordedSet(sets, 0);
    assert.equal(recordedSetNumber(sets[0], 0), 3);
    const legacy = [{}, {}];
    removeRecordedSet(legacy, 0);
    assert.equal(recordedSetNumber(legacy[0], 0), 2);
    document.querySelector("#history-edit-minutes").value = "99";
    assert.match(validateHistoryDraft(), /0–59/);
  `, context);
});
