import { describe, expect, test } from 'claude-code/testing'

import { cast, scene } from './ducks'
import type { Flock, Kind, State } from './ducks'
import { fit, picture } from './room'

const KINDS: Kind[] = ['haiku', 'sonnet', 'opus', 'fable']
const STATES: State[] = ['arrived', 'working', 'waiting', 'done', 'failed']
const one = (k: Kind, s: State): Flock[] => [{ state: 'work', agents: [{ k, s }] }]
const many = (sessions: number, agents: number): Flock[] => Array.from({ length: sessions }, (_, i) => ({
  state: 'work' as const,
  agents: Array.from({ length: Math.floor(agents / sessions) + (i < agents % sessions ? 1 : 0) }, () => ({ k: 'opus' as const, s: 'working' as const })),
}))
const first = (svg: string) => svg.split('<g class="f1">')[0]!.split('<g class="f0">')[1]!
const drawn = (svg: string) => ({
  sessions: (first(svg).match(/class="d session /g) ?? []).length,
  agents: (first(svg).match(/class="d agent /g) ?? []).length,
  plus: Number(/class="plus(\d+)"/.exec(first(svg))?.[1] ?? 0),
})

test('every age in every state has a picture of its own, in the line and in the room', () => {
  for (const room of [false, true]) {
    const all = KINDS.flatMap(k => STATES.map(s => {
      const svg = scene(one(k, s), { room })
      expect(svg).toContain(`class="d agent ${k} ${s}"`)
      // The class apart, the drawings themselves differ.
      return svg.replace(/class="d [^"]*"/g, '')
    }))
    expect(new Set(all).size).toBe(20)
  }
})

test('a session works, sleeps or is unseen, each drawn its own way', () => {
  for (const room of [false, true]) {
    const all = (['work', 'sleep', 'unseen'] as const).map(state => scene([{ state, agents: [] }], { room }).replace(/class="d [^"]*"/g, ''))
    expect(new Set(all).size).toBe(3)
    expect(all[2]).toContain('opacity=')
  }
})

describe('the ducks and «+N» are the sessions and the agents, whatever their number', () => {
  for (const sessions of [1, 3, 9]) {
    for (const agents of [0, 1, 7, 20]) {
      test(`${sessions} sessions, ${agents} agents`, () => {
        for (const [room, max] of [[false, 6], [true, 12]] as const) {
          const flock = many(sessions, agents)
          const svg = scene(flock, { room })
          const is = drawn(svg)
          expect(is.sessions).toBe(Math.min(max, sessions))
          expect(is.sessions + is.agents + is.plus).toBe(sessions + agents)
          expect(is.sessions + is.agents).toBe(Math.min(max, sessions + agents))
          expect(svg.length).toBeLessThan(131_072)
        }
      })
    }
  }
})

test('the places left go to the sessions in turn, one agent each', () => {
  const of = (n: number) => ({ state: 'work' as const, agents: many(1, n)[0]!.agents })
  expect(cast([of(5), of(5), of(5)], 8)).toEqual({ heads: 3, take: [2, 2, 1], hidden: 10 })
  expect(cast([of(0), of(1), of(9)], 6)).toEqual({ heads: 3, take: [0, 1, 2], hidden: 7 })
})

test('the agents are made as many as were counted, though a mark changed since', () => {
  const size = (total: number) => {
    const flock = many(3, 6)
    fit(flock, total)
    return flock.map(q => q.agents.length)
  }
  expect(size(6)).toEqual([2, 2, 2])
  expect(size(3)).toEqual([2, 1, 0])
  expect(size(8)).toEqual([4, 2, 2])
})

test('18 px by default in the line, 20 in the room; motion rests when less is asked for', () => {
  const svg = scene(one('opus', 'working'))
  expect(svg).toContain('height="18"')
  expect(scene(one('opus', 'working'), { room: true })).toContain('height="20"')
  expect(svg).toContain('@media(prefers-reduced-motion:reduce){.f0,.f1{animation:none}}')
  // The first frame is the one that stays.
  expect(svg).toContain('.f1{visibility:hidden;')
})

test('the room has no empty rows over the tallest duck and its mark', () => {
  const tops = (['haiku', 'sonnet', 'opus', 'fable'] as const).flatMap(k => (['working', 'waiting', 'failed', 'done', 'arrived'] as const).map(s =>
    Math.min(...[...scene(one(k, s), { room: true }).matchAll(/M-?[\d.]+ (-?[\d.]+)/gi)].map(x => Number(x[1])))))
  expect(Math.min(...tops)).toBe(0)
})

test('with no theme told the colour is one that reads on both', () => {
  const flock = one('opus', 'working')
  expect(scene(flock)).toContain('color="#848D97"')
  expect(scene(flock, { theme: 'dark' })).toContain('color="#F0F6FC"')
  expect(scene(flock, { theme: 'light' })).toContain('color="#1F2328"')
})

describe('a drawing that cannot be had leaves the text alone', () => {
  const flock = one('opus', 'working')
  test('it throws', () => {
    expect(picture(flock, false, 18, Infinity, 0, () => { throw new Error('no') })).toBe(null)
  })
  test('it is longer than an Svg takes', () => {
    expect(picture(flock, false, 18, Infinity, 0, () => `<svg width="1" height="18">${' '.repeat(131_072)}</svg>`)).toBe(null)
  })
  test('it gets lower to fit the width, and goes when too low', () => {
    const wide = picture(many(1, 7), true, 20)!
    const fit = picture(many(1, 7), true, 20, wide.width / 1.5, 10)!
    expect(fit.width).toBeLessThan(wide.width / 1.5 + 1)
    expect(fit.height).toBeLessThan(20)
    expect(picture(many(1, 7), true, 20, wide.width / 4, 10)).toBe(null)
  })
})
