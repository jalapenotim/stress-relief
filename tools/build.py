#!/usr/bin/env python3
"""Extract the original art/sounds from the two EXEs and bundle the two games.

    python tools/build.py path/to/StressRelief.EXE   # re-extract assets, then bundle
    python tools/build.py path/to/desktopx.exe       # the same for the Christmas version
    python tools/build.py                            # bundle only (uses assets/)

The EXEs were written in Gemtree "Peter"; its program lives in a PE section named
.petprg. Layout: 16-byte header, then 16 records of [size, count, name[8], 4 x u32],
then the sections themselves back to back. No third-party packages needed.
"""
import base64, json, pathlib, struct, sys, wave, zlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets"
EDITIONS = [               # the sounds are the same in both and are shared
    dict(name="Stress Relief", original="Desktop Games", christmas=False,
         art=ASSETS, icon="AppIcon.icns", html="StressRelief.html", paint=6),
    dict(name="Stress Relief Christmas", original="Desktop Games Christmassy", christmas=True,
         art=ASSETS / "christmas", icon="AppIcon-christmas.icns", html="StressReliefChristmas.html", paint=8),
]
SHADOW_ALPHA = 46          # palette index 1 ("darken") is stored as black at this alpha


# ---------------------------------------------------------------- container
def petprg(exe):
    pe = struct.unpack_from("<I", exe, 0x3C)[0]
    nsec, optsize = struct.unpack_from("<H", exe, pe + 6)[0], struct.unpack_from("<H", exe, pe + 20)[0]
    for i in range(nsec):
        o = pe + 24 + optsize + 40 * i
        if exe[o:o + 8].rstrip(b"\0") == b".petprg":
            size, offset = struct.unpack_from("<II", exe, o + 16)
            return exe[offset:offset + size]
    sys.exit("No .petprg section: this is not one of the original EXEs")


def sections(d):
    out, o = {}, 0x210
    for i in range(16):
        h = 0x10 + 32 * i
        size, count = struct.unpack_from("<II", d, h)
        out[d[h + 8:h + 16].decode().strip()] = (d[o:o + size], count)
        o += size
    return out


# ---------------------------------------------------------------- pictures
def unpack(src, size, width):
    """Run-length codec: repeats the previous pixel or the pixel one row back."""
    out, pos, reg = bytearray(), 0, 0

    def bit():
        nonlocal pos, reg
        b, reg = reg & 1, reg >> 1
        if reg == 0:                                  # sentinel reached: refill 16 bits
            v = int.from_bytes(src[pos:pos + 2], "little")
            pos += 2
            b, reg = v & 1, v >> 1 | 0x8000
        return b

    while len(out) < size:
        if not bit():
            out.append(src[pos]); pos += 1
            continue
        back = width if bit() else 1
        if not bit():
            out.append(out[-back])
            continue
        n = bit() | bit() << 1 | bit() << 2
        if n == 1:
            out.append(out[-width + 1] if back == width else out[-2])
        else:
            for _ in range(n or 22):
                out.append(out[-back])
    assert pos == len(src), "picture did not decode cleanly"
    return bytes(out)


def png(w, h, rgba):
    raw = b"".join(b"\0" + rgba[y * w * 4:(y + 1) * w * 4] for y in range(h))
    chunk = lambda t, b: struct.pack(">I", len(b)) + t + b + struct.pack(">I", zlib.crc32(t + b))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


