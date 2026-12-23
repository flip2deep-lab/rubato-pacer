import { describe, expect, test } from 'claude-code/testing'

import { KINDS, against, ended, isLoad, kindOf, note, strained, stuck, sum, teach } from './load'
import type { Kind, Mark, Ran } from './load'

const T = 30_000_000

describe('kindOf', () => {
  test('knows a program with its subcommand, whatever the path, the arguments and what comes before', () => {
    const one = kindOf('npm test')
    expect(one).toBe(kindOf('cd /a/b && FOO=1 nice /usr/bin/npm test -- --x=1 | tail -5'))
    expect(one === kindOf('npm install')).toBe(false)
    expect(kindOf('make -j8')).toBe(kindOf('make /some/path'))
  })
  test('says nothing of a wait or of nothing', () => {
    expect(kindOf('sleep 30')).toBe(undefined)
    expect(kindOf('cd /x')).toBe(undefined)
    expect(kindOf('')).toBe(undefined)
  })
})

describe('teach', () => {
  test('comes to the median and stays near it when a few run long', () => {
    let k: Kind[] = []
    for (let i = 0; i < 60; i++) k = teach(k, 1, i % 5 === 0 ? 200 : 18 + (i % 4), T + i)
    expect(k[0]![1] > 17 && k[0]![1] < 24).toBe(true)
    expect(against(k, 1, 40) > 1.6).toBe(true)
  })
  test('leaves out what it hardly knows and waits with a ceiling', () => {
    let k: Kind[] = []
    for (let i = 0; i < 4; i++) k = teach(k, 1, 20 + i, T)
    expect(against(k, 1, 90)).toBe(0)
    for (let i = 0; i < 20; i++) k = teach(k, 2, 60, T)
    expect(against(k, 2, 180)).toBe(0)
  })
  test('keeps the kinds seen last', () => {
    let k: Kind[] = []
    for (let i = 0; i < 50; i++) k = teach(k, i, 10, T + i)
    expect(k.length).toBe(KINDS)
    expect(k.some(x => x[0] === 49)).toBe(true)
    expect(k.some(x => x[0] === 0)).toBe(false)
  })
})

describe('sum', () => {
  const ran = (t: number, s: number, kind: number, x: number, agent = true): Ran => ({ t: T + t, s, kind, x, agent })
  test('takes the middle of the last five and the share agents stood', () => {
    const all = [ran(-40, 900, 1, 9), ran(-20, 600, 1, 1), ran(-10, 600, 2, 3), ran(-5, 300, 1, 2), ran(0, 300, 2, 4, false)]
    // 10 + 10 + 5 minutes of one agent's thirty.
    expect(sum(all, T, 0.5)).toEqual({ slow: 3, stand: 0.83, of: 4 })
    expect(strained(sum(all, T, 0.5))).toBe(true)
    expect(strained(sum(all, T, 2))).toBe(false)
  })
  test('counts only the part of a long command that lies within the half hour', () => {
    const all = [ran(-29, 3600, 1, 2), ran(-1, 6, 2, 2), ran(0, 6, 1, 2)]
    expect(sum(all, T, 0.5)!.stand).toBe(0.04)
  })
  test('is silent on one kind and on two commands; without agents nobody stands', () => {
    expect(sum([ran(-3, 60, 1, 3), ran(-2, 60, 1, 3), ran(-1, 60, 1, 3)], T, 1)).toBe(undefined)
    expect(sum([ran(-3, 60, 1, 3), ran(-2, 60, 2, 3)], T, 1)).toBe(undefined)
    expect(sum([ran(-3, 60, 1, 3), ran(-2, 60, 2, 3), ran(-1, 60, 1, 3)], T, 0)).toEqual({ slow: 3, stand: 0, of: 3 })
  })
})

test('one mark for a half hour, whoever adds to it', () => {
  const at = Math.floor(T / 30) * 30
  let log = note([], at + 3, { slow: 2, stand: 1, of: 3 })
  log = note(log, at + 20, { slow: 4, stand: 0, of: 1 })
  expect(log).toEqual([[at, 2.5, 0.75, 4]])
  expect(note(log, at + 31, { slow: 1, stand: 0, of: 5 }).length).toBe(2)
})

test('a command away for twice its usual time counts before it ends', () => {
  const kinds: Kind[] = [[1, 600, 9, 0, T], [2, 600, 9, 0, T]]
  const away = [{ t: T - 25, kind: 1, agent: true }, { t: T - 15, kind: 2, agent: true }, { t: T - 90, kind: 3, agent: true }]
  expect(stuck(away, kinds, T).map(x => [x.kind, x.x])).toEqual([[1, 2.5]])
})

test('reads which task a notification speaks of', () => {
  expect(ended('<task-notification>\n<task-id>b1x-2</task-id>\n<status>completed</status>')).toEqual({ id: 'b1x-2', ok: true })
  expect(ended('<task-id>b1</task-id><status>failed</status>')).toEqual({ id: 'b1', ok: false })
  expect(ended('hello')).toBe(undefined)
})

test('the record of commands stays under 14 KB', () => {
  let k: Kind[] = []
  for (let i = 0; i < 40; i++) k = teach(k, 4_000_000_000 + i, 1234.56, T)
  let log: Mark[] = []
  for (let i = 0; i < 700; i++) log = note(log, T + i * 30, { slow: 12.34, stand: 0.67, of: 25 })
  expect(isLoad({ k, log })).toBe(true)
  expect(JSON.stringify({ k, log }).length).toBeLessThan(14 * 1024)
})
