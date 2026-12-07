// One active workout per browser. Completed sessions use a separate storage key.
const activeWorkoutKey = "macromate.activeWorkout";
const completedWorkoutsKey = "macromate.completedWorkouts";
const defaultRestMs = 90 * 1000;
const restStepMs = 15 * 1000;
const workoutStatus = document.querySelector("#workout-status");
const plannerView = document.querySelector("#workout-planner-view");
const activeView = document.querySelector("#active-workout-view");
const activeName = document.querySelector("#active-workout-name");
const resumeWorkout = document.querySelector("#resume-workout");
const exercisePicker = document.querySelector("#active-exercise-picker");
const activeExercisePanel = document.querySelector("#active-exercise");
const currentExerciseName = document.querySelector("#active-exercise-name");
const exerciseUnit = document.querySelector("#active-exercise-unit");
const activeSets = document.querySelector("#active-sets");
const setTemplate = document.querySelector("#active-set-template");
const endDialog = document.querySelector("#end-workout-dialog");
const restToggle = document.querySelector("#rest-toggle");
const restClock = document.querySelector("#rest-clock");
const restStatus = document.querySelector("#rest-state");
const elapsedClock = document.querySelector("#workout-elapsed");
const addExerciseForm = document.querySelector("#add-active-exercise");
const addSetButton = document.querySelector("#add-active-set");
const editSetsButton = document.querySelector("#edit-active-sets");
const workoutContent = document.querySelector(".active-workout-content");
const removedSetAction = document.querySelector("#removed-set-action");
const undoRemovedSet = document.querySelector("#undo-removed-set");
const previousBest = document.querySelector("#previous-best");
const reusePreviousWeights = document.querySelector("#reuse-previous-weights");
const activeWorkoutNotes = document.querySelector("#active-workout-notes");
const activeExerciseNotes = document.querySelector("#active-exercise-notes");
const previousExerciseNotes = document.querySelector("#previous-exercise-notes");

let activeWorkout = null;
let endRequest = null;
let editingSets = false;
let workoutViewVersion = 0;
const pendingNoteSaves = new Set();

function readActiveWorkout() {
  const workout = JSON.parse(readSharedItem(activeWorkoutKey) || "null");
  if (workout !== null && (
    typeof workout.id !== "string" || !Number.isFinite(workout.startedAt) ||
    !Array.isArray(workout.exercises) || !workout.rest
  )) {
    throw new Error("Unexpected active workout data");
  }
  return workout;
}

function workoutMessage(message) {
  workoutStatus.textContent = message;
}

function freshRest() {
  return { durationMs: defaultRestMs, remainingMs: defaultRestMs, endsAt: null };
}

function newSet(targetReps = null, amount = "", weight = "") {
  return { targetReps, amount, weight, completedAt: null };
}

function makeWorkoutExercise(name, customExerciseId = null, plannedSets = 1, targetReps = null, plannedWeight) {
  const unit = /\bplank\b/i.test(name) ? "seconds" : "reps";
  const hasPlannedWeight = Number.isFinite(plannedWeight) && plannedWeight >= 0;
  const sets = Array.from({ length: plannedSets }, () =>
    newSet(targetReps, unit === "reps" && targetReps !== null ? String(targetReps) : "",
      hasPlannedWeight ? String(plannedWeight) : "")
  );
  const exercise = { name, customExerciseId, unit, sets };
  if (hasPlannedWeight) {
    exercise.plannedWeight = plannedWeight;
  }
  return exercise;
}

