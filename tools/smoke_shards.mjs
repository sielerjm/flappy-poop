/*
 * The smoke's shard planner (plan 75, 75.9). planShards splits the smoke's sections into n shards
 * that can run at once, each in its own Chrome: a section and everything it needs stay together
 * (a section that omits `needs` needs every section before it), groups are packed longest first
 * onto the lightest shard, and each shard keeps the SECTIONS order. The weights are seconds from
 * tools/smoke_times.json; a section missing there weighs the median. Same input, same plan.
 */

/** Groups of sections joined by `needs`, in SECTIONS order (each group listed by first member). */
export function needsGroups(sections) {
  const names = sections.map((s) => s.name);
  const parent = new Map(names.map((n) => [n, n]));
  const find = (n) => {
    while (parent.get(n) !== n) n = parent.get(n);
    return n;
  };
  const join = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    // the earlier section stays the root, so groups list in SECTIONS order
    if (names.indexOf(ra) < names.indexOf(rb)) parent.set(rb, ra);
    else parent.set(ra, rb);
  };
  sections.forEach((s, i) => {
    for (const need of s.needs ?? names.slice(0, i)) join(s.name, need);
  });
  const groups = new Map();
  for (const n of names) {
    const r = find(n);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r).push(n);
  }
  return [...groups.values()];
}

/** Split sections into at most n shards (at least 1, at most the number of groups). */
export function planShards(sections, times, n) {
  const names = sections.map((s) => s.name);
  const known = names.map((s) => times[s]).filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  const median = known.length ? known[Math.floor((known.length - 1) / 2)] : 1;
  const weight = (s) => (Number.isFinite(times[s]) ? times[s] : median);
  const groups = needsGroups(sections).map((g, i) => ({ g, i, w: g.reduce((a, s) => a + weight(s), 0) }));
  const count = Math.max(1, Math.min(Math.floor(n) || 1, groups.length));
  const shards = Array.from({ length: count }, () => ({ load: 0, members: [] }));
  for (const { g } of [...groups].sort((a, b) => b.w - a.w || a.i - b.i)) {
    let best = 0;
    for (let k = 1; k < count; k += 1) if (shards[k].load < shards[best].load) best = k;
    shards[best].members.push(...g);
    shards[best].load += g.reduce((a, s) => a + weight(s), 0);
  }
  return shards
    .map((sh) => names.filter((x) => sh.members.includes(x)))
    .filter((sh) => sh.length)
    .sort((a, b) => names.indexOf(a[0]) - names.indexOf(b[0]));
}
