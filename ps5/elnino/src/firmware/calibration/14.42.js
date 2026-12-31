// PS5 firmware 14.40 PROBE PLACEHOLDER — 14.23-derived heap-groom geometry so
// the WebKit stage can attempt the groom on 14.40 and report CAL data through
// the beacon channel. calibrated:false means the geometry has not been
// independently mapped for this firmware.
const GEOMETRY = {
  firmware: '14.42',
  calibrated: false,
  early_string_index: 1514,
  early_dash_index: 1518,
  stage_bias_cells: 11,
  winner_anchor: 41,
  expected: null,
};
