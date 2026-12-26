import { day, minutes, startFocus, finishFocus } from "./domain.js";

// Build only on first open or confirmed reset. All dates are local civil days.
export function demoPlanner(now = new Date()) {
  const date = offset => day(now, offset);
  const minute = now.getHours() * 60 + now.getMinutes();
  const weekdayOnOrBefore = offset => {
    const n = new Date(date(offset) + "T12:00").getDay();
    return offset - (n === 0 ? 2 : n === 6 ? 1 : 0);
  };
  const statsExam = weekdayOnOrBefore(82), microExam = weekdayOnOrBefore(73);
  // Before breakfast, show yesterday's work instead of inventing a session
  // in the future or crossing midnight. The cycle starts with that session.
  const firstDay = minute < minutes("08:25") ? -1 : 0;
  const startDate = date(firstDay), endDate = date(firstDay + 84);
  const outlineTime = firstDay === 0 ? "08:00" : "17:00";
  const started = new Date(startDate + "T" + outlineTime);
  const timestamp = started.getTime() - 3600000;
  const elements = [
    { id: "stats", group: "Projects", name: "Probability and Statistics" },
    { id: "economics", group: "Projects", name: "Microeconomics final" },
    { id: "running", group: "Areas", name: "Running with friends" },
    { id: "money", group: "Areas", name: "Everyday spending" },
    { id: "practice", group: "Resources", name: "Practice questions" },
    { id: "orientation", group: "Projects", name: "Library orientation" },
    { id: "maybe", group: "Resources", name: "Someday / Maybe" },
    { id: "survey", group: "Projects", name: "Commute survey", archived: true },
  ];
  const tags = [{ id: "exam", name: "Exam prep" }, { id: "errands", name: "Errands" }];
  const tasks = [], notes = [], blocks = [];

  function note(elementId, id, title, body, actions = [], createdAt = timestamp) {
    const lines = [body];
    const tagsForNote = ["stats", "economics", "practice"].includes(elementId) ? { tagIds: ["exam"] } : {};
    for (const [taskId, action, duration, priority, due, done = false] of actions) {
      lines.push("- " + action);
      tasks.push({
        ...tagsForNote, id: taskId, elementId, action, duration, priority, deadline: date(due), done, example: true,
        sourceNoteId: id, sourceRevision: createdAt, sourceAction: action.toLowerCase(),
      });
    }
    notes.push({ ...tagsForNote, id, elementId, title, body: lines.join("\n"),
      createdAt, updatedAt: createdAt });
  }

  note("stats", "conditional", "Which group goes in the denominator?",
    "Of 40 commuters, 15 cycle and 10 take the train. Six do both.\n\n**Given a train rider**, restrict the group to 10. The chance they cycle is 6/10. Reverse the question and the denominator changes to 15.\n\nTry both directions with the cards in Practice questions. Keep a log of each wrong denominator and the wording that led to it.\n", [
      ["outline", "Outline the exam topics", 25, "medium", firstDay],
      ["cards", "Solve two conditional probability cards", 15, "high", 1],
      ["corrections", "Check both answers", 10, "high", 1],
      ["questions", "Prepare two questions for office hours", 15, "high", 3],
    ]);
  note("stats", "draws", "Does the second draw change?",
    "A bag holds three blue counters and two red. Draw twice. What is the chance of two blues?\n\n**With replacement** · The second draw starts with the same five counters. Multiply 3/5 by 3/5 to get 9/25.\n\n**Without replacement** · After a blue draw only two blues remain among four counters. Multiply 3/5 by 2/4 to get 3/10. Check by counting the three blue pairs among ten possible pairs.\n\nTry again with four blue and three red. Can you explain which model gives the larger probability before doing the arithmetic?\n", [
      ["tree", "Sketch both probability trees", 20, "high", 3],
      ["pairs", "Check the tree by counting pairs", 15, "medium", 5],
      ["recall", "Solve both draws again without notes", 15, "medium", 11],
    ]);
  note("stats", "revision", "Maya’s revision plan",
    "Weeks 1–3 · Conditional probability and counting.\nWeeks 4–7 · Distributions, sampling and intervals.\nWeeks 8–12 · Timed practice and corrections.\n\nFor the paper, allow 4 minutes per mark and keep 10 minutes to check a 20-mark script. Rework missed questions without the solution in sight.\n", [
      ["distribution", "Compare binomial and normal models", 45, "medium", 24],
      ["interval", "Practice confidence intervals", 45, "medium", 42],
      ["paper", "Solve a timed practice paper", 90, "high", 60],
      ["retry", "Review missed questions from the paper", 40, "high", 63],
      ["final", "Review the error log before the exam", 30, "high", 76],
    ]);
  note("stats", "exam-day", "Exam day checklist",
    "Pack a calculator, a spare pencil and student ID. On the paper, circle the conditioning event and write down the denominator before calculating.\n", [
      ["stats-exam", "Sit the Probability and Statistics exam", 90, "high", statsExam],
    ]);
  note("practice", "cards-note", "Two cards · Cover the answers",
    "**1** · Of 30 students, 12 play chess, 9 swim and 3 do both. Among swimmers, what fraction play chess? Now reverse the condition.\n\n**2** · Of 50 parcels, 20 are fragile, 8 arrive late and 4 are both. Is a late parcel more likely to be fragile than a random parcel?\n\n**Check** · 1) 3/9 = 1/3 and 3/12 = 1/4. 2) Yes, 4/8 = 50% versus 20/50 = 40%. In reverse, 4/20 = 20% of fragile parcels arrive late.");
  note("economics", "markets", "Price ceilings · Sketch before calculating",
    "Demand is 60 − 2P and supply is 3P. They meet at P = 12 and Q = 36. A ceiling of 10 leaves demand at 40 and supply at 30. Mark the shortage of 10 units on the horizontal axis. What changes if the ceiling is 15?\n", [
      ["graph", "Sketch the market at both price ceilings", 30, "medium", 4],
      ["mock", "Solve a microeconomics past paper", 75, "high", 55],
      ["micro-exam", "Sit the Microeconomics final", 90, "high", microExam],
    ]);
  note("running", "route", "Park loop with Jo",
    "The easy loop is 2 km. Meet by the fountain, keep a conversational pace and leave time to walk home. Two loops plus the 1 km lakeside path make five.\n", [
      ["jog", "Run the easy loop with Jo", 30, "medium", 2],
      ["five", "Run the 5 km lakeside route", 45, "medium", 72],
    ]);
  note("money", "budget", "Bike repair fund",
    "Set aside €10 a week for 12 weeks. Check the food budget first and adjust the target if groceries cost more than expected.\n", [
      ["shop", "Compare grocery receipts with the budget", 15, "low", 2],
      ["save", "Set up a weekly €10 transfer", 10, "medium", 5],
    ]);
  note("survey", "sampling", "Sampling lesson from last term",
    "Polling at the bike racks misses people who never cycle. Next time, draw a sample from the class list before asking about transport.");
  note("maybe", "tutor", "Host a revision circle",
    "Invite two classmates to swap exam questions and take turns explaining the solutions.");
  note("orientation", "visit", "Library tour",
    "The quiet floor has study desks. The ground floor has printers.", [
      ["tour", "Take the library tour", 30, "low", 0, true],
    ], new Date(date(-4) + "T12:00").getTime());
  // A loose capture to sort at the weekly check-in. No approved task yet.
  note("money", "capture", "Library printing",
    "Can I print practice papers on campus for less than at the copy shop?\n\n- Check the library printing allowance");

  for (const [id, action, duration, due] of [
    ["receipts", "Collect this week’s receipts", 5, 1],
    ["total", "Add up food spending", 10, 2],
  ]) tasks.push({ id, action, duration, deadline: date(due), parentId: "shop", elementId: "money",
    priority: "low", done: false, example: true });
  tasks.find(t => t.id === "shop").tagIds = ["errands"];

  function book(taskId, offset, start) {
    blocks.push({ taskId, date: date(offset), start: minutes(start) });
  }
  book("tour", -3, "11:00");
  book("outline", firstDay, outlineTime);
  // Keep the first two open sessions in order even for late-night openings.
  const hour = [10, 14, 17].find(h => h * 60 > minute);
  const studyDay = hour === undefined ? 1 : 0;
  book("cards", studyDay, (hour ?? "09") + ":00");
  book("corrections", studyDay, (hour ?? "09") + ":20");
  book("jog", 1, "17:30");
  book("tree", 2, "14:00");
  book("pairs", 4, "10:00");
  book("recall", 10, "14:00");
  book("distribution", 22, "10:00");
  book("interval", 39, "14:00");
  book("mock", 52, "09:00");
  book("paper", 58, "09:00");
  book("retry", 59, "14:00");
  book("five", 70, "10:00");
  book("micro-exam", microExam, "09:00");
  book("final", 76, "10:00");
  book("stats-exam", statsExam, "09:00");

  const drills = ["cards", "corrections", "questions", "tree", "pairs", "recall", "distribution", "interval"];
  const state = {
    tags, elements, notes, tasks, blocks, onboarding: "confirmed",
    goal: {
      id: "statistics", area: "Studies", endDate,
      objective: "Get 16/20 on the Probability and Statistics exam",
      firstTaskId: "outline", elementIds: ["stats", "practice"],
      taskIds: [...drills, "paper", "retry", "final", "stats-exam"],
      milestones: [
        { id: "topics", title: "Map the syllabus", due: startDate, completedOn: startDate,
          taskIds: ["outline"], elementIds: ["stats"] },
        { id: "drills", title: "Work through probability and inference drills", due: date(42),
          taskIds: drills, elementIds: ["practice"] },
        { id: "timed", title: "Finish a timed paper and redo missed questions", due: date(63),
          taskIds: ["paper", "retry"], elementIds: ["stats"] },
      ],
    },
    cycle: {
      startDate, endDate,
      vision: "I want to finish the term confident in both exams, keep running with Jo and save enough to fix my bike.",
      otherGoals: [
        { id: "micro", area: "Studies", objective: "Get 14/20 on the Microeconomics final", endDate,
          taskIds: ["graph", "mock", "micro-exam"], elementIds: ["economics"] },
        { id: "fitness", area: "Health", objective: "Run 5 km with Jo without stopping", endDate,
          taskIds: ["jog", "five"], elementIds: ["running"] },
        { id: "repair", area: "Money", objective: "Save €120 for bike repairs", endDate,
          taskIds: ["shop", "receipts", "total", "save"], elementIds: ["money"] },
      ],
    },
    reminders: [
      { id: "shoes", taskId: "jog", mode: "start", offset: 30 },
      { id: "office", taskId: "questions", mode: "deadline", offset: 1440 },
    ],
    focus: { active: null, sessions: [] },
  };
  return finishFocus(startFocus(state, "outline", started, "sample-study"),
    "sample-study", "completed", new Date(started.getTime() + 25 * 60000));
}