async function startWorkout(routine = null) {
  try {
    await withStorageWrite([activeWorkoutKey, routinesKey, customExercisesKey], () => {
      const existing = readActiveWorkout();
      if (existing) {
        activeWorkout = existing;
        showActiveWorkout();
        workoutMessage("You already have an active workout. Finish or discard it before starting another.");
        return;
      }

      if (routine) {
        const latest = readSavedRoutines().find(item => item.id === routine.id);
        if (!recordsMatch(latest, routine)) {
          loadRoutines();
          renderRoutines();
          workoutMessage("This routine changed in another tab. Review the latest version before starting.");
          return;
        }
      }
      const catalog = routine?.exercises.some(entry => entry.customExerciseId) ? readCustomExercises() : [];
      const workout = {
        id: newRecordId(),
        name: routine?.name || "Quick workout",
        startedAt: Date.now(),
        exerciseIndex: 0,
        exercises: (routine?.exercises || []).map(planned => {
          const currentName = catalog.find(entry => entry.id === planned.customExerciseId)?.name;
          return makeWorkoutExercise(currentName || planned.name, planned.customExerciseId,
            planned.sets, planned.reps, planned.plannedWeight);
        }),
        rest: freshRest()
      };
      writeSharedItem(activeWorkoutKey, JSON.stringify(workout));
      activeWorkout = workout;
      showActiveWorkout();
    });
  } catch {
    workoutMessage("Could not start a workout. Check that browser storage is available and try again.");
  }
}

// Read the latest saved session before changing it. A stale tab cannot resurrect a finished workout.
async function updateWorkout(change) {
  const version = workoutViewVersion;
  try {
    return await withStorageWrite([activeWorkoutKey], () => {
      const saved = readActiveWorkout();
      if (!saved || version !== workoutViewVersion || !recordsMatch(saved, activeWorkout)) {
        activeWorkout = saved;
        workoutViewVersion++;
        syncWorkoutView();
        workoutMessage("This workout changed in another tab. Review the latest values and try again.");
        return false;
      }
      change(saved);
      writeSharedItem(activeWorkoutKey, JSON.stringify(saved));
      activeWorkout = saved;
      workoutMessage("");
      return true;
    });
  } catch {
    workoutMessage("Could not save this change. Check browser storage and try again.");
    return false;
  }
}

function showActiveWorkout(focus = true) {
  workoutViewVersion++;
  plannerView.hidden = true;
  activeView.hidden = false;
  workoutMessage("");
  editingSets = false;
  renderActiveWorkout();
  if (focus) {
    activeName.focus({ preventScroll: true });
    workoutContent.scrollTop = 0;
    window.scrollTo(0, 0);
  }
}

function showWorkoutPlanner() {
  workoutViewVersion++;
  activeView.hidden = true;
  plannerView.hidden = false;
  resumeWorkout.hidden = !activeWorkout;
}

function syncWorkoutView() {
  if (activeWorkout && !activeView.hidden) {
    renderActiveWorkout();
  } else {
    showWorkoutPlanner();
  }
}

function refreshWorkoutExercisePicker() {
  fillPlannerPicker(exercisePicker, exercisePicker.value, exercisePicker.selectedOptions[0]?.dataset.customExerciseId);
}

function currentWorkoutExercise(workout = activeWorkout) {
  return workout.exercises[workout.exerciseIndex];
}

function renderActiveWorkout() {
  activeName.textContent = activeWorkout.name;
  activeWorkoutNotes.value = activeWorkout.notes ?? "";
  refreshWorkoutExercisePicker();
  renderWorkoutExercise();
  drawWorkoutClocks();
}

function previousWorkoutExercise(current, workouts = readWorkoutHistory()) {
  const key = performanceKey(current);
  for (const workout of workouts) {
    const exercise = workout.exercises.find(entry => entry.sets.length && performanceKey(entry) === key);
    if (exercise) {
      const setsByNumber = new Map(exercise.sets.map((set, index) => [recordedSetNumber(set, index), set]));
      return { workout, exercise, setsByNumber };
    }
  }
  return null;
}

