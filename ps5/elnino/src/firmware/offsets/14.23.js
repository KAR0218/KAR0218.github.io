// PS5 firmware 14.23 candidate: 14.20-derived offsets used in one successful
// 14.23 full-chain run. calibrated:false means unused entries remain unverified.
// wk_client_ap is the FontFace wrapper vtable measured by V158A on 14.20.
// wk_ret is the shared empty vtable-slot function measured on 14.20 (V157M).
// wk_fake_client_vtable (CSSFontFaceSet), wk_function_ap and
// wk_function_slot2 are measured on 14.20 (V157C r5).
//
// The 14.20 WebKit image is the 14.10 image shifted by +0x4020000 relative to the
// V-derived module base (claim #565): the measured empty stub is module+0x4021750
// while 14.10 wk_ret is 0x1750. All 14.10 text RVAs below include that bias.
// Data/GOT offsets are already in the same module-relative convention (measured).
// There are no trusted 14.20 libkernel symbols; the syscall gadget is discovered
// from the libkernel GOT cluster at runtime in boot.js.

//#region 14.23 candidate
const OFFSETS = {
  firmware: '14.23',
  calibrated: false,

  wk_client_ap: 0x726db90,
  // FontFace vtable slot 4 (fontPropertyChanged, empty base Client method): measured 2026-12-14
  // as slot4 of 0x726db90; same RVA as the CallableWrapper vtable slot 0 empty function (#478).
  wk_client_font_property_changed: 0x4021750,
  // K1 two-field CallableWrapper vtable (claim #567): slot2 is the verified
  // call-[W+0x10]([W+8]) thunk at module+0x4800e00. (The real observer wrapper
  // at 0x716a6f0 is separately validated in fontranges-entry.js.)
  wk_function_ap: 0x7162570,
  wk_function_slot2: 0x4800e00,
  wk_fake_client_vtable: 0x726d908,
  wk_pivot: 0x6ad821e,
  wk_capture: 0x6ad81fb,
  wk_ret: 0x4021750,
  wk_pop_rax_ret: 0x405c71e,
  wk_pop_rdi_ret: 0x40488b2,
  wk_pop_rsi_ret: 0x403ee7a,
  wk_pop_rdx_ret: 0x42b420c,
  wk_pop_rcx_ret: 0x40a0537,
  wk_pop_r8_ret: 0x40ace1c,
  wk_pop_r9_ret: 0x40a0536,
  wk_store_rax_ret: 0x40585af,
  wk_pop_rsp_ret: 0x40c1488,
};
//#endregion
