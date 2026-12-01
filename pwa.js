// Register from a relative URL so the same files work at a GitHub Pages
// project path (for example /username/stride/) and at a custom domain.
if ("serviceWorker" in navigator && /^https?:$/.test(window.location.protocol)) {
  window.addEventListener("load", async () => {
    try {
      const registration = await navigator.serviceWorker.register("./service-worker.js", { scope: "./" });
      // Check on each visit. A complete new cache waits until existing app tabs
      // close, so an in-progress workout is never interrupted by a mixed version.
      registration.update().catch(() => {
        // Being offline is expected once the installed app is in regular use.
      });
    } catch (error) {
      console.warn("Stride could not enable offline mode.", error);
    }
  });
}