function renderPreviousExerciseNotes(current, workouts) {
  const identity = historyExerciseIdentity(current);
  for (const workout of workouts) {
    const entries = workout.exercises.filter(entry => historyExerciseIdentity(entry) === identity);
    if (!entries.length) {
      continue;
    }
    const notes = entries.map(entry => entry.notes).filter(note => note?.trim()).join("\n\n");
    previousExerciseNotes.hidden = !notes;
    previousExerciseNotes.querySelector(".note-date").textContent = historyDate(workout);
    previousExerciseNotes.querySelector(".note-text").textContent = notes;
    return;
  }
  previousExerciseNotes.hidden = true;
}

function canReuseWeights(current, previous) {
  return previous && (previous.workout.weightUnit || "lb") === "lb" &&
    current.sets.some((set, index) => set.completedAt === null && previous.setsByNumber.has(index + 1));
}

function renderWorkoutExercise() {
  workoutViewVersion++;
  const current = currentWorkoutExercise();
  activeExercisePanel.hidden = !current;
  if (!current) {
    return;
  }

  const index = activeWorkout.exerciseIndex;
  activeExerciseNotes.value = current.notes ?? "";
  removedSetAction.hidden = activeWorkout.removedSet?.exerciseIndex !== index;
  currentExerciseName.textContent = current.name;
  const catalogEntry = allExercises().find(entry => current.customExerciseId
    ? entry.id === current.customExerciseId
    : entry.name === current.name);
  const equipment = catalogEntry?.equipment || "";
  const isBodyweight = /^(bodyweight|exercise mat)\b/i.test(equipment);
  document.querySelector("#active-exercise-equipment").textContent =
    isBodyweight ? "Bodyweight" : equipment || "Weight optional";
  document.querySelector("#active-exercise-progress").textContent =
    "Exercise " + (index + 1) + " of " + activeWorkout.exercises.length;
  const complete = current.sets.filter(set => set.completedAt !== null).length;
  document.querySelector("#active-set-progress").textContent =
    complete + " of " + current.sets.length + " sets completed";
  document.querySelector("#previous-exercise").disabled = index === 0;
  document.querySelector("#next-exercise").disabled = index === activeWorkout.exercises.length - 1;
  exerciseUnit.value = current.unit;
  exerciseUnit.disabled = complete > 0;
  const amountLabel = current.unit === "seconds" ? "Seconds" : "Reps";
  document.querySelector("#set-amount-heading").textContent = "Actual " + amountLabel.toLowerCase();
  editSetsButton.setAttribute("aria-pressed", String(editingSets));
  editSetsButton.textContent = editingSets ? "Done editing" : "Edit sets";

  let previous = null;
  previousExerciseNotes.hidden = true;
  try {
    const workouts = readWorkoutHistory();
    previous = previousWorkoutExercise(current, workouts);
    renderPreviousExerciseNotes(current, workouts);
    previousBest.textContent = previous
      ? bestSetSummary(previous.exercise.sets, current.unit, previous.workout, "Previous best")
      : "No previous " + (current.unit === "seconds" ? "timed" : "rep-based") + " sets.";
  } catch {
    previousBest.textContent = "Previous performance is unavailable.";
  }
  reusePreviousWeights.hidden = !canReuseWeights(current, previous);

  activeSets.replaceChildren();
  current.sets.forEach((set, setIndex) => {
    const row = setTemplate.content.firstElementChild.cloneNode(true);
    const done = set.completedAt !== null;
    const weight = row.querySelector(".set-weight");
    const amount = row.querySelector(".set-amount");
    const completeButton = row.querySelector(".complete-set");
    const removeButton = row.querySelector(".remove-active-set");
    row.classList.toggle("is-completed", done);
    const setNumber = setIndex + 1;
    row.querySelector(".set-number").textContent = setNumber;
    const target = row.querySelector(".set-target");
    const goals = [];
    if (Number.isFinite(current.plannedWeight)) {
      goals.push(current.plannedWeight + " lb");
    }
    if (current.unit === "reps" && Number.isFinite(set.targetReps)) {
      goals.push(set.targetReps + (set.targetReps === 1 ? " rep" : " reps"));
    }
    target.hidden = goals.length === 0;
    target.textContent = "Planned: " + goals.join(" × ");
    const previousSet = previous?.setsByNumber.get(setNumber);
    const comparison = row.querySelector(".set-previous");
    comparison.hidden = !previousSet;
    if (previousSet) {
      comparison.textContent = "Previous: " + setWeight(previousSet, previous.workout) +
        " × " + setAmount(previousSet, current.unit);
    }
    const context = row.querySelector(".set-context");
    context.hidden = target.hidden && comparison.hidden;
    context.id = "set-context-" + setNumber;
    if (!context.hidden) {
      weight.setAttribute("aria-describedby", context.id);
      amount.setAttribute("aria-describedby", context.id);
    }
    weight.setAttribute("aria-label", "Set " + setNumber + " weight in pounds, optional");
    amount.setAttribute("aria-label", "Set " + setNumber + " " + amountLabel);
    weight.placeholder = isBodyweight || done ? "BW" : "—";
    weight.value = set.weight;
    amount.value = set.amount;
    weight.disabled = done;
    amount.disabled = done;
    removeButton.hidden = !editingSets;
    removeButton.disabled = done;
    completeButton.setAttribute("aria-label", "Set " + setNumber + " complete");
    completeButton.setAttribute("aria-checked", String(done));
    removeButton.setAttribute("aria-label", "Remove set " + setNumber);

    for (const [input, field] of [[weight, "weight"], [amount, "amount"]]) {
      input.addEventListener("input", async () => {
        const value = input.value;
        const saved = await updateWorkout(workout => {
          currentWorkoutExercise(workout).sets[setIndex][field] = value;
        });
        if (!saved) {
          input.value = currentWorkoutExercise(activeWorkout || { exercises: [] })?.sets[setIndex]?.[field] || "";
        }
      });
    }
    completeButton.addEventListener("click", async () => {
      if (!done && (!amount.reportValidity() || !weight.reportValidity())) {
        return;
      }
      if (await updateWorkout(workout => {
        const logged = currentWorkoutExercise(workout).sets[setIndex];
        logged.completedAt = done ? null : Date.now();
        if (!done) {
          workout.rest = freshRest();
          workout.rest.endsAt = Date.now() + defaultRestMs;
        }
      })) {
        renderWorkoutExercise();
        drawWorkoutClocks();
        activeSets.children[setIndex].querySelector(".complete-set").focus({ preventScroll: true });
      }
    });
    removeButton.addEventListener("click", async () => {
      if (await updateWorkout(workout => {
        const [removed] = currentWorkoutExercise(workout).sets.splice(setIndex, 1);
        workout.removedSet = { exerciseIndex: workout.exerciseIndex, setIndex, set: removed };
      })) {
        renderWorkoutExercise();
        undoRemovedSet.focus();
      }
    });
    activeSets.append(row);
  });
}

