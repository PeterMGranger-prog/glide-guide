/*
 * Tendon repair & hand therapy protocol engine.
 * Pure functions, no DOM. Works in the browser (window.TendonEngine) and in Node (module.exports).
 *
 * Model: a plan is a list of ITEMS, each active over an inclusive week range [f, u]
 * (week 0 = day of surgery through day 6). Categories:
 *   orth = orthosis, ex = exercise, prec = precaution / monitoring, func = function & activity
 * An item may carry `p` = plain-language text used for the patient handout.
 * Key timing points live in a timeline object K, which modifiers adjust BEFORE items are built,
 * so every downstream item stays consistent.
 */
(function (root) {
  'use strict';

  var INF = 999;

  // ---------------------------------------------------------------- reference data
  var FINGERS = [
    { id: 'index', label: 'Index' },
    { id: 'long', label: 'Long (middle)' },
    { id: 'ring', label: 'Ring' },
    { id: 'small', label: 'Small (little)' }
  ];

  var ZONES = {
    flexor: {
      finger: [
        { id: 'I', label: 'Zone I', desc: 'Distal to FDS insertion — FDP only' },
        { id: 'II', label: 'Zone II', desc: 'A1 pulley to FDS insertion (flexor sheath)' },
        { id: 'III', label: 'Zone III', desc: 'Palm: distal carpal tunnel to A1 pulley (lumbrical origin)' },
        { id: 'IV', label: 'Zone IV', desc: 'Carpal tunnel' },
        { id: 'V', label: 'Zone V', desc: 'Distal forearm / wrist, proximal to carpal tunnel' }
      ],
      thumb: [
        { id: 'T-I', label: 'Zone T-I', desc: 'Distal to IP joint (FPL insertion)' },
        { id: 'T-II', label: 'Zone T-II', desc: 'A1 pulley to IP joint (FPL sheath)' },
        { id: 'T-III', label: 'Zone T-III', desc: 'Thenar eminence' },
        { id: 'T-IV', label: 'Zone T-IV', desc: 'Carpal tunnel' },
        { id: 'T-V', label: 'Zone T-V', desc: 'Distal forearm / wrist' }
      ]
    },
    extensor: {
      finger: [
        { id: 'I', label: 'Zone I', desc: 'DIP joint (terminal tendon / mallet)' },
        { id: 'II', label: 'Zone II', desc: 'Middle phalanx' },
        { id: 'III', label: 'Zone III', desc: 'PIP joint (central slip)' },
        { id: 'IV', label: 'Zone IV', desc: 'Proximal phalanx' },
        { id: 'V', label: 'Zone V', desc: 'MCP joint (incl. sagittal band, fight bite)' },
        { id: 'VI', label: 'Zone VI', desc: 'Dorsal hand / metacarpals' },
        { id: 'VII', label: 'Zone VII', desc: 'Wrist — under extensor retinaculum' },
        { id: 'VIII', label: 'Zone VIII', desc: 'Distal forearm / musculotendinous junction' }
      ],
      thumb: [
        { id: 'T-I', label: 'Zone T-I', desc: 'IP joint (thumb mallet)' },
        { id: 'T-II', label: 'Zone T-II', desc: 'Proximal phalanx (EPL)' },
        { id: 'T-III', label: 'Zone T-III', desc: 'MP joint (EPL / EPB)' },
        { id: 'T-IV', label: 'Zone T-IV', desc: 'First metacarpal' },
        { id: 'T-V', label: 'Zone T-V', desc: 'Wrist / CMC (EPL at Lister\'s tubercle)' }
      ]
    }
  };

  function repairOptions(system, digitType, zone) {
    var o = [];
    var thumb = digitType === 'thumb';
    if (system === 'flexor') {
      var distal = thumb ? ['T-I', 'T-II', 'T-III'] : ['I', 'II', 'III'];
      o.push({ id: 'primary', label: 'Primary repair — complete laceration' });
      if (zone === (thumb ? 'T-I' : 'I')) o.push({ id: 'avulsion', label: (thumb ? 'FPL' : 'FDP') + ' avulsion / distal reinsertion (jersey finger)' });
      o.push({ id: 'partial', label: 'Partial laceration (<60%) — trimmed or not repaired' });
      if (distal.indexOf(zone) >= 0) {
        o.push({ id: 'graft', label: 'Free tendon graft (primary graft or stage II)' });
        o.push({ id: 'stage1', label: 'Staged reconstruction — stage I (silicone rod)' });
      }
      o.push({ id: 'tenolysis', label: 'Flexor tenolysis' });
    } else if (!thumb) {
      if (zone === 'I') {
        o.push({ id: 'mallet_closed', label: 'Closed tendinous mallet — orthosis (non-operative)' });
        o.push({ id: 'mallet_bony', label: 'Bony mallet — orthosis (non-operative)' });
        o.push({ id: 'mallet_pinned', label: 'Mallet — DIP pinned / ORIF' });
        o.push({ id: 'ext_repair', label: 'Open terminal tendon repair' });
      } else if (zone === 'II') {
        o.push({ id: 'ext_repair', label: 'Tendon repair (complete / >50%)' });
        o.push({ id: 'partial', label: 'Partial laceration (<50%) — not repaired' });
      } else if (zone === 'III') {
        o.push({ id: 'ext_repair', label: 'Open central slip repair' });
        o.push({ id: 'boutonniere_closed', label: 'Closed central slip injury (acute boutonnière) — orthosis' });
      } else if (zone === 'V') {
        o.push({ id: 'ext_repair', label: 'EDC / EIP / EDM tendon repair' });
        o.push({ id: 'sagittal', label: 'Sagittal band repair' });
        o.push({ id: 'sagittal_closed', label: 'Closed sagittal band injury — orthosis' });
        o.push({ id: 'partial', label: 'Partial laceration (<50%) — not repaired' });
      } else {
        o.push({ id: 'ext_repair', label: 'Tendon repair' });
        o.push({ id: 'partial', label: 'Partial laceration (<50%) — not repaired' });
      }
    } else {
      if (zone === 'T-I') {
        o.push({ id: 'mallet_closed', label: 'Closed thumb mallet — orthosis (non-operative)' });
        o.push({ id: 'ext_repair', label: 'Open EPL repair at IP joint' });
      } else {
        o.push({ id: 'ext_repair', label: 'EPL / EPB repair' });
        if (zone === 'T-IV' || zone === 'T-V') o.push({ id: 'transfer', label: 'EIP → EPL tendon transfer (EPL rupture)' });
        o.push({ id: 'partial', label: 'Partial laceration (<50%) — not repaired' });
      }
    }
    return o;
  }

  var APPROACHES = {
    eam: { label: 'Early active motion', short: 'EAM' },
    epm: { label: 'Early passive motion (modified Duran)', short: 'Early passive' },
    imm: { label: 'Immobilization, then delayed mobilization', short: 'Immobilization' },
    sam: { label: 'Short Arc Motion (SAM)', short: 'SAM' },
    rme: { label: 'Relative motion extension (yoke) / ICAM', short: 'Relative motion' },
    fixed: { label: 'Standard program', short: 'Standard' }
  };

  function approachOptions(inp) {
    var r = inp.repair, z = inp.zone, thumb = inp.digitType === 'thumb';
    if (inp.system === 'flexor') {
      if (r === 'primary' || r === 'avulsion') return ['eam', 'epm', 'imm'];
      if (r === 'graft') return ['epm', 'imm'];
      return ['fixed'];
    }
    if (r === 'ext_repair' || r === 'sagittal') {
      if (!thumb && z === 'III') return ['sam', 'imm'];
      if (!thumb && ['IV', 'V', 'VI', 'VII'].indexOf(z) >= 0) return ['rme', 'imm'];
      if (!thumb && (z === 'I' || z === 'II')) return ['fixed'];
      if (thumb && z === 'T-I') return ['fixed'];
      return ['imm'];
    }
    if (r === 'transfer') return ['eam', 'imm'];
    return ['fixed'];
  }

  // ---------------------------------------------------------------- helpers
  function digitText(inp) {
    if (inp.digitType === 'thumb') return 'thumb';
    var f = (inp.fingers || []).map(function (id) {
      var x = FINGERS.filter(function (g) { return g.id === id; })[0];
      return x ? x.label.toLowerCase().replace(' (middle)', '').replace(' (little)', '') : id;
    });
    if (!f.length) return 'finger';
    if (f.length === 1) return f[0] + ' finger';
    return f.slice(0, -1).join(', ') + ' and ' + f[f.length - 1] + ' fingers';
  }
  function sideText(inp) { return inp.side === 'L' ? 'left' : inp.side === 'R' ? 'right' : ''; }
  function zoneObj(inp) {
    var list = (ZONES[inp.system] || {})[inp.digitType === 'thumb' ? 'thumb' : 'finger'] || [];
    return list.filter(function (z) { return z.id === inp.zone; })[0] || { id: inp.zone, label: 'Zone ' + inp.zone, desc: '' };
  }
  function repairLabel(inp) {
    var x = repairOptions(inp.system, inp.digitType, inp.zone).filter(function (o) { return o.id === inp.repair; })[0];
    return x ? x.label : inp.repair;
  }

  function Builder() { this.items = []; }
  Builder.prototype.add = function (c, f, u, t, p, extra) {
    if (u < f) return this;
    var it = { c: c, f: f, u: u, t: t };
    if (p) it.p = p;
    if (extra) for (var k in extra) it[k] = extra[k];
    this.items.push(it);
    return this;
  };

  // ---------------------------------------------------------------- recommendation
  function recommend(inp) {
    var opts = approachOptions(inp);
    var a = inp.assoc || {}, why = [];
    var child = inp.age === 'child';
    var low = inp.compliance === 'low';
    function pick(x, reason) { why.push(reason); return x; }

    if (opts.length === 1) return { approach: opts[0], why: ['Single standard program for this injury/repair.'] };

    var choice;
    if (inp.system === 'flexor') {
      var strands = Number(inp.strands || 4);
      if (child) choice = pick('imm', 'Child under ~10: immobilization (cast) is standard; outcomes comparable and young children cannot reliably follow a motion program.');
      else if (low) choice = pick('imm', 'Low/unreliable adherence: an unsupervised motion program carries high rupture risk — protect with immobilization.');
      else if (a.fxUnstable) choice = pick('imm', 'Fracture with K-wires / unstable fixation: immobilize until fixation allows motion.');
      else if (a.revasc) choice = pick('epm', 'Revascularization/replantation: no active flexion in the first weeks; passive motion once perfusion is stable (typically POD 5–7).');
      else if (inp.repair === 'graft') choice = pick('epm', 'Tendon graft: two junctions are the weak link — controlled passive motion.');
      else if (strands >= 4 && inp.compliance === 'high') choice = pick('eam', strands + '-strand core repair with high adherence: strong enough for controlled early active motion, which reduces adhesions.');
      else if (strands >= 4) choice = pick('epm', 'Moderate adherence: early passive motion is more forgiving. EAM is reasonable if therapy can be closely supervised.');
      else choice = pick('epm', '2-strand core repair: insufficient strength for early active loading — passive protocol.');
      if (inp.repair === 'avulsion' && choice === 'eam') why.push('Distal reinsertion: confirm with surgeon that fixation (anchor/pull-out) tolerates active loading.');
    } else {
      var allFour = inp.digitType !== 'thumb' && (inp.fingers || []).length >= 4;
      if (child) choice = pick('imm', 'Child under ~10: immobilization is simpler and reliable.');
      else if (low) choice = pick('imm', 'Low/unreliable adherence: immobilization (cast or non-removable orthosis).');
      else if (a.fxUnstable) choice = pick('imm', 'Unstable fracture / K-wires: immobilize.');
      else if (opts.indexOf('rme') >= 0 && allFour) choice = pick('imm', 'All four fingers injured: a relative-motion yoke needs an uninjured neighbour to work against — use immobilization (or wrist–hand orthosis with MCPs 0–20°).');
      else if (opts.indexOf('rme') >= 0) choice = pick('rme', 'Zones IV–VII: relative motion extension (ICAM) allows immediate active motion with low rupture risk and good adherence.');
      else if (opts.indexOf('sam') >= 0 && inp.compliance === 'high') choice = pick('sam', 'Central slip repair with high adherence: SAM limits extensor lag and PIP stiffness.');
      else if (opts.indexOf('sam') >= 0) choice = pick('imm', 'SAM requires precise hourly template exercise — with moderate adherence, immobilize the PIP in extension.');
      else if (inp.repair === 'transfer') choice = pick('eam', 'EIP→EPL transfer: early active mobilization is safe and shortens recovery.');
      else choice = pick(opts[0], 'Standard for this zone.');
    }
    return { approach: choice, why: why };
  }

  // ---------------------------------------------------------------- risk scoring
  function riskProfile(inp) {
    var r = inp.risks || {}, a = inp.assoc || {};
    var rupture = [], adhesion = [];
    if (inp.system === 'flexor' && inp.repair === 'primary' && Number(inp.strands) === 2) rupture.push('2-strand core repair');
    if (r.delayed) rupture.push('delayed / secondary repair');
    if (r.poorTendon) rupture.push('poor tendon quality');
    if (r.inflammatory) rupture.push('inflammatory arthritis / steroids');
    if (r.smoker) rupture.push('smoking / nicotine');
    if (r.diabetes) rupture.push('diabetes');
    if (inp.digitType === 'thumb' && inp.system === 'flexor' && ['primary', 'avulsion'].indexOf(inp.repair) >= 0) rupture.push('FPL repair (higher reported rupture rate)');
    if (inp.repair === 'graft') rupture.push('tendon graft junctions');

    if (r.crush) adhesion.push('crush / ragged wound');
    if (a.fxStable || a.fxUnstable) adhesion.push('associated fracture');
    if (a.revasc) adhesion.push('revascularization / replantation');
    if (a.pulley) adhesion.push('pulley injury / reconstruction');
    if (a.graftFlap) adhesion.push('skin loss / graft / flap');
    if (inp.system === 'flexor' && inp.zone === 'II' && inp.tendons === 'both') adhesion.push('FDS + FDP both repaired in zone II');
    if ((inp.fingers || []).length > 1 && inp.digitType !== 'thumb') adhesion.push('multiple digits');
    if (r.delayed) adhesion.push('delayed repair');
    return {
      rupture: rupture, adhesion: adhesion,
      ruptureHigh: rupture.length >= 2,
      adhesionHigh: adhesion.length >= 2
    };
  }

  // ---------------------------------------------------------------- FLEXOR builders
  function flexorSpec(inp, approach) {
    var a = inp.assoc || {}, thumb = inp.digitType === 'thumb';
    var wrist = approach === 'eam' ? 'wrist 0–20° extension' : approach === 'imm' ? 'wrist 20–30° flexion' : 'wrist 0–20° flexion';
    if (a.median || a.ulnar) wrist = 'wrist 20–30° flexion (nerve repair — protect for 3–4 weeks)';
    var spec;
    if (thumb) {
      spec = 'Forearm-based dorsal blocking thumb orthosis: ' + wrist + ', thumb CMC in palmar abduction/slight flexion, MP 15–30° flexion, IP 0–10° flexion; dorsal hood to tip; fingers free';
    } else {
      var mcp = approach === 'eam' ? 'MCPs 40–60° flexion' : 'MCPs 50–70° flexion';
      var ip = a.dnerveTension ? 'PIP in ~30° flexion (extension block for digital nerve under tension), DIP 0°' : 'IPs 0° (straight) against dorsal hood';
      spec = 'Forearm-based dorsal blocking orthosis (DBO), all fingers: ' + wrist + ', ' + mcp + ', ' + ip + '; thumb free';
    }
    if (approach === 'imm') spec += (inp.age === 'child' ? '. Child: cast (above-elbow if under ~5 years)' : inp.compliance === 'low' ? '. Cast or non-removable orthosis given adherence concerns' : '');
    return spec;
  }

  function flexorTimeline(inp, approach) {
    var K;
    if (approach === 'eam') K = { motion: 0, fullFist: 4, out: 4, dboOff: 6, block: 6, pext: 6, resist: 8, full: 12 };
    else if (approach === 'epm') K = { motion: 0, ph: 4, out: 4, fullFist: 5, dboOff: 6, block: 6, pext: 7, resist: 8, full: 12 };
    else K = { motion: 4, ph: 4, out: 4, fullFist: 5, dboOff: 6, block: 7, pext: 8, resist: 10, full: 12 };
    if (inp.age === 'child' && approach === 'imm') K = { motion: 4, ph: 4, out: 4, fullFist: 4, dboOff: 4, block: 6, pext: 6, resist: 8, full: 12 };
    if (inp.repair === 'graft') { K.block += 2; K.resist += 2; K.full += 2; K.pext += 1; }
    if (inp.repair === 'avulsion') { K.block = Math.max(K.block, 6); K.dipExt = 8; }
    if ((inp.assoc || {}).revasc && approach !== 'imm') K.startNote = 'Start motion only once perfusion is stable — typically POD 5–7, per surgeon.';
    return K;
  }

  function buildFlexor(inp, approach, risk) {
    var b = new Builder(), K = flexorTimeline(inp, approach), a = inp.assoc || {};
    var thumb = inp.digitType === 'thumb', child = inp.age === 'child';
    var R = risk.ruptureHigh ? 2 : 0;
    K.resist += R; K.full += R;
    var spec = flexorSpec(inp, approach);
    var IP = thumb ? 'thumb IP' : 'IP';
    var fist = thumb ? 'thumb IP/MP flexion' : 'composite fist';

    b.add('orth', 0, 0, 'First therapy visit POD 2–5 (POD 1–3 ideal for EAM): remove bulky dressing, fabricate custom orthosis. ' + spec + '.',
      'Your hand therapist will make a custom splint in the first few days after surgery.');
    if (approach === 'imm') {
      b.add('orth', 0, K.motion - 1, (child ? 'Cast' : 'Cast / orthosis') + ' worn continuously; not removed by patient.',
        'Keep your ' + (child ? 'cast' : 'splint') + ' on all the time. Do not take it off.');
      if (!child) b.add('orth', K.motion, K.dboOff - 1, 'Convert to removable DBO; worn at all times except supervised exercise and hygiene.',
        'Your splint can now come off only for exercises and washing. Wear it at all other times, including at night.');
    } else {
      b.add('orth', 0, K.dboOff - 1, 'Orthosis worn 24/7; removed only for therapist-taught hygiene with wrist and fingers held flexed.',
        'Wear your splint all the time, day and night. Only take it off to wash, the way your therapist showed you.');
    }
    b.add('orth', K.dboOff, K.dboOff, child && approach === 'imm' ? 'Cast removed; no further orthosis unless contracture.' : 'Discontinue DBO during the day; continue at night and in crowds until end of week ' + (K.dboOff + 1) + '.',
      child && approach === 'imm' ? 'The cast comes off.' : 'You can stop wearing the splint during the day. Keep wearing it at night for about 2 more weeks.', { m: 'Orthosis off (day)' });
    b.add('orth', K.dboOff, 12, 'Night static extension orthosis if PIP/IP flexion contracture >15–20° (progress per contracture).');

    // exercise program
    if (approach === 'eam') {
      if (K.startNote) b.add('prec', 0, 0, K.startNote);
      b.add('ex', 0, 1, 'Hourly while awake, in orthosis: 10× passive composite flexion warm-up → 10× active ' + IP + ' extension to dorsal hood → 10× gentle active "partial fist" to ~⅓–½ range (light, pain-free effort).',
        'Every hour while awake, in the splint: gently push your finger(s) down with your other hand 10 times, straighten them to the splint 10 times, then gently bend them about a third of the way on their own 10 times. It should not hurt.', { m: 'Active flexion starts' });
      b.add('ex', 0, K.out - 1, 'Therapist-supervised synergistic wrist motion (tenodesis): wrist extension with relaxed finger flexion ↔ wrist flexion with finger extension.');
      b.add('ex', 2, K.fullFist - 1, 'If gliding smoothly and pain-free, progress active flexion target to ~½–¾ ' + fist + '.',
        'You may bend your finger(s) a little further — about halfway to three-quarters.');
      b.add('ex', K.fullFist, K.fullFist + 1, 'Full active ' + fist + ' within orthosis; out-of-orthosis tendon gliding (straight fist, hook fist, full fist) with wrist neutral, 10× hourly.',
        'You can now make a full gentle fist. Your therapist will teach you new tendon-gliding exercises.', { m: 'Full active fist' });
    } else if (approach === 'epm') {
      if (K.startNote) b.add('prec', 0, 0, K.startNote);
      b.add('ex', 0, K.ph - 1, 'Hourly in orthosis (modified Duran): ' + (thumb ? '10× passive IP flexion/extension, 10× passive MP flexion/extension' : '10× passive isolated DIP flexion/extension, 10× passive isolated PIP flexion/extension') + ', 10× passive composite flexion followed by active ' + IP + ' extension to hood. NO active flexion.',
        'Every hour while awake, in the splint: use your other hand to bend your finger(s) down gently, then let them straighten back to the splint. Do NOT bend them using your own muscles yet.');
      b.add('ex', 3, K.out - 1, 'Add therapist-supervised tenodesis (wrist extension with passive finger flexion ↔ wrist flexion with finger extension).');
      b.add('ex', K.ph, K.ph, 'Begin place-and-hold ' + fist + ' (light 5-second holds), then gentle active flexion out of orthosis with wrist neutral.',
        'You can start to gently hold your fingers in a bent position, then bend them on your own.', { m: 'Active flexion starts' });
      b.add('ex', K.fullFist, K.fullFist + 1, 'Active ' + fist + ' and tendon gliding (straight, hook, full fist), 10× hourly.',
        'Make gentle fists and do your tendon-gliding exercises every hour.', { m: 'Full active fist' });
    } else {
      b.add('ex', 0, K.motion - 1, 'No exercise of the repaired tendon. Active ROM of shoulder, elbow' + (thumb ? ' and free fingers' : ' and thumb') + ' several times daily to prevent stiffness.',
        'Move your shoulder and elbow' + (thumb ? ' and fingers' : ' and thumb') + ' several times a day. Do not try to move the injured ' + (thumb ? 'thumb' : 'finger') + '.');
      if (child) {
        b.add('ex', K.motion, K.motion + 1, 'Cast removed: play-based active motion (no formal resisted exercise). Avoid climbing, hanging, ball sports.',
          'The cast comes off. Your child can use the hand for gentle play. No climbing, hanging or ball games yet.', { m: 'Active flexion starts' });
      } else {
        b.add('ex', K.motion, K.motion, 'Passive flexion warm-up, tenodesis, place-and-hold ' + fist + ', then gentle active flexion out of orthosis.',
          'Your therapist will start gentle bending exercises.', { m: 'Active flexion starts' });
        b.add('ex', K.fullFist, K.fullFist + 1, 'Active ' + fist + ' and differential tendon gliding (straight, hook, full fist), 10× hourly.',
          'Make gentle fists and do your tendon-gliding exercises every hour.', { m: 'Full active fist' });
      }
    }
    if (!thumb) b.add('ex', K.block, K.block + 2, 'Isolated FDS/FDP blocking exercises (gentle, PIP and DIP)' + (K.dipExt ? '; DIP blocking only gently after reinsertion' : '') + '.',
      'Your therapist will show you how to bend one finger joint at a time.', { m: 'Blocking' });
    else b.add('ex', K.block, K.block + 2, 'Isolated IP flexion with MP blocked (gentle).', 'Your therapist will show you how to bend the tip joint of your thumb on its own.', { m: 'Blocking' });
    b.add('ex', K.pext, 12, 'Gentle passive ' + IP + ' / composite extension stretch' + (K.dipExt ? ' (no forceful DIP extension before week ' + K.dipExt + ')' : '') + '.');
    b.add('ex', K.resist, K.resist + 1, 'Light resistive exercise: soft putty, light grip, sustained light grip.',
      'You may start light strengthening, like soft putty.', { m: 'Resistance' });
    b.add('ex', K.resist + 2, K.full - 1, 'Graded strengthening: progressive putty, grip/pinch, work-simulation as indicated.');
    b.add('ex', 0, 3, 'Edema control: elevation, retrograde massage; light compressive wrap once wound allows' + (a.revasc || a.dartery ? ' (no circumferential wrap until cleared by surgeon)' : '') + '.',
      'Keep your hand raised above your heart as much as you can to limit swelling.');
    b.add('ex', 2, 12, 'Scar management once sutures out and wound closed (~POD 10–14): massage, silicone gel/pressure.',
      'Once the wound has healed, massage the scar firmly with lotion a few minutes, several times a day.');

    // precautions
    if (approach === 'eam') b.add('prec', 0, K.fullFist - 1, 'Active flexion only to prescribed range; no forceful fist, no resistance, no flexion against the orthosis. Stop if painful or tight ("pain = stop").',
      'Never squeeze or grip anything. Only bend as far as your therapist allows. Stop if it hurts.');
    else b.add('prec', 0, K.ph - 1, approach === 'imm' ? 'Do not remove orthosis/cast. No active flexion.' : 'No active flexion; passive only. No resistance.',
      'Do not try to bend the finger(s) using your own muscles. Never grip or squeeze.');
    b.add('prec', 0, Math.max(K.pext - 1, 0), 'No simultaneous passive extension of wrist and digits.',
      'Do not bend your wrist back and straighten your fingers at the same time.');
    b.add('prec', 0, 2, 'Highest rupture risk ~days 5–21: reinforce adherence each visit.');
    b.add('prec', K.dboOff, K.resist - 1, 'No resistive gripping, lifting or carrying.', 'Do not lift, carry or grip anything heavy.');
    b.add('prec', 3, 8, 'Track active vs passive flexion (TAM, pulp-to-palm distance) each visit. Large active–passive discrepancy = adhesions → progress earlier (e.g., blocking 1 week sooner). Excellent glide = adhesions minimal → keep standard timing (rupture is the bigger risk).');

    // function
    b.add('func', 0, K.dboOff - 1, 'No functional use of the injured hand.', 'Do not use the injured hand for anything — no lifting, typing, driving or carrying.');
    b.add('func', K.dboOff, K.resist - 1, 'Light ADLs out of orthosis (eating, dressing, keyboard); nothing heavier than ~0.5 kg (1 lb).',
      'You can use the hand for light tasks like eating, dressing and typing. Nothing heavier than a cup of coffee.');
    b.add('func', K.resist, K.full - 1, 'Moderate use; avoid heavy lifting, forceful or sustained gripping, contact sports.',
      'You can do more everyday tasks. Still no heavy lifting or sports.');
    b.add('func', K.full, INF, 'Unrestricted use including heavy lifting and sports' + (R ? ' (delayed 2 weeks for rupture-risk factors)' : '') + ', per surgeon.',
      'Most people can return to full use, heavy work and sports around now — check with your surgeon first.', { m: 'Unrestricted' });

    // zone-specific
    var z = inp.zone;
    if (inp.repair === 'avulsion') {
      if (inp.avulsionFix === 'button') b.add('prec', 0, 5, 'Pull-out button over nail: keep clean and dry, protect from snagging; removal typically ~6 weeks per surgeon.',
        'Keep the button on your nail clean and dry. Don\'t let it catch on things. The surgeon will take it off around 6 weeks.');
      b.add('prec', 0, 7, 'Do not advance FDP >1 cm — watch for quadriga (weak flexion of adjacent fingers). No forceful passive DIP extension before week 8.');
    }
    if (!thumb && z === 'I' && inp.repair !== 'avulsion') b.add('ex', 0, 3, 'Emphasize isolated passive DIP flexion within orthosis to maintain FDP glide.');
    if (!thumb && z === 'II' && inp.tendons === 'both') b.add('prec', 4, 10, 'FDS + FDP repaired: emphasize differential gliding (hook vs straight fist); monitor for PIP flexion contracture.');
    if (!thumb && z === 'II' && inp.tendons === 'fdp') b.add('prec', 0, 3, 'FDS not repaired / excised: note for therapist — PIP flexion contracture risk; hyperextension at PIP possible.');
    if (!thumb && z === 'III') b.add('prec', 4, 10, 'Zone III: lumbrical origin — check for lumbrical-plus (paradoxical IP extension on fist attempt). Prognosis generally better than zone II.');
    if (z === 'IV' || z === 'T-IV') b.add('prec', 4, 10, 'Carpal tunnel: prioritize differential (tendon-to-tendon) gliding; watch for bowstringing if TCL released/not repaired.');
    if (z === 'V' || z === 'T-V') b.add('prec', 2, 10, 'Zone V: multiple structures common; tendon-to-skin adhesions — early scar management; progress wrist extension gradually.');
    if (thumb) b.add('prec', 0, 5, 'FPL repairs have higher reported rupture rates — avoid composite wrist + thumb extension and any resisted pinch until cleared.');

    var phases = approach === 'imm'
      ? [{ f: 0, u: K.motion - 1, n: 'Protection (immobilized)' }, { f: K.motion, u: K.dboOff - 1, n: 'Protected mobilization' }, { f: K.dboOff, u: K.resist - 1, n: 'Active motion & light use' }, { f: K.resist, u: K.full - 1, n: 'Strengthening' }, { f: K.full, u: INF, n: 'Return to full activity' }]
      : [{ f: 0, u: K.out - 1, n: approach === 'eam' ? 'Protected early active motion' : 'Protected early passive motion' }, { f: K.out, u: K.dboOff - 1, n: 'Active motion in orthosis' }, { f: K.dboOff, u: K.resist - 1, n: 'Orthosis weaned, light use' }, { f: K.resist, u: K.full - 1, n: 'Strengthening' }, { f: K.full, u: INF, n: 'Return to full activity' }];
    return { items: b.items, phases: phases, spec: spec, K: K };
  }

  function buildFlexorPartial(inp) {
    var b = new Builder(), thumb = inp.digitType === 'thumb';
    var spec = thumb ? 'Forearm-based dorsal thumb orthosis (wrist 0–20° flexion, thumb MP/IP slight flexion)' : 'Forearm-based DBO: wrist 0–20° flexion, MCPs 50–70° flexion, IPs 0°';
    b.add('orth', 0, 2, spec + '; worn between exercises and at night for 2–3 weeks.', 'Wear the splint between exercises and at night for the first 2–3 weeks.');
    b.add('orth', 3, 3, 'Discontinue orthosis.', 'You can stop wearing the splint.', { m: 'Orthosis off (day)' });
    b.add('ex', 0, 3, 'From POD 2–3: active tendon gliding (straight, hook, full fist), 10× every 2 hours.', 'Gently make fists and do tendon-gliding exercises every 2 hours.', { m: 'Active flexion starts' });
    b.add('ex', 3, 5, 'Add blocking exercises and gentle passive extension.', null, { m: 'Blocking' });
    b.add('ex', 6, 7, 'Progressive resistive exercise.', 'You may start strengthening.', { m: 'Resistance' });
    b.add('ex', 1, 8, 'Scar management once healed.', 'Massage the scar once healed.');
    b.add('prec', 0, 5, 'No resistive gripping. Watch for triggering at the tendon defect (may need sheath venting).', 'Do not grip or lift heavy things.');
    b.add('func', 0, 5, 'Light functional use out of orthosis (<0.5 kg).', 'Light everyday tasks only.');
    b.add('func', 8, INF, 'Unrestricted use.', 'Most people are back to full use now.', { m: 'Unrestricted' });
    return { items: b.items, phases: [{ f: 0, u: 2, n: 'Protected active motion' }, { f: 3, u: 5, n: 'Active motion' }, { f: 6, u: 7, n: 'Strengthening' }, { f: 8, u: INF, n: 'Full activity' }], spec: spec, K: { full: 8 } };
  }

  function buildStage1(inp) {
    var b = new Builder();
    var spec = 'DBO (wrist 0–20° flexion, MCPs 50–70°, IPs 0°) for 1–3 weeks for wound comfort per surgeon; thermoplastic/Velcro pulley ring over reconstructed pulley(s)';
    b.add('orth', 0, 2, spec + '.', 'You may wear a protective splint for the first 1–3 weeks.');
    b.add('orth', 0, 11, 'Pulley ring(s) whenever using the hand (if pulleys reconstructed).', 'Wear your finger ring splint whenever you use your hand.');
    b.add('ex', 0, 11, 'Passive ROM of all digital joints to full passive flexion and extension, 10× every 2 hours; buddy strap to adjacent digit to drive passive flexion. Goal before stage II: supple joints, near-full passive flexion.',
      'Use your other hand to bend and straighten the finger fully, 10 times every 2 hours. Tape it to the finger next to it as shown.', { m: 'Passive motion' });
    b.add('ex', 1, 11, 'Edema and scar management; soft-tissue mobilization.', 'Massage the scar once healed.');
    b.add('prec', 0, 11, 'Avoid heavy or repetitive forceful gripping. Synovitis around the implant (swelling, warmth, crepitus) → reduce activity, notify surgeon.',
      'Avoid heavy gripping. Call if the finger becomes very swollen, warm or red.');
    b.add('func', 0, 11, 'Light functional use as tolerated.', 'You can use the hand for light tasks.');
    b.add('func', 12, INF, 'Stage II (tendon graft) typically ≥3 months after stage I once joints supple and soft tissues soft. New protocol after stage II.',
      'The second surgery is usually about 3 months later, once the finger is soft and bends well.', { m: 'Ready for stage II' });
    return { items: b.items, phases: [{ f: 0, u: 2, n: 'Wound healing & passive motion' }, { f: 3, u: 11, n: 'Joint preparation for stage II' }, { f: 12, u: INF, n: 'Stage II planning' }], spec: spec, K: { full: 12 } };
  }

  function buildTenolysis(inp) {
    var b = new Builder(), poor = (inp.risks || {}).poorTendon;
    var res = poor ? 6 : 3, full = poor ? 10 : 6;
    var spec = poor ? 'Protective DBO between exercise sessions (frayed tendon); night extension orthosis if contracture released' : 'No protective orthosis; night static extension orthosis if flexion contracture released';
    b.add('orth', 0, poor ? 5 : 3, spec + '.', poor ? 'Wear your protective splint between exercises.' : 'You may have a night splint to keep the finger straight.');
    b.add('ex', 0, 3, 'Begin within 24 h (POD 0–1): hourly active and passive ROM — tendon gliding (straight, hook, full fist), ' + (poor ? 'place-and-hold (no blocking or forceful pull — frayed tendon program)' : 'FDS and FDP blocking, full composite fist') + ', passive extension. Pre-exercise analgesia.',
      'Start moving the day after surgery: every hour, bend and straighten your finger(s) fully. Take your pain medicine before exercises.', { m: 'Active flexion starts' });
    b.add('ex', 0, 2, 'Edema control; wound care; active motion is the priority — repeat hourly.');
    b.add('ex', poor ? 4 : 1, poor ? 6 : 4, 'Blocking exercises, full active composite flexion.', null, { m: 'Blocking' });
    b.add('ex', res, full - 1, 'Progressive strengthening.', 'You may start strengthening.', { m: 'Resistance' });
    b.add('ex', 2, 10, 'Scar management.', 'Massage the scar once healed.');
    b.add('prec', 0, res - 1, 'Tendon is weakened after tenolysis — no resistive exercise or heavy use; rupture risk ' + (poor ? 'HIGH (frayed tendon).' : 'present.'), 'Do not grip, lift or carry anything heavy yet.');
    b.add('prec', 0, 4, 'Compare intra-op active ROM (documented by surgeon) to clinic ROM; loss of active ROM in first 2 weeks → intensify program.');
    b.add('func', 0, res - 1, 'Light functional use encouraged.', 'Use the hand for light tasks — it helps keep the tendon moving.');
    b.add('func', full, INF, 'Unrestricted use.', 'You can usually return to full use now.', { m: 'Unrestricted' });
    return { items: b.items, phases: [{ f: 0, u: 2, n: 'Immediate motion' }, { f: 3, u: res - 1, n: 'Active motion, light use' }, { f: res, u: full - 1, n: 'Strengthening' }, { f: full, u: INF, n: 'Full activity' }], spec: spec, K: { full: full, resist: res } };
  }

  // ---------------------------------------------------------------- EXTENSOR builders
  function buildMallet(inp) {
    var b = new Builder(), thumb = inp.digitType === 'thumb', r = inp.repair, risk = inp.risks || {};
    var J = thumb ? 'IP' : 'DIP', prox = thumb ? 'MP' : 'PIP';
    var D = 6;
    if (r === 'mallet_closed' && risk.delayed) D = 8;
    var pinned = r === 'mallet_pinned';
    var spec = (pinned ? 'Protective ' + J + ' orthosis over K-wire / fixation' : J + ' extension orthosis (custom thermoplastic dorsal or volar, or prefabricated stack)') +
      ': ' + J + ' 0° to slight hyperextension (≤5–10°, no dorsal skin blanching); ' + prox + ' free';
    b.add('orth', 0, D - 1, spec + '. Worn continuously 24/7' + (pinned ? ' until pin removal (~6 weeks, per radiograph)' : '') + '.',
      'Wear the splint on the tip of your ' + (thumb ? 'thumb' : 'finger') + ' all the time — day and night, including in the shower.', { m: 'Continuous orthosis' });
    if (inp.compliance === 'low' && !pinned) b.add('orth', 0, D - 1, 'Adherence concern: custom-molded or casted orthosis; consider transarticular K-wire (surgeon decision). Weekly checks.');
    b.add('prec', 0, D - 1, J + ' must stay straight at all times — any flexion can disrupt healing (restart timing per surgeon). Skin care: remove orthosis only with the finger flat on a table, ' + J + ' held straight.',
      'The tip joint must stay straight at ALL times. If you need to clean the splint, keep your finger flat on a table so the tip cannot bend. If it bends, call your therapist — you may need to restart the clock.');
    if (pinned) b.add('prec', 0, D - 1, 'Pin-site care per surgeon; keep dry.', 'Keep the pin clean and dry. Call if there is redness, pus or increasing pain around it.');
    b.add('prec', 0, D - 1, 'Check skin each visit (maceration, dorsal ulceration); refit orthosis as edema resolves.');
    b.add('ex', 0, D + 1, 'Active ' + prox + ' and MCP flexion/extension, 10× several times daily (' + J + ' kept in orthosis) to prevent stiffness' + (thumb ? '' : ' — especially PIP') + '.',
      'Bend and straighten the middle and knuckle joints of the ' + (thumb ? 'thumb' : 'finger') + ' 10 times, several times a day. Leave the splint on.');
    b.add('ex', D, D, 'If no extensor lag: begin weaning — active ' + J + ' flexion to ~20–25° (template), 10× hourly; orthosis between exercise sessions and at night. If lag >10°, resume continuous orthosis for 2 more weeks.',
      'If the tip stays straight on its own, you can start to gently bend it a little (about a quarter of the way) every hour. Wear the splint the rest of the time.', { m: 'Weaning starts' });
    b.add('ex', D + 1, D + 1, 'Progress active ' + J + ' flexion to ~35–45° if no lag.', 'You can bend the tip a little further.');
    b.add('ex', D + 2, D + 3, 'Full active ' + J + ' flexion; gentle composite flexion. No forceful passive ' + J + ' flexion.', 'Bend the tip fully on its own. Do not force it.');
    b.add('orth', D + 2, D + 3, 'Discontinue daytime orthosis; night orthosis 2 more weeks.', 'Stop wearing the splint in the day. Keep wearing it at night for 2 more weeks.', { m: 'Orthosis off (day)' });
    b.add('ex', D + 4, D + 5, 'Light strengthening as needed.', null, { m: 'Resistance' });
    b.add('func', 0, D - 1, 'Light use of hand permitted with orthosis on; protect from bumps. Cover orthosis for showering.', 'You can use the hand for light tasks with the splint on.');
    b.add('func', D, D + 3, 'Light use; avoid catching/ball-handling and jamming activities.', 'Avoid ball sports and activities that could jam the finger.');
    b.add('func', D + 4, INF, 'Unrestricted use; protective splinting for ball sports for a further ~4 weeks.', 'Normal use. Wear the splint for sports for about another month.', { m: 'Unrestricted' });
    if (r === 'mallet_bony') b.add('prec', 0, 2, 'Bony mallet: repeat lateral radiograph in orthosis at ~1 week to confirm joint reduction (no volar subluxation).');
    var phases = [{ f: 0, u: D - 1, n: 'Continuous ' + J + ' extension' }, { f: D, u: D + 3, n: 'Weaning' }, { f: D + 4, u: INF, n: 'Return to full activity' }];
    return { items: b.items, phases: phases, spec: spec, K: { full: D + 4 } };
  }

  function buildBoutonniereClosed(inp) {
    var b = new Builder();
    var spec = 'PIP extension orthosis (cylinder cast or volar gutter): PIP 0°, DIP and MCP free';
    b.add('orth', 0, 5, spec + '; worn continuously for 6 weeks.', 'Wear the splint that keeps the middle joint of your finger straight all the time for 6 weeks.', { m: 'Continuous orthosis' });
    b.add('ex', 0, 7, 'Active and passive DIP flexion with PIP held at 0° (terminal tendon / ORL stretch), 10× hourly — keeps lateral bands dorsal and mobile.',
      'Every hour, bend the tip joint of the finger 10 times while the splint keeps the middle joint straight.');
    b.add('prec', 0, 5, 'PIP must remain at 0° continuously. Recheck PIP extension each visit; refit as edema resolves.', 'The middle joint must stay straight all the time.');
    b.add('ex', 6, 6, 'If no PIP extensor lag: active PIP flexion 0–30°, 10× hourly; orthosis between exercise sessions and at night.', 'You can start gently bending the middle joint a little every hour.', { m: 'Weaning starts' });
    b.add('ex', 7, 7, 'Progress active PIP flexion to 50–60°.');
    b.add('ex', 8, 9, 'Full active composite flexion. If lag >10–15° recurs, return to full-time orthosis 2 weeks.', 'Bend the finger fully.');
    b.add('orth', 8, 9, 'Discontinue daytime orthosis; night extension orthosis until week 10.', 'Stop the day splint; keep the night splint for 2 more weeks.', { m: 'Orthosis off (day)' });
    b.add('ex', 10, 11, 'Progressive strengthening.', null, { m: 'Resistance' });
    b.add('func', 0, 5, 'Light use with orthosis on.', 'Light tasks with the splint on.');
    b.add('func', 12, INF, 'Unrestricted use.', 'Normal use.', { m: 'Unrestricted' });
    return { items: b.items, phases: [{ f: 0, u: 5, n: 'Continuous PIP extension' }, { f: 6, u: 9, n: 'Weaning' }, { f: 10, u: 11, n: 'Strengthening' }, { f: 12, u: INF, n: 'Full activity' }], spec: spec, K: { full: 12 } };
  }

  function buildCentralSlip(inp, approach) {
    var b = new Builder();
    var spec;
    if (approach === 'sam') {
      spec = 'Volar PIP/DIP immobilization orthosis 0° (between exercise sessions and at night; MCP and wrist free) + exercise templates: Template 1 PIP 30° / DIP 20–25°; Template 2 PIP 0° with DIP free (DIP limited if lateral bands repaired)';
      b.add('orth', 0, 5, spec + '.', 'You will have a splint that keeps your finger straight, plus small exercise splints that limit how far you can bend.', { m: 'Continuous orthosis' });
      b.add('ex', 0, 1, 'SAM, hourly, 20 reps, slow & unresisted: wrist 30° flexion, MCP 0°: actively flex PIP/DIP to Template 1 (PIP 30°) and actively extend fully to 0°. Then with Template 2: active DIP flexion/extension.',
        'Every hour: with your wrist bent slightly forward, slowly bend the middle joint only as far as the exercise splint allows, then straighten it fully. 20 times.', { m: 'Active motion starts' });
      b.add('ex', 2, 2, 'If no PIP extensor lag: progress template to PIP 40°.', 'Your therapist may allow a little more bending.');
      b.add('ex', 3, 3, 'Progress template to PIP 50°.');
      b.add('ex', 4, 5, 'Progress to PIP 70–80°; begin gentle composite flexion at week 5.');
      b.add('prec', 0, 5, 'Measure PIP extensor lag each visit — if lag develops, hold arc at current level and increase time in 0° orthosis. No passive PIP flexion.',
        'Only bend as far as the exercise splint allows. Never force it.');
      b.add('orth', 6, 7, 'Discontinue daytime orthosis; night extension orthosis until week 8.', 'Stop the day splint; keep the night splint for 2 more weeks.', { m: 'Orthosis off (day)' });
      b.add('ex', 6, 7, 'Full active composite flexion; gentle passive flexion from week 7 if no lag.');
    } else {
      spec = 'PIP extension orthosis 0° (cast or volar gutter); DIP free if lateral bands intact; MCP free';
      b.add('orth', 0, 5, spec + '; continuous 6 weeks.', 'Wear the splint that keeps the middle joint straight all the time for 6 weeks.', { m: 'Continuous orthosis' });
      b.add('ex', 0, 5, 'Active/passive DIP flexion with PIP held at 0° (if lateral bands intact); active MCP ROM, 10× hourly.', 'Every hour, bend the tip joint 10 times while the splint keeps the middle joint straight.');
      b.add('prec', 0, 5, 'PIP must remain at 0° continuously.', 'The middle joint must stay straight all the time.');
      b.add('ex', 6, 6, 'Active PIP flexion 0–30°, progress 15–20°/week if no lag; orthosis between exercise and at night.', 'You can start gently bending the middle joint.', { m: 'Active motion starts' });
      b.add('ex', 7, 7, 'Progress active PIP flexion to 50–60°.');
      b.add('orth', 8, 9, 'Discontinue daytime orthosis; night orthosis until week 10.', 'Stop the day splint; keep the night splint for 2 more weeks.', { m: 'Orthosis off (day)' });
      b.add('ex', 8, 9, 'Full active composite flexion; gentle passive flexion if no lag.');
    }
    var res = approach === 'sam' ? 8 : 10;
    b.add('ex', res, res + 1, 'Progressive strengthening.', 'You may start strengthening.', { m: 'Resistance' });
    b.add('ex', 2, 10, 'Scar management once healed; edema control (light wrap).', 'Massage the scar once healed.');
    b.add('func', 0, 5, 'Light use only' + (approach === 'sam' ? ' with orthosis on' : '') + '; no gripping.', 'Light tasks only. No gripping.');
    b.add('func', 12, INF, 'Unrestricted use.', 'Normal use.', { m: 'Unrestricted' });
    return { items: b.items, phases: approach === 'sam'
      ? [{ f: 0, u: 5, n: 'Short arc motion' }, { f: 6, u: 7, n: 'Orthosis weaning' }, { f: 8, u: 11, n: 'Strengthening' }, { f: 12, u: INF, n: 'Full activity' }]
      : [{ f: 0, u: 5, n: 'PIP immobilization' }, { f: 6, u: 9, n: 'Mobilization & weaning' }, { f: 10, u: 11, n: 'Strengthening' }, { f: 12, u: INF, n: 'Full activity' }], spec: spec, K: { full: 12 } };
  }

  function buildRME(inp, risk) {
    var b = new Builder(), z = inp.zone, closed = inp.repair === 'sagittal_closed';
    var wristEnd = closed ? -1 : z === 'VII' ? 3 : 2;
    var R = risk.ruptureHigh ? 1 : 0;
    var spec = 'Relative motion extension (yoke) orthosis: injured digit(s) MCP positioned 15–20° more extended than adjacent uninjured digits' +
      (closed ? '' : '; PLUS forearm-based wrist orthosis 20–25° extension (ICAM) weeks 0–' + (wristEnd + 1));
    b.add('orth', 0, 0, 'Fabricate orthoses POD 2–5. ' + spec + '.', 'Your therapist will make a small ring-like splint that holds the injured finger slightly straighter than its neighbours' + (closed ? '.' : ', plus a wrist splint.'));
    if (!closed) b.add('orth', 0, wristEnd, 'Wrist orthosis + yoke worn at all times (off for hygiene only, wrist kept extended).', 'Wear both splints all the time. Take them off only to wash.');
    b.add('orth', wristEnd + 1, 4 + R, 'Yoke worn at all times' + (closed ? '' : '; wrist orthosis discontinued') + '.', closed ? 'Wear the finger splint all the time.' : 'You can stop wearing the wrist splint. Keep wearing the finger splint all the time.', closed ? null : { m: 'Wrist orthosis off' });
    b.add('orth', 5 + R, 6 + R, 'Yoke only for heavier activity and outdoors.', 'Wear the finger splint only for heavier tasks and when out.');
    b.add('orth', 7 + R, 7 + R, 'Discontinue yoke.', 'You can stop wearing the finger splint.', { m: 'Orthosis off (day)' });
    b.add('ex', 0, 4 + R, 'Full active finger flexion and extension within the yoke, frequently through the day. No passive flexion.',
      'Bend and straighten your fingers fully and often while wearing the splint(s).', { m: 'Active motion starts' });
    if (!closed) b.add('ex', wristEnd + 1, 4 + R, 'Active wrist flexion/extension with fingers relaxed.', 'Gently move your wrist up and down with your fingers relaxed.');
    b.add('ex', 5 + R, 6 + R, 'Composite flexion: full fist with wrist neutral → progressively into wrist flexion.', 'You can start making a fist while bending your wrist.', { m: 'Full active fist' });
    b.add('ex', 7 + R, 8 + R, 'Gentle passive flexion if no lag; light resistive exercise.', 'Start light strengthening.', { m: 'Resistance' });
    var full = (z === 'VII' ? 12 : 10) + R;
    if (closed) full = 8;
    b.add('ex', 9 + R, full - 1, 'Progressive strengthening and work-simulation.');
    b.add('ex', 1, 10, 'Edema control; scar management once healed (dorsal adhesions common — mobilize scar).', 'Massage the scar once healed.');
    b.add('prec', 0, 6 + R, 'Monitor extensor lag at MCP/PIP each visit: lag >10–15° → reduce activity, keep yoke full-time longer, defer composite flexion.',
      'If the finger starts to droop and won\'t straighten fully, tell your therapist.');
    b.add('prec', 0, 4 + R, 'Relative motion requires the uninjured neighbour(s) to remain free; check yoke fit (no PIP/web pressure).');
    if (z === 'VII') b.add('prec', 2, 8, 'Zone VII: retinacular adhesions common — emphasize differential extensor gliding (EDC/EIP/EDM isolation).');
    b.add('func', 0, 4 + R, 'Light functional use in orthoses (writing, keyboard, light ADLs); nothing heavier than ~0.5 kg.',
      'You can use the hand for light tasks like writing and typing in the splints. Nothing heavier than a cup of coffee.');
    b.add('func', 5 + R, full - 1, 'Progressive functional use; no heavy lifting or forceful gripping.', 'More everyday use. Still no heavy lifting.');
    b.add('func', full, INF, 'Unrestricted use.', 'Most people can return to full use now.', { m: 'Unrestricted' });
    return { items: b.items, phases: [{ f: 0, u: closed ? 4 : wristEnd, n: closed ? 'Relative motion orthosis' : 'Phase 1 — wrist orthosis + yoke' },
      { f: closed ? 5 : wristEnd + 1, u: 4 + R, n: closed ? 'Weaning' : 'Phase 2 — yoke only' }, { f: 5 + R, u: 6 + R, n: 'Phase 3 — composite motion' },
      { f: 7 + R, u: full - 1, n: 'Strengthening' }, { f: full, u: INF, n: 'Full activity' }].filter(function (p) { return p.u >= p.f; }), spec: spec, K: { full: full } };
  }

  function buildExtImm(inp, risk) {
    var b = new Builder(), z = inp.zone, child = inp.age === 'child';
    var R = risk.ruptureHigh ? 2 : 0;
    var imm = z === 'VIII' ? 5 : 4;
    var ip = z === 'IV' ? 'PIP/DIP 0°' : 'IPs free (active IP motion permitted with MCPs held)';
    var spec = z === 'VIII'
      ? 'Forearm-based volar orthosis: wrist 30–45° extension, MCPs 0–20° flexion, IPs free (include elbow if repair at proximal muscle bellies, per surgeon)'
      : 'Forearm-based volar orthosis: wrist 30–40° extension, MCPs 0–20° flexion (include adjacent digits), ' + ip;
    if (child) spec += '. Child: cast';
    b.add('orth', 0, imm - 1, spec + '; worn continuously.', 'Wear your splint all the time, day and night.', { m: 'Continuous orthosis' });
    b.add('ex', 0, imm - 1, z === 'IV' || child ? 'No exercise of injured digits; shoulder/elbow ROM.' : 'Active IP flexion/extension with MCPs held in orthosis, 10× hourly (unless surgeon restricts); shoulder/elbow ROM.',
      z === 'IV' || child ? 'Keep your shoulder and elbow moving.' : 'Bend and straighten the end joints of your fingers inside the splint, 10 times every hour.');
    b.add('ex', imm, imm, 'Begin active MCP flexion/extension with wrist extended (MCP 0–30°, progress ~15°/week); tenodesis; orthosis between exercise and at night.',
      'Your therapist will start gentle bending of the knuckles.', { m: 'Active motion starts' });
    b.add('ex', imm + 1, imm + 1, 'Active wrist flexion/extension with fingers relaxed; increase MCP arc.');
    b.add('ex', imm + 2, imm + 3, 'Composite flexion (fist with wrist neutral → wrist flexion); gentle passive flexion if no lag.', 'You can make a full fist.', { m: 'Full active fist' });
    b.add('orth', imm + 2, imm + 2, 'Discontinue daytime orthosis; night orthosis 2 more weeks if lag present.', 'Stop wearing the splint in the day.', { m: 'Orthosis off (day)' });
    b.add('ex', 8 + R, 9 + R, 'Light resistive exercise; progress to strengthening.', 'You may start light strengthening.', { m: 'Resistance' });
    b.add('ex', 1, 10, 'Edema control; scar management once healed.', 'Massage the scar once healed.');
    b.add('prec', 0, imm + 1, 'No active composite flexion or passive flexion stretch. Monitor extensor lag; if lag >10–15° slow progression.', 'Do not make a fist or force the fingers to bend.');
    b.add('func', 0, imm + 1, 'No functional use of injured hand.', 'Do not use the hand for tasks yet.');
    b.add('func', imm + 2, 11 + R, 'Light → moderate functional use; no heavy lifting.', 'Light tasks, building up gradually. No heavy lifting.');
    b.add('func', 12 + R, INF, 'Unrestricted use.', 'Most people can return to full use now.', { m: 'Unrestricted' });
    return { items: b.items, phases: [{ f: 0, u: imm - 1, n: 'Immobilization' }, { f: imm, u: imm + 1, n: 'Early mobilization' }, { f: imm + 2, u: 7 + R, n: 'Composite motion' }, { f: 8 + R, u: 11 + R, n: 'Strengthening' }, { f: 12 + R, u: INF, n: 'Full activity' }], spec: spec, K: { full: 12 + R } };
  }

  function buildThumbExt(inp, approach, risk) {
    var b = new Builder(), z = inp.zone, transfer = inp.repair === 'transfer';
    var R = risk.ruptureHigh ? 2 : 0;
    var spec = 'Forearm-based thumb orthosis: wrist 30° extension, thumb CMC neutral / slight radial abduction (retropulsion for transfer), MP 0°, IP 0°; fingers free' +
      ((z === 'T-II' || z === 'T-III') && !transfer ? ' (hand-based acceptable for T-II/T-III per surgeon)' : '');
    if (transfer && approach === 'eam') {
      b.add('orth', 0, 3, spec + '; worn between exercise sessions and at night.', 'Wear the thumb splint between exercises and at night.');
      b.add('orth', 4, 5, 'Night orthosis only.', 'Wear the splint only at night.', { m: 'Orthosis off (day)' });
      b.add('ex', 0, 2, 'From POD 3–5, hourly: active thumb IP flexion/extension and active extension/retropulsion with wrist extended; transfer re-education (extend index + thumb together → thumb alone). Avoid combined wrist flexion + thumb flexion.',
        'Every hour: lift your thumb up and back, and bend and straighten the tip. Practise lifting your index finger and thumb together, then the thumb alone.', { m: 'Active motion starts' });
      b.add('ex', 3, 5, 'Progress to opposition toward small finger base; light functional use.');
      b.add('ex', 6, 7, 'Composite thumb flexion with wrist flexion/ulnar deviation; light resistance.', 'You may start light strengthening.', { m: 'Resistance' });
      b.add('prec', 0, 5, 'No composite stretch (thumb flexion across palm + wrist flexion) before week 6.', 'Do not bend your thumb into your palm while bending your wrist down.');
      b.add('func', 0, 5, 'Light functional use.', 'Light tasks only.');
      b.add('func', 10 + R, INF, 'Unrestricted use.', 'Normal use.', { m: 'Unrestricted' });
      return { items: b.items, phases: [{ f: 0, u: 3, n: 'Early active mobilization' }, { f: 4, u: 5, n: 'Night orthosis, progressive motion' }, { f: 6, u: 9 + R, n: 'Strengthening' }, { f: 10 + R, u: INF, n: 'Full activity' }], spec: spec, K: { full: 10 + R } };
    }
    b.add('orth', 0, 3, spec + '; worn continuously.', 'Wear your thumb splint all the time, day and night.', { m: 'Continuous orthosis' });
    b.add('ex', 0, 3, 'Active finger ROM (fingers free); no thumb flexion.', 'Move your fingers freely. Do not bend the thumb.');
    b.add('ex', 4, 4, 'Active thumb IP flexion/extension with MP and wrist supported in extension; active MP; orthosis between exercise and at night.' + (transfer ? ' Begin transfer re-education.' : ''),
      'Your therapist will start gentle thumb bending.', { m: 'Active motion starts' });
    b.add('ex', 5, 5, 'Combined MP + IP flexion; opposition to index/long.');
    b.add('orth', 6, 6, 'Discontinue daytime orthosis; night orthosis 2 more weeks if lag.', 'Stop wearing the splint in the day.', { m: 'Orthosis off (day)' });
    b.add('ex', 6, 7, 'Opposition to small finger base; composite thumb flexion with gentle wrist flexion from week 7.', null, { m: 'Full active fist' });
    b.add('ex', 8 + R, 9 + R, 'Light resistive exercise (pinch, putty).', 'You may start light strengthening.', { m: 'Resistance' });
    b.add('ex', 1, 10, 'Edema & scar management.', 'Massage the scar once healed.');
    b.add('prec', 0, 5, 'No composite thumb flexion + wrist flexion; monitor IP/MP extensor lag.', 'Do not bend your thumb into your palm while bending your wrist down.');
    b.add('func', 0, 5, 'No functional use of thumb.', 'Do not use the thumb for tasks yet.');
    b.add('func', 6, 11 + R, 'Light → moderate use; no forceful pinch.', 'Light tasks, building up gradually.');
    b.add('func', 12 + R, INF, 'Unrestricted use.', 'Most people can return to full use now.', { m: 'Unrestricted' });
    return { items: b.items, phases: [{ f: 0, u: 3, n: 'Immobilization' }, { f: 4, u: 5, n: 'Early mobilization' }, { f: 6, u: 7 + R, n: 'Composite motion' }, { f: 8 + R, u: 11 + R, n: 'Strengthening' }, { f: 12 + R, u: INF, n: 'Full activity' }], spec: spec, K: { full: 12 + R } };
  }

  function buildExtPartial(inp) {
    var b = new Builder();
    var spec = 'Protective orthosis holding the involved joint(s) in extension for comfort 2–3 weeks; removed for exercise';
    b.add('orth', 0, 2, spec + '.', 'Wear the splint between exercises for the first 2–3 weeks.');
    b.add('orth', 3, 3, 'Discontinue orthosis.', 'You can stop wearing the splint.', { m: 'Orthosis off (day)' });
    b.add('ex', 0, 3, 'From POD 3: active ROM within comfort, 10× every 2 hours.', 'Gently bend and straighten your fingers every 2 hours.', { m: 'Active motion starts' });
    b.add('ex', 4, 5, 'Composite flexion; gentle passive flexion.');
    b.add('ex', 6, 7, 'Strengthening.', 'You may start strengthening.', { m: 'Resistance' });
    b.add('prec', 0, 3, 'Monitor for extensor lag (would suggest a larger injury than estimated).');
    b.add('func', 0, 5, 'Light use.', 'Light tasks only.');
    b.add('func', 8, INF, 'Unrestricted use.', 'Normal use.', { m: 'Unrestricted' });
    return { items: b.items, phases: [{ f: 0, u: 2, n: 'Protected motion' }, { f: 3, u: 5, n: 'Active motion' }, { f: 6, u: 7, n: 'Strengthening' }, { f: 8, u: INF, n: 'Full activity' }], spec: spec, K: { full: 8 } };
  }

  // ---------------------------------------------------------------- associated injury modifiers
  function applyAssociated(inp, plan, approach) {
    var a = inp.assoc || {}, b = new Builder(), warn = [];
    var full = (plan.K && plan.K.full) || 12;
    if (a.dnerve) {
      b.add('prec', 0, 12, 'Digital nerve repair: insensate area — protect from heat, cold, sharp objects; visual compensation.',
        'Part of your finger may be numb. Protect it from hot water, stoves, cold and sharp objects — you may not feel an injury.');
      b.add('ex', 3, 12, 'Desensitization once wound healed; early-phase sensory re-education (protective sensation); late-phase discriminative re-education when moving 2-PD/protective sensation returns. Track Tinel advance (~1 mm/day).',
        'Feeling comes back slowly — about 1 inch (2–3 cm) a month. Tingling as it returns is normal.');
      if (a.dnerveTension && inp.system === 'flexor') {
        b.add('orth', 0, 3, 'Digital nerve repaired under tension: orthosis holds PIP ~30° flexion for weeks 0–3.');
        b.add('orth', 4, 6, 'Bring PIP to full extension gradually (~10°/week) — remodel orthosis weekly.');
        b.add('prec', 0, 5, 'No passive IP extension stretch until week 6 (nerve under tension).');
      }
    }
    if (a.median || a.ulnar) {
      b.add('orth', 0, 3, 'Nerve repair at wrist: maintain wrist 20–30° flexion weeks 0–3; then progress wrist toward neutral ~10°/week (remodel orthosis).');
      b.add('prec', 0, 7, 'Avoid combined wrist + finger extension stretch until week 8 (nerve tension).');
      b.add('prec', 0, 26, 'Insensate ' + (a.median ? 'thumb/index/long/radial ring' : '') + (a.median && a.ulnar ? ' and ' : '') + (a.ulnar ? 'small/ulnar ring' : '') + ' — burn/cut protection education.',
        'Parts of your hand may be numb. Protect them from heat, cold and sharp objects.');
      b.add('ex', 3, 26, 'Desensitization, sensory re-education (early then late phase); intrinsic muscle monitoring (MMT, pinch, Froment/thenar opposition). Motor recovery expected over months — reassess at 3, 6, 9, 12 months; refer back if no motor recovery for tendon-transfer planning.',
        'Nerves heal slowly — about 1 inch (2–3 cm) per month. Full recovery can take a year or more, and you may need therapy for several months.');
      if (a.ulnar) b.add('orth', 6, 26, 'Ulnar nerve: hand-based anti-claw orthosis (ring/small MCP flexion block ~30–45°) once DBO discontinued, until intrinsic recovery.',
        'You will get a small splint to stop the ring and little fingers from curling ("clawing") while the nerve heals.');
      if (a.median) b.add('orth', 4, 26, 'Median nerve: thumb web-space (C-bar) orthosis at night to prevent first web contracture until thenar recovery.',
        'You may wear a night splint to keep the space between your thumb and index finger open.');
      warn.push('Nerve repair at the wrist dominates long-term outcome — plan therapy for 6–12 months, not 12 weeks.');
    }
    if (a.sensoryDorsal) {
      b.add('prec', 0, 12, 'Dorsal sensory nerve repair (SRN / dorsal ulnar sensory branch): protect area; desensitization from week 3; watch for neuroma / painful Tinel.',
        'The back of your hand may be numb or sensitive. Gentle rubbing with different textures helps once healed.');
    }
    if (a.dartery || a.revasc) {
      b.add('prec', 0, a.revasc ? 4 : 2, (a.revasc ? 'Revascularization/replant' : 'Digital artery repair') + ': check colour, capillary refill, temperature, turgor every visit; no ice; warm room; no nicotine (all forms); no circumferential or tight compressive wraps; elevate at heart level unless surgeon directs otherwise.',
        'Keep your hand warm. Do not smoke, vape or use nicotine in any form — it can block the repaired blood vessel. No ice.');
      if (a.revasc) {
        b.add('prec', 0, 0, 'Do not begin motion until surgeon confirms stable perfusion (typically POD 5–7). Stop exercise if colour changes during session.');
        if (approach === 'eam') warn.push('Revascularization with early active motion: confirm with surgeon — most protocols use passive motion only for the first 3 weeks.');
      }
    }
    if (a.fxStable) b.add('prec', 0, 6, 'Fracture with stable fixation: confirm with fracture surgeon which joints may move; avoid torsional/resisted loading across fracture until radiographic union (~6 weeks).');
    if (a.fxUnstable) {
      b.add('prec', 0, 5, 'K-wires / unstable fixation: joints spanned by wires cannot move until removal (~4–6 weeks). Pin-site care. High adhesion risk — plan early tenolysis discussion if plateau.',
        'Keep the pins clean and dry. Call if there is redness, pus or increasing pain around a pin.');
      if (approach !== 'imm' && approach !== 'fixed') warn.push('Unstable fracture fixation with a motion protocol: confirm which joints may move.');
    }
    if (a.pulley && inp.system === 'flexor') b.add('orth', 3, Math.max(full, 12), 'Pulley ring (thermoplastic or Velcro) over reconstructed/repaired pulley from start of active flexion; continue during resistive activity until ~12 weeks.',
      'Wear the small ring splint on your finger whenever you exercise or use your hand.');
    if (a.graftFlap) b.add('prec', 0, 1, 'Skin graft/flap: no shear over graft for 5–7 days; wound care per surgeon; motion that tensions the flap only once cleared. Compression for scar from week 3.',
      'Keep the dressing clean and dry. Follow your surgeon\'s instructions for the skin graft or flap.');
    if (a.fightBite) {
      b.add('prec', 0, 2, 'Human bite / fight bite: complete antibiotic course; daily wound check; any rising pain, erythema, swelling or drainage → urgent surgical review (septic arthritis). Motion begins once infection controlled.',
        'Finish all your antibiotics. Call right away if the wound becomes redder, more swollen, drains pus or the pain gets worse.');
    }
    plan.items = plan.items.concat(b.items);
    return warn;
  }

  function applyPatientModifiers(inp, plan, risk) {
    var b = new Builder(), r = inp.risks || {};
    if (r.smoker) b.add('prec', 0, 12, 'Smoking/nicotine impairs tendon, nerve and wound healing — cessation counselling.', 'Smoking and vaping slow healing and raise the chance of the repair failing. This is a very good time to stop.');
    if (r.diabetes) b.add('prec', 0, 12, 'Diabetes: monitor wound healing and stiffness; glycaemic control.');
    if (r.inflammatory) b.add('prec', 0, 12, 'Inflammatory arthritis / steroids: tissue quality poor; progress conservatively.');
    if (inp.age === 'older') b.add('prec', 0, 12, 'Older adult: higher risk of joint stiffness — prioritize uninvolved-joint ROM and edema control.');
    if (r.heavyLabor) b.add('func', 8, 16, 'Heavy manual work: graded return (light duty first); full duty typically 12–16 weeks; consider work-conditioning / FCE.',
      'If your job involves heavy work, you will usually go back on light duties first.');
    if (risk.adhesionHigh) b.add('prec', 4, 12, 'High adhesion risk (' + risk.adhesion.join(', ') + '): progress by tendon excursion — if active lag persists, advance to blocking/resisted glide sooner (surgeon-approved). If plateau at 3–6 months with good passive ROM, discuss tenolysis.');
    plan.items = plan.items.concat(b.items);
  }

  // ---------------------------------------------------------------- ICD-10 (subsequent encounter, D)
  function icdCodes(inp) {
    var out = [];
    var side = inp.side, L = side === 'L', R = side === 'R';
    var thumb = inp.digitType === 'thumb';
    var hand6 = { index: [0, 1], long: [2, 3], ring: [4, 5], small: [6, 7] };     // S66.x2_, S64.49_, S65.51_
    var fore6 = { index: [1, 2], long: [3, 4], ring: [5, 6], small: [7, 8] };      // S56.x2_
    var r = inp.repair, z = inp.zone;
    var ch = (r === 'graft' || r === 'stage1' || r === 'tenolysis') ? 'S' : 'D';
    var chNote = ch === 'S' ? ' (sequela — late reconstruction)' : '';
    function fingerCodes(base, map, desc) {
      if (!R && !L) return out.push({ code: base + '9' + ch, desc: desc + ', unspecified digit/side', verify: true });
      (inp.fingers || []).forEach(function (f) {
        out.push({ code: base + map[f][L ? 1 : 0] + ch, desc: desc + ', ' + sideText(inp) + ' ' + f + chNote });
      });
    }
    var closed = ['mallet_closed', 'mallet_bony', 'mallet_pinned', 'boutonniere_closed', 'sagittal_closed', 'avulsion'];
    if (inp.system === 'flexor') {
      if (thumb) out.push({ code: (z === 'T-V' ? 'S56.02' : 'S66.02') + (R ? '1' : L ? '2' : '9') + ch, desc: 'Laceration of long flexor (FPL), ' + (sideText(inp) || 'unspecified') + ' thumb' + chNote, verify: r === 'avulsion' });
      else fingerCodes(z === 'V' ? 'S56.12' : 'S66.12', z === 'V' ? fore6 : hand6, 'Laceration of flexor tendon');
      if (r === 'avulsion') out.push({ code: '—', desc: 'Closed avulsion: select strain/other-injury code (S66.0-/S66.1-) per mechanism', verify: true });
    } else {
      if (r === 'mallet_closed' || r === 'mallet_pinned' || r === 'mallet_bony') {
        if (!thumb) out.push({ code: L ? 'M20.012' : R ? 'M20.011' : 'M20.019', desc: 'Mallet finger (or acute injury code per payer)', verify: true });
        if (r !== 'mallet_closed') out.push({ code: 'S62.6—', desc: 'Fracture of distal phalanx — select by digit and displacement', verify: true });
        if (thumb) out.push({ code: 'S66.2—', desc: 'Injury of extensor tendon of thumb — select per mechanism', verify: true });
      } else if (r === 'transfer') {
        out.push({ code: 'M66.23' + (R ? '1' : L ? '2' : '9'), desc: 'Spontaneous rupture of extensor tendons, forearm (EPL) — confirm site', verify: true });
      } else if (r === 'boutonniere_closed' || r === 'sagittal_closed') {
        out.push({ code: 'S66.3—', desc: 'Injury of extensor tendon of finger — select strain/other per mechanism', verify: true });
      } else if (thumb) {
        out.push({ code: 'S66.22' + (R ? '1' : L ? '2' : '9') + ch, desc: 'Laceration of extensor tendon, ' + (sideText(inp) || 'unspecified') + ' thumb' });
      } else {
        fingerCodes(z === 'VIII' ? 'S56.42' : 'S66.32', z === 'VIII' ? fore6 : hand6, 'Laceration of extensor tendon');
      }
    }
    var a = inp.assoc || {};
    if (a.dnerve) {
      if (thumb) out.push({ code: 'S64.3' + (R ? '1' : L ? '2' : '0') + 'XD', desc: 'Injury of digital nerve of thumb' });
      else if (R || L) (inp.fingers || []).forEach(function (f) { out.push({ code: 'S64.49' + hand6[f][L ? 1 : 0] + 'D', desc: 'Injury of digital nerve, ' + sideText(inp) + ' ' + f }); });
    }
    if (a.median) out.push({ code: 'S64.1' + (R ? '1' : L ? '2' : '0') + 'XD', desc: 'Injury of median nerve at wrist/hand level' });
    if (a.ulnar) out.push({ code: 'S64.0' + (R ? '1' : L ? '2' : '0') + 'XD', desc: 'Injury of ulnar nerve at wrist/hand level' });
    if (a.dartery) {
      if (thumb) out.push({ code: 'S65.41' + (R ? '1' : L ? '2' : '9') + 'D', desc: 'Laceration of blood vessel of thumb' });
      else if (R || L) (inp.fingers || []).forEach(function (f) { out.push({ code: 'S65.51' + hand6[f][L ? 1 : 0] + 'D', desc: 'Laceration of blood vessel, ' + sideText(inp) + ' ' + f }); });
    }
    return out;
  }

  // ---------------------------------------------------------------- main
  function validate(inp) {
    var e = [];
    if (!inp.system) e.push('Choose flexor or extensor.');
    if (inp.digitType !== 'thumb' && !(inp.fingers || []).length) e.push('Select at least one finger.');
    if (!inp.zone) e.push('Choose a zone.');
    if (!inp.repair) e.push('Choose the repair / management type.');
    return e;
  }

  function generate(inp) {
    var errors = validate(inp);
    if (errors.length) return { errors: errors };
    // drop repairs that don't exist for this zone
    var ro = repairOptions(inp.system, inp.digitType, inp.zone);
    if (!ro.some(function (o) { return o.id === inp.repair; })) return { errors: ['That repair type is not available for this zone.'] };

    var rec = recommend(inp);
    var opts = approachOptions(inp);
    var approach = rec.approach, warnings = [];
    if (inp.approachOverride && inp.approachOverride !== 'auto' && opts.indexOf(inp.approachOverride) >= 0 && inp.approachOverride !== rec.approach) {
      approach = inp.approachOverride;
      warnings.push('Override: ' + APPROACHES[approach].label + ' selected instead of the recommended ' + APPROACHES[rec.approach].label + '.');
      if (approach === 'eam' && Number(inp.strands) === 2) warnings.push('Early active motion on a 2-strand core repair has a high rupture risk — strongly reconsider.');
      if (approach === 'eam' && inp.compliance !== 'high') warnings.push('Early active motion requires a reliable, well-supervised patient.');
      if (approach !== 'imm' && (inp.age === 'child' || inp.compliance === 'low')) warnings.push('Motion protocol selected for a child or a patient with low adherence — rupture risk is increased.');
    }
    var risk = riskProfile(inp);
    var plan;
    var r = inp.repair;
    if (inp.system === 'flexor') {
      if (r === 'partial') plan = buildFlexorPartial(inp);
      else if (r === 'stage1') plan = buildStage1(inp);
      else if (r === 'tenolysis') plan = buildTenolysis(inp);
      else plan = buildFlexor(inp, approach, risk);
    } else {
      if (r.indexOf('mallet') === 0 || ((r === 'ext_repair') && (inp.zone === 'I' || inp.zone === 'II' || inp.zone === 'T-I'))) plan = buildMallet(inp);
      else if (r === 'boutonniere_closed') plan = buildBoutonniereClosed(inp);
      else if (r === 'partial') plan = buildExtPartial(inp);
      else if (inp.digitType === 'thumb') plan = buildThumbExt(inp, approach, risk);
      else if (inp.zone === 'III') plan = buildCentralSlip(inp, approach);
      else if (r === 'sagittal_closed') plan = buildRME(inp, risk);
      else if (approach === 'rme') plan = buildRME(inp, risk);
      else plan = buildExtImm(inp, risk);
    }
    warnings = warnings.concat(applyAssociated(inp, plan, approach));
    applyPatientModifiers(inp, plan, risk);
    if (risk.ruptureHigh && ['fixed'].indexOf(approach) < 0) warnings.push('Elevated rupture risk (' + risk.rupture.join(', ') + '): resistive exercise and return to full use pushed back.');
    if (inp.compliance === 'moderate') warnings.push('Moderate adherence: schedule therapy at least 2×/week through week 6 and re-teach the home program at every visit.');

    plan.phases = plan.phases.filter(function (p) { return p.u >= p.f; });
    var maxF = 0;
    plan.items.forEach(function (it) { if (it.f > maxF && it.f < INF) maxF = it.f; });
    var lastWeek = Math.min(Math.max(12, maxF), 16);

    return {
      input: inp,
      approach: approach,
      approachLabel: APPROACHES[approach].label,
      recommended: rec.approach,
      recommendedLabel: APPROACHES[rec.approach].label,
      why: rec.why,
      options: opts,
      warnings: warnings,
      risk: risk,
      items: plan.items,
      phases: plan.phases,
      spec: plan.spec,
      lastWeek: lastWeek,
      milestones: milestones(plan.items),
      title: titleFor(inp),
      icd: icdCodes(inp)
    };
  }

  function milestones(items) {
    var m = {};
    items.forEach(function (it) { if (it.m && (m[it.m] === undefined || it.f < m[it.m])) m[it.m] = it.f; });
    return Object.keys(m).map(function (k) { return { label: k, week: m[k] }; }).sort(function (a, b) { return a.week - b.week; });
  }

  function titleFor(inp) {
    var z = zoneObj(inp);
    return cap(sideText(inp) + ' ' + digitText(inp)).trim() + ' — ' + inp.system + ' ' + z.label.replace('Zone', 'zone');
  }
  function cap(s) { s = (s || '').trim(); return s.charAt(0).toUpperCase() + s.slice(1); }

  /** items active in week w, flagged new if they started that week */
  function weekItems(plan, w, cat) {
    return plan.items.filter(function (it) { return it.c === cat && it.f <= w && it.u >= w; })
      .map(function (it) { return { t: it.t, isNew: it.f === w, m: it.m }; })
      .sort(function (a, b) { return (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0); });
  }
  function phaseFor(plan, w) {
    return plan.phases.filter(function (p) { return p.f <= w && p.u >= w; })[0] || null;
  }

  // ---------------------------------------------------------------- dates
  function addDays(iso, d) {
    if (!iso) return null;
    var p = iso.split('-').map(Number);
    var dt = new Date(Date.UTC(p[0], p[1] - 1, p[2]));
    dt.setUTCDate(dt.getUTCDate() + d);
    return dt;
  }
  function fmtDate(dt) {
    if (!dt) return '';
    var M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return M[dt.getUTCMonth()] + ' ' + dt.getUTCDate();
  }
  function weekDates(iso, w) {
    if (!iso) return '';
    return fmtDate(addDays(iso, w * 7)) + ' – ' + fmtDate(addDays(iso, w * 7 + 6));
  }
  function podToday(iso, todayIso) {
    if (!iso) return null;
    var a = addDays(iso, 0), b = addDays(todayIso, 0);
    return Math.round((b - a) / 86400000);
  }

  // ---------------------------------------------------------------- therapy order (plain text)
  function therapyOrder(plan, extra) {
    extra = extra || {};
    var inp = plan.input, z = zoneObj(inp), L = [];
    var today = extra.today;
    var pod = podToday(inp.surgeryDate, today);
    L.push('HAND THERAPY REFERRAL / ORDER');
    L.push('Date: ' + (today || '__________'));
    L.push('Patient: ' + (extra.patient || '______________________') + '    DOB: __________');
    L.push('Referring surgeon: ' + (extra.surgeon || '______________________'));
    L.push('Refer to: Certified Hand Therapist (OT/PT)' + (extra.clinic ? ' — ' + extra.clinic : ''));
    L.push('');
    L.push('DIAGNOSIS');
    L.push('  ' + cap(sideText(inp) + ' ' + digitText(inp)) + ', ' + inp.system + ' tendon injury, ' + z.label + (z.desc ? ' — ' + z.desc : '') + '.');
    var proc = repairLabel(inp);
    if (inp.system === 'flexor' && (inp.repair === 'primary' || inp.repair === 'avulsion')) {
      proc += '; ' + inp.strands + '-strand core suture' + (inp.repair === 'primary' && inp.digitType !== 'thumb' && ['II', 'III', 'IV', 'V'].indexOf(inp.zone) >= 0 ? '; tendons repaired: ' + ({ both: 'FDS + FDP', fdp: 'FDP only', fds: 'FDS only' }[inp.tendons] || 'FDP') : '');
      if (inp.repair === 'avulsion') proc += '; fixation: ' + (inp.avulsionFix === 'button' ? 'pull-out suture over button' : 'suture anchor');
    }
    L.push('  Procedure: ' + proc + (inp.surgeryDate ? ' on ' + inp.surgeryDate + (pod !== null && pod >= 0 ? ' (POD ' + pod + ')' : '') : '') + '.');
    var assoc = assocList(inp);
    if (assoc.length) L.push('  Associated: ' + assoc.join('; ') + '.');
    if (plan.icd.length) {
      L.push('  ICD-10-CM (suggested — verify):');
      plan.icd.forEach(function (c) { L.push('    ' + c.code + '  ' + c.desc + (c.verify ? ' [verify]' : '')); });
    }
    L.push('');
    L.push('PROTOCOL: ' + plan.approachLabel.toUpperCase());
    L.push('  Evaluate and treat. First visit ' + (inp.repair === 'tenolysis' ? 'POD 0–1' : 'POD 2–5') + '.');
    L.push('  Orthosis: ' + plan.spec + '.');
    L.push('');
    L.push('MILESTONES (weeks post-op)');
    plan.milestones.forEach(function (m) { L.push('  • ' + m.label + ': week ' + m.week + (inp.surgeryDate ? ' (' + fmtDate(addDays(inp.surgeryDate, m.week * 7)) + ')' : '')); });
    L.push('');
    L.push('PHASES');
    plan.phases.forEach(function (ph) {
      var range = ph.u >= INF ? 'Week ' + ph.f + '+' : 'Weeks ' + ph.f + '–' + ph.u;
      if (ph.u === ph.f) range = 'Week ' + ph.f;
      L.push('  ' + range + ' — ' + ph.n);
      plan.items.filter(function (it) { return it.f >= ph.f && it.f <= ph.u && it.c !== 'prec'; })
        .forEach(function (it) { L.push('    - ' + it.t); });
    });
    L.push('');
    L.push('PRECAUTIONS');
    var seen = {};
    plan.items.filter(function (it) { return it.c === 'prec'; }).forEach(function (it) {
      if (seen[it.t]) return; seen[it.t] = 1;
      L.push('  • ' + it.t + ' (wk ' + it.f + (it.u >= INF ? '+' : it.u !== it.f ? '–' + it.u : '') + ')');
    });
    if (plan.warnings.length) {
      L.push('');
      L.push('CLINICAL NOTES');
      plan.warnings.forEach(function (w) { L.push('  • ' + w); });
    }
    L.push('');
    L.push('FREQUENCY / DURATION');
    L.push('  ' + frequency(plan));
    L.push('  Modalities as indicated: edema management, scar management, orthotic fabrication/modification, therapeutic exercise, home exercise program' + ((inp.assoc || {}).dnerve || (inp.assoc || {}).median || (inp.assoc || {}).ulnar ? ', sensory re-education/desensitization' : '') + '.');
    L.push('');
    L.push('NOTIFY SURGEON SAME DAY FOR');
    L.push('  • Sudden loss of active ' + (inp.system === 'flexor' ? 'flexion' : 'extension / new extensor lag') + ' or a "pop" (suspected rupture)');
    L.push('  • Signs of infection: spreading erythema, purulence, fever, escalating pain');
    if ((inp.assoc || {}).dartery || (inp.assoc || {}).revasc) L.push('  • Pale, dusky, cool digit or slow capillary refill (vascular compromise)');
    L.push('  • Plateau in active ROM with large active–passive discrepancy after week 8');
    L.push('');
    L.push('Surgeon signature: ______________________   Date: __________');
    return L.join('\n');
  }

  function frequency(plan) {
    var inp = plan.input, c = inp.compliance;
    var nerve = (inp.assoc || {}).median || (inp.assoc || {}).ulnar;
    var dur = nerve ? '6 months (re-evaluate monthly)' : (plan.lastWeek >= 14 ? '14–16 weeks' : '12 weeks');
    if (inp.repair && inp.repair.indexOf('mallet') === 0) return 'Initial orthotic fabrication, then every 1–2 weeks for skin/orthosis checks; weekly during weaning. Duration ' + dur + '.';
    if (c === 'high') return '2–3×/week weeks 0–6, then 1–2×/week to discharge. Duration ' + dur + '.';
    if (c === 'moderate') return '3×/week weeks 0–6 (re-teach HEP each visit), then 2×/week. Duration ' + dur + '.';
    return '2–3×/week; orthosis/cast checks at each visit; caregiver involvement. Duration ' + dur + '.';
  }

  function assocList(inp) {
    var a = inp.assoc || {}, L = [];
    if (a.dnerve) L.push('digital nerve repair' + (a.dnerveTension ? ' (under tension)' : ''));
    if (a.median) L.push('median nerve repair');
    if (a.ulnar) L.push('ulnar nerve repair');
    if (a.sensoryDorsal) L.push('dorsal sensory nerve repair');
    if (a.dartery) L.push('digital artery repair');
    if (a.revasc) L.push('revascularization / replantation');
    if (a.fxStable) L.push('fracture — stable fixation');
    if (a.fxUnstable) L.push('fracture — K-wires / unstable fixation');
    if (a.pulley) L.push('pulley repair / reconstruction');
    if (a.graftFlap) L.push('skin graft / flap');
    if (a.fightBite) L.push('human bite / fight bite');
    return L;
  }

  // ---------------------------------------------------------------- patient handout (structured)
  function handout(plan, extra) {
    extra = extra || {};
    var inp = plan.input, a = inp.assoc || {}, thumb = inp.digitType === 'thumb';
    var part = (sideText(inp) ? sideText(inp) + ' ' : '') + digitText(inp);
    var flex = inp.system === 'flexor';
    var H = { title: 'Your ' + part + ' tendon repair', sections: [] };
    var what = flex
      ? 'Flexor tendons are the strong cords on the palm side that let you bend your ' + (thumb ? 'thumb' : 'fingers') + '. '
      : 'Extensor tendons are the thin cords on the back of the hand that straighten your ' + (thumb ? 'thumb' : 'fingers') + '. ';
    if (inp.repair === 'mallet_closed' || inp.repair === 'mallet_bony') what += 'The tendon that straightens the tip of your ' + (thumb ? 'thumb' : 'finger') + ' has been injured. It can heal without surgery if the tip is kept straight in a splint all the time.';
    else if (inp.repair === 'boutonniere_closed') what += 'The tendon over the middle joint of your finger has been injured. It can heal without surgery if that joint is kept straight in a splint.';
    else if (inp.repair === 'sagittal_closed') what += 'The band that holds the tendon in place over your knuckle has been injured. A special splint lets it heal.';
    else if (inp.repair === 'tenolysis') what += 'Your surgeon freed the tendon from scar tissue that was stopping it from gliding. Moving it right away is the key to keeping it free.';
    else if (inp.repair === 'stage1') what += 'This was the first of two operations. A soft rod was placed to make a smooth tunnel for a new tendon later.';
    else what += 'Your surgeon has sewn the tendon back together. The repair is weakest in the first 3 weeks and takes about 3 months to become strong.';
    H.sections.push({ h: 'What happened', p: [what] });

    var rules = [];
    var hasMotion = plan.approach !== 'imm' && plan.approach !== 'fixed';
    if (inp.repair && (inp.repair.indexOf('mallet') === 0 || plan.phases[0].n.indexOf('extension') >= 0) && !flex) rules.push('Keep the splint on all the time. The tip joint must never bend until your therapist says so.');
    else rules.push('Wear your splint exactly as told. It protects the repair.');
    if (flex && inp.repair !== 'tenolysis' && inp.repair !== 'stage1') rules.push('Never grip, squeeze, lift or carry with this hand until your therapist says it is safe.');
    if (!flex && inp.repair !== 'partial') rules.push('Do not force the ' + (thumb ? 'thumb' : 'finger(s)') + ' to bend.');
    if (hasMotion || inp.repair === 'tenolysis' || inp.repair === 'stage1') rules.push('Do your exercises every hour while awake. Moving the right way stops scar tissue from gluing the tendon down.');
    rules.push('Keep your hand raised above your heart for the first week or two to control swelling.');
    rules.push('Go to every therapy appointment.');
    H.sections.push({ h: 'The most important rules', list: rules });

    // timeline by phase
    var tl = plan.phases.map(function (ph) {
      var items = plan.items.filter(function (it) { return it.p && it.f >= ph.f && it.f <= ph.u; }).map(function (it) { return it.p; });
      var uniq = items.filter(function (x, i) { return items.indexOf(x) === i; });
      var when = ph.u >= INF ? 'From week ' + ph.f : (ph.f === ph.u ? 'Week ' + ph.f : 'Weeks ' + ph.f + '–' + ph.u);
      if (inp.surgeryDate) when += ' (' + fmtDate(addDays(inp.surgeryDate, ph.f * 7)) + (ph.u >= INF ? ' onward' : ' – ' + fmtDate(addDays(inp.surgeryDate, ph.u * 7 + 6))) + ')';
      return { when: when, n: ph.n, list: uniq };
    }).filter(function (x) { return x.list.length; });
    H.timeline = tl;

    var extraSec = [];
    if (a.dnerve || a.median || a.ulnar || a.sensoryDorsal) extraSec.push('Some skin may be numb because a nerve was repaired. You may not feel a burn or cut — check your hand often, and keep it away from hot water, stoves, and sharp things. Feeling returns slowly, about 1 inch (2–3 cm) a month. Tingling as it comes back is normal.');
    if (a.dartery || a.revasc) extraSec.push('A blood vessel was repaired. Keep the hand warm. Do not smoke, vape, or use nicotine in any form. Do not put ice on it.');
    if (a.fxStable || a.fxUnstable) extraSec.push('A broken bone was also fixed. Your surgeon will tell you which joints can move.');
    if (a.fightBite) extraSec.push('Bite wounds can become infected easily. Take every dose of your antibiotics.');
    if ((inp.risks || {}).smoker) extraSec.push('Smoking and vaping slow healing and raise the chance the repair fails. Ask us for help stopping.');
    if (extraSec.length) H.sections.push({ h: 'Other things to know', p: extraSec });

    var red = [];
    if (flex) red.push('You suddenly cannot bend the ' + (thumb ? 'thumb' : 'finger') + ', or you felt a "pop" or snap.');
    else red.push('The ' + (thumb ? 'thumb' : 'finger') + ' suddenly droops and will not straighten, or you felt a "pop".');
    red.push('Redness spreading from the wound, pus, a bad smell, or a fever.');
    red.push('Pain that keeps getting worse instead of better.');
    if (a.dartery || a.revasc) red.push('The ' + (thumb ? 'thumb' : 'finger') + ' turns pale, blue, grey, or feels cold.');
    red.push('The splint rubs, causes sores, or no longer fits.');
    H.sections.push({ h: 'Call us right away if', list: red, alert: true });

    var full = (plan.milestones.filter(function (m) { return m.label === 'Unrestricted'; })[0] || {}).week;
    var off = (plan.milestones.filter(function (m) { return m.label === 'Orthosis off (day)'; })[0] || {}).week;
    var faq = [];
    faq.push(['Shower?', 'Yes, with the splint covered by a plastic bag' + (flex && plan.approach !== 'fixed' ? ' — keep it on unless your therapist taught you how to remove it safely' : '') + '.']);
    faq.push(['Drive?', off !== undefined ? 'Not while wearing the splint. Usually possible after week ' + off + ', once you can grip the wheel safely and your surgeon agrees.' : 'Ask your surgeon.']);
    faq.push(['Work?', 'Desk or one-handed work: often within 1–2 weeks. Heavy manual work: usually ' + (full ? 'around week ' + full : 'when cleared') + '.']);
    faq.push(['Sports / gym?', full ? 'Usually around week ' + full + ', once your surgeon agrees.' : 'Ask your surgeon.']);
    H.faq = faq;
    H.contact = { phone: extra.phone || '', clinic: extra.clinic || '' };
    return H;
  }

  var api = {
    FINGERS: FINGERS, ZONES: ZONES, APPROACHES: APPROACHES, INF: INF,
    repairOptions: repairOptions, approachOptions: approachOptions, recommend: recommend,
    generate: generate, weekItems: weekItems, phaseFor: phaseFor, weekDates: weekDates,
    therapyOrder: therapyOrder, handout: handout, assocList: assocList, repairLabel: repairLabel, zoneObj: zoneObj
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TendonEngine = api;
})(this);