def extract_art(sec, edition):
    pal, n = sec["PALETTE"]
    colors = [bytes((pal[4 * i + 2], pal[4 * i + 1], pal[4 * i], 255)) for i in range(n)]
    colors[0], colors[1] = b"\0\0\0\0", bytes((0, 0, 0, SHADOW_ALPHA))

    frames = []                                       # (w, h, rgba rows top-down)

    def add(packed, w, h):
        px = unpack(packed, w * h, w)
        rows = [b"".join(colors[v] for v in px[y * w:(y + 1) * w]) for y in range(h - 1, -1, -1)]
        frames.append((w, h, rows))
        return len(frames) - 1

    data, count = sec["BACKGRND"]
    o, backgrounds = 0, []
    for _ in range(count):
        w, h, size = struct.unpack_from("<III", data, o)
        backgrounds.append(add(data[o + 12:o + 12 + size], w, h)); o += 12 + size

    data, count = sec["SPRITE"]
    o, sprites = 0, []
    for _ in range(count):
        phases, dirs, still, w, h, delay, level, steps = struct.unpack_from("<IIIHHIid", data, o)
        o += 32
        first = len(frames)
        for _ in range(phases * dirs):
            size = struct.unpack_from("<I", data, o)[0]
            add(data[o + 4:o + 4 + size], w, h); o += 4 + size
        sprites.append(dict(first=first, phases=phases, dirs=dirs, still=still, w=w, h=h,
                            ticks=delay // 55, level=level, steps=steps))

    data, count = sec["PICTURE"]
    o, pictures = 0, []
    for _ in range(count):
        size = struct.unpack_from("<I", data, o)[0]
        pictures.append(unpack(data[o + 4:o + 4 + size], 1024, 32)); o += 4 + size
    # Colour constants are 32x32 swatches; eight of them are the paint colours in sprite order.
    first = edition["paint"]
    paint = [list(colors[p[16 * 32 + 16]][:3]) for p in pictures[first:first + 8]]

    # Shelf-pack everything into one sheet.
    W, x, y, shelf, rects = 2048, 0, 0, 0, [None] * len(frames)
    for i in sorted(range(len(frames)), key=lambda i: -frames[i][1]):
        w, h, _ = frames[i]
        if x + w > W:
            x, y, shelf = 0, y + shelf, 0
        rects[i] = [x, y, w, h]
        x, shelf = x + w, max(shelf, h)
    H = y + shelf
    sheet = bytearray(W * H * 4)
    for (fx, fy, w, h), (_, _, rows) in zip(rects, frames):
        for r, row in enumerate(rows):
            at = ((fy + r) * W + fx) * 4
            sheet[at:at + w * 4] = row
    edition["art"].mkdir(parents=True, exist_ok=True)
    (edition["art"] / "sheet.png").write_bytes(png(W, H, bytes(sheet)))
    meta = dict(rects=rects, backgrounds=backgrounds, sprites=sprites, paint=paint)
    (edition["art"] / "art.json").write_text(json.dumps(meta, separators=(",", ":")))
    return len(backgrounds), len(sprites), len(frames)


# ---------------------------------------------------------------- icon
def exe_icon(exe):
    """The EXE's own 32x32, 256-colour icon as rows of RGBA, top-down."""
    pe = struct.unpack_from("<I", exe, 0x3C)[0]
    nsec, optsize = struct.unpack_from("<H", exe, pe + 6)[0], struct.unpack_from("<H", exe, pe + 20)[0]
    table = [struct.unpack_from("<IIII", exe, pe + 24 + optsize + 40 * i + 8) for i in range(nsec)]

    def offset(rva):
        return next(raw + rva - va for vsize, va, size, raw in table if va <= rva < va + max(vsize, size))

    root = offset(struct.unpack_from("<I", exe, pe + 24 + 96 + 16)[0])

    def entries(o):
        named, numbered = struct.unpack_from("<HH", exe, o + 12)
        return [struct.unpack_from("<II", exe, o + 16 + 8 * i) for i in range(named + numbered)]

    node = next(at for kind, at in entries(root) if kind == 3)     # RT_ICON, then its first icon and language
    while node >> 31:
        node = entries(root + (node & 0x7FFFFFFF))[0][1]
    o = offset(struct.unpack_from("<I", exe, root + node)[0])
    head, w, h2, _, bpp = struct.unpack_from("<IiiHH", exe, o)
    assert (w, h2, bpp) == (32, 64, 8), "unexpected icon format"
    used = struct.unpack_from("<I", exe, o + 32)[0] or 256
    pal, px = o + head, o + head + 4 * used
    mask, rows = px + 32 * 32, []
    for y in range(31, -1, -1):
        row = b""
        for x in range(32):
            c = pal + 4 * exe[px + y * 32 + x]
            clear = exe[mask + y * 4 + x // 8] >> (7 - x % 8) & 1
            row += b"\0\0\0\0" if clear else bytes((exe[c + 2], exe[c + 1], exe[c], 255))
        rows.append(row)
    return rows


def write_windows_icon(rows, name):
    """The original icon, plus enlarged copies so that Windows doesn't blur it at larger sizes."""
    images = []
    for scale in (1, 2, 4, 8):
        size = 32 * scale
        big = [b"".join(row[4 * x:4 * x + 4] * scale for x in range(32)) for row in rows for _ in range(scale)]
        if size == 256:
            images.append((0, png(size, size, b"".join(big))))
            continue
        mask_row = (size + 31) // 32 * 4
        dib = struct.pack("<IiiHHIIiiII", 40, size, 2 * size, 1, 32, 0, 0, 0, 0, 0, 0)
        mask = b""
        for row in reversed(big):
            dib += b"".join(bytes((row[i + 2], row[i + 1], row[i], row[i + 3])) for i in range(0, len(row), 4))
            bits = sum(1 << (size - 1 - x) for x in range(size) if not row[4 * x + 3])
            mask += bits.to_bytes(size // 8, "big").ljust(mask_row, b"\0")
        images.append((size, dib + mask))
    head, at = struct.pack("<HHH", 0, 1, len(images)), 6 + 16 * len(images)
    for size, data in images:
        head += struct.pack("<BBBBHHII", size, size, 0, 0, 1, 32, len(data), at)
        at += len(data)
    (ROOT / "windows" / name).write_bytes(head + b"".join(data for _, data in images))


def write_icon(rows, name):
    """Mac icon: the original pixels enlarged, on a rounded square."""
    entries = b""
    for tag, size in ((b"ic07", 128), (b"ic08", 256), (b"ic09", 512)):
        buf = bytearray()
        r, pad, scale = size * 0.22, size * 0.06, size * 6 // 256
        edge = (size - 32 * scale) // 2
        for py in range(size):
            for px in range(size):
                dx = max(pad + r - px - .5, px + .5 - (size - pad - r), 0)
                dy = max(pad + r - py - .5, py + .5 - (size - pad - r), 0)
                c = (40, 0, 90 + 60 * (size - py) // size, 255) if dx * dx + dy * dy <= r * r else (0, 0, 0, 0)
                sx, sy = (px - edge) // scale, (py - edge) // scale
                if 0 <= sx < 32 and 0 <= sy < 32 and rows[sy][sx * 4 + 3]:
                    c = rows[sy][sx * 4:sx * 4 + 4]
                buf += bytes(c)
        data = png(size, size, bytes(buf))
        entries += tag + struct.pack(">I", len(data) + 8) + data
    (ROOT / "mac" / name).write_bytes(b"icns" + struct.pack(">I", len(entries) + 8) + entries)


# ---------------------------------------------------------------- sounds
def adpcm(data, channels, block, coefs):
    """Microsoft ADPCM -> interleaved 16-bit samples."""
    adapt = [230, 230, 230, 230, 307, 409, 512, 614, 768, 614, 512, 409, 307, 230, 230, 230]
    out = []
    for b in range(0, len(data), block):
        k = data[b:b + block]
        if len(k) < 7 * channels:
            break
        pred = [coefs[k[c]] for c in range(channels)]
        rd = lambda at: list(struct.unpack_from("<%dh" % channels, k, at))
        delta, s1, s2 = rd(channels), rd(3 * channels), rd(5 * channels)
        out += s2 + s1
        c = 0
        for byte in k[7 * channels:]:
            for n in (byte >> 4, byte & 15):
                v = ((s1[c] * pred[c][0] + s2[c] * pred[c][1]) >> 8) + (n - 16 if n > 7 else n) * delta[c]
                v = max(-32768, min(32767, v))
                s2[c], s1[c] = s1[c], v
                delta[c] = max(16, adapt[n] * delta[c] >> 8)
                out.append(v)
                c = (c + 1) % channels
    return struct.pack("<%dh" % len(out), *out)


def extract_sounds(sec):
    data, count = sec["SOUND"]
    o = made = 0
    for i in range(count):
        size, rate, fmt, channels, bits = struct.unpack_from("<IIHBB", data, o)
        body = data[o + 12:o + 12 + size]; o += 12 + size
        if not size:
            continue                                  # empty slots are program variables
        if fmt == 2:
            block, extra = struct.unpack_from("<H", body, 12)[0], struct.unpack_from("<H", body, 16)[0]
            coefs = [struct.unpack_from("<hh", body, 22 + 4 * j) for j in range(7)]
            body = adpcm(body[18 + extra:], channels, block, coefs)
        with wave.open(str(ASSETS / ("sound%02d.wav" % i)), "wb") as w:
            w.setnchannels(channels); w.setsampwidth(2); w.setframerate(rate); w.writeframes(body)
        made += 1
    return made


# ---------------------------------------------------------------- bundle
def bundle(edition):
    b64 = lambda p: base64.b64encode(p.read_bytes()).decode()
    sounds = {int(p.stem[5:]): b64(p) for p in sorted(ASSETS.glob("sound*.wav"))}
    data = "window.ASSETS={name:%s,christmas:%s,art:%s,sheet:%s,sounds:%s};" % (
        json.dumps(edition["name"]), json.dumps(edition["christmas"]), (edition["art"] / "art.json").read_text(),
        json.dumps("data:image/png;base64," + b64(edition["art"] / "sheet.png")),
        json.dumps(sounds, separators=(",", ":")))
    html = (ROOT / "src" / "index.html").read_text(encoding="utf-8")
    html = html.replace("/*NAME*/", edition["name"]).replace("/*ORIGINAL*/", edition["original"])
    html = html.replace("/*ASSETS*/", data).replace("/*GAME*/", (ROOT / "src" / "game.js").read_text(encoding="utf-8"))
    out = ROOT / edition["html"]
    out.write_text(html, encoding="utf-8", newline="\n")
    print("wrote %s (%.1f MB)" % (out, out.stat().st_size / 1e6))


if __name__ == "__main__":
    ASSETS.mkdir(exist_ok=True)
    if len(sys.argv) > 1:
        exe = pathlib.Path(sys.argv[1]).read_bytes()
        sec = sections(petprg(exe))
        edition = EDITIONS[b"Christmassy" in sec["TEXT"][0]]
        print(edition["original"])
        print("%d backgrounds, %d sprites, %d frames" % extract_art(sec, edition))
        print("%d sounds" % extract_sounds(sec))
        write_icon(exe_icon(exe), edition["icon"])
        write_windows_icon(exe_icon(exe), edition["icon"].replace(".icns", ".ico"))
    for edition in EDITIONS:
        bundle(edition)
