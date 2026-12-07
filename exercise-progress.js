// All statistics are derived from completed sets. Nothing is written to storage.
const progressSearch = document.querySelector("#history-exercise-search");
const progressNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const progressDateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });
const progressMetrics = {
  weight: "Heaviest weight",
  reps: "Highest repetitions",
  estimate: "Estimated one-rep max",
  volume: "Session training volume",
  seconds: "Longest duration"
};
const progressMetricLabels = {
  ...progressMetrics,
  reps: "Most reps",
  estimate: "Est. one-rep max",
  volume: "Session volume"
};
let selectedProgressKey = "";
let selectedProgressRange = "all";
let selectedRepMetric = "weight";

function refreshProgressPicker() {
  const customNames = new Map(customExercises.map(entry => [entry.id, entry.name]));
  const exercises = new Map();
  const search = progressSearch.value.trim().toLocaleLowerCase();
  for (const workout of historyWorkouts) {
    for (const entry of workout.exercises) {
      if (!entry.sets.length) {
        continue;
      }
      const key = performanceKey(entry);
      if (!exercises.has(key)) {
        const name = customNames.get(entry.customExerciseId) || entry.name;
        exercises.set(key, {
          label: name + (entry.unit === "seconds" ? " (timed)" : " (reps)"),
          names: new Set([name])
        });
      }
      exercises.get(key).names.add(entry.name);
    }
  }
  const matches = [...exercises].filter(([, item]) =>
    [...item.names].some(name => name.toLocaleLowerCase().includes(search))
  ).sort((first, second) => first[1].label.localeCompare(second[1].label));
  progressPicker.replaceChildren(...matches.map(([key, item]) => new Option(item.label, key)));
  progressPicker.disabled = matches.length === 0;
  if (matches.some(([key]) => key === selectedProgressKey)) {
    progressPicker.value = selectedProgressKey;
  } else if (!search) {
    selectedProgressKey = progressPicker.value;
  }
  renderExerciseProgress();
}

function summarizeProgressSession(session) {
  const { workout, exercise, sets } = session;
  const valid = sets.filter(set => set.amount > 0);
  const weighted = valid.filter(set => set.weight > 0);
  const largest = (entries, value) => entries.reduce(
    (best, set) => best === null || value(set) > value(best) ? set : best, null
  );
  const values = {};
  const put = (key, set, value = set?.amount) => {
    if (set && Number.isFinite(value)) {
      values[key] = { value, set };
    }
  };
  if (exercise.unit === "seconds") {
    put("seconds", largest(valid, set => set.amount));
  } else {
    put("reps", largest(valid, set => set.amount));
    put("bodyweight", largest(valid.filter(set => set.weight === null || set.weight === 0), set => set.amount));
    const heaviest = weighted.reduce((best, set) =>
      !best || set.weight > best.weight || (set.weight === best.weight && set.amount > best.amount) ? set : best, null);
    put("weight", heaviest, heaviest?.weight);
    // A completed single is a measured baseline. Use Epley for 2–10 reps.
    const epley = set => set.amount === 1 ? set.weight : set.weight * (1 + set.amount / 30);
    const estimate = largest(weighted.filter(set => Number.isInteger(set.amount) && set.amount <= 10), epley);
    if (estimate) {
      put("estimate", estimate, epley(estimate));
    }
    const volume = weighted.reduce((sum, set) => sum + set.weight * set.amount, 0);
    if (volume > 0 && Number.isFinite(volume)) {
      values.volume = { value: volume };
    }
  }
  return { ...session, values, weightUnit: workout.weightUnit || "lb" };
}

function progressRangeStart(range, now = new Date()) {
  if (range === "all") {
    return -Infinity;
  }
  const start = new Date(now);
  if (range === "week") {
    start.setDate(start.getDate() - 7);
  } else {
    const day = start.getDate();
    start.setDate(1);
    start.setMonth(start.getMonth() - (range === "month" ? 1 : 3));
    const last = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    start.setDate(Math.min(day, last));
  }
  return start.setHours(0, 0, 0, 0);
}

