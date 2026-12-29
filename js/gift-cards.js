// ============================================================================
// The cards inside a personal video card, each on its own paper and in its own pen: the birthday card (the cake's
// candles), the rose card (that rose, engraved), the coffee card, the chest's card (gold leaf) and the bottle's letter
// (old parchment and a wax seal). Drawing only: no Three.js, no page, no network.
//
// ONE FILE, TWO HOMES. The video scenes draw with it, and so does the live preview on the order page
// (js/gift-cards.js in the Website repo is a copy), so what a buyer sees while typing is what they get. Change it
// here, then copy it over; tests/test_gift.py fails while the two differ.
//
// GiftCards.draw(context, design, side, card): design 'birthday' | 'stationery' | 'parchment' | 'rose' | 'coffee', side
// 'message' | 'cover', card {to, from, message, photo?, paper, art?, paperLight?, written?}. paper is the Paper006 scan.
// art is {head, stem}: the engraved roses printed on the rose card. paperLight is the paper scan already lifted (contrast
// 1.5, brightness 1.18), for browsers whose canvas has no filter (Safari).
// fitFont, wrapLines, coverRect and goldGradient match card_art.js, which the TikTok scenes load alone.
// ============================================================================
const GiftCards = (() => {
const FACE_W = 1024, FACE_H = 1453, FACE_R = 102, INK = 'rgba(43, 28, 16, 0.92)';

function mulberry32(seed) {
    return function () {
        seed |= 0; seed = seed + 0x6D2B79F5 | 0;
        let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
        return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
}

// Largest font size (from `size` down to `min`) at which `text` fits in maxW; sets it on the context
function fitFont(x, text, maxW, fontAt, size, min) {
    for (let s = size; s >= min; s -= 2) {
        x.font = fontAt(s);
        if (x.measureText(text).width <= maxW) return s;
    }
    return min;
}

function coverRect(mw, mh, w, h) {
    const s = Math.max(w / mw, h / mh), dw = mw * s, dh = mh * s;
    return [(w - dw) / 2, (h - dh) / 2, dw, dh];
}

function goldGradient(x, x0, y0, x1, y1) {
    const g = x.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0.0, '#8a6424'); g.addColorStop(0.22, '#f6dd98'); g.addColorStop(0.45, '#b8862f');
    g.addColorStop(0.62, '#fff1c2'); g.addColorStop(0.82, '#a87a2c'); g.addColorStop(1.0, '#e8c46e');
    return g;
}

function wrapLines(x, text, maxW) {
    const lines = []; let cur = '';
    for (const word of text.split(/\s+/)) {
        const test = cur ? cur + ' ' + word : word;
        if (x.measureText(test).width > maxW && cur) { lines.push(cur); cur = word; } else cur = test;
    }
    if (cur) lines.push(cur);
    return lines;
}

// The paper scan as pale grain, multiplied over whatever is there
function grain(x, c, alpha) {
    x.save(); x.globalAlpha = alpha; x.globalCompositeOperation = 'multiply';
    if (!c.paperLight) x.filter = 'contrast(1.5) brightness(1.18)';
    x.drawImage(c.paperLight || c.paper, 0, 0, FACE_W, FACE_H);
    x.restore();
}
// Handwriting at the largest size that fits a box
function handwriting(x, text, maxW, areaH, size, leading, fontAt = s => `600 ${s}px "Caveat", cursive`) {
    let lines;
    for (; ; size -= 2) {
        x.font = fontAt(size);
        lines = wrapLines(x, text, maxW);
        if (size <= 44 || (lines.length * size * leading <= areaH && lines.every(l => x.measureText(l).width <= maxW))) return { size, lines };
    }
}

// The same number of lines, broken at the narrowest width that keeps it: no single word left over at the end
function evenLines(x, text, maxW, lines) {
    if (lines.length < 2) return lines;
    let lo = maxW * 0.4, hi = maxW;
    for (let k = 0; k < 18; k++) { const mid = (lo + hi) / 2; if (wrapLines(x, text, mid).length > lines.length) lo = mid; else hi = mid; }
    return wrapLines(x, text, hi);
}

// ---------------------------------------------------------------- letters: stationery and parchment

// Gold leaf goes pale on cream paper, so this one stays in the darker half of the metal
function foilOnCream(x, x0, y0, x1, y1) {
    const g = x.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, '#7d5518'); g.addColorStop(0.25, '#c9973c'); g.addColorStop(0.45, '#8f631f');
    g.addColorStop(0.62, '#d9ad55'); g.addColorStop(0.82, '#85591a'); g.addColorStop(1, '#b98631');
    return g;
}

// Old paper, sea-stained: the scroll's own scan, lifted toward cream and aged at the edges
function agedPaper(x, c) {
    const w = FACE_W, h = FACE_H;
    x.clearRect(0, 0, w, h);
    x.save();
    x.beginPath(); x.roundRect(0, 0, w, h, FACE_R * 0.35); x.clip();
    x.drawImage(c.paper, ...coverRect(c.paper.naturalWidth || c.paper.width, c.paper.naturalHeight || c.paper.height, w, h));
    // The scan is brown kraft: lift it toward cream first
    x.globalCompositeOperation = 'screen';
    x.fillStyle = 'rgba(255, 238, 205, 0.55)'; x.fillRect(0, 0, w, h);
    // Aged by the sea: warmer, darker toward the edges, a faint tide stain
    x.globalCompositeOperation = 'multiply';
    x.fillStyle = 'rgb(255, 246, 228)'; x.fillRect(0, 0, w, h);
    const age = x.createRadialGradient(w / 2, h * 0.48, h * 0.30, w / 2, h / 2, h * 0.75);
    age.addColorStop(0, 'rgba(255,255,255,1)'); age.addColorStop(1, 'rgba(190,160,120,1)');
    x.fillStyle = age; x.fillRect(0, 0, w, h);
    const stain = x.createRadialGradient(w * 0.80, h * 0.88, 10, w * 0.80, h * 0.88, 380);
    stain.addColorStop(0, 'rgba(240,226,203,1)'); stain.addColorStop(0.55, 'rgba(246,236,220,1)'); stain.addColorStop(1, 'rgba(255,255,255,1)');
    x.fillStyle = stain; x.fillRect(0, 0, w, h);
    x.restore();
    x.globalCompositeOperation = 'source-over';
}

// A cover's name: one line if it stays large, else split at the most even space. Draws it, returns the last baseline.
function coverName(x, text, maxW, top, fontAt, size, fill) {
    const words = text.split(' ');
    let lines = [text], s = fitFont(x, text, maxW, fontAt, size, 46);
    if (s < size * 0.6 && words.length > 1) {
        const wide = l => Math.max(...l.map(t => x.measureText(t).width));
        const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')]);
        lines = splits.reduce((a, b) => wide(b) < wide(a) ? b : a);
        s = fitFont(x, x.measureText(lines[0]).width > x.measureText(lines[1]).width ? lines[0] : lines[1], maxW, fontAt, size * 0.62, 40);
    }
    lines.forEach((l, i) => {
        const y = top + s * (0.84 + i);
        if (fill) x.fillStyle = fill(y, s);
        x.fillText(l, FACE_W / 2, y);
    });
    return { base: top + s * (0.84 + lines.length - 1), size: s, width: Math.max(...lines.map(l => x.measureText(l).width)) };
}

// Red sealing wax pressed with a heart: an uneven pool, a raised rim, then the stamp's dent
function waxSeal(x, cx, cy, R) {
    const pool = (rad, wob) => {
        x.beginPath();
        for (let i = 0; i <= 72; i++) {
            const a = i / 72 * Math.PI * 2;
            const k = rad * (1 + wob * (0.5 * Math.sin(a * 3 + 0.7) + 0.32 * Math.sin(a * 5 + 2.1) + 0.2 * Math.sin(a * 8 + 4)));
            x[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * k, cy + Math.sin(a) * k);
        }
        x.closePath();
    };
    const heart = r => {
        x.beginPath(); x.moveTo(cx, cy + r * 0.92);
        x.bezierCurveTo(cx - r * 1.5, cy - r * 0.05, cx - r * 0.82, cy - r * 1.12, cx, cy - r * 0.36);
        x.bezierCurveTo(cx + r * 0.82, cy - r * 1.12, cx + r * 1.5, cy - r * 0.05, cx, cy + r * 0.92); x.closePath();
    };
    x.save();
    x.shadowColor = 'rgba(40,14,6,0.6)'; x.shadowBlur = 18; x.shadowOffsetX = 3; x.shadowOffsetY = 8;
    let g = x.createRadialGradient(cx - R * 0.4, cy - R * 0.5, R * 0.1, cx, cy, R * 1.15);
    g.addColorStop(0, '#c9343a'); g.addColorStop(0.55, '#971a22'); g.addColorStop(1, '#5e0b12');
    x.fillStyle = g; pool(R, 0.09); x.fill();
    x.shadowColor = 'transparent';
    x.lineWidth = 5; x.strokeStyle = 'rgba(255,170,160,0.28)'; pool(R * 0.95, 0.09); x.stroke();     // light on the lip
    g = x.createLinearGradient(cx - R, cy - R, cx + R, cy + R);                                       // the pressed disc
    g.addColorStop(0, '#6d0f17'); g.addColorStop(0.5, '#90191f'); g.addColorStop(1, '#ad262b');
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, R * 0.74, 0, 6.3); x.fill();
    x.lineWidth = 4; g = x.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
    g.addColorStop(0, 'rgba(40,2,6,0.75)'); g.addColorStop(1, 'rgba(255,170,155,0.6)');
    x.strokeStyle = g; x.beginPath(); x.arc(cx, cy, R * 0.74, 0, 6.3); x.stroke();
    x.translate(3, 4); x.fillStyle = 'rgba(45,2,8,0.7)'; heart(R * 0.44); x.fill();                    // the heart stands up from it
    x.translate(-3, -4); g = x.createLinearGradient(cx - R * 0.4, cy - R * 0.4, cx + R * 0.4, cy + R * 0.4);
    g.addColorStop(0, '#dd5753'); g.addColorStop(1, '#a01f27'); x.fillStyle = g; heart(R * 0.44); x.fill();
    x.restore();
}

