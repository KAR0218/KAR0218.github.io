// PS5 firmware 14.40 offsets, measured on retail 14.40.
// The kernel is shared with 14.23 and libkernel_web keeps its offsets.
// The fast path does not use capture, r8/r9, rsp or mov gadgets; those
// entries hold wk_ret until measured.

//#region 14.40
const OFFSETS = {
  firmware: '14.40',
  calibrated: true,

  wk_client_ap: 0x3265bd0,
  wk_client_font_property_changed: 0x2bc4,
  wk_function_ap: 0x315a570,
  wk_function_slot2: 0x7efd70,
  wk_fake_client_vtable: 0x3265948,
  wk_pivot: 0x2acc47e,
  wk_capture: 0x2bc4,
  wk_ret: 0x2bc4,
  wk_pop_rax_ret: 0x2bc3,
  wk_pop_rdi_ret: 0x26d19,
  wk_pop_rsi_ret: 0xdaa,
  wk_pop_rdx_ret: 0x90362,
  wk_pop_rcx_ret: 0x49797,
  wk_pop_r8_ret: 0x2bc4,
  wk_pop_r9_ret: 0x2bc4,
  wk_store_rax_ret: 0x413da,
  wk_pop_rsp_ret: 0x2bc4,
  wk_mov_rax_ptr_rdi: 0x2bc4,
  wk_mov_rdi_rax: 0x2bc4,
  wk_mov_rdx_rax: 0x2bc4,
  wk_errno_got: 0x336a3c0,
  wk_strerror_got: 0x336a3e0,
  lk_errno: 0xf890,
  lk_close: 0x1c500,
  lk_umtx_op: 0x1d740,
  lk_notify: 0x49a0,
  lc_strerror: 0x0,
};
//#endregion
