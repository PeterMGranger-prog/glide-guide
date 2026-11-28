/* UI layer for the tendon protocol engine. No storage, no network. */
(function () {
  'use strict';
  var E = window.TendonEngine;
  var form = document.getElementById('form');
  var $ = function (id) { return document.getElementById(id); };
  var plan = null, lastInput = null;

  var DISTAL_FLEX = ['I', 'II', 'III', 'T-I', 'T-II', 'T-III'];
  var RELEVANT = {
    dnerve: function (i) { return i.system === 'flexor' && DISTAL_FLEX.indexOf(i.zone) >= 0; },
    dnerveTension: function (i) { return i.system === 'flexor' && i.digitType === 'finger' && DISTAL_FLEX.indexOf(i.zone) >= 0 && val('dnerve'); },
    median: function (i) { return i.system === 'flexor' && ['IV', 'V', 'T-IV', 'T-V'].indexOf(i.zone) >= 0; },
    ulnar: function (i) { return i.system === 'flexor' && ['IV', 'V', 'T-IV', 'T-V'].indexOf(i.zone) >= 0; },
    sensoryDorsal: function (i) { return i.system === 'extensor' && ['VI', 'VII', 'VIII', 'T-IV', 'T-V'].indexOf(i.zone) >= 0; },
    dartery: function (i) { return i.system === 'flexor' && DISTAL_FLEX.indexOf(i.zone) >= 0; },
    revasc: function () { return true; },
    fxStable: function () { return true; },
    fxUnstable: function () { return true; },
    pulley: function (i) { return i.system === 'flexor' && ['I', 'II', 'T-I', 'T-II'].indexOf(i.zone) >= 0; },
    graftFlap: function () { return true; },
    fightBite: function (i) { return i.system === 'extensor' && ['III', 'V'].indexOf(i.zone) >= 0; }
  };

  function val(name) {
    var els = form.elements[name];
    if (!els) return null;
    if (els.type === 'checkbox') return els.checked;
    if (els.length !== undefined && els.tagName !== 'SELECT') {
      for (var k = 0; k < els.length; k++) if (els[k].checked) return els[k].value;
      return null;
    }
    return els.value;
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function todayIso() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  // ---------- build dynamic controls
  // Digit chips: Thumb first (anatomical order), then the fingers. Thumb is exclusive of the fingers
  // because thumb zones and protocols differ.
  [{ id: 'thumb', label: 'Thumb' }].concat(E.FINGERS).forEach(function (f) {
    var l = document.createElement('label');
    l.innerHTML = '<input type="checkbox" name="finger" value="' + f.id + '"' + (f.id === 'index' ? ' checked' : '') + '><span>' + f.label + '</span>';
    $('fingers').appendChild(l);
  });
  function digitType() { return form.querySelector('input[name=finger][value=thumb]').checked ? 'thumb' : 'finger'; }

  function fillSelect(sel, options, keep) {
    var prev = keep ? sel.value : null;
    sel.innerHTML = options.map(function (o) { return '<option value="' + esc(o.value) + '">' + esc(o.text) + '</option>'; }).join('');
    if (prev && options.some(function (o) { return o.value === prev; })) sel.value = prev;
  }

  // ---------- zone selector (segmented buttons) + interactive hand map
  var hoverZone = null;
  function zoneVal() { return val('zone'); }
  function refreshZones() {
    var zs = E.ZONES[val('system')][digitType() === 'thumb' ? 'thumb' : 'finger'];
    var prev = zoneVal();
    // keep a sensible default: zone II flexor, zone V extensor
    if (!zs.some(function (z) { return z.id === prev; })) {
      prev = val('system') === 'flexor' ? (digitType() === 'thumb' ? 'T-II' : 'II') : (digitType() === 'thumb' ? 'T-III' : 'V');
    }
    var seg = $('zoneSeg');
    seg.innerHTML = zs.map(function (z) {
      return '<label title="' + esc(z.label + ' — ' + z.desc) + '"><input type="radio" name="zone" value="' + esc(z.id) + '" aria-label="' + esc(z.label + ', ' + z.desc) + '"><span>' + esc(z.id) + '</span></label>';
    }).join('');
    seg.style.setProperty('--n', zs.length);
    seg.querySelector('input[value="' + prev + '"]').checked = true;
    buildMap();
  }
  function buildMap() {
    var el = $('handmap');
    window.HandMap.build(el, {
      system: val('system'), digitType: digitType(), side: val('side'),
      onHover: function (z) { hoverZone = z; window.HandMap.show(el, hoverZone, zoneVal()); },
      onPick: function (z) {
        var r = $('zoneSeg').querySelector('input[value="' + z + '"]');
        if (r && !r.checked) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
      }
    });
    window.HandMap.show(el, null, zoneVal());
  }
  // hovering or focusing a zone button previews it on the map
  $('zoneSeg').addEventListener('pointerover', function (e) {
    var l = e.target.closest('label'); if (!l) return;
    hoverZone = l.querySelector('input').value; window.HandMap.show($('handmap'), hoverZone, zoneVal());
  });
  $('zoneSeg').addEventListener('pointerleave', function () { hoverZone = null; window.HandMap.show($('handmap'), null, zoneVal()); });
  $('zoneSeg').addEventListener('focusin', function (e) { window.HandMap.show($('handmap'), e.target.value, zoneVal()); });
  $('zoneSeg').addEventListener('focusout', function () { window.HandMap.show($('handmap'), null, zoneVal()); });

  function refreshRepairs() {
    var opts = E.repairOptions(val('system'), digitType(), zoneVal());
    fillSelect($('repair'), opts.map(function (o) { return { value: o.id, text: o.label }; }), true);
  }

  function gather() {
    var fingers = Array.prototype.slice.call(form.querySelectorAll('input[name=finger]:checked')).map(function (x) { return x.value; })
      .filter(function (v) { return v !== 'thumb'; });
    var inp = {
      system: val('system'), digitType: digitType(), side: val('side'), fingers: fingers,
      zone: zoneVal(), repair: $('repair').value,
      strands: Number(val('strands')), tendons: val('tendons'), avulsionFix: val('avulsionFix'),
      compliance: val('compliance'), age: $('age').value,
      approachOverride: $('approach').value || 'auto', surgeryDate: $('surgeryDate').value || '',
      assoc: {}, risks: {}
    };
    Object.keys(RELEVANT).forEach(function (k) { inp.assoc[k] = RELEVANT[k](inp) && val(k); });
    ['smoker', 'diabetes', 'inflammatory', 'delayed', 'crush', 'poorTendon', 'heavyLabor'].forEach(function (k) { inp.risks[k] = !!val(k); });
    return inp;
  }

  function refreshVisibility(inp) {
    $('strandsField').hidden = !(inp.system === 'flexor' && (inp.repair === 'primary' || inp.repair === 'avulsion'));
    $('tendonsField').hidden = !(inp.system === 'flexor' && inp.digitType === 'finger' && inp.repair === 'primary' && ['II', 'III', 'IV', 'V'].indexOf(inp.zone) >= 0);
    $('avulsionField').hidden = inp.repair !== 'avulsion';
    $('assoc').querySelectorAll('label[data-show]').forEach(function (l) { l.hidden = !RELEVANT[l.dataset.show](inp); });
  }

  function refreshApproach(inp) {
    var opts = E.approachOptions(inp), rec = E.recommend(inp).approach, sel = $('approach');
    var list = [{ value: 'auto', text: 'Recommended: ' + E.APPROACHES[rec].label }];
    if (opts.length > 1) opts.forEach(function (o) { if (o !== rec) list.push({ value: o, text: 'Override: ' + E.APPROACHES[o].label }); });
    fillSelect(sel, list, true);
    sel.disabled = opts.length <= 1;
  }

  // ---------- render
  function render() {
    var inp = gather();
    refreshVisibility(inp);
    refreshApproach(inp);
    inp = gather();
    lastInput = inp;
    plan = E.generate(inp);
    if (plan.errors) {
      $('errors').hidden = false;
      $('errors').innerHTML = plan.errors.map(esc).join('<br>');
      return;
    }
    $('errors').hidden = true;
    renderSummary();
    renderWeeks();
    renderOrder();
    renderHandout();
  }

  var PHASE_ALPHA = [1, .72, .5, .34, .2];
  function renderSummary() {
    var p = plan, inp = p.input;
    var h = '<div class="sum-head"><h2>' + esc(p.title) + '</h2><span class="badge' + (p.approach !== p.recommended ? ' alt' : '') + '">' + esc(p.approachLabel) + '</span></div>';
    h += '<p class="sum-sub">' + esc(E.repairLabel(inp)) + (inp.system === 'flexor' && (inp.repair === 'primary' || inp.repair === 'avulsion') ? ' · ' + inp.strands + '-strand' : '') +
      (E.assocList(inp).length ? ' · with ' + esc(E.assocList(inp).join(', ')) : '') + '</p>';
    if (p.why.length) h += '<ul class="why">' + p.why.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul>';
    if (p.warnings.length) h += '<div class="notes">' + p.warnings.map(function (w) { return '<div class="note">' + esc(w) + '</div>'; }).join('') + '</div>';
    var rr = [];
    if (p.risk.rupture.length) rr.push('<span class="risk' + (p.risk.ruptureHigh ? ' hi' : '') + '">Rupture risk' + (p.risk.ruptureHigh ? ' ↑' : '') + ': ' + esc(p.risk.rupture.join(', ')) + '</span>');
    if (p.risk.adhesion.length) rr.push('<span class="risk' + (p.risk.adhesionHigh ? ' hi' : '') + '">Adhesion risk' + (p.risk.adhesionHigh ? ' ↑' : '') + ': ' + esc(p.risk.adhesion.join(', ')) + '</span>');
    if (rr.length) h += '<div class="riskrow">' + rr.join('') + '</div>';

    // timeline bar
    var span = p.lastWeek + 1;
    var segs = p.phases.map(function (ph, i) {
      var u = Math.min(ph.u, p.lastWeek);
      var w = ((u - ph.f + 1) / span * 100);
      return '<div class="tl-seg" style="width:' + w + '%;background:color-mix(in srgb, var(--accent) ' + (PHASE_ALPHA[i] || .15) * 100 + '%, var(--track))" title="' + esc(ph.n) + '"></div>';
    }).join('');
    var lastPos = -100, lvl = 0;
    var ms = p.milestones.map(function (m) {
      var pos = Math.min(m.week / span * 100, 97);
      lvl = (pos - lastPos < 14) ? 1 - lvl : 0; lastPos = pos;
      return '<div class="tl-ms' + (lvl ? ' lvl1' : '') + '" style="left:' + Math.max(pos, 3) + '%">' + esc(m.label) + '</div>';
    }).join('');
    h += '<div class="timeline">' + ms + '<div class="tl-track">' + segs + '</div></div>';
    h += '<div class="tl-legend">' + p.phases.map(function (ph, i) {
      return '<span><i style="background:color-mix(in srgb, var(--accent) ' + (PHASE_ALPHA[i] || .15) * 100 + '%, var(--track))"></i>' + esc(rangeTxt(ph)) + ' ' + esc(ph.n) + '</span>';
    }).join('') + '</div>';
    h += '<div class="ms-list">' + p.milestones.map(function (m) { return '<span class="ms">' + esc(m.label) + ' · <b>wk ' + m.week + '</b></span>'; }).join('') + '</div>';
    $('summary').innerHTML = h;
  }
  function rangeTxt(ph) { return ph.u >= E.INF ? 'Wk ' + ph.f + '+' : ph.f === ph.u ? 'Wk ' + ph.f : 'Wk ' + ph.f + '–' + ph.u; }

  var COLS = [['orth', 'Orthosis'], ['ex', 'Exercises'], ['prec', 'Precautions & monitoring'], ['func', 'Function & activity']];
  function renderWeeks() {
    var p = plan, inp = p.input, changesOnly = $('changesOnly').checked;
    var curWeek = null;
    if (inp.surgeryDate) {
      var d = (new Date(todayIso()) - new Date(inp.surgeryDate)) / 86400000;
      if (d >= 0) curWeek = Math.min(Math.floor(d / 7), p.lastWeek);
    }
    var out = '', lastPhase = null;
    for (var w = 0; w <= p.lastWeek; w++) {
      var ph = E.phaseFor(p, w);
      if (ph && ph !== lastPhase) { out += '<h3 class="phase-h">' + esc(ph.n) + ' · ' + esc(rangeTxt(ph).replace('Wk', 'weeks').replace('weeks ' + ph.f + '+', 'week ' + ph.f + '+')) + '</h3>'; lastPhase = ph; }
      var anyNew = false;
      var cols = COLS.map(function (c) {
        var items = E.weekItems(p, w, c[0]);
        if (items.some(function (i) { return i.isNew; })) anyNew = true;
        var shown = changesOnly ? items.filter(function (i) { return i.isNew; }) : items;
        var lis = shown.map(function (i) {
          return '<li class="' + (i.isNew ? 'new' : 'cont') + '">' + (i.isNew && w > 0 ? '<span class="tag-new">NEW</span>' : '') + esc(i.t) + '</li>';
        }).join('');
        return '<div class="col"><h4>' + c[1] + '</h4>' + (lis ? '<ul>' + lis + '</ul>' : '<div class="empty">' + (changesOnly ? 'No change' : '—') + '</div>') + '</div>';
      }).join('');
      var label = w === p.lastWeek ? 'Week ' + w + ' onward' : 'Week ' + w;
      var days = 'days ' + (w * 7) + '–' + (w * 7 + 6);
      var dates = inp.surgeryDate ? E.weekDates(inp.surgeryDate, w) : days;
      var cls = 'week' + (w === curWeek ? ' current' : '') + (changesOnly && !anyNew ? ' quiet' : '');
      out += '<div class="' + cls + '"><div class="week-h"><b>' + label + '</b><span class="dates">' + esc(dates) + '</span>' + (w === curWeek ? '<span class="now">This week</span>' : '') + '</div><div class="week-b">' + cols + '</div></div>';
    }
    $('weeks').innerHTML = out;
  }

  function orderText() {
    return E.therapyOrder(plan, { today: todayIso(), patient: $('patient').value.trim(), surgeon: $('surgeon').value.trim(), clinic: $('clinic').value.trim() });
  }
  function renderOrder() {
    var t = orderText();
    $('orderText').value = t;
    var pr = $('orderPrint');
    if (!pr) { pr = document.createElement('pre'); pr.id = 'orderPrint'; $('tab-order').appendChild(pr); }
    pr.textContent = t;
  }

  function renderHandout() {
    var H = E.handout(plan, { phone: $('phone').value.trim(), clinic: $('clinic').value.trim() });
    var h = '<h1>' + esc(cap(H.title)) + '</h1><p class="h-sub">A guide for the next 3 months. Keep this sheet and bring it to every therapy visit.</p>';
    H.sections.forEach(function (s) {
      var body = '<h2>' + esc(s.h) + '</h2>' + (s.p ? s.p.map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('') : '') +
        (s.list ? '<ul>' + s.list.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '');
      if (s.alert) h += '<div class="alert">' + body + '</div>';
      else if (s.h.indexOf('important') >= 0) h += '<div class="rules">' + body + '</div>';
      else h += body;
      if (s.h === 'The most important rules') {
        h += '<h2>Week by week</h2>' + H.timeline.map(function (t) {
          return '<div class="h-phase"><h3>' + esc(t.when) + '</h3><ul>' + t.list.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></div>';
        }).join('') + '<p><em>Your therapist may move you faster or slower depending on how your hand is healing.</em></p>';
      }
    });
    h += '<h2>Common questions</h2><table class="faq">' + H.faq.map(function (r) { return '<tr><th>' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</table>';
    h += '<div class="h-contact"><b>Questions or problems?</b> Call ' + (H.contact.clinic ? esc(H.contact.clinic) + ' ' : 'your clinic ') + (H.contact.phone ? 'at <b>' + esc(H.contact.phone) + '</b>' : 'at ____________________') +
      '.<br>Next therapy visit: ____________________ &nbsp; Next surgeon visit: ____________________</div>';
    $('handout').innerHTML = h;
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function handoutPlain() {
    var el = $('handout');
    var lines = [];
    el.querySelectorAll('h1,h2,h3,p,li,tr,.h-contact').forEach(function (n) {
      if (n.tagName === 'LI') lines.push('• ' + n.textContent.trim());
      else if (n.tagName === 'TR') lines.push(n.children[0].textContent + ' ' + n.children[1].textContent);
      else if (n.tagName === 'H1' || n.tagName === 'H2') lines.push('\n' + n.textContent.toUpperCase());
      else if (n.tagName === 'H3') lines.push('\n' + n.textContent);
      else if (!n.closest('li')) lines.push(n.textContent.trim());
    });
    return lines.join('\n').trim();
  }

  // ---------- events
  function toast(msg) { var t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 1600); }
  function copy(text, msg) {
    var done = function () { toast(msg); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback); else fallback();
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { toast('Copy failed — select the text and copy manually'); }
      document.body.removeChild(ta);
    }
  }

  form.addEventListener('change', function (e) {
    var n = e.target.name;
    var digitSwitched = false;
    if (n === 'finger') {
      // thumb and fingers are exclusive
      var wasType = $('handmap').dataset.digit;
      if (e.target.checked) {
        form.querySelectorAll('input[name=finger]').forEach(function (x) {
          if (x !== e.target && (e.target.value === 'thumb' || x.value === 'thumb')) x.checked = false;
        });
      }
      digitSwitched = digitType() !== wasType;
    }
    if (n === 'system' || digitSwitched) { refreshZones(); refreshRepairs(); }
    if (n === 'zone') { refreshRepairs(); window.HandMap.show($('handmap'), hoverZone, zoneVal()); }
    if (n === 'side') buildMap();
    if (n === 'system' || digitSwitched || n === 'zone' || n === 'repair') $('approach').value = 'auto';
    render();
  });
  form.addEventListener('input', function (e) {
    if (['patient', 'surgeon', 'clinic', 'phone'].indexOf(e.target.name) >= 0) { renderOrder(); renderHandout(); }
  });
  $('changesOnly').addEventListener('change', renderWeeks);
  document.querySelectorAll('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('.tabs button').forEach(function (x) { x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
      ['protocol', 'order', 'handout'].forEach(function (t) { $('tab-' + t).hidden = t !== b.dataset.tab; });
    });
  });
  document.querySelectorAll('[data-print]').forEach(function (b) {
    b.addEventListener('click', function () {
      var k = b.dataset.print;
      document.body.classList.add('print-' + k);
      window.print();
      setTimeout(function () { document.body.classList.remove('print-' + k); }, 300);
    });
  });
  $('copyOrder').addEventListener('click', function () { copy($('orderText').value, 'Therapy order copied'); });
  $('copyHandout').addEventListener('click', function () { copy(handoutPlain(), 'Handout text copied'); });

  // Start over: restore every input to its default and redraw
  $('resetForm').addEventListener('click', function () {
    form.reset();
    $('changesOnly').checked = false;
    refreshZones();
    refreshRepairs();
    $('approach').value = 'auto';
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast('Cleared');
  });

  // Phones: floating button to jump from the form to the results, hidden once results are on screen
  var jump = $('jumpResults');
  var narrow = window.matchMedia('(max-width: 900px)');
  function updateJump() {
    // hide once the top of the results has scrolled into the lower part of the screen
    var reached = $('output').getBoundingClientRect().top < window.innerHeight * 0.75;
    jump.hidden = !narrow.matches || reached;
  }
  var ticking = false;
  window.addEventListener('scroll', function () {
    if (ticking) return; ticking = true;
    requestAnimationFrame(function () { ticking = false; updateJump(); });
  }, { passive: true });
  window.addEventListener('resize', updateJump);
  if (narrow.addEventListener) narrow.addEventListener('change', updateJump);
  jump.addEventListener('click', function () { $('summary').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  updateJump();

  refreshZones();
  refreshRepairs();
  render();

  // ---------- installable app: offline cache, update prompt, iPhone install hint
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      function offer(worker) {
        $('updateBar').hidden = false;
        $('updateNow').onclick = function () { worker.postMessage('skipWaiting'); };
      }
      if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
      reg.addEventListener('updatefound', function () {
        var w = reg.installing;
        w.addEventListener('statechange', function () {
          if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w);
        });
      });
    }).catch(function () { /* offline support unavailable; app still works online */ });
    var reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (reloading) return; reloading = true; location.reload();
    });
  }

  var standalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  var isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var dismissed = false;
  try { dismissed = localStorage.getItem('installHintDismissed') === '1'; } catch (e) { /* storage blocked */ }
  if (isIOS && !standalone && !dismissed) $('installHint').hidden = false;
  $('installHintClose').addEventListener('click', function () {
    $('installHint').hidden = true;
    try { localStorage.setItem('installHintDismissed', '1'); } catch (e) { /* ignore */ }
  });
})();
