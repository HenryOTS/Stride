# Stride

**Every rep. Every step.**

Stride is a mobile-first workout planner and log built for a Human-Computer Interaction course. It helps gym users plan routines, look up exercises, record sets, and compare recent workouts.

This working copy is also a Progressive Web App (PWA). It can be installed on an iPhone home screen, opens without browser chrome, and continues working without a network connection after its first successful load.

## Features

- Create, edit, and delete routines with planned exercises, sets, reps, and optional decimal weights in pounds. Leave weight blank for bodyweight.
- Search and filter a library of 30 exercises. View equipment and instructions, or add your own exercises and notes.
- Start from a routine or log an empty workout. Record weight, reps, or seconds, and leave weight blank for bodyweight sets.
- Compare each exercise with its latest matching session and copy previous weights into matching unfinished sets. Planned targets stay visible when you change your actuals.
- Complete sets to start a 90-second rest timer. You can pause, resume, reset, skip, or adjust the timer in 15-second steps.
- Recover an active workout after refreshing. Use **Undo** after removing an unfinished set to restore its original position and values.
- Review completed workouts and compare the most recent matching performance for each exercise. History’s Exercise Progress view charts recorded sessions and shows all-time personal records, with repetitions and timed sets tracked separately.
- Edit a completed workout in place, including its name, date, duration, exercises, sets, decimal weights, bodyweight entries, repetitions, and timed values. Saved edits immediately feed later workout comparisons without creating a duplicate history item.
- Write workout and exercise notes during a session. Stride saves them as you type, includes them in History, and shows exercise notes from the latest matching session.

## Run locally

Keep the application files and `icons/` folder together. No build, account, API key, or package install is required. For consistent browser storage and multi-tab behavior, serve the folder locally. If Python 3 is installed, open a terminal in the project folder and run:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [Stride on localhost](http://127.0.0.1:8000/) in a modern browser. Use the same address and port each time to access your saved data. Press `Ctrl+C` in the terminal to stop the server. You can also open `index.html` directly, but browsers handle storage for `file://` differently.

The PWA features require `http://localhost` or HTTPS. They do not run when `index.html` is opened directly from `file://`.

For screen sharing, open the optional [live presentation page](http://127.0.0.1:8000/presentation.html) and enter browser full screen.

## Technologies and files

Stride uses HTML, CSS, vanilla JavaScript, and browser `localStorage`. A native IndexedDB store coordinates writes across tabs and supplies the latest saved values during a write.

| File | Purpose |
| --- | --- |
| `index.html` | Application screens, forms, dialogs, and inline icons |
| `style.v12.css` | Mobile-first layout, controls, and responsive styling |
| `exercises.js` | Built-in exercise catalog and muscle groups |
| `script.js` | Navigation, routine planner, exercise library, and shared write coordination |
| `active-workout.v12.js` | Session recovery, set logging, undo, rest timer, and completed-workout saving |
| `history.v12.js` | Workout history, completed-workout editing, exercise comparisons, and history deletion |
| `exercise-progress.js` | Exercise charts and personal records calculated from completed sets |
| `pwa.js` | Registers the service worker from a GitHub Pages-safe relative URL |
| `manifest.webmanifest` | Install name, standalone display settings, theme colors, and app icons |
| `service-worker.js` | Atomically caches the complete app shell and supplies it while offline |
| `icons/` | Stride home-screen, manifest, and browser icons |
| `presentation.html` | Optional phone-framed view for live presentations |

## Install on iPhone

1. Deploy the app to an HTTPS address, such as GitHub Pages, and open that address in Safari.
2. Let the page finish loading once while online so the offline cache can be installed.
3. Tap Safari’s **Share** button, choose **Add to Home Screen**, keep the name **Stride**, and tap **Add**.
4. Launch Stride from its new home-screen icon. It opens in standalone mode and accounts for the iPhone status area, home indicator, and bottom navigation spacing.

iOS stores PWA data separately for each exact site address. Keep using the same GitHub Pages URL to retain the same workouts. Removing the home-screen icon normally does not clear the site’s storage, but clearing Safari website data does.

## Deploy with GitHub Pages

All runtime paths are relative, so the app works both at a user site such as `https://username.github.io/` and a project site such as `https://username.github.io/stride/`.

1. Create a GitHub repository and place the contents of this folder at the repository root. Do not extract or replace `Stride.zip`; it is the unchanged university submission archive and is not used by the deployed app.
2. Commit and push the files to the repository’s default branch (usually `main`).
3. On GitHub, open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**. Select `main` and `/ (root)`, then save.
5. Wait for GitHub to show the public HTTPS URL. Open it once online, refresh once if necessary, then test **Add to Home Screen** in Safari.

For later releases, increment `CACHE_NAME` in `service-worker.js` whenever any cached file changes. The new service worker downloads the entire new app shell before making it available. It then waits for existing Stride tabs to close before activating, keeping each release’s cached HTML and scripts together. Activation deletes only older `stride-app-*` caches. Saved routines, custom exercises, active workouts, history, and the last-opened section remain in browser storage.

The v1.2 shell uses new asset paths for files changed since v4, whose worker can serve network HTML with cached assets and ignores query strings on those assets. When an old worker still controls a newly opened tab, the new shell asks users to close and reopen Stride. Already-open workouts can continue in their original tabs. Stride exposes the new controls once its required scripts and compatible worker are ready. Keep the HTML release check and the service worker cache and asset names in sync.

After deploying an update, close all open Stride browser tabs and standalone windows, then reopen the app. If GitHub Pages is still publishing, the incomplete update is rejected and the previous offline version remains usable.

## PWA verification checklist

- Load the deployed page online, confirm the manifest and icon are detected, then add it to an iPhone home screen.
- Launch from the icon and confirm it opens standalone with no Safari toolbar and with unobstructed top and bottom controls.
- Create and edit a routine, add a custom exercise, start a workout, enter values, and refresh or close/reopen the app. Confirm the active session returns unchanged.
- Complete a set and verify the 90-second rest timer continues from wall-clock time after backgrounding and reopening the app.
- Finish the workout and confirm it appears in History and exercise progress.
- Enable Airplane Mode after one successful online load. Relaunch Stride, navigate through all four sections, log another workout, and confirm data persists after another relaunch.
- Restore the network, deploy a cache-version update, close every Stride window, and reopen it. Confirm the new version loads and all previously saved data remains.

## Known limitations

- Data is local to the browser profile and site address. Clearing site data removes it. There is no cloud sync or backup.
- If browser settings block IndexedDB, the app falls back to available Web Locks and checks the latest visible records. Use one tab in that case, since browser storage replication can lag.
- Workout duration includes all wall-clock time between starting and finishing, even when the app is closed. The rest timer has no background notifications.
- Weight is recorded in pounds. Repetition and timed records are compared separately.
- Undo restores the most recent unfinished set removal in the active workout. Removing another set replaces that undo, and switching that exercise’s recording unit clears it.
