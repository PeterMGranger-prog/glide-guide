# Glide Guide

*A hand surgeon's source for hand therapy following flexor or extensor tendon injuries.*

Glide Guide is a static web app that turns a flexor or extensor tendon injury into:

1. a **week-by-week rehab protocol** (orthosis, exercises, precautions, function), with calendar dates when you enter a surgery date
2. a **hand therapy order** in plain text, ready to paste, with suggested ICD-10-CM codes (subsequent encounter)
3. a **plain-language patient handout** you can print

Everything runs in the browser. Nothing is sent anywhere or stored.

## Live app

Hosted on GitHub Pages: **https://petermgranger-prog.github.io/tendon-rehab-protocols/**

### Install on iPhone (share this with colleagues)

1. Open the link above in **Safari**. Other browsers can't install it on iPhone.
2. Tap the **Share** button (the square with an arrow), then **Add to Home Screen** → **Add**.
3. Open it from the home screen icon. It opens full screen and works **without signal** once it has opened online one time.

On Android in Chrome: open the link, then go to ⋮ → **Install app**. On a desktop in Chrome or Edge: click the install icon in the address bar, or just bookmark the page.

When a new version is published, the app shows a **"A new version is available — Reload"** bar the next time it's opened online.

### Publishing an update

1. Edit the files.
2. **Bump `VERSION` in `sw.js`**, and the version line in `index.html`. Without this, installed copies keep serving the old cached files.
3. Commit and push to `main`. GitHub Pages redeploys in about a minute.

## Run locally

Serve the folder with any static server, for example:

```bash
python3 -m http.server 8765
```

Then go to http://localhost:8765.

## Files

- `protocol.js`: the clinical engine. It has no DOM code, so you can test it on its own.
- `app.js`: the form and how the output is drawn.
- `handmap.js`: the interactive hand diagram, with each zone's anatomical borders and contents.
- `styles.css`: styles, including dark mode and print.
- `sw.js` and `manifest.json`: offline cache and install settings. `icons/` holds the app icons, which `tools/make_icons.py` regenerates.
- `test.js`: runs every combination of zone, repair, adherence, age and override through the engine and checks the output's structure.

```bash
/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc protocol.js test.js
```

## Clinical logic (summary)

| Situation | Default approach |
|---|---|
| Flexor, 4+ strand core repair, high adherence | Early active motion |
| Flexor, 2-strand, moderate adherence, graft, or replant | Early passive (modified Duran) |
| Child under 10, low adherence, or unstable fracture fixation | Immobilization (3–4 weeks) |
| Extensor zones I–II, or thumb T-I | DIP/IP extension orthosis for 6 weeks (8 if presentation was late), then weaning |
| Extensor zone III repair | SAM if adherence is high, otherwise PIP immobilization |
| Extensor zones IV–VII | Relative motion extension (yoke) / ICAM, or immobilization if adherence is low or all four fingers are injured |
| Extensor zone VIII, thumb EPL repair | Immobilization |
| EIP→EPL transfer | Early active mobilization |

**Modifiers**

- Two or more rupture risk factors push resistance and full use back by 2 weeks (1 week for relative-motion protocols).
- Nerve repairs add sensory protection and re-education. Median or ulnar nerve repair changes wrist positioning and extends therapy to 6–12 months.
- Vascular repair adds perfusion checks, no ice and no nicotine.
- Repair under tension adds a PIP extension block.
- Pulley reconstruction adds pulley rings.
- A fight bite adds infection precautions.

Any recommendation can be overridden. The app warns when the chosen approach conflicts with the repair or the patient's factors.

This is decision support. The operating surgeon and treating therapist make the final call.