// The outside of the bottle's letter: addressed by hand and sealed
function parchmentCover(x, c) {
    const w = FACE_W, h = FACE_H;
    agedPaper(x, c);
    x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    x.fillStyle = INK; x.shadowColor = 'rgba(43,28,16,0.35)'; x.shadowBlur = 2;
    x.font = quill(92); x.fillText('for', w / 2, 366);
    const { base, size: ns, width } = coverName(x, c.to, w - 200, 400, quill, 262);
    // A pen stroke under the name, thick in the middle
    const half = Math.min(width / 2 + 20, w / 2 - 110), uy = base + 40 + ns * 0.16;
    x.beginPath(); x.moveTo(w / 2 - half, uy + 6); x.quadraticCurveTo(w / 2, uy - 16, w / 2 + half, uy - 4);
    x.quadraticCurveTo(w / 2, uy - 5, w / 2 - half, uy + 6); x.fill();
    waxSeal(x, w / 2, 960, 118);
    x.fillStyle = INK; x.shadowColor = 'rgba(43,28,16,0.35)'; x.shadowBlur = 2;
    const sign = 'from ' + c.from;
    fitFont(x, sign, w - 220, quill, 96, 44); x.fillText(sign, w / 2, 1196);
    x.shadowBlur = 0;
}

