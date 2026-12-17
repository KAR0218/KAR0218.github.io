(function () {
  // ===================================================================
  // H4 -- the 14.04 HEN loader for the zrm page.
  //
  // Same five calls as the proven 14.02 route (HENBIN/HENRWX/HENCOPY/
  // HENCHECK/HENGO), with ONE difference that matters: the allowlist is
  // rebuilt from OUR blob, measured offline against hen.bin itself, not
  // inherited from the 14.02 profile. The 1402 gates would all FAIL here
  // and failing them would be the correct answer -- 1404 is a different
  // build with its own dispatcher arms.
  //
  // MEASURED on E:\Ps4-expoit\1404hen\hen.bin, 574,304 B,
  // sha256 286b451f..ebb1b, head e9 8b 59 00 00 -> entry 0x5990, 9 chunks:
  //      0x59db   66 2d da 01 66 3d a2 03   sub ax,0x1da ; cmp ax,0x3a2
  //                                         (the range top is 474+930 = 1404,
  //                                          the 1402 form 0x3a0 is GONE)
  //      0x1266c  66 81 ff 7c 05            cmp di,0x57c      (1402 @0x1265e)
  //      0x2720   66 81 7c 24 16 7c 05      cmp [rsp+0x16],0x57c  (@0x2713)
  //      0x3b4c   66 81 fe 7c 05            cmp si,0x57c      (@0x3b41)
  //      0x51e9   66 41 81 fe 7c 05         cmp r14w,0x57c    (@0x51dd)
  //      0xc8c0   "[HEN]"                   the config tag
  //   no "[GoldHEN]" anywhere, "/data" present at 0xb7b0, and the
  //   restart-suppression codegen is absent in BOTH the 1402 and the 1404
  //   form, so HEN may restart ShellUI itself.
  //
  // Each 1404 arm sits a few bytes AFTER its 1402 sibling, which is what a
  // correctly added `case 1404:` looks like in the compiled switch. Five
  // independent arms is a much stronger identity check than a hash alone,
  // because it says the port is IN the code path, not merely in the file.
  //
  // NOTHING IS LAUNCHED HERE. H4.go() is a separate call.
  // ===================================================================
  var H = { bin: null, map: null, fd: -1, size: 0x200000, done: 0,
            ready: false, started: false, entry: 0, chunks: 0, kind: "hen" };
  window.H4 = H;

  var CH = 0x10000;
  var PROFILES = {
    goldhen: {
      url: "payload.bin",
      bytes: 324984,
      entry: 0x16ab,
      chunks: 5,
      sum: 0x26387a2,
      sha: "7d5985ae6ffd22d66f2a25dd56d0ce3212f87fdd4e67bd7d309401bba2991870",
    },
  };

  function L(tag, d){
    try {
      if (typeof window.__gr1404Log === "function")
        window.__gr1404Log("H4-" + tag, d == null ? "" : d);
    } catch (e) { }
  }
  function hx2(v){ return (v < 16 ? "0" : "") + v.toString(16); }
  function E(){ var r = callAddr(libkernelBase.add32(off.k__error));
                return p.read4(new int64(r.lo, r.hi)) | 0; }
  function at(b, o, pat){
    if (o + pat.length > b.length) return false;
    for (var i = 0; i < pat.length; i++) if (b[o + i] !== pat[i]) return false;
    return true;
  }
  function findB(b, pat, from){
    for (var i = from || 0; i + pat.length <= b.length; i++) {
      var k = 0; while (k < pat.length && b[i + k] === pat[k]) k++;
      if (k === pat.length) return i;
    }
    return -1;
  }
  function A(s){ var a = []; for (var i = 0; i < s.length; i++)
                   a.push(s.charCodeAt(i) & 0xff); return a; }

  H.load = function (kind) {
    kind = (kind === "goldhen") ? "goldhen" : "hen";
    var prof = PROFILES[kind];
    H.kind = kind;
    var x = new XMLHttpRequest();
    x.open("GET", prof.url, false);
    x.overrideMimeType("text/plain; charset=x-user-defined");
    x.send(null);
    var t = x.responseText, n = t.length;
    var b = new Uint8Array(n);
    for (var i = 0; i < n; i++) b[i] = t.charCodeAt(i) & 0xff;
    H.bin = b;
    var rel = (b[1] | (b[2] << 8) | (b[3] << 16) | (b[4] << 24)) | 0;
    H.entry = (5 + rel) >>> 0;
    H.chunks = Math.ceil(n / CH);
    var sum = 0; for (var j = 0; j < n; j++) sum = (sum + b[j]) >>> 0;
    var head = ""; for (var k = 0; k < 6; k++) head += hx2(b[k]);

    var g;
    if (kind === "goldhen") {
      g = {
        bytes:       (n === prof.bytes),
        head_e9:     (b[0] === 0xe9),
        entry:       (H.entry === prof.entry),
        chunks:      (H.chunks === prof.chunks),
        sum:         (sum === prof.sum),
        kexecCall:   at(b, 0x16cd, [0xbf,0x0b,0x00,0x00,0x00,0x31,0xc0,0xe8,0xca,0x01,0x00,0x00]),
        syscallStub: at(b, 0x18a3, [0x48,0x31,0xc0,0x49,0x89,0xca,0x0f,0x05,0xc3]),
        goldTag:     (findB(b, A("[GoldHEN]")) === 0x4f263),
        alreadyTag:  (findB(b, A("GoldHEN is already loaded!")) === 0x4f373),
        noHen:       (findB(b, A("[HEN]")) < 0)
      };
    } else {
      g = {
        bytes:      (n === prof.bytes),
        head_e9:    (b[0] === 0xe9),
        entry:      (H.entry === prof.entry),
        chunks:     (H.chunks === prof.chunks),
        range1404:  at(b, 0x59db, [0x66,0x2d,0xda,0x01,0x66,0x3d,0xa2,0x03]),
        range1402:  (findB(b, [0x66,0x2d,0xda,0x01,0x66,0x3d,0xa0,0x03]) < 0),
        cmpdi1404:  at(b, 0x1270c, [0x66,0x81,0xff,0x7c,0x05]),
        cmpdi1402:  at(b, 0x126fe, [0x66,0x81,0xff,0x7a,0x05]),
        patchdisp:  at(b, 0x2720,  [0x66,0x81,0x7c,0x24,0x16,0x7c,0x05]),
        cmpsi1404:  at(b, 0x3b4c,  [0x66,0x81,0xfe,0x7c,0x05]),
        cmpr14w:    at(b, 0x51e9,  [0x66,0x41,0x81,0xfe,0x7c,0x05]),
        henTag:     (findB(b, A("[HEN]")) === 0xc960),
        noGold:     (findB(b, A("[GoldHEN]")) < 0),
        dataPath:   (findB(b, A("/data")) === 0xb850),
        mmap1404:   (findB(b, [0x48,0x8d,0xb2,0xc0,0x39,0x3b,0x00]) >= 0),
        noSuppress: (findB(b, [0x40,0x0f,0x95,0xc5,0x66,0x41,0x81,0xfc,
                               0x7c,0x05,0x0f,0x95,0xc0,0x21,0xc5]) < 0)
      };
    }
    var fails = [];
    for (var kk in g) if (!g[kk]) fails.push(kk);
    H.gates = g; H.gatesPassed = (fails.length === 0);
    H.sum = sum;
    L("LOAD", "kind=" + kind + " url=" + prof.url + " status=" + x.status
      + " len " + n + " head " + head + " entry 0x" + H.entry.toString(16)
      + " chunks " + H.chunks + " sum 0x" + sum.toString(16)
      + " gates " + (Object.keys(g).length - fails.length) + "/"
      + Object.keys(g).length
      + (fails.length ? ("  FAILED: " + fails.join(",")) : "  ALL PASS"));
    return JSON.stringify({ step: "load", kind: kind, url: prof.url,
      status: x.status, bytes: n, head: head,
      entry: "0x" + H.entry.toString(16), chunks: H.chunks,
      sum: "0x" + sum.toString(16), gates: g, failed: fails,
      passed: H.gatesPassed, sha_expected: prof.sha });
  };

  // NOTE: the METHOD is mapit(); H.map stays the ADDRESS.
  // Naming both `map` made H.check() dereference a function
  // whenever it ran before the mapping existed.
  H.mapit = function () {
    if (!H.bin) return "run H4.load() first";
    if (H.map) return "already mapped at " + H.map;
    if (!H.gatesPassed) return "the allowlist did not pass -- refusing to map";
    // jitshm_create (533) answers EPERM at uid 1 -- MEASURED this boot, this
    // process: rc -1 errno 1. Also MEASURED this boot, same process:
    //   mmap(0, 0x4000, RWX, MAP_ANON|MAP_PRIVATE, -1, 0) -> 0x2007fc000 errno 0
    //   mmap(0, 0x4000, RW , MAP_ANON|MAP_PRIVATE, -1, 0) -> ok, then
    //   mprotect(addr, 0x4000, 7) -> rc 0, and 48 31 c0 c3 written into the
    //   +X page read back byte-exact.
    // So allocate anonymously. Resolve the veneers exactly the way the probe
    // did -- a real libkernel veneer through callAddr, never scRaw/scAny.
    function veneerAt(rva) {
      var ad = libkernelBase.add32(rva >>> 0), v = p.read8(ad);
      if ((v.low & 0x00ffffff) !== 0xc0c748 || (v.hi >>> 24) !== 0x49) return null;
      if (!(p.read1(ad.add32(12)) === 0x72 && p.read1(ad.add32(13)) === 0x01
            && p.read1(ad.add32(14)) === 0xc3)) return null;
      return { num: ((v.low >>> 24) | ((v.hi & 0x00ffffff) << 8)) >>> 0, addr: ad };
    }
    var V = { 477: null, 74: null };
    for (var rv = 0x10000; rv < 0x80000; rv += 8) {
      var vv = veneerAt(rv);
      if (vv && V.hasOwnProperty(vv.num) && V[vv.num] === null) V[vv.num] = vv;
    }
    if (!V[477]) { L("MAP", "no plain mmap veneer in libkernel");
                   return "no mmap veneer"; }
    var fd = -1, how = "anon-rwx", ZERO = new int64(0, 0);
    var mr = callAddr(V[477].addr, ZERO, H.size, 7, 0x1002, -1, ZERO);
    var a = new int64(mr.lo >>> 0, mr.hi >>> 0);
    if ((a.hi >>> 0) === 0xffffffff) {
      var e1 = E();
      if (!V[74]) { L("MAP", "RWX mmap errno " + e1 + ", no mprotect veneer");
                    return "rwx mmap errno=" + e1; }
      how = "anon-rw+mprotect";
      mr = callAddr(V[477].addr, ZERO, H.size, 3, 0x1002, -1, ZERO);
      a = new int64(mr.lo >>> 0, mr.hi >>> 0);
      if ((a.hi >>> 0) === 0xffffffff) {
        var e2 = E();
        L("MAP", "both forms failed: rwx errno " + e1 + ", rw errno " + e2);
        return "mmap failed rwx=" + e1 + " rw=" + e2; }
      var pr = callAddr(V[74].addr, a, H.size, 7).i32 | 0;
      if (pr !== 0) { var e3 = E();
        L("MAP", "mprotect +X rc " + pr + " errno " + e3);
        return "mprotect rc=" + pr + " errno=" + e3; }
    }
    p.write4(a.add32(0x1000), 0x5a5a5a5a);
    var w = (p.read4(a.add32(0x1000)) >>> 0) === 0x5a5a5a5a;
    p.write4(a.add32(0x1000), 0);
    if (!w) { L("MAP", "mapping not writable at " + a); return "not writable"; }
    H.map = a; H.fd = fd; H.done = 0;
    // dirty every page from USERLAND first, so no page is first written
    // from ring 0 later.
    var touched = 0;
    for (var o = 0; o < H.size; o += 0x1000) {
      var ad = a.add32(o); p.write4(ad, p.read4(ad) >>> 0); touched++;
    }
    // copy every chunk
    var b = H.bin, bad = 0;
    for (var ci = 0; ci < H.chunks; ci++) {
      var o0 = ci * CH, nn = Math.min(CH, b.length - o0);
      var base = a.add32(o0), k = 0;
      for (; k + 4 <= nn; k += 4)
        p.write4(base.add32(k), (b[o0+k] | (b[o0+k+1] << 8)
                 | (b[o0+k+2] << 16) | (b[o0+k+3] << 24)) >>> 0);
      for (; k < nn; k++) p.write1(base.add32(k), b[o0 + k]);
      for (var j = 0; j < nn; j += 997)
        if ((p.read1(base.add32(j)) & 0xff) !== b[o0 + j]) bad++;
      if ((p.read1(base.add32(nn - 1)) & 0xff) !== b[o0 + nn - 1]) bad++;
      H.done = o0 + nn;
    }
    L("MAP", how + " RWX " + a + " size 0x" + H.size.toString(16)
      + " prefaulted " + touched + " pages, copied " + H.done + "/" + b.length
      + " spot-check bad " + bad);
    return JSON.stringify({ step: "map", how: how, fd: fd, map: String(a),
      size: "0x" + H.size.toString(16), prefaulted: touched,
      copied: H.done, total: b.length, spotBad: bad });
  };

  H.check = function () {
    if (!H.map || !H.bin) return "nothing mapped";
    var b = H.bin, bad = 0, first = -1;
    for (var i = 0; i < b.length; i++)
      if ((p.read1(H.map.add32(i)) & 0xff) !== b[i]) {
        bad++; if (first < 0) first = i; }
    var nz = 0;
    for (var q = b.length; q < b.length + 0x4000; q += 8)
      if ((p.read4(H.map.add32(q)) >>> 0) !== 0) nz++;
    var head = ""; for (var h = 0; h < 6; h++)
      head += hx2(p.read1(H.map.add32(h)) & 0xff);
    H.ready = (bad === 0 && nz === 0 && H.done === b.length);
    L("CHECK", "compared " + b.length + " bytes: mismatch " + bad
      + (first >= 0 ? (" first 0x" + first.toString(16)) : "")
      + ", BSS non-zero " + nz + ", head " + head
      + " => READY=" + H.ready);
    return JSON.stringify({ step: "check", bytes: b.length, mismatch: bad,
      first: first, bssNonZero: nz, head: head, ready: H.ready });
  };

  H.go = function (confirm) {
    if (!H.ready) return "H4.check() has not passed";
    if (confirm !== "LAUNCH") return "pass the string LAUNCH to start it";
    // ⛔ HEN restarts SceShellUI, which kills this process, which runs
    // fdescfree, which runs the blockpool destructor 82627DA0 on every pool
    // the fire left open. On 2026-12-05 that panicked the console with
    // "failed to free DMEM: 2" AFTER a completely successful install. The
    // fire's SAFE RELEASE stage zeroes pool+0x48/+0x4C so 82627df0 takes its
    // jle and the destructor never calls 82478320. Refuse to launch until it
    // has reported SAFE-TO-DIE.
    if (window.__SR_SAFE !== true) {
      var srv = (window.__SR && window.__SR.VERDICT) || "never ran";
      L("GO", "REFUSED: safe release is " + srv);
      return "REFUSED -- the safe-release stage says " + srv
           + ". Launching now would panic the kernel at process exit.";
    }
    var pthr = libkernelBase.add32(off.k_pthread_create);
    var pb = p.read1(pthr) & 0xff;
    if (pb !== 0x55 && pb !== 0xf3)
      return "pthread_create prologue 0x" + hx2(pb) + " -- refusing";
    var hbuf = alloc(64); hbuf.u8.fill(0);
    var rc = callAddr(pthr, hbuf.addr, new int64(0, 0),
                      H.map, new int64(0, 0)).i32 | 0;
    var handle = new int64(hbuf.dv.getUint32(0, true),
                           hbuf.dv.getUint32(4, true));
    H.started = (rc === 0);
    L("GO", "pthread_create @" + pthr + " prologue 0x" + hx2(pb)
      + " rc " + rc + " handle " + handle + " entry 0x"
      + H.entry.toString(16) + " STARTED=" + H.started);
    return JSON.stringify({ step: "go", rc: rc, handle: String(handle),
      pthread: String(pthr), entry: "0x" + H.entry.toString(16),
      started: H.started, errno: rc ? E() : 0 });
  };

  return "H4 ready: H4.load() -> H4.mapit() -> H4.check() -> H4.go('LAUNCH')";
})()
