#!/usr/bin/env python3
"""Render the Flappy Poop roadmap and its open plans into one read-only HTML page.

The page is the "Flappy Poop: roadmap and open plans" artifact the owner pins and
reads in Claude. This script only writes the HTML; a Claude session publishes it
(ROADMAP-conventions.md, "Republish the plans page at every stop"):

    python3 tools/publish_plans.py        # writes "Claude outputs/plans/index.html" (ignored)
    # then, in the session: get_artifact(ARTIFACT_SLUG) for the live version, and
    # publish_files(slug=ARTIFACT_SLUG, base_version=<live>,
    #               files=[{as: "index.html", path: <abs path printed below>}])

Adapted 17 Dec 2026 from Age of Agents' tools/publish_plans.py. Flappy Poop's
roadmap has no Sequence table (one row per plan, a free-text Status), so each
row's state is read from the plan file's own step tables, with the row's Status
words as the fallback. Standard library only; run from the main checkout (the
plans folder is git-ignored and exists only there).
"""
from __future__ import annotations

import argparse
import html
import re
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

ARTIFACT_SLUG = "d9267f8f-f391-4b73-9c98-23ea6732f483"  # never create a second artifact
ARTIFACT_URL = "https://claude.ai/artifact/TpFVzzPSogXDXsdUrqgs14"
TITLE = "Flappy Poop: roadmap and open plans"
GITHUB = "https://github.com/sielerjm/flappy-poop"

REPO = Path(__file__).resolve().parent.parent
PLANS = REPO / ".claude" / "plans"
STATUS_WORDS = ("done", "todo", "in progress", "waiting", "dropped", "failed",
                "inconclusive", "proposed", "answered", "approved", "skipped")
FINISHED = ("done", "dropped", "skipped")  # failed and inconclusive are never done: they keep the plan active


def git(*args: str) -> str:
    return subprocess.run(["git", "-C", str(REPO), *args], capture_output=True,
                          text=True, check=True).stdout.strip()


def slugify(text: str) -> str:
    s = re.sub(r"<[^>]+>", "", text).lower()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return s or "section"


# ---------- inline ----------

def inline(text: str, links: dict[str, str], commit: str) -> str:
    codes: list[str] = []

    def keep(m: re.Match) -> str:
        codes.append(f"<code>{html.escape(m.group(1))}</code>")
        return f"\x00{len(codes) - 1}\x00"

    t = re.sub(r"`([^`]+)`", keep, text)
    t = re.sub(r"<!--.*?-->", "", t)
    t = html.escape(t, quote=False)

    def link(m: re.Match) -> str:
        label, href = m.group(1), html.unescape(m.group(2))
        base = href.split("#")[0].split("/")[-1]
        if base in links:
            return f'<a href="#{links[base]}">{label}</a>'
        if re.match(r"^(https?:|#|mailto:)", href):
            return f'<a href="{html.escape(href)}">{label}</a>'
        return label  # a local file: the plans folder is not on GitHub

    t = re.sub(r"\[([^\]]+)\]\(([^)\s]+)\)", link, t)
    t = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", t)
    t = re.sub(r"~~(.+?)~~", r"<s>\1</s>", t)
    t = re.sub(r"(?<![\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])", r"<em>\1</em>", t)
    t = re.sub(r"(?<![\w>\"])(https?://[^\s<)]+)", r'<a href="\1">\1</a>', t)
    return re.sub(r"\x00(\d+)\x00", lambda m: codes[int(m.group(1))], t)


def plain(text: str) -> str:
    return re.sub(r"[*`]", "", re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)).strip()


def split_row(line: str) -> list[str]:
    s = line.strip()
    if s.startswith("|"):
        s = s[1:]
    if s.endswith("|") and not s.endswith("\\|"):
        s = s[:-1]
    cells, cur, in_code, i = [], "", False, 0
    while i < len(s):
        c = s[i]
        if c == "\\" and i + 1 < len(s) and s[i + 1] == "|":
            cur += "|"
            i += 2
            continue
        if c == "`":
            in_code = not in_code
        if c == "|" and not in_code:
            cells.append(cur.strip())
            cur = ""
        else:
            cur += c
        i += 1
    cells.append(cur.strip())
    return cells


def status_class(raw: str) -> str | None:
    low = raw.strip().lower().strip("*").strip()
    for w in STATUS_WORDS:
        if low == w or low.startswith(w + " (") or low.startswith(w + ":"):
            return w.replace(" ", "-")
    return None


# ---------- blocks ----------

