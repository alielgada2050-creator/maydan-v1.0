// ================= 02 · animated header scene (original): transmission towers in perspective, cables with flowing current =================
// Pure SVG + CSS (transform / stroke-dashoffset only), no video file, no network. Stops under prefers-reduced-motion.
function towerScene() {
  const G = 560; const T = [[70, 1.75], [430, 1.15], [700, 0.8], [880, 0.58], [1020, 0.43], [1125, 0.32]];
  // tower drawn in a 100 × 300 box; arm tips at y = 62 (x 0 / 100) and y = 112 (x 12 / 88)
  const tips = (x, s) => [[x, G - 300 * s + 62 * s], [x + 100 * s, G - 300 * s + 62 * s], [x + 12 * s, G - 300 * s + 112 * s], [x + 88 * s, G - 300 * s + 112 * s]];
  let cab = ''; let flow = '';
  for (let i = 0; i < T.length - 1; i++) {
    const a = tips(T[i][0], T[i][1]), b = tips(T[i + 1][0], T[i + 1][1]);
    for (let k = 0; k < 4; k++) {
      const [x1, y1] = a[k], [x2, y2] = b[k]; const sag = 26 + (x2 - x1) * 0.06; const d = 'M' + x1.toFixed(1) + ' ' + y1.toFixed(1) + ' Q' + ((x1 + x2) / 2).toFixed(1) + ' ' + (Math.max(y1, y2) + sag).toFixed(1) + ' ' + x2.toFixed(1) + ' ' + y2.toFixed(1);
      cab += '<path d="' + d + '"/>'; if (k === 1 || k === 2) flow += '<path d="' + d + '" style="animation-delay:-' + ((i * 1.3 + k * 0.7) % 4).toFixed(1) + 's"/>';
    }
  }
  const tw = T.map(([x, s], i) => '<use href="#scn-t" width="100" height="300" transform="translate(' + x + ' ' + (G - 300 * s).toFixed(1) + ') scale(' + s + ')" opacity="' + (1 - i * 0.12).toFixed(2) + '"/>').join('');
  return new Safe('<svg class="scn" viewBox="0 0 1200 600" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false"><defs>'
    + '<symbol id="scn-t" viewBox="0 0 100 300" overflow="visible"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" vector-effect="non-scaling-stroke">'
    + '<path d="M22 300 L44 40 L50 0 L56 40 L78 300"/><path d="M0 62 H100 M12 112 H88 M44 40 L0 62 M56 40 L100 62 M38 92 L12 112 M62 92 L88 112"/>'
    + '<path d="M44 40 L60 90 L40 140 L66 200 L33 260 L78 300 M56 40 L40 90 L60 140 L34 200 L67 260 L22 300 M38 92 H62 M35 140 H65 M31 200 H69 M27 260 H73"/></g></symbol>'
    + '<radialGradient id="scn-glow" cx="78%" cy="40%" r="60%"><stop offset="0" stop-color="#7DD3FC" stop-opacity=".22"/><stop offset="1" stop-color="#7DD3FC" stop-opacity="0"/></radialGradient>'
    + '<linearGradient id="scn-fog" x1="0" y1="0" x2="0" y2="1"><stop offset=".55" stop-color="#0A1A2F" stop-opacity="0"/><stop offset="1" stop-color="#0A1A2F" stop-opacity=".85"/></linearGradient></defs>'
    + '<rect width="1200" height="600" fill="url(#scn-glow)"/><g class="scn-world"><g class="scn-tw">' + tw + '</g><g class="scn-cab">' + cab + '</g><g class="scn-flow">' + flow + '</g>'
    + '<path class="scn-ground" d="M-100 ' + G + ' H1300"/></g><rect width="1200" height="600" fill="url(#scn-fog)"/></svg>');
}
