# Sophia · Daily planner

A student can leave class with a useful idea in their notes, a separate to-do list and no time set aside on the calendar. Sophia connects those steps so the student can see what they actually finished.

**Capture → PARA filing → saved note → student-approved actions → task + calendar block → Focus → Review**

Each approved action creates one linked task and reserves time for it. Focus records the time spent and the outcome for review.

**Hackathon scope.** The PARA method, the “second brain” concept and Massi and Jabran’s early product ideas all predate the hackathon. The initial commit (`5c30606`) contained only a README describing the project. During the hackathon, the team implemented the planner and its tests in this repository across US-1 through US-18. Sophia uses the standard Node.js runtime and browser storage. The offline fallback uses deterministic local rules. Provider tests used mocks and missing credentials. Live OpenAI calls remain unverified.

## Review · US-35

Open **Review** in the top navigation. Each ritual uses this workspace’s saved records and the local calendar. Today’s Focus history and the Monday–Sunday summary sit below the rituals. **Review week** on Home and the Field Guide’s final lesson still open the weekly Focus facts and primary milestones.

- **Plan the day** shows today’s bookings and all open tasks in active PARA elements. Choose up to three priorities. Unscheduled work gets a proposed opening between 08:00 and 20:00 when it fits. Edit a start or leave it blank. A booking on another day stays there unless you enter a replacement time. Existing bookings and other proposed times count toward conflicts. The dated result links to Todo and current Calendar reservations.
- **Weekly review** begins with the unsubmitted Todo Capture in this tab. Open it in Todo, leave it alone or confirm discarding the text and any edited proposal. Discard takes effect immediately and cannot be undone. Reloading closes unvalidated Capture text. Look back over the 14 days through yesterday for follow-ups, then ahead through today and the next 13 days for preparation. Marking a booking adds a reference in the result. It creates no tasks.
- **Sort loose notes** uses active notebook notes with no linked tasks, prior filing or confirmed decision on this revision. It excludes Someday / Maybe. Choose a PARA destination, keep a note where it is or leave it for later. **Next card** stays in the stack. **Continue** leaves the remaining cards alone. Then choose from work due or booked next Monday through Sunday and all unscheduled open tasks in active notebooks. Keep a task as planned, set a deadline next week or defer its deadline past that week. Calendar blocks stay put. Deadline reminders follow the new dates. Edit recurring or active Focus tasks in Todo.
- **Monthly light** shows active goals, Projects and Areas. Choose at most one finished Project without open tasks to archive. Restore it later from PARA. To stage ideas, create a Resource named **Someday / Maybe** in PARA and save notes there. Promote a note by moving it into an existing active Project or leave it in place. Choose which active goal Home should show, or skip to keep the current one.

**Skip step** clears that step’s choices. **Back** lets you revise them. **Pause & save draft** saves the current step and selections separately for this tab and workspace. Resume after reloading on the same local day before changing the workspace. Date or workspace changes require a fresh review. Drafts are excluded from exports and cleared on replacement or Demo reset.

**Preview** shows the proposed result. **Confirm & save** rechecks the workspace, date and times, then saves the entire batch and one dated receipt together. **Undo review** on the result restores the preceding workspace if still unchanged. Use one editing tab at a time. Browser storage has no cross-tab lock. Saved reviews are part of the optional v1 `reviews` history and travel with export, import and rollback. Receipt wording stays as saved. As before, an older local goal with no deadline can stay in use but cannot be exported. Links open surviving work at its current location.

**Short Demo walkthrough.** On a fresh student sample, choose **Weekly review**. Continue past the empty Capture, mark the library tour for follow-up and the probability trees for preparation. File **Library printing** in Probability and Statistics. Defer the office hours deadline, preview the choices and confirm. The library tour predates the goal cycle. Monthly light can archive Library orientation and promote the revision circle idea. Older sample workspaces keep their own records unless you choose **Reload sample**.

Run `TZ=America/New_York node --test tests/rituals.test.js` and, with the local server running, `python3 tests/rituals_browser.py`. The latter times automated interaction from the loaded Review page to the saved weekly result, excluding setup, reading and narration. Set `RITUAL_SHOTS` to a private folder outside the repository to keep synthetic screenshots.

## Your primary goal and its plan · US-33

**Home** puts your chosen result and deadline at the top. For example, “Get 16/20 on the Probability and Statistics exam.” Choose **Set a primary goal** to get started. **Make primary** changes the outcome shown on Home without moving any work.

Choose **See the plan** to browse the primary goal’s Monday–Sunday schedule in local time. If this week has no linked sessions, the plan opens on the next scheduled date or, if all dates are past, the last one. Use the arrows, **This week** or **Jump to a scheduled day** to move around.

- Open a timed session to find its block in Calendar. Completed and archived work keeps its labels and reservations.
- **Unscheduled** lists linked tasks with no Calendar block on any date. A deadline alone doesn't reserve time. Open a task in Todo to plan it.
- **Linked P.A.R.A** opens the selected elements. **Edit goal links** lets you choose individual items. The plan includes the original first action and direct links only. It doesn't expand milestones, task families, repeat series or PARA membership.

Browsing the plan saves nothing. **Full calendar** on Home shows upcoming work across the workspace, including tasks outside the goal. **Start focus session** starts the displayed task. **Then** shows the following task and its start time when available.

## A 12-week cycle with several goals · US-32

On **Home**, describe the life you want to build in **My vision**. For example, “I want time to run with friends while I build a design practice.” Choose a measurable first priority such as “Publish three case studies” and optionally name its life area. **Save goal only** starts the cycle without scheduling anything. To reserve time for a first action too, fill in the scheduling fields and choose **Confirm**.

- Use **Add goal** for another outcome, such as “Run 5 km in under 30 minutes.” All goals share the same 84 local calendar days. Adding a goal, editing a vision or switching priorities keeps the original deadline, even after the cycle ends.
- Choose **Make primary** on the goal you want to prioritize. The previous goal keeps its first action, links and optional milestones. To archive the primary goal, choose another priority first. **Archive** keeps all work intact. Undo the change before another edit or reload, or use **Archived goals** to restore it later.
- **Edit goal** or **Edit** opens the outcome and life area. Expand **Link existing work** to select saved tasks, subtasks, individual repeat occurrences or PARA elements. Each selection is independent. A goal's original scheduled first action stays linked. A PARA link adds no tasks. Opening the linked counts takes you to the individual items. The counts reflect actual task completion, including archived links. No action here changes a task, calendar reservation, reminder or Focus history.
- **Primary goal milestones** is optional. Make a different goal primary to manage its milestones. The weekly milestone list follows the primary goal.