function metricUnit(metric, weightUnit) {
  if (metric === "seconds") return "sec";
  if (metric === "reps" || metric === "bodyweight") return "reps";
  return metric === "volume" ? weightUnit + " × reps" : weightUnit;
}

function progressValue(metric, record, weightUnit) {
  const value = metric === "weight" ? String(record.value) : progressNumber.format(record.value);
  return value + " " + metricUnit(metric, weightUnit);
}

function progressBest(sessions, metric) {
  return sessions.reduce((best, session) => {
    const record = session.values[metric];
    if (!record) return best;
    const existing = best?.values[metric];
    if (!existing || record.value > existing.value ||
        (metric === "weight" && record.value === existing.value && record.set.amount > existing.set.amount)) {
      return session;
    }
    return best;
  }, null);
}

function progressSelect(labelText, options, value) {
  const label = historyNode("label", labelText, "planner-field");
  const select = document.createElement("select");
  select.replaceChildren(...options.map(([key, title]) => new Option(title, key)));
  select.value = value;
  label.append(select);
  return { label, select };
}

function progressSvg(tag, attrs, label) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) {
    node.setAttribute(key, value);
  }
  if (label !== undefined) node.textContent = label;
  return node;
}

function renderProgressPlot(container, sessions, metric, weightUnit) {
  container.replaceChildren();
  const points = sessions.filter(session => session.values[metric]);
  if (!points.length) {
    const reason = metric === "estimate"
      ? "An estimate needs a weighted set of 1–10 reps."
      : ["weight", "volume"].includes(metric) ? "This metric needs completed sets with external weight." : "";
    container.append(historyNode("p", "No matching sets in this time range. " + reason));
    return;
  }
  const left = 57, right = 308, top = 14, bottom = 130;
  const start = points[0].workout.finishedAt;
  const end = points.at(-1).workout.finishedAt;
  const max = points.reduce((largest, session) => Math.max(largest, session.values[metric].value), 0);
  const coordinates = points.map(session => ({
    x: end === start ? (left + right) / 2 : left + (right - left) * (session.workout.finishedAt - start) / (end - start),
    y: bottom - (bottom - top) * session.values[metric].value / max
  }));
  const chart = progressSvg("svg", { viewBox: "0 0 320 153", class: "progress-chart", role: "img",
    "aria-label": progressMetrics[metric] + " in " + metricUnit(metric, weightUnit) + " by workout date. Use the chart session selector to inspect any point." });
  for (const fraction of [0, 0.5, 1]) {
    const y = bottom - fraction * (bottom - top);
    const tick = max * fraction;
    chart.append(
      progressSvg("line", { x1: left, y1: y, x2: right, y2: y, class: "progress-gridline" }),
      progressSvg("text", { x: left - 6, y: y + 4, "text-anchor": "end" },
        tick < 10000 ? progressNumber.format(tick) :
          new Intl.NumberFormat(undefined, { notation: "compact", maximumSignificantDigits: 3 }).format(tick))
    );
  }
  const dateLabel = timestamp => progressDateFormat.format(timestamp);
  chart.append(progressSvg("text", { x: end === start ? (left + right) / 2 : left, y: 148,
    "text-anchor": end === start ? "middle" : "start" }, dateLabel(start)));
  if (end !== start && dateLabel(end) !== dateLabel(start)) {
    chart.append(progressSvg("text", { x: right, y: 148, "text-anchor": "end" }, dateLabel(end)));
  }
  chart.append(progressSvg("polyline", {
    points: coordinates.map(point => point.x + "," + point.y).join(" "), class: "progress-line"
  }));
  const markers = coordinates.map(point => progressSvg("circle", { cx: point.x, cy: point.y, r: 3.5, class: "progress-point" }));
  chart.append(...markers);
  const { label, select } = progressSelect("Chart session", points.map(({ workout }, index) => [
    String(index), historyDate(workout) + " · " + workout.name
  ]), String(points.length - 1));
  const detail = historyNode("div", "", "progress-point-detail");
  const value = historyNode("p");
  value.setAttribute("role", "status");
  const open = historyNode("button", "View workout", "secondary-button");
  open.type = "button";
  open.addEventListener("click", () => openHistoryWorkout(points[Number(select.value)].workout.id));
  detail.append(value, open);
  function choose(index) {
    select.value = String(index);
    markers.forEach((marker, markerIndex) => marker.classList.toggle("is-selected", markerIndex === index));
    const session = points[index];
    const record = session.values[metric];
    const set = record.set;
    const context = set && (metric === "weight" ? " · " + setAmount(set, "reps")
      : ["reps", "estimate"].includes(metric) ? " · " + setWeight(set, session.workout) +
        (metric === "estimate" ? " × " + setAmount(set, "reps") : "") : "");
    value.textContent = progressValue(metric, record, weightUnit) + (context || "") +
      " · " + historyDate(session.workout);
  }
  select.addEventListener("change", () => choose(Number(select.value)));
  chart.addEventListener("click", event => {
    const position = new DOMPoint(event.clientX, event.clientY).matrixTransform(chart.getScreenCTM().inverse());
    const distances = coordinates.map(point => Math.hypot(point.x - position.x, point.y - position.y));
    const nearest = distances.reduce((min, distance) => Math.min(min, distance), Infinity);
    const matches = distances.flatMap((distance, index) => distance <= nearest + 0.01 ? [index] : []);
    if (nearest <= 25) {
      choose(matches[(matches.indexOf(Number(select.value)) + 1) % matches.length]);
    }
  });
  choose(points.length - 1);
  container.append(chart);
  if (points.length === 1) {
    container.append(historyNode("p", "One recorded session in this range. Log another to see a trend.", "progress-hint"));
  }
  container.append(label, detail);
}

