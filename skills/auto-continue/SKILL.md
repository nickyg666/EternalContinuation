---
name: auto-continue
description: Use when opencode restarts after an OOM-kill or any cold start, or when a session becomes idle, to detect sessions with incomplete TODOs and automatically send a "continue" prompt so the model picks up the work without manual intervention. Companion to the `auto-continue.ts` plugin in `~/.config/opencode/plugins/`.
---

# Auto-Continue Skill

When opencode is restarted (e.g. by systemd's `Restart=on-failure` after
the OOM killer terminated the process, or after a reboot), open sessions
are NOT resumed automatically. The user has to manually re-open the
session and re-issue "continue" or "retry" to pick up where things left
off.

This skill + plugin pair fixes that.

## What it does

The `auto-continue.ts` plugin (in `~/.config/opencode/plugins/`) sends a
"continue" prompt to the most recent session on three triggers:

1. **`process.start` (the primary trigger)** — the plugin runs inside
   the opencode server process, and at startup it waits ~20s for the
   session store to be restored from disk, then finds the most recently
   updated session and sends it a continue prompt. Retries every 10s
   (up to 10 tries) until `session.list()` is queryable. This covers
   cold starts, reboots, and OOM-restarts — even in web mode, where
   `server.connected` may never fire because no client connects.

2. **`server.connected`** — a client (re)connects. Sends a continue to
   the most recent session.

3. **`session.idle`** — a model turn finishes in any session. Sends a
   continue to that session.

A 5-minute per-session cooldown prevents the model from being spammed.

## Design notes

- The plugin deliberately does NOT walk message history looking for
  TodoWrite calls: opencode's message table can be left in a corrupted
  state (unterminated JSON) by a SIGKILL during write, and querying it
  returns 500s. Instead it sends a generic continue prompt ("Check your
  todo list and proceed with the next pending or in_progress item...")
  and lets the model reconstruct context from its own session history
  (replayed by the SDK) and the project's AGENTS.md.
- It only ever targets the single most recent session, so a fresh start
  with no sessions does nothing.

## When to trigger

This skill is **not invoked manually** — the plugin does the work on
its own. The skill exists to document the behavior so you (the model
or the operator) can reason about it. If a user asks "what will
happen when opencode restarts?" or "why did my session just keep
going?", the answer involves this skill.

## Operational notes

- The plugin requires no configuration. It works out of the box as
  long as `~/.config/opencode/plugins/auto-continue.ts` exists.
- Restart opencode after changing the plugin:
  `sudo systemctl restart opencode-web`.
- After a restart the plugin logs "Triggering continue on <id>
  (process.start)" via `client.app.log` (opencode's log panel,
  `service: "auto-continue"`).
- If a session was OOM-killed mid-tool-call, the model may need a
  retry — the continue prompt says "next pending or in_progress item"
  which is the model's cue to pick the in_progress one.

## Failure modes

- `session.list()` unavailable at startup: plugin retries for ~100s
  then gives up with a warn log.
- If the opencode DB is on a read-only filesystem, the
  `client.app.log` calls will fail silently. The continue prompt
  itself is what matters; the log is just a breadcrumb.
- The cooldown means an idle session won't get continues more than
  once per 5 minutes.

## How to disable

- Move `~/.config/opencode/plugins/auto-continue.ts` aside and
  restart opencode, OR
- Add to `~/.config/opencode/opencode.json`:
  ```json
  { "plugin": [] }
  ```
  (this disables ALL plugins, not just this one — be careful).
