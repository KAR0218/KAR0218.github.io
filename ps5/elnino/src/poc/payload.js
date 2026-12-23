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
  // boot.js prepends getpid. The lseek call uses three non-zero/controlled arguments on a
  // deliberately invalid fd: it must return -1 (EBADF) without touching memory, proving that
  // the ROP register setup and the runtime-discovered libkernel syscall gadget work on 14.20.
  return [poc_syscall(SYSCALL.lseek, [0x7fffffff, 0x1000, 0])];
}
