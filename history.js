// Read the same records written by Finish Workout. Historical names and sets are snapshots.
const historySection = document.querySelector("#history");
const historyStatus = document.querySelector("#history-status");
const historyListView = document.querySelector("#history-list-view");
const historyList = document.querySelector("#completed-workout-list");
const historyEmpty = document.querySelector("#history-empty");
const historyDetail = document.querySelector("#history-detail-view");
const historyDetailName = document.querySelector("#history-detail-name");
const historyDetailExercises = document.querySelector("#history-detail-exercises");
const historyProgress = document.querySelector("#history-progress-view");
const progressButton = document.querySelector("#open-exercise-progress");
const progressPicker = document.querySelector("#history-exercise-picker");
const progressResults = document.querySelector("#exercise-progress-results");
const historyDeleteDialog = document.querySelector("#delete-history-dialog");
const historyDateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

let historyWorkouts = [];
let selectedHistoryWorkout = null;
let pendingHistoryDelete = null;

function readWorkoutHistory() {
  const saved = JSON.parse(readSharedItem(completedWorkoutsKey) || "[]");
  if (!Array.isArray(saved) || saved.some(workout =>
    typeof workout?.id !== "string" || typeof workout.name !== "string" ||
    !Number.isFinite(workout.finishedAt) || !Number.isFinite(workout.durationSeconds) ||
    !Array.isArray(workout.exercises) || workout.exercises.some(entry =>
      typeof entry?.name !== "string" || !["reps", "seconds"].includes(entry.unit) ||
      !Array.isArray(entry.sets) || entry.sets.length === 0 ||
      entry.sets.some(set => !Number.isFinite(set?.amount) || (set.weight !== null && !Number.isFinite(set.weight)))
    )
  )) {
    throw new Error("Unexpected workout history data");
  }
  // Reverse first so newer saves come first even if two timestamps are identical.
  return saved.reverse().sort((first, second) => second.finishedAt - first.finishedAt);
}

function historyNode(tag, label = "", className = "") {
  const element = document.createElement(tag);
  element.textContent = label;
  if (className) {
    element.className = className;
  }
  return element;
}

function historyDate(workout) {
  return historyDateFormat.format(workout.finishedAt);
}

function workoutDuration(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remainder = seconds % 60;
  return [hours && hours + "h", minutes && minutes + "m", remainder + "s"].filter(Boolean).join(" ");
}

function workoutMetadata(workout) {
  const count = workout.exercises.length;
  const exerciseCount = count + (count === 1 ? " exercise" : " exercises");
  return historyDate(workout) + " · " + workoutDuration(workout.durationSeconds) + " · " + exerciseCount;
}

function performanceKey(entry) {
  // Custom IDs survive renames. Recording in seconds and reps produces separate comparisons.
  const identity = entry.customExerciseId ? "custom:" + entry.customExerciseId : "built-in:" + entry.name;
  return JSON.stringify([identity, entry.unit]);
}

function exerciseSessions(workouts, key) {
  const sessions = [];
  for (const workout of workouts) {
    const matching = workout.exercises.filter(entry => performanceKey(entry) === key);
    if (matching.length > 0) {
      sessions.push({ workout, exercise: matching[0], sets: matching.flatMap(entry => entry.sets) });
    }
  }
  return sessions;
}

function setWeight(set, workout) {
  return set.weight === null ? "Bodyweight" : set.weight + " " + (workout.weightUnit || "lb");
}

function setAmount(set, unit) {
  return set.amount + (unit === "seconds" ? " sec" : set.amount === 1 ? " rep" : " reps");
}

function bestSetSummary(sets, unit, workout, label = "Best set") {
  const best = sets.reduce((leader, set) => {
    const weight = set.weight ?? 0;
    const leaderWeight = leader.weight ?? 0;
    const difference = unit === "seconds"
      ? set.amount - leader.amount || weight - leaderWeight
      : weight - leaderWeight || set.amount - leader.amount;
    return difference > 0 ? set : leader;
  });
  return label + ": " + setWeight(best, workout) + " × " + setAmount(best, unit);
}

