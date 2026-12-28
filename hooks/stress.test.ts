// R30-15: stress tests of the arithmetic and the queue. The world they run in is stress.ts; every number is made up.
//
// The quick set runs with all the other tests. The full one: copy the plugin into a folder with `stress-full` in its
// name and run the tests there. A variable of the environment would be plainer, but does not reach the tests.
import { describe, test } from 'claude-code/testing'

import { register } from './register'
import { S } from './state'
import { Dice, HOUR, broken, commands, crowd, month, reloaded, week, windows } from './stress'
import type { Crowd, Outcome, Plugin, Told, Window, Work } from './stress'

declare const console: { log: (...x: unknown[]) => void }

const isFull = ((import.meta as unknown as { dir?: string }).dir ?? '').includes('stress-full')
/** The first seed of a run; the others are its multiples. */
const SEED = 7919
const LONG = { timeoutMs: 600_000 }

const plugin = { register, S } as unknown as Plugin
/** One copy of the plugin serves all worlds here, so its clock only goes on: each world begins 200 days after the last. */
let clock = Date.UTC(2030, 0, 7, 9)
const later = () => (clock += 200 * 24 * HOUR)

/** Fails with what is wrong and the seeds to see it again with. */
function need(isRight: boolean, wrong: string, seeds: readonly number[] | number): void {
  if (!isRight) throw new Error(`${wrong}; seed ${[seeds].flat().join(', ')}`)
}
const share = (all: readonly Window[], f: (x: Window) => boolean) => all.filter(f).length / all.length
const percent = (x: number) => `${(100 * x).toFixed(1)}%`

async function many(runs: number, work: Omit<Work, 'seed'>): Promise<{ all: Window[]; seeds: number[]; outs: Outcome[] }> {
  const seeds = Array.from({ length: runs }, (_, i) => (i + 1) * SEED)
  const outs: Outcome[] = []
  for (const seed of seeds) outs.push(await windows(plugin, { ...work, seed, start: later() }))
  return { all: outs.flatMap(x => x.windows), seeds, outs }
}
/** What the windows came to, said in the full set. */
function say(name: string, { all, outs }: { all: Window[]; outs: Outcome[] }): void {
  if (!isFull) return
  const ends = all.map(x => x.used).sort((a, b) => a - b)
  const at = (x: number) => ends[Math.min(ends.length - 1, Math.floor(ends.length * x))]!.toFixed(1)
  console.log(`${name}: ${all.length} windows, ${all.filter(x => x.full !== null).length} reached 100 %; ended at ${at(0.05)} / ${at(0.5)} / ${at(0.95)} (5, 50, 95 %); ` +
    `longest wait of a task ${Math.max(...outs.flatMap(x => x.waits)).toFixed(0)} min`)
}
/** No task runs twice, none is lost, and the ceiling holds. */
function whole(x: Pick<Told, 'twice' | 'lost' | 'errors'> & { over: string[] | number }, seed: number): void {
  need(x.twice.length === 0, `ran twice: ${x.twice.join(', ')}`, seed)
  need(x.lost.length === 0, `lost: ${x.lost.join(', ')}`, seed)
  need(x.errors.length === 0, `a hook failed: ${x.errors[0]}`, seed)
  const over = typeof x.over === 'number' ? x.over : x.over.length
  need(over === 0, `${over} agents beyond the ceiling${typeof x.over === 'number' ? '' : `, first: ${x.over[0]}`}`, seed)
}