// ---------------------------------------------------------------- the coffee card: thick cotton paper, for any day at all

const TOMATO = '#a5301f', CREAM = '#fff1da', PEN = '#1f2a44';
const penOf = name => s => `${s}px "${name}", "Caveat", cursive`, pen = penOf('La Belle Aurore');

function cotton(x, c, tint, alpha) {
    x.clearRect(0, 0, FACE_W, FACE_H); x.fillStyle = tint; x.fillRect(0, 0, FACE_W, FACE_H);
    grain(x, c, alpha);
}

// The mark pressed into the paper: a cup in one line, its steam closing into a heart. s = the cup's width
function cupMark(x, cx, cy, s, color) {
    x.save(); x.translate(cx, cy); x.scale(s / 100, s / 100);
    x.strokeStyle = color; x.lineWidth = 3.4; x.lineCap = x.lineJoin = 'round';
    const line = path => { x.beginPath(); path(); x.stroke(); };
    line(() => { x.moveTo(-34, 0); x.lineTo(34, 0); x.bezierCurveTo(34, 26, 20, 40, 0, 40); x.bezierCurveTo(-20, 40, -34, 26, -34, 0); x.closePath(); });
    line(() => { x.moveTo(33, 8); x.bezierCurveTo(52, 2, 54, 26, 26, 27); });
    line(() => { x.moveTo(-46, 49); x.bezierCurveTo(-22, 55, 22, 55, 46, 49); });
    line(() => { x.moveTo(0, -14); x.bezierCurveTo(-7, -22, -26, -32, -21, -46); x.bezierCurveTo(-17, -56, -4, -54, 0, -43); x.bezierCurveTo(4, -54, 17, -56, 21, -46); x.bezierCurveTo(26, -32, 7, -22, 0, -14); });
    x.restore();
}

