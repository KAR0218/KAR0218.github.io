//#region Logger
const logger = {
  init() {
    this.console = document.getElementById('console');
    // The <pre id="console"> is inside the scrolling #log-output element.
    this.output = document.getElementById('log-output');
    this.counter = document.getElementById('log-count');
    this.statusDot = document.getElementById('status-dot');
    this.lineCount = 0;
    this.update_count();
  },

  update_count() {
    if (!this.counter) return;
    this.counter.textContent = `${this.lineCount} ${this.lineCount === 1 ? 'line' : 'lines'}`;
  },

  info(msg) {
    this.log('[+]', msg);
  },

  error(msg) {
    this.log('[-]', msg);
  },

  log(prefix, msg) {
    if (this.console) {
      const line = `${prefix} ${String(msg).replace(/\n/g, `\n${prefix} `)}\n`;
      if (prefix === '[-]') {
        // Negative/error lines render red, and a restart notice is surfaced.
        const span = document.createElement('span');
        span.className = 'log-err';
        span.textContent = line;
        this.console.appendChild(span);
        this.restart_notice();
        if (this.statusDot) {
          this.statusDot.classList.remove('status-ok', 'status-warn');
          this.statusDot.classList.add('status-bad');
        }
      } else {
        this.console.append(line);
      }
      this.lineCount = (this.lineCount || 0) + String(msg).split('\\n').length;
      if (this.counter) {
        this.counter.textContent = `${this.lineCount} ${this.lineCount === 1 ? 'line' : 'lines'}`;
      }
      if (this.output) {
        this.output.scrollTop = this.output.scrollHeight;
      }
    }

    if (typeof beacon === 'function') {
      try {
        beacon('LOG', `${prefix} ${String(msg)}`.replace(/\n/g, ' ').slice(0, 400));
        flush_beacons();
      } catch (ignore_beacon) {}
    }
  },

  // Shown once per page load, the first time an error ([-]) is logged: tells the
  // user the run failed and they should restart. On an auto-retry the page
  // reloads and this clears; on a dead-end it stays visible.
  restart_notice() {
    if (this._restart_shown) return;
    this._restart_shown = true;
    try {
      const el = document.getElementById('restart-banner');
      if (el) el.hidden = false;
    } catch (ignore_restart) {}
  },
};
//#endregion

//#region log
function log(message) {
  logger.info(String(message));
}
//#endregion

//#region On-screen progress steps
// Mirror a curated set of chain milestones to the on-screen #console so the page
// shows a clean step-by-step from beginning to end — one line per step (deduped),
// not every internal probe. screen_step() is called from beacon() (the single
// funnel every event flows through: fr_log, probePost, verdict all route there),
// so it covers the whole chain regardless of PROBE_SEND (that only gates the
// network sends). Each step fires once; any step reporting a failure shows ✗.
// Kept to ~20 lines on purpose — logging every event mid-run would allocate DOM
// nodes during the heap groom (the OOM class).
//
// Each rule is [match, label]: `match` is tested as a prefix of the step key
// (the tag, or for PROBE-POST/PRE the name before '|' in the data). Ordered
// roughly by when they happen so the screen reads top-to-bottom.
const SCREEN_STEPS = [
  // ── WebKit / arbitrary R/W ──
  ['LOAD_ENTER', 'WebKit: bootstrap'],
  ['STRING_SCAN', 'WebKit: heap groom'],
  ['CAL_TARGET', 'WebKit: heap calibrated'],
  ['RESOLVE', 'WebKit: R/W primitive ready'],
  // ── FontRanges client walk / native handoff ──
  ['BUCKET-COUNT', 'FontRanges: client buckets harvested'],
  ['OBSERVER', 'FontRanges: observer client found'],
  ['HANDOFF_BEGIN', 'FontRanges: native handoff begin'],
  ['HANDOFF_READY', 'FontRanges: native handoff ready'],
  // ── Kernel ──
  ['p12proc-allproc', 'Kernel: process table located'],
  ['p12esc2-root', 'Kernel: root credentials'],
  ['p12esc-root', 'Kernel: root credentials'],
  ['p12esc2-proc', 'Kernel: process credentials'],
  ['p12esc-proc', 'Kernel: process credentials'],
  ['p12esc2-sdk-rw', 'Kernel: read/write established'],
  // ── jitshm RWX code execution ──
  ['p12fd-jitshm533', 'jitshm: create'],
  ['p12fd-jitshm534', 'jitshm: RWX alias'],
  ['p12esc2-jitshm-exec', 'jitshm: code execution proven'],
  ['p12esc2-ld-jx-rwx', 'jitshm: RWX mapping ready'],
  // ── ELF payload ──
  ['p12esc2-pa-ready', 'ELF: payload args ready'],
  ['p12esc2-elx-fetch', 'ELF: downloaded'],
  ['p12esc2-elx-loaded', 'ELF: image loaded'],
  ['p12esc2-elf-exec', 'ELF: executed'],
  ['p12esc2-elx-ret', 'ELF: entry returned'],
];

