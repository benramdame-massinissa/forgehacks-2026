# Sophia · Daily planner

## Run locally

Use Node 22.18+ and run `node start.js` from the repository root. Open http://127.0.0.1:8080. This single process serves the page and `POST /api/propose` on loopback. No npm dependencies or credentials are required for manual entry or the offline demo.

For AI proposals, provide **both** server environment variables before starting Node.

- `OPENAI_API_KEY` holds a private API key.
- `OPENAI_MODEL` selects a [Responses API model supporting Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs).

Alternatively, copy `.env.example` to a private local `.env`, fill in the two empty values and run `node --env-file=.env start.js`. Keep credentials out of the browser and version control. AI requests can incur charges. **US-2 verification — live path not tested.** All automated provider calls used mocks or missing configuration.

## Try it

Two example blocks reserve class and volleyball time on first use. Choose a mode, enter “Draft my portfolio intro 25 min” and select Propose.

- **AI** sends the capture to OpenAI through Sophia. The server supplies the fixed PARA choices. Only the local server receives the browser's wall time and occupied intervals for today and tomorrow. Task titles, notes and calendar data stay out of the model request.
- **Manual** starts with your capture as the editable action. Choose a PARA element and minutes, then adjust the suggested time if needed.
- **Offline demo** uses local keyword rules and defaults to 30 minutes. It makes no AI calls.

Review the fields and click **Validate** once. Change the start in Day calendar, check the task in Todo and reload. Personal project shows completed tasks over all linked tasks.

## PARA snapshot

The read-only cards count elements in the existing fixed catalog (one project, two areas, one resource and one archive). Only tasks and blocks are persisted in this version. Adding a task changes its zone’s completed / linked total while the element count stays the same. A zone without tasks shows “No linked tasks” and no progress bar.

Next action prioritizes an incomplete block in progress (start inclusive, end exclusive), then the earliest future incomplete block across all days. Finished time slots are skipped even when unchecked. Equal starts use ascending task ID in JavaScript string order, independent of storage order. The snapshot refreshes on changes, minute boundaries and return to the tab.

## Contract and persistence

Both providers use `propose({raw, state, now})` with an ISO timestamp. A draft contains a known stable `elementId`, an editable `action`, whole-minute `duration` from 5 to 180 and a `slot` with local date and start minute or null. AI capture and action lengths are capped at 250 characters. The server makes one attempt with an eight-second deadline and no retries. The browser allows ten seconds for the entire request.

The model cannot choose a slot. The server scans from the next minute within 08:00–20:00 local time, then tomorrow. The browser checks the result independently. Missing configuration, invalid output, timeouts, conflicting suggestions or no AI opening leave the raw capture visible in Manual entry. Changing duration recalculates availability. Manual dates can include past times.

Proposing saves nothing. Validate reloads the latest localStorage state and checks the element ID, duration and availability before saving a linked task and block together. Rescheduling checks overlaps. Completed tasks keep their blocks. Progress is derived from tasks. Use one browser tab because localStorage has no transactional cross-tab locking. Clearing site data removes the planner.

## No-key tests

Run `node --test` for US-1 regression and mocked HTTP tests. For browser tests install Python Playwright and system Chromium at /usr/bin/chromium.

1. Run `python tests/provider_browser.py` for a self-contained mock server and Chromium checks at 1280 and 375 pixels.
2. With both variables unset, run `node start.js` and then `python tests/browser.py` in another terminal. This exercises the original browser flow through the no-key fallback. Use an unconfigured server to avoid paid requests.
3. With the same unconfigured server running, run `python tests/snapshot_browser.py` for desktop and mobile snapshot checks, including a page-only empty archive fixture.
