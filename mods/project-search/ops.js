// Modified by herdr-kit from stefanoginella/herdr-powertools (Apache-2.0): added git and native OS fallbacks when ripgrep is unavailable. See NOTICE.
// What the panel runs: the search itself, a replace and its undo, and a result opened in an app.
// And how its menu and its dialog ask for something.
//
// A menu or a dialog is a short-lived copy of this mod: it is gone before a program it started
// could answer. So it leaves a request in shared state, and the panel, which stays, takes it.
// Each request carries its issuing panel, result revision, root and machine. It names a result by its file (`path`, under the folder searched) and its match (`id`):
//   { op: "open",        path, id? }      in the tab's editor
//   { op: "app",         app, root, on, path, id? }
//   { op: "dismiss",     path, id? }      out of the list, until the next search
//   { op: "replace",     path, id? }      one match, or every match listed in the file
//   { op: "replace-all" }                 every match listed

import { exec, shared, setShared, readTextFile, writeTextFile } from "herdr";
import * as search from "./search.js";
import * as remote from "./remote.js";
import { needsGit, sh } from "./sh.js";

const KEY = "project-search.request";
// A request older than this was left by a window that closed before taking it.
const FRESH = 10000;
// How long a search may take, and the most it may say, in bytes.
const TIMEOUT = 20000, BYTES = 3000000;

export const base = (path) => path.slice(path.lastIndexOf("/") + 1);
export const parent = (path) => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

export function request(r) {
  const now = Date.now(), pending = {};
  for (const [panel, entry] of Object.entries(shared(KEY) ?? {})) {
    if (entry?.panel === panel && now - entry.at < FRESH) pending[panel] = entry;
  }
  pending[r.panel] = { ...r, at: now };
  setShared(KEY, pending);
}

export const waiting = (panel) => Boolean(shared(KEY)?.[panel]);

// An overlay's request belongs to one panel. Another panel may have its own pending action.
export function take(panel) {
  const pending = shared(KEY), request = pending?.[panel];
  if (!request) return null;
  const rest = { ...pending };
  delete rest[panel];
  setShared(KEY, Object.keys(rest).length ? rest : null);
  return Date.now() - request.at < FRESH ? request : null;
}