function historySetTable(sets, unit, workout, caption) {
  const table = historyNode("table", "", "history-set-table");
  table.createCaption().textContent = caption;
  table.caption.className = "visually-hidden";
  const headings = table.createTHead().insertRow();
  for (const label of ["Set", "Weight", unit === "seconds" ? "Seconds" : "Reps"]) {
    const heading = historyNode("th", label);
    heading.scope = "col";
    headings.append(heading);
  }
  const body = table.createTBody();
  sets.forEach((set, index) => {
    const row = body.insertRow();
    for (const value of [index + 1, setWeight(set, workout), set.amount]) {
      row.insertCell().textContent = value;
    }
  });
  return table;
}

function renderWorkoutHistory() {
  historyList.replaceChildren();
  historyEmpty.hidden = historyWorkouts.length > 0;
  progressButton.hidden = historyWorkouts.length === 0;

  for (const workout of historyWorkouts) {
    const item = historyNode("li");
    const card = historyNode("button", "", "exercise-card history-card");
    card.type = "button";
    card.dataset.workoutId = workout.id;
    card.append(historyNode("strong", workout.name), historyNode("span", workoutMetadata(workout)));
    card.addEventListener("click", () => openHistoryWorkout(workout.id));
    item.append(card);
    historyList.append(item);
  }
}

function showHistoryList(focusWorkout = null) {
  selectedHistoryWorkout = null;
  historyListView.hidden = false;
  historyDetail.hidden = true;
  historyProgress.hidden = true;
  if (focusWorkout !== null) {
    const card = [...historyList.querySelectorAll("button")].find(button => button.dataset.workoutId === focusWorkout);
    (card || document.querySelector("#history-heading")).focus();
  }
}

function openHistoryWorkout(id, focus = true) {
  const index = historyWorkouts.findIndex(workout => workout.id === id);
  if (index === -1) {
    showHistoryList();
    return;
  }
  const workout = historyWorkouts[index];
  selectedHistoryWorkout = id;
  historyDetailName.textContent = workout.name;
  document.querySelector("#history-detail-meta").textContent = workoutMetadata(workout);
  historyDetailExercises.replaceChildren();

  for (const entry of workout.exercises) {
    const card = historyNode("article", "", "planner-panel history-exercise");
    card.append(
      historyNode("h3", entry.name),
      historyNode("p", bestSetSummary(entry.sets, entry.unit, workout), "history-best-set"),
      historySetTable(entry.sets, entry.unit, workout, "Completed sets for " + entry.name)
    );

    const [previous] = exerciseSessions(historyWorkouts.slice(index + 1), performanceKey(entry));
    if (previous) {
      const comparison = historyNode("details", "", "history-comparison");
      const summary = historyNode("summary");
      summary.append(
        historyNode("strong", "Previous workout · " + historyDate(previous.workout)),
        historyNode("span", bestSetSummary(previous.sets, entry.unit, previous.workout))
      );
      comparison.append(summary, historySetTable(previous.sets, entry.unit, previous.workout, "Previous sets for " + entry.name));
      card.append(comparison);
    } else {
      card.append(historyNode("p", "No earlier workout logged for this exercise in " +
        (entry.unit === "seconds" ? "seconds." : "reps."), "history-comparison"));
    }
    historyDetailExercises.append(card);
  }

  historyListView.hidden = true;
  historyProgress.hidden = true;
  historyDetail.hidden = false;
  if (focus) {
    historyDetailName.focus();
  }
}

function renderExerciseProgress() {
  progressResults.replaceChildren();
  for (const { workout, exercise, sets } of exerciseSessions(historyWorkouts, progressPicker.value).slice(0, 5)) {
    const card = historyNode("article", "", "planner-panel history-exercise");
    card.append(
      historyNode("h3", workout.name),
      historyNode("p", historyDate(workout)),
      historyNode("p", bestSetSummary(sets, exercise.unit, workout), "history-best-set"),
      historySetTable(sets, exercise.unit, workout, "Completed sets for " + exercise.name)
    );
    progressResults.append(card);
  }
}

