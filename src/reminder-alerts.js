import { key, readCurrent } from "./storage.js";
import { checkReminders, remindersFor } from "./reminders.js";

const prefix = key + ".alert.";

// Keep US-29's identity, including receipts from before the upgrade. A snooze
// or moved anchor changes the effective instant. A saved edit gets a new ID.
export function receiptName({ r, due }) {
  return prefix + r.id + "." + due;
}

function openReceipts() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("sophia.reminder-alerts", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("attempts");
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      request.onsuccess = () => request.result.close();
      reject(Error("Alert storage blocked."));
    };
    request.onsuccess = () => resolve(request.result);
  });
}

// Releasing a Web Lock does not flush a renderer's localStorage cache to
// other tabs. Only a committed, unique IndexedDB insert wins the attempt.
// Check the whole group in one transaction so an existing receipt doesn't
// prevent another reminder due at the same time from getting its first alert.
function claim(db, names) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("attempts", "readwrite", { durability: "strict" });
    const store = tx.objectStore("attempts"), claimed = [];
    tx.onabort = () => reject(tx.error ?? Error("Alert storage unavailable."));
    tx.oncomplete = () => resolve(claimed);
    for (const name of names) {
      const lookup = store.getKey(name);
      lookup.onsuccess = () => {
        if (lookup.result !== undefined) return;
        store.add(1, name);
        claimed.push(name);
      };
    }
  });
}

function stillDue(names) {
  const state = JSON.parse(readCurrent());
  checkReminders(state);
  const due = new Set(remindersFor(state).filter(item => item.ready).map(receiptName));
  return names.some(name => due.has(name));
}

// Activation belongs only to this page. Attempt receipts live outside backups
// so a timer cannot invalidate an edit, export preview or rollback snapshot.
export function reminderAlerts($, refresh) {
  const button = $("alert-toggle"), status = $("alert-status");
  let enabled = false, pending = false, generation = 0, message = "";
  function supported() {
    try {
      return window.isSecureContext && typeof window.Notification === "function" &&
        typeof navigator.locks?.request === "function" && typeof window.indexedDB?.open === "function";
    } catch {
      return false;
    }
  }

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

  async function check(ready, snapshot) {
    if (enabled && (!supported() || Notification.permission !== "granted")) disable();
    paint();
    if (!enabled || document.hidden || !ready.length) return;
    const request = generation;
    const failed = () => {
      if (request === generation) disable("Browser alert failed. Check this list for due reminders.");
    };
    // Every visible, opted-in tab competes only once work is due. Closing
    // any tab before then leaves no lease or advance reservation to expire.
    const eligible = () => enabled && request === generation && !document.hidden &&
      Notification.permission === "granted";
    try {
      await navigator.locks.request(prefix, async () => {
        if (!eligible() || readCurrent() !== snapshot) return;
        const names = ready.filter(item => item.due <= Date.now()).map(receiptName)
          .filter(name => localStorage.getItem(name) === null);
        if (!names.length) return;
        const db = await openReceipts();
        try {
          if (!eligible() || readCurrent() !== snapshot) return;
          const claimed = await claim(db, names);
          if (!claimed.length) return;
          // Mirror for older pages. A missing mirror never authorizes a retry.
          for (const name of claimed) {
            localStorage.setItem(name, "1");
            if (localStorage.getItem(name) !== "1") throw Error("Could not save alert receipt.");
          }
          if (!eligible() || !stillDue(claimed)) return;
          const alert = new Notification("Sophia", { body: "Check your reminders.", tag: key + ".due" });
          alert.onerror = failed;
        } finally {
          db.close();
        }
      });
    } catch {
      failed();
    }
  }
  return { check, disable };
}