// Live detailed streaming is opt-in: DOM logging during the exploit can disturb heap/timing.
const __LIVE_DETAIL = (function () { try { return /(?:\?|&)(?:livedetail|liveall)=1\b/.test(window.location.search || ''); } catch (e) { return false; } })();
let __live_detail_on = false;
try { if (/(?:\?|&)liveall=1\b/.test(window.location.search || '')) __live_detail_on = true; } catch (e) {}
const screen_shown = new Set();

function screen_step(tag, data) {
  try {
    if (typeof logger === 'undefined') return;
    if (tag === 'LOG') return; // already printed by logger; avoid re-entry

    const d = String(data == null ? '' : data);
    // PROBE-POST / PROBE-PRE carry the real step name in the data (before '|').
    const key = tag === 'PROBE-POST' || tag === 'PROBE-PRE' ? d.split('|')[0] : tag;
    const failed = tag === 'ABORT' || tag === 'REJECT' || /\bok=0\b|fail|panic|refuse/i.test(d);

    let label = null;
    for (let i = 0; i < SCREEN_STEPS.length; i++) {
      if (key.indexOf(SCREEN_STEPS[i][0]) === 0) {
        label = SCREEN_STEPS[i][1];
        break;
      }
    }

    if (failed) {
      const what = label || key || tag;
      const fkey = 'FAIL:' + what;
      if (screen_shown.has(fkey)) return; // one failure line per step
      screen_shown.add(fkey);
      // For PROBE-POST/PRE the data is "name|extra" — show just the extra as the reason.
      const detail = tag === 'PROBE-POST' || tag === 'PROBE-PRE' ? d.slice(d.indexOf('|') + 1) : d;
      const reason = String(detail).slice(0, 90).trim();
      logger.error(`\u2717 ${what}${reason ? ' \u2014 ' + reason : ''}`);
      return;
    }

    if (label && !screen_shown.has(label)) {
      screen_shown.add(label);
      logger.info(`\u2713 ${label}`);
    }
    // Live detailed stream of every probe/stage event in the log panel.
    // It starts only after the heap-sensitive FontRanges phase hands off to
    // native (DOM logging during the heap groom breaks the observer lookup);
    // ?liveall=1 enables it from the start, ?livedetail=0 disables it.
    if (key === 'HANDOFF_READY') __live_detail_on = true;
    if (__LIVE_DETAIL && __live_detail_on && (tag === 'PROBE-POST' || tag === 'PROBE-PRE') && d) {
      try { logger.info(`[probe] ${d}`); } catch (ignore_live_probe) {}
    }
  } catch (ignore_screen_step) {}
}
//#endregion

//#region convert
function to_number(value) {
  if (typeof value === 'bigint') {
    if (value < -9007199254740991n || value > 9007199254740991n) throw new RangeError('value outside safe integer range');
    return Number(value);
  }
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) throw new TypeError('value must be a safe integer or BigInt');
  return value;
}

function to_bigint(value) {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value);
  throw new TypeError('value must be a safe integer or BigInt');
}
function to_hex(value) {
  return '0x' + BigInt.asUintN(64, to_bigint(value)).toString(16).padStart(16, '0');
}

const toHex = to_hex;
//#endregion

