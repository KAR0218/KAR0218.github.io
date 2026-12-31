// PS5 firmware 14.10 offsets: verified against dump/14.10 (Neko.1400).
// libkernel offsets aligned with 14.00 (same libkernel build, confirmed by
// runtime LK_PROBE: errno_ptr & 0xfff = 0x890 matches 14.00 lk_errno 0xf890).

//#region 14.10
const OFFSETS = {
  firmware: '14.10',
  calibrated: false,

  wk_client_ap: 0x324db28,
  wk_function_ap: 0x3145ab0,
  wk_function_slot2: 0x7e0b60,
  wk_fake_client_vtable: 0x324d8a0,
  wk_pivot: 0x2ab821e,
  wk_capture: 0x2ab81fb,
  wk_ret: 0x1750,
  wk_client_font_property_changed: 0x1750, // = wk_ret (shared empty vtable stub); required by elnino chain
  wk_pop_rax_ret: 0x3c71e,
  wk_pop_rdi_ret: 0x288b2,
  wk_pop_rsi_ret: 0x1ee7a,
  wk_pop_rdx_ret: 0x29420c,
  wk_pop_rcx_ret: 0x80537,
  wk_pop_r8_ret: 0x8ce1c,
  wk_pop_r9_ret: 0x80536,
  wk_store_rax_ret: 0x385af,
  wk_pop_rsp_ret: 0xa1488,
  // Shared with 14.00: NKWebKit LOAD segments are byte-identical, and the
  // libkernel build matches (LK_PROBE errno 0x890). Required by boot.js.
  wk_mov_rax_ptr_rdi: 0x9b7e7,
  wk_mov_rdi_rax: 0x205b80b,
  wk_mov_rdx_rax: 0x2431255,
  wk_errno_got: 0x3352240,
  wk_strerror_got: 0x3352260,
  lk_errno: 0xf890,
  lk_close: 0x1c500,
  lk_umtx_op: 0x1d740,
  lk_notify: 0x49a0,
  lc_strerror: 0x0, // unused: libc_strerror is read from wk_strerror_got
};
//#endregion
