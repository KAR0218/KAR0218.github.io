const logger = {
  verbose: true,

  init() {
    this.console = document.getElementById('console');
    this.liveLog = document.getElementById('liveLog');
    if (this.liveLog) this.liveLog.textContent = 'Starting WebKit...';
  },
  info(msg) {
    this.log('[+]', msg);
  },
  error(msg) {
    this.log('[-]', msg);
  },
  debug(msg) {
    if (this.verbose) this.log('[*]', msg);
  },
  log(prefix, msg) {
    // Always replace the previous message. Never append or create log history.
    const message = String(msg).replace(/\s+/g, ' ').trim();
    const line = `${prefix} ${message}`;
    if (this.liveLog) {
      this.liveLog.textContent = line;
      this.liveLog.title = line;
    }
  },
};

window.onerror = function (message, source, line, column, error) {
  let msg = message;

  if (error && error.stack) {
    msg += `\n${error.stack}`;
  } else {
    msg += `\n@${source}:${line}:${column}`;
  }

  logger.error(msg);
  return true;
};

window.onunhandledrejection = function (event) {
  const err = event.reason;

  let msg = err && err.message ? err.message : String(err);

  if (err && err.stack) {
    msg += `\n${err.stack}`;
  }

  logger.error(msg);
};

function load_script(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = () => {
      reject(new Error(`Failed to load script: ${src}`));
    };
    document.head.appendChild(script);
  });
}

async function load_file(src) {
  const res = await fetch(src);

  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${src}`);
  }

  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

// Standalone PS5 ELF sender. This replaces the former on-page Payload Manager.
const PAYLOAD_PORT = 9021;
const PAYLOAD_CHUNK_SIZE = 0x4000;
let payloadConnectSyscall = null;

function makePayloadSockaddr() {
  const sockaddr = mem.alloc(16);
  const view = arw.view(sockaddr);
  view.setUint8(0, 16);                 // sin_len
  view.setUint8(1, 2);                  // AF_INET
  view.setUint16(2, 0x3d23, true);       // htons(9021)
  view.setUint32(4, 0x0100007f, true);   // 127.0.0.1
  return sockaddr;
}

async function waitForElfLoader(maxAttempts = 20) {
  logger.info('Waiting for ELF Loader on 127.0.0.1:' + PAYLOAD_PORT + '...');

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let fd = -1;
    const sockaddr = makePayloadSockaddr();
    try {
      fd = fn.socket.invoke(2, 1, 0); // AF_INET, SOCK_STREAM
      if (fd >= 0) {
        if (!payloadConnectSyscall) {
          payloadConnectSyscall = new NativeFunction(0x62, 'number');
        }
        if (payloadConnectSyscall.invoke(fd, sockaddr, 16) === 0) {
          logger.info('ELF Loader is ready.');
          return;
        }
      }
    } finally {
      if (fd >= 0) {
        try { fn.close.invoke(fd); } catch (error) {}
      }
      try { mem.free(sockaddr); } catch (error) {}
    }

    if (attempt < maxAttempts) {
      logger.info('ELF Loader not ready (' + attempt + '/' + maxAttempts + ')');
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }

  throw new Error('ELF Loader did not become available on port ' + PAYLOAD_PORT);
}

async function sendPayloadElf(filename) {
  if (filename !== 'pldmgr_v0.6.6.elf') {
    throw new Error('Unexpected payload filename');
  }

  const bytes = await load_file('payloads/' + filename);
  if (bytes.length < 4 || bytes[0] !== 0x7f || bytes[1] !== 0x45 ||
      bytes[2] !== 0x4c || bytes[3] !== 0x46) {
    throw new Error(filename + ' is not a valid ELF file');
  }

  // Keep bytes alive while the backing memory is used by write().
  const payloadAddress = bytes.buffer.data();
  const sockaddr = makePayloadSockaddr();
  let fd = -1;

  try {
    fd = fn.socket.invoke(2, 1, 0); // AF_INET, SOCK_STREAM
    if (fd < 0) throw new SyscallError('socket() failed');

    if (!payloadConnectSyscall) {
      payloadConnectSyscall = new NativeFunction(0x62, 'number');
    }
    if (payloadConnectSyscall.invoke(fd, sockaddr, 16) === -1) {
      throw new SyscallError('connect() to ELF Loader port ' + PAYLOAD_PORT + ' failed');
    }

    let offset = 0;
    while (offset < bytes.length) {
      const amount = Math.min(PAYLOAD_CHUNK_SIZE, bytes.length - offset);
      const written = fn.write.invoke(fd, payloadAddress.add(offset), amount).i;
      if (written <= 0) {
        throw new SyscallError('write() failed while sending ' + filename);
      }
      offset += written;
    }

    return bytes.length;
  } finally {
    if (fd >= 0) {
      try { fn.close.invoke(fd); } catch (error) {}
    }
    try { mem.free(sockaddr); } catch (error) {}
  }
}

async function main() {
  await load_script('src/misc.js');

  version.init();

  switch (version.console) {
    case 4:
      await load_script('src/ps4/impl.js');
      break;
    case 5:
      await load_script('src/ps5/impl.js');
      break;
    default:
      throw new Error(`Unsupported console ${version.console}`);
  }

  await load_script('src/userland.js');
  await userland_main();

  await load_script('src/kernel.js');
  await kernel_main();

  // Launch the Payload Manager directly after the PS5 jailbreak.
  // No payload list, menu script, or UI is involved.
  if (version.console === 5) {
    try {
      logger.info('Jailbreak stage complete. Preparing Payload Manager...');
      await waitForElfLoader();
      const byteCount = await sendPayloadElf('pldmgr_v0.6.6.elf');
      logger.info('DONE - Payload Manager sent successfully (' + byteCount + ' bytes)');
    } catch (error) {
      logger.error('Payload Manager launch failed: ' +
        (error && error.message ? error.message : error));
    }
  }
}

logger.init();
main();