def render(md: str, prefix: str, links: dict[str, str], commit: str) -> str:
    lines = md.splitlines()
    out: list[str] = []
    used: set[str] = set()
    il = lambda s: inline(s, links, commit)
    i = 0
    while i < len(lines):
        line = lines[i]
        if not line.strip() or re.match(r"^\s*</?(details|summary)\b", line) or line.strip().startswith("<!--"):
            i += 1
            continue
        if line.strip().startswith("```"):
            buf = []
            i += 1
            while i < len(lines) and not lines[i].strip().startswith("```"):
                buf.append(lines[i])
                i += 1
            i += 1
            out.append(f"<pre><code>{html.escape(chr(10).join(buf))}</code></pre>")
            continue
        m = re.match(r"^(#{1,6})\s+(.*)$", line)
        if m:
            level, text = len(m.group(1)), m.group(2).strip()
            hid = f"{prefix}-{slugify(text)}"
            n = 2
            while hid in used:
                hid = f"{prefix}-{slugify(text)}-{n}"
                n += 1
            used.add(hid)
            out.append(f'<h{min(level + 1, 6)} id="{hid}">{il(text)}</h{min(level + 1, 6)}>')
            i += 1
            continue
        if line.lstrip().startswith("|") and i + 1 < len(lines) and re.match(r"^\s*\|?\s*:?-{3,}", lines[i + 1]):
            head = split_row(line)
            i += 2
            rows = []
            while i < len(lines) and lines[i].lstrip().startswith("|"):
                rows.append(split_row(lines[i]))
                i += 1
            wide = " wide" if len(head) > 7 else ""
            out.append(f'<div class="scroll tbl{wide}"><table><thead><tr>')
            out.append("".join(f"<th>{il(h)}</th>" for h in head) + "</tr></thead><tbody>")
            if not rows:
                out.append(f'<tr><td colspan="{len(head)}" class="empty">none yet</td></tr>')
            for r in rows:
                cells = []
                for c in r:
                    sc = status_class(c)
                    body = il(c)
                    if sc:
                        body = f'<span class="pill {sc}">{body}</span>'
                    cells.append(f"<td>{body}</td>")
                out.append("<tr>" + "".join(cells) + "</tr>")
            out.append("</tbody></table></div>")
            continue
        if line.startswith(">"):
            buf = []
            while i < len(lines) and lines[i].startswith(">"):
                buf.append(lines[i][1:].strip())
                i += 1
            out.append(f"<blockquote>{il(' '.join(buf))}</blockquote>")
            continue
        if re.match(r"^\s*([-*]|\d+\.)\s+", line):
            items: list[tuple[int, bool, str]] = []
            while i < len(lines):
                lm = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)$", lines[i])
                if lm:
                    items.append((len(lm.group(1)), lm.group(2)[0].isdigit(), lm.group(3)))
                    i += 1
                elif lines[i].strip() and lines[i].startswith("  ") and items and not lines[i].strip().startswith(("|", "```")):
                    d, o, t = items[-1]
                    items[-1] = (d, o, t + " " + lines[i].strip())
                    i += 1
                else:
                    break
            stack: list[tuple[int, str]] = []
            for depth, ordered, text in items:
                tag = "ol" if ordered else "ul"
                while stack and depth < stack[-1][0]:
                    out.append(f"</li></{stack.pop()[1]}>")
                if not stack or depth > stack[-1][0]:
                    out.append(f"<{tag}>")
                    stack.append((depth, tag))
                else:
                    out.append("</li>")
                out.append(f"<li>{il(text)}")
            while stack:
                out.append(f"</li></{stack.pop()[1]}>")
            continue
        buf = []
        while i < len(lines) and lines[i].strip() and not re.match(r"^(#|\s*\||>|\s*([-*]|\d+\.)\s|\s*```)", lines[i]):
            buf.append(lines[i].strip())
            i += 1
        if not buf:
            buf.append(lines[i].strip())
            i += 1
        out.append(f"<p>{il(' '.join(buf))}</p>")
    return "\n".join(out)


def field(md: str, label: str) -> str:
    """A card bullet: `- **Label:** text` or `- **Label**: text` (first match)."""
    m = re.search(rf"^- \*\*{re.escape(label)}(?::\*\*|\*\*:)\s*(.+)$", md, re.M)
    return m.group(1).strip() if m else ""


def section(md: str, name: str) -> str:
    m = re.search(rf"^## {re.escape(name)}[^\n]*$(.*?)(?=^## |\Z)", md, re.M | re.S)
    return m.group(1).strip() if m else ""


