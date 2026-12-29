/* video-card.html: the order page. The preview is drawn by js/gift-cards.js, the same file the video scenes draw with.
   Ordering: the card is saved as an unpaid draft (workers/video-orders.js), then Stripe's page opens with the draft's
   id. The video pipeline makes it once Stripe says it's paid. */
(function () {
    'use strict';
    const API = 'https://vibe-orders.caseagent72401.workers.dev';
    const MAX_NAME = 40, MAX_MESSAGE = 255, MAX_PHOTO = 1200000;       // the same limits as the worker and gift.py
    const KEEP = 'vibe_video_card_draft';
    const PAY_NOTE = document.getElementById('vcNote').textContent;
    const SCENES = {
        birthday: {
            design: 'birthday', light: '#eff6ff', pen: 'Nothing You Could Do', to: 'Maya', from: 'Jo',
            message: "Another year of you making everyone around you laugh. I'm so lucky I get to be one of them. Cake at mine on Saturday, no excuses.",
            starters: ["Another year of you, and I'm so glad. My favorite thing about you is", "Happy birthday to the person who always", "I hope today feels as good as you make everyone else feel. Remember when we"]
        },
        rose: {
            design: 'rose', light: '#eaf7ff', pen: 'Allison', to: 'Alex', from: 'Jamie',
            message: 'Every ordinary day with you is my favorite one. Thank you for the coffee, the terrible singing, and staying. I love you.',
            starters: ['I knew it was you when', 'My favorite ordinary thing about us is', "I don't say it enough, but you make me feel"]
        },
        coffee: {
            design: 'coffee', light: '#e4f0ff', pen: 'La Belle Aurore', to: 'Priya', from: 'Lena',
            message: "No reason for this one. I just walked past our old coffee place and wished you were with me. Hope today is a gentle one.",
            starters: ['No reason, I just wanted to say', 'I was having my coffee and thought of', 'You make ordinary days better, like when you']
        },
        chest: {
            design: 'stationery', light: '#e6efff', pen: 'Licorice', to: 'Dad', from: 'Sam',
            message: 'You never missed a game, not even the ones we lost by twenty. I saw you up there every single time. Thank you.',
            starters: ["I don't say this enough, but", 'I still think about the time you', "I'm proud of you for"]
        },
        bottle: {
            design: 'parchment', pen: 'Pinyon Script', to: 'Rosa', from: 'Ellie',
            message: "Three states away and you still know when I need a call. I miss our porch nights. Save me the good chair, I'm coming in May.",
            starters: ["It's been too long. I was thinking about", 'You crossed my mind today because', "I know this week has been hard. You don't have to"]
        }
    };
    const $ = (id) => document.getElementById(id);
    const form = $('vcForm'), stage = $('vcStage'), card = $('vcCard'), video = $('vcVideo'), note = $('vcNote');
    const fields = { to: $('vcTo'), from: $('vcFrom'), message: $('vcMessage') };
    const order = $('vcOrder'), flip = $('vcFlip'), sample = $('vcSample'), count = $('vcCount');
    const photo = { image: null, data: null };
    let art = null, side = 'message', queued = false, lastDraft = null, busy = false;

    const track = (name, props) => { if (window.VibeTelemetry) window.VibeTelemetry.track(name, props); };
    const scene = () => form.elements.scene.value;
    const tidy = (s) => s.replace(/\s+/g, ' ').trim();
    const size = (s) => Array.from(s).length;                          // characters as people count them
    const words = () => ({ to: tidy(fields.to.value), from: tidy(fields.from.value), message: tidy(fields.message.value) });
    const PHOTO_SCENES = ['birthday', 'rose', 'coffee'];               // as in the worker and gift.py
    const usesPhoto = () => PHOTO_SCENES.includes(scene()) && !!photo.data;
    const hasCover = () => scene() !== 'birthday' || usesPhoto();       // without a photo the birthday card lands message up

    // ---------------------------------------------------------------- the live card
    function picture(src) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = src;
        });
    }
    function draw() {
        if (queued || !art) return;
        queued = true;
        requestAnimationFrame(async () => {
            const s = SCENES[scene()], w = words();
            const c = {
                to: w.to || s.to, from: w.from || s.from, message: w.message || s.message,
                photo: usesPhoto() ? photo.image : null, paper: art.paper, paperLight: art.paperLight, art: art.rose
            };
            // Accented letters live in separate font files, fetched only when they're used
            await Promise.all([`60px "${s.pen}"`, '600 60px Caveat', 'italic 600 60px "Cormorant Garamond"', 'italic 700 60px "Cormorant Garamond"']
                .map((f) => document.fonts.load(f, c.to + c.from + c.message + 'Happy birthday,'))).catch(() => {});
            queued = false;
            const paint = (canvas, which) => GiftCards.draw(canvas.getContext('2d'), s.design, which, c);
            paint($('vcMessageSide'), 'message');
            if (s.light) {                                              // the scene's light on the paper, measured against its video
                const x = $('vcMessageSide').getContext('2d');
                x.save(); x.globalCompositeOperation = 'multiply'; x.fillStyle = s.light; x.fillRect(0, 0, GiftCards.W, GiftCards.H); x.restore();
            }
            if (hasCover()) paint($('vcCoverSide'), 'cover');
        });
    }
    function turn(to) {
        side = hasCover() ? to : 'message';
        card.classList.toggle('is-cover', side === 'cover');
        flip.textContent = side === 'cover' ? 'See the message side' : (usesPhoto() ? 'See the photo side' : 'See the front');
        flip.hidden = !hasCover() || !video.hidden;
    }
    function showSample(on) {
        video.hidden = !on;
        stage.classList.toggle('is-sample', on);
        sample.textContent = on ? 'Back to your card' : 'Watch a sample video';
        if (on) {
            const file = 'assets/video-card/sample-' + scene();
            video.poster = file + '.jpg';
            video.src = file + '.mp4';
            video.play().catch(() => {});                              // it has controls if the browser says no
            track('video_card_sample_played', { scene: scene() });
        } else {
            video.pause();
            video.removeAttribute('src');
            video.load();
        }
        turn(side);
    }
    function sceneChanged() {
        stage.dataset.scene = scene();
        $('vcSet').src = 'assets/video-card/scene-' + scene() + '.webp';
        $('vcPhotoRow').hidden = !PHOTO_SCENES.includes(scene());
        const s = SCENES[scene()];
        fields.to.placeholder = s.to;
        fields.from.placeholder = s.from;
        $('vcStarters').replaceChildren(...s.starters.map((text) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = text + '…';
            b.addEventListener('click', () => {
                const now = fields.message.value.trim();
                fields.message.value = now ? now + ' ' + text + ' ' : text + ' ';
                fields.message.focus();
                changed();
            });
            return b;
        }));
        if (!video.hidden) showSample(false);
        turn('message');
        draw();
    }

    // ---------------------------------------------------------------- the form
    function say(text, isError) {
        note.textContent = text || PAY_NOTE;
        note.classList.toggle('is-error', !!isError);
    }
    function changed() {
        const left = MAX_MESSAGE - size(words().message);
        count.textContent = left < 0 ? 'Too long by ' + (-left) : left === MAX_MESSAGE ? 'Up to 255 characters' : left + ' left';
        count.classList.toggle('is-over', left < 0);
        Object.values(fields).forEach((f) => f.removeAttribute('aria-invalid'));
        if (note.classList.contains('is-error')) say('');
        // So their words are still here if they come back from the payment page. Only in this tab, gone when it closes.
        try { sessionStorage.setItem(KEEP, JSON.stringify({ scene: scene(), to: fields.to.value, from: fields.from.value, message: fields.message.value })); } catch (e) { /* private mode */ }
        draw();
    }
    function problem() {
        const w = words();
        if (!w.to) return ['to', 'Add the name of the person it\'s for.'];
        if (size(w.to) > MAX_NAME) return ['to', 'Their name can be up to 40 characters.'];
        if (!w.from) return ['from', 'Add your name, so they know who it\'s from.'];
        if (size(w.from) > MAX_NAME) return ['from', 'Your name can be up to 40 characters.'];
        if (!w.message) return ['message', 'Write your message first.'];
        if (size(w.message) > MAX_MESSAGE) return ['message', 'Your message is too long by ' + (size(w.message) - MAX_MESSAGE) + '. Shorten it a little.'];
        return null;
    }

    // Any photo becomes an upright JPEG small enough to send; the original never leaves the device
    async function addPhoto(file) {
        const url = URL.createObjectURL(file);
        try {
            const img = await picture(url);
            const canvas = document.createElement('canvas');
            for (const [edge, quality] of [[1500, 0.88], [1300, 0.82], [1100, 0.76], [900, 0.7]]) {
                const k = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
                canvas.width = Math.round(img.naturalWidth * k);
                canvas.height = Math.round(img.naturalHeight * k);
                const x = canvas.getContext('2d');
                x.fillStyle = '#fff';                                   // a see-through PNG would turn black
                x.fillRect(0, 0, canvas.width, canvas.height);
                x.drawImage(img, 0, 0, canvas.width, canvas.height);
                const data = canvas.toDataURL('image/jpeg', quality);
                if (data.length < MAX_PHOTO) {
                    photo.image = await picture(data);
                    photo.data = data.slice(data.indexOf(',') + 1);
                    return true;
                }
            }
            return false;
        } catch (e) {
            return false;
        } finally {
            URL.revokeObjectURL(url);
        }
    }
    function clearPhoto() {
        photo.image = photo.data = null;
        $('vcPhoto').value = '';
        $('vcPhotoRemove').hidden = true;
        turn('message');
        draw();
    }

    async function submit(e) {
        e.preventDefault();
        if (busy) return;
        const wrong = problem();
        if (wrong) {
            fields[wrong[0]].setAttribute('aria-invalid', 'true');
            fields[wrong[0]].focus();
            say(wrong[1], true);
            return;
        }
        track('video_card_order_clicked', { scene: scene() });
        const link = form.dataset.link || '';
        if (!/^https:\/\/buy\.stripe\.com\//.test(link)) {
            say("Orders aren't open yet. Please check back soon.");
            return;
        }
        const body = JSON.stringify({ scene: scene(), ...words(), photo: usesPhoto() ? photo.data : undefined });
        busy = true;
        order.setAttribute('aria-disabled', 'true');
        say('Saving your card…');
        try {
            // The same card again (they pressed Back) reuses its draft
            if (!lastDraft || lastDraft.body !== body) {
                const res = await fetch(API + '/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
                const reply = await res.json();
                if (!res.ok) { say(reply.error || 'Something went wrong. Please try again.', true); return; }
                lastDraft = { body, id: reply.id };
            }
            const pay = new URL(link);
            pay.searchParams.set('client_reference_id', lastDraft.id);
            location.assign(pay.href);
        } catch (err) {
            say("We couldn't save your card, so nothing was charged. Check your connection and try again.", true);
        } finally {
            busy = false;
            order.removeAttribute('aria-disabled');
        }
    }

    // Stripe sends people back to video-card.html?order=done after paying
    if (new URLSearchParams(location.search).get('order') === 'done') {
        try { sessionStorage.removeItem(KEEP); } catch (e) { /* private mode */ }
        document.querySelector('.vc-head').hidden = form.hidden = $('vcHow').hidden = true;
        form.style.display = 'none';
        $('vcDone').hidden = false;
        $('vcDone').querySelector('h2').focus();
        track('video_card_paid_return');
        return;
    }

    try {
        const kept = JSON.parse(sessionStorage.getItem(KEEP) || 'null');
        if (kept) {
            if (SCENES[kept.scene]) form.elements.scene.value = kept.scene;
            ['to', 'from', 'message'].forEach((k) => { fields[k].value = kept[k] || ''; });
        }
    } catch (e) { /* nothing kept */ }

    form.addEventListener('submit', submit);
    form.addEventListener('input', (e) => { if (Object.values(fields).includes(e.target)) changed(); });
    form.elements.scene.forEach((r) => r.addEventListener('change', () => { sceneChanged(); changed(); }));
    fields.message.addEventListener('focus', () => turn('message'));
    fields.to.addEventListener('focus', () => { if (scene() !== 'birthday') turn('cover'); });
    flip.addEventListener('click', () => turn(side === 'cover' ? 'message' : 'cover'));
    sample.addEventListener('click', () => showSample(video.hidden));
    $('vcLook').addEventListener('click', () => $('vcStageCol').scrollIntoView({ block: 'start' }));
    $('vcPhotoRemove').addEventListener('click', clearPhoto);
    $('vcPhoto').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        if (!(await addPhoto(file))) {
            clearPhoto();
            say("That photo couldn't be used. Try a JPG or PNG.", true);
            return;
        }
        say('');
        $('vcPhotoRemove').hidden = false;
        if (!video.hidden) showSample(false);
        turn('cover');
        draw();
    });

    sceneChanged();
    changed();
    Promise.all(['paper', 'paper-light', 'rose-head', 'rose-stem'].map((n) => picture('assets/video-card/' + n + '.webp'))).then(([paper, paperLight, head, stem]) => {
        art = { paper, paperLight, rose: { head, stem } };
        draw();
    }).catch(() => { card.hidden = true; });                            // the form still works without a preview
}());
