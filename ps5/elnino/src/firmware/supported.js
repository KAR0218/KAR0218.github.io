// Supported PS5 firmware versions for ElNino.
//
// Edit this list to add or remove firmwares. Each entry must be the
// dotted version string exactly as detected from the console user-agent
// (major.minor, minor as two hex digits) — e.g. '14.22', '14.23'.
//
// For a firmware to actually run, matching offset and calibration files
// must also exist:
//   src/firmware/offsets/<version>.js
//   src/firmware/calibration/<version>.js
const SUPPORTED_FIRMWARES = ['14.00', '14.10', '14.20', '14.22', '14.23', '14.40', '14.42'];