def tables(md: str) -> list[tuple[list[str], list[list[str]]]]:
    """Every markdown table in the text, as (header, rows)."""
    lines, out, i = md.splitlines(), [], 0
    while i < len(lines):
        if lines[i].lstrip().startswith("|") and i + 1 < len(lines) and re.match(r"^\s*\|?\s*:?-{3,}", lines[i + 1]):
            head, rows = split_row(lines[i]), []
            i += 2
            while i < len(lines) and lines[i].lstrip().startswith("|"):
                rows.append(split_row(lines[i]))
                i += 1
            out.append((head, rows))
        else:
            i += 1
    return out


def step_rows(md: str) -> tuple[list[str], list[list[str]]]:
    """All rows of the plan's step tables (header starting `Step` with a `Status` column),
    in file order, one per step id (the first table to name a step wins), stage banner rows left out."""
    head, seen, rows = [], set(), []
    for h, rs in tables(md):
        if not h or h[0].strip() != "Step" or "Status" not in h:
            continue
        if not head:
            head = h
        si = h.index("Status")
        for r in rs:
            if len(r) <= si or not r[0].strip() or (r[0].startswith("**") and not r[si].strip()):
                continue
            key = plain(r[0])[:60]
            if key in seen:
                continue
            seen.add(key)
            rows.append({h[k]: (r[k] if k < len(r) else "") for k in range(len(h))})
    return head, rows


# Older plans write a finished row's Status as a verb and a date ("done 26 Nov",
# "merged 41b…", "accepted 27 Nov", "pasted; then …"): the first word decides.
FINISHED_WORDS = FINISHED + ("merged", "accepted", "built", "shot", "moved", "pasted", "live",
                             "closed", "superseded", "answered", "approved")


def is_finished(state: str) -> bool:
    if (status_class(state) or "") in FINISHED:
        return True
    first = re.split(r"[\s;:,(]", plain(state).lower(), 1)[0]
    return first in FINISHED_WORDS


def is_active(r: dict) -> bool:
    """A step someone is on: in progress, failed or inconclusive (never done), or started
    (a Started time) and not yet finished."""
    st = r.get("Status", "")
    if is_finished(st) or is_wait(r) or status_class(st) == "waiting":
        return False
    if status_class(st) in ("in-progress", "failed", "inconclusive"):
        return True
    return bool(plain(r.get("Started", ""))) and not plain(r.get("Finished", ""))


def is_wait(r: dict) -> bool:
    return plain(r.get("Step", "")).lower().startswith("wait")


RANK = {"in-progress": 0, "inconclusive": 0, "failed": 0, "waiting": 1, "answered": 1, "todo": 2, "proposed": 3}


# ---------- roadmap rows ----------

class Row:
    def __init__(self, cells: list[str], head: list[str]):
        get = lambda name: cells[head.index(name)] if name in head and head.index(name) < len(cells) else ""
        self.num = plain(get("#"))
        self.plan_cell = get("Plan")
        self.status = get("Status")
        self.lands_after = get("Lands after")
        m = re.search(r"\]\(([^)]+\.md)\)", self.plan_cell)
        self.file = m.group(1).split("/")[-1] if m else ""
        lm = re.match(r"^\s*\[([^\]]+)\]", self.plan_cell)
        name = lm.group(1) if lm else re.split(r"\s*[(:]", self.plan_cell, 1)[0]
        self.name = plain(name)
        self.md = ""
        self.state = "todo"
        self.why = ""

    def read(self):
        p = PLANS / self.file if self.file else None
        if p and p.exists():
            self.md = p.read_text(encoding="utf-8")


def classify(row: Row) -> None:
    """The row's state, from the plan's own step tables first, then its Status words."""
    low = plain(row.status).lower()
    head = low[:200]
    if re.search(r"\bparked\b", head) and "unparked" not in head:
        row.state, row.why = "parked", "parked on the roadmap"
        return
    if "replaced by" in head or "superseded" in head:
        row.state, row.why = "dropped", "replaced"
        return
    if "uni" in low and "no file here" in low:
        row.state, row.why = "parked", "outside this repo"
        return
    _, steps = step_rows(row.md) if row.md else ([], [])
    open_ = [r for r in steps if not is_finished(r.get("Status", ""))]
    work = [r for r in open_ if not is_wait(r) and plain(r.get("Route", "")).lower() not in ("michael", "owner")]
    active = [r for r in open_ if is_active(r)]
    if active:
        kinds = sorted({status_class(r.get("Status", "")) or "started" for r in active})
        row.state, row.why = "in-progress", "a step is " + " or ".join(k.replace("-", " ") for k in kinds)
    elif re.search(r"\bproposed\b|no plan file|^scoped|\bscoped\b", head):
        row.state, row.why = "proposed", "not approved yet"
    elif steps and not open_:
        row.state, row.why = "done", "every step finished"
    elif steps and not work:
        row.state, row.why = "waiting", "only owner waits left"
    elif steps:
        row.state, row.why = "todo", f"{len(work)} work step{'s' if len(work) != 1 else ''} left"
    else:
        row.state, row.why = "todo", "no step table read"