reusePreviousWeights.addEventListener("click", async () => {
  let copied = 0;
  if (await updateWorkout(workout => {
    const current = currentWorkoutExercise(workout);
    const previous = previousWorkoutExercise(current);
    if (!canReuseWeights(current, previous)) {
      return;
    }
    current.sets.forEach((set, index) => {
      const previousSet = previous.setsByNumber.get(index + 1);
      if (set.completedAt === null && previousSet) {
        set.weight = previousSet.weight === null ? "" : String(previousSet.weight);
        copied++;
      }
    });
  })) {
    renderWorkoutExercise();
    workoutMessage(copied ? "Previous weights applied to " + copied + (copied === 1 ? " set." : " sets.")
      : "No previous weights available for unfinished sets.");
  }
});

undoRemovedSet.addEventListener("click", async () => {
  const removed = activeWorkout?.removedSet;
  if (!removed || removed.exerciseIndex !== activeWorkout.exerciseIndex) {
    return;
  }
  if (await updateWorkout(workout => {
    currentWorkoutExercise(workout).sets.splice(removed.setIndex, 0, removed.set);
    delete workout.removedSet;
  })) {
    renderWorkoutExercise();
    activeSets.children[removed.setIndex].querySelector(".set-amount").focus();
  }
});

async function navigateWorkoutExercise(step) {
  if (await updateWorkout(workout => { workout.exerciseIndex += step; })) {
    editingSets = false;
    renderWorkoutExercise();
    currentExerciseName.focus();
  }
}

