import { establishPrimitive } from "./core.js";
import { installWindowP, pairStatus } from "./mem.js";
import { int64 } from "./int64.js";
import {
offsetsFor,
GOLDHEN_1404_BIN,
HEN_1404_BIN,
} from "./ps4_offsets.js";
const outEl = document.getElementById("out");
const stateEl = document.getElementById("state");
const lines = [];
let passCount = 0,
failCount = 0;
const JB_CONFIG = window.__gr1404Config || {};
const params = {
get: function (key) {
return Object.prototype.hasOwnProperty.call(JB_CONFIG, key)
? String(JB_CONFIG[key]) : null;
},
has: function (key) {
return Object.prototype.hasOwnProperty.call(JB_CONFIG, key);
}
};
const STOP_BEFORE_DOUBLE = params.get("stop") === "beforedouble";
const QUIET_1404 = params.get("telemetry") !== "1";
function post(tag, detail) {
if (QUIET_1404) return;
try {
const x = new XMLHttpRequest();
x.open("POST", "/t", true);
x.setRequestHeader("Content-Type", "application/x-www-form-urlencoded");
x.send(
"PS4-JB&tag=" +
encodeURIComponent(tag) +
"&detail=" +
encodeURIComponent(String(detail == null ? "" : detail)),
);
} catch (e) {}
}
const VERBOSE = params.get("verbose") === "1";
const PROSE = [
/ -- /,
/\.\s/,
/;\s/,
/,\s+(which|so|and that|because|since|as that)\s/,
/\s+(because|rather than|instead of|so that|which is|which means|which the|so the)\s/,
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
const SHOW_LOG = params.get("log") === "1";
if (SHOW_LOG && document.body) document.body.className = "log";
function finishUI(ok) {
if (!document.body) return;
if (SHOW_LOG) {
document.body.classList.add(ok ? "done" : "fail");
return;
}
document.body.className = ok ? "done" : "fail";
}
function markQuiet(tag, detail) {
detail = terse(detail);
lines.push(tag + (detail == null || detail === "" ? "" : "  " + detail));
drawLines();
}
function drawLines() {
if (!(SHOW_LOG && outEl)) return;
const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
outEl.innerHTML = lines
.map(function (l) {
l = esc(l);
const c =
/FAIL|ERROR|THREW|REBOOT|MISS|LOST|POISON|TIMEOUT|MISMATCH|ABORTED/i.test(l)
? "bad"
: /WARN|SKIP|REFUSED|COMMITTED|DIRTY/i.test(l)
? "warn"
: /\bOK\b|PASS|ACHIEVED|RUNNING|ARMED/i.test(l)
? "ok"
: "";
return c ? '<span class="' + c + '">' + l + "</span>" : l;
})
.join("\n");
outEl.scrollTop = outEl.scrollHeight;
}
function mark(tag, detail) {
const raw = detail;
detail = terse(detail);
const entry = tag + (detail == null || detail === "" ? "" : "  " + detail);
lines.push(entry);
if (typeof window.__grSendWebhook === "function") {
if (!window.__grJbLines) window.__grJbLines = [];
if (window.__grJbLines.length < 100) window.__grJbLines.push("[jb] " + entry);
}
drawLines();
post(tag, raw);
}
function trace(tag, detail) {
if (VERBOSE) mark(tag, detail);
else post(tag, detail);
}
function state(t, c) {
if (!SHOW_LOG || !stateEl) return;
stateEl.textContent = t;
stateEl.className = c || "";
}
function check(name, ok, detail) {
if (ok) {
passCount++;
mark("PROOF-OK", name + (detail ? "  " + detail : ""));
} else {
failCount++;
mark("PROOF-FAIL", name + (detail ? "  " + detail : ""));
}
return ok;
}
const SYS = {
getpid: 20,
getuid: 0x18,
close: 6,
socket: 97,
socketpair: 0x87,
getsockopt: 118,
setsockopt: 0x69,
mmap: 477,
munmap: 73,
thr_self: 432,
getgroups: 79,
getgid: 47,
cpuset_getaffinity: 487,
cpuset_setaffinity: 488,
aio_multi_poll: 664,
aio_multi_delete: 662,
getegid: 43,
aio_multi_wait: 663,
aio_multi_cancel: 666,
aio_submit_cmd: 669,
sysctl: 202,
kill: 37,
getppid: 39,
};
const JSVALUE_UNDEFINED = new int64(0x0a, 0xfffffff7);
const keepAlive = [];
let mainMf = null,
mainOrig = null,
mainArmed = false;
let pinRestore = null;
let jbRestoreHook = null;
let allDone = false,
handedOff = false,
jailbroken = false,
kpatched = false,
payloadRunning = false;
(async function () {
let p = null;
const opened = [];
let closeFd = null;
try {
const { key, off } = offsetsFor(navigator.userAgent);
mark("FW", key || "(not a PS4 UA)");
if (!off) {
state("no offsets for this firmware", "bad");
return;
}
const fwKey = key || "unknown";
const fwNum = parseInt(fwKey.replace(".", ""), 10);
if (fwNum !== 1404) {
mark("FW-REJECT", "unsupported firmware=" + fwKey + " -- only 14.04 is enabled");
state("unsupported firmware: only 14.04 is supported", "bad");
return;
}
const stageRow = "afunix";
const KPATCH_FILE = "js/stages/01_fire_bh.js (afunix)";
const PAYLOAD_FILE = GOLDHEN_1404_BIN + "|" + HEN_1404_BIN + " (afunix)";
mark("FW-STATUS", off.fw_status || "none");
mark(
"FW-KTABLE",
"kernel stage=afunix (14.04) kpatch=" +
KPATCH_FILE +
" payload=" +
PAYLOAD_FILE +
" src=ps4_offsets.js",
);
mark("STAGE", "fw=" + fwKey + " kernel stage=afunix");
state("running the afunix stage...", "warn");
try {
window.__finishUI = finishUI;
await import("./chain_afunix.js");
handedOff = true;
allDone = true;
} catch (stageErr) {
mark("STAGE-THREW", (stageErr && stageErr.message) || String(stageErr));
state("the afunix stage threw", "bad");
allDone = true;
}
return;
} catch (e) {
mark("THREW", e && e.message ? e.message : String(e));
state("threw", "bad");
} finally {
try {
if (jbRestoreHook) jbRestoreHook("finally");
} catch (e5) {
mark("JB-RESTORE-THREW", (e5 && e5.message) || String(e5));
}
try {
if (opened.length && closeFd && mainArmed) {
let n = 0;
for (const fd of opened) if (closeFd(fd) === 0) n++;
mark("STRAGGLERS-CLOSED", n + "/" + opened.length);
}
} catch (e3) {
mark("CLOSE-THREW", (e3 && e3.message) || String(e3));
}
try {
if (pinRestore) pinRestore();
} catch (e4) {
mark("PIN-RESTORE-THREW", (e4 && e4.message) || String(e4));
}
try {
if (mainArmed && mainMf && mainOrig && p) {
p.write8(mainMf, mainOrig);
mainArmed = false;
mark("EXPM1-RESTORED", "expm1(1)=" + Math.expm1(1));
}
} catch (e2) {
mark("DISARM-THREW", (e2 && e2.message) || String(e2));
}
try {
if (typeof A !== "undefined" && A) A.busy = 0;
} catch (e) {}
if (!handedOff)
mark(
"PROOF-SUMMARY-FINAL",
"pass=" +
passCount +
" fail=" +
failCount +
(allDone ? "" : "  INCOMPLETE"),
);
if (
!handedOff &&
!payloadRunning &&
typeof window.__grSendWebhook === "function" &&
!window.__grWebhookSent
) {
window.__grWebhookSent = true;
try {
const body = (window.__grJbLines || lines).join("\n");
const tail = (window.__grJbLines || lines).slice(-10).join("\n").replace(/```/g, "'''");
window.__grSendWebhook(
"PS4 14.04 | FAIL | exited before afunix handoff\n```\n" + tail + "\n```",
"UA: " + navigator.userAgent + "\n\n" + body,
"ps4-1404-jb-fail.txt",
false,
);
} catch (eWh) {}
}
if (!handedOff) {
try {
finishUI(payloadRunning);
} catch (eUI) {}
}
}
})();