// ripgrep, cut short. Only what search.parse() reads is kept (KEEP): the match records, at
// most $1 of them, and the summary, which ends a whole answer. The other records were most of
// an answer, and moving them into the mod took time. Then at most $2 bytes. Taking no more
// ends ripgrep: it has nowhere to write. 127: there is no ripgrep.
// While it runs, its shell's number is in a file named after $3, the search's token, for
// stop(). The awk program is $4. The rest of the arguments are ripgrep's own (search.js): a
// query or a filter is never part of this text.
const PID_FILE = 'f="${TMPDIR:-/tmp}/herdr-project-search.$t"';
const FIND = `command -v rg >/dev/null 2>&1 || exit 127; n=$1; c=$2; t=$3; p=$4; shift 4; ${PID_FILE}; echo $$ > "$f"; rg "$@" | LC_ALL=C awk -v n="$n" "$p" | head -c "$c"; s=$?; rm -f "$f"; exit $s`;
const KEEP = 'index($0, "{\\"type\\":\\"match\\"") == 1 { if (++k > n) exit; print; next } index($0, "{\\"data\\":") == 1 { print }';
const FALLBACK_FIND = `c=$1; t=$2; q=$3; shift 3; ${PID_FILE}; echo $$ > "$f"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  git grep -n -I --no-color --untracked "$@" -e "$q" -- | head -c "$c"
else
  grep -rnI "$@" --exclude-dir=.git --exclude-dir=node_modules -e "$q" -- . | head -c "$c"
fi
s=$?; rm -f "$f"; exit $s`;
const PS_FIND = (o) => {
  const q = String(o.query ?? "").replace(/'/g, "''");
  const pattern = o.regex ? q : `[regex]::Escape('${q}')`;
  const rx = o.regex ? `'${q}'` : pattern;
  const cs = o.cs ? "-CaseSensitive" : "";
  const word = o.word ? `'\\b(?:' + (${rx}) + ')\\b'` : rx;
  return `$ErrorActionPreference='SilentlyContinue'; $r=(Get-Location).Path; $p=${word}; Get-ChildItem -Recurse -File -Force | Where-Object { $_.FullName -notmatch '[\\\\/](\\.git|node_modules)([\\\\/]|$)' } | Select-String -Pattern $p ${cs} | Select-Object -First ${search.MOST} | ForEach-Object { $rel=$_.Path.Substring($r.Length).TrimStart('\\','/').Replace('\\','/'); ("{0}:{1}:{2}" -f $rel, $_.LineNumber, $_.Line) }`;
};
// Ends the search whose token is $1: ripgrep and the rest of its pipeline, its shell's
// children. A search already over has no file, and nothing happens. Git for Windows has no
// pkill: there its `ps` names each child's parent, and its `kill` ends a Windows program too.
const STOP = `t=$1; ${PID_FILE}; [ -f "$f" ] || exit 0; p=$(cat "$f"); rm -f "$f"; [ -n "$p" ] || exit 0
if command -v pkill >/dev/null 2>&1; then pkill -TERM -P "$p"
else for c in $(ps | awk -v p="$p" '$2 == p { print $1 }'); do kill -TERM "$c" 2>/dev/null; done; fi; exit 0`;

// A token naming one search, for stop(): letters and digits only.
export const token = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

// Stops the search `id` (its token) on the machine `on`, if it is still running. Herdr can't
// cancel an exec, and a search of a big project can take seconds, which the next one would
// wait for. Never rejects. Without pkill there, the search runs to its end, as before.
export async function stop(id, on) {
  await sh(["-c", STOP, "project-search", id], { on, timeout: 5000 }).catch(() => null);
}

// Searches the folder `root` on the machine `on` for `o` (search.js). `id`: the search's token
// (token()), for stop(). Resolves with what search.parse() gives, or with { error }. When
// `stale()` says the answer is no longer wanted once ripgrep is done, it is not read (reading
// is most of a search's time): { stale: true }.
function globMatcher(text) {
  const parts = search.globs(text, false).map((g) => {
    const s = g.startsWith("/") ? g.slice(1) : g;
    const re = s.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*\//g, "(?:.*/)?").replace(/\*\*/g, ".*").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]");
    return new RegExp(`^${re}$`);
  });
  return parts.length ? (p) => parts.some((r) => r.test(p)) : null;
}

function grepFlags(o) {
  const f = [];
  if (!o.cs) f.push("-i");
  if (o.word) f.push("-w");
  f.push(o.regex ? "-E" : "-F");
  return f;
}

function parseGrep(out, o, windows) {
  const flags = o.cs ? "g" : "gi";
  let src = o.regex ? o.query : o.query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (o.word) src = `\\b(?:${src})\\b`;
  let re, singleRe;
  try {
    re = new RegExp(src, flags);
    singleRe = o.replacing && o.regex ? new RegExp(src, o.cs ? "" : "i") : null;
  } catch (e) {
    return { error: e.message, pattern: true };
  }
  const inc = globMatcher(o.include), exc = globMatcher(o.exclude);
  const files = new Map();
  let count = 0, capped = false;
  for (const rawLine of out.split("\n")) {
    if (!rawLine) continue;
    const i1 = rawLine.indexOf(":");
    if (i1 <= 0) continue;
    const i2 = rawLine.indexOf(":", i1 + 1);
    if (i2 < 0) continue;
    const lineNum = Number(rawLine.slice(i1 + 1, i2));
    if (!Number.isInteger(lineNum) || lineNum <= 0) continue;
    let path = rawLine.slice(0, i1);
    if (windows) path = path.replaceAll("\\", "/");
    if (path.startsWith("./")) path = path.slice(2);
    if (inc && !inc(path)) continue;
    if (exc && exc(path)) continue;
    const body = rawLine.slice(i2 + 1).replace(/\r$/, "");
    if (body.includes("\0")) continue;
    re.lastIndex = 0;
    const subs = [];
    let m;
    while ((m = re.exec(body)) !== null) {
      if (m[0].length === 0) { re.lastIndex++; continue; }
      subs.push({ start: m.index, end: m.index + m[0].length, hit: m[0] });
    }
    if (!subs.length) continue;
    let file = files.get(path);
    if (!file) files.set(path, (file = { path, matches: [], lines: 0 }));
    if (file.lines >= search.PER_FILE) { capped = true; continue; }
    file.lines++;
    const lead = body.length - body.trimStart().length;
    for (const s of subs) {
      if (count >= search.MOST) { capped = true; break; }
      file.matches.push({
        id: `${path}\n${lineNum}:${s.start}`,
        line: lineNum,
        start: s.start,
        end: s.end,
        hit: s.hit,
        to: o.replacing ? (singleRe ? s.hit.replace(singleRe, o.to) : o.to) : null,
        full: body.length <= 4000 ? body : null,
        body,
        lead,
      });
      count++;
    }
    if (count >= search.MOST) break;
  }
  const list = [...files.values()].filter((f) => f.matches.length).sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { files: list, count, capped: capped && count > 0 };
}

async function findFallback(root, on, o, stale, id) {
  let done;
  try {
    done = await sh(["-c", FALLBACK_FIND, "project-search", String(BYTES), id, o.query, ...grepFlags(o)], { cwd: root, on, timeout: TIMEOUT });
  } catch (e) {
    if (needsGit(on)) {
      try {
        done = await exec("powershell", ["-NoProfile", "-Command", PS_FIND(o)], { cwd: root, timeout: TIMEOUT });
      } catch (pe) {
        const said = String(pe?.message ?? pe);
        return { error: /tim(ed|e) ?out/i.test(said) ? "The search took too long: narrow it with a filter" : said };
      }
    } else {
      const said = String(e?.message ?? e), late = /tim(ed|e) ?out/i.test(said);
      if (late) await stop(id, on);
      return { error: late ? "The search took too long: narrow it with a filter" : said };
    }
  }
  if (stale?.()) return { stale: true };
  if (done.code > 1 && done.stderr.trim() && !done.stdout.trim()) return { error: done.stderr.trim(), pattern: /invalid|unmatched|syntax/i.test(done.stderr) };
  return parseGrep(done.stdout, o, needsGit(on));
}

export async function find(root, on, o, stale, id) {
  let done;
  try { done = await sh(["-c", FIND, "project-search", String(search.MOST), String(BYTES), id, KEEP, ...search.args(o)], { cwd: root, on, timeout: TIMEOUT }); }
  catch (e) {
    if (needsGit(on)) return findFallback(root, on, o, stale, id);
    const said = String(e?.message ?? e), late = /tim(ed|e) ?out/i.test(said);
    // Herdr ends only the shell: ripgrep would go on.
    if (late) await stop(id, on);
    return { error: late ? "The search took too long: narrow it with a filter" : said };
  }
  if (stale?.()) return { stale: true };
  if (done.code === 127) return findFallback(root, on, o, stale, id);
  let found;
  try { found = search.parse(done.stdout, search.plain(o), search.MOST, needsGit(on)); }
  catch (e) { return { error: `ripgrep's answer could not be read: ${e?.message ?? e}` }; }
  if (!found.count && done.stderr.trim()) return { error: search.reason(done.stderr), pattern: /regex parse error|error parsing/i.test(done.stderr) };
  return found;
}

// Why a file's text can't be replaced in, or null.
function unfit(text) {
  if (text === null) return "is no longer there";
  if (text.includes("\0") || text.includes("�")) return "is not plain UTF-8 text";
  return null;
}

// A path under an absolute folder: a root of `/` would give `//x` (Herdr's Files, 0.1.19).
// The root keeps the terminal's spelling; only the one slash between is added.
export const under = (root, path) => `${root.endsWith("/") ? root : root + "/"}${path}`;

const write = (path, on, text, expected) => (on ? remote.write(path, on, text, expected) : writeTextFile(path, text, expected));

// Replaces matches in files of the folder `root`. `plan`: [{ path, edits }], the matches as
// search.parse() gave them. A file is read, changed here and written back only if it is still
// the text that was read; one that is no longer what was searched is left alone. `tick(n)` is
// called before the nth file. Resolves with { changed: [{ path, abs, before, after, count }],
// missed: [{ path, why }] }.
export async function replace(root, on, plan, tick) {
  const changed = [], missed = [];
  for (let i = 0; i < plan.length; i++) {
    const { path, edits } = plan[i], abs = under(root, path);
    tick?.(i + 1);
    let text;
    try { text = await readTextFile(abs, { on }); }
    catch { missed.push({ path, why: "can't be read here (too large, or not text)" }); continue; }
    const why = unfit(text);
    if (why) { missed.push({ path, why }); continue; }
    const out = search.apply(text, edits);
    if (out.stale) { missed.push({ path, why: "changed since the search" }); continue; }
    if (out.text === text) continue;
    try { await write(abs, on, out.text, text); }
    catch (e) { missed.push({ path, why: e instanceof remote.Stale ? "changed while it was replaced" : String(e?.message ?? e) }); continue; }
    changed.push({ path, abs, before: text, after: out.text, count: out.count });
  }
  return { changed, missed };
}

// Takes a replace back: each file gets the text it had, if it is still the text the replace
// left. Resolves with { restored, missed: [{ path, why }] }.
export async function restore(on, files, tick) {
  let restored = 0;
  const missed = [];
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    tick?.(i + 1);
    try {
      const text = await readTextFile(f.abs, { on });
      if (text !== f.after) { missed.push({ path: f.path, why: text === null ? "is no longer there" : "changed since the replace" }); continue; }
      await write(f.abs, on, f.before, f.after);
      restored++;
    } catch (e) { missed.push({ path: f.path, why: String(e?.message ?? e) }); }
  }
  return { restored, missed };
}
