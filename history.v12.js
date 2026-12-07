// Read the same records written by Finish Workout. Historical names and sets are snapshots.
const historySection = document.querySelector("#history");
const historyStatus = document.querySelector("#history-status");
const historyListView = document.querySelector("#history-list-view");
const historyList = document.querySelector("#completed-workout-list");
const historyEmpty = document.querySelector("#history-empty");
const historyDetail = document.querySelector("#history-detail-view");
const historyDetailName = document.querySelector("#history-detail-name");
const historyDetailExercises = document.querySelector("#history-detail-exercises");
const historyEditView = document.querySelector("#history-edit-view");
const historyEditExercises = document.querySelector("#history-edit-exercises");
const historyEditError = document.querySelector("#history-edit-error");
const historyProgress = document.querySelector("#history-progress-view");
const progressButton = document.querySelector("#open-exercise-progress");
const progressPicker = document.querySelector("#history-exercise-picker");
const progressResults = document.querySelector("#exercise-progress-results");
const historyDeleteDialog = document.querySelector("#delete-history-dialog");
const historyDiscardDialog = document.querySelector("#discard-history-edit-dialog");
const historyRemoveExerciseDialog = document.querySelector("#remove-history-exercise-dialog");
const historyDateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

let historyWorkouts = [];
let selectedHistoryWorkout = null;
let pendingHistoryDelete = null;
let historyEditDraft = null;
let historyEditOriginal = null;
let historyEditBaseline = null;
let pendingDiscardAction = null;
let pendingExerciseRemoval = null;
let allowHistoryEditNavigation = false;

function cloneHistoryRecord(record) {
  return JSON.parse(JSON.stringify(record));
}

function editValues(record) {
  return JSON.stringify(record);
}

function historyEditIsDirty() {
  return historyEditDraft !== null && editValues(historyEditDraft) !== editValues(historyEditBaseline);
}

function setHistoryEditError(message = "") {
  historyEditError.textContent = message;
  historyEditError.hidden = !message;
}

function localDateTimeValue(timestamp) {
  const date = new Date(timestamp);
  const local = new Date(timestamp - date.getTimezoneOffset() * 60 * 1000);
  return local.toISOString().slice(0, 19);
}

function parseLocalDateTime(value) {
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : null;
}

function parseWorkoutDuration(hours, minutes, seconds) {
  const components = [hours, minutes, seconds];
  if (!components.every(value => /^\d+$/.test(value))) {
    return NaN;
  }
  const [h, m, s] = components.map(Number);
  return h <= 999 && m <= 59 && s <= 59 ? h * 3600 + m * 60 + s : NaN;
}

function draftDuration() {
  return parseWorkoutDuration(...["hours", "minutes", "seconds"].map(unit =>
    document.querySelector("#history-edit-" + unit).value
  ));
}

function draftFinishedAt() {
  const value = document.querySelector("#history-edit-date").value;
  const original = historyEditOriginal.finishedAt;
  // datetime-local displays seconds. Preserve the original timestamp if the field is unchanged.
  return parseLocalDateTime(value) === parseLocalDateTime(localDateTimeValue(original))
    ? original : parseLocalDateTime(value);
}

function syncHistorySummaryDraft() {
  if (!historyEditDraft) {
    return;
  }
  historyEditDraft.name = document.querySelector("#history-edit-name").value;
  const finishedAt = draftFinishedAt();
  historyEditDraft.finishedAt = finishedAt;
  if (finishedAt !== null) {
    historyEditDraft.date = new Date(finishedAt).toISOString();
  } else {
    historyEditDraft.date = "";
  }
  const durationSeconds = draftDuration();
  historyEditDraft.durationSeconds = Number.isFinite(durationSeconds) ? durationSeconds : null;
  if (Number.isFinite(durationSeconds) && finishedAt !== null) {
    historyEditDraft.durationSeconds = durationSeconds;
    if (finishedAt !== historyEditOriginal.finishedAt || durationSeconds !== historyEditOriginal.durationSeconds) {
      historyEditDraft.startedAt = finishedAt - durationSeconds * 1000;
    } else if ("startedAt" in historyEditOriginal) {
      historyEditDraft.startedAt = historyEditOriginal.startedAt;
    } else {
      delete historyEditDraft.startedAt;
    }
  }
}