// One line in pen: no two words sit exactly level. shown = how much of its width has been written so far
function penLine(x, text, left, y, size, seed, shown = 1, nib = 0) {
    const rnd = mulberry32(seed), space = x.measureText(' ').width, width = x.measureText(text).width;
    x.save();
    if (shown < 1) { const e = left - size * 0.3 + (width + size * 0.6) * shown; x.beginPath(); x.moveTo(left - size, y - size * 1.3); x.lineTo(e + size * 0.12, y - size * 1.3); x.lineTo(e - size * 0.12, y + size * 0.7); x.lineTo(left - size, y + size * 0.7); x.clip(); }
    let at = left;
    for (const word of text.split(' ')) {
        x.save(); x.translate(at, y + (rnd() - 0.5) * size * 0.05); x.rotate((rnd() - 0.5) * 0.014); x.fillText(word, 0, 0);
        if (nib) { x.lineWidth = nib; x.lineJoin = 'round'; x.strokeStyle = x.fillStyle; x.strokeText(word, 0, 0); }           // a thicker nib than the font's
        x.restore();
        at += x.measureText(word).width + space;
    }
    x.restore();
}

// "Name," then the message, then the sender on the right, all in one pen. o: pen, ink, nameY, foot (the lowest a line may
// sit), and sizes. card.written (0 to 1): the video writes the message and then the sender's name; left out, it's all there
function penLetter(x, c, o) {
    const w = FACE_W, h = FACE_H, left = o.left || 112, right = w - (o.right || 104), written = c.written === undefined ? 1 : c.written, k = o.scale || 1;
    x.textBaseline = 'alphabetic'; x.textAlign = 'left'; x.fillStyle = o.ink;
    const hello = c.to + ',', ns = fitFont(x, hello, right - left, o.pen, 132 * k, o.min || 40), nameY = o.nameY;
    penLine(x, hello, left, nameY, ns, 3, 1, o.nib);
    const top = nameY + (o.gap || 56), foot = h - o.foot, areaH = foot - top, leading = o.leading || 1.34;
    let { size, lines } = handwriting(x, c.message, right - left, areaH, (c.message.length < 40 ? 108 : 92) * k, leading, o.pen);
    lines = evenLines(x, c.message, right - left, lines);
    const lh = size * leading, spare = Math.max(0, areaH - lines.length * lh), first = top + Math.min(spare * 0.30, 90) + size * 1.02;
    const widths = lines.map(l => x.measureText(l).width);
    x.font = o.pen(100); let ss = Math.max(34, Math.min(118, 118 * (w - 330) / Math.max(w - 330, x.measureText(c.from).width * 1.18))) * k;
    x.font = o.pen(ss); if (x.measureText(c.from).width > right - left - 60) ss = fitFont(x, c.from, right - left - 60, o.pen, Math.round(ss), 30);
    widths.push(x.measureText(c.from).width);
    let ink = written * widths.reduce((a, b) => a + b, 0);
    const share = i => { const v = clampUnit(ink / widths[i]); ink -= widths[i]; return v; };
    x.font = o.pen(size);
    lines.forEach((l, i) => { const v = share(i); if (v > 0) penLine(x, l, left, first + i * lh, size, 11 + i, v, o.nib); });
    x.font = o.pen(ss);
    const v = share(lines.length);
    if (v > 0) penLine(x, c.from, right - widths[lines.length], Math.min(h - (o.signFoot || 118), first + (lines.length - 1) * lh + lh * 0.7 + ss * 1.15), ss, 5, v, o.nib);
}
const clampUnit = u => Math.min(1, Math.max(0, u));

