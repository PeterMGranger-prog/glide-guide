/*
 * Glide Guide — interactive hand zone map.
 * Draws a schematic hand (palmar view for flexors, dorsal view for extensors),
 * mirrored for left/right, with each tendon zone as a hoverable region, plus
 * the anatomical borders and contents of each zone.
 * window.HandMap.build(el, {system, digitType, side, onPick})
 * window.HandMap.show(el, zone, selected)
 */
(function (root) {
  'use strict';

  // ------------------------------------------------------------------ anatomy text
  var INFO = {
    flexor: {
      finger: {
        I: { name: 'Zone I', borders: 'From the FDS insertion on the middle phalanx distally to the FDP insertion at the base of the distal phalanx.', contents: 'FDP only, under the A4–A5 pulleys and distal sheath.' },
        II: { name: 'Zone II', borders: 'From the proximal edge of the A1 pulley (distal palmar crease, MCP level) to the FDS insertion on the middle phalanx.', contents: 'FDS and FDP inside the fibro-osseous flexor sheath (A1–A4 pulleys, Camper\'s chiasm).' },
        III: { name: 'Zone III', borders: 'From the distal edge of the transverse carpal ligament to the proximal edge of the A1 pulley.', contents: 'FDS and FDP, lumbrical origins, superficial palmar arch, common digital nerves and arteries.' },
        IV: { name: 'Zone IV', borders: 'Within the carpal tunnel, under the transverse carpal ligament.', contents: 'Nine flexor tendons (4 FDS, 4 FDP, FPL) and the median nerve.' },
        V: { name: 'Zone V', borders: 'From the musculotendinous junctions in the distal forearm to the proximal edge of the carpal tunnel.', contents: 'Digital flexors, FCR, FCU, PL, median and ulnar nerves, radial and ulnar arteries.' }
      },
      thumb: {
        'T-I': { name: 'Zone T-I', borders: 'Distal to the IP joint, to the FPL insertion at the base of the distal phalanx.', contents: 'FPL only.' },
        'T-II': { name: 'Zone T-II', borders: 'From the A1 pulley at the MP joint to the IP joint.', contents: 'FPL in its sheath (A1, oblique and A2 pulleys).' },
        'T-III': { name: 'Zone T-III', borders: 'From the distal edge of the carpal tunnel to the A1 pulley (the thenar eminence).', contents: 'FPL between the thenar muscles; recurrent motor branch of the median nerve nearby.' },
        'T-IV': { name: 'Zone T-IV', borders: 'Within the carpal tunnel.', contents: 'FPL with the digital flexors and the median nerve.' },
        'T-V': { name: 'Zone T-V', borders: 'Distal forearm, proximal to the carpal tunnel, to the FPL musculotendinous junction.', contents: 'FPL with forearm flexors, median nerve and radial artery.' }
      }
    },
    extensor: {
      finger: {
        I: { name: 'Zone I', borders: 'Over the DIP joint.', contents: 'Terminal tendon (conjoined lateral bands) inserting on the dorsal base of the distal phalanx.' },
        II: { name: 'Zone II', borders: 'Over the middle phalanx.', contents: 'Lateral bands converging into the terminal tendon; triangular ligament.' },
        III: { name: 'Zone III', borders: 'Over the PIP joint.', contents: 'Central slip inserting on the dorsal base of the middle phalanx; lateral bands.' },
        IV: { name: 'Zone IV', borders: 'Over the proximal phalanx.', contents: 'Broad, flat extensor mechanism: central slip and lateral bands.' },
        V: { name: 'Zone V', borders: 'Over the MCP joint.', contents: 'EDC (plus EIP/EDM), sagittal bands and extensor hood.' },
        VI: { name: 'Zone VI', borders: 'Over the metacarpals (dorsum of the hand).', contents: 'EDC, EIP and EDM tendons with the juncturae tendinum.' },
        VII: { name: 'Zone VII', borders: 'At the wrist, under the extensor retinaculum.', contents: 'The six dorsal extensor compartments.' },
        VIII: { name: 'Zone VIII', borders: 'Distal forearm, proximal to the retinaculum, to the musculotendinous junctions.', contents: 'Extensor tendons and muscle bellies; superficial radial nerve.' }
      },
      thumb: {
        'T-I': { name: 'Zone T-I', borders: 'Over the IP joint.', contents: 'EPL inserting on the base of the distal phalanx.' },
        'T-II': { name: 'Zone T-II', borders: 'Over the proximal phalanx.', contents: 'EPL (with the EPB expansion).' },
        'T-III': { name: 'Zone T-III', borders: 'Over the MP joint.', contents: 'EPL and EPB (EPB inserts at the base of the proximal phalanx); extensor hood.' },
        'T-IV': { name: 'Zone T-IV', borders: 'Over the first metacarpal.', contents: 'EPL and EPB; APL inserting at the metacarpal base.' },
        'T-V': { name: 'Zone T-V', borders: 'At the CMC joint and radial wrist.', contents: 'First compartment (APL, EPB) and EPL around Lister\'s tubercle (third compartment).' }
      }
    }
  };

  // ------------------------------------------------------------------ geometry (palmar view, right hand, thumb on viewer's right)
  var W = 310, H = 440;
  var FINGERS = [ // left to right in palmar view of a right hand
    { id: 'small', x: 64, w: 34, tip: 92 },
    { id: 'ring', x: 101, w: 37, tip: 46 },
    { id: 'long', x: 141, w: 38, tip: 28 },
    { id: 'index', x: 182, w: 37, tip: 50 }
  ];
  var BASE = 200, MCP = 214, TCL = 300, WRIST = 372;
  FINGERS.forEach(function (f) {
    var L = BASE - f.tip;
    f.pip = BASE - 0.42 * L;
    f.dip = BASE - 0.74 * L;
    f.fds = (f.pip + f.dip) / 2;
    f.cx = f.x + f.w / 2;
  });
  var LONG = FINGERS[2];
  var THUMB = { tx: 206, ty: 338, rot: 32, tip: -150, ip: -108, mp: -66 };
  var PALM = 'M62,214 C60,200 66,192 80,190 L214,190 C224,192 228,200 228,214 L232,300 C234,340 224,362 212,374 L98,374 C78,366 66,344 64,310 Z';
  var ARM = 'M96,366 L210,366 L216,' + H + ' L90,' + H + ' Z';

  function fingerRect(f) {
    var hb = f.w / 2, ht = f.w / 2 - 3.5, cx = f.cx;
    return '<path d="M' + (cx - hb) + ',232 L' + (cx - ht) + ',' + (f.tip + ht) + ' A' + ht + ',' + ht + ' 0 0 1 ' + (cx + ht) + ',' + (f.tip + ht) + ' L' + (cx + hb) + ',232 Z"/>';
  }
  // tapered thumb in its own local frame (CMC at 0,0, pointing to -y)
  var THUMB_D = 'M-22,18 C-24,-20 -20,-60 -17,-' + 133 + ' A17,17 0 0 1 17,-133 C20,-60 24,-20 22,18 Z';
  var THENAR = '<ellipse cx="199" cy="318" rx="33" ry="50" transform="rotate(-18 199 318)"/>';
  function band(x1, y1, x2, y2) { return '<rect x="' + x1 + '" y="' + y1 + '" width="' + (x2 - x1) + '" height="' + (y2 - y1) + '"/>'; }
  function perFinger(fn) { return FINGERS.map(function (f) { var r = fn(f); return band(f.x - 1, r[0], f.x + f.w + 1, r[1]); }).join(''); }
  function thumbPoint(lx, ly) {
    var a = THUMB.rot * Math.PI / 180;
    return [THUMB.tx + lx * Math.cos(a) - ly * Math.sin(a), THUMB.ty + lx * Math.sin(a) + ly * Math.cos(a)];
  }

  // zone shapes: { zone, layer: 'hand'|'thumb', svg, label:[x,y] (thumb labels in local coords) }
  function zonesFor(system, digitType) {
    var z = [];
    if (system === 'flexor' && digitType === 'finger') {
      z.push({ zone: 'I', layer: 'hand', svg: perFinger(function (f) { return [f.tip - 4, f.fds]; }), label: [LONG.cx, (LONG.tip + LONG.fds) / 2 + 4] });
      z.push({ zone: 'II', layer: 'hand', svg: perFinger(function (f) { return [f.fds, MCP]; }), label: [LONG.cx, (LONG.fds + MCP) / 2] });
      z.push({ zone: 'III', layer: 'hand', svg: band(56, MCP, 236, TCL), label: [150, (MCP + TCL) / 2] });
      z.push({ zone: 'IV', layer: 'hand', svg: band(104, TCL, 212, WRIST), label: [158, (TCL + WRIST) / 2] });
      z.push({ zone: 'V', layer: 'hand', svg: band(80, WRIST, 230, H), label: [153, (WRIST + H) / 2] });
    } else if (system === 'flexor') {
      z.push({ zone: 'T-I', layer: 'thumb', svg: band(-24, THUMB.tip - 4, 24, THUMB.ip), label: [0, (THUMB.tip + THUMB.ip) / 2 + 3] });
      z.push({ zone: 'T-II', layer: 'thumb', svg: band(-24, THUMB.ip, 24, THUMB.mp), label: [0, (THUMB.ip + THUMB.mp) / 2] });
      z.push({ zone: 'T-III', layer: 'thumb', svg: band(-24, THUMB.mp, 24, 18), label: [0, -26] });
      z.push({ zone: 'T-IV', layer: 'hand', svg: band(104, TCL, 212, WRIST), label: [150, (TCL + WRIST) / 2] });
      z.push({ zone: 'T-V', layer: 'hand', svg: band(80, WRIST, 230, H), label: [153, (WRIST + H) / 2] });
    } else if (digitType === 'finger') {
      var j = 9;
      z.push({ zone: 'I', layer: 'hand', svg: perFinger(function (f) { return [f.dip - j, f.dip + j]; }), label: [LONG.cx, LONG.dip] });
      z.push({ zone: 'II', layer: 'hand', svg: perFinger(function (f) { return [f.dip + j, f.pip - j]; }), label: [LONG.cx, (LONG.dip + LONG.pip) / 2] });
      z.push({ zone: 'III', layer: 'hand', svg: perFinger(function (f) { return [f.pip - j, f.pip + j]; }), label: [LONG.cx, LONG.pip] });
      z.push({ zone: 'IV', layer: 'hand', svg: perFinger(function (f) { return [f.pip + j, MCP - 12]; }), label: [LONG.cx, (LONG.pip + j + MCP - 12) / 2] });
      z.push({ zone: 'V', layer: 'hand', svg: band(56, MCP - 12, 236, MCP + 12), label: [LONG.cx, MCP] });
      z.push({ zone: 'VI', layer: 'hand', svg: band(56, MCP + 12, 236, WRIST - 8), label: [150, (MCP + WRIST) / 2] });
      z.push({ zone: 'VII', layer: 'hand', svg: band(70, WRIST - 8, 236, WRIST + 22), label: [153, WRIST + 7] });
      z.push({ zone: 'VIII', layer: 'hand', svg: band(70, WRIST + 22, 236, H), label: [153, (WRIST + 22 + H) / 2] });
    } else {
      z.push({ zone: 'T-I', layer: 'thumb', svg: band(-24, THUMB.ip - 10, 24, THUMB.ip + 10), label: [0, THUMB.ip] });
      z.push({ zone: 'T-II', layer: 'thumb', svg: band(-24, THUMB.ip + 10, 24, THUMB.mp - 10), label: [0, (THUMB.ip + THUMB.mp) / 2] });
      z.push({ zone: 'T-III', layer: 'thumb', svg: band(-24, THUMB.mp - 10, 24, THUMB.mp + 10), label: [0, THUMB.mp] });
      z.push({ zone: 'T-IV', layer: 'thumb', svg: band(-24, THUMB.mp + 10, 24, -14), label: [0, (THUMB.mp + 10 - 14) / 2] });
      z.push({ zone: 'T-V', layer: 'thumb', svg: band(-24, -14, 24, 18), label: [0, 2] });
    }
    return z;
  }

  function build(el, cfg) {
    var dorsal = cfg.system === 'extensor';
    var left = cfg.side === 'L';
    // palmar right & dorsal left show the thumb on the viewer's right (the drawing's native orientation)
    var mirror = dorsal !== left;
    var zones = zonesFor(cfg.system, cfg.digitType);
    var thumbMode = cfg.digitType === 'thumb';
    var mx = function (x) { return mirror ? W - x : x; };

    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + (dorsal ? 'Dorsal' : 'Palmar') + ' view of the ' + (left ? 'left' : 'right') + ' hand with tendon zones">';
    s += '<defs><clipPath id="hm-hand">' + PALM.replace(/^/, '<path d="') + '"/><path d="' + ARM + '"/>' + FINGERS.map(fingerRect).join('') + '</clipPath>' +
      '<clipPath id="hm-thumb"><path d="' + THUMB_D + '"/></clipPath><clipPath id="hm-thenar">' + THENAR + '</clipPath></defs>';
    s += '<g' + (mirror ? ' transform="translate(' + W + ',0) scale(-1,1)"' : '') + '>';
    // skin
    s += '<g class="hm-skin"><path d="' + ARM + '"/><path d="' + PALM + '"/>' + FINGERS.map(fingerRect).join('') + '</g>';
    if (!dorsal) s += '<g class="hm-thenar">' + THENAR + '</g>';
    // thenar pad belongs to flexor zone T-III
    if (!dorsal && thumbMode) s += '<g clip-path="url(#hm-thenar)"><g class="z" data-zone="T-III">' + band(150, 250, 250, 380) + '</g></g>';
    // hand-layer zones (fingers, palm, wrist, forearm)
    s += '<g clip-path="url(#hm-hand)">' + zones.filter(function (z) { return z.layer === 'hand'; }).map(function (z, i) {
      return '<g class="z' + (i % 2 ? ' alt' : '') + '" data-zone="' + z.zone + '">' + z.svg + '</g>';
    }).join('') + '</g>';
    // creases / nails
    s += '<g class="hm-crease">' + FINGERS.map(function (f) {
      return '<path d="M' + (f.x + 7) + ',' + f.pip + ' h' + (f.w - 14) + ' M' + (f.x + 8) + ',' + f.dip + ' h' + (f.w - 16) + '"/>';
    }).join('') + (dorsal ? '' : '<path d="M70,' + (MCP - 2) + ' Q140,' + (MCP + 10) + ' 222,' + (MCP - 6) + '"/>') + '</g>';
    if (dorsal) s += '<g class="hm-nail">' + FINGERS.map(function (f) { return '<rect x="' + (f.x + 9) + '" y="' + (f.tip + 7) + '" width="' + (f.w - 18) + '" height="20" rx="7"/>'; }).join('') + '</g>';
    // thumb (drawn over the palm)
    s += '<g transform="translate(' + THUMB.tx + ',' + THUMB.ty + ') rotate(' + THUMB.rot + ')">';
    s += '<path class="hm-skin" d="' + THUMB_D + '"/>';
    s += '<g clip-path="url(#hm-thumb)">' + zones.filter(function (z) { return z.layer === 'thumb'; }).map(function (z, i) {
      return '<g class="z' + (i % 2 ? ' alt' : '') + '" data-zone="' + z.zone + '">' + z.svg + '</g>';
    }).join('') + '</g>';
    s += '<path class="hm-crease" d="M-13,' + THUMB.ip + ' h26 M-14,' + THUMB.mp + ' h28"/>';
    if (dorsal) s += '<rect class="hm-nail" x="-11" y="' + (THUMB.tip + 7) + '" width="22" height="19" rx="7"/>';
    s += '<path class="hm-outline" d="' + THUMB_D + '"/>';
    s += '</g>';
    // dim the digits that aren't in play
    if (thumbMode) s += '<g class="hm-dim">' + FINGERS.map(fingerRect).join('') + '</g>';
    s += '</g>';
    // labels (outside the mirrored group so text reads correctly)
    s += '<g class="hm-labels">' + zones.map(function (z) {
      var p = z.layer === 'thumb' ? thumbPoint(z.label[0], z.label[1]) : z.label;
      return '<text data-zone="' + z.zone + '" x="' + mx(p[0]).toFixed(1) + '" y="' + (p[1] + 3.5).toFixed(1) + '">' + z.zone.replace('T-', '') + '</text>';
    }).join('') + '</g>';
    s += '</svg>';

    el.innerHTML = '<div class="hm-fig">' + s + '<div class="hm-cap">' + (dorsal ? 'Dorsal' : 'Palmar') + ' view · ' + (left ? 'left' : 'right') + ' hand</div></div><div class="hm-info" aria-live="polite"></div>';
    el.dataset.system = cfg.system;
    el.dataset.digit = cfg.digitType;

    var svg = el.querySelector('svg');
    svg.addEventListener('pointerover', function (e) {
      var g = e.target.closest('[data-zone]');
      if (g && cfg.onHover) cfg.onHover(g.getAttribute('data-zone'));
    });
    svg.addEventListener('pointerleave', function () { if (cfg.onHover) cfg.onHover(null); });
    svg.addEventListener('click', function (e) {
      var g = e.target.closest('[data-zone]');
      if (g && cfg.onPick) cfg.onPick(g.getAttribute('data-zone'));
    });
  }

  function show(el, zone, selected) {
    var z = zone || selected;
    el.querySelectorAll('[data-zone]').forEach(function (n) {
      var id = n.getAttribute('data-zone');
      n.classList.toggle('on', id === z);
      n.classList.toggle('sel', id === selected && id !== z);
    });
    var info = ((INFO[el.dataset.system] || {})[el.dataset.digit === 'thumb' ? 'thumb' : 'finger'] || {})[z];
    var box = el.querySelector('.hm-info');
    if (!box) return;
    if (!info) { box.innerHTML = ''; return; }
    var sys = el.dataset.system === 'flexor' ? 'Flexor' : 'Extensor';
    box.innerHTML =
      '<div class="hm-title"><span class="hm-chip">' + info.name + '</span><span class="hm-sys">' + sys + (el.dataset.digit === 'thumb' ? ' · thumb' : '') + '</span>' +
      (zone && zone !== selected ? '<span class="hm-prev">Preview</span>' : '<span class="hm-selected">Selected</span>') + '</div>' +
      '<dl><dt>Borders</dt><dd>' + info.borders + '</dd><dt>Contents</dt><dd>' + info.contents + '</dd></dl>';
  }

  root.HandMap = { build: build, show: show, INFO: INFO };
})(this);
