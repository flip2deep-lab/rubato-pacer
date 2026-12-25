import { describe, expect, test } from 'claude-code/testing'

import { KINDS, against, ended, isLoad, isTest, kindOf, note, strained, stuck, sum, teach, waits, endless } from './load'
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
  const ran = (t: number, s: number, kind: number, x: number): Ran => ({ t: T + t, s, kind, x, test: false, who: '' })
  test('takes the middle of the last five and the share of time in commands, what overlaps once', () => {
    const all = [ran(-40, 900, 1, 9), ran(-20, 600, 1, 1), ran(-22, 300, 2, 3), ran(-5, 300, 1, 2), ran(0, 300, 2, 4)]
    // 10 + 5 + 5 + 5 minutes of thirty: one of them lies within the first.
    expect(sum(all, T)).toEqual({ slow: 3, stand: 0.67, of: 4 })
    expect(strained(sum(all, T))).toBe(true)
  })
  test('counts only the part of a long command that lies within the half hour', () => {
    const all = [ran(-29, 3600, 1, 2), ran(-1, 6, 2, 2), ran(0, 6, 1, 2)]
    expect(sum(all, T)!.stand).toBe(0.04)
  })
  test('is silent on one kind and on two commands', () => {
    expect(sum([ran(-3, 60, 1, 3), ran(-2, 60, 1, 3), ran(-1, 60, 1, 3)], T)).toBe(undefined)
    expect(sum([ran(-3, 60, 1, 3), ran(-2, 60, 2, 3)], T)).toBe(undefined)
  })
})

describe('waits', () => {
  const done = (ago: number, min: number, test = false): Ran => ({ t: T - ago, s: min * 60, kind: 1, x: 0, test, who: '' })
  const away = (ago: number, more: object = {}) => [{ t: T - ago, kind: 7, test: false, bg: false, who: '', ...more }]
  test('a command that has run a few minutes is waited for', () => {
    expect(waits([], away(3), [], T)).toBe('long')
    expect(waits([], away(2), [], T)).toBe(null)
    expect(waits([], away(3, { test: true }), [], T)).toBe('tests')
  })
  test('or half of the last half hour went in long ones, the last of them just now', () => {
    expect(waits([done(0, 15)], [], [], T)).toBe('long')
    expect(waits([done(0, 14)], [], [], T)).toBe(null)
    expect(waits([done(6, 20)], [], [], T)).toBe(null)
    expect(waits(Array.from({ length: 40 }, (_, i) => done(i / 2, 0.9)), [], [], T)).toBe(null)
  })
  test('tests when they are half of the waiting or more', () => {
    expect(waits([done(0, 10, true), done(10, 10)], [], [], T)).toBe('tests')
    expect(waits([done(0, 9, true), done(9, 11)], [], [], T)).toBe('long')
  })
  test('in the background only tests and kinds that have ended before: a server never ends', () => {
    expect(waits([], away(20, { bg: true }), [], T)).toBe(null)
    expect(waits([], away(20, { bg: true, test: true }), [], T)).toBe('tests')
    expect(waits([], away(20, { bg: true }), [[7, 60, 1, 0, T]], T)).toBe('long')
  })
})

test('a command is a test by its program, script or subcommand, not by its arguments', () => {
  for (const x of ['npm test', 'cd a && npm run test:unit -- x', 'python3 -m pytest -q', 'dotnet test App.sln', 'bash tools/remote-test.sh wt', 'setsid nohup bash a/run_tests.sh > log 2>&1 &', 'timeout 600 claude plugin test .', 'python3 -I tools/affected-tests.py x', 'make && make test', 'pytest.exe -q', 'python -m unittest', 'cat <<EOF > a && npm test\nbody\nEOF', 'cat > x <<EOF\nbody\nEOF\nnpm test', "cat <<'END' | tee a\nbody\nEND\nnpm test"]) {
    expect([x, isTest(x)]).toEqual([x, true])
  }
  for (const x of ['grep -n test a.ts', 'cat test.log', 'test -f a', 'npm install', 'ls tests/', 'git commit -m "add test"', 'bash latest.sh', 'ls test', 'grep -rn test src', 'git checkout test', 'cat > a <<EOF\nnpm test\nEOF']) {
    expect([x, isTest(x)]).toEqual([x, false])
  }
})

test('scripts of one shell are kinds of their own', () => {
  expect(kindOf('bash a/build.sh x') === kindOf('bash b/remote-test.sh x')).toBe(false)
  expect(kindOf('bash a/build.sh x')).toBe(kindOf('setsid nohup bash d/build.sh > log &'))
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
  const away = [25, 15, 90].map((ago, i) => ({ t: T - ago, kind: i + 1, test: false, bg: false, who: 'a' }))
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

test('servers and watchers are told apart from what ends', () => {
  for (const x of ['npm run dev', 'npm start', 'yarn watch', 'docker compose up', 'ng serve', 'python -m http.server 8000', 'tsc --watch', 'cd a && npm run dev:api', 'python manage.py runserver', 'tail -f log', 'npm run test:watch', 'jest --watch']) {
    expect([x, endless(x)]).toEqual([x, true])
  }
  for (const x of ['node server.test.js', 'bash start-tests.sh', 'python start_test.py', 'bash tools/remote-test.sh dev', 'cargo test server', 'docker compose up -d && npm test', 'npm run build', 'docker compose build', 'make test', 'rm -f a', 'grep watch a', 'git commit -m "start"', 'npx vite build']) {
    expect([x, endless(x)]).toEqual([x, false])
  }
  expect(kindOf('npm run build') === kindOf('npm run dev')).toBe(false)
})
