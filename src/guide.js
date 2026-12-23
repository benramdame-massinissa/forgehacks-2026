import { day, createElement } from "./domain.js";
import { changeNote } from "./notes.js";

export const lessons = [
  ["Direction", "Picture the finish line",
    "Twelve weeks is close enough to picture. What could you show someone by then? Pick a result that matters to you and name who it helps.",
    "Try “Publish three case studies so clients can see my work.” Start with one small action below.", "Shape my goal"],
  ["Rhythm", "Make a promise for this week",
    "Shrink the outcome into a repeatable commitment. Attach it to a familiar moment so you know when to begin.",
    "After Monday coffee, outline one case study for ten minutes. Add this week’s action to Todo.", "Open Todo"],
  ["PARA", "Give the work a home",
    "A Project ends, like a portfolio launch. An Area needs ongoing care, like client relationships. Resources hold references, like layouts. Archive finished work to keep it nearby.",
    "Choose New element for a project you can finish. Give it a name that tells you when it’s done.", "Organize PARA"],
  ["Capture", "Catch one loose thought",
    "Get the idea out of your head while it’s fresh. Include just enough context for tomorrow’s you.",
    "Write one sentence in Quick capture. Try manual entry to shape it into a task yourself.", "Capture an idea"],
  ["Notes", "Bring the decision into focus",
    "Open a PARA notebook. On the first pass, select a key phrase and use Bold. On a later pass, select a separate action and use Highlight. Save the note to see both.",
    "Use Plan from note → Preview offline. Refine one suggestion with Sophia and approve only what belongs in your day.", "Open notebooks"],
  ["Focus", "Protect a little time",
    "Choose a short block you can actually keep. A clear start and stop make it easier to come back tomorrow.",
    "Use Add block in Calendar. When you’re ready, start focus from an open task in Todo.", "Open Calendar"],
  ["Review", "Keep what worked",
    "Look at this week’s finished sessions. Which action was easy to start? Where did the plan ask too much?",
    "Keep one cue, shrink one difficult action and choose next week’s commitment in Todo.", "Review this week"],
];

const distance = (from, to) => (Date.parse(to) - Date.parse(from)) / 86400000;

export function dailyLesson(start, now = new Date()) {
  const index = distance(start, day(now));
  return Number.isInteger(index) && lessons[index] ? index : null;
}

export function cycle(end, now = new Date()) {
  const left = distance(day(now), end);
  if (!Number.isInteger(left) || left > 84) return "";
  if (left <= 0) return left ? "Cycle ended" : "Due today";
  return "Week " + (1 + Math.floor((84 - left) / 7)) + " of 12 · " +
    left + (left === 1 ? " day" : " days") + " left";
}

export function reviseGoal(state, objective, original) {
  if (!objective.trim()) throw Error("Enter your 12-week goal.");
  if (!state.goal || JSON.stringify(state.goal) !== JSON.stringify(original))
    throw Error("Goal changed elsewhere. Cancel and reopen to edit.");
  return { ...state, goal: { ...state.goal, objective: objective.trim() } };
}

export function guideChange(state, patch, now = new Date()) {
  const guide = { started: day(now), index: 0, done: [], ...state.guide, ...patch };
  return { ...state, guide };
}

export const resourceId = "sophia-guide-v1";
export function saveGuide(state, now = Date.now()) {
  if (state.guide?.saved) return state;
  let next = createElement(state, resourceId, "Sophia guide", "Resources");
  lessons.forEach(([topic, title, body, practice], i) => {
    const sample = i === 4 ? "\n\n**Portfolio** needs a cover. ==Sketch two layouts.==" : "";
    next = changeNote(next, resourceId, resourceId + "-" + i, null, {
      title: (i + 1) + " · " + title, body: "# " + topic + "\n" + body + sample + "\n\n" + practice,
    }, now);
  });
  return guideChange(next, { saved: true }, new Date(now));
}