function openExerciseProgress(focus = true) {
  if (historyWorkouts.length === 0) {
    showHistoryList();
    return;
  }
  const selected = progressPicker.value;
  const options = new Map();
  for (const workout of historyWorkouts) {
    for (const entry of workout.exercises) {
      const key = performanceKey(entry);
      if (!options.has(key)) {
        options.set(key, entry.name + (entry.unit === "seconds" ? " (seconds)" : " (reps)"));
      }
    }
  }
  const sortedOptions = [...options].sort((first, second) => first[1].localeCompare(second[1]));
  progressPicker.replaceChildren(...sortedOptions.map(([key, label]) => new Option(label, key)));
  if (options.has(selected)) {
    progressPicker.value = selected;
  }
  renderExerciseProgress();
  historyListView.hidden = true;
  historyDetail.hidden = true;
  historyProgress.hidden = false;
  if (focus) {
    document.querySelector("#exercise-progress-heading").focus();
  }
}

function refreshWorkoutHistory() {
  try {
    historyWorkouts = readWorkoutHistory();
    renderWorkoutHistory();
    if (!historyDetail.hidden) {
      openHistoryWorkout(selectedHistoryWorkout, false);
    } else if (!historyProgress.hidden) {
      openExerciseProgress(false);
    }
  } catch {
    historyWorkouts = [];
    renderWorkoutHistory();
    showHistoryList();
    historyEmpty.hidden = true;
    historyStatus.textContent = "Saved workouts could not be opened. Check browser storage and reload.";
  }
}

progressButton.addEventListener("click", () => openExerciseProgress());
progressPicker.addEventListener("change", renderExerciseProgress);
for (const back of document.querySelectorAll(".back-to-history")) {
  back.addEventListener("click", () => {
    if (!historyProgress.hidden) {
      showHistoryList();
      progressButton.focus();
    } else {
      showHistoryList(selectedHistoryWorkout);
    }
  });
}

document.querySelector("#delete-history-workout").addEventListener("click", () => {
  const workout = historyWorkouts.find(item => item.id === selectedHistoryWorkout);
  if (!workout) {
    return;
  }
  pendingHistoryDelete = workout.id;
  historyDeleteDialog.returnValue = "";
  document.querySelector("#delete-history-description").textContent =
    "Remove “" + workout.name + "” from " + historyDate(workout) + "? Its sets will also be removed from progress comparisons.";
  historyDeleteDialog.showModal();
});

historyDeleteDialog.addEventListener("close", async () => {
  const id = pendingHistoryDelete;
  pendingHistoryDelete = null;
  if (historyDeleteDialog.returnValue !== "delete" || !id) {
    return;
  }
  try {
    const deleted = await withStorageWrite([completedWorkoutsKey], () => {
      // Use the same lock as Finish Workout so concurrent saves are kept.
      const latest = readWorkoutHistory();
      const remaining = latest.filter(workout => workout.id !== id);
      if (remaining.length === latest.length) {
        return false;
      }
      // Store in save order for the same timestamp tie-breaking used when reading.
      writeSharedItem(completedWorkoutsKey, JSON.stringify(remaining.reverse()));
      return true;
    });
    showHistoryList();
    refreshWorkoutHistory();
    historyStatus.textContent = deleted ? "Workout deleted." : "This workout was already removed in another tab.";
    document.querySelector("#history-heading").focus();
  } catch {
    historyStatus.textContent = "Could not delete this workout. Check browser storage and try again.";
  }
});

document.querySelector(".site-nav a[href='#history']").addEventListener("click", () => {
  if (!historySection.hidden) {
    showHistoryList();
    document.querySelector("#history-heading").focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
});

window.addEventListener("hashchange", () => {
  if (window.location.hash === "#history") {
    historyStatus.textContent = "";
    showHistoryList();
    refreshWorkoutHistory();
  }
});
window.addEventListener("storage", event => {
  if ((event.key === completedWorkoutsKey || event.key === null) && !historySection.hidden) {
    refreshWorkoutHistory();
  }
});
if (!historySection.hidden) {
  refreshWorkoutHistory();
}
