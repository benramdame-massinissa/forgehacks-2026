#!/bin/sh
set -eu
node --test
python3 tests/provider_browser.py
env -i PATH="$PATH" node start.js > /dev/null &
server=$!
trap 'kill "$server" 2>/dev/null || true' EXIT
sleep 1
kill -0 "$server"
python3 tests/browser.py
python3 tests/snapshot_browser.py
python3 tests/navigation_browser.py
python3 tests/onboarding_browser.py
python3 tests/week_browser.py
python3 tests/smoke_browser.py
python3 tests/focus_browser.py
python3 tests/review_browser.py
python3 tests/weekly_browser.py
python3 tests/para_browser.py
python3 tests/notes_browser.py
python3 tests/tasks_browser.py
python3 tests/calendar_browser.py
python3 tests/planning_browser.py
python3 tests/collaborative_browser.py
python3 tests/guide_browser.py
python3 tests/filing_browser.py
python3 tests/jury_browser.py
python3 tests/replan_browser.py
python3 tests/demo_browser.py
python3 tests/student_demo_browser.py
python3 tests/day_browser.py
python3 tests/adjust_browser.py
python3 tests/repeat_browser.py
python3 tests/backup_browser.py
python3 tests/search_browser.py
python3 tests/tags_browser.py
python3 tests/subtasks_browser.py
python3 tests/reminders_browser.py
python3 tests/milestones_browser.py
python3 tests/reminder_multitab_browser.py
python3 tests/goals_browser.py
python3 tests/goal_plan_browser.py
python3 tests/rituals_browser.py
