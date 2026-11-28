"""Generate the Glide Guide logo and app icons.

Draws an anatomical palmar-view hand with the flexor tendon zones in distinct
colours (I coral, II orange, III gold, IV green, V blue; thumb T-I..T-III use the
matching colours) and a slim dressing wrapped around the wrist and crossing the palm.

Writes icons/logo.svg, then renders PNGs with macOS Quick Look (qlmanage) and
resizes them with sips:
  icons/icon-512.png, icons/icon-192.png, icons/apple-touch-icon.png (180),
  icons/favicon-32.png, icons/icon-maskable-512.png (smaller, for Android masks)

Run from the project root:  python3 tools/make_icons.py
"""
import os
import shutil
import subprocess
import tempfile

# hand geometry in "hand units" (same layout as handmap.js; palmar view, right hand)
FINGERS = [  # (x, width, tip_y), left to right: small, ring, long, index
    (64, 34, 92), (101, 37, 46), (141, 38, 28), (182, 37, 50)]
BASE, MCP, TCL, WRIST = 200, 214, 300, 372
THUMB = dict(tx=206, ty=338, rot=32, tip=-150, ip=-108, mp=-66)

ZONE = {'I': '#e4574b', 'II': '#f29e4c', 'III': '#f2c94c', 'IV': '#4cb07a', 'V': '#3f86c6'}
SKIN = '#f6e6d8'
INK = '#1d3940'
BG_TOP, BG_BOTTOM = '#f5fbfa', '#d9efeb'
SPLINT, STRAP = '#ffffff', '#0f766e'

PALM = ('M62,214 C60,200 66,192 80,190 L214,190 C224,192 228,200 228,214 L232,300 '
        'C234,340 224,362 212,374 L98,374 C78,366 66,344 64,310 Z')
ARM = 'M96,366 L210,366 L224,560 L82,560 Z'
THUMB_D = 'M-22,18 C-24,-20 -20,-60 -17,-133 A17,17 0 0 1 17,-133 C20,-60 24,-20 22,18 Z'


def finger_path(x, w, tip):
    cx, hb, ht = x + w / 2, w / 2, w / 2 - 3.5
    return (f'M{cx - hb},232 L{cx - ht},{tip + ht} A{ht},{ht} 0 0 1 {cx + ht},{tip + ht} '
            f'L{cx + hb},232 Z')


def joints(x, w, tip):
    L = BASE - tip
    pip, dip = BASE - 0.42 * L, BASE - 0.74 * L
    return pip, dip, (pip + dip) / 2


def dressing_band(x1, y1, x2, y2, half):
    """A slim white crepe-bandage strip from (x1,y1) to (x2,y2), `half` units either side of the centre line."""
    import math
    dx, dy = x2 - x1, y2 - y1
    L = math.hypot(dx, dy)
    ang = math.degrees(math.atan2(dy, dx))
    cx, cy = (x1 + x2) / 2, (y1 + y2) / 2
    return (f'<g transform="translate({cx:.1f},{cy:.1f}) rotate({ang:.2f})">'
            f'<rect x="{-L / 2:.1f}" y="{-half}" width="{L:.1f}" height="{2 * half}" rx="3" fill="{SPLINT}" stroke="{INK}" stroke-width="3"/>'
            f'<path d="M{-L / 2 + 5:.1f},{-half / 3:.1f} H{L / 2 - 5:.1f} M{-L / 2 + 5:.1f},{half / 3:.1f} H{L / 2 - 5:.1f}" '
            'stroke="#d3e0de" stroke-width="1.3"/></g>')


def rect(x1, y1, x2, y2, fill):
    return f'<rect x="{x1}" y="{y1}" width="{x2 - x1}" height="{y2 - y1}" fill="{fill}"/>'


