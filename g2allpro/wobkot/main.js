const SHOW_LOG = /[?&]log=1(?:&|$)/.test(location.search);

const logger = {
  verbose: SHOW_LOG,

  init() {
    this.console = document.getElementById('console');
    // Hide console completely. Enable with ?log=1
    if (!SHOW_LOG) {
      try {
        if (this.console) {
          this.console.setAttribute(
            'style',
            'position:absolute;left:-9999px;top:-9999px;width:1px;height:1px;' +
              'overflow:hidden;opacity:0;pointer-events:none;',
          );
        }
      } catch (e) {}
    }
  },
  info(msg) {
    this.log('[+]', String(msg));
  },
  error(msg) {
    this.log('[-]', String(msg));
  },
  debug(msg) {
    if (this.verbose) this.log('[*]', String(msg));
  },
  log(prefix, msg) {
    if (!SHOW_LOG || !this.console) return;
    this.console.append(prefix + ' ' + String(msg).replace(/\n/g, '\n' + prefix + ' ') + '\n');
    this.console.scrollTop = this.console.scrollHeight;
  },
};

function hostOk() {
  var m = document.getElementById("msgs") || document.getElementById("msg");
  if (m) m.innerHTML = "Payload Loaded ...";
}
function hostFail() {
  var m = document.getElementById("msgs") || document.getElementById("msg");
  if (m) {
    m.innerHTML = "Failed to Load! Restart Your Console ...";
    m.style.color = "yellow";
  }
}
function hostAlready() {
  var m = document.getElementById("msgs") || document.getElementById("msg");
  if (m) m.innerHTML = "GoldHEN is Already Loaded ...";
}

window.onerror = function (message, source, line, column, error) {
  var msg = message;
  if (error && error.stack) msg += '\n' + error.stack;
  else msg += '\n@' + source + ':' + line + ':' + column;
  logger.error(msg);
  hostFail();
  return true;
};

window.onunhandledrejection = function (event) {
  var err = event.reason;
  var msg = err && err.message ? err.message : String(err);
  if (err && err.stack) msg += '\n' + err.stack;
  logger.error(msg);
  hostFail();
};

function load_script(src) {
  return new Promise(function (resolve, reject) {
    var script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = function () {
      reject(new Error('Failed to load script: ' + src));
    };
    document.head.appendChild(script);
  });
}

async function load_file(src) {
  var res = await fetch(src);
  if (!res.ok) {
    throw new Error('HTTP ' + res.status + ': ' + src);
  }
  var buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

async function main() {
  try {
    await new Promise(function (r) { setTimeout(r, 100); });
    await load_script('wobkot/misc.js');

    version.init();

    switch (version.console) {
      case 4:
        await load_script('wobkot/ps4/impl.js');
        break;
      case 5:
        await load_script('wobkot/ps5/impl.js');
        break;
      default:
        throw new Error('Unsupported console ' + version.console);
    }

    await load_script('wobkot/userland.js');
    await userland_main();

    await load_script('wobkot/kernel.js');
    await kernel_main();
  } catch (e) {
    logger.error((e && e.message) || String(e));
    hostFail();
  }
}

logger.init();
main();
