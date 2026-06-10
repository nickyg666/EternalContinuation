/**
 * auto-continue plugin for opencode
 *
 * Sends a "continue" prompt to the most recent session whenever:
 *   - the server (re)connects (e.g. systemd Restart=on-failure after
 *     an OOM kill)
 *   - a session goes idle (the model finished a turn)
 *
 * We intentionally do NOT inspect message history to find todos:
 * opencode's message table can be left in a corrupted state
 * (unterminated JSON) by a SIGKILL during write, and querying it
 * returns 500s.  Instead, we just send a generic continue prompt
 * and let the model reconstruct context from its own session
 * history (which the SDK replays on first message) and from the
 * project's agents.md.
 *
 * Per-session cooldown prevents spam.
 */

import type { Plugin } from "@opencode-ai/plugin"

const CONTINUE_PROMPT =
  "Continue.  Check your todo list and proceed with the next " +
  "pending or in_progress item.  If you have no todos, look at " +
  "what you were doing most recently in this session and pick up " +
  "from there.  If truly nothing to do, say so in one sentence."

const CONTINUE_COOLDOWN_MS = 5 * 60 * 1000  // 5 minutes per session

type OpencodeClient = {
  session: {
    list: () => Promise<{ data?: unknown[] }>
    prompt: (args: {
      path: { id: string }
      body: { parts: Array<{ type: string; text?: string }> }
    }) => Promise<unknown>
  }
  app: {
    log: (args: { body: { service: string; level: string; message: string } }) => Promise<unknown>
  }
}

async function log(c: OpencodeClient, level: string, message: string) {
  try {
    await c.app.log({ body: { service: "auto-continue", level, message } })
  } catch {
    /* best-effort */
  }
}

async function mostRecentSession(c: OpencodeClient): Promise<string | null> {
  try {
    const resp = await c.session.list()
    const all = Array.isArray(resp.data) ? resp.data : []
    if (all.length === 0) return null
    const sorted = all.slice().sort((a, b) => {
      const ta = (a as { updatedAt?: number }).updatedAt ?? 0
      const tb = (b as { updatedAt?: number }).updatedAt ?? 0
      return tb - ta
    })
    return ((sorted[0] as { id?: string })?.id) ?? null
  } catch (err) {
    await log(c, "warn", `session.list failed: ${err}`)
    return null
  }
}

async function sendContinue(c: OpencodeClient, sessionId: string) {
  try {
    await c.session.prompt({
      path: { id: sessionId },
      body: { parts: [{ type: "text", text: CONTINUE_PROMPT }] },
    })
    await log(c, "info", `Sent continue to ${sessionId}`)
  } catch (err) {
    await log(c, "warn", `sendContinue failed for ${sessionId}: ${err}`)
  }
}

const AutoContinuePlugin: Plugin = async ({ client }) => {
  const c = client as unknown as OpencodeClient
  const lastSentAt = new Map<string, number>()

  async function maybeSend(sessionId: string, reason: string) {
    const now = Date.now()
    const last = lastSentAt.get(sessionId) ?? 0
    if (now - last < CONTINUE_COOLDOWN_MS) return
    lastSentAt.set(sessionId, now)
    await log(c, "info", `Triggering continue on ${sessionId} (${reason})`)
    await sendContinue(c, sessionId)
  }

  return {
    event: async ({ event }) => {
      const t = (event as { type?: string }).type
      if (t === "server.connected") {
        const id = await mostRecentSession(c)
        if (id) await maybeSend(id, "server.connected")
        return
      }
      if (t === "session.idle") {
        const props = (event as { properties?: { sessionID?: string } }).properties
        const id = props?.sessionID
        if (id) await maybeSend(id, "session.idle")
      }
    },
  }
}

export default AutoContinuePlugin