document.querySelector("#previous-exercise").addEventListener("click", () => navigateWorkoutExercise(-1));
document.querySelector("#next-exercise").addEventListener("click", () => navigateWorkoutExercise(1));
editSetsButton.addEventListener("click", () => {
  editingSets = !editingSets;
  renderWorkoutExercise();
});
exerciseUnit.addEventListener("change", async () => {
  const unit = exerciseUnit.value;
  if (await updateWorkout(workout => {
    const current = currentWorkoutExercise(workout);
    current.unit = unit;
    if (workout.removedSet?.exerciseIndex === workout.exerciseIndex) {
      delete workout.removedSet;
    }
    for (const set of current.sets) {
      set.amount = current.unit === "reps" && set.targetReps !== null ? String(set.targetReps) : "";
    }
  })) {
    renderWorkoutExercise();
  }
});
addSetButton.addEventListener("click", async () => {
  if (await updateWorkout(workout => {
    const current = currentWorkoutExercise(workout);
    const last = current.sets.at(-1);
    current.sets.push(newSet(last?.targetReps, last?.amount, last?.weight));
  })) {
    renderWorkoutExercise();
    activeSets.lastElementChild.querySelector(".set-amount").focus();
  }
});
addExerciseForm.addEventListener("submit", async event => {
  event.preventDefault();
  const id = exercisePicker.selectedOptions[0]?.dataset.customExerciseId || null;
  const name = exercisePicker.value;
  if (await updateWorkout(workout => {
    workout.exercises.push(makeWorkoutExercise(name, id));
    workout.exerciseIndex = workout.exercises.length - 1;
  })) {
    exercisePicker.value = "";
    editingSets = false;
    renderWorkoutExercise();
    currentExerciseName.focus();
  }
});

function remainingRest(rest) {
  return rest.endsAt === null ? rest.remainingMs : Math.max(0, rest.endsAt - Date.now());
}

function formatClock(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remainder = seconds % 60;
  const parts = [minutes, remainder].map(value => String(value).padStart(2, "0"));
  if (hours > 0) {
    parts.unshift(String(hours));
  }
  return parts.join(":");
}

function drawWorkoutClocks() {
  if (!activeWorkout || activeView.hidden || activeView.closest("[hidden]")) {
    return;
  }
  const elapsed = formatClock(Math.max(0, Math.floor((Date.now() - activeWorkout.startedAt) / 1000)));
  const rest = activeWorkout.rest;
  const remaining = remainingRest(rest);
  const running = rest.endsAt !== null && remaining > 0;
  const label = running ? "Pause" : remaining === rest.durationMs || remaining === 0 ? "Start" : "Resume";
  const state = running ? "Running" : remaining === 0 ? "Rest complete" : label === "Resume" ? "Paused" : "Ready";
  const countdown = formatClock(Math.ceil(remaining / 1000));

  // Only update labels when they change, so screen readers don't announce every tick.
  for (const [element, value] of [[elapsedClock, elapsed], [restClock, countdown], [restToggle, label], [restStatus, state]]) {
    if (element.textContent !== value) {
      element.textContent = value;
    }
  }
}

async function changeRest(change) {
  if (await updateWorkout(workout => change(workout.rest))) {
    drawWorkoutClocks();
  }
}