def unlisted_rows(listed: set[str]) -> list[Row]:
    """Plans with a step running but no roadmap row yet (a row can lag while another
    session holds the roadmap lock): shown in Now and on the road, marked as such."""
    out = []
    for f in sorted(PLANS.glob("[0-9]*-*.plan.md")):
        if f.name in listed:
            continue
        md = f.read_text(encoding="utf-8")
        num = f.name.split("-", 1)[0]
        name = plan_title(md, f.name)
        r = Row([num, f"[{name}]({f.name})", "no roadmap row yet"], ["#", "Plan", "Status"])
        r.md = md
        classify(r)
        if r.state == "in-progress":
            r.why += "; no roadmap row yet"
            out.append(r)
    return out


def roadmap_rows(rm_md: str) -> list[Row]:
    for h, rs in tables(section(rm_md, "Plans")):
        if "Plan" in h and "Status" in h:
            rows = [Row(r, h) for r in rs]
            for r in rows:
                r.read()
                classify(r)
            return rows + unlisted_rows({r.file for r in rows if r.file})
    return []


ROAD_AHEAD = 5
ROAD_RANK = {"in-progress": 0, "todo": 1, "proposed": 2, "waiting": 3}
OFF_ROAD = ("dropped", "parked", "done")


def road_stations(rows: list[Row], il) -> list[str]:
    """The road: rows in progress lead, then to do, proposed and waiting for the owner,
    each group in the Plans table's order (its build order), then "..."; the last done
    row goes first only while nothing is in progress. Parked and replaced rows stay in
    the tables below."""
    ahead = sorted([r for r in rows if r.state not in OFF_ROAD], key=lambda r: ROAD_RANK.get(r.state, 1))
    done = [r for r in rows if r.state == "done"]
    if any(r.state == "in-progress" for r in rows):
        done = []
    shown = done[-1:] + ahead[:ROAD_AHEAD + (0 if done else 1)]
    out = []
    for r in shown:
        tip = html.escape(plain(r.status)[:400])
        out.append(f'<div class="st {r.state}" title="{tip}">'
                   f'<div class="dot">{html.escape(r.num)}</div>'
                   f'<div class="nm">{html.escape(r.name)}</div><div class="sv">{r.state.replace("-", " ")}</div></div>')
    more = len(ahead) - (len(shown) - len(done[-1:]))
    if more > 0:
        out.append(f'<div class="st more" title="{more} more after these">'
                   f'<div class="dot">&hellip;</div><div class="sv">{more} more</div></div>')
    return out


# ---------- page ----------

