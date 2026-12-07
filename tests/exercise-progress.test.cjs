const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");

test("completed sets drive chronological charts and records through history changes", async () => {
  const elements = new Map();
  const context = vm.createContext({
    assert,
    document: {
      querySelector(selector) {
        if (!elements.has(selector)) {
          elements.set(selector, {
            hidden: true,
            events: {},
            addEventListener(event, callback) { this.events[event] = callback; },
            querySelectorAll() { return []; },
            focus() {}
          });
        }
        return elements.get(selector);
      },
      querySelectorAll() { return []; },
      addEventListener() {}
    },
    window: { addEventListener() {} },
    completedWorkoutsKey: "history",
    customExercisesKey: "custom"
  });
  for (const file of ["history.v12.js", "exercise-progress.js"]) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", file), "utf8"), context);
  }
  await vm.runInContext(`(async () => {
    const make = (id, finishedAt, sets, unit = "reps", name = "Old name") => ({
      id, name: id, finishedAt, durationSeconds: 600,
      exercises: [{ name, customExerciseId: "stable-id", unit, sets }]
    });
    const set = (weight, amount) => ({ weight, amount });
    const first = make("first", 10, [set(100.5, 6), set(100.5, 5), set(null, 15)]);
    const latest = make("latest", 10, [set(105.25, 4), set(90, 12)], "reps", "New name");
    const timed = make("timed", 20, [set(null, 50)], "seconds");
    const notesOnly = make("notes", 30, []);
    let storage = JSON.stringify([first, latest, timed, notesOnly]);
    globalThis.readSharedItem = () => storage;
    globalThis.writeSharedItem = (_, value) => { storage = value; };
    globalThis.withStorageWrite = (_, write) => write();
    refreshWorkoutHistory = () => { historyWorkouts = readWorkoutHistory(); };
    showHistoryList = () => {};

    const key = performanceKey(first.exercises[0]);
    const summary = () => exerciseSessions(readWorkoutHistory(), key).reverse().map(summarizeProgressSession);
    const all = summary();
    assert.equal(all.map(session => session.workout.id).join(","), "first,latest");
    assert.equal(all[0].values.volume.value, 1105.5);
    assert.equal(all[0].values.bodyweight.value, 15);
    assert.equal(all[1].values.estimate.set.amount, 4);
    assert.equal(progressBest(all, "weight").workout.id, "latest");

    latest.exercises[0].sets[0].weight = 95;
    storage = JSON.stringify([first, latest, timed, notesOnly]);
    assert.equal(progressBest(summary(), "weight").workout.id, "first");
    pendingHistoryDelete = "first";
    historyDeleteDialog.returnValue = "delete";
    await historyDeleteDialog.events.close();
    assert.equal(progressBest(summary(), "weight").values.weight.value, 95);

    const [timedSession] = exerciseSessions(readWorkoutHistory(), performanceKey(timed.exercises[0]));
    const { values } = summarizeProgressSession(timedSession);
    assert.equal(values.seconds.value, 50);
    assert.equal(values.estimate, undefined);
    storage = "[]";
    assert.equal(summary().length, 0);
    assert.equal(progressRangeStart("month", new Date(2026, 2, 31)), +new Date(2026, 1, 28));
    assert.equal(progressRangeStart("week", new Date(2026, 11, 7)), +new Date(2026, 10, 30));
  })()`, context);
});
