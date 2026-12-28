import { describe, expect, test } from 'claude-code/testing'

import { KINDS, ended, isLoad, isTest, kindOf, met, waits, endless, slept } from './load'
import type { Kind, Ran } from './load'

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

describe('kinds that have ended', () => {
  test('the ones seen last are kept', () => {
    let k: Kind[] = []
    for (let i = 0; i < 50; i++) k = met(k, i, 10, T + i)
    expect(k.length).toBe(KINDS)
    expect(k.some(x => x[0] === 49)).toBe(true)
    expect(k.some(x => x[0] === 0)).toBe(false)
  })
  test('what 0.2.0 learned of a kind stays as it was, and only the minute moves', () => {
    const old: Kind[] = [[1, 61.5, 9, 0.11, T - 500], [2, 600, 9, 0, T - 400]]
    expect(met(old, 1, 900, T)).toEqual([[2, 600, 9, 0, T - 400], [1, 61.5, 9, 0.11, T]])
    expect(met(old, 3, 7.26, T).at(-1)).toEqual([3, 7.3, 1, 0, T])
  })
  test('the record of 0.2.0 is read with its half hours, whatever they hold', () => {
    for (const log of [[], [[T, 3, 0.9, 5]], undefined]) expect(isLoad({ k: [[1, 61.5, 9, 0.11, T]], log })).toBe(true)
    for (const x of [undefined, null, 5, [], { log: [] }, { k: [[1, 2]], log: [] }]) expect(isLoad(x)).toBe(false)
  })
})

describe('waits', () => {
  const done = (ago: number, min: number, test = false): Ran => ({ t: T - ago, s: min * 60, kind: 1, test, who: '' })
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
  expect(kindOf('bash a/build.sh x')).toBe(kindOf('setsid nohup bash b/build.sh > log &'))
})

test('reads which task a notification speaks of', () => {
  expect(ended('<task-notification>\n<task-id>b1x-2</task-id>\n<status>completed</status>')).toEqual({ id: 'b1x-2', ok: true })
  expect(ended('<task-id>b1</task-id><status>failed</status>')).toEqual({ id: 'b1', ok: false })
  expect(ended('hello')).toBe(undefined)
})

test('the record of commands stays under 2 KB', () => {
  let k: Kind[] = []
  for (let i = 0; i < 40; i++) k = met(k, 4_000_000_000 + i, 1234.56, T)
  expect(JSON.stringify({ k, log: [] }).length).toBeLessThan(2 * 1024)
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

test('make check, mvn verify and a test behind the flags of a runner are tests', () => {
  for (const x of ['make check', 'mvn verify', 'pnpm -r test', 'make -j4 check', 'make -j 4 check', 'make -C build check', 'make clean check', 'mvn -q verify', './mvnw -B -pl core verify', 'npm --silent test', 'npm --prefix ui run test', 'yarn --cwd web test', 'pnpm --filter web test', 'bun --silent run test']) {
    expect([x, isTest(x)]).toEqual([x, true])
  }
  for (const x of ['make checkout', 'npm run latest', 'echo make check', 'make -C check', 'pnpm --filter test build', 'git checkout check']) {
    expect([x, isTest(x)]).toEqual([x, false])
  }
})

test('the seconds a line of sleeps was told to last', () => {
  for (const [x, s] of [['sleep 300', 300], ['sleep 5m', 300], ['sleep 1h', 3600], ['sleep 1m 30s', 90], ['nohup sleep 90 &', 90], ['sleep 120 && echo done', 120], ['sleep 100 && cat log', 100], ['sleep 2; npm test', 0], ['echo sleep 300', 0], ['npm test', 0]] as const) {
    expect([x, slept(x)]).toEqual([x, s])
  }
})

test('in the background a sleep of a minute or more is waited for, as in front', () => {
  const away = (told: number) => [{ t: T - 4, kind: 0, test: false, bg: true, who: '', told }]
  expect(waits([], away(60), [], T)).toBe('long')
  expect(waits([], away(59), [], T)).toBe(null)
})

test('a script named as a test of watching is no watcher', () => {
  for (const x of ['./watch-test.sh', 'bash watch-test.sh', 'node watch.test.js', 'bash test_watch.sh']) expect([x, endless(x)]).toEqual([x, false])
  for (const x of ['jest --watch', 'npm run watch', 'tsc -w', 'npm run watch:test', 'bash watch.sh']) expect([x, endless(x)]).toEqual([x, true])
})

test('three angle brackets are no here-document', () => {
  for (const x of ['grep a <<< abc\npytest', 'cat <<<"$x"\npytest', 'read a <<< $x\npytest', 'grep a <<<abc && pytest']) expect([x, isTest(x)]).toEqual([x, true])
  for (const x of ['cat <<EOF\npytest\nEOF', "cat <<'EOF'\npytest\nEOF", 'cat <<-EOF\n\tpytest\n\tEOF']) expect([x, isTest(x)]).toEqual([x, false])
})