CSS = """
/* VOICE: a calm planning document, read daily, nothing in the way of the tables.
   IDEA: the Age of Agents site board, reused: the road of plans first.
   COLOUR and TYPE: white ground, deep slate ink, field green for done, ochre for running; IBM Plex Sans and Mono.
   LAYOUT: one 1100px column; sync strip, road, now/next, running plans, other open plans, roadmap, full files folded last. */
:root{color-scheme:light dark;--bg:light-dark(#ffffff,#12161c);--ink:light-dark(#1b2430,#e3e8ee);--mut:light-dark(#5b6675,#9aa6b4);
--line:light-dark(#dfe4ea,#2a323d);--soft:light-dark(#f4f6f8,#1a2029);--road:light-dark(#2f3b4a,#c9d2dc);
--done:light-dark(#2e7d4f,#5fc08a);--donebg:light-dark(#e3f3e9,#173326);--run:light-dark(#9a6a00,#f0b84a);--runbg:light-dark(#fbf0d6,#3a2d10);
--todo:light-dark(#5b6675,#9aa6b4);--todobg:light-dark(#eef1f4,#232a34);--drop:light-dark(#8a4b4b,#d79a9a);--dropbg:light-dark(#f6e7e7,#3a2222);--acc:light-dark(#2357b8,#7fa8f0)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 "IBM Plex Sans",system-ui,sans-serif;overflow-x:clip}
a{color:var(--acc)}code{font:13.5px "IBM Plex Mono",ui-monospace,monospace;background:var(--soft);padding:1px 4px;border-radius:4px;overflow-wrap:anywhere}
pre{background:var(--soft);padding:10px 14px;border-radius:8px;overflow-x:auto;max-width:100%}pre code{background:none;padding:0;white-space:pre}
.wrap{max-width:1100px;margin:0 auto;padding:0 max(4vw,16px)}
header{padding:36px 0 8px}h1{font-size:clamp(28px,4vw,40px);line-height:1.08;margin:0 0 12px;text-wrap:balance}
.sync{display:flex;flex-wrap:wrap;gap:6px 18px;color:var(--mut);font-size:14px}.sync b{color:var(--ink);font-weight:600}
.road{margin:26px 0 8px;position:relative;display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:10px}
.road:before{content:"";position:absolute;left:0;right:calc((7 - var(--n)) / 7 * 100%);top:19px;height:6px;border-radius:3px;background:var(--road);opacity:.18}
.st{position:relative;text-align:center;font-size:13px;line-height:1.35}
.dot{width:44px;height:44px;margin:0 auto 8px;border-radius:50%;display:grid;place-items:center;font:600 15px "IBM Plex Mono",monospace;border:3px solid var(--bg);box-shadow:0 0 0 2px currentColor}
.st.done .dot{background:var(--donebg);color:var(--done)}.st.in-progress .dot{background:var(--runbg);color:var(--run)}
.st.todo .dot,.st.proposed .dot,.st.waiting .dot{background:var(--todobg);color:var(--todo)}.st.dropped .dot,.st.failed .dot{background:var(--dropbg);color:var(--drop)}
.st.more .dot{background:var(--bg);color:var(--mut);box-shadow:0 0 0 2px var(--line)}
.st .nm{font-weight:600}.st .sv{color:var(--mut)}
.now{display:grid;gap:12px;margin:22px 0 4px;grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}
.now div{background:var(--soft);border-radius:10px;padding:12px 16px;font-size:15px}.now span{display:block;color:var(--mut);font-size:13px}
section.doc{padding:18px 0 40px;border-bottom:1px solid var(--line)}
h2{font-size:30px;line-height:1.1;margin:28px 0 6px}h2 .file{display:block;font:13px "IBM Plex Mono",monospace;color:var(--mut);margin-top:6px}
h3{font-size:22px;line-height:1.2;margin:34px 0 8px;padding-top:4px}h4{font-size:18px;margin:26px 0 6px}h5,h6{font-size:16px;margin:20px 0 4px}
p,li{max-width:75ch}li{margin:3px 0}blockquote{margin:10px 0;padding:10px 16px;border-left:3px solid var(--line);background:var(--soft);border-radius:0 8px 8px 0;max-width:85ch}
.tbl{margin:12px 0 18px;border:1px solid var(--line);border-radius:10px;overflow-x:auto}
table{border-collapse:collapse;width:100%;font-size:14px}th,td{text-align:left;vertical-align:top;padding:7px 10px;border-bottom:1px solid var(--line)}
th{background:var(--soft);font-weight:600;white-space:nowrap}tbody tr:last-child td{border-bottom:0}
.wide table{font-size:13px}.wide td{min-width:6.5em}.wide td:first-child{min-width:15em;position:sticky;left:0;background:var(--bg);box-shadow:1px 0 0 var(--line)}
.wide th:first-child{position:sticky;left:0;z-index:1}
td.empty{color:var(--mut);font-style:italic}td.long{min-width:22em}
.pill{display:inline-block;padding:1px 8px;border-radius:99px;font-size:12.5px;font-weight:600;white-space:nowrap;background:var(--todobg);color:var(--todo)}
.pill.done,.pill.approved,.pill.answered{background:var(--donebg);color:var(--done)}.pill.in-progress{background:var(--runbg);color:var(--run)}
.pill.dropped,.pill.failed,.pill.inconclusive,.pill.parked{background:var(--dropbg);color:var(--drop)}.pill code{background:none;padding:0;font-size:12px}
section.plan{padding:8px 0 24px;border-bottom:1px solid var(--line)}p.goal{font-size:17px}p.none{color:var(--mut)}
details{margin:8px 0}details>summary{cursor:pointer;color:var(--acc);font-weight:600;min-height:32px;padding:4px 0}
section.ref details.doc{border:1px solid var(--line);border-radius:10px;padding:6px 16px;margin:12px 0}
section.ref summary .dt{font-size:18px;color:var(--ink)}section.ref summary .file{display:block;font:13px "IBM Plex Mono",monospace;color:var(--mut);font-weight:400}
td.nw{white-space:nowrap}
footer{color:var(--mut);font-size:13px;padding:24px 0 48px}
h2 .kicker{display:block;font:600 13px "IBM Plex Sans",sans-serif;letter-spacing:.06em;text-transform:uppercase;color:var(--mut);margin-bottom:4px}
p.warn{background:var(--runbg);color:var(--run);border-radius:8px;padding:8px 14px;font-size:14px}
@media(max-width:600px){.road{gap:4px}.st{font-size:12px}.st .sv{display:none}.dot{width:36px;height:36px}.road:before{top:15px}h2{font-size:26px}}
"""