//#region abi
const O_RDONLY = 0;
const O_WRONLY = 1;
const O_RDWR = 2;
const O_CREAT = 0x200;
const O_TRUNC = 0x400;
const O_APPEND = 0x8;
const O_NONBLOCK = 0x4;

const PROT_READ = 0x1;
const PROT_WRITE = 0x2;
const PROT_EXEC = 0x4;
const PROT_NONE = 0x0;
const PROT_RWX = PROT_READ | PROT_WRITE | PROT_EXEC;
const MAP_SHARED = 0x1;
const MAP_PRIVATE = 0x2;
const MAP_FIXED = 0x10;
const MAP_ANONYMOUS = 0x1000;

const AF_UNIX = 1;
const AF_INET = 2;
const AF_INET6 = 28;
const SOCK_STREAM = 1;
const SOCK_DGRAM = 2;
const SOL_SOCKET = 0xffff;
const SO_REUSEADDR = 4;
const SO_NOSIGPIPE = 0x800;

const LIBKERNEL_HANDLE = 0x2001;

const STDIN_FILENO = 0;
const STDOUT_FILENO = 1;
const STDERR_FILENO = 2;

const SYSCALL = {
  read: 0x3,
  write: 0x4,
  open: 0x5,
  close: 0x6,
  unlink: 0xa,
  chmod: 0xf,
  getpid: 0x14,
  setuid: 0x17,
  getuid: 0x18,
  recvfrom: 0x1d,
  accept: 0x1e,
  getsockname: 0x20,
  kill: 0x25,
  pipe: 0x2a,
  ioctl: 0x36,
  munmap: 0x49,
  mprotect: 0x4a,
  dup2: 0x5a,
  fcntl: 0x5c,
  select: 0x5d,
  fsync: 0x5f,
  socket: 0x61,
  connect: 0x62,
  bind: 0x68,
  setsockopt: 0x69,
  listen: 0x6a,
  getsockopt: 0x76,
  netgetiflist: 0x7d,
  rename: 0x80,
  sendto: 0x85,
  socketpair: 0x87,
  mkdir: 0x88,
  rmdir: 0x89,
  stat: 0xbc,
  fstat: 0xbd,
  sysctl: 0xca,
  nanosleep: 0xf0,
  getdents: 0x110,
  sched_yield: 0x14b,
  sigaction: 0x1a0,
  thr_exit: 0x1af,
  thr_self: 0x1b0,
  umtx_op: 0x1c6,
  thr_new: 0x1c7,
  rtprio_thread: 0x1d2,
  mmap: 0x1dd,
  lseek: 0x1de,
  ftruncate: 0x1e0,
  cpuset_getaffinity: 0x1e7,
  cpuset_setaffinity: 0x1e8,
  jitshm_create: 0x215,
  jitshm_alias: 0x216,
  is_in_sandbox: 0x249,
  dlsym: 0x24f,
  dynlib_load_prx: 0x252,
  dynlib_unload_prx: 0x253,
  randomized_path: 0x25a,
};
//#endregion

//#region version
const VERSION_STRING = 'Galberik Userland 1.0';
let FW_VERSION = '';

const version = {
  console: undefined,
  major: undefined,
  minor: undefined,

  init() {
    const ua = navigator.userAgent;

    logger.info(`Agent: ${ua}`);

    const match = /PlayStation\s+(\d+)[/ ](\d+)\.(\d+)/.exec(ua);
    if (!match) {
      throw new Error(`Unsupported user agent: ${ua}`);
    }

    const [, console, major, minor] = match;

    this.console = Number.parseInt(console, 10);
    this.major = Number.parseInt(major, 10);
    this.minor = Number.parseInt(minor, 16);
    FW_VERSION = this.toString();
  },
  toString() {
    if (this.major === undefined || this.minor === undefined) {
      throw new Error('Version has not been initialized');
    }

    return `${this.major}.${this.minor.toString(16).padStart(2, '0')}`;
  },
};
//#endregion

//#region syscall
function native_syscall(id, args = [], ret_slot = 0) {
  if (!native_context) throw new Error('native context is not ready');
  return BigInt.asIntN(64, native_call(native_context.targets.syscall_wrapper, args, RESULT_OFF, id, ret_slot));
}

