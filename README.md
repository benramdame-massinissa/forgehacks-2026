# Sophia · Daily planner

US-1 turns a rough idea into a scheduled next action. Run with Node 22+ for tests and Python 3 for local serving.

```sh
node --test
python -m http.server 8080 -d src --bind 127.0.0.1
```

Open http://127.0.0.1:8080 in a modern browser. For the optional browser test, install Python Playwright and system Chromium at /usr/bin/chromium, keep the server running and run `python tests/browser.py` in another terminal.

## Try it

Two example blocks reserve class and volleyball time on first use. Enter “Draft my portfolio intro 25 min” and select Propose. Correct any field inline, then Validate once. Change the start in Day calendar, check the task in Todo and reload. Personal project shows completed tasks over all linked tasks.

## Design

- HTML, CSS and app.js render Todo, one calendar day and PARA from a single state. domain.js links tasks to stable element IDs. Blocks contain only task ID, local date and start minute. Completion keeps the time reserved. Progress is derived on each render.
- storage.js saves both collections together in localStorage for one browser origin. Clearing site data removes them. Use a single tab. There is no account or synchronization.
- proposal.js implements deterministic keyword rules, **no AI**. Recognized verbs are preserved. Other topics get an outline action. Minute estimates default to 30 and are bounded to 5–180 whole minutes. Suggestions scan from the next minute within 08:00–20:00 local time, then tomorrow, then require manual selection. Changing duration recalculates the suggestion. Manual dates can include past times. Validation and time edits check collisions again.
- The asynchronous provider contract is `propose({raw, state, now}) → Promise<{elementId, action, duration, slot}>`. Raw text, a snapshot of tasks and blocks, and an ISO timestamp enter. A known element ID, action string, integer minutes and either null or `{date: "YYYY-MM-DD", start: minutesSinceMidnight}` return. For US-2 a browser adapter can send text to a backend that reads a model key from its server environment, validate the returned fields and reuse firstSlot locally with browser time and state. This preserves the contract, keeps credentials off the client and leaves validation and persistence unchanged. No endpoint or key is needed here.