def mini_table(head: list[str], rows: list[dict], cols: list[str], il, empty: str) -> str:
    cols = [c for c in cols if c in head]
    if not rows:
        return f'<p class="none">{empty}</p>'
    out = ['<div class="scroll tbl"><table><thead><tr>' + "".join(f"<th>{html.escape(c)}</th>" for c in cols) + "</tr></thead><tbody>"]
    for r in rows:
        tds = []
        for c in cols:
            v = r.get(c, "")
            sc = status_class(v)
            body = il(v)
            cls = ' class="nw"' if c in ("Base", "Est.", "Finished", "Commit", "#") else (' class="long"' if c in ("Step", "Note") else "")
            tds.append(f'<td{cls}><span class="pill {sc}">{body}</span></td>' if sc else f"<td{cls}>{body}</td>")
        out.append("<tr>" + "".join(tds) + "</tr>")
    out.append("</tbody></table></div>")
    return "".join(out)


def simple_table(cols: list[str], rows: list[list[str]], empty: str) -> str:
    if not rows:
        return f'<p class="none">{empty}</p>'
    return ('<div class="scroll tbl"><table><thead><tr>' + "".join(f"<th>{html.escape(c)}</th>" for c in cols)
            + "</tr></thead><tbody>" + "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows)
            + "</tbody></table></div>")


def base_minutes(cell: str) -> int:
    m = re.match(r"\s*(\d+)\s*min", plain(cell))
    return int(m.group(1)) if m else 0


def derived(steps: list[dict]) -> tuple[str, str, str]:
    """Now, Next and Left from the step statuses, never from hand-kept lines."""
    name = lambda s: cut(plain(s.get("Step", "")), 90)
    open_ = [s for s in steps if not is_finished(s.get("Status", ""))]
    running = [s for s in open_ if is_active(s)]
    todo = [s for s in open_ if not is_active(s)]
    tag = lambda s: name(s) + ("" if status_class(s.get("Status", "")) == "in-progress"
                               else f" ({plain(s.get('Status', '')).split(' ')[0] or 'started'})")
    now = "; ".join(tag(s) for s in running) or "no step running"
    nxt = name(todo[0]) if todo else "nothing left"
    mins = sum(base_minutes(s.get("Base", "")) for s in open_)
    left = f"{len(open_)} open step{'s' if len(open_) != 1 else ''}" + (f", about {mins} min Base" if mins else "")
    return now, nxt, left


def plan_title(md: str, fallback: str) -> str:
    first = md.splitlines()[0] if md else ""
    t = first.lstrip("# ").strip() or fallback
    t = re.sub(r"^Plan\s+\d+:\s*", "", t)
    return t[:1].upper() + t[1:]


def cut(text: str, n: int = 420) -> str:
    if len(text) <= n:
        return text
    t = text[:n].rsplit(" ", 1)[0]
    if t.count("`") % 2:
        t = t[:t.rfind("`")].rstrip()
    if t.count("**") % 2:
        t = t[:t.rfind("**")].rstrip()
    return t + " …"


