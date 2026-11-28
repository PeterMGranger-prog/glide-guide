"""Generate the app icons (no third-party packages needed).

Draws a teal square with a white tendon curve that is "repaired" in the middle
(a gap bridged by two suture bars). Writes icons/icon-512.png and
icons/icon-maskable-512.png; smaller sizes are made with macOS `sips`.

Run from the project root:  python3 tools/make_icons.py
"""
import math
import os
import struct
import subprocess
import zlib

BG = (15, 110, 106)        # --accent
FG = (255, 255, 255)


def bezier(p0, p1, p2, p3, n=80):
    pts = []
    for i in range(n + 1):
        t = i / n
        a = (1 - t) ** 3
        b = 3 * (1 - t) ** 2 * t
        c = 3 * (1 - t) * t ** 2
        d = t ** 3
        pts.append((a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
                    a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]))
    return pts


def seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0 if L == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / L))
    qx, qy = ax + t * dx, ay + t * dy
    return math.hypot(px - qx, py - qy)


def strokes(scale, inset):
    """Return list of (polyline, half_width) in pixel space for a canvas of 512*scale."""
    s = scale
    # design space is 512; `inset` shrinks the glyph toward the centre (for maskable icons)
    def P(x, y):
        return ((256 + (x - 256) * inset) * s, (256 + (y - 256) * inset) * s)
    curve = bezier(P(118, 404), P(150, 150), P(362, 362), P(394, 108), 120)
    n = len(curve)
    gap = int(n * 0.12)
    mid = n // 2
    w = 26 * inset * s
    lines = [(curve[:mid - gap], w), (curve[mid + gap:], w)]
    # suture bars: short segments across the gap, roughly along the curve
    a, b = curve[mid - gap - 2], curve[mid + gap + 2]
    tx, ty = b[0] - a[0], b[1] - a[1]
    L = math.hypot(tx, ty)
    nx, ny = -ty / L, tx / L
    for off in (-0.55, 0.55):
        ox, oy = nx * w * off * 1.6, ny * w * off * 1.6
        lines.append(([(a[0] + ox, a[1] + oy), (b[0] + ox, b[1] + oy)], 7 * inset * s))
    return lines


def render(size, inset):
    scale = size / 512
    lines = strokes(scale, inset)
    segs = []
    for pts, hw in lines:
        for i in range(len(pts) - 1):
            (ax, ay), (bx, by) = pts[i], pts[i + 1]
            segs.append((ax, ay, bx, by, hw,
                         min(ax, bx) - hw - 1, max(ax, bx) + hw + 1, min(ay, by) - hw - 1, max(ay, by) + hw + 1))
    rows = []
    for y in range(size):
        py = y + 0.5
        row_segs = [s for s in segs if s[7] <= py <= s[8]]
        row = bytearray([0])
        for x in range(size):
            px = x + 0.5
            cov = 0.0
            for ax, ay, bx, by, hw, x0, x1, _, _ in row_segs:
                if px < x0 or px > x1:
                    continue
                c = hw - seg_dist(px, py, ax, ay, bx, by) + 0.5
                if c > cov:
                    cov = c
                    if cov >= 1:
                        break
            cov = max(0.0, min(1.0, cov))
            row += bytes(int(BG[i] + (FG[i] - BG[i]) * cov + 0.5) for i in range(3))
        rows.append(bytes(row))
    return rows


def write_png(path, size, rows):
    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    raw = b''.join(rows)
    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 2, 0, 0, 0)) + \
        chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(png)


def main():
    os.makedirs('icons', exist_ok=True)
    write_png('icons/icon-512.png', 512, render(512, 1.0))
    write_png('icons/icon-maskable-512.png', 512, render(512, 0.78))
    for size, name in [(192, 'icon-192.png'), (180, 'apple-touch-icon.png'), (32, 'favicon-32.png')]:
        subprocess.run(['sips', '-z', str(size), str(size), 'icons/icon-512.png', '--out', 'icons/' + name],
                       check=True, stdout=subprocess.DEVNULL)
    print('icons written')


if __name__ == '__main__':
    main()