function coffeeMessage(x, c) {
    cotton(x, c, '#fffcf5', 0.30);
    cupMark(x, FACE_W / 2, 176, 118, TOMATO);
    penLetter(x, c, { pen, ink: PEN, nameY: 400, foot: 240 });
}

function coffeeCover(x, c) {
    const w = FACE_W, h = FACE_H;
    cotton(x, c, TOMATO, 0.42);
    x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = CREAM;
    if (c.photo) return mountedPhoto(x, c, CREAM, 'For', pen, 132);
    cupMark(x, w / 2, 440, 290, CREAM);
    const { base, size: ns } = coverName(x, c.to, w - 190, 730, pen, 236);
    const sign = 'from ' + c.from; fitFont(x, sign, w - 220, pen, 76, 34);
    x.globalAlpha = 0.86; x.fillText(sign, w / 2, Math.min(base + 96 + ns * 0.52, h - 110)); x.globalAlpha = 1;
}

// How far the press pushed in: light is the paper's face, dark is a dent. Only the video needs it, for its light.
// mark draws what was pressed, in the dark; a mounted photo sits in a shallow window of its own
const DENT = '#202020';
function relief(mark) {
    return (x, c) => {
        x.fillStyle = '#c8c8c8'; x.fillRect(0, 0, FACE_W, FACE_H);
        x.save(); x.globalAlpha = 0.55; x.filter = 'grayscale(1) contrast(5)';
        for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) x.drawImage(c.paper, i * FACE_W / 2, j * FACE_H / 2, FACE_W / 2, FACE_H / 2);
        x.restore();
        x.save(); x.filter = 'blur(1.2px)'; mark(x, c); x.restore();
    };
}
const photoWindow = x => { x.fillStyle = '#707070'; x.fillRect(60, 60, FACE_W - 120, FACE_H - 344); };

// The photo set into a coloured card, with a pale line around it like a mount, and a few words underneath: before the
// name and then the name, on a line of its own when both don't fit on one
function mountedPhoto(x, c, pale, words, font, size) {
    const w = FACE_W, h = FACE_H, photo = c.photo, px = 74, pw = w - 148, ph = h - 372;
    const s = Math.max(pw / photo.naturalWidth, ph / photo.naturalHeight), dw = photo.naturalWidth * s, dh = photo.naturalHeight * s;
    x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    x.fillStyle = pale; x.fillRect(px - 14, px - 14, pw + 28, ph + 28);
    x.save(); x.beginPath(); x.rect(px, px, pw, ph); x.clip();
    x.drawImage(photo, px + (pw - dw) / 2, px + (ph - dh) * 0.4, dw, dh);   // a little high: faces sit in the upper half
    x.restore();
    const line = words + ' ' + c.to, room = w - 180;
    fitFont(x, line, room, font, size, 54);
    if (x.measureText(line).width <= room) { x.fillText(line, w / 2, h - 112); return; }
    fitFont(x, words, room, font, Math.min(size, 78), 40); x.fillText(words, w / 2, h - 152);
    fitFont(x, c.to, room, font, Math.min(size, 78), 26); x.fillText(c.to, w / 2, h - 72);
}


// ---------------------------------------------------------------- the birthday card: the cake's own candles, printed

const TEAL = '#12616a', CHALK = '#fff4e0', PLUM = '#2f2347', feltPen = penOf('Nothing You Could Do');
const WAX = ['#d63f6e', '#2f95a8', '#e2952a', '#7457bf', '#46965b', '#d63f6e', '#2f95a8'];      // as on the cake