restToggle.addEventListener("click", () => changeRest(rest => {
  const remaining = remainingRest(rest);
  if (rest.endsAt !== null && remaining > 0) {
    rest.remainingMs = remaining;
    rest.endsAt = null;
  } else {
    rest.endsAt = Date.now() + (remaining || rest.durationMs);
  }
}));
document.querySelector("#rest-reset").addEventListener("click", () => changeRest(rest => {
  rest.endsAt = null;
  rest.remainingMs = rest.durationMs;
}));
document.querySelector("#rest-skip").addEventListener("click", () => changeRest(rest => {
  rest.endsAt = null;
  rest.remainingMs = 0;
}));
for (const [selector, adjustment] of [["#rest-minus", -restStepMs], ["#rest-plus", restStepMs]]) {
  document.querySelector(selector).addEventListener("click", () => changeRest(rest => {
    const remaining = remainingRest(rest);
    const adjusted = Math.max(0, remaining + adjustment);
    rest.durationMs = Math.max(restStepMs, rest.durationMs + adjustment);
    rest.remainingMs = adjusted;
    rest.endsAt = rest.endsAt !== null && remaining > 0 && adjusted > 0 ? Date.now() + adjusted : null;
  }));
}

for (const [field, getRecord] of [
  [activeWorkoutNotes, workout => workout],
  [activeExerciseNotes, currentWorkoutExercise]
]) {
  field.addEventListener("input", () => {
    const value = field.value;
    const save = updateWorkout(workout => setWorkoutNote(getRecord(workout), value));
    pendingNoteSaves.add(save);
    save.then(saved => {
      pendingNoteSaves.delete(save);
      if (!saved && field.value === value && activeWorkout) {
        field.value = getRecord(activeWorkout)?.notes ?? "";
      }
    });
  });
}

window.addEventListener("beforeunload", event => {
  if (pendingNoteSaves.size) {
    event.preventDefault();
    event.returnValue = "";
  }
});

// On iOS the keyboard shrinks the visual viewport, while 100dvh can stay unchanged.
const noteViewport = window.visualViewport;
function fitActiveNoteViewport() {
  const field = document.activeElement;
  const editingNote = field === activeWorkoutNotes || field === activeExerciseNotes;
  const keyboardOpen = editingNote && noteViewport && window.innerHeight - noteViewport.height > 120;
  if (keyboardOpen) {
    document.body.style.setProperty("--active-note-viewport", noteViewport.height + "px");
    field.scrollIntoView({ block: "nearest" });
  } else {
    document.body.style.removeProperty("--active-note-viewport");
  }
}
noteViewport?.addEventListener("resize", fitActiveNoteViewport);
activeView.addEventListener("focusin", fitActiveNoteViewport);
activeView.addEventListener("focusout", () => requestAnimationFrame(fitActiveNoteViewport));

function completedExercises(workout) {
  return workout.exercises.map(entry => ({
    name: entry.name,
    customExerciseId: entry.customExerciseId,
    unit: entry.unit,
    ...(entry.notes?.trim() ? { notes: entry.notes } : {}),
    sets: entry.sets.flatMap((set, index) => set.completedAt === null ? [] : [{
      weight: set.weight === "" ? null : Number(set.weight),
      amount: Number(set.amount),
      targetReps: set.targetReps,
      completedAt: set.completedAt,
      setNumber: index + 1
    }])
  })).filter(entry => entry.sets.length > 0 || entry.notes);
}