function renderProgressRecords(sessions, timed, units) {
  const panel = historyNode("section", "", "planner-panel progress-panel");
  panel.append(historyNode("h3", "Personal records"), historyNode("p", "All time", "progress-hint"));
  const records = historyNode("dl", "", "progress-records");
  function add(label, group, metric, unit) {
    const best = progressBest(group, metric);
    if (!best) return;
    const record = best.values[metric];
    const reps = metric === "weight" ? " × " + setAmount(record.set, "reps") : "";
    const description = historyNode("dd", progressValue(metric, record, unit) + reps);
    description.append(historyNode("small", progressDateFormat.format(best.workout.finishedAt)));
    records.append(historyNode("dt", label), description);
  }
  if (timed) {
    add("Longest duration", sessions, "seconds");
  } else {
    add("No external weight · most reps", sessions, "bodyweight");
    for (const unit of units) {
      const group = sessions.filter(session => session.weightUnit === unit);
      const suffix = units.length > 1 ? " (" + unit + ")" : "";
      add("Heaviest weight" + suffix, group, "weight", unit);
      add("Estimated one-rep max" + suffix, group, "estimate", unit);
      add("Highest session volume" + suffix, group, "volume", unit);
    }
  }
  panel.append(records);
  if (!records.children.length) {
    panel.append(historyNode("p", "No eligible completed sets for records yet."));
  }
  if (!timed && units.length) {
    const byWeight = historyNode("details", "", "workout-notes");
    byWeight.append(historyNode("summary", "Repetition records by weight"));
    const list = historyNode("dl", "", "progress-records");
    for (const unit of units) {
      const weights = new Map();
      for (const session of sessions.filter(item => item.weightUnit === unit)) {
        for (const set of session.sets) {
          if (set.weight > 0 && set.amount > (weights.get(set.weight)?.set.amount ?? 0)) {
            weights.set(set.weight, { set, workout: session.workout });
          }
        }
      }
      for (const [weight, { set, workout }] of [...weights].sort((a, b) => b[0] - a[0])) {
        // Keep distinct recorded weights distinct even when their decimals are close.
        const description = historyNode("dd", setAmount(set, "reps"));
        description.append(historyNode("small", progressDateFormat.format(workout.finishedAt)));
        list.append(historyNode("dt", String(weight) + " " + unit), description);
      }
    }
    byWeight.append(list);
    panel.append(byWeight, historyNode("p", "One-rep max is an estimate using Epley for 2–10 reps. A completed single uses its recorded weight.", "progress-hint"));
  }
  return panel;
}