// A row of candles standing on a line, each a different height. h = the tallest. one: a single ink for all of it
function candleRow(x, cx, base, h, gap, one, flameInk) {
    const tall = [0.80, 0.93, 0.85, 1, 0.90, 0.96, 0.82], lean = [-0.030, 0.012, -0.012, 0.004, 0.022, -0.016, 0.034], cw = h * 0.105;
    x.save(); x.lineCap = 'round';
    tall.forEach((t, i) => {
        const top = -h * 0.72 * t, ink = one || WAX[i];
        x.save(); x.translate(cx + (i - 3) * gap, base); x.rotate(lean[i]);
        x.lineWidth = h * 0.017; x.strokeStyle = x.fillStyle = ink;
        x.beginPath(); x.rect(-cw / 2, top, cw, -top); x.stroke();
        x.save(); x.beginPath(); x.rect(-cw / 2, top, cw, -top); x.clip();                       // the twist in the wax
        x.lineWidth = cw * 0.40;
        for (let y = top - cw; y < cw * 2; y += cw * 0.98) { x.beginPath(); x.moveTo(-cw, y + cw * 0.75); x.lineTo(cw, y - cw * 0.75); x.stroke(); }
        x.restore();
        x.lineWidth = h * 0.014; x.strokeStyle = one || PLUM; x.beginPath(); x.moveTo(0, top - h * 0.01); x.quadraticCurveTo(h * 0.008, top - h * 0.03, 0, top - h * 0.055); x.stroke();
        const fy = top - h * 0.050, fh = h * 0.215, fw = h * 0.060, sway = lean[i] * -h * 0.5;
        x.fillStyle = flameInk; x.beginPath(); x.moveTo(sway, fy - fh);
        x.bezierCurveTo(fw * 0.5, fy - fh * 0.62, fw * 1.15, fy - fh * 0.36, fw * 0.62, fy - fh * 0.08);
        x.bezierCurveTo(fw * 0.3, fy + fh * 0.03, -fw * 0.3, fy + fh * 0.03, -fw * 0.62, fy - fh * 0.08);
        x.bezierCurveTo(-fw * 1.15, fy - fh * 0.36, -fw * 0.5, fy - fh * 0.62, sway, fy - fh); x.fill();
        x.restore();
    });
    x.restore();
}
const GREETING = s => `italic 700 ${s}px "Cormorant Garamond", Georgia, serif`;

function birthdayPrint(x, one) {
    candleRow(x, FACE_W / 2, 246, 176, 62, one, one || '#e8a126');
    x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = one || '#c5325f'; x.font = GREETING(104);
    x.fillText('Happy birthday', FACE_W / 2, 346);
}

function birthdayMessage(x, c) {
    cotton(x, c, '#fffcf4', 0.30);
    birthdayPrint(x);
    penLetter(x, c, { pen: feltPen, ink: PLUM, nameY: 500, foot: 214, signFoot: 96, scale: 0.80, gap: 34, leading: 1.42, min: 32, nib: 1.6 });
}

function birthdayCoverPrint(x, c, one) {
    const w = FACE_W;
    candleRow(x, w / 2, 610, 400, 112, one || CHALK, one || '#f3b64a');
    x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = one || CHALK;
    x.font = GREETING(150); x.fillText('Happy birthday', w / 2, 812);
}

function birthdayCover(x, c) {
    const w = FACE_W, h = FACE_H;
    cotton(x, c, TEAL, 0.42);
    if (c.photo) return mountedPhoto(x, c, CHALK, 'Happy birthday,', feltPen, 104);
    birthdayCoverPrint(x, c);
    x.fillStyle = CHALK; const { base, size: ns } = coverName(x, c.to, w - 190, 880, feltPen, 180);
    const sign = 'from ' + c.from; fitFont(x, sign, w - 220, feltPen, 62, 32);
    x.globalAlpha = 0.86; x.fillText(sign, w / 2, Math.min(base + 84 + ns * 0.40, h - 96)); x.globalAlpha = 1;
}


// ---------------------------------------------------------------- the rose card: the scene's own rose, engraved

const WINE = '#7d1230', BLUSH = '#f6cfc6', WINE_INK = '#35091a', scriptPen = penOf('Allison');