The existing `sophia.v1` and `sophia.demo.v1` workspaces keep separate cycles. The `goal` slot is always the primary. A legacy single goal uses its first action ID for stable identity. Its dates and links stay intact, with no cycle migration write on read. The optional `cycle` record stores the shared dates, vision and `otherGoals`, including archived goals. Backup previews count all goals and their milestones. Older v1 files still import, and exports have distinct filenames. Review the replacement and download a copy before importing. Rollback is available until the next edit, reload or workspace switch. Use one editing tab at a time.

## Goal milestones · US-30

On **Home**, expand **Primary goal milestones** and choose **Add milestone**. Give the step a title and a due date. Use **Find work** to select saved tasks, subtasks or PARA elements. Each selection is independent. A PARA link adds no tasks automatically. Open a milestone’s counts to jump to the linked work in Todo or P.A.R.A. Fresh Demo workspaces include three examples.

- **Dates** follow the device’s local calendar. The goal starts 84 calendar days before its saved deadline. Before the start, Home shows the start date. Days 1–7 are week 1, and days 78–84 are week 12. The next date is the deadline and shows **Due today**. Later dates show **Cycle ended**. Milestones can be due from the start through the deadline, inclusive. You can still record late completion.
- **Progress** counts explicitly completed milestones. With none saved, Home says **No milestones yet**. A task counts once per milestone, including a subtask or a specific repeat occurrence. Later occurrences start without the link. Archived tasks and elements stay in the totals and are identified separately. Restore them to add new links. Completing work never changes milestone status automatically.
- **Mark complete** records the local completion date. **Reopen** clears it. Undo the latest status change in this tab before another saved edit, import, reload or workspace switch. **Edit** lets you change dates, titles or links. Confirming **Delete** permanently removes only that milestone and its links. Tasks, notes, PARA elements, Calendar reservations and Focus history stay in place.
- **Review week** shows the overall count and a read-only list of milestones due or completed this local Monday–Sunday, each listed once. Reopening removes the completion date from review.

The optional `goal.milestones` list stays in the active `sophia.v1` or `sophia.demo.v1` planner and travels with JSON backups and rollback. Older files without milestones still load. Invalid dates, duplicate IDs, broken or repeated links and unknown milestone fields block import. Use one editing tab at a time. Storage checks can detect a changed planner but cannot lock other tabs.

Run `TZ=America/New_York node --test tests/milestones.test.js` and, with the local server running, `python3 tests/milestones_browser.py`. Set `MILESTONE_SHOTS` to a directory outside the repository to capture synthetic editor, linked work and review examples at 1280, 768 and 375 px. Both suites run in `sh tests/check.sh`.

## Local reminders · US-29

Open **Reminders** (the bell) from any view. Choose **Add reminder** and pick an open task or subtask. Each occurrence has room for one reminder. A number on the bell shows how many need attention. Open the list to see task names, times and status.

- **At a specific time** uses the time zone shown above the form. It keeps that instant if you travel. Skipped local minutes are rejected. For a repeated minute when clocks go back, Sophia picks the first occurrence.
- **Before Calendar start** follows the task’s linked block, even after a move or replan. **Before deadline day** uses 09:00 on the task’s deadline date. Both follow the device’s local time zone. Enter 0 for the exact start or 1–10,080 elapsed minutes before it. Daylight saving changes can shift the local hour for long offsets. The form previews the result.
- **Due now** lasts one minute, then becomes **Overdue**. Past times are allowed. **Snooze 10 min** sets an instant ten minutes from now, even if you later move the block. **Acknowledge** clears the badge for this reminder and leaves the task open. Edit and save to reactivate an acknowledged or snoozed reminder. **Delete** removes just the reminder.
- Completing a task, deleting a family or archiving its PARA element removes the affected reminders. Removing a deadline or Calendar block cancels reminders that depend on it. Restoring a task or undoing completion does not restore a canceled reminder. Historical blocks and new repeat occurrences never inherit one.

**Browser alerts are optional.** Choose **Enable alerts** for the current page. Even if the browser already has permission, Sophia waits for this action. While the page is open and visible, due reminders can trigger one discreet, grouped alert without task titles. Alerts can be delayed or suppressed. Closing the page stops checks. Reloading, switching workspaces or replacing data in this page turns alerts off. The in-app list still works if permission is denied, dismissed or unavailable, or if an alert fails. There is no push service, backend request or model call for reminders.

The optional `reminders` list travels with the active `sophia.v1` or `sophia.demo.v1` planner in exports, imports and rollback. Records link to unique active task IDs. Validation rejects duplicates, unsupported fields, invalid times, conflicting states and missing anchors. Older planners need no migration. User edits check the saved snapshot for changes. Use one editing tab at a time because local storage does not provide transactional edits across tabs.

### Alerts across tabs · US-31

Enable alerts in each tab you want to use. No tab reserves a future alert. If one closes before the due time, another open, visible tab with alerts enabled can make the attempt. Hidden tabs check again when visible. With all tabs hidden or closed, there is no background delivery.

Within one browser profile and shared site storage, updated tabs use a workspace Web Lock and an IndexedDB transaction. Only the tab that commits a new receipt can request display. Each receipt covers one workspace, reminder ID and due instant. A snooze or moved anchor with a new due time is eligible again. Acknowledging or cancelling removes eligibility. The list and badge refresh across tabs. Saving an unchanged, active reminder or reloading does not repeat the attempt. Prior local storage receipts are honored. Reload older tabs to use the fix everywhere.

An attempt does not guarantee an OS notification. If a tab crashes after committing the receipt but before display, or display fails, Sophia skips retries to prevent duplicates. Receipts stay outside backups. Clearing site data can remove this protection. Browser alerts require a secure context, permission, Notifications, Web Locks, IndexedDB and writable local storage. If coordination or a receipt write fails, check the in-app list. The planner still needs readable storage, and its edits need writable storage. The receipt transaction covers alerts only. Continue to edit in one tab at a time.

