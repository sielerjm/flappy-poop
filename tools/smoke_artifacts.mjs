/**
 * smoke_artifacts.mjs: the pure helpers behind a failed smoke section's evidence (plan 69).
 *
 * When a section fails, tools/headless_check.mjs saves two screenshots and a short text report into one
 * folder per run; tools/smoke_run.mjs prints that folder as the ARTIFACTS line. This file holds only the
 * parts that need no browser: folder and file names, the capped console buffer, the report text, the
 * pruning of old runs and a timeout wrapper. Node built-ins only.
 *
 * Created by Michael Sieler. Last updated: 2026-12-20.
 */
import { readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Every managed run folder in the temp folder starts with this; pruneRuns touches nothing else. */
export const ARTIFACT_PREFIX = 'flappy-smoke-artifacts-';
/** The console buffer keeps this many lines per run, then only counts what it dropped. */
export const CONSOLE_CAP = 2000;
/** A report is cut to this many lines, so a noisy page cannot make it huge. */
export const REPORT_MAX_LINES = 400;
/** What withTimeout returns when the time ran out first. */
export const TIMEOUT = Symbol('smoke-artifacts-timeout');

const safe = (s) => String(s).replace(/[^A-Za-z0-9_-]/g, '_');

/**
 * Where a run's artifacts go: the --artifacts flag, else FLAPPY_SMOKE_ARTIFACTS, else a folder of its own
 * in tmp named from the run id. Only that last, managed folder is ever pruned.
 */
export function artifactDir({ flag = null, env = '', tmp, runId } = {}) {
  if (flag) return { dir: flag, managed: false };
  if (env) return { dir: env, managed: false };
  return { dir: join(tmp, ARTIFACT_PREFIX + safe(runId)), managed: true };
}

/** The file name for a section's evidence; the section name is made safe so it cannot leave the folder. */
export function artifactName(section, kind) {
  const base = safe(section);
  if (kind === 'first') return `${base}-first.png`;
  if (kind === 'end') return `${base}-end.png`;
  if (kind === 'report') return `${base}-report.txt`;
  throw new Error(`artifactName: unknown kind ${kind} (first, end or report)`);
}

/** Lines in order up to the cap, then only a count; it never shifts, so a section's mark stays valid. */
export function consoleBuffer(cap = CONSOLE_CAP) {
  const buf = {
    cap,
    lines: [],
    dropped: 0,
    push(line) {
      if (buf.lines.length < cap) buf.lines.push(line);
      else buf.dropped += 1;
    },
  };
  return buf;
}

/** The lines added since `mark` (a lines.length taken when the section began). */
export function sectionSlice(buf, mark) {
  return buf.lines.slice(mark);
}

/** A Runtime.consoleAPICalled event as one line. */
export function consoleLine(section, params) {
  const text = (params.args || []).map((a) => String(a.value ?? a.description ?? a.type ?? '')).join(' ');
  return `[${section}] ${params.type}: ${text}`;
}

/** A Log.entryAdded entry as one line; null for the blocked live host (its refusals are expected noise). */
export function browserLine(section, entry) {
  if (String(entry.url || '').includes('supabase.co') || String(entry.text || '').includes('supabase.co')) return null;
  const url = entry.url ? ` ${entry.url}` : '';
  return `[${section}] browser ${entry.level} (${entry.source}): ${entry.text}${url}`;
}

/** The report text for one failed section, at most REPORT_MAX_LINES lines, ending in a newline. */
export function formatReport({ section, failed = [], threw = null, exceptions = [], consoleLines = [], state = null, notes = [] }) {
  const lines = [`section: ${section}`, `failed checks (${failed.length}):`];
  if (failed.length) lines.push(...failed.map((l) => `  ${l}`));
  else lines.push('  none');
  if (threw) lines.push(`threw: ${threw}`);
  lines.push(state && state.scenes ? `scenes: ${state.scenes.join(', ')}` : 'scenes: unknown');
  if (state && state.play != null) lines.push(`play state: ${state.play}`);
  lines.push(`page exceptions (${exceptions.length}):`, ...exceptions.map((l) => `  ${l}`));
  lines.push(`console (${consoleLines.length} lines):`, ...consoleLines.map((l) => `  ${l}`));
  if (notes.length) lines.push('notes:', ...notes.map((l) => `  ${l}`));
  if (lines.length > REPORT_MAX_LINES) {
    const keep = REPORT_MAX_LINES - 1;
    const k = lines.length - keep;
    lines.length = keep;
    lines.push(`… ${k} more lines cut`);
  }
  return `${lines.join('\n')}\n`;
}

/** Remove all but the `keep` newest managed run folders directly in tmp; returns the names removed. */
export function pruneRuns(tmp, keep = 5) {
  let names;
  try {
    names = readdirSync(tmp).filter((n) => n.startsWith(ARTIFACT_PREFIX));
  } catch {
    return [];
  }
  const runs = [];
  for (const name of names) {
    try {
      const st = statSync(join(tmp, name));
      if (st.isDirectory()) runs.push({ name, mtime: st.mtimeMs });
    } catch { /* gone or unreadable: skip */ }
  }
  runs.sort((a, b) => b.mtime - a.mtime);
  const removed = [];
  for (const { name } of runs.slice(keep)) {
    try {
      rmSync(join(tmp, name), { recursive: true, force: true });
      removed.push(name);
    } catch { /* skip this one */ }
  }
  return removed;
}

/** The promise's value, or TIMEOUT when `ms` pass first; a rejection propagates. */
export function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(TIMEOUT), ms);
    if (timer.unref) timer.unref();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