// A one-ink print from a mask (white, only its transparency matters)
const inked = new Map();
function print(x, mask, left, top, wide, color) {
    const key = mask.src + color; let c = inked.get(key);
    if (!c) {
        c = document.createElement('canvas'); c.width = mask.naturalWidth; c.height = mask.naturalHeight;
        const y = c.getContext('2d'); y.drawImage(mask, 0, 0); y.globalCompositeOperation = 'source-in'; y.fillStyle = color; y.fillRect(0, 0, c.width, c.height);
        if (mask.complete !== false) inked.set(key, c);
    }
    x.drawImage(c, left, top, wide, wide * c.height / c.width);
}
const roseHead = (x, c, color) => { x.save(); x.translate(FACE_W - 214, 150); x.rotate(0.16); print(x, c.art.head, -290, -248, 580, color); x.restore(); };      // running off the corner
const roseStem = (x, c, color) => { const wide = 498; print(x, c.art.stem, FACE_W / 2 - wide * 0.52, 84, wide, color); };

function roseMessage(x, c) {
    cotton(x, c, '#fff3f0', 0.24);
    roseHead(x, c, WINE);
    penLetter(x, c, { pen: scriptPen, ink: WINE_INK, nameY: 500, foot: 214, signFoot: 96, scale: 1.34, gap: 34, leading: 1.02, min: 44, nib: 2 });
}

function roseCover(x, c) {
    const w = FACE_W, h = FACE_H;
    cotton(x, c, WINE, 0.42);
    if (c.photo) return mountedPhoto(x, c, BLUSH, 'For', scriptPen, 180);
    roseStem(x, c, BLUSH);
    x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = BLUSH;
    const { base, size: ns } = coverName(x, c.to, w - 180, 985, scriptPen, 300);
    const sign = 'from ' + c.from; fitFont(x, sign, w - 220, scriptPen, 104, 44);
    x.globalAlpha = 0.86; x.fillText(sign, w / 2, Math.min(base + 80 + ns * 0.30, h - 76)); x.globalAlpha = 1;
}


// ---------------------------------------------------------------- the chest's card: gold leaf on ivory, and the key

const AUBERGINE = '#2c1539', NIGHT_INK = '#2a2140', oldPen = penOf('Licorice');

// The key to the chest, bow up, in one flat shape. s = its length. ink: a colour, or goldGradient or foilOnCream
function keyMark(x, cx, cy, s, turn, ink) {
    x.save(); x.translate(cx, cy); x.rotate(turn); x.scale(s / 200, s / 200); x.fillStyle = x.strokeStyle = typeof ink === 'string' ? ink : ink(x, -40, -100, 40, 100); x.lineJoin = x.lineCap = 'round';
    x.lineWidth = 7.5;
    [[0, -78, 15], [-21, -52, 15], [21, -52, 15]].forEach(([px, py, r]) => { x.beginPath(); x.arc(px, py, r, 0, 6.3); x.stroke(); });      // a trefoil bow
    x.beginPath(); x.arc(0, -56, 6.5, 0, 6.3); x.fill();
    x.beginPath(); x.moveTo(0, -101); x.lineTo(4.5, -96); x.lineTo(0, -91); x.lineTo(-4.5, -96); x.closePath(); x.fill();
    [[-13, -31, 26, 6], [-9, -22, 18, 4.5], [-9, 40, 18, 4.5]].forEach(a => { x.beginPath(); x.roundRect(...a, 2); x.fill(); });      // collars
    x.fillRect(-4.2, -38, 8.4, 128);
    x.beginPath(); x.ellipse(0, 94, 7, 6, 0, 0, 6.3); x.fill();
    x.beginPath(); x.moveTo(3, 50); x.lineTo(33, 50); x.lineTo(33, 59); x.lineTo(24, 59); x.lineTo(24, 65); x.lineTo(33, 65); x.lineTo(33, 84); x.lineTo(24, 84); x.lineTo(24, 76); x.lineTo(15, 76); x.lineTo(15, 84); x.lineTo(3, 84); x.closePath(); x.fill();
    x.restore();
}
// Two pressed lines around the edge, and a small lozenge where they'd meet
function leafBorder(x, inset, ink) {
    const w = FACE_W, h = FACE_H; x.strokeStyle = typeof ink === 'string' ? ink : ink(x, 0, 0, w, h); x.lineJoin = 'miter';
    x.lineWidth = 5; x.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
    x.lineWidth = 1.8; x.strokeRect(inset + 13, inset + 13, w - inset * 2 - 26, h - inset * 2 - 26);
}
const chestPrint = (x, ink) => { leafBorder(x, 40, ink); keyMark(x, FACE_W / 2, 158, 168, Math.PI / 2, ink); };

