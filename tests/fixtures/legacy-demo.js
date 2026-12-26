// US-33 single-goal sample retained for legacy v1 tests with exact dates, text and counts.
import { day, startFocus, finishFocus } from "../../src/domain.js";

export function legacyDemo(now) {
  const date = offset => day(now, offset);
  const elements = [
    { id: "atlas", group: "Projects", name: "Campus sound map" },
    { id: "audio", group: "Areas", name: "Audio production seminar" },
    { id: "radio", group: "Areas", name: "Student radio" },
    { id: "field", group: "Resources", name: "Field recording kit" },
    { id: "winter", group: "Projects", name: "Winter concert", archived: true },
  ];
  const timestamp = new Date(date(-2) + "T14:00").getTime();
  const notes = [];
  const tasks = [];
  const blocks = [];
  function notebook(elementId, title, text, rows) {
    const id = "brief-" + elementId;
    notes.push({
      id, elementId, title, createdAt: timestamp, updatedAt: timestamp,
      body: [text, ...rows.map(row => "- " + row[1])].join("\n"),
    });
    for (const [taskId, action, duration, priority, due, offset, start] of rows) {
      tasks.push({
        id: taskId, elementId, action, duration, priority, deadline: date(due), done: false,
        sourceNoteId: id, sourceRevision: timestamp, sourceAction: action.toLowerCase(),
      });
      if (start !== undefined) blocks.push({ taskId, date: date(offset), start });
    }
  }
  notebook("atlas", "Pilot walk · From library to lake",
    "Can you find your way across campus by ear? Pair each pin with a 30-second clip and a short transcript.\n\n**First stop**: the echo under the library steps. Record before the lunch rush.\n", [
      ["route", "Sketch the three-stop recording route", 25, "medium", 0, -1, 900],
      ["steps", "Record the library steps at two distances", 45, "high", 1, 0, 600],
      ["pins", "Add the first three pins to the map", 60, "medium", 5, 1, 840],
    ]);
  notebook("audio", "Lab 4 · Listening in stereo",
    "Compare headphones with a mono phone speaker. Does the fountain disappear when the channels collapse?\n\nBring a short A/B pair to the next seminar.\n", [
      ["mix", "Export mono and stereo fountain clips", 30, "high", 2, 0, 840],
      ["lab", "Write up the listening comparison", 40, "high", 3],
      ["levels", "Check peak levels in both recordings", 20, "medium", 4],
    ]);
  notebook("radio", "Friday feature · Hidden campus",
    "Open with a mystery sound. Let listeners guess the location before revealing the map.\n\nCheck permission before airing any voices.\n", [
      ["cue", "Rehearse the sound map intro with the radio team", 45, "medium", 2, 0, 1050],
      ["credits", "Draft credits for the station page", 20, "low", 6, 1, 960],
    ]);
  notebook("field", "Recorder checklist",
    "Pack spare batteries, windscreen and closed-back headphones.\n\nLeave ten seconds of room tone at each stop. Label files by location and take number.", []);
  notebook("winter", "Concert handover",
    "Keep the stage plot with the mixer notes. Next time, reserve a separate channel for the host.", []);

  const tags = [{ id: "fieldwork", name: "Fieldwork" }, { id: "mixing", name: "Mixing" }];
  for (const task of tasks) {
    if (["route", "steps"].includes(task.id)) task.tagIds = ["fieldwork"];
    if (["mix", "levels"].includes(task.id)) task.tagIds = ["mixing"];
  }
  notes.find(n => n.elementId === "field").tagIds = ["fieldwork"];
  notes.find(n => n.elementId === "audio").tagIds = ["mixing"];

  const state = {
    tags,
    elements, notes, tasks, blocks, onboarding: "confirmed",
    goal: { objective: "Publish a campus sound map with 12 original recordings",
      firstTaskId: "steps", endDate: date(84),
      milestones: [
        { id: "walk", title: "Choose the pilot route", due: date(0), completedOn: date(0),
          taskIds: ["route"], elementIds: ["atlas"] },
        { id: "pilot", title: "Map the first three sounds", due: date(5),
          taskIds: ["steps", "pins"], elementIds: ["atlas", "field"] },
        { id: "launch", title: "Share the map on student radio", due: date(84),
          taskIds: ["cue", "credits"], elementIds: ["radio"] },
      ] },
    focus: { active: null, sessions: [] },
  };
  const end = new Date(Math.min(now.getTime(), new Date(date(0) + "T09:00").getTime()));
  const started = new Date(end.getTime() - 25 * 60000);
  return finishFocus(startFocus(state, "route", started, "sample-walk"),
    "sample-walk", "completed", end);
}
