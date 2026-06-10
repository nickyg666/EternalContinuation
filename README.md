# EternalContinuation

**Auto-continue for opencode** — a plugin and skill pair that, when
opencode is restarted (e.g. by `systemd Restart=on-failure` after the
OOM killer terminates the process), automatically sends a `continue`
prompt to the most recent session so the model picks up the work
without manual intervention.

Also sends a `continue` whenever a session goes idle, if the model
left incomplete work, so long-running investigations don't stall on
a half-finished todo list.

## What's in here

- `plugins/auto-continue.ts` — the opencode plugin. Drop into
  `~/.config/opencode/plugins/auto-continue.ts` (or
  `.opencode/plugins/auto-continue.ts` for project-local) and
  restart opencode. No config required.

- `skills/auto-continue/SKILL.md` — the opencode skill. Drop into
  `~/.config/opencode/skills/auto-continue/SKILL.md`. Documents
  the behavior so the model and operators can reason about it.

## How it works

1. On `server.connected` (fires on every opencode cold start,
   including the post-OOM-kill restart), the plugin lists recent
   sessions and sends a continue prompt to the most recently
   updated one.
2. On `session.idle` (the model finished a turn), the plugin sends
   another continue to that session, so a session that was
   mid-investigation doesn't stall.
3. A 5-minute per-session cooldown prevents the plugin from
   spamming the same session repeatedly.

The continue prompt asks the model to consult its own session
history (replayed by the SDK on first message) and the project's
`agents.md` to pick up where it left off.

## Why not inspect todo state directly?

opencode's `message` table can be left in a corrupted state
(unterminated JSON) by a `SIGKILL` during write, and querying it
returns 500s. The plugin intentionally avoids that path. It just
trusts the model to reconstruct context from its own history.

## Install

```sh
# Plugin
cp plugins/auto-continue.ts ~/.config/opencode/plugins/

# Skill
mkdir -p ~/.config/opencode/skills/auto-continue
cp skills/auto-continue/SKILL.md ~/.config/opencode/skills/auto-continue/

# Restart opencode
sudo systemctl restart opencodeweb   # or: opencode web
```

The plugin depends on `@opencode-ai/plugin` for the `Plugin` type.
If you don't already have it in `~/.config/opencode/package.json`,
add:

```json
{
  "dependencies": {
    "@opencode-ai/plugin": "^1.16.2"
  }
}
```

opencode runs `bun install` at startup, so the dependency will be
picked up automatically.

## Disable

- Move the plugin file aside and restart opencode, OR
- Edit `~/.config/opencode/opencode.json` and remove
  `auto-continue.ts` from the `plugin` array (if explicitly listed).

## Tested with

- opencode 1.16.2 (June 2026)
- @opencode-ai/plugin 1.16.2
- bun-managed dependency install

## License

MIT. See `LICENSE`.