async function confirmEndWorkout(action) {
  if (pendingNoteSaves.size) {
    const results = await Promise.all(pendingNoteSaves);
    if (results.includes(false) || !activeWorkout || endDialog.open) {
      return;
    }
  }
  const count = completedExercises(activeWorkout).reduce((sum, entry) => sum + entry.sets.length, 0);
  if (action === "finish" && count === 0) {
    workoutMessage("Complete at least one set before finishing, or choose Discard workout.");
    workoutStatus.scrollIntoView({ block: "nearest" });
    return;
  }
  endRequest = { action, snapshot: JSON.stringify(activeWorkout) };
  const finishing = action === "finish";
  endDialog.returnValue = "";
  document.querySelector("#end-workout-heading").textContent = finishing ? "Finish workout?" : "Discard workout?";
  document.querySelector("#end-workout-description").textContent = finishing
    ? "Save " + count + (count === 1 ? " completed set." : " completed sets.") + " Unfinished sets will be left out."
    : "This will remove your active workout and its entered sets.";
  const confirmButton = document.querySelector("#confirm-end-workout");
  confirmButton.textContent = finishing ? "Finish workout" : "Discard workout";
  confirmButton.className = finishing ? "primary-link" : "danger-button";
  endDialog.showModal();
}

function saveCompletedWorkout(workout) {
  const history = JSON.parse(readSharedItem(completedWorkoutsKey) || "[]");
  const finishedAt = Date.now();
  const record = {
    id: workout.id,
    name: workout.name,
    startedAt: workout.startedAt,
    finishedAt,
    date: new Date(finishedAt).toISOString(),
    durationSeconds: Math.max(0, Math.floor((finishedAt - workout.startedAt) / 1000)),
    weightUnit: "lb",
    ...(workout.notes?.trim() ? { notes: workout.notes } : {}),
    exercises: completedExercises(workout)
  };
  if (!history.some(item => item.id === record.id)) {
    writeSharedItem(completedWorkoutsKey, JSON.stringify([...history, record]));
  }
}

endDialog.addEventListener("close", async () => {
  const request = endRequest;
  endRequest = null;
  if (endDialog.returnValue !== "confirm" || !request) {
    return;
  }

  try {
    await withStorageWrite([activeWorkoutKey, completedWorkoutsKey], () => {
      const saved = readActiveWorkout();
      if (JSON.stringify(saved) !== request.snapshot) {
        activeWorkout = saved;
        syncWorkoutView();
        workoutMessage("The active workout changed. Review it before trying again.");
        return;
      }
      if (request.action === "finish") {
        saveCompletedWorkout(saved);
      }
      writeSharedItem(activeWorkoutKey, null);
      activeWorkout = null;
      showWorkoutPlanner();
      workoutMessage(request.action === "finish" ? "Workout saved." : "Workout discarded.");
      document.querySelector("#workouts-heading").focus();
    });
  } catch {
    workoutMessage("Could not close this workout. Your session is still available. Try again.");
  }
});

document.querySelector("#start-empty-workout").addEventListener("click", () => startWorkout());
resumeWorkout.addEventListener("click", () => showActiveWorkout());
document.querySelector("#view-routines").addEventListener("click", () => {
  showWorkoutPlanner();
  resumeWorkout.focus();
});
document.querySelector("#finish-workout").addEventListener("click", () => confirmEndWorkout("finish"));
document.querySelector("#discard-workout").addEventListener("click", () => confirmEndWorkout("discard"));

// The history helpers are available after all deferred scripts have run.
window.addEventListener("DOMContentLoaded", () => {
  try {
    activeWorkout = readActiveWorkout();
    if (activeWorkout) {
      showActiveWorkout(false);
    }
  } catch {
    workoutMessage("Could not restore the active workout. Check browser storage and reload.");
  }
});

window.addEventListener("storage", event => {
  if (event.key === activeWorkoutKey || event.key === null) {
    try {
      const latest = readActiveWorkout();
      if (!recordsMatch(activeWorkout, latest)) {
        activeWorkout = latest;
        workoutViewVersion++;
        syncWorkoutView();
      }
    } catch {
      workoutMessage("Could not read the active workout from storage.");
    }
  }
});
window.setInterval(drawWorkoutClocks, 250);
document.currentScript?.setAttribute("data-stride-ready", "");