function renderExerciseProgress() {
  progressResults.replaceChildren();
  const recent = exerciseSessions(historyWorkouts, progressPicker.value);
  if (!recent.length) {
    const message = progressSearch.value.trim()
      ? "No exercises match your search. Try a different name."
      : "Complete a workout with at least one set to see exercise progress.";
    progressResults.append(historyNode("p", message, "planner-panel"));
    return;
  }
  const sessions = recent.slice().reverse().map(summarizeProgressSession);
  const timed = sessions[0].exercise.unit === "seconds";
  const units = [...new Set(sessions.filter(session => session.values.weight).map(session => session.weightUnit))];
  const options = Object.entries(progressMetricLabels).filter(([key]) =>
    timed ? key === "seconds" : key !== "seconds" && (units.length || key === "reps"));
  const chartPanel = historyNode("section", "", "planner-panel progress-panel");
  const controls = historyNode("div", "", "progress-controls");
  const range = progressSelect("Time range", [["week", "1 week"], ["month", "1 month"], ["quarter", "3 months"], ["all", "All time"]], selectedProgressRange);
  const metric = progressSelect("Metric", options, options.some(([key]) => key === selectedRepMetric) ? selectedRepMetric : options[0][0]);
  const unit = progressSelect("Weight unit", units.map(value => [value, value]), units[0]);
  controls.append(metric.label, range.label, unit.label);
  const plot = historyNode("div", "", "progress-plot");
  chartPanel.append(historyNode("h3", "Progress chart"), controls, plot);
  function draw() {
    const usesWeight = !["reps", "seconds"].includes(metric.select.value);
    unit.label.hidden = units.length < 2 || !usesWeight;
    const cutoff = progressRangeStart(range.select.value);
    const matching = sessions.filter(session => session.workout.finishedAt >= cutoff &&
      (!usesWeight || session.weightUnit === unit.select.value));
    renderProgressPlot(plot, matching, metric.select.value, unit.select.value);
  }
  metric.select.addEventListener("change", () => {
    if (!timed) selectedRepMetric = metric.select.value;
    draw();
  });
  range.select.addEventListener("change", () => {
    selectedProgressRange = range.select.value;
    draw();
  });
  unit.select.addEventListener("change", draw);
  draw();
  const recentPanel = historyNode("details", "", "planner-panel workout-notes progress-recent");
  recentPanel.append(historyNode("summary", "Recent workout sets"));
  for (const { workout, exercise, sets } of recent.slice(0, 5)) {
    const card = historyNode("article", "", "history-exercise");
    card.append(historyNode("h4", workout.name), historyNode("p", historyDate(workout)),
      historyNode("p", bestSetSummary(sets, exercise.unit, workout), "history-best-set"),
      historySetTable(sets, exercise.unit, workout, "Completed sets for " + exercise.name));
    recentPanel.append(card);
  }
  progressResults.append(chartPanel, renderProgressRecords(sessions, timed, units), recentPanel);
}

progressSearch.addEventListener("input", refreshProgressPicker);
progressPicker.addEventListener("change", () => {
  selectedProgressKey = progressPicker.value;
  renderExerciseProgress();
});
document.currentScript?.setAttribute("data-stride-ready", "");
