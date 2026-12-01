const screens = document.querySelectorAll(".screen");
const navLinks = document.querySelectorAll(".site-nav a");
const storageKey = "macromate.lastSection";

// localStorage is the app's saved copy. A small IndexedDB store supplies the
// latest committed values inside cross-tab transactions, even if a tab's
// localStorage view has not caught up yet.
let writeDatabasePromise;
let storageTransaction = null;

function openWriteDatabase() {
  if (!writeDatabasePromise) {
    writeDatabasePromise = new Promise(resolve => {
      if (!window.indexedDB) {
        resolve(null);
        return;
      }
      const request = indexedDB.open("macromate-write-coordination", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("latest");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    }).catch(() => null);
  }
  return writeDatabasePromise;
}

function readSharedItem(key) {
  return storageTransaction?.latest.has(key) ? storageTransaction.latest.get(key) : localStorage.getItem(key);
}

function writeSharedItem(key, value) {
  if (value === null) {
    localStorage.removeItem(key);
  } else {
    localStorage.setItem(key, value);
  }
  if (storageTransaction) {
    storageTransaction.store.put(value, key);
    storageTransaction.latest.set(key, value);
  }
}

async function withStorageWrite(keys, write) {
  const database = await openWriteDatabase();
  if (!database) {
    return navigator.locks ? navigator.locks.request("macromate-storage", write) : write();
  }

  return new Promise((resolve, reject) => {
    const transaction = database.transaction("latest", "readwrite");
    const store = transaction.objectStore("latest");
    const latest = new Map();
    let pending = keys.length;
    let result;
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(transaction.error || new Error("Could not save data"));

    for (const key of keys) {
      const request = store.get(key);
      request.onsuccess = () => {
        if (request.result !== undefined) {
          latest.set(key, request.result);
        }
        if (--pending === 0) {
          storageTransaction = { store, latest };
          try {
            result = write();
          } catch (error) {
            transaction.abort();
            reject(error);
          } finally {
            storageTransaction = null;
          }
        }
      };
    }
  });
}

function newRecordId() {
  return crypto.randomUUID?.() ?? Date.now() + "-" + Math.random().toString(36).slice(2);
}

function recordsMatch(first, second) {
  return JSON.stringify(first) === JSON.stringify(second);
}

function readLastSection() {
  try {
    return localStorage.getItem(storageKey);
  } catch {
    // Navigation still works if the browser blocks storage.
    return null;
  }
}

function showSection(sectionId, moveFocus = false) {
  const requestedSection = document.getElementById(sectionId);
  const activeSection = requestedSection?.classList.contains("screen")
    ? requestedSection
    : document.getElementById("home");

  for (const screen of screens) {
    screen.hidden = screen !== activeSection;
  }

  for (const link of navLinks) {
    if (link.hash === "#" + activeSection.id) {
      link.setAttribute("aria-current", "location");
    } else {
      link.removeAttribute("aria-current");
    }
  }

  try {
    localStorage.setItem(storageKey, activeSection.id);
  } catch {
    // The selection remains usable for this visit.
  }

  if (moveFocus) {
    const heading = activeSection.querySelector("#active-workout-view:not([hidden]) #active-workout-name")
      || activeSection.querySelector("h1");
    heading.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function sectionFromUrl() {
  const hash = window.location.hash.slice(1);
  // The skip link moves focus within the page without changing sections.
  return hash === "main-content" ? "" : hash;
}

// A section in the URL takes priority over the previous visit.
showSection(sectionFromUrl() || readLastSection() || "home");

window.addEventListener("hashchange", () => {
  if (window.location.hash !== "#main-content") {
    showSection(sectionFromUrl() || "home", true);
  }
});

// Workout planner
const routinesKey = "macromate.routines";
const routineForm = document.querySelector("#routine-form");
const routineName = document.querySelector("#routine-name");
const exerciseRows = document.querySelector("#routine-exercises");
const addExerciseButton = document.querySelector("#add-exercise");
const routineError = document.querySelector("#routine-error");
const plannerStatus = document.querySelector("#planner-status");
const newRoutineButton = document.querySelector("#new-routine");
const routineList = document.querySelector("#routine-list");
const routineEmpty = document.querySelector("#routine-empty");
const deleteDialog = document.querySelector("#delete-routine-dialog");
const exerciseTemplate = document.querySelector("#exercise-row-template");
const cardTemplate = document.querySelector("#routine-card-template");

let routines = [];
let storageReadable = true;
let editingRoutine = null;
let deletingRoutine = null;
let savingRoutine = false;

function readSavedRoutines() {
  const saved = JSON.parse(readSharedItem(routinesKey) || "[]");
  if (!Array.isArray(saved) || !saved.every(routine =>
    typeof routine?.name === "string" && Array.isArray(routine.exercises) &&
    routine.exercises.every(entry => typeof entry?.name === "string")
  )) {
    throw new Error("Unexpected routine data");
  }
  // Older builds saved routines without IDs. Keep them stable until the next write persists them.
  return saved.map((routine, index) => routine.id ? routine : { ...routine, id: "legacy-routine-" + index });
}

function loadRoutines() {
  try {
    routines = readSavedRoutines();
    storageReadable = true;
  } catch {
    storageReadable = false;
    plannerStatus.textContent = "Saved routines could not be opened. Check that browser storage is available and reload.";
  }
}

function saveRoutines(updatedRoutines) {
  writeSharedItem(routinesKey, JSON.stringify(updatedRoutines));
  routines = updatedRoutines;
}

function showRoutineError(message) {
  routineError.textContent = message;
  routineError.hidden = !message;
}

function fillPlannerPicker(select, selectedName = "", selectedId = "") {
  const available = allExercises();
  select.replaceChildren(new Option("Choose an exercise", ""));

  for (const category of exerciseGroups) {
    const group = document.createElement("optgroup");
    group.label = category;
    for (const entry of available) {
      if (entry.group === category) {
        const option = new Option(entry.name, entry.name);
        if (entry.id) {
          option.dataset.customExerciseId = entry.id;
        }
        group.append(option);
      }
    }
    select.append(group);
  }

  const renamed = available.find(entry => selectedId && entry.id === selectedId);
  select.value = selectedId ? (renamed?.name || "") : selectedName;
}

function addExerciseRow(exercise = {}, focusSelect = false) {
  const row = exerciseTemplate.content.firstElementChild.cloneNode(true);
  const select = row.querySelector("select");
  fillPlannerPicker(select, exercise.name, exercise.customExerciseId);
  row.querySelector(".exercise-sets").value = exercise.sets ?? 3;
  row.querySelector(".exercise-reps").value = exercise.reps ?? 10;
  row.querySelector(".exercise-weight").value = exercise.plannedWeight ?? "";

  row.querySelector(".remove-exercise").addEventListener("click", () => {
    const nearbyRow = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    const nextControl = nearbyRow?.querySelector("select") || addExerciseButton;
    nextControl.focus();
  });

  exerciseRows.append(row);
  if (focusSelect) {
    select.focus();
  }
}

function openRoutineForm(routine = null) {
  editingRoutine = routine;
  document.querySelector("#routine-form-heading").textContent = routine ? "Edit routine" : "New routine";
  routineName.value = routine?.name || "";
  exerciseRows.replaceChildren();
  for (const exercise of routine?.exercises || [{}]) {
    addExerciseRow(exercise);
  }

  showRoutineError("");
  plannerStatus.textContent = "";
  routineList.hidden = true;
  routineEmpty.hidden = true;
  newRoutineButton.hidden = true;
  routineForm.hidden = false;
  routineName.focus();
}

function closeRoutineForm(focusId = null) {
  routineForm.hidden = true;
  newRoutineButton.hidden = false;
  editingRoutine = null;
  renderRoutines();
  const focusIndex = routines.findIndex(routine => routine.id === focusId);
  const editButton = routineList.children[focusIndex]?.querySelector(".edit-routine");
  (editButton || newRoutineButton).focus();
}

function renderRoutines() {
  if (!routineForm.hidden) {
    return;
  }
  routineList.replaceChildren();
  routineList.hidden = routines.length === 0;
  routineEmpty.hidden = routines.length > 0 || !storageReadable;

  routines.forEach(routine => {
    const card = cardTemplate.content.firstElementChild.cloneNode(true);
    const count = routine.exercises.length;
    card.querySelector(".routine-card-name").textContent = routine.name;
    card.querySelector(".routine-card-count").textContent = count === 1 ? "1 exercise" : count + " exercises";

    const start = card.querySelector(".start-routine");
    const edit = card.querySelector(".edit-routine");
    const remove = card.querySelector(".delete-routine");
    start.setAttribute("aria-label", "Start Workout: " + routine.name);
    edit.setAttribute("aria-label", "Edit " + routine.name);
    remove.setAttribute("aria-label", "Delete " + routine.name);
    start.addEventListener("click", () => startWorkout(routine));
    edit.addEventListener("click", () => openRoutineForm(routine));
    remove.addEventListener("click", () => {
      deletingRoutine = routine;
      deleteDialog.returnValue = "";
      document.querySelector("#delete-routine-description").textContent =
        "Delete “" + routine.name + "” and its planned exercises?";
      deleteDialog.showModal();
    });

    routineList.append(card);
  });
}

newRoutineButton.addEventListener("click", () => openRoutineForm());
addExerciseButton.addEventListener("click", () => addExerciseRow({}, true));
document.querySelector("#cancel-routine").addEventListener("click", () => {
  if (!savingRoutine) {
    closeRoutineForm(editingRoutine?.id);
  }
});

routineForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (savingRoutine) {
    return;
  }
  showRoutineError("");

  const name = routineName.value.trim();
  if (!name) {
    showRoutineError("Enter a routine name.");
    routineName.focus();
    return;
  }

  const exercises = [];
  for (const row of exerciseRows.children) {
    const select = row.querySelector("select");
    const planned = {
      name: select.value,
      sets: row.querySelector(".exercise-sets").valueAsNumber,
      reps: row.querySelector(".exercise-reps").valueAsNumber
    };
    const weight = row.querySelector(".exercise-weight");
    if (weight.value !== "") {
      planned.plannedWeight = weight.valueAsNumber;
    }
    const customId = select.selectedOptions[0]?.dataset.customExerciseId;
    if (customId) {
      planned.customExerciseId = customId;
    }
    exercises.push(planned);
  }

  if (exercises.length === 0) {
    showRoutineError("Add at least one exercise before saving.");
    addExerciseButton.focus();
    return;
  }

  // The form checks selections and number ranges before this event runs.
  const original = editingRoutine;
  const id = original?.id || newRecordId();
  savingRoutine = true;
  try {
    const error = await withStorageWrite([routinesKey, customExercisesKey], () => {
      routines = readSavedRoutines();
      const index = routines.findIndex(routine => routine.id === id);
      if (original && !recordsMatch(routines[index], original)) {
        return "This routine was changed or deleted in another tab. Copy any changes you want to keep, then cancel and reopen the latest version.";
      }
      const catalog = exercises.some(exercise => exercise.customExerciseId) ? readCustomExercises() : [];
      for (const exercise of exercises) {
        if (exercise.customExerciseId) {
          const match = catalog.find(item => item.id === exercise.customExerciseId);
          if (!match) {
            return "A custom exercise was deleted in another tab. Choose a replacement before saving.";
          }
          exercise.name = match.name;
        }
      }
      const updated = [...routines];
      updated[original ? index : updated.length] = { id, name, exercises };
      saveRoutines(updated);
      return "";
    });
    if (error) {
      showRoutineError(error);
      return;
    }
    plannerStatus.textContent = original ? "Routine updated." : "Routine created.";
    closeRoutineForm(id);
  } catch {
    showRoutineError("This routine could not be saved. Check your browser storage and try again.");
  } finally {
    savingRoutine = false;
  }
});

deleteDialog.addEventListener("close", async () => {
  const original = deletingRoutine;
  deletingRoutine = null;
  if (deleteDialog.returnValue !== "delete" || !original) {
    return;
  }
  try {
    const deleted = await withStorageWrite([routinesKey], () => {
      routines = readSavedRoutines();
      const current = routines.find(routine => routine.id === original.id);
      if (!recordsMatch(current, original)) {
        return false;
      }
      saveRoutines(routines.filter(routine => routine.id !== original.id));
      return true;
    });
    renderRoutines();
    plannerStatus.textContent = deleted ? "Routine deleted." : "This routine changed in another tab. Review the latest version before deleting.";
    newRoutineButton.focus();
  } catch {
    plannerStatus.textContent = "This routine could not be deleted. Check your browser storage and try again.";
  }
});

loadRoutines();
renderRoutines();

// Exercise library
const exerciseBrowser = document.querySelector("#exercise-browser");
const exerciseSearch = document.querySelector("#exercise-search");
const muscleFilters = document.querySelector("#muscle-filters");
const exerciseResults = document.querySelector("#exercise-results");
const resultCount = document.querySelector("#exercise-result-count");
const noExerciseResults = document.querySelector("#exercise-no-results");
const exerciseDetail = document.querySelector("#exercise-detail");
const detailName = document.querySelector("#exercise-detail-name");
const createExerciseButton = document.querySelector("#create-exercise");
const customForm = document.querySelector("#custom-exercise-form");
const customName = document.querySelector("#custom-exercise-name");
const customGroup = document.querySelector("#custom-exercise-group");
const customEquipment = document.querySelector("#custom-exercise-equipment");
const customNotes = document.querySelector("#custom-exercise-notes");
const customError = document.querySelector("#custom-form-error");
const libraryStatus = document.querySelector("#custom-library-status");
const detailStatus = document.querySelector("#custom-detail-status");
const deleteExerciseDialog = document.querySelector("#delete-exercise-dialog");
const customExercisesKey = "macromate.customExercises";

let selectedMuscle = "All muscles";
let lastExerciseCard = null;
let displayedExercise = null;
let editingExercise = null;
let exerciseToDelete = null;
let customExercises = [];
let savingCustomExercise = false;

function allExercises() {
  return [...exerciseCollection, ...customExercises];
}

function setExerciseMessage(element, message) {
  element.textContent = message;
  element.hidden = !message;
}

function readCustomExercises() {
  const saved = JSON.parse(readSharedItem(customExercisesKey) || "[]");
  if (!Array.isArray(saved) || !saved.every(entry =>
    typeof entry?.id === "string" && typeof entry.name === "string" &&
    exerciseGroups.includes(entry.group) && typeof entry.equipment === "string" && typeof entry.notes === "string"
  )) {
    throw new Error("Unexpected custom exercise data");
  }
  return saved;
}

function loadCustomExercises() {
  try {
    customExercises = readCustomExercises();
  } catch {
    setExerciseMessage(libraryStatus, "Custom exercises could not be loaded. Check browser storage and reload.");
  }
}

function saveCustomExercises(updated) {
  writeSharedItem(customExercisesKey, JSON.stringify(updated));
  customExercises = updated;
}

function refreshExerciseCatalog() {
  renderExerciseResults();

  // Update any open planner draft without disturbing its other fields.
  for (const select of exerciseRows.querySelectorAll("select")) {
    fillPlannerPicker(select, select.value, select.selectedOptions[0]?.dataset.customExerciseId);
  }
  if (typeof refreshWorkoutExercisePicker === "function") {
    refreshWorkoutExercisePicker();
  }
}

function fillExerciseList(selector, items) {
  const list = document.querySelector(selector);
  list.replaceChildren();
  for (const item of items) {
    const line = document.createElement("li");
    line.textContent = item;
    list.append(line);
  }
}

function openExerciseDetail(entry, card = null) {
  displayedExercise = entry;
  lastExerciseCard = card;
  const isCustom = Boolean(entry.id);
  detailName.textContent = entry.name;
  document.querySelector("#exercise-detail-muscles").textContent = isCustom ? entry.group : entry.muscles;
  document.querySelector("#exercise-detail-equipment").textContent = entry.equipment || "Not specified";
  document.querySelector("#custom-detail-label").hidden = !isCustom;
  document.querySelector("#predefined-exercise-guide").hidden = isCustom;
  document.querySelector("#custom-exercise-guide").hidden = !isCustom;
  setExerciseMessage(detailStatus, "");
  if (isCustom) {
    document.querySelector("#custom-detail-notes").textContent = entry.notes || "No notes added.";
  } else {
    fillExerciseList("#exercise-detail-steps", entry.steps);
    fillExerciseList("#exercise-detail-mistakes", entry.mistakes);
  }

  customForm.hidden = true;
  exerciseBrowser.hidden = true;
  exerciseDetail.hidden = false;
  detailName.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

function closeExerciseDetail(restoreFocus = false) {
  exerciseDetail.hidden = true;
  customForm.hidden = true;
  exerciseBrowser.hidden = false;
  if (restoreFocus) {
    (lastExerciseCard?.isConnected ? lastExerciseCard : createExerciseButton).focus();
  }
  lastExerciseCard = null;
  displayedExercise = null;
}

function renderExerciseResults() {
  const words = exerciseSearch.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = allExercises().filter((entry) => {
    const matchesGroup = selectedMuscle === "All muscles" || entry.group === selectedMuscle;
    const searchable = [entry.name, entry.group, entry.muscles || "", entry.equipment].join(" ").toLowerCase();
    return matchesGroup && words.every(word => searchable.includes(word));
  });

  exerciseResults.replaceChildren();
  for (const entry of matches) {
    const item = document.createElement("li");
    const card = document.createElement("button");
    const title = document.createElement("div");
    const name = document.createElement("strong");
    const summary = document.createElement("span");
    card.type = "button";
    card.className = "exercise-card";
    title.className = "exercise-card-title";
    name.textContent = entry.name;
    title.append(name);
    if (entry.id) {
      card.dataset.customExerciseId = entry.id;
      const badge = document.createElement("span");
      badge.className = "custom-badge";
      badge.textContent = "Custom";
      title.append(badge);
    }
    summary.textContent = entry.equipment ? entry.group + " · " + entry.equipment : entry.group;
    card.append(title, summary);
    card.addEventListener("click", () => openExerciseDetail(entry, card));
    item.append(card);
    exerciseResults.append(item);
  }

  noExerciseResults.hidden = matches.length > 0;
  resultCount.textContent = matches.length === 1 ? "1 exercise" : matches.length + " exercises";
}

function openCustomExerciseForm(entry = null) {
  editingExercise = entry;
  document.querySelector("#custom-form-heading").textContent = entry ? "Edit exercise" : "Create exercise";
  customName.value = entry?.name || "";
  customGroup.value = entry?.group || "";
  customEquipment.value = entry?.equipment || "";
  customNotes.value = entry?.notes || "";
  setExerciseMessage(customError, "");
  exerciseDetail.hidden = true;
  exerciseBrowser.hidden = true;
  customForm.hidden = false;
  customName.focus();
}

function exerciseNameKey(name) {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

customForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (savingCustomExercise) {
    return;
  }
  const name = customName.value.trim().replace(/\s+/g, " ");
  if (!name) {
    setExerciseMessage(customError, "Enter an exercise name.");
    customName.focus();
    return;
  }

  const original = editingExercise;
  const entry = {
    id: original?.id || newRecordId(),
    name,
    group: customGroup.value,
    equipment: customEquipment.value.trim(),
    notes: customNotes.value.trim()
  };
  savingCustomExercise = true;
  try {
    const error = await withStorageWrite([customExercisesKey], () => {
      customExercises = readCustomExercises();
      if (original && !recordsMatch(customExercises.find(item => item.id === entry.id), original)) {
        return "This exercise was changed or deleted in another tab. Copy any changes you want to keep, then cancel and reopen the latest version.";
      }
      if (allExercises().some(item => item.id !== entry.id && exerciseNameKey(item.name) === exerciseNameKey(name))) {
        return "An exercise with that name already exists.";
      }
      saveCustomExercises(original
        ? customExercises.map(item => item.id === entry.id ? entry : item)
        : [...customExercises, entry]);
      return "";
    });
    refreshExerciseCatalog();
    if (error) {
      setExerciseMessage(customError, error);
      return;
    }
    const card = [...exerciseResults.querySelectorAll(".exercise-card")].find(item => item.dataset.customExerciseId === entry.id);
    openExerciseDetail(entry, card);
    setExerciseMessage(detailStatus, original ? "Exercise updated." : "Exercise created.");
    editingExercise = null;
  } catch {
    setExerciseMessage(customError, "Could not save this exercise. Check browser storage and try again.");
  } finally {
    savingCustomExercise = false;
  }
});

function canDeleteExercise(entry) {
  try {
    const usingExercise = readSavedRoutines().filter(routine =>
      routine.exercises.some(item => item.customExerciseId === entry.id)
    );
    if (usingExercise.length > 0) {
      const names = usingExercise.map(routine => routine.name).join(", ");
      setExerciseMessage(detailStatus, "This exercise is used in: " + names + ". Remove it from those routines before deleting it.");
      return false;
    }
    return true;
  } catch {
    setExerciseMessage(detailStatus, "Saved routines could not be checked. Reload before trying to delete this exercise.");
    return false;
  }
}

createExerciseButton.addEventListener("click", () => openCustomExerciseForm());
document.querySelector("#edit-custom-exercise").addEventListener("click", () => {
  if (displayedExercise?.id) {
    openCustomExerciseForm(displayedExercise);
  }
});
document.querySelector("#cancel-custom-exercise").addEventListener("click", () => {
  if (savingCustomExercise) {
    return;
  }
  const latest = customExercises.find(entry => entry.id === editingExercise?.id);
  if (latest) {
    openExerciseDetail(latest, lastExerciseCard?.isConnected ? lastExerciseCard : null);
  } else {
    closeExerciseDetail(true);
  }
  editingExercise = null;
});
document.querySelector("#delete-custom-exercise").addEventListener("click", () => {
  if (displayedExercise?.id && canDeleteExercise(displayedExercise)) {
    exerciseToDelete = displayedExercise;
    deleteExerciseDialog.returnValue = "";
    document.querySelector("#delete-exercise-description").textContent = "Delete “" + exerciseToDelete.name + "”?";
    deleteExerciseDialog.showModal();
  }
});
deleteExerciseDialog.addEventListener("close", async () => {
  const entry = exerciseToDelete;
  exerciseToDelete = null;
  if (deleteExerciseDialog.returnValue !== "delete" || !entry) {
    return;
  }
  try {
    const deleted = await withStorageWrite([customExercisesKey, routinesKey], () => {
      customExercises = readCustomExercises();
      const current = customExercises.find(item => item.id === entry.id);
      if (!recordsMatch(current, entry)) {
        setExerciseMessage(detailStatus, "This exercise changed in another tab. Return to the library and review the latest version before deleting.");
        return false;
      }
      if (!canDeleteExercise(entry)) {
        return false;
      }
      saveCustomExercises(customExercises.filter(item => item.id !== entry.id));
      return true;
    });
    refreshExerciseCatalog();
    if (deleted) {
      closeExerciseDetail();
      setExerciseMessage(libraryStatus, "Exercise deleted.");
      createExerciseButton.focus();
    }
  } catch {
    setExerciseMessage(detailStatus, "Could not delete this exercise. Check browser storage and try again.");
  }
});

for (const group of exerciseGroups) {
  customGroup.append(new Option(group, group));
}

for (const group of ["All muscles", ...exerciseGroups]) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "secondary-button muscle-filter";
  button.textContent = group;
  button.setAttribute("aria-pressed", String(group === selectedMuscle));
  button.addEventListener("click", () => {
    selectedMuscle = group;
    for (const filter of muscleFilters.children) {
      filter.setAttribute("aria-pressed", String(filter === button));
    }
    renderExerciseResults();
  });
  muscleFilters.append(button);
}

exerciseSearch.addEventListener("input", renderExerciseResults);
document.querySelector("#back-to-exercises").addEventListener("click", () => closeExerciseDetail(true));
document.querySelector(".site-nav a[href='#exercises']").addEventListener("click", () => {
  if (!exerciseDetail.hidden || !customForm.hidden) {
    closeExerciseDetail();
    document.querySelector("#exercises-heading").focus();
  }
});
window.addEventListener("hashchange", () => {
  if (window.location.hash !== "#exercises" && window.location.hash !== "#main-content") {
    closeExerciseDetail();
  }
});
loadCustomExercises();
renderExerciseResults();

window.addEventListener("storage", event => {
  if (event.key === routinesKey || event.key === null) {
    loadRoutines();
    renderRoutines();
  }
  if (event.key === customExercisesKey || event.key === null) {
    loadCustomExercises();
    refreshExerciseCatalog();
  }
});