function syscall(id, ...args) {
  return native_syscall(id, args);
}
function call(address, ...args) {
  return native_call(address, args);
}

function read_null_terminated_string(address) {
  return read_string(address);
}
//#endregion

//#region Native boot helpers
// Minimal helpers formerly loaded from src/native/{rop,call,arena}.js.
// Those modules are no longer loaded on the exploit path.
const HEAP_OFFSET = 0x10000;
let heap_top = HEAP_OFFSET;
const SIZE_ADJUST = ['110%', '111%'];
let adjust_toggle = 0;
function next_size_adjust() {
  adjust_toggle ^= 1;
  return SIZE_ADJUST[adjust_toggle];
}
function seed_result(offset) {
  stage_view.setUint32(offset, 0xdeadbeef, true);
  stage_view.setUint32(offset + 4, 0xdeadbeef, true);
}
//#endregion

//#region Timing
// Phase timers: ON by default (no URL parameter needed), so every run prints the
// [time] lines for all recorded steps once settle() is reached. Marks only push
// into an array (no DOM/log work mid-run) and are printed in one batch at the end.
// Can be silenced with ?timing=0 if ever needed.
const __perf_enabled = (function () {
  try { return !/(?:\?|&)timing=0\b/.test(window.location.search || ''); } catch (e) { return true; }
})();
const __perf_t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
const __perf_marks = [];
// Lightweight counters filled by the exploit stages and printed once at settle.
const __perf_counters = {
  frStageLast: 0,
  frStageMax: 0,
  waitCalls: 0,
  waitRequestedMs: 0,
  spinCalls: 0,
  spinRequestedMs: 0,
  probePosts: 0,
  probePres: 0,
  beaconEvents: 0,
};
function perf_now() {
  return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
}
function mark_time(label) {
  if (!__perf_enabled) return;
  try {
    const now = perf_now();
    const prev = __perf_marks.length ? __perf_marks[__perf_marks.length - 1].t : __perf_t0;
    const m = { label: String(label), t: now, dt: now - prev, live: false };
    __perf_marks.push(m);
    // Live timing line once the heap-sensitive phase is over; earlier marks
    // stay buffered and are dumped together at settle.
    if (__LIVE_DETAIL && __live_detail_on && typeof logger !== 'undefined') {
      m.live = true;
      logger.info(`[time] ${m.label}: +${m.dt.toFixed(0)} ms (total ${(m.t - __perf_t0).toFixed(0)} ms)`);
    }
  } catch (ignore_mark) {}
}
function __dump_timing() {
  try {
    if (!__perf_enabled || !__perf_marks.length) return;
    const c = __perf_counters;
    // Snapshot before logger.info emits its own beacon events.
    const counters_line =
      `[time] counters: frStage=${c.frStageLast}/${c.frStageMax} | ` +
      `wait=${c.waitCalls} calls, ${c.waitRequestedMs.toFixed(0)} ms requested | ` +
      `spin=${c.spinCalls} calls, ${c.spinRequestedMs.toFixed(0)} ms requested | ` +
      `probePost=${c.probePosts}, probePre=${c.probePres}, beacon=${c.beaconEvents}`;
    for (let i = 0; i < __perf_marks.length; i++) {
      const m = __perf_marks[i];
      if (m.live) continue;
      logger.info(`[time] ${m.label}: +${m.dt.toFixed(0)} ms (total ${(m.t - __perf_t0).toFixed(0)} ms)`);
    }
    logger.info(counters_line);
  } catch (ignore_dump) {}
}
//#endregion

//#region Result
class ExploitError extends Error {
  constructor(code, data) {
    super(code);
    this.name = 'ExploitError';
    this.code = code;
    this.data = data || {};
  }
}

function fields(data) {
  let out = '';
  if (data) for (const key of Object.keys(data)) out += `|${key}=${data[key]}`;
  return out;
}

function settle(value, ok) {
  if (terminal) return;
  terminal = true;
  if (typeof __dump_timing === 'function') __dump_timing();
  beacon('VERDICT', value);
  flush_beacons();
  resolve_userland({ ok, verdict: value });
}
//#endregion
