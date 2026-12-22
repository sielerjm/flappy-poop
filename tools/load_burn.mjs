#!/usr/bin/env node
/**
 * load_burn.mjs: keep n CPU cores busy, to test the smoke on a loaded machine (plan 75).
 *
 * Usage:  node tools/load_burn.mjs <n> [--max=30m]
 * Starts n worker threads that spin until the process gets SIGINT or SIGTERM, or --max passes
 * (s, m or h; default 30m, so a forgotten burn ends by itself). Prints one line when it starts
 * and one when it stops. Exit 0 either way.
 */
import { Worker } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const UNIT = { s: 1000, m: 60 * 1000, h: 3600 * 1000 };

export function parseBurnArgs(argv) {
  let workers = null;
  let maxMs = 30 * UNIT.m;
  for (const arg of argv) {
    if (arg.startsWith('--max=')) {
      const m = /^(\d+(?:\.\d+)?)([smh])$/.exec(arg.slice('--max='.length));
      if (!m) throw new Error('--max: a number and s, m or h, such as --max=30m');
      maxMs = Math.round(Number(m[1]) * UNIT[m[2]]);
    } else if (/^\d+$/.test(arg) && Number(arg) > 0) workers = Number(arg);
    else throw new Error(`load_burn: a worker count of at least 1 is needed, not ${arg}`);
  }
  if (!workers) throw new Error('load_burn: give a worker count of at least 1, such as 8');
  return { workers, maxMs };
}

const SPIN = 'let x = 0; for (;;) { x = (x * 1103515245 + 12345) % 2147483648; }';

function main() {
  let args;
  try {
    args = parseBurnArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
  const started = Date.now();
  const pool = Array.from({ length: args.workers }, () => new Worker(SPIN, { eval: true }));
  console.log(`load_burn: burning ${args.workers} workers (max ${Math.round(args.maxMs / 1000)} s)`);
  let done = false;
  const stop = (why) => {
    if (done) return;
    done = true;
    Promise.all(pool.map((w) => w.terminate())).then(() => {
      console.log(`load_burn: stopped after ${Math.round((Date.now() - started) / 1000)} s (${why})`);
      process.exit(0);
    });
  };
  setTimeout(() => stop('max'), args.maxMs).unref();
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));
  // keep the event loop alive until stop: the workers alone would, but terminate() must be able to end it
  setInterval(() => {}, 60 * 1000);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