def build(out: Path) -> Path:
    commit_full = git("rev-parse", "HEAD")
    commit = git("rev-parse", "--short", "HEAD")
    when = datetime.fromisoformat(git("log", "-1", "--format=%cI"))
    try:
        from zoneinfo import ZoneInfo
        z = ZoneInfo("Europe/Zurich")
        when_s = f"{when.astimezone(z):%d %b %Y, %H:%M} Zurich time"
        built = f"{datetime.now(z):%d %b %Y, %H:%M} Zurich time"
    except Exception:
        when_s = f"{when.astimezone(timezone.utc):%d %b %Y, %H:%M} UTC"
        built = datetime.now(timezone.utc).strftime("%d %b %Y, %H:%M UTC")

    roadmap = PLANS / "ROADMAP.md"
    rm_md = roadmap.read_text(encoding="utf-8")
    rows = roadmap_rows(rm_md)
    conv = PLANS / "ROADMAP-conventions.md"
    docs = [("rm", roadmap)] + ([("cv", conv)] if conv.exists() else [])
    docs += [(f"p{r.num}", PLANS / r.file) for r in rows if r.md]
    links = {p.name: f"{pre}-top" for pre, p in docs}
    il = lambda t: inline(t, links, commit_full)

    # Full files, folded at the bottom.
    full = []
    for pre, p in docs:
        md = p.read_text(encoding="utf-8")
        lines = md.splitlines()
        has_h1 = bool(lines) and lines[0].startswith("# ")
        h1 = lines[0].lstrip("# ").strip() if has_h1 else p.name
        body = render("\n".join(lines[1:]) if has_h1 else md, pre, links, commit_full)
        full.append(f'<details class="doc" id="{pre}-top"><summary><span class="dt">{il(h1)}</span>'
                    f'<span class="file">.claude/plans/{html.escape(p.name)}</span></summary>{body}</details>')

    stations = road_stations(rows, il)
    running = [r for r in rows if r.state == "in-progress"]
    ready = [r for r in rows if r.state == "todo"]
    kind = lambda r: "plan" if r.status == "no roadmap row yet" else "row #"
    rname = lambda r: f'{kind(r)}{" " if kind(r) == "plan" else ""}{html.escape(r.num)} (<a href="#p{html.escape(r.num)}-plan">{html.escape(r.name)}</a>)' if r.state == "in-progress" else f"{kind(r)}{' ' if kind(r) == 'plan' else ''}{html.escape(r.num)} ({html.escape(r.name)})"
    now_s = ", ".join(rname(r) for r in running) or "no plan has a step in progress"
    next_s = rname(ready[0]) if ready else "no row is ready to run; the rest wait on the owner or a date"

    # One block per running plan.
    plans_html = []
    for r in running:
        md = r.md
        head, steps = step_rows(md)
        open_steps = sorted([s for s in steps if not is_finished(s.get("Status", ""))],
                            key=lambda s: RANK.get(status_class(s.get("Status", "")) or "todo", 2))
        fin_steps = [s for s in steps if is_finished(s.get("Status", ""))]
        goal = field(md, "Goal") or section(md, "Goal").split("\n\n")[0]
        done_when = field(md, "Done when")
        nowp, nextp, leftp = derived(steps)
        upd = field(md, "Updated")
        plans_html.append(f"""<section class="plan" id="p{html.escape(r.num)}-plan">
<h2><span class="kicker">Plan {html.escape(r.num)}{' · updated ' + html.escape(plain(upd)) if upd else ''}</span>{il(plan_title(md, r.name))}</h2>
<div class="now"><div><span>Now</span>{il(nowp)}</div><div><span>Next</span>{il(nextp)}</div><div><span>Left</span>{il(leftp)}</div></div>
<h3>Goal</h3><p class="goal">{il(goal)}</p>
{f'<details class="checks"><summary>Done when</summary><p>{il(done_when)}</p></details>' if done_when else ''}
<h3>In progress, then to do</h3>
{mini_table(head, open_steps, ["Step", "Status", "Needs", "Route", "Est.", "Note"], il, "Nothing left to run.")}
<p class="none">{len(fin_steps)} finished step{'s' if len(fin_steps) != 1 else ''}: see <a href="#done-dropped">Done or dropped</a> at the end.</p>
</section>""")

    # Other open plans, in the roadmap's order.
    def link(r: Row) -> str:
        return f'<a href="#p{html.escape(r.num)}-top">{html.escape(r.name)}</a>' if r.md else html.escape(r.name)

    def nownext(r: Row) -> str:
        _, steps = step_rows(r.md) if r.md else ([], [])
        if not steps:
            return il(cut(plain(r.status), 320))
        n, x, left = derived(steps)
        return f"<strong>Now:</strong> {il(n)}<br><strong>Next:</strong> {il(x)}<br><strong>Left:</strong> {il(left)}"

    # One Done or dropped section at the end: one table per open plan, in the road's order.
    done_html = []
    for r in running + sorted([r for r in rows if r.state not in ("in-progress", "parked", "dropped", "done")],
                              key=lambda r: ROAD_RANK.get(r.state, 1)):
        if not r.md:
            continue
        head, steps = step_rows(r.md)
        fin = [s for s in steps if is_finished(s.get("Status", ""))]
        if fin:
            done_html.append(f'<details><summary>Plan {html.escape(r.num)}: {html.escape(r.name)} ({len(fin)})</summary>'
                             + mini_table(head, fin, ["Step", "Status", "Finished", "Result", "Commit", "Note"], il, "")
                             + "</details>")

    pill = lambda s: f'<span class="pill {s}">{s.replace("-", " ")}</span>'
    other = [[html.escape(r.num), link(r), pill(r.state), html.escape(r.why), nownext(r)]
             for r in sorted([r for r in rows if r.state not in ("in-progress", "parked", "dropped")], key=lambda r: ROAD_RANK.get(r.state, 1))]
    closed = [[html.escape(r.num), link(r), pill(r.state), il(cut(plain(r.status), 260))]
              for r in rows if r.state in ("parked", "dropped")]

    plans_table = section(rm_md, "Plans")
    priority = "\n".join(l for l in plans_table.splitlines() if l.startswith(">"))
    quick = section(rm_md, "Quick fixes")
    items = section(rm_md, "Open items from archived plans")

    page = f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{html.escape(TITLE)}</title>
