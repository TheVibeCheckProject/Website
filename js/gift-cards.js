// ============================================================================
// The cards inside a personal video card: a birthday card, a letter on gold-edged stationery (the chest), a
// letter on old parchment (the bottle), blush paper printed with roses (the rose) and thick cotton paper
// written in pen (the coffee). Drawing only: no Three.js, no page, no network.
//
// ONE FILE, TWO HOMES. The video scenes draw with it, and so does the live preview on the order page
// (js/gift-cards.js in the Website repo is a copy), so what a buyer sees while typing is what they get. Change it
// here, then copy it over; tests/test_gift.py fails while the two differ.
//
// GiftCards.draw(context, design, side, card): design 'birthday' | 'stationery' | 'parchment' | 'rose' | 'coffee', side
// 'message' | 'cover', card {to, from, message, photo?, paper, velvet?, art?, paperLight?}. paper is the Paper006 scan.
// art is {message, cover}: the roses printed on the rose card. paperLight is the paper scan already lifted (contrast
// 1.5, brightness 1.18), for browsers whose canvas has no filter (Safari).
// fitFont, wrapLines, coverRect, goldGradient and foilFrame match card_art.js, which the TikTok scenes load alone.
// ============================================================================
const GiftCards = (() => {
const FACE_W = 1024, FACE_H = 1453, FACE_R = 102, INK = 'rgba(43, 28, 16, 0.92)';
const lerp = (a, b, u) => a + (b - a) * u;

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

// Gold foil inset frame with small corner diamonds
function foilFrame(x) {
    const w = FACE_W, h = FACE_H;
    x.save();
    x.strokeStyle = goldGradient(x, 0, 0, w, h); x.lineWidth = 5;
    x.beginPath(); x.roundRect(34, 34, w - 68, h - 68, FACE_R - 30); x.stroke();
    x.lineWidth = 1.5; x.globalAlpha = 0.7;
    x.beginPath(); x.roundRect(48, 48, w - 96, h - 96, FACE_R - 42); x.stroke();
    x.globalAlpha = 1; x.fillStyle = goldGradient(x, 0, 0, w, h);
    [[w / 2, 34], [w / 2, h - 34], [34, h / 2], [w - 34, h / 2]].forEach(([cx, cy]) => {
        x.beginPath(); x.moveTo(cx, cy - 13); x.lineTo(cx + 13, cy); x.lineTo(cx, cy + 13); x.lineTo(cx - 13, cy); x.closePath(); x.fill();
    });
    x.restore();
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

function creamStock(x, c) {
    const w = FACE_W, h = FACE_H, g = x.createLinearGradient(0, 0, w * 0.6, h);
    x.clearRect(0, 0, w, h);
    x.save(); x.beginPath(); x.roundRect(0, 0, w, h, FACE_R); x.clip();
    g.addColorStop(0, '#fbf3e4'); g.addColorStop(0.6, '#f5e9d3'); g.addColorStop(1, '#ead8bb');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    grain(x, c, 0.55);
    x.restore();
    // A pressed border: a dark line under the foil reads as the dent the plate leaves
    [[40, 6, FACE_R - 34], [58, 1.6, FACE_R - 50]].forEach(([inset, line, rad]) => {
        x.lineWidth = line + 1.5; x.strokeStyle = 'rgba(92,62,20,0.35)';
        x.beginPath(); x.roundRect(inset + 1.5, inset + 2, w - inset * 2, h - inset * 2, rad); x.stroke();
        x.lineWidth = line; x.strokeStyle = foilOnCream(x, 0, 0, w, h);
        x.beginPath(); x.roundRect(inset, inset, w - inset * 2, h - inset * 2, rad); x.stroke();
    });
    // Corner flourishes
    [[0, 0, 1, 1], [w, 0, -1, 1], [0, h, 1, -1], [w, h, -1, -1]].forEach(([cx, cy, sx, sy]) => {
        x.save(); x.translate(cx, cy); x.scale(sx, sy); x.translate(92, 92);
        x.strokeStyle = foilOnCream(x, 0, 0, 120, 120); x.lineWidth = 5; x.lineCap = 'round';
        x.beginPath(); x.moveTo(0, 92); x.bezierCurveTo(4, 40, 40, 4, 92, 0); x.stroke();
        x.beginPath(); x.moveTo(12, 54); x.bezierCurveTo(-12, 34, 6, 8, 26, 22); x.bezierCurveTo(38, 32, 24, 46, 16, 36); x.stroke();
        x.beginPath(); x.moveTo(54, 12); x.bezierCurveTo(34, -12, 8, 6, 22, 26); x.stroke();
        x.fillStyle = foilOnCream(x, 80, -10, 110, 20);
        [[98, -1, 5.5], [-1, 98, 5.5], [112, -2, 3], [-2, 112, 3]].forEach(([dx, dy, rr]) => { x.beginPath(); x.arc(dx, dy, rr, 0, 6.3); x.fill(); });
        x.restore();
    });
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
    const stain = x.createRadialGradient(w * 0.78, h * 0.86, 10, w * 0.78, h * 0.86, 260);
    stain.addColorStop(0, 'rgba(232,214,186,1)'); stain.addColorStop(0.8, 'rgba(246,236,220,1)'); stain.addColorStop(1, 'rgba(255,255,255,1)');
    x.fillStyle = stain; x.fillRect(0, 0, w, h);
    x.restore();
    x.globalCompositeOperation = 'source-over';
}

function letterMessage(x, c, old) {
    const w = FACE_W, h = FACE_H;
    if (old) agedPaper(x, c); else creamStock(x, c);
    const ink = old ? INK : '#33203f', accent = old ? '#7a2b1d' : '#8a2347';
    x.textBaseline = 'alphabetic'; x.textAlign = 'left';
    x.shadowColor = old ? 'rgba(43,28,16,0.35)' : 'transparent'; x.shadowBlur = old ? 2 : 0;      // ink in the fibres
    const left = 138, maxW = w - left * 2, hello = c.to + ',';
    x.fillStyle = accent;
    const ns = fitFont(x, hello, maxW, s => `italic 700 ${s}px "Cormorant Garamond", Georgia, serif`, 132, 46);
    const top = 190 + ns * 0.62;
    x.fillText(hello, left, top);
    // The buyer's words, the way a letter is written: from the left, in handwriting, as large as fits
    const areaTop = top + 30 + ns * 0.12, areaH = h - 330 - areaTop;
    const { size, lines } = handwriting(x, c.message, maxW, areaH, 92, 1.12);
    x.fillStyle = ink;
    const lh = size * 1.12, first = areaTop + Math.min((areaH - lines.length * lh) / 2, 70) + size * 0.82;
    lines.forEach((l, i) => x.fillText(l, left, first + i * lh));
    // Signed on the right, just under the last line rather than at the foot of an empty page
    x.textAlign = 'right'; x.fillStyle = accent;
    const sign = '— ' + c.from, ss = fitFont(x, sign, maxW, s => `600 ${s}px "Caveat", cursive`, 88, 36);
    x.fillText(sign, w - left, Math.min(h - 215, first + (lines.length - 1) * lh + 80 + ss));
    x.shadowBlur = 0; x.textAlign = 'center';
    x.font = '600 23px "Outfit", sans-serif'; x.fillStyle = old ? 'rgba(43,28,16,0.6)' : 'rgba(70,45,60,0.6)';
    x.fillText('thevibecheckproject.com', w / 2, h - 92);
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
    x.font = 'italic 600 70px "Cormorant Garamond", Georgia, serif'; x.fillText('for', w / 2, 370);
    const { base, size: ns, width } = coverName(x, c.to, w - 200, 400, s => `700 ${s}px "Caveat", cursive`, 230);
    // A pen stroke under the name, thick in the middle
    const half = Math.min(width / 2 + 20, w / 2 - 110), uy = base + 40 + ns * 0.16;
    x.beginPath(); x.moveTo(w / 2 - half, uy + 6); x.quadraticCurveTo(w / 2, uy - 16, w / 2 + half, uy - 4);
    x.quadraticCurveTo(w / 2, uy - 5, w / 2 - half, uy + 6); x.fill();
    waxSeal(x, w / 2, 960, 118);
    x.fillStyle = INK; x.shadowColor = 'rgba(43,28,16,0.35)'; x.shadowBlur = 2;
    const sign = 'from ' + c.from;
    fitFont(x, sign, w - 220, s => `600 ${s}px "Caveat", cursive`, 78, 38); x.fillText(sign, w / 2, 1190);
    x.shadowBlur = 0;
}

// The chest card's cover: their name, large, in gold foil on dark velvet
function stationeryCover(x, c) {
    const w = FACE_W, h = FACE_H;
    x.clearRect(0, 0, w, h);
    x.save();
    x.beginPath(); x.roundRect(0, 0, w, h, FACE_R); x.clip();
    x.drawImage(c.velvet, ...coverRect(c.velvet.naturalWidth, c.velvet.naturalHeight, w, h));
    const vg = x.createRadialGradient(w / 2, h * 0.45, h * 0.18, w / 2, h * 0.5, h * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.6)');
    x.fillStyle = vg; x.fillRect(0, 0, w, h);
    // Bands top & bottom so the small branding stays legible on bright art
    const top = x.createLinearGradient(0, 0, 0, 260); top.addColorStop(0, 'rgba(0,0,0,0.5)'); top.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = top; x.fillRect(0, 0, w, 260);
    const bot = x.createLinearGradient(0, h - 300, 0, h); bot.addColorStop(0, 'rgba(0,0,0,0)'); bot.addColorStop(1, 'rgba(0,0,0,0.6)');
    x.fillStyle = bot; x.fillRect(0, h - 300, w, 300);
    x.restore();
    x.save(); x.beginPath(); x.roundRect(0, 0, w, h, FACE_R); x.clip();
    const dim = x.createRadialGradient(w / 2, h * 0.46, 60, w / 2, h * 0.46, h * 0.6);
    dim.addColorStop(0, 'rgba(30,6,22,0.62)'); dim.addColorStop(1, 'rgba(30,6,22,0.2)');
    x.fillStyle = dim; x.fillRect(0, 0, w, h); x.restore();
    foilFrame(x);
    x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    x.shadowColor = 'rgba(0,0,0,0.7)'; x.shadowBlur = 14; x.shadowOffsetY = 3;
    x.fillStyle = '#f3e3c4'; x.font = 'italic 600 74px "Cormorant Garamond", Georgia, serif';
    x.fillText('for', w / 2, h * 0.37);
    const { base } = coverName(x, c.to, w - 190, h * 0.385, s => `italic 700 ${s}px "Cormorant Garamond", Georgia, serif`, 210,
        (y, s) => goldGradient(x, w * 0.16, y - s, w * 0.84, y + 20));
    x.strokeStyle = goldGradient(x, 300, 0, w - 300, 0); x.lineWidth = 2.5;
    x.beginPath(); x.moveTo(330, base + 92); x.lineTo(w - 330, base + 92); x.stroke();
    const sign = 'from ' + c.from;
    fitFont(x, sign, w - 220, s => `600 ${s}px "Caveat", cursive`, 76, 38);
    x.fillStyle = '#f8ecd6'; x.fillText(sign, w / 2, base + 186);
    x.shadowBlur = 0; x.shadowOffsetY = 0; x.shadowColor = 'transparent';
}


// ---------------------------------------------------------------- the birthday card

const TEXT_INK = '#2b2148';
const PAINT = ['#e8477c', '#f0a32c', '#2f9fb5', '#7a5bd0', '#4fa765'];

function birthdayStock(x, c) {
    const w = FACE_W, h = FACE_H;
    x.clearRect(0, 0, w, h);
    // a soft fall of light over warm white stock, then the paper's own grain
    const g = x.createLinearGradient(0, 0, w * 0.7, h);
    g.addColorStop(0, '#fffdf8'); g.addColorStop(0.55, '#fff8ec'); g.addColorStop(1, '#f6e9d6');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    grain(x, c, 0.5);
}

// Gouache: a shape filled unevenly, darker where the paint pooled at its edge
function paint(x, color, path, light) {
    x.save(); x.beginPath(); path(); x.clip();
    x.fillStyle = color; x.fillRect(-400, -400, 2200, 2200);
    x.globalAlpha = 0.28; x.fillStyle = light; x.beginPath(); x.ellipse(-6, -8, 30, 22, 0.4, 0, 6.3); x.fill();
    x.restore();
    x.save(); x.beginPath(); path(); x.globalAlpha = 0.35; x.globalCompositeOperation = 'multiply';
    x.strokeStyle = color; x.lineWidth = 5; x.stroke(); x.restore();
}

// Bunting strung across the top in two swags
function bunting(x) {
    const w = FACE_W, rnd = mulberry32(12);
    const swags = [[-20, 52, w * 0.56, 86, 118], [w * 0.44, 78, w + 20, 40, 112]];
    let k = 0;
    swags.forEach(([x0, y0, x1, y1, sag]) => {
        const at = u => [lerp(x0, x1, u), lerp(y0, y1, u) + sag * 4 * u * (1 - u) * 0.62];
        x.strokeStyle = 'rgba(74,52,70,0.75)'; x.lineWidth = 3.5; x.lineCap = 'round'; x.beginPath();
        for (let i = 0; i <= 40; i++) x[i ? 'lineTo' : 'moveTo'](...at(i / 40));
        x.stroke();
        const n = 7;
        for (let i = 0; i < n; i++) {
            const u = (i + 0.55) / n, [px, py] = at(u), [qx, qy] = at(u + 0.01), a = Math.atan2(qy - py, qx - px) + (rnd() - 0.5) * 0.12;
            const fw = 33 + rnd() * 3, fh = 72 + rnd() * 8, c = PAINT[k++ % PAINT.length], style = k % 3;
            x.save(); x.translate(px, py); x.rotate(a);
            paint(x, c, () => { x.moveTo(-fw, 0); x.lineTo(fw, 0); x.lineTo(1, fh); x.closePath(); }, '#ffffff');
            x.beginPath(); x.moveTo(-fw, 0); x.lineTo(fw, 0); x.lineTo(1, fh); x.closePath(); x.clip();
            x.fillStyle = 'rgba(255,250,240,0.85)';
            if (style === 0) for (let d = 0; d < 9; d++) { x.beginPath(); x.arc(-22 + (d % 4) * 15 + (d > 3 ? 7 : 0), 14 + Math.floor(d / 4) * 19, 3.6, 0, 6.3); x.fill(); }
            if (style === 1) for (let d = 0; d < 3; d++) x.fillRect(-fw, 12 + d * 20, fw * 2, 6);
            x.restore();
        }
    });
}

// Confetti gathered in the bottom corners, as if it had settled there, and a few pieces still falling down the sides
function confettiDrift(x, seed, sides) {
    const rnd = mulberry32(seed), w = FACE_W, h = FACE_H;
    const piece = (px, py) => {
        const c = PAINT[Math.floor(rnd() * PAINT.length)], s = 7 + rnd() * 8, kind = Math.floor(rnd() * 4);
        x.save(); x.translate(px, py); x.rotate(rnd() * 6.28); x.fillStyle = x.strokeStyle = c; x.globalAlpha = 0.94;
        if (kind === 0) { x.beginPath(); x.arc(0, 0, s * 0.62, 0, 6.3); x.fill(); }
        else if (kind === 1) { x.lineWidth = 4.5; x.lineCap = 'round'; x.beginPath(); for (let i = 0; i <= 14; i++) x[i ? 'lineTo' : 'moveTo']((i - 7) * 2.4, Math.sin(i * 0.95) * 5); x.stroke(); }
        else { x.beginPath(); x.roundRect(-s, -s * 0.42, s * 2, s * 0.84, 2.5); x.fill(); }
        x.restore();
    };
    for (let i = 0; i < 150; i++) {
        const left = i % 2 === 0, u = Math.pow(rnd(), 1.7) * 330, v = Math.pow(rnd(), 1.9) * (250 - u * 0.62);
        if (v < 0) continue;
        piece(left ? 18 + u : w - 18 - u, h - 20 - v);
    }
    for (let i = 0; i < sides; i++) piece(i % 2 ? w - 26 - rnd() * 48 : 26 + rnd() * 48, 290 + (i + rnd() * 0.7) * (h - 620) / sides);
}

function heart(x, cx, cy, s) {
    x.save(); x.translate(cx, cy); x.rotate(-0.12);
    paint(x, '#e8477c', () => { x.moveTo(0, s * 0.9); x.bezierCurveTo(-s * 1.5, -s * 0.2, -s * 0.7, -s * 1.2, 0, -s * 0.35); x.bezierCurveTo(s * 0.7, -s * 1.2, s * 1.5, -s * 0.2, 0, s * 0.9); }, '#ffd0de');
    x.restore();
}

function birthdayMessage(x, c) {
    const w = FACE_W, h = FACE_H;
    birthdayStock(x, c); confettiDrift(x, 5, 12); bunting(x);
    x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    // The name is the headline; the greeting sits quietly above it
    x.fillStyle = '#7b4a63'; x.font = 'italic 600 62px "Cormorant Garamond", Georgia, serif';
    x.fillText('Happy birthday', w / 2, 292);
    const ns = fitFont(x, c.to, w - 180, s => `italic 700 ${s}px "Cormorant Garamond", Georgia, serif`, 176, 46);
    const nameY = 312 + ns * 0.76;
    x.fillStyle = '#cf2f69'; x.fillText(c.to, w / 2, nameY);
    // The buyer's words, in handwriting: the largest size that fits
    const maxW = w - 236, areaTop = nameY + 34 + ns * 0.16, areaH = h - 300 - areaTop;
    let { size, lines } = handwriting(x, c.message, maxW, areaH, 88, 1.1);
    const n = lines.length;
    lines = evenLines(x, c.message, maxW, lines);
    x.fillStyle = TEXT_INK;
    const lh = size * 1.1, first = areaTop + (areaH - n * lh) / 2 + size * 0.78;
    lines.forEach((l, i) => x.fillText(l, w / 2, first + i * lh));
    const fs = fitFont(x, c.from, w - 400, s => `600 ${s}px "Caveat", cursive`, 84, 34), fw = x.measureText(c.from).width;
    x.fillStyle = '#cf2f69'; x.fillText(c.from, w / 2 - 22, h - 212);
    heart(x, w / 2 + fw / 2 + 16, h - 212 - fs * 0.24, 19);
    // The only mention of the site in the video
    x.font = '600 23px "Outfit", sans-serif'; x.fillStyle = 'rgba(74,52,70,0.6)';
    x.fillText('thevibecheckproject.com', w / 2, h - 62);
}

function birthdayCover(x, c) {
    const photo = c.photo, w = FACE_W, h = FACE_H;
    birthdayStock(x, c);
    x.textAlign = 'center';
    if (photo) {
        const px = 58, py = 58, pw = w - 116, ph = h - 300;
        x.save(); x.beginPath(); x.roundRect(px, py, pw, ph, 14); x.clip();
        const s = Math.max(pw / photo.naturalWidth, ph / photo.naturalHeight), dw = photo.naturalWidth * s, dh = photo.naturalHeight * s;
        x.drawImage(photo, px + (pw - dw) / 2, py + (ph - dh) * 0.4, dw, dh);   // a little high: faces sit in the upper half
        x.restore();
        x.fillStyle = TEXT_INK;
        const line = 'Happy birthday, ' + c.to;
        fitFont(x, line, w - 130, s2 => `600 ${s2}px "Caveat", cursive`, 104, 44);
        x.fillText(line, w / 2, h - 108);
    } else {
        confettiDrift(x, 21, 14); bunting(x);
        x.fillStyle = '#cf2f69';
        x.font = 'italic 700 190px "Cormorant Garamond", Georgia, serif';
        x.fillText('Happy', w / 2, h * 0.42); x.fillText('Birthday', w / 2, h * 0.55);
        fitFont(x, c.to, w - 230, s => `600 ${s}px "Caveat", cursive`, 120, 48);
        x.fillStyle = TEXT_INK; x.fillText(c.to, w / 2, h * 0.68);
    }
}


// ---------------------------------------------------------------- the rose card (its roses are the scene's own, photographed)

const WINE = '#8f1230', WINE_INK = '#3a1420';

function blushStock(x, c) {
    const w = FACE_W, h = FACE_H, g = x.createLinearGradient(0, 0, w * 0.7, h);
    x.clearRect(0, 0, w, h);
    g.addColorStop(0, '#fff1f5'); g.addColorStop(0.55, '#ffe4eb'); g.addColorStop(1, '#fbd3dd');      // pinker than it prints: the scan is warm
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    grain(x, c, 0.24);
}

function roseLine(x, inset, line, rad) {
    const g = x.createLinearGradient(0, 0, FACE_W, FACE_H);
    ['#b9745f', '#e3b19c', '#a9604f', '#dca590', '#b06a58'].forEach((col, i) => g.addColorStop(i / 4, col));
    x.strokeStyle = g; x.lineWidth = line;
    x.beginPath(); x.roundRect(inset, inset, FACE_W - inset * 2, FACE_H - inset * 2, rad); x.stroke();
}

function roseMessage(x, c) {
    const w = FACE_W, h = FACE_H, left = 112;
    blushStock(x, c); roseLine(x, 40, 3.5, 62); roseLine(x, 51, 1.3, 52);
    x.drawImage(c.art.message, 0, 0, w, h);
    // The name and the buyer's words, set as one block between the roses in the two corners
    x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    const maxW = w - left * 2, hello = c.to + ',', ns = fitFont(x, hello, maxW, s => `italic 700 ${s}px "Cormorant Garamond", Georgia, serif`, 160, 46);
    const top = 262, foot = h - 396, gap = 34 + ns * 0.18, room = foot - top - ns * 0.72 - gap;
    let { size, lines } = handwriting(x, c.message, maxW, room, c.message.length < 40 ? 124 : 98, 1.1);
    lines = evenLines(x, c.message, maxW, lines);
    const lh = size * 1.1, free = room - lines.length * lh, nameY = top + ns * 0.72 + Math.max(0, free) * 0.42;
    x.font = `italic 700 ${ns}px "Cormorant Garamond", Georgia, serif`; x.fillStyle = WINE; x.fillText(hello, left, nameY);
    x.font = `600 ${size}px "Caveat", cursive`; x.fillStyle = WINE_INK;
    lines.forEach((l, i) => x.fillText(l, left, nameY + gap + size * 0.8 + i * lh));
    // Signed on the right, across from the roses
    x.textAlign = 'right'; x.fillStyle = WINE;
    const ss = fitFont(x, c.from, w - 520, s => `600 ${s}px "Caveat", cursive`, 96, 34), end = w - left - 52, sy = h - 212;
    x.fillText(c.from, end, sy);
    heart(x, end + 36, sy - ss * 0.24, 19);
    x.font = '600 23px "Outfit", sans-serif'; x.fillStyle = 'rgba(80,36,48,0.6)';
    x.fillText('thevibecheckproject.com', w - left + 8, h - 98);
}

function roseCover(x, c) {
    const w = FACE_W, h = FACE_H, photo = c.photo;
    x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    if (photo) {
        blushStock(x, c);
        const px = 58, pw = w - 116, ph = h - 300, s = Math.max(pw / photo.naturalWidth, ph / photo.naturalHeight), dw = photo.naturalWidth * s, dh = photo.naturalHeight * s;
        x.save(); x.beginPath(); x.roundRect(px, px, pw, ph, 14); x.clip();
        x.drawImage(photo, px + (pw - dw) / 2, px + (ph - dh) * 0.4, dw, dh);   // a little high: faces sit in the upper half
        x.restore();
        const line = 'For ' + c.to;
        fitFont(x, line, w - 130, s2 => `italic 700 ${s2}px "Cormorant Garamond", Georgia, serif`, 122, 44);
        x.fillStyle = WINE; x.fillText(line, w / 2, h - 108);
        return;
    }
    x.clearRect(0, 0, w, h);
    const g = x.createRadialGradient(w / 2, h * 0.42, 80, w / 2, h * 0.5, h * 0.72);
    g.addColorStop(0, '#6b1027'); g.addColorStop(0.55, '#4a0a1b'); g.addColorStop(1, '#2a0510');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    grain(x, c, 0.5); foilFrame(x);
    x.drawImage(c.art.cover, 0, 0, w, h);
    x.shadowColor = 'rgba(0,0,0,0.6)'; x.shadowBlur = 12; x.shadowOffsetY = 3;
    x.fillStyle = '#f6ddd0'; x.font = 'italic 600 66px "Cormorant Garamond", Georgia, serif'; x.fillText('for', w / 2, h * 0.695);
    const { base } = coverName(x, c.to, w - 190, h * 0.70, s => `italic 700 ${s}px "Cormorant Garamond", Georgia, serif`, 190,
        (y, s) => goldGradient(x, w * 0.16, y - s, w * 0.84, y + 20));
    const sign = 'from ' + c.from;
    fitFont(x, sign, w - 240, s => `600 ${s}px "Caveat", cursive`, 70, 36);
    x.fillStyle = '#f9e8e0'; x.fillText(sign, w / 2, Math.min(base + 112, h - 92));
    x.shadowBlur = 0; x.shadowOffsetY = 0; x.shadowColor = 'transparent';
}


// ---------------------------------------------------------------- the coffee card: thick cotton paper, for any day at all

const TOMATO = '#a5301f', CREAM = '#fff1da', PEN = '#1f2a44';
const pen = s => `${s}px "La Belle Aurore", "Caveat", cursive`;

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
function penLine(x, text, left, y, size, seed, shown = 1) {
    const rnd = mulberry32(seed), space = x.measureText(' ').width, width = x.measureText(text).width;
    x.save();
    if (shown < 1) { const e = left - size * 0.3 + (width + size * 0.6) * shown; x.beginPath(); x.moveTo(left - size, y - size * 1.3); x.lineTo(e + size * 0.12, y - size * 1.3); x.lineTo(e - size * 0.12, y + size * 0.7); x.lineTo(left - size, y + size * 0.7); x.clip(); }
    let at = left;
    for (const word of text.split(' ')) {
        x.save(); x.translate(at, y + (rnd() - 0.5) * size * 0.05); x.rotate((rnd() - 0.5) * 0.014); x.fillText(word, 0, 0); x.restore();
        at += x.measureText(word).width + space;
    }
    x.restore();
}

// card.written (0 to 1): the video writes the message and then the sender's name; left out, everything is there
function coffeeMessage(x, c) {
    const w = FACE_W, h = FACE_H, left = 112, right = w - 104, written = c.written === undefined ? 1 : c.written;
    cotton(x, c, '#fffcf5', 0.30);
    cupMark(x, w / 2, 176, 118, TOMATO);
    x.textBaseline = 'alphabetic'; x.textAlign = 'left'; x.fillStyle = PEN;
    const hello = c.to + ',', ns = fitFont(x, hello, right - left, pen, 132, 40), nameY = 400;
    penLine(x, hello, left, nameY, ns, 3);
    const top = nameY + 56, foot = h - 240, areaH = foot - top, leading = 1.34;
    let { size, lines } = handwriting(x, c.message, right - left, areaH, c.message.length < 40 ? 108 : 92, leading, pen);
    lines = evenLines(x, c.message, right - left, lines);
    const lh = size * leading, spare = Math.max(0, areaH - lines.length * lh), first = top + Math.min(spare * 0.30, 90) + size * 1.02;
    const widths = lines.map(l => x.measureText(l).width);
    x.font = pen(100); const ss = Math.max(34, Math.min(118, 118 * (w - 330) / Math.max(w - 330, x.measureText(c.from).width * 1.18)));
    x.font = pen(ss); widths.push(x.measureText(c.from).width);
    let ink = written * widths.reduce((a, b) => a + b, 0);
    const share = i => { const v = clampUnit(ink / widths[i]); ink -= widths[i]; return v; };
    x.font = pen(size);
    lines.forEach((l, i) => { const v = share(i); if (v > 0) penLine(x, l, left, first + i * lh, size, 11 + i, v); });
    x.font = pen(ss);
    const v = share(lines.length);
    if (v > 0) penLine(x, c.from, right - widths[lines.length], Math.min(h - 118, first + (lines.length - 1) * lh + lh * 0.7 + ss * 1.15), ss, 5, v);
}
const clampUnit = u => Math.min(1, Math.max(0, u));

function coffeeCover(x, c) {
    const w = FACE_W, h = FACE_H, photo = c.photo;
    cotton(x, c, TOMATO, 0.42);
    x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = CREAM;
    if (photo) {
        // The photo set into the red card, with a cream line around it like a mount
        const px = 74, pw = w - 148, ph = h - 372, s = Math.max(pw / photo.naturalWidth, ph / photo.naturalHeight), dw = photo.naturalWidth * s, dh = photo.naturalHeight * s;
        x.fillStyle = CREAM; x.fillRect(px - 14, px - 14, pw + 28, ph + 28);
        x.save(); x.beginPath(); x.rect(px, px, pw, ph); x.clip();
        x.drawImage(photo, px + (pw - dw) / 2, px + (ph - dh) * 0.4, dw, dh);   // a little high: faces sit in the upper half
        x.restore();
        const line = 'For ' + c.to; fitFont(x, line, w - 180, pen, 132, 40); x.fillText(line, w / 2, h - 112);
        return;
    }
    cupMark(x, w / 2, 440, 290, CREAM);
    const { base, size: ns } = coverName(x, c.to, w - 190, 730, pen, 236);
    const sign = 'from ' + c.from; fitFont(x, sign, w - 220, pen, 76, 34);
    x.globalAlpha = 0.86; x.fillText(sign, w / 2, Math.min(base + 96 + ns * 0.52, h - 110)); x.globalAlpha = 1;
}

// How far the press pushed in: light is the paper's face, dark is a dent. Only the video needs it, for its light
function coffeeRelief(side) {
    return (x, c) => {
        x.fillStyle = '#c8c8c8'; x.fillRect(0, 0, FACE_W, FACE_H);
        x.save(); x.globalAlpha = 0.55; x.filter = 'grayscale(1) contrast(5)';
        for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) x.drawImage(c.paper, i * FACE_W / 2, j * FACE_H / 2, FACE_W / 2, FACE_H / 2);
        x.restore();
        x.save(); x.filter = 'blur(1.2px)';
        if (side === 'message') cupMark(x, FACE_W / 2, 176, 118, '#202020');
        else if (c.photo) { x.fillStyle = '#707070'; x.fillRect(60, 60, FACE_W - 120, FACE_H - 344); }
        else cupMark(x, FACE_W / 2, 440, 290, '#202020');
        x.restore();
    };
}


const DRAW = {
    birthday: { message: birthdayMessage, cover: birthdayCover },
    rose: { message: roseMessage, cover: roseCover },
    coffee: { message: coffeeMessage, cover: coffeeCover, messageRelief: coffeeRelief('message'), coverRelief: coffeeRelief('cover') },
    stationery: { message: (x, c) => letterMessage(x, c, false), cover: stationeryCover },
    parchment: { message: (x, c) => letterMessage(x, c, true), cover: parchmentCover },
};
return { W: FACE_W, H: FACE_H, draw: (x, design, side, card) => { x.save(); DRAW[design][side](x, card); x.restore(); } };
})();