Run `TZ=America/New_York node --test tests/reminders.test.js tests/reminder-alerts.test.js`. With the local server running, run `python3 tests/reminders_browser.py` and `python3 tests/reminder_multitab_browser.py`. These use synthetic Chromium contexts, simulated notification APIs and controlled clocks at 1280, 768 and 375 px. The multi-tab suite queues two and three tabs behind a shared lock, with 10 trials per size and width by default. Set `REMINDER_TRIALS` to increase repetitions. Set `REMINDER_SHOTS` to a directory outside the repository for private synthetic screenshots from the first browser suite. The tests run in `sh tests/check.sh`.

## Subtasks · US-28

In **Todo**, choose **＋ Subtask** on an open task. To make a new parent without reserving time, clear **Plan on Calendar** when you add the task. Save the parent first. Each subtask has a separate title, duration, priority and deadline. It starts with a copy of the parent deadline. Changing either deadline later leaves the other one alone. Sophia warns when a child is due later than its parent. You can still save it.

- **Find and edit.** Select a child name under the parent to jump to its Todo row, even across groups or filters. Select its title to edit it. A child always follows its parent’s PARA element and tags. Change these on the parent. Search for the parent title to find its subtasks and scheduled blocks. Status, priority and deadline filters use each task’s own values.
- **Plan.** A child starts unscheduled unless you select **Plan on Calendar**. Give it a deadline to use **Plan my day** or **Find a better time**. Both planners skip parents, and Todo’s duration total uses only tasks without children. Existing parent reservations stay in Calendar and still occupy their time. Each scheduled task has one linked block. Calendar shows the actual reserved time.
- **Finish.** The count under the parent includes all saved children, including those hidden by filters. Finish each child in Todo or Focus. Then check the parent yourself or choose **Completed** in its Focus session. If any children are open, completion is blocked and the timer stays active. Finish the children or choose another outcome. Reopen a completed, nonrepeating parent before editing or reopening a child.
- **Repeat.** Subtasks belong to one occurrence. They cannot have their own recurrence or subtasks. Completing a recurring parent keeps the children and their histories on that occurrence. The next occurrence starts without children and follows the existing Calendar repeat option. Completed occurrences and their children stay read-only. **Undo completion** keeps the Focus journal.
- **Delete and restore.** **Delete family** asks before moving the parent and all its children together to **Todo → Archived**. Finish any active family timer first. This reversible archive keeps reservations, links and Focus history. Archived tasks are searchable and excluded from active Todo counts, planning suggestions and new Focus sessions. **Undo deletion** checks for intervening edits. After a reload or another edit, expand **Archived** and choose **Restore family** on the parent. There is no permanent deletion. Archiving a PARA element separately keeps its tasks in Todo.

Storage stays on `sophia.v1`. A child has a `parentId` pointing to one top-level task. Its `elementId` is updated with the parent in one save, and its tags are read from that parent. Only the parent stores `familyArchived: true`. Files with broken links, cycles, nested children, independent child tags or repeat rules, conflicting PARA links, duplicate Calendar links or unfinished children of a completed parent are rejected. Workspaces without these optional fields remain compatible. Use one tab at a time because local storage has no cross-tab lock.

Run `TZ=America/New_York node --test tests/subtasks.test.js` and, with the local server running, `python3 tests/subtasks_browser.py`. The latter uses fresh Chromium contexts at 1280, 768 and 375 px. Set `SUBTASK_SHOTS` to a directory outside the repo to capture synthetic examples locally. The full `sh tests/check.sh` includes both suites.

## Tags and combined filters · US-27

In **Todo → Add task**, an existing task or a notebook’s **New note** or **Edit** view, type a tag or choose an existing one. Press **Enter** or **Add** for each tag. Select a tag’s × to remove it from this draft. Saving also includes a final name still in the input. Cancel leaves the workspace unchanged. Tags work across PARA elements. Each task or note keeps its own PARA link.

**Todo → Manage tags** shows the current workspace and usage counts. Rename keeps all assignments. A conflicting name is rejected. Delete asks for confirmation before removing that tag from all tasks and notes in this workspace, including archives and recurring history. The items and their other tags stay. Archived notes and completed recurring occurrences remain read-only. Restore an archived element to edit its items’ tags. New recurring occurrences inherit tags and can be retagged independently. A tag change expires an earlier recurrence undo or import rollback.

Try **Exam prep** in a fresh Demo. In Todo or **Search**, combine one choice per filter with optional text. All conditions must match. Text can match tag names, including a leading #. Highlighted choices show active filters. **Reset** clears the search and filters. Todo also resets sorting. Search starts fresh each time it opens.

| Filter | Matching saved records |
| --- | --- |
| Tag | Tasks and notes with that tag, plus blocks linked to those tasks |
| PARA element | The element itself, its tasks, notes and linked blocks, including archived items |
| Priority, deadline or status | Tasks and their blocks only. **Open** means unfinished. **Overdue** means unfinished with a deadline before today. **Today**, **After today** and specific dates use the local task deadline, independent of the block date. Missing priorities and deadlines have separate choices. |

Todo status buttons count tasks after the other filters. The time total uses the selected status. Today’s progress always covers the whole day. Search counts each result once in its own group, so a scheduled task can appear once as a task and once as a block. **Show all** expands groups beyond five results. Search and filters run in memory without saving. If storage changes before opening a result, refresh by typing or changing a filter.

The optional `tags` array in `sophia.v1` contains `{ id, name }` records. Tasks and notes may have a `tagIds` array of unique references. Older stores without either field need no migration write. Names use Unicode NFC, trimmed and collapsed whitespace, a limit of 80 UTF-16 code units and case-insensitive comparison. The first spelling is kept until renamed. Import rejects malformed or duplicate tag IDs, noncanonical or duplicate names, unknown fields and broken or repeated links. Personal and Demo use separate catalogs. As with other workspace edits, the last storage check is not a cross-tab lock.

Run `TZ=America/New_York node --test tests/tags.test.js` and, with the local server running, `python3 tests/tags_browser.py`. Set `TAG_SHOTS` to a local output directory to recreate the synthetic screenshots at 1280, 768 and 375 px.

## Global search and quick capture · US-26