function readWorkoutHistory() {
  const saved = JSON.parse(readSharedItem(completedWorkoutsKey) || "[]");
  if (!Array.isArray(saved) || saved.some(workout =>
    typeof workout?.id !== "string" || typeof workout.name !== "string" ||
    !Number.isFinite(workout.finishedAt) || !Number.isFinite(workout.durationSeconds) ||
    !Array.isArray(workout.exercises) || workout.exercises.some(entry =>
      typeof entry?.name !== "string" || !["reps", "seconds"].includes(entry.unit) ||
      !Array.isArray(entry.sets) ||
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

function setWorkoutNote(record, value) {
  if (value.trim()) {
    record.notes = value;
  } else {
    delete record.notes;
  }
}

function historyNotes(record, title, editable = false) {
  const details = historyNode("details", "", "workout-notes");
  details.append(historyNode("summary", title));
  if (editable) {
    const label = historyNode("label", title + " (optional)", "planner-field");
    const field = document.createElement("textarea");
    field.rows = 3;
    field.maxLength = 2000;
    field.value = record.notes ?? "";
    field.addEventListener("input", () => setWorkoutNote(record, field.value));
    label.append(field);
    details.append(label);
  } else {
    details.append(historyNode("p", record.notes, "note-text"));
  }
  return details;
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

function historyExerciseIdentity(entry) {
  return entry.customExerciseId ? "custom:" + entry.customExerciseId : "built-in:" + entry.name;
}

function performanceKey(entry) {
  return JSON.stringify([historyExerciseIdentity(entry), entry.unit]);
}

function exerciseSessions(workouts, key) {
  const sessions = [];
  for (const workout of workouts) {
    const matching = workout.exercises.filter(entry => entry.sets.length && performanceKey(entry) === key);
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

function recordedSetNumber(set, index) {
  return set.setNumber ?? index + 1;
}

function nextRecordedSetNumber(sets) {
  return sets.reduce((highest, set, index) => Math.max(highest, recordedSetNumber(set, index)), 0) + 1;
}

function removeRecordedSet(sets, index) {
  // Older sets without explicit numbers use their array position. Keep that position
  // for surviving sets that would otherwise shift after the removal.
  sets.forEach((set, position) => {
    if (position > index && set.setNumber == null) {
      set.setNumber = recordedSetNumber(set, position);
    }
  });
  sets.splice(index, 1);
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
    for (const value of [recordedSetNumber(set, index), setWeight(set, workout), set.amount]) {
      row.insertCell().textContent = value;
    }
  });
  return table;
}

function historyEditInput(label, className, value, options = {}) {
  const wrapper = historyNode("label", label, "planner-field");
  const input = document.createElement("input");
  input.className = className;
  input.type = "number";
  input.value = value;
  input.min = String(options.min ?? 0);
  input.max = String(options.max ?? 1000000);
  input.step = options.step || "1";
  input.inputMode = options.step === "any" ? "decimal" : "numeric";
  input.required = options.required !== false;
  wrapper.append(input);
  return { wrapper, input };
}

function renderHistoryEditExercises() {
  const notesOpen = new Set([...historyEditExercises.querySelectorAll("details[open]")].map(details => details.noteEntry));
  historyEditExercises.replaceChildren();
  historyEditDraft.exercises.forEach((entry, exerciseIndex) => {
    const card = historyNode("fieldset", "", "planner-panel history-edit-exercise");
    const heading = historyNode("legend", entry.name);
    const top = historyNode("div", "", "history-edit-exercise-heading");
    const unitLabel = historyNode("label", "Record in", "planner-field");
    const unit = document.createElement("select");
    unit.append(new Option("Repetitions", "reps"), new Option("Seconds", "seconds"));
    unit.value = entry.unit;
    unit.addEventListener("change", () => {
      entry.unit = unit.value;
      renderHistoryEditExercises();
    });
    unitLabel.append(unit);
    const removeExercise = historyNode("button", "Remove exercise", "secondary-button");
    removeExercise.type = "button";
    removeExercise.addEventListener("click", () => requestHistoryExerciseRemoval(exerciseIndex));
    top.append(unitLabel, removeExercise);
    card.append(heading, top);

    const sets = historyNode("div", "", "history-edit-sets");
    entry.sets.forEach((set, setIndex) => {
      const number = recordedSetNumber(set, setIndex);
      const row = historyNode("div", "", "history-edit-set");
      row.append(historyNode("strong", "Set " + number, "history-edit-set-number"));
      const weightField = historyEditInput("Weight (lb)", "history-edit-weight",
        set.weight === null ? "" : set.weight, { step: "any", required: false });
      weightField.input.placeholder = "Bodyweight";
      weightField.input.setAttribute("aria-label", entry.name + " set " + number + " weight in pounds, optional");
      weightField.input.addEventListener("input", () => {
        set.weight = weightField.input.value === "" ? null : Number(weightField.input.value);
      });
      const amountLabel = entry.unit === "seconds" ? "Seconds" : "Reps";
      const amountField = historyEditInput(amountLabel, "history-edit-amount", set.amount, { min: 1 });
      amountField.input.setAttribute("aria-label", entry.name + " set " + number + " " + amountLabel.toLowerCase());
      amountField.input.addEventListener("input", () => { set.amount = Number(amountField.input.value); });
      const removeSet = historyNode("button", "Remove set", "secondary-button history-remove-set");
      removeSet.type = "button";
      removeSet.disabled = entry.sets.length === 1;
      removeSet.setAttribute("aria-label", "Remove " + entry.name + " set " + number);
      removeSet.addEventListener("click", () => {
        removeRecordedSet(entry.sets, setIndex);
        renderHistoryEditExercises();
      });
      row.append(weightField.wrapper, amountField.wrapper, removeSet);
      sets.append(row);
    });
    const addSet = historyNode("button", "Add set", "secondary-button");
    addSet.type = "button";
    addSet.addEventListener("click", () => {
      entry.sets.push({
        weight: null,
        amount: 1,
        targetReps: entry.unit === "reps" ? 1 : null,
        completedAt: historyEditDraft.finishedAt,
        setNumber: nextRecordedSetNumber(entry.sets)
      });
      renderHistoryEditExercises();
      const exercise = historyEditExercises.children[exerciseIndex];
      exercise.querySelector(".history-edit-set:last-child .history-edit-amount").focus();
    });
    const notes = historyNotes(entry, "Exercise notes", true);
    notes.noteEntry = entry;
    notes.open = notesOpen.has(entry);
    card.append(sets, addSet, notes);
    historyEditExercises.append(card);
  });
}

function fillHistoryExercisePicker() {
  const picker = document.querySelector("#history-add-exercise-picker");
  const selected = picker.value;
  picker.replaceChildren(new Option("Choose an exercise", ""));
  for (const entry of allExercises()) {
    const option = new Option(entry.name, entry.name);
    if (entry.id) {
      option.dataset.customExerciseId = entry.id;
    }
    picker.append(option);
  }
  if ([...picker.options].some(option => option.value === selected)) {
    picker.value = selected;
  }
}

function openHistoryEditor() {
  const workout = historyWorkouts.find(item => item.id === selectedHistoryWorkout);
  if (!workout) {
    showHistoryList();
    return;
  }
  historyEditOriginal = cloneHistoryRecord(workout);
  historyEditDraft = cloneHistoryRecord(workout);
  document.querySelector("#history-edit-notes").replaceChildren(historyNotes(historyEditDraft, "Workout notes", true));
  document.querySelector("#history-edit-name").value = workout.name;
  document.querySelector("#history-edit-date").value = localDateTimeValue(workout.finishedAt);
  document.querySelector("#history-edit-hours").value = Math.floor(workout.durationSeconds / 3600);
  document.querySelector("#history-edit-minutes").value = Math.floor(workout.durationSeconds / 60) % 60;
  document.querySelector("#history-edit-seconds").value = workout.durationSeconds % 60;
  syncHistorySummaryDraft();
  historyEditBaseline = cloneHistoryRecord(historyEditDraft);
  fillHistoryExercisePicker();
  renderHistoryEditExercises();
  setHistoryEditError();
  historyListView.hidden = true;
  historyDetail.hidden = true;
  historyProgress.hidden = true;
  historyEditView.hidden = false;
  document.querySelector("#history-edit-heading").focus();
}

function closeHistoryEditor() {
  const id = selectedHistoryWorkout;
  historyEditDraft = null;
  historyEditOriginal = null;
  historyEditBaseline = null;
  historyEditView.hidden = true;
  openHistoryWorkout(id);
}

function leaveHistoryEditor(destination) {
  historyEditDraft = null;
  historyEditOriginal = null;
  historyEditBaseline = null;
  historyEditView.hidden = true;
  if (destination === "#history") {
    showHistoryList(selectedHistoryWorkout);
    refreshWorkoutHistory();
    return;
  }
  allowHistoryEditNavigation = true;
  window.location.hash = destination;
}

function requestDiscardHistoryChanges(action) {
  syncHistorySummaryDraft();
  if (!historyEditIsDirty()) {
    action();
    return;
  }
  pendingDiscardAction = action;
  historyDiscardDialog.returnValue = "";
  historyDiscardDialog.showModal();
}

function requestHistoryExerciseRemoval(index) {
  const entry = historyEditDraft.exercises[index];
  if (!entry) {
    return;
  }
  pendingExerciseRemoval = index;
  document.querySelector("#remove-history-exercise-description").textContent =
    "Remove “" + entry.name + "” and any notes or sets recorded for it?";
  historyRemoveExerciseDialog.returnValue = "";
  historyRemoveExerciseDialog.showModal();
}

function validateHistoryDraft() {
  syncHistorySummaryDraft();
  const name = historyEditDraft.name.trim().replace(/\s+/g, " ");
  if (!name) {
    return "Enter a workout name.";
  }
  const finishedAt = draftFinishedAt();
  if (finishedAt === null || finishedAt < 0) {
    return "Enter a valid workout date and time.";
  }
  const duration = draftDuration();
  if (!Number.isFinite(duration)) {
    return "Enter whole numbers for the duration: 0–999 hours and 0–59 for both minutes and seconds.";
  }
  if (!historyEditDraft.exercises.some(entry => entry.sets.length)) {
    return "Add at least one completed set before saving.";
  }
  for (const entry of historyEditDraft.exercises) {
    if (typeof entry.name !== "string" || !entry.name.trim() || !["reps", "seconds"].includes(entry.unit)) {
      return "Every exercise must have a valid name and recording type.";
    }
    for (const set of entry.sets) {
      if (!Number.isInteger(set.amount) || set.amount < 1 || set.amount > 1000000) {
        return "Enter a positive whole number for every rep or seconds value.";
      }
      if (set.weight !== null && (!Number.isFinite(set.weight) || set.weight < 0 || set.weight > 1000000)) {
        return "Enter a non-negative weight, or leave weight blank for bodyweight.";
      }
    }
  }
  historyEditDraft.name = name;
  return "";
}

function renderWorkoutHistory() {
  historyList.replaceChildren();
  historyEmpty.hidden = historyWorkouts.length > 0;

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
  historyEditView.hidden = true;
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
  const notes = document.querySelector("#history-detail-notes");
  notes.replaceChildren();
  if (workout.notes?.trim()) {
    notes.append(historyNotes(workout, "Workout notes"));
  }
  historyDetailExercises.replaceChildren();

  for (const entry of workout.exercises) {
    const card = historyNode("article", "", "planner-panel history-exercise");
    card.append(historyNode("h3", entry.name));
    if (entry.notes?.trim()) {
      card.append(historyNotes(entry, "Exercise notes"));
    }
    if (!entry.sets.length) {
      card.append(historyNode("p", "No completed sets."));
      historyDetailExercises.append(card);
      continue;
    }
    card.append(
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
  historyEditView.hidden = true;
  historyProgress.hidden = true;
  historyDetail.hidden = false;
  if (focus) {
    historyDetailName.focus();
  }
}

function openExerciseProgress(focus = true) {
  refreshProgressPicker();
  historyListView.hidden = true;
  historyDetail.hidden = true;
  historyEditView.hidden = true;
  historyProgress.hidden = false;
  if (focus) {
    document.querySelector("#exercise-progress-heading").focus();
  }
}

function refreshWorkoutHistory() {
  try {
    historyWorkouts = readWorkoutHistory();
    renderWorkoutHistory();
    if (!historyEditView.hidden) {
      // Keep the local draft intact. Save performs a fresh atomic stale-record check.
      return;
    } else if (!historyDetail.hidden) {
      openHistoryWorkout(selectedHistoryWorkout, false);
    } else if (!historyProgress.hidden) {
      openExerciseProgress(false);
    }
  } catch {
    historyWorkouts = [];
    renderWorkoutHistory();
    if (!historyEditView.hidden) {
      historyStatus.textContent = "Saved workouts could not be refreshed. Your unsaved draft is still open.";
      return;
    }
    showHistoryList();
    historyEmpty.hidden = true;
    historyStatus.textContent = "Saved workouts could not be opened. Check browser storage and reload.";
  }
}

document.querySelector("#edit-history-workout").addEventListener("click", openHistoryEditor);
for (const input of historyEditView.querySelectorAll("#history-edit-name, #history-edit-date, #history-edit-hours, #history-edit-minutes, #history-edit-seconds")) {
  input.addEventListener("input", syncHistorySummaryDraft);
}

document.querySelector("#history-add-exercise").addEventListener("click", () => {
  const picker = document.querySelector("#history-add-exercise-picker");
  if (!picker.value) {
    picker.setCustomValidity("Choose an exercise to add.");
    picker.reportValidity();
    picker.setCustomValidity("");
    return;
  }
  const option = picker.selectedOptions[0];
  const name = picker.value;
  const unit = /\bplank\b/i.test(name) ? "seconds" : "reps";
  historyEditDraft.exercises.push({
    name,
    customExerciseId: option.dataset.customExerciseId || null,
    unit,
    sets: [{
      weight: null,
      amount: 1,
      targetReps: unit === "reps" ? 1 : null,
      completedAt: historyEditDraft.finishedAt,
      setNumber: 1
    }]
  });
  picker.value = "";
  renderHistoryEditExercises();
  historyEditExercises.lastElementChild.querySelector(".history-edit-amount").focus();
});

document.querySelector("#cancel-history-edit").addEventListener("click", () => {
  requestDiscardHistoryChanges(closeHistoryEditor);
});

historyDiscardDialog.addEventListener("close", () => {
  const action = pendingDiscardAction;
  pendingDiscardAction = null;
  if (historyDiscardDialog.returnValue === "discard" && action) {
    action();
  }
});

historyRemoveExerciseDialog.addEventListener("close", () => {
  const index = pendingExerciseRemoval;
  pendingExerciseRemoval = null;
  if (historyRemoveExerciseDialog.returnValue !== "remove" || index === null) {
    return;
  }
  historyEditDraft.exercises.splice(index, 1);
  renderHistoryEditExercises();
  (historyEditExercises.children[index]?.querySelector("legend") ||
    document.querySelector("#history-add-exercise-picker")).focus();
});

historyEditView.addEventListener("submit", async event => {
  event.preventDefault();
  const error = validateHistoryDraft();
  if (error) {
    setHistoryEditError(error);
    const invalid = historyEditView.querySelector(":invalid");
    (invalid || historyEditError).focus?.();
    return;
  }
  const draft = cloneHistoryRecord(historyEditDraft);
  const original = cloneHistoryRecord(historyEditOriginal);
  try {
    const result = await withStorageWrite([completedWorkoutsKey], () => {
      const latest = readWorkoutHistory();
      const index = latest.findIndex(workout => workout.id === original.id);
      if (index === -1) {
        return "removed";
      }
      if (!recordsMatch(latest[index], original)) {
        return "changed";
      }
      latest[index] = draft;
      writeSharedItem(completedWorkoutsKey, JSON.stringify(latest.reverse()));
      return "saved";
    });
    if (result !== "saved") {
      setHistoryEditError(result === "removed"
        ? "This workout was removed in another tab. Cancel editing to return to the latest history."
        : "This workout changed in another tab. Cancel editing and reopen it before making more changes.");
      return;
    }
    historyEditDraft = null;
    historyEditOriginal = null;
    historyEditBaseline = null;
    historyEditView.hidden = true;
    refreshWorkoutHistory();
    openHistoryWorkout(draft.id);
    historyStatus.textContent = "Workout changes saved.";
  } catch {
    setHistoryEditError("Could not save these changes. Your draft is still open; check browser storage and try again.");
  }
});

window.addEventListener("beforeunload", event => {
  if (!historyEditView.hidden && historyEditIsDirty()) {
    event.preventDefault();
    event.returnValue = "";
  }
});

document.addEventListener("click", event => {
  const link = event.target.closest("a[href^='#']");
  if (!link || historyEditView.hidden || !historyEditIsDirty()) {
    return;
  }
  event.preventDefault();
  event.stopImmediatePropagation();
  const destination = link.hash;
  requestDiscardHistoryChanges(() => leaveHistoryEditor(destination));
}, true);

progressButton.addEventListener("click", () => openExerciseProgress());
for (const back of document.querySelectorAll(".back-to-history")) {
  back.addEventListener("click", () => {
    if (!historyEditView.hidden) {
      requestDiscardHistoryChanges(() => showHistoryList(selectedHistoryWorkout));
      return;
    }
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
  if (allowHistoryEditNavigation) {
    allowHistoryEditNavigation = false;
  } else if (!historyEditView.hidden && historyEditIsDirty() && window.location.hash !== "#history") {
    const destination = window.location.hash;
    history.replaceState(null, "", "#history");
    showSection("history");
    requestDiscardHistoryChanges(() => leaveHistoryEditor(destination));
    return;
  }
  if (window.location.hash === "#history") {
    historyStatus.textContent = "";
    showHistoryList();
    refreshWorkoutHistory();
  }
});
window.addEventListener("storage", event => {
  if ((event.key === completedWorkoutsKey || event.key === null) && !historySection.hidden) {
    refreshWorkoutHistory();
  } else if (event.key === customExercisesKey && !historyProgress.hidden && !historySection.hidden) {
    refreshProgressPicker();
  }
});
if (!historySection.hidden) {
  refreshWorkoutHistory();
}
document.currentScript?.setAttribute("data-stride-ready", "");