def hand_svg(scale, cx=512, top=150):
    """Return the hand group, scaled so the long fingertip sits at `top` and the hand is centred on cx."""
    s = scale
    tx = cx - 184 * s
    ty = top - 28 * s
    fingers = [finger_path(*f) for f in FINGERS]
    shapes = ''.join(f'<path d="{d}"/>' for d in fingers) + f'<path d="{PALM}"/><path d="{ARM}"/>'
    out = [f'<g transform="translate({tx:.2f},{ty:.2f}) scale({s})">']
    out.append('<defs><clipPath id="hand">' + shapes + '</clipPath>'
               f'<clipPath id="thumb"><path d="{THUMB_D}"/></clipPath></defs>')
    # 1) thick outline under everything (gives one clean outer silhouette)
    out.append(f'<g fill="{INK}" stroke="{INK}" stroke-width="9" stroke-linejoin="round">{shapes}</g>')
    # 2) skin fill
    out.append(f'<g fill="{SKIN}">{shapes}</g>')
    # 3) zone colours, clipped to the hand
    z = []
    for (x, w, tip) in FINGERS:
        pip, dip, fds = joints(x, w, tip)
        z.append(rect(x - 2, tip - 4, x + w + 2, fds, ZONE['I']))
        z.append(rect(x - 2, fds, x + w + 2, MCP, ZONE['II']))
    z.append(rect(50, MCP, 240, TCL, ZONE['III']))
    z.append(rect(104, TCL, 212, WRIST, ZONE['IV']))
    z.append(rect(70, WRIST, 240, 560, ZONE['V']))
    out.append('<g clip-path="url(#hand)">' + ''.join(z) + '</g>')
    # zone boundary lines (thin, light) for crisp demarcation
    lines = []
    for (x, w, tip) in FINGERS:
        pip, dip, fds = joints(x, w, tip)
        lines.append(f'M{x},{fds} h{w}')
    lines.append(f'M56,{MCP} H236 M104,{TCL} H212 M104,{TCL} V{WRIST} M212,{TCL} V{WRIST} M70,{WRIST} H240')
    out.append('<g clip-path="url(#hand)"><path d="' + ' '.join(lines) +
               '" fill="none" stroke="#ffffff" stroke-opacity=".85" stroke-width="2"/></g>')
    # finger separations re-inked over the palm-level colours
    for (x, w, tip) in FINGERS[1:]:
        out.append(f'<path d="M{x - 1.5},{BASE + 2} V{tip + 20}" stroke="{INK}" stroke-width="4" stroke-linecap="round"/>')
    # 5) dressing strap crossing the palm from the ulnar wrist to the first web space (figure-of-eight)
    out.append(dressing_band(100, 372, 226, 228, 9.5))
    # 4) thumb, in front of the palm
    t = THUMB
    out.append(f'<g transform="translate({t["tx"]},{t["ty"]}) rotate({t["rot"]})">')
    out.append(f'<path d="{THUMB_D}" fill="{INK}" stroke="{INK}" stroke-width="9" stroke-linejoin="round"/>')
    out.append('<g clip-path="url(#thumb)">' +
               rect(-26, t['tip'] - 4, 26, t['ip'], ZONE['I']) +
               rect(-26, t['ip'], 26, t['mp'], ZONE['II']) +
               rect(-26, t['mp'], 26, 20, ZONE['III']) +
               f'<path d="M-22,{t["ip"]} h44 M-22,{t["mp"]} h44" stroke="#fff" stroke-opacity=".85" stroke-width="2"/></g>')
    out.append('</g>')
    # 6) wrist wrap of the dressing (drawn in front of everything, slim so zones IV/V stay visible)
    out.append(dressing_band(88, 378, 218, 378, 11))
    out.append(f'<rect x="197" y="370" width="12" height="24" rx="2.5" fill="{STRAP}" stroke="{INK}" stroke-width="2.5"/>')
    out.append('</g>')
    return ''.join(out)


def svg(scale, top):
    return ('<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">'
            f'<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{BG_TOP}"/>'
            f'<stop offset="1" stop-color="{BG_BOTTOM}"/></linearGradient></defs>'
            '<rect width="1024" height="1024" fill="url(#bg)"/>' + hand_svg(scale, top=top) + '</svg>')


def render(svg_text, out_png):
    d = tempfile.mkdtemp()
    src = os.path.join(d, 'icon.svg')
    with open(src, 'w') as f:
        f.write(svg_text)
    subprocess.run(['qlmanage', '-t', '-s', '1024', '-o', d, src], check=True,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    shutil.move(src + '.png', out_png)
    shutil.rmtree(d, ignore_errors=True)


def main():
    os.makedirs('icons', exist_ok=True)
    full = svg(1.95, 150)
    with open('icons/logo.svg', 'w') as f:
        f.write(full)
    render(full, 'icons/icon-1024.png')
    # maskable: keep the artwork inside the central safe zone
    render(svg(1.55, 215), 'icons/icon-maskable-1024.png')
    for size, src, name in [(512, 'icon-1024.png', 'icon-512.png'), (192, 'icon-1024.png', 'icon-192.png'),
                            (180, 'icon-1024.png', 'apple-touch-icon.png'), (32, 'icon-1024.png', 'favicon-32.png'),
                            (512, 'icon-maskable-1024.png', 'icon-maskable-512.png')]:
        subprocess.run(['sips', '-z', str(size), str(size), 'icons/' + src, '--out', 'icons/' + name],
                       check=True, stdout=subprocess.DEVNULL)
    os.remove('icons/icon-maskable-1024.png')
    print('icons written')


if __name__ == '__main__':
    main()