Choose **Search** in the header or press **Alt+K** (also Ctrl/Cmd+K). Search looks only at saved items in the workspace named in the dialog. Try `probability` or `commute` in Demo. Results include tasks, note titles and bodies, PARA elements and Calendar blocks. You can also search by linked element, date (`YYYY-MM-DD`) or local time (`HH:MM`). Archived links are marked. The search is literal and case-insensitive, with normalized whitespace and Unicode.

Use **↑** and **↓** to move, **Enter** to open or **Esc** to return. You can also tap a result. Each group initially shows up to five results and its total. Exact titles come first, then title prefixes, other title matches and finally details or note text. Ties follow saved order. Narrow your query or choose **Show all** to see more. Opening a result reveals its Todo row, notebook page, PARA card or dated Calendar entry, clearing filters as needed. Searching and opening results do not save anything. If the workspace changes, type again to refresh.

Choose **＋ Capture** or press **Alt+C** from Home, Calendar, Todo, P.A.R.A or Review. This opens guided capture in Todo. A fresh quick capture uses **Offline demo · Rules only**. Existing text and edited proposals resume in place. Enter a thought, choose **Propose**, review or edit the action, element and time, then choose **Validate** to save. Opening capture never submits a request. The shortcuts leave text fields and open dialogs alone. Finish a PARA edit before opening another element or note.

Run `node --test tests/search.test.js` and, with the local server running, `python3 tests/search_browser.py`. Set `SEARCH_SHOTS` to an output directory for synthetic screenshots. The Chromium test covers 1280, 768 and 375 px. At 1280 px it extends the legacy Demo fixture after one validated capture to 509 tasks, 255 notes, 55 elements and 307 blocks, checks the data with the backup validator, and reloads. It measures opening the dialog separately. After one warm-up pass it repeats five searches five times, reporting the median and nearest-rank p95 from input dispatch through synchronous layout with `performance.now()`. This excludes typing, painting and startup. Results depend on the machine and load.

## Workspace export and import · US-25

Open **Export & import** in the workspace bar. **Download JSON** saves a local, unencrypted copy of the current saved planner. Keep it private. User-entered content, including anything typed into a note, is included. Drafts, provider configuration, other storage keys and the other workspace are excluded.

**Choose file** opens a preview comparing the saved workspace with the file. Check the target at the top. A Demo file can replace Personal only when you open Personal and explicitly choose **Replace Personal**, and vice versa. Import replaces all saved records in that workspace and clears drafts. Nothing is uploaded. Cancel or press Escape to leave without changes. An identical export is a no-op.

**Rollback** is available from **Export & rollback → Review rollback** in this tab until the next saved edit to this workspace. Check the counts and choose **Restore** to replace the imported data with the exact previous copy. **Download previous** remains available after an edit. A second import is blocked while the snapshot is held. Restoring consumes the snapshot. Reloading, switching workspaces or closing the tab clears it, so download it first if you need it later. Local storage supports one atomic write per workspace, without a cross-tab lock. Sophia compares saved bytes immediately before writing and verifies the result. If verification fails, download the previous copy and reload to check what was saved.

Files use UTF-8 JSON up to 5 MiB with `schema` set to `sophia.v1`, numeric `version` 1, source `workspace` (`personal` or `demo`) and `data` containing the planner. Civil dates and session timestamps are preserved. Older planners may omit notes and Focus. Both the current workspace and incoming file must pass validation. Unknown fields, invalid records, duplicate IDs, overlapping blocks and broken links block replacement. Deleting a source note now detaches its approved tasks and keeps the tasks themselves.

Run `TZ=America/New_York node --test tests/backup.test.js` and, with the local server running, `python3 tests/backup_browser.py`. Set `BACKUP_SHOTS=1` to recreate the nine synthetic screenshots in [docs/us-25](docs/us-25).

## Recurring tasks · US-24

In **Todo → Add task**, or on a pending task, choose **Repeat**. Daily advances one local calendar day. Weekly advances to the next selected weekday, initially the weekday of the deadline or Calendar date. The first occurrence keeps its own date. **Repeat through** includes that day. A blank deadline takes the Calendar date when saving. An unscheduled task needs a deadline or an explicit Calendar slot.

Mark the task done in Todo or complete its Focus session. Sophia keeps the original in **Done** and adds at most one pending occurrence. A late completion advances from the due date even when the next occurrence is still overdue. There is no background catch-up. Deferring or abandoning Focus records the session without advancing the task. **Stop repeating** immediately ends the series and keeps the pending task and history.

Calendar copying is off by default. When enabled, Sophia tries the single linked block's local start and duration on the new due date. A missing or ambiguous link, a past start, or a busy or invalid slot leaves the new task unscheduled. Open it and select **Plan on Calendar** to pick a time. No other booking moves.

**Undo completion** restores the task and removes its generated task and block, keeping any finished Focus journal entry. Dismissed the message? Open **Review last recurrence** in Todo. Undo lasts until reload or another recurrence completion. It requires the saved planner to remain unchanged, including unrelated edits. The app reads storage again before writing the new planner in one operation. This does not lock other tabs.

Run `TZ=America/New_York node --test tests/repeat.test.js` and, with the local server running, `python3 tests/repeat_browser.py`.

## Calendar drag and resize · US-23

In Calendar week or day, drag ✥ to move a block or ↕ to adjust its end. Swipe outside the handles to scroll the week. Select a block with Enter to use the manual editor. Changes snap in five-minute steps from the original time. Moving preserves duration. Resizing changes the linked task duration (5–180 minutes).

Release over a column to review, then confirm. Escape or dropping outside cancels. The entire block must fit 08:00–20:00 local time, including on the deadline day. Hidden bookings still count. Finish active Focus on that task first. Multiple linked blocks prevent adjustment. Undo rechecks the last drag or resize in this page session, including conflicts and changes to the task or block. A blocked undo leaves saved data intact. Local storage cannot guarantee atomic writes across tabs.

## Plan my day · US-22

Open **Todo → Plan my day**. Pick a local date. The panel starts on today, or tomorrow from 20:00. In a fresh demo, choose three days from today to try **Prepare two questions for office hours** and **Sketch the market at both price ceilings** at any hour. Previously saved demos keep their existing tasks until you reset the sample.