<meta name="claude:search" content="A read-only status page for a game project's build roadmap and its open plans, rendered from the repository's markdown plan files. It leads with the plans as a road, what is running now and next, the running plan's goal and open steps, the other open plans, then the roadmap tables, with the full files folded at the bottom. Like a project status board.">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600&family=IBM+Plex+Sans:wght@400;600&display=swap">
<style>{CSS}</style></head><body>
<header class="wrap"><h1>{html.escape(TITLE)}</h1>
<div class="sync"><span>Last synced from commit <b><a href="{GITHUB}/commit/{commit_full}">{commit}</a></b>, committed {when_s}</span>
<span>Page built {built}</span><span>Plans folder read at build time (local, not in git)</span></div>
<div class="road" style="--n:{max(len(stations), 1)}" aria-label="Roadmap">{''.join(stations)}</div>
<div class="now"><div><span>Now</span>{now_s}</div><div><span>Next</span>{next_s}</div></div>
{render(priority, "pri", links, commit_full)}
</header>
<main class="wrap">
{''.join(plans_html) or '<p class="none">No plan has a step in progress.</p>'}
<section class="plan" id="plans-open"><h2>Other open plans</h2>
<p class="none">To do, then proposed, then waiting on the owner; the roadmap's order inside each. The state is read from each plan's step tables: waiting means only owner waits are left.</p>
{simple_table(["#", "Plan", "State", "Why", "Now and next"], other, "None.")}</section>
<section class="plan" id="plans-closed"><h2>Parked and replaced</h2>
{simple_table(["#", "Plan", "State", "Roadmap status"], closed, "None.")}</section>
<section class="plan" id="rm-rows"><h2>Roadmap</h2>
<h3>Quick fixes</h3>{render(quick, "qf", links, commit_full)}
<details><summary>Open items from archived plans</summary>{render(items, "oi", links, commit_full)}</details>
<details><summary>The Plans table, word for word</summary>{render(plans_table, "pt", links, commit_full)}</details>
</section>
<section class="plan" id="done-dropped"><h2>Done or dropped</h2>
<p class="none">Finished steps of the open plans, one table per plan. Closed plans keep theirs in the full files below.</p>
{''.join(done_html) or '<p class="none">Nothing finished yet.</p>'}</section>
<section class="ref"><h2>Full files, for agents</h2>
<p class="none">The roadmap, its conventions and every plan on it, word for word.</p>
{''.join(full)}</section>
</main>
<footer class="wrap">Read-only copy, generated by <code>tools/publish_plans.py</code>. The plan files are the source of truth; edit them, not this page.</footer>
</body></html>
"""
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(page, encoding="utf-8")
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--repo", type=Path, help="the checkout to read (default: this file's repo)")
    ap.add_argument("--out", type=Path)
    ap.add_argument("--states", action="store_true", help="print each roadmap row's state and stop")
    a = ap.parse_args()
    global REPO, PLANS
    if a.repo:
        REPO = a.repo.resolve()
        PLANS = REPO / ".claude" / "plans"
    a.out = a.out or REPO / "Claude outputs" / "plans" / "index.html"
    if a.states:
        for r in roadmap_rows((PLANS / "ROADMAP.md").read_text(encoding="utf-8")):
            print(f"{r.num:>3} {r.state:<12} {r.why:<28} {r.name}")
        return 0
    path = build(a.out.resolve())
    print(f"wrote {path} ({path.stat().st_size:,} bytes)")
    print(f"publish as a new version of artifact {ARTIFACT_SLUG or '(not created yet)'} {ARTIFACT_URL}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
