// What Rubaduck listens to. The work is done elsewhere: state, look, auto, screen, command.
import type { Register } from 'claude-code'

import { codeOf } from './about'
import { kindOfSpawn } from './aux'
import { began, hold, leave, resumed, seat } from './auto'
import { answer } from './command'
import { measured, minute, poke } from './look'
import { plain } from './queue'
import { footer, perch } from './room'
import { above, pane } from './screen'
import { TARGET } from './shape'
import { S, back, between, flows, isCount, minutes, restore, setMe, timed, unmark } from './state'
import { load } from './store'
import { words } from './words'

export const register: Register = (on, options) => {
  S.set = {
    target: between(options.target, 50, 99, TARGET),
    agents: Math.round(between(options.agents, 0, 64, 5)),
    week: between(options.week, 50, 100, 98),
  }
  S.w = words(options.language)

  on('session.start', async ($, e, next) => {
    S.headless = !e.isInteractive
    await restore($)
    await resumed($).catch(() => undefined)
    await $.command.register({ name: 'rubaduck', description: S.w.about, argumentHint: '[auto|manual|log|plan|pause|run|drop|report|share|chart|room|forget]', immediate: true })
    // Each minute: the mark is renewed and the others' are read.
    $.clock.every(60_000, () => {
      void minute($)
    })
    poke($)
    const lost = await load($, 'lost', isCount)
    if (lost !== undefined) {
      await $.store.delete('lost')
      $.ui.toast(S.w.lost(lost))
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.end', async ($, e, next) => {
    await leave($, e.reason, e.resume?.id ?? e.sessionId)
    // After `/clear` the session goes on under a new id of its own: no `session.start` comes.
    await unmark($)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.measure', async ($, e, next) => {
    await measured($, e.rateLimits, e.changed.includes('rateLimits'))
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.state', ($, e, next) => {
    // A broken-off workflow agent never says it ended.
    if (e.status === 'idle') flows.clear()
    const now = e.status === 'waiting'
    if (now !== S.waiting) {
      S.waiting = now
      poke($)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      await resumed($).catch(() => undefined)
      await began($, e.text)
      await setMe($, x => ({ ...x, busy: true }))
      poke($)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      // The conversation is silent from this minute on.
      const ended = await minutes($)
      await setMe($, x => ({ ...x, busy: false, ended }))
    }
    else flows.delete(e.agentId)
    poke($)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('agent.spawn', async ($, e, next) => {
    const ran = await next(e)
    if (e.workflow !== undefined && ran.agentId !== undefined) flows.set(ran.agentId, codeOf(ran.model))
    poke($)
    if (!S.off && e.resume === undefined) S.kinds[kindOfSpawn(e)]! += 1
    // A resumed agent took no place: the one kept is for an agent still on its way.
    if (!S.off && e.workflow === undefined && e.resume === undefined) void seat($).catch(() => undefined)
    return ran
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'Agent' }, async ($, e, next) => {
    // Only the conversation's new background agents wait; a plugin's call passes.
    const own = e.agentId === undefined && next.origin.plugin === 'engine' && plain(e)
    const why = own ? await hold($, e).catch(() => false as const) : false
    if (typeof why === 'string') return { deny: why }
    try {
      return await next(e)
    } finally {
      // Started, refused or failed: the agent is no longer on its way.
      if (why) why()
    }
  }).catch(($, e, next) => next(e))

  // `classic.PostToolUse` never comes to a person's plugin. At `tool.run` the call is allowed: a permission question
  // is not in the time.
  // The types name no PowerShell tool; the app has one on Windows.
  on('tool.run', { tool: ['Bash', 'PowerShell' as 'Bash'] }, ($, e, next) => timed($, e, () => next(e))).catch(($, e, next) => next(e))

  // It is only read here, and passed on as it is.
  on('prompt.submit', { origin: { kind: 'task-notification' } }, async ($, e, next) => {
    if (await back($, e.text)) poke($)
    return next(e)
  }).catch(($, e, next) => next(e))

  // One that joins an agent's own conversation is heard only as a row of it.
  on('session.append', { origin: { kind: 'task-notification' } }, async ($, e, next) => {
    const text = e.message.content.map(x => (x.type === 'text' ? x.text : '')).join('\n')
    if (e.agentId !== undefined && (await back($, text))) poke($)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => above($, e, await next(e))).catch(($, e, next) => next(e))

  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => perch($, e, await next(e))).catch(($, e, next) => next(e))

  on('ui.render', { component: 'SessionMode' }, async ($, e, next) => footer($, e, await next(e))).catch(($, e, next) => next(e))

  on('command.run', { command: 'rubaduck' }, ($, e) => answer($, e.args))

  on('ui.render', { component: 'Pane', requestId: 'rubaduck-chart' }, ($, e) => pane($, e))
}