Sophia considers pending tasks with a deadline, a valid duration and no active Focus session for that task. It offers unscheduled tasks, missed starts and single blocks with a conflict or a date after the deadline. Valid future bookings stay in place. The editor and US-20 expect at most one block per task. Multiple linked blocks are reported and left untouched. Open **Not proposed** to see reasons.

Up to five suggestions are ordered by earliest deadline, then higher priority, then task ID. The waiting count covers eligible tasks beyond the cap. Local dates include the entire due day, with planning limited to 08:00–20:00. A block can end at 20:00. Today's starts use the next whole minute or later. High priority takes the earliest fit. Other tasks prefer quarter-hour starts. Real bookings and proposed times reserve space, even when a booking is hidden by a calendar filter.

Edit a date or time to check conflicts immediately. **Refresh** recalculates around your edits. A conflicting edit stays visible for correction. **Skip** hides a task until reload. **Approve** saves one time and refreshes the other proposals. A replacement keeps the block ID. **Undo** works newest first in the same page session. It removes the new block or restores the original booking, including an originally late date, after checking the task, block and availability. A blocked undo stays available to retry. Focus history stays intact. Reloading or switching workspaces clears drafts, skips and undo controls. Browser storage checks catch stale selections and changes observed before saving, but local storage has no atomic cross-tab transaction.

Run `node --test tests/day-plan.test.js` for the planning rules. With the local server running, `python3 tests/day_browser.py` exercises Todo through Calendar at desktop, phone and tablet sizes.

## Explore the demo workspace · US-21 and US-34

Choose **Open demo workspace** above Home during onboarding or later. A fresh planner opens the sample in one click. If you have personal changes, confirm the switch or cancel to stay where you are. Save drafts before switching because the page reloads.

Maya is a fictional student. Her primary goal is **Get 16/20 on the Probability and Statistics exam**. The same 12-week cycle includes a Microeconomics final, a 5 km run with a friend and saving €120 for bike repairs. The grades are targets. All tasks, notes and Focus history in the sample are examples.

1. Choose **See the plan** on Home. Open a timed session in Calendar or the unscheduled office hours task in Todo. Use **Jump to a scheduled day** to see later practice and the exam.
2. Under **Linked P.A.R.A**, open **Practice questions** and its note. Try both cards, then check the worked answers. Return to Home and choose **Start focus session**. Completing the cards moves the answer check from **Then** to the next action.
3. Try **Plan my day** in Todo, check the two local reminders or look at the unplanned **Library printing** note in **Everyday spending**. Home shows the cycle vision, all four goals and milestones. Open Review for Focus history.

Dates are set on first opening or confirmed **Reload sample**. The example cycle starts with a completed 25-minute session at 08:00 local time. If you open before 08:25, that session is at 17:00 the previous day and belongs to that day’s review. From 17:00 on, the cards and answer check move to tomorrow morning. Reopening keeps the saved dates and edits, including older demos.

With the local server running, use `python3 tests/student_demo_browser.py` for the student walkthrough, older backup restore and isolation at 1280, 768 and 375 px. Set `STUDENT_SHOTS` to a private directory outside the repository to capture Home, plan and study note screenshots. Run `node --test tests/demo.test.js tests/day-plan.test.js` for local dates, links and day planning.

**Return to personal workspace** takes one click. Sophia keeps the personal planner in `sophia.v1` and edits the sample in `sophia.demo.v1`. Isolation avoids replacing personal data or relying on a backup to recover it. The active choice lives in this tab’s session storage. Reloading or reopening the demo keeps your edits. Tabs on the same origin share saved demo content.

Under **Reset demo**, confirm **Reload sample** for fresh dates or **Start empty** for a blank demo. These actions discard demo edits permanently. Clearing site data removes local workspaces. Opening and resetting the example require no account or provider call.

## Run locally

Use Node 22.18+ and run `node start.js` from the repository root. Open http://127.0.0.1:8080. This single process serves the page and `POST /api/propose` on loopback. No npm dependencies or credentials are required for manual entry or the offline demo.

For AI proposals, provide **both** server environment variables before starting Node.

