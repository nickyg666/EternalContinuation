---
name: auto-continue
description: Use when opencode restarts after an OOM-kill or any cold start, or when a session becomes idle, to detect sessions with incomplete TODOs and automatically send a "continue" prompt so the model picks up the work without manual intervention. Companion to the `auto-continue.ts` plugin in `~/.config/opencode/plugins/`.
---

# Auto-Continue Skill

When opencode is restarted (e.g. by systemd's `Restart=on-failure` after
the OOM killer terminated the process), open sessions are NOT resumed
automatically. The user has to manually re-open the session and re-issue
"continue" or "retry" to pick up where things left off.

This skill + plugin pair fixes that.

## What it does

The `auto-continue.ts` plugin (in `~/.config/opencode/plugins/`) hooks
two opencode events:

1. **`server.connected`** — fires on every cold start, including the
   post-OOM-kill restart. The plugin:
   - Lists the most recent 25 sessions via `client.session.list()`.
   - For each, walks the message history (in reverse) looking for the
     most recent `TodoWrite` tool call.
   - If that TodoWrite has any items with status `pending` or
     `in_progress`, the plugin sends a continue prompt to the session:
     `"Continue from where you left off. Look at your existing todo
     list and proceed with the next pending or in_progress item..."`

2. **`session.idle`** — fires whenever a model turn finishes. The
   plugin re-checks the most recent TodoWrite; if anything is still
   pending, it sends another continue prompt. A 10-minute per-session
   cooldown prevents the model from being spammed.

## When to trigger

This skill is **not invoked manually** — the plugin does the work on
its own. The skill exists to document the behavior so you (the model
or the operator) can reason about it. If a user asks "what will
happen when opencode restarts?" or "why did my session just keep
going?", the answer involves this skill.

## Operational notes

- The plugin requires no configuration. It works out of the box as
  long as `~/.config/opencode/plugins/auto-continue.ts` exists.
- Restart opencode after installing: `sudo systemctl restart opencodeweb`.
- The plugin is conservative: it only sends a continue if a TodoWrite
  with incomplete items actually exists. It does NOT auto-start work
  on sessions that never had a todo list.
- If a session was OOM-killed mid-tool-call, the model may need a
  retry — the continue prompt says "next pending or in_progress item"
  which is the model's cue to pick the in_progress one.
- The plugin logs every action via `client.app.log` (visible in
  opencode's log panel). Look for `service: "auto-continue"`.

## Failure modes

- If the TodoWrite tool call is too old (>thousands of messages back),
  walking the history is slow. The plugin caps at 25 sessions, so
  total cost is bounded.
- If the opencode DB is on a read-only filesystem, the
  `client.app.log` calls will fail silently. The continue prompt
  itself is what matters; the log is just a breadcrumb.
- If the user has explicitly cleared their todos and the session is
  idle, the plugin does nothing. It does not nag the user with empty
  continues.

## How to disable

- Move `~/.config/opencode/plugins/auto-continue.ts` aside and
  restart opencode, OR
- Add to `~/.config/opencode/opencode.json`:
  ```json
  { "plugin": [] }
  ```
  (this disables ALL plugins, not just this one — be careful).