describe('stress', () => {
  test('a world leaves nothing to the next: the same seed gives the same after others', LONG, async () => {
    const one = async () => JSON.stringify(await crowd([plugin], { seed: 3 * SEED, top: 5, hours: 2, others: 5, start: later() }))
    const first = await one()
    // Cut off in the midst of the most: a slow engine, sessions asleep, calls that fail.
    await crowd([plugin], { seed: SEED, top: 5, hours: 1, others: 5, sleepers: true, slow: 700, start: later() })
    for (const name of ['agent.limits', 'agent.list', 'store.get']) await broken(plugin, SEED, later(), name, 'throw', 0, 1, 17)
    const again = await one()
    need(again === first, `not the same: ${first} and ${again}`, 3 * SEED)
  })

  describe('1 and 2: noisy windows', () => {
    const cases: [string, Omit<Work, 'seed' | 'count'>, [number, number], number, number, number][] = [
      // name, world, band, least share in it, most share full, runs of ten windows in the full set
      // The thresholds are the plan's, for 600 windows. The kit ends a file after ten minutes, so the full set has 40 or 50:
      // of 48 such samples for 92 four lay under 75 %, of 2400 windows 83 % were in the band. A red share here is to be
      // judged by 600 windows outside the kit.
      ['goal 50, ceiling 5, numbers 5 min old', { target: 50, top: 5, lag: 5 }, [43, 53], 0.9, 0, 5],
      ['goal 50, ceiling 5, numbers 10 min old', { target: 50, top: 5, lag: 10 }, [43, 53], 0.7, 0, 4],
      ['goal 92, ceiling 7, numbers 5 min old', { target: 92, top: 7, lag: 5 }, [85, 95], 0.75, 0.01, 5],
    ]
    for (const [name, work, [low, high], least, full, runs] of cases) {
      // One window says nothing of a share: in the quick set each is held to the limits the plan has for a single one,
      // 38 to 58 for a goal of 50 (section 1), and by the same measure for 92.
      if (!isFull) {
        if (work.lag === 5) test(`${name}: one window`, LONG, async () => {
          const ran = await many(1, { ...work, count: 1, skip: 1 })
          const far = ran.all.filter(x => x.used < low - 5 || x.used > high + 5 || x.full !== null)
          need(far.length === 0, `ended at ${far.map(x => x.used.toFixed(1)).join(' ')}, not in ${low - 5} to ${high + 5}`, ran.seeds)
          whole(ran.outs[0]!, SEED)
        })
        continue
      }
      test(name, LONG, async () => {
        const ran = await many(runs, { ...work, count: 10, skip: 3 })
        say(name, ran)
        const inside = share(ran.all, x => x.used >= low && x.used <= high)
        need(inside >= least, `${percent(inside)} of windows ended in ${low} to ${high}, not ${percent(least)}: ${ran.all.map(x => x.used.toFixed(0)).join(' ')}`, ran.seeds)
        const gone = share(ran.all, x => x.full !== null)
        need(gone <= full, `${percent(gone)} of windows reached 100 %, not ${percent(full)}`, ran.seeds)
        ran.outs.forEach((x, i) => whole(x, ran.seeds[i]!))
      })
    }
  })

  describe('3: the ceiling, whatever the sessions do', () => {
    const seen = async (work: Omit<Crowd, 'seed'>, runs = 1) => {
      for (let i = 1; i <= (isFull ? 4 * runs : runs); i++) {
        const x = await crowd([plugin], { top: 5, ...work, seed: i * SEED, start: later() })
        whole(x, i * SEED)
        // Events or no events, a place is taken within two minutes (R30-11). The neighbours wait for places too.
        need(x.stood <= 2, `a task waited ${x.stood.toFixed(1)} min beside a free place`, i * SEED)
      }
    }
    test('200 agents in one message', LONG, () => seen({ hours: isFull ? 7 : 1, first: 200, keep: 0 }))
    test('19 other sessions on the same store', LONG, () => seen({ hours: isFull ? 6 : 1, others: 19 }))
    // The mark of a session asleep is old, its agents are still at work (М3-С1).
    test('19 other sessions, some asleep for 4 to 30 minutes with agents at work', LONG, () => seen({ hours: isFull ? 6 : 1, others: 19, sleepers: true }))
    test('agents woken by a letter and agents of agents are not held but counted (А-2.8)', LONG, () => seen({ hours: isFull ? 6 : 1, others: 5, past: 0.03 }))
    for (const peers of ['right', 'silent', 'late', 'foreign'] as const) {
      test(`half the ends of agents never told, ListAgents ${peers}`, LONG, () => seen({ hours: isFull ? 6 : 1, others: 5, deaf: 0.5, peers }))
    }
  })

  // Every call of the engine the plugin makes, so a new one must be added here.
  const NAMES = ['agent.call', 'agent.limits', 'agent.list', 'clock.now', 'command.register', 'fs.read', 'prompt.submit', 'session.append', 'session.info',
    'session.model', 'session.usage', 'session.version', 'state.get', 'state.set', 'store.delete', 'store.get', 'store.keys', 'store.set', 'tool.call',
    'ui.status', 'ui.toast']

  describe('4: failures', () => {
    for (const [often, odds] of [['each time', 1], ['every other time', 0.5]] as const) {
      if (!isFull && odds < 1) continue
      test(`each call of the engine throws ${often}: the agent of Claude's goes or waits, the queue moves within 5 minutes`, LONG, async () => {
        for (const name of NAMES) for (const from of [0, 3]) for (let i = 1; i <= (isFull ? 3 : 1); i++) {
          const x = await broken(plugin, i * SEED, later(), name, 'throw', from, odds, isFull ? 180 : 17)
          const at = `${name} from minute ${from}`
          // These two are asked once a load, by the first world of this file.
          const isOnce = name === 'session.info' || name === 'session.version'
          need(x.met > 0 || from > 0 || odds < 1 || isOnce, `${at}: never called, so nothing was tried`, i * SEED)
          need(x.passed, `${at}: the call was not answered`, i * SEED)
          need(x.moved <= 5, `${at}: the queue moved after ${x.moved.toFixed(1)} min`, i * SEED)
          // The words of t4 and t5 to Claude are the next test.
          const lost = x.lost.filter(id => id !== 't4' && id !== 't5')
          need(lost.length === 0, `${at}: lost ${lost.join(', ')}`, i * SEED)
          // The person sees that a command of theirs failed.
          const failed = x.errors.filter(q => !q.startsWith('command.run'))
          need(failed.length === 0, `${at}: a hook failed: ${failed[0]}`, i * SEED)
          need(x.starts <= 1, `${at}: a task ran ${x.starts} times`, i * SEED)
        }
      })
    }
    // Found by these tests, red on 3a60da2 and on the merge 0d896d2: a word that fails once is not said again (command.ts, `drop`;
    // auto.ts, `ask` and `start`).
    test('a task taken off the queue or refused is named to Claude, though the word fails at first', LONG, async () => {
      const wrong: string[] = []
      for (const name of ['session.append', 'prompt.submit', 'state.set']) for (const odds of [1, 0.5]) for (let i = 1; i <= (isFull ? 3 : 1); i++) {
        const x = await broken(plugin, i * SEED, later(), name, 'throw', 3, odds, 90)
        for (const id of x.lost) wrong.push(`${id} ${id === 't5' ? 'dropped' : 'refused'}, ${name} failing ${odds === 1 ? 'each' : 'every other'} time, seed ${i * SEED}`)
      }
      need(wrong.length === 0, `never named to Claude: ${wrong.join('; ')}`, SEED)
    })
    // Found by these tests, red on 3a60da2 and on the merge 0d896d2: `keep` in pump() of auto.ts is not reached, or fails unseen, so
    // the queue kept for a reload still holds what has begun.
    test('a reload after a failure starts nothing a second time', LONG, async () => {
      const wrong: string[] = []
      for (const name of ['agent.list', 'clock.now', 'state.get', 'state.set', 'store.get', 'store.set', 'store.keys']) {
        const { twice, leaks } = await reloaded(plugin, SEED, later(), name)
        if (twice.length > 0) wrong.push(`${name}: ${twice.join(', ')}`)
        if (leaks.length > 0) wrong.push(`${name}: a prompt in the store under ${leaks.join(', ')}`)
      }
      need(wrong.length === 0, `ran twice, or a prompt on disk, after a call failed for 30 minutes and the plugin was reloaded: ${wrong.join('; ')}`, SEED)
    })
  })

  describe('5: letters before the limit', () => {
    test('nine agents past the queue: a letter 25 minutes before the end', LONG, async () => {
      const ran = await many(isFull ? 6 : 1, { target: 92, top: 5, lag: 5, share: 0.5, outside: 9, count: isFull ? 7 : 1, skip: isFull ? 2 : 1 })
      say('nine agents past the queue', ran)
      const ends = ran.all.filter(x => x.full !== null)
      const early = share(ends, x => x.save !== null && x.full! - x.save >= 25)
      need(ends.length > 0 && early >= 0.9, `${percent(early)} of the windows that filled had a letter 25 min before`, ran.seeds)
    })
    // With nine nearly every window fills, and no letter can be a false one.
    if (isFull) test('six agents past the queue: few letters in windows that did not fill', LONG, async () => {
      const ran = await many(3, { target: 92, top: 5, lag: 5, share: 0.5, outside: 6, count: 7, skip: 2 })
      say('six agents past the queue', ran)
      const written = ran.all.filter(x => x.save !== null || x.stop !== null)
      const wrong = share(written, x => x.used < 95)
      need(written.length > 0 && wrong <= 0.05, `${percent(wrong)} of the windows with a letter ended under 95 %`, ran.seeds)
    })
  })

  describe('6: long runs', () => {
    test('the week goes to its stop and begins anew', LONG, async () => {
      for (const [i, left] of (isFull ? [30, 72, 120] : [8]).entries()) {
        const seed = (i + 1) * SEED
        const x = await week(plugin, seed, later(), left, isFull ? 85 : 95)
        need(x.reached < left, 'the week never came to its stop', seed)
        need(x.spentStarts === 0, `${x.spentStarts} agents began at the weekly stop`, seed)
        need(x.letters === 1, `${x.letters} letters to save the week's work`, seed)
        need(x.after > 0, 'nothing began after the weekly reset', seed)
        whole(x, seed)
      }
    })
    test('a month of windows: the store stays small and a look short', LONG, async () => {
      const x = await month(plugin, SEED, later(), isFull ? 144 : 1)
      if (isFull) console.log(`a month: ${x.windows.length} windows, ${x.bytes} bytes, ${x.look.toFixed(1)} ms for the looks of a minute`)
      need(x.bytes <= 64 * 1024, `${x.bytes} bytes in the store`, SEED)
      need(x.look <= 50, `the looks of one minute took ${x.look.toFixed(1)} ms`, SEED)
      need(x.twice.length + x.lost.length === 0, `ran twice ${x.twice.join()}, lost ${x.lost.join()}`, SEED)
    })
  })

  test('commands in the midst of a queue: every task runs once or is named to Claude', LONG, async () => {
    const words = ['pause 30', 'pause', 'run', 'run 2', 'drop 1', 'drop 3', 'manual', 'log', 'auto']
    let met = 0
    for (let i = 1; i <= (isFull ? 24 : 2); i++) {
      const seed = i * SEED
      const dice = new Dice(seed)
      // Every word, each time in another order. `forget` silences the session for good: in one run of two, somewhere.
      const typed = words.map(word => [dice.next(), word] as const).sort((a, b) => a[0] - b[0]).map(q => q[1])
      if (i % 2 === 0) typed.splice(Math.floor(dice.next() * 10), 0, 'forget')
      const x = await commands(plugin, seed, later(), typed)
      met += x.met
      need(x.waits === 0, `${x.waits} still wait after 8 hours: ${x.typed.join('; ')}`, seed)
      need(x.twice.length === 0, `ran twice ${x.twice.join(', ')}: ${x.typed.join('; ')}`, seed)
      need(x.lost.length === 0, `lost ${x.lost.join(', ')}: ${x.typed.join('; ')}`, seed)
      need(x.errors.length === 0, `a hook failed: ${x.errors[0]}`, seed)
    }
    need(met >= 4, `run and drop met a task only ${met} times`, SEED)
  })

  // Last: what never answers leaves the queue of this copy waiting for good.
  test('each call of the engine never answers: a new agent of Claude\'s goes or waits within a minute', LONG, async () => {
    const stuck: string[] = []
    for (const name of NAMES) for (const from of [0, 3]) {
      const x = await broken(plugin, SEED, later(), name, 'hang', from, 1, 17)
      if (!x.passed) stuck.push(`${name} from minute ${from}`)
      need(x.starts <= 1, `${name}: a task ran ${x.starts} times`, SEED)
    }
    need(stuck.length === 0, `a call of Agent was not answered: ${stuck.join('; ')}`, SEED)
  })
})