- `OPENAI_API_KEY` holds a private API key.
- `OPENAI_MODEL` selects a [Responses API model supporting Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

Alternatively, copy `.env.example` to a private local `.env`, fill in the two empty values and run `node --env-file=.env start.js`. Keep credentials out of the browser and version control. AI requests can incur charges. **Live OpenAI behavior remains unverified, including US-14.** All automated provider calls used mocks or missing configuration.

## Offline jury walkthrough · US-19

**Allow about 150 seconds.** The estimates below are for rehearsal. The walkthrough has not been timed. Start the server without either OpenAI variable and open Home in a fresh browser profile. Keep the two example tasks. Copy the note below before presenting. The walkthrough uses local rules and browser storage throughout. Skip **Ask AI** and **Generate with OpenAI**.

```text
Keep these references for the ecology thesis.
- Review the North Sea field guide
```

1. **Goal · 20 seconds.** “I’m working toward a 12-week outcome.” Enter **Finish my ecology thesis** and **Choose a coastal site**. Keep the suggested opening and choose **Confirm**.
2. **Capture · 30 seconds.** In **P.A.R.A**, open the notes count beside **Classes**. Choose **＋ New note**, title it **Tidal pools · Reading list**, paste the two lines above and **Save note**.
3. **Filing · 25 seconds.** Choose **File note**. “Sophia suggests Reading list. I decide where the note lives.” Show **Confirm move**, then **Undo move** before closing the receipt. Choose **Close**. The note is back in Classes.
4. **Plan · 30 seconds.** Choose **Plan from note → Preview offline**. “The bullet becomes a proposed action. I can still edit it.” Point out the scheduled day, start and 30 minutes. Choose **Approve** once, then **Close** and **← PARA** to leave both dialogs.
5. **Verify · 20 seconds.** In **Todo**, find **Review the North Sea field guide**. Open **Calendar** and select the proposed day in the date picker if needed. Show the matching agenda entry. Late in the day the next opening may be tomorrow.
6. **Focus and review · 25 seconds.** Return to **Todo** and start **Focus** on that action (triangle on phones). End the demonstration session with **Completed — mark task done**. In **Review**, show **Today's focus review** and expand **This week’s focus review**. “The log records actual elapsed time. The 30 minutes were the plan.”

For another run, use a new profile. Repeating an approved suggestion from the same note revision is suppressed. Keep the bullet on its own line. If you miss the undo receipt, open the moved note in Reading list and file it back to Classes manually.

**Automated rehearsal.** With the unconfigured server running, run `python3 tests/jury_browser.py` from the repository root (Python Playwright and Chromium at `/usr/bin/chromium`). It starts fresh browser contexts at 1280 and 375 pixels in Europe/Brussels, checks the note, task, calendar and focus links, and fails on page errors or POST requests. The full `sh tests/check.sh` includes this rehearsal and starts its own server, so stop the manual server first.

## Try it

Home brings together the local date, primary goal, calendar and 12-week cycle. **Quick capture** resumes the capture field or edited proposal in Todo. It sends nothing and creates nothing. The Calendar, Todo and P.A.R.A shortcuts show today’s scheduled blocks, unfinished tasks and active PARA elements. The Calendar shortcut returns to today. The five top links (Home, Calendar, Todo, P.A.R.A and Review) stay visible and remember the selected calendar day. Use the links or browser Back and Forward to switch sections. Guided capture drafts and proposal edits stay in memory while navigating. Leaving Tasks closes the quick editor. Reload keeps saved data and the selected section, and discards unvalidated drafts.

**Calendar** shows scheduled blocks in local time. Choose Month, Week (Monday–Sunday) or Day. Use the arrows, Today or the date picker to move around. The PARA filter includes historical links. Browsing, changing views and filtering stay in memory. Period totals reflect the filter, while conflict checks always include all blocks.

- Select a date to read its agenda. On phones the week strip controls one full-width timeline and month dots lead to the selected date’s agenda. On larger screens, open **+ more** to see a busy day.
- Choose **Add block**, click an empty month cell or press the selected month date again. In the time grid, click the upper or lower half of an hour for an hour or half-hour start. Keyboard users can Tab into the timeline, use arrow keys and press Enter. Adjust the proposed time to any minute in the editor.
- Open a card to reschedule or change its task. Only **Add task** or **Save changes** commits. Escape cancels. Conflicts and times outside 08:00–20:00 are rejected. Archived links can be retained on existing tasks. New tasks use active elements only. Mark tasks done in Todo.
- Calendar uses the same local tasks and blocks as Todo. The selected day’s agenda shows priority and deadline badges. Compact grid blocks carry these details in accessible names and tooltips. A warning above the grid jumps to the first open block scheduled after its deadline in the filtered period. Deadlines never add or move blocks. There is no drag-and-drop, recurrence, external sync or notification service.

### Find a better time · US-20

In **Todo → Find a better time**, choose a pending task with a deadline. Missed starts, unscheduled tasks, calendar conflicts and blocks after the deadline appear first. Within each group, higher priority comes first, then earlier deadlines. Completed tasks, the active focus task and tasks without a valid deadline are excluded. Use the regular task editor to set a deadline or plan manually.

The panel offers **one** local suggestion. It searches from the next minute through the deadline, using the full task duration and all calendar blocks, even those hidden by filters. It skips the selected task’s own block and its exact current start. High priority gets the earliest opening. Other priorities prefer a quarter-hour start on the first available day, falling back to the first minute that fits. Working hours are 08:00–20:00 local time. If the deadline has passed or nothing fits, the panel says so. No provider is contacted.

Edit the proposed day or time, choose **Dismiss** to discard, or **Confirm time** to change just that block. Confirmation rechecks the clock, saved task, previous block and conflicts. If another edit intervenes, use **Refresh suggestion**. Task identity, deadline, priority, PARA destination, note links, goal and focus history stay intact.

**Undo** on the receipt restores an unscheduled task or a previous opening that is still free, in the future and within the deadline. It rechecks the task and block. Opening the panel again or reloading discards the receipt. Browser storage has no cross-tab transaction lock.

**Try it.** In Todo, add a high-priority 30-minute task called *Map the field sites*. Set its deadline to tomorrow and schedule it for the day after tomorrow at 14:00. Save, open **Find a better time**, review the earlier opening and confirm. Select that date in Calendar to see the block. The old date was after the deadline, so the receipt explains why undo is unavailable.

Run `node --test tests/replan.test.js` and, with the local server running, `python3 tests/replan_browser.py`. To capture synthetic desktop and phone screenshots, set `REPLAN_SHOTS` to an existing directory outside the repository.

### Tasks

Open **Todo** and choose **Add task** (Alt+N). Enter a title, select an active PARA element and check the suggested calendar slot. Two example blocks reserve class and volleyball time on first use. The initial suggestion looks for 30 free minutes today or tomorrow. Change the duration (5–180 whole minutes), date or start as needed. Only submitting the form creates a task and block. Escape cancels. Quick entry runs locally.

Select a title to edit or reschedule. Changing duration keeps the chosen start. If the time is unavailable, choose another or apply the offered opening before saving. Archived links can stay on existing tasks. New assignments require an active element. Complete or reopen with the checkbox. Both actions keep the slot reserved and leave the goal and focus journal intact.

**Deadline** and **Priority** are optional in Add task, the shared Todo and Calendar editor and guided review. A deadline is a local calendar date (YYYY-MM-DD). Priority can be low, medium or high. Clear the date or select None to remove a value. Both fields stay absent on legacy and untouched tasks. Due today lasts through the entire local day. Past due appears only on unfinished tasks after that day. Scheduling later than the deadline shows an advisory and still allows saving a valid slot.

The Overdue group means scheduled before the current local day. Earlier slots today stay in Today. Upcoming covers later days. Done starts collapsed in the unfiltered list. Search titles and PARA (Alt+Shift+F), filter by element or status and sort within groups by time, duration, title, deadline or priority. Deadline first puts missing dates last. Priority first keeps scheduled dates chronological and orders each date from high to none, then by deadline and start time. Status counts follow search and element filters. The result total includes collapsed matches. The header tracks the entire day. Reset restores the default view.

### Guided capture

Expand **Guided capture** on Tasks. Choose a mode, enter “Draft my portfolio intro 25 min” and select Propose.

- **AI** sends the capture to OpenAI through Sophia. The browser sends the current active PARA IDs, names and groups with the capture. The server validates these fields and sends them as untrusted JSON data with an ID-only selection enum. It rejects duplicate IDs, extra fields and invalid groups. Up to 100 active elements are supported for AI, with names of 1–80 characters and IDs of 1–80 ASCII letters, digits, underscores or hyphens. An invalid or oversized catalog falls back to manual entry. Only the local server receives the browser's wall time and occupied intervals for today and tomorrow. Sophia adds no task titles, notes, goals, focus history, deadlines or calendar data to the model request.
- **Manual** starts with your capture as the editable action. Choose a PARA element and minutes, then adjust the suggested time if needed.
- **Offline demo** matches the longest active element name in the capture, then tries keyword rules for unchanged defaults and finally the first active element. It defaults to 30 minutes. It makes no AI calls.

Review the fields and click **Validate** once. Change the start in **Calendar**, check the task in **Tasks** under Todo and reload. The checked task keeps its calendar block. The number of projects stays the same.

## PARA workspace

Choose **New element** in PARA, enter a name (1–80 characters after trimming), and select Projects, Areas or Resources. **Manage** lets you rename, move or archive an element. Enter saves and Escape cancels. Search by element name or turn on **With tasks** to narrow the cards. Group counts follow the filter. Expand a completion count to see linked actions, including archived history, and open their scheduled day in Calendar. **Restore** returns an archived element to its last active group. Elements cannot be deleted.

Elements stay in `sophia.v1.elements`. New planners and older records without a catalog start with the original five entries. An empty catalog stays empty. Archiving sets the existing archive flag and preserves the ID and group. Existing tasks remain readable, reschedulable and completable. Goal and block links stay intact. Legacy “Past work” has no recorded active group, so it remains read-only in Archives. Unknown groups are preserved and appear only when flagged archived. Missing references display “Unknown element” in Todo.

Capture review and onboarding offer active elements only. Both AI and offline suggestions use current custom elements, including renames and group changes. An empty catalog skips the request and prompts you to create or restore an element. Sophia reloads browser storage before and after a proposal and checks the active catalog again at confirmation. Unknown IDs and stale proposals fall back to manual entry with the raw capture intact.

### Notebooks

Open the note count on any element to see recent notes, or search PARA by title, body or element name and open a result directly. **With tasks** limits results to elements with linked tasks. On a phone, use **← Notes** to return to the list. Search within the notebook once it has multiple notes.

Choose **New note** or **Edit**. Both title and body require nonblank text. The toolbar inserts plain-text formatting. Start lines with `# ` for a heading or `- ` for a bullet, and surround text with `**bold**` or `==highlight==`. Preview interprets these simple, non-nested markers. HTML stays text. Ctrl/Cmd+B marks selected text and Ctrl/Cmd+S saves. Save keeps spaces and line breaks as entered in the browser fields. Cancel, Escape and in-app navigation ask before discarding changes. Reload and tab close request the browser’s native warning, which browsers may suppress. Drafts are in memory until saved.

The first save adds a `notes` array to `sophia.v1`. Each record has an independent ID, stable `elementId`, title, body and creation/update times in epoch milliseconds. Notes move with renamed and reclassified elements. Archived notebooks are readable and searchable. Restore the element to write or delete again. Legacy archives without an active group remain read-only. Confirming **Delete** permanently removes only that note. Saving notes stays local. The optional plan request below can share one selected note and the active catalog.

Writes reload the planner and compare the original note before applying changes. A stale save leaves the draft available to copy. Local storage has no atomic cross-tab transaction, so avoid simultaneous writes from multiple tabs.

### Plan from note · US-16

Open a saved note in any active notebook, including custom elements, and choose **Plan from note**. Check the exact title, body and expandable active PARA catalog before choosing a mode.

- **Generate with OpenAI** makes one request through the local server using the configuration above. It sends only that title (up to 250 characters), body (up to 6,000) and active IDs, names and groups (capture catalog limits apply). No note ID, other notes, goal, tasks or calendar leave the browser in this request. Note and catalog text are untrusted data. The server requests strict structured output with storage disabled. A missing configuration, timeout or invalid reply requires a manual retry or another mode.
- **Offline preview — rules, not live AI** makes no request. It looks for English verb-led lines and list items, uses the source element and estimates 30 minutes unless a minute count is present. Both modes use the same bounds and checks, including active destinations and exact supporting excerpts. Shorten oversized notes yourself or use Todo. No actions found? Add an explicit action line to the note or create a task manually.

Review up to five suggestions. An excerpt helps check meaning but cannot guarantee the model understood it. The browser proposes distinct free times today or tomorrow. **Find free time** checks saved blocks for the edited duration. Other drafts do not reserve time. Edit the scheduled date, start, minutes, destination, title, optional priority and independent deadline. Reject discards one suggestion. Close discards remaining drafts. Only **Approve** writes one task and block together, after checking the latest source, active destination and calendar. Copy edits before reopening a stale note. No automatic filing or bulk changes.

Approved tasks retain `sourceNoteId`, `sourceRevision` and `sourceAction` (the normalized original suggestion) locally, even if the note is later deleted. Repeating the same suggestion for that revision is suppressed across reloads while the task exists. Rephrased actions and newer revisions can produce new suggestions. The cross-tab limitation above applies. Live generation remains unverified. Run `python3 tests/collaborative_browser.py` against the unconfigured local server for the 1280 and 375 pixel checks, or run the full suite below.

## Home snapshot

The full calendar preview prioritizes an incomplete block in progress (start inclusive, end exclusive), then the earliest future incomplete block across all days. Ongoing work is labeled “In progress”. Today shows local start time alone. Other days include the local date. Finished time slots are skipped even when unchecked. Equal starts use ascending task ID in JavaScript string order, independent of storage order. The snapshot refreshes on changes, minute boundaries and return to the tab.

## Contract and persistence

Both providers use `propose({raw, state, now})` with an ISO timestamp. A draft contains a known stable `elementId`, an editable `action`, whole-minute `duration` from 5 to 180 and a `slot` with local date and start minute or null. AI capture and action lengths are capped at 250 characters. The server makes one attempt with an eight-second deadline and no retries. The browser allows ten seconds for the entire request.

The model cannot choose a slot. The server scans from the next minute within 08:00–20:00 local time, then tomorrow. The browser checks the result independently. Manual entry keeps your original capture when AI is unconfigured, a proposal fails or no slot fits. With no proposed duration, Sophia reports no opening only if even five minutes cannot fit. Choose an element and enter minutes to recalculate availability. If no opening appears, choose a free date and start time before validating. Manual dates can include past times.

Proposing saves nothing. Validate reloads the latest localStorage state and checks the element ID, duration and availability before saving a linked task and block together. Rescheduling checks overlaps. Completed tasks keep their blocks. Progress is derived from tasks. Use one browser tab because localStorage has no transactional cross-tab locking. Clearing site data removes the planner.

## Focus

**Today’s focus review** in Review lists sessions by local end date, newest first. It shows current task titles, outcomes, actual elapsed time and local end times. Totals include all three outcomes and exclude active focus. This read-only view refreshes on finish, each minute and when the page becomes visible.

**This week’s focus review** expands in Review to show Monday through Sunday, including empty days. Each day and the week show completed, deferred and abandoned counts plus actual focus time to the second. Sessions count on their local end date. The view refreshes with today’s review and stores nothing.

Choose **Start focus session** on Home or **Focus** beside a pending task in Todo. Return to Home to see elapsed and planned time. Reloading keeps the start time. When the planned time ends, the timer shows the overrun until you choose an outcome. **Completed — mark task done** also checks off the task. **Deferred** and **Abandoned** leave the plan unchanged. All three keep scheduled blocks intact.

The local `sophia.v1` record gains `focus.active` and an append-only `focus.sessions` journal. Missing focus data defaults to idle. Invalid sessions and duplicate IDs are filtered in memory until the next save. Time comes from the device clock and negative elapsed time counts as zero. Use one tab at a time.

## No-key tests

Run `sh tests/check.sh` from the repository root with port 8080 free for all Node and Chromium suites, including Calendar and Tasks (`python3 tests/calendar_browser.py` and `python3 tests/tasks_browser.py` also check 768 and 1024 pixels), notebooks at 375, 768 and 1280 pixels (`python3 tests/notes_browser.py`), PARA management (`python3 tests/para_browser.py`), navigation and focus (`python3 tests/focus_browser.py`, `python3 tests/review_browser.py`, `python3 tests/weekly_browser.py`) at 1280 and 375 pixels. The script starts its own unconfigured server. The connected planning suite (`python3 tests/planning_browser.py`) starts a separate mock provider and checks 375, 768, 1024 and 1280 pixels. Set `SOPHIA_SHOTS` to an existing directory outside the repository to save synthetic desktop and mobile captures.

Run `node --test` for US-1 regression and mocked HTTP tests. For browser tests install Python 3, Playwright for `python3` and system Chromium at `/usr/bin/chromium`.

1. Run `python3 tests/provider_browser.py` for a self-contained mock server and Chromium checks at 1280 and 375 pixels.
2. With both variables unset, run `node start.js` and then `python3 tests/browser.py` in another terminal. This exercises the original browser flow through the no-key fallback. Use an unconfigured server to avoid paid requests.
3. With the same unconfigured server running, run `python3 tests/snapshot_browser.py` for desktop and mobile snapshot checks, including legacy migration, a changed catalog across reloads, an empty zone and local scheduling in New York.

### First visit (US-5)

For a demo, open Home in a fresh browser profile so your existing planner stays intact.
The example tasks are part of normal planner initialization. Enter a primary goal and
choose **Save goal only**, or add a first action within the cycle. Adjust the suggested opening if needed. Confirm saves the goal
and one scheduled task locally in a single write. No proposal service is contacted.
The target date is 84 local calendar days from confirmation. Check the task in Todo
to mark it done in the plan while keeping the goal.

You can navigate freely. Reload discards an unfinished draft. Skip for now saves only
the dismissal and leaves a Set your 12-week goal link on Home. Existing planners
without an onboarding status see the form only if they have no goal.

### Home field guide (US-17)

Choose **Start guide** on Home for seven short, optional lessons. Pick a 12-week outcome, make a weekly commitment, organize PARA, capture an idea, highlight and plan from a note, protect focus time and review the week. Each lesson opens a real planner surface. In Notes, try **Bold** for context and **Highlight** for an action on separate selections. **Plan from note → Preview offline** lets you review and edit suggestions before approving individual tasks and blocks.

The guide adds a local `sophia.v1.guide` record only on opt-in. The selected lesson survives navigation, reload and **Pause guide**. Resume anytime. A single suggestion follows local calendar days 1–7 starting on opt-in, with no reminder if that lesson is already done. Browse in any order. Only **Mark lesson done** changes the count, and you can undo it. There are no notifications or scores. Skipping goal setup is independent of pausing the guide. The guide itself never contacts a provider. The usual proposal modes still apply when you choose to submit a capture or generate a plan.

**Save guide to PARA** previews the destination. Confirm to create the **Sophia guide** Resource and seven editable notes once in this browser. Normal notebook and archive rules apply. Edits, deletions and archiving are respected. Saving cannot be repeated to recreate missing notes.

**Edit goal → Confirm update** saves the wording, life area and selected links. Home calculates the cycle week and days left from the original 84-day deadline in local calendar days. There is no estimate of work completed. Legacy goals without an end date have no countdown. **Plan next action** opens Todo and **Review week** opens the weekly Focus summary in Review. Weekly commitments are ordinary tasks you choose yourself.

## US-18 · File a saved note

Open a saved note in an active PARA notebook and choose **File note**. Offline rules rank other active notebooks by shared words and English PARA cues. Weak matches are labeled. Try **Another suggestion** or choose a destination yourself. With no alternatives, create or restore a notebook first.

**Ask AI** uses the server configuration above. Each request sends OpenAI only the selected title and full body (250 and 6,000 characters maximum) and candidate IDs, groups and names (up to 100). **Ask AI again** excludes earlier suggestions from that round. The server and browser validate the returned ID and reason. Model judgments can be wrong. Offline and manual choices remain available if generation fails.

Only **Confirm move** changes the note. Reject or close to discard the proposal. **Undo move** is available until the receipt closes, provided the note is unchanged and both notebooks are still available. Moves increment a separate filing revision so linked actions keep their original content revision. Tasks, blocks and focus history stay put. Existing local storage cross-tab limitations apply.

Run the full suite with an unconfigured server as described above. Set `FILING_SHOTS=1` for synthetic screenshots under `/tmp`. Provider tests use mocks. Live generation remains unverified.
