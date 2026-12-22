import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planShards } from '../tools/smoke_shards.mjs';
import { SECTIONS } from '../tools/headless_check.mjs';

const TIMES = JSON.parse(readFileSync(new URL('../tools/smoke_times.json', import.meta.url), 'utf8')).sections;
const names = SECTIONS.map((s) => s.name);
const closure = (name) => {
  const by = new Map(SECTIONS.map((s, i) => [s.name, { s, i }]));
  const out = new Set();
  const add = (n) => {
    if (out.has(n)) return;
    out.add(n);
    const { s, i } = by.get(n);
    for (const m of s.needs ?? names.slice(0, i)) add(m);
  };
  add(name);
  return out;
};

test('smoke shards (plan 75, 75.9): every section exactly once, each with all it needs in its shard, in SECTIONS order', () => {
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const shards = planShards(SECTIONS, TIMES, n);
    const flat = shards.flat();
    assert.deepEqual([...flat].sort(), [...names].sort(), `n=${n}: each section once`);
    for (const shard of shards) {
      assert.ok(shard.length > 0, `n=${n}: no empty shard`);
      assert.deepEqual(shard, names.filter((x) => shard.includes(x)), `n=${n}: SECTIONS order`);
      for (const s of shard) for (const need of closure(s)) assert.ok(shard.includes(need), `n=${n}: ${s} has ${need} in its shard`);
    }
  }
});

test('smoke shards: n = 1 is today\'s order, and a plan is the same each time', () => {
  assert.deepEqual(planShards(SECTIONS, TIMES, 1), [names]);
  assert.deepEqual(planShards(SECTIONS, TIMES, 4), planShards(SECTIONS, TIMES, 4));
});

test('smoke shards: balanced within 25% on the committed times (the largest group sets the floor)', () => {
  const t = (s) => TIMES[s] ?? 0;
  const total = names.reduce((a, s) => a + t(s), 0);
  for (const n of [2, 3, 4]) {
    const shards = planShards(SECTIONS, TIMES, n);
    const loads = shards.map((sh) => sh.reduce((a, s) => a + t(s), 0));
    const big = Math.max(...planShards(SECTIONS, TIMES, names.length).map((sh) => sh.reduce((a, s) => a + t(s), 0)));
    assert.ok(Math.max(...loads) <= 1.25 * Math.max(total / n, big), `n=${n}: loads ${loads.map(Math.round).join(', ')}`);
  }
});

test('smoke shards: a section missing from the times weighs the median; n is held between 1 and the number of groups', () => {
  const secs = [{ name: 'a', needs: [] }, { name: 'b', needs: [] }, { name: 'c', needs: ['a'] }];
  assert.deepEqual(planShards(secs, { a: 10, c: 10 }, 2), [['a', 'c'], ['b']]);
  assert.deepEqual(planShards(secs, { a: 1, b: 1, c: 1 }, 9), [['a', 'c'], ['b']]);
  assert.deepEqual(planShards(secs, {}, 0), [['a', 'b', 'c']]);
});
