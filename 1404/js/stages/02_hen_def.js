(function () {
  // H4 -- generic 14.04 payload loader.
  // The payload file path is supplied exclusively by index.html through
  // window.__gr1404Config.payloadUrl. No binary allowlist is applied.
  var H = { bin: null, map: null, fd: -1, size: 0, done: 0,
            ready: false, started: false, entry: 0, chunks: 0, kind: "hen" };
  var PAGE = 0x1000, BSS_GUARD = 0x4000;
  window.H4 = H;

  var CH = 0x10000;
  function L(tag, d){
    try {
      if (typeof window.__gr1404Log === "function")
        window.__gr1404Log("H4-" + tag, d == null ? "" : d);
    } catch (e) { }
  }
  function hx2(v){ return (v < 16 ? "0" : "") + v.toString(16); }
  function E(){ var r = callAddr(libkernelBase.add32(off.k__error));
                return p.read4(new int64(r.lo, r.hi)) | 0; }


  H.load = function (kind) {
    kind = String(kind || "payload");
    H.kind = kind;
    var cfg = window.__gr1404Config || {};
    var url = cfg.payloadUrl;
    if (typeof url !== "string" || !url.length)
      return Promise.reject(new Error("payloadUrl is not defined in index.html"));

    // Async binary transfer: avoid responseText + per-byte character conversion.
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest(), settled = false, lastProgress = 0;
      function fail(message) {
        if (settled) return;
        settled = true;
        try { x.abort(); } catch (e) { }
        reject(new Error(message));
      }
      x.open("GET", url, true);
      x.responseType = "arraybuffer";
      x.timeout = 120000;
      x.onprogress = function (ev) {
        if (ev && ev.lengthComputable &&
            (ev.loaded - lastProgress >= 0x100000 || ev.loaded === ev.total)) {
          lastProgress = ev.loaded;
          L("PROGRESS", ev.loaded + "/" + ev.total + " bytes");
        }
      };
      x.onerror = function () { fail("Payload request failed (network error): " + url); };
      x.ontimeout = function () { fail("Payload request timed out after 120s: " + url); };
      x.onabort = function () { fail("Payload request was aborted: " + url); };
      x.onload = function () {
        if (settled) return;
        if (x.status !== 200 && x.status !== 0) {
          fail("Payload request failed: HTTP " + x.status + " (" + url + ")");
          return;
        }
        if (!(x.response instanceof ArrayBuffer) || !x.response.byteLength) {
          fail("Payload is empty or browser did not return an ArrayBuffer: " + url);
          return;
        }
        var b = new Uint8Array(x.response), n = b.byteLength;
        H.bin = b;
        // Reserve the binary plus the existing zero-filled BSS verification tail.
        H.size = Math.ceil((n + BSS_GUARD) / PAGE) * PAGE;
        var rel = (b[1] | (b[2] << 8) | (b[3] << 16) | (b[4] << 24)) | 0;
        H.entry = (5 + rel) >>> 0;
        H.chunks = Math.ceil(n / CH);
        var sum = 0;
        for (var j = 0; j < n; j++) sum = (sum + b[j]) >>> 0;
        var head = "";
        for (var k = 0; k < Math.min(6, n); k++) head += hx2(b[k]);
        H.sum = sum;
        H.done = 0; H.ready = false; H.map = null;
        L("LOAD", "kind=" + kind + " url=" + url + " status=" + x.status
          + " len " + n + " mapSize 0x" + H.size.toString(16)
          + " head " + head + " entry 0x" + H.entry.toString(16)
          + " chunks " + H.chunks + " sum 0x" + sum.toString(16)
          + " loaded (async ArrayBuffer)");
        settled = true;
        resolve(JSON.stringify({ step: "load", kind: kind, url: url,
          status: x.status, bytes: n, mapSize: H.size,
          head: head, entry: "0x" + H.entry.toString(16), chunks: H.chunks,
          sum: "0x" + sum.toString(16), passed: true, validation: "none" }));
      };
      try { x.send(null); }
      catch (e) { fail("Payload request could not start: " + (e && e.message ? e.message : e)); }
    });
  };

  // NOTE: the METHOD is mapit(); H.map stays the ADDRESS.
  // Naming both `map` made H.check() dereference a function
  // whenever it ran before the mapping existed.
  H.mapit = function () {
    if (!H.bin || !H.size) return "run H4.load() first";
    if (H.map) return "already mapped at " + H.map;
    if (H.size < H.bin.length + BSS_GUARD || (H.size % PAGE) !== 0)
      return "invalid dynamic mapping size";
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