function chestMessage(x, c) {
    cotton(x, c, '#fffaee', 0.30);
    chestPrint(x, foilOnCream);
    penLetter(x, c, { pen: oldPen, ink: NIGHT_INK, left: 118, right: 114, nameY: 372, foot: 268, signFoot: 150, scale: 1.26, gap: 40, leading: 1.10, min: 44, nib: 1 });
}
function chestCoverPrint(x, c, ink) {
    const w = FACE_W, h = FACE_H;
    leafBorder(x, 40, ink); keyMark(x, w / 2, 434, 520, 0, ink);
    x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = typeof ink === 'string' ? ink : ink(x, 0, 0, w, h);
    const { base, size: ns } = coverName(x, c.to, w - 230, 812, GREETING, 216);
    const sign = 'from ' + c.from, y = Math.min(base + 88 + ns * 0.26, h - 118); fitFont(x, sign, w - 260, s => `italic 600 ${s}px "Cormorant Garamond", Georgia, serif`, 66, 34);
    x.fillText(sign, w / 2, y);
}
function chestCover(x, c) { cotton(x, c, AUBERGINE, 0.42); chestCoverPrint(x, c, goldGradient); }

// Where the leaf is, for the video's light: green is how rough, blue is how much it's metal
const metal = draw => (x, c) => { x.fillStyle = 'rgb(0,236,0)'; x.fillRect(0, 0, FACE_W, FACE_H); draw(x, c, 'rgb(0,92,255)'); };


// ---------------------------------------------------------------- the bottle's letter: sepia ink on paper the sea has had

const SEPIA = '#3b2313', RUST = '#74291a', quill = penOf('Pinyon Script');
function parchmentMessage(x, c) {
    agedPaper(x, c);
    penLetter(x, c, { pen: quill, ink: SEPIA, left: 132, right: 128, nameY: 268, foot: 268, signFoot: 150, scale: 1.12, gap: 44, leading: 1.18, min: 40, nib: 1.6 });
}
const parchmentRelief = seal => relief(x => { if (seal) { x.fillStyle = '#ffffff'; x.beginPath(); x.arc(FACE_W / 2, 960, 112, 0, 6.3); x.fill(); } });

const DRAW = {
    birthday: { message: birthdayMessage, cover: birthdayCover, messageRelief: relief(x => birthdayPrint(x, DENT)),
                coverRelief: relief((x, c) => c.photo ? photoWindow(x) : birthdayCoverPrint(x, c, DENT)) },
    rose: { message: roseMessage, cover: roseCover, messageRelief: relief((x, c) => roseHead(x, c, DENT)),
            coverRelief: relief((x, c) => c.photo ? photoWindow(x) : roseStem(x, c, DENT)) },
    coffee: { message: coffeeMessage, cover: coffeeCover, messageRelief: relief(x => cupMark(x, FACE_W / 2, 176, 118, DENT)),
              coverRelief: relief((x, c) => c.photo ? photoWindow(x) : cupMark(x, FACE_W / 2, 440, 290, DENT)) },
    stationery: { message: chestMessage, cover: chestCover, messageRelief: relief(x => chestPrint(x, DENT)), coverRelief: relief((x, c) => chestCoverPrint(x, c, DENT)),
                  messageFoil: metal((x, c, ink) => chestPrint(x, ink)), coverFoil: metal(chestCoverPrint) },
    parchment: { message: parchmentMessage, cover: parchmentCover, messageRelief: parchmentRelief(false), coverRelief: parchmentRelief(true) },
};
return { W: FACE_W, H: FACE_H, keyMark, draw: (x, design, side, card) => { x.save(); DRAW[design][side](x, card); x.restore(); } };
})();
