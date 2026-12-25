import { key, readCurrent } from "./storage.js";

// Activation belongs only to this page. Attempt receipts live outside backups
// so a timer cannot invalidate an edit, export preview or rollback snapshot.
export function reminderAlerts($, refresh) {
  const button = $("alert-toggle"), status = $("alert-status");
  let enabled = false, pending = false, generation = 0, message = "";
  const prefix = key + ".alert.";
  const supported = () => window.isSecureContext && typeof window.Notification === "function" &&
    typeof navigator.locks?.request === "function";

  function paint() {
    const blocked = supported() && Notification.permission === "denied";
    button.disabled = pending || !supported() || blocked;
    button.textContent = enabled ? "Turn off alerts" : "Enable alerts";
    status.textContent = !supported() ? "Browser alerts unavailable. Use this list." :
      blocked ? "Permission denied. Use this list or change browser settings." :
      enabled ? "Alerts on for this page. Check the list even if no alert appears." :
      message || "In-app only. Browser alerts hide task titles.";
  }

  function disable(reason = "") {
    generation++;
    enabled = pending = false;
    message = reason;
    paint();
  }

  button.onclick = async () => {
    if (enabled) return disable();
    const request = ++generation;
    pending = button.disabled = true;
    try {
      const permission = Notification.permission === "default"
        ? await Notification.requestPermission() : Notification.permission;
      if (request !== generation) return;
      if (permission !== "granted" || Notification.permission !== "granted")
        return disable("Permission not granted. Reminders stay in this list.");
      readCurrent();
      pending = false;
      enabled = true;
      refresh();
    } catch {
      if (request === generation) disable("Cannot enable browser alerts. Use this list.");
    }
  };

  function check(ready, snapshot) {
    if (enabled && (!supported() || Notification.permission !== "granted")) disable();
    paint();
    if (!enabled || document.hidden || !ready.length) return;
    const request = generation;
    const failed = () => {
      if (request === generation) disable("Browser alert failed. Check this list for due reminders.");
    };
    // Never auto-retry a claimed attempt, even if delivery is uncertain. Group
    // simultaneous reminders. A changed schedule or snooze has a new due instant.
    navigator.locks.request(prefix, () => {
      if (!enabled || generation !== request || document.hidden ||
          Notification.permission !== "granted" || readCurrent() !== snapshot) return;
      const keys = ready.filter(item => item.due <= Date.now())
        .map(({ r, due }) => prefix + r.id + "." + due)
        .filter(name => localStorage.getItem(name) === null);
      if (!keys.length) return;
      for (const name of keys) {
        localStorage.setItem(name, "1");
        if (localStorage.getItem(name) !== "1") throw Error("Could not save alert receipt.");
      }
      if (readCurrent() !== snapshot) return;
      const alert = new Notification("Sophia", { body: "Check your reminders.", tag: key + ".due" });
      alert.onerror = failed;
    }).catch(failed);
  }
  return { check, disable };
}
