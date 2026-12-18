document.addEventListener('DOMContentLoaded', function () {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isTouch = window.matchMedia('(hover: none)').matches;

    /* ================= Sound-Engine (Web Audio, keine Dateien nötig) ================= */
    const Sound = {
        ctx: null,
        master: null,
        muted: localStorage.getItem('kw-muted') === '1',

        init() {
            if (!this.ctx) {
                const AC = window.AudioContext || window.webkitAudioContext;
                if (!AC) return;
                this.ctx = new AC();
                const comp = this.ctx.createDynamicsCompressor();
                this.master = this.ctx.createGain();
                this.master.gain.value = this.muted ? 0 : 0.6;
                this.master.connect(comp);
                comp.connect(this.ctx.destination);
            }
            if (this.ctx.state === 'suspended') this.ctx.resume();
        },

        ready() {
            return this.ctx && this.ctx.state === 'running' && !this.muted;
        },

        setMuted(value) {
            this.muted = value;
            localStorage.setItem('kw-muted', value ? '1' : '0');
            if (this.master) this.master.gain.setTargetAtTime(value ? 0 : 0.6, this.ctx.currentTime, 0.05);
        },

        tone({ freq = 440, to = null, dur = 0.2, type = 'sine', vol = 0.2, delay = 0, attack = 0.005 }) {
            if (!this.ready()) return;
            const t = this.ctx.currentTime + delay;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, t);
            if (to) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
            gain.gain.setValueAtTime(0.0001, t);
            gain.gain.exponentialRampToValueAtTime(vol, t + attack);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
            osc.connect(gain);
            gain.connect(this.master);
            osc.start(t);
            osc.stop(t + dur + 0.05);
        },

        noise({ dur = 0.5, vol = 0.2, from = 400, to = 4000, q = 1, delay = 0, type = 'bandpass' }) {
            if (!this.ready()) return;
            const t = this.ctx.currentTime + delay;
            const len = Math.floor(this.ctx.sampleRate * dur);
            const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
            const src = this.ctx.createBufferSource();
            src.buffer = buffer;
            const filter = this.ctx.createBiquadFilter();
            filter.type = type;
            filter.Q.value = q;
            filter.frequency.setValueAtTime(from, t);
            filter.frequency.exponentialRampToValueAtTime(to, t + dur);
            const gain = this.ctx.createGain();
            gain.gain.setValueAtTime(0.0001, t);
            gain.gain.exponentialRampToValueAtTime(vol, t + dur * 0.4);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
            src.connect(filter);
            filter.connect(gain);
            gain.connect(this.master);
            src.start(t);
        },

        // Kartenflip: Aufziehen + Whoosh
        whoosh() {
            this.tone({ freq: 180, to: 900, dur: 0.9, type: 'sawtooth', vol: 0.05, attack: 0.3 });
            this.noise({ dur: 1.0, vol: 0.35, from: 300, to: 5000, q: 0.8 });
        },

        // Aufschlag: tiefer Bass-Hit
        impact() {
            this.tone({ freq: 140, to: 35, dur: 0.6, type: 'sine', vol: 0.7 });
            this.tone({ freq: 70, to: 30, dur: 0.8, type: 'triangle', vol: 0.4 });
            this.noise({ dur: 0.35, vol: 0.4, from: 2500, to: 200, type: 'lowpass', q: 0.5 });
        },

        // Funkeln nach dem Aufschlag
        chime() {
            [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
                this.tone({ freq: f, dur: 0.9, type: 'triangle', vol: 0.12, delay: 0.08 + i * 0.07 });
                this.tone({ freq: f * 2, dur: 0.5, type: 'sine', vol: 0.03, delay: 0.08 + i * 0.07 });
            });
        },

        tick() {
            this.tone({ freq: 1400, to: 900, dur: 0.06, type: 'triangle', vol: 0.06 });
        },

        blip() {
            this.tone({ freq: 660, to: 990, dur: 0.08, type: 'sine', vol: 0.05 });
        },

        pop() {
            this.tone({ freq: 400, to: 1200, dur: 0.12, type: 'sine', vol: 0.12 });
        }
    };

    const soundToggle = document.getElementById('sound-toggle');

    function renderSoundToggle() {
        soundToggle.classList.toggle('muted', Sound.muted);
        soundToggle.innerHTML = Sound.muted
            ? '<i class="fas fa-volume-xmark"></i>'
            : '<i class="fas fa-volume-high"></i>';
    }

    renderSoundToggle();
    soundToggle.addEventListener('click', () => {
        Sound.init();
        Sound.setMuted(!Sound.muted);
        renderSoundToggle();
        Sound.pop();
    });

    // Browser erlauben Audio erst nach einer Interaktion
    ['pointerdown', 'keydown'].forEach(evt =>
        window.addEventListener(evt, () => Sound.init(), { once: true, capture: true })
    );

    /* ================= Partikel: Hintergrund + Effekte ================= */
    const bgCanvas = document.getElementById('bg-canvas');
    const fxCanvas = document.getElementById('fx-canvas');
    const bg = bgCanvas.getContext('2d');
    const fx = fxCanvas.getContext('2d');
    let W = 0, H = 0, DPR = 1;
    const stars = [];
    const sparks = [];
    const rings = [];
    const COLORS = ['#3b82f6', '#2563eb', '#7e22ce', '#a855f7', '#ec4899', '#ffffff'];

    function resizeCanvases() {
        DPR = Math.min(window.devicePixelRatio || 1, 2);
        W = window.innerWidth;
        H = window.innerHeight;
        [bgCanvas, fxCanvas].forEach(c => {
            c.width = W * DPR;
            c.height = H * DPR;
        });
        bg.setTransform(DPR, 0, 0, DPR, 0, 0);
        fx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }

    resizeCanvases();
    window.addEventListener('resize', resizeCanvases);

    const starCount = Math.min(90, Math.floor((W * H) / 16000));
    for (let i = 0; i < starCount; i++) {
        stars.push({
            x: Math.random() * W,
            y: Math.random() * H,
            vx: (Math.random() - 0.5) * 0.25,
            vy: (Math.random() - 0.5) * 0.25,
            r: Math.random() * 1.6 + 0.4,
            c: COLORS[Math.floor(Math.random() * 5)]
        });
    }

    let mouseX = -9999, mouseY = -9999;
    window.addEventListener('pointermove', (e) => {
        mouseX = e.clientX;
        mouseY = e.clientY;
    });

    function burst(x, y, count = 120, power = 12) {
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = Math.random() * power + 2;
            sparks.push({
                x, y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 2,
                life: 1,
                decay: Math.random() * 0.015 + 0.01,
                size: Math.random() * 3 + 1,
                c: COLORS[Math.floor(Math.random() * COLORS.length)]
            });
        }
    }

    function shockwave(x, y, max = 600, width = 6) {
        rings.push({ x, y, r: 10, max, width, life: 1 });
    }

    function frame() {
        // Sternennetz im Hintergrund
        bg.clearRect(0, 0, W, H);
        for (const s of stars) {
            s.x += s.vx;
            s.y += s.vy;
            if (s.x < 0) s.x = W; if (s.x > W) s.x = 0;
            if (s.y < 0) s.y = H; if (s.y > H) s.y = 0;

            const dx = s.x - mouseX, dy = s.y - mouseY;
            const d = Math.hypot(dx, dy);
            if (d < 120 && d > 0) {
                s.x += (dx / d) * 1.2;
                s.y += (dy / d) * 1.2;
            }

            bg.beginPath();
            bg.arc(s.x, s.y, s.r, 0, Math.PI * 2);
            bg.fillStyle = s.c;
            bg.globalAlpha = 0.7;
            bg.fill();
        }
        bg.lineWidth = 0.6;
        for (let i = 0; i < stars.length; i++) {
            for (let j = i + 1; j < stars.length; j++) {
                const a = stars[i], b = stars[j];
                const d = Math.hypot(a.x - b.x, a.y - b.y);
                if (d < 110) {
                    bg.globalAlpha = (1 - d / 110) * 0.25;
                    bg.strokeStyle = '#3b82f6';
                    bg.beginPath();
                    bg.moveTo(a.x, a.y);
                    bg.lineTo(b.x, b.y);
                    bg.stroke();
                }
            }
        }
        bg.globalAlpha = 1;

        // Funken und Schockwellen
        fx.clearRect(0, 0, W, H);
        fx.globalCompositeOperation = 'lighter';
        for (let i = rings.length - 1; i >= 0; i--) {
            const r = rings[i];
            r.r += (r.max - r.r) * 0.08;
            r.life -= 0.025;
            if (r.life <= 0) { rings.splice(i, 1); continue; }
            fx.beginPath();
            fx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
            fx.strokeStyle = `rgba(120, 160, 255, ${r.life})`;
            fx.lineWidth = r.width * r.life;
            fx.stroke();
        }
        for (let i = sparks.length - 1; i >= 0; i--) {
            const p = sparks[i];
            p.vx *= 0.96;
            p.vy = p.vy * 0.96 + 0.15;
            p.x += p.vx;
            p.y += p.vy;
            p.life -= p.decay;
            if (p.life <= 0) { sparks.splice(i, 1); continue; }
            fx.globalAlpha = p.life;
            fx.fillStyle = p.c;
            fx.beginPath();
            fx.arc(p.x, p.y, p.size * p.life + 0.3, 0, Math.PI * 2);
            fx.fill();
        }
        fx.globalAlpha = 1;
        fx.globalCompositeOperation = 'source-over';

        requestAnimationFrame(frame);
    }

    requestAnimationFrame(frame);

    /* ================= Text-Scramble ================= */
    function scramble(el, finalText, duration = 900) {
        const chars = '!<>-_\\/[]{}=+*^?#ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        const start = performance.now();
        function step(now) {
            const progress = Math.min((now - start) / duration, 1);
            const revealed = Math.floor(progress * finalText.length);
            let out = finalText.slice(0, revealed);
            for (let i = revealed; i < finalText.length; i++) {
                out += chars[Math.floor(Math.random() * chars.length)];
            }
            el.textContent = out;
            if (progress < 1) {
                requestAnimationFrame(step);
            } else {
                el.textContent = finalText;
            }
        }
        requestAnimationFrame(step);
    }

    /* ================= Opening-Intro ================= */
    const intro = document.getElementById('intro');
    const profileCard = document.getElementById('profile-card');
    const cardInner = profileCard.querySelector('.profile-card-inner');
    const backName = document.getElementById('card-back-name');
    const frontName = document.getElementById('card-front-name');

    function cardCenter() {
        const rect = profileCard.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }

    function startCardEntrance() {
        document.body.classList.remove('intro-active');
        document.body.classList.add('intro-done');

        if (reducedMotion) {
            profileCard.classList.add('card-ready');
            return;
        }

        cardInner.addEventListener('animationend', function onLand(e) {
            if (e.animationName !== 'card-spin-in') return;
            cardInner.removeEventListener('animationend', onLand);
            const c = cardCenter();
            shockwave(c.x, c.y, 380, 4);
            burst(c.x, c.y, 50, 7);
            Sound.tick();
            scramble(backName, 'Kugelwasser', 700);
            profileCard.classList.add('card-ready');
        });
    }

    let introFinished = false;
    let introTimer = null;

    function finishIntro(skipped = false) {
        if (introFinished) return;
        introFinished = true;
        clearTimeout(introTimer);
        intro.classList.add('intro-out');
        setTimeout(startCardEntrance, skipped ? 60 : 250);
        setTimeout(() => intro.remove(), 900);
    }

    intro.addEventListener('click', () => finishIntro(true));
    window.addEventListener('keydown', (e) => {
        if (!introFinished && ['Escape', 'Enter', ' '].includes(e.key)) {
            e.preventDefault();
            finishIntro(true);
        }
    });

    /* ================= 3D-Tilt + Glanz ================= */
    if (!isTouch && !reducedMotion) {
        profileCard.addEventListener('pointermove', (e) => {
            const rect = profileCard.getBoundingClientRect();
            const px = (e.clientX - rect.left) / rect.width;
            const py = (e.clientY - rect.top) / rect.height;
            profileCard.style.setProperty('--ry', `${(px - 0.5) * 22}deg`);
            profileCard.style.setProperty('--rx', `${(0.5 - py) * 22}deg`);
            profileCard.style.setProperty('--gx', `${px * 100}%`);
            profileCard.style.setProperty('--gy', `${py * 100}%`);
            profileCard.classList.add('tilting');
        });

        profileCard.addEventListener('pointerleave', () => {
            profileCard.style.setProperty('--rx', '0deg');
            profileCard.style.setProperty('--ry', '0deg');
            profileCard.classList.remove('tilting');
        });
    }

    /* ================= Der große Flip ================= */
    let flipStarted = false;

    function landCard() {
        const c = cardCenter();
        profileCard.classList.add('flipped');
        Sound.impact();
        Sound.chime();
        shockwave(c.x, c.y, Math.max(W, H) * 0.9, 10);
        setTimeout(() => shockwave(c.x, c.y, 500, 4), 120);
        burst(c.x, c.y, 220, 16);

        const heroContainer = document.querySelector('.hero .container');
        heroContainer.classList.remove('shake');
        void heroContainer.offsetWidth;
        heroContainer.classList.add('shake');

        scramble(frontName, 'Kugelwasser', 900);
        document.body.classList.remove('card-locked');
        document.body.classList.add('page-unlocked');
    }

    function flipProfileCard() {
        if (flipStarted || !profileCard.classList.contains('card-ready')) return;
        flipStarted = true;
        Sound.init();

        profileCard.setAttribute('aria-pressed', 'true');
        profileCard.removeAttribute('role');
        profileCard.removeAttribute('tabindex');

        if (reducedMotion) {
            profileCard.classList.add('flipped');
            document.body.classList.remove('card-locked');
            document.body.classList.add('page-unlocked');
            return;
        }

        // Kurzer Moment, damit der AudioContext sicher läuft
        setTimeout(() => Sound.whoosh(), 20);
        profileCard.classList.add('flipping');
        setTimeout(landCard, 1050);
    }

    profileCard.addEventListener('click', flipProfileCard);
    profileCard.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            flipProfileCard();
        }
    });

    // Direktlink (z. B. #projects): Intro und Flip überspringen
    function revealInstantly() {
        introFinished = true;
        flipStarted = true;
        intro.remove();
        document.body.classList.remove('intro-active', 'card-locked');
        document.body.classList.add('intro-done', 'page-unlocked', 'instant');
        profileCard.classList.add('card-ready', 'flipped');
        profileCard.removeAttribute('role');
        profileCard.removeAttribute('tabindex');
    }

    let deepTarget = null;
    try {
        deepTarget = location.hash && location.hash !== '#home' ? document.querySelector(location.hash) : null;
    } catch (_) {
        deepTarget = null;
    }

    if (deepTarget) {
        revealInstantly();
        requestAnimationFrame(() => deepTarget.scrollIntoView({ block: 'start' }));
    } else if (reducedMotion) {
        finishIntro(true);
    } else {
        introTimer = setTimeout(() => finishIntro(false), 1900);
    }

    /* ================= UI-Sounds ================= */
    let lastBlip = 0;
    document.querySelectorAll('.btn, .nav-links a, .project-card, .language-card, .social-links a, .card-links a, .card-points li')
        .forEach(el => {
            el.addEventListener('pointerenter', () => {
                const now = performance.now();
                if (now - lastBlip < 60) return;
                lastBlip = now;
                Sound.blip();
            });
        });

    document.querySelectorAll('a, .btn').forEach(el => {
        el.addEventListener('click', () => Sound.pop());
    });

    // Klick-Funken überall auf der Seite (nach dem Öffnen)
    window.addEventListener('pointerdown', (e) => {
        if (!document.body.classList.contains('page-unlocked') || reducedMotion) return;
        burst(e.clientX, e.clientY, 18, 5);
    });

    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', function (e) {
            e.preventDefault();
            const target = document.querySelector(this.getAttribute('href'));
            if (target) {
                target.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start'
                });
            }
        });
    });

    const mobileMenuBtn = document.querySelector('.mobile-menu-btn');
    const navLinks = document.querySelector('.nav-links');
    
    mobileMenuBtn.addEventListener('click', () => {
        navLinks.classList.toggle('active');
        mobileMenuBtn.setAttribute('aria-expanded', navLinks.classList.contains('active'));
        mobileMenuBtn.innerHTML = navLinks.classList.contains('active') 
            ? '<i class="fas fa-times"></i>' 
            : '<i class="fas fa-bars"></i>';
    });

    document.querySelectorAll('.nav-links a').forEach(link => {
        link.addEventListener('click', () => {
            navLinks.classList.remove('active');
            mobileMenuBtn.innerHTML = '<i class="fas fa-bars"></i>';
        });
    });

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('visible');
            }
        });
    }, { threshold: 0.1 });

    document.querySelectorAll('.animate-on-scroll').forEach(element => {
        observer.observe(element);
    });

    const DISCORD_USER_ID = '832589436977807420';
    const statusDot = document.getElementById('discord-status-dot');
    const statusText = document.getElementById('discord-status-text');
    const nameEl = document.getElementById('discord-name');
    const activityEl = document.getElementById('discord-activity');
    const metaEl = document.getElementById('discord-meta');
    const avatarEl = document.getElementById('discord-avatar');

    function setStatusVisual(state) {
        const colorMap = {
            online: '#43b581',
            idle: '#faa61a',
            dnd: '#f04747',
            offline: '#747f8d'
        };

        const labelMap = {
            online: 'Online',
            idle: 'Abwesend',
            dnd: 'Bitte nicht stören',
            offline: 'Offline'
        };

        statusDot.style.background = colorMap[state] || colorMap.offline;
        statusText.textContent = labelMap[state] || 'Offline';
    }

    const ACTIVITY_VERBS = {
        0: 'Spielt',
        1: 'Streamt',
        2: 'Hört',
        3: 'Schaut',
        5: 'Tritt an in'
    };

    function createActivityText(data) {
        const activities = data.activities || [];
        const custom = activities.find(activity => activity.type === 4);
        const customText = custom ? [custom.emoji?.name, custom.state].filter(Boolean).join(' ') : '';

        if (data.listening_to_spotify && data.spotify) {
            const track = data.spotify;
            return {
                text: `Hört Spotify: ${track.song} – ${track.artist}`,
                meta: track.album || customText
            };
        }

        const activeActivity = activities.find(activity => activity.type !== 4);

        if (!activeActivity) {
            return {
                text: customText || (data.discord_status === 'offline'
                    ? 'Gerade nicht auf Discord.'
                    : 'Keine aktive Activity.'),
                meta: ''
            };
        }

        const isCoding = /visual studio|code|intellij|android studio|webstorm|neovim|vim|cursor|zed/i.test(activeActivity.name || '');
        const verb = isCoding ? 'Programmiert in' : (ACTIVITY_VERBS[activeActivity.type] || 'Aktiv in');
        const details = [activeActivity.details, activeActivity.state].filter(Boolean).join(' • ');

        return {
            text: `${verb} ${activeActivity.name || 'Discord'}`,
            meta: details || activeActivity.assets?.large_text || customText
        };
    }

    function getAvatarUrl(user) {
        if (!user.avatar) {
            // Neues Username-System: Standard-Avatar wird aus der ID berechnet
            const index = user.discriminator && user.discriminator !== '0'
                ? Number(user.discriminator) % 5
                : Number((BigInt(user.id) >> 22n) % 6n);
            return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
        }
        const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
        return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=256`;
    }

    function showPresenceError(text, meta) {
        setStatusVisual('offline');
        nameEl.textContent = 'Kugelwasser';
        activityEl.textContent = text;
        metaEl.textContent = meta;
        metaEl.classList.toggle('visible', Boolean(meta));
    }

    let presenceTimer = null;

    async function loadDiscordPresence() {
        try {
            const response = await fetch(`https://api.lanyard.rest/v1/users/${DISCORD_USER_ID}`, { cache: 'no-store' });
            const data = await response.json();

            if (!data.success || !data.data) {
                const code = data.error?.code;
                if (code === 'user_not_monitored') {
                    // Account ist nicht auf dem Lanyard-Server: Abfragen bringt nichts
                    clearInterval(presenceTimer);
                    showPresenceError('Discord-Status ist gerade nicht verfügbar.', '');
                    console.warn('Lanyard: User wird nicht überwacht. Tritt discord.gg/lanyard bei.');
                    return;
                }
                throw new Error(data.error?.message || 'Keine Discord-Daten verfügbar');
            }

            const userData = data.data;
            const user = userData.discord_user;

            avatarEl.src = getAvatarUrl(user);
            nameEl.textContent = user.global_name || user.display_name || user.username || 'Kugelwasser';
            setStatusVisual(userData.discord_status || 'offline');

            const activity = createActivityText(userData);
            activityEl.textContent = activity.text;
            metaEl.textContent = activity.meta;
            metaEl.classList.toggle('visible', Boolean(activity.meta));
        } catch (error) {
            console.error('Discord status fetch failed:', error);
            showPresenceError('Discord-Status konnte nicht geladen werden.', 'Bitte später erneut versuchen');
        }
    }

    loadDiscordPresence();
    presenceTimer = setInterval(loadDiscordPresence, 15000);

    /* ================= Scroll: Header, Fortschritt, Nach-oben ================= */
    const header = document.querySelector('header');
    const progressBar = document.getElementById('scroll-progress');
    const toTop = document.getElementById('to-top');

    function onScroll() {
        const y = window.scrollY;
        header.style.backgroundColor = y > 100 ? 'rgba(15, 23, 42, 0.98)' : 'rgba(15, 23, 42, 0.95)';
        header.style.boxShadow = y > 100 ? '0 4px 20px rgba(0, 0, 0, 0.2)' : '0 4px 20px rgba(0, 0, 0, 0.1)';

        const max = document.documentElement.scrollHeight - window.innerHeight;
        progressBar.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
        toTop.classList.toggle('visible', y > window.innerHeight * 0.8);
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    toTop.addEventListener('click', () => {
        Sound.pop();
        window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    });

    /* ================= Aktiver Menüpunkt ================= */
    const navMap = new Map();
    document.querySelectorAll('.nav-links a[href^="#"]').forEach(link => {
        const section = document.querySelector(link.getAttribute('href'));
        if (section) navMap.set(section, link);
    });

    const spy = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            navMap.forEach(link => link.classList.remove('active'));
            navMap.get(entry.target)?.classList.add('active');
        });
    }, { rootMargin: '-45% 0px -50% 0px' });

    navMap.forEach((_, section) => spy.observe(section));

    /* ================= Wechselnder Untertitel ================= */
    const typer = document.getElementById('typer');
    const roles = ['Developer', 'Web-Entwickler', 'App-Entwickler', 'FiveM-Scripter', 'Video-Editor', 'Beatmaker'];
    let roleIndex = 0;

    function typeRole() {
        if (reducedMotion) return;
        const current = typer.textContent;
        const next = roles[(roleIndex + 1) % roles.length];
        let i = current.length;

        const erase = setInterval(() => {
            typer.textContent = current.slice(0, --i);
            if (i <= 0) {
                clearInterval(erase);
                let j = 0;
                const type = setInterval(() => {
                    typer.textContent = next.slice(0, ++j);
                    if (j >= next.length) {
                        clearInterval(type);
                        roleIndex = (roleIndex + 1) % roles.length;
                        setTimeout(typeRole, 2200);
                    }
                }, 70);
            }
        }, 40);
    }

    // Startet, sobald die Karte aufgedeckt ist
    const typerStart = setInterval(() => {
        if (profileCard.classList.contains('flipped')) {
            clearInterval(typerStart);
            setTimeout(typeRole, 2500);
        }
    }, 300);

    /* ================= Toast + Discord-ID kopieren ================= */
    const toast = document.getElementById('toast');
    let toastTimer = null;

    function showToast(message) {
        toast.textContent = message;
        toast.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove('show'), 2200);
    }

    const copyBtn = document.getElementById('copy-discord-id');
    copyBtn.addEventListener('click', async () => {
        const id = copyBtn.dataset.id;
        try {
            await navigator.clipboard.writeText(id);
        } catch (_) {
            const tmp = document.createElement('textarea');
            tmp.value = id;
            document.body.appendChild(tmp);
            tmp.select();
            document.execCommand('copy');
            tmp.remove();
        }
        Sound.chime();
        showToast('Discord-ID kopiert!');
        copyBtn.classList.add('copied');
        copyBtn.innerHTML = '<i class="fas fa-check"></i> Kopiert';
        setTimeout(() => {
            copyBtn.classList.remove('copied');
            copyBtn.innerHTML = '<i class="fas fa-copy"></i> Discord-ID kopieren';
        }, 2000);
    });

    document.getElementById('year').textContent = new Date().getFullYear();

    /* ================= Easter Egg: Konami-Code oder 5x aufs Logo ================= */
    const konami = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'];
    let konamiPos = 0;
    let partyActive = false;

    function party() {
        if (partyActive) return;
        partyActive = true;
        document.body.classList.add('party');
        Sound.chime();
        setTimeout(() => Sound.chime(), 350);
        showToast('🎉 Easter Egg gefunden!');

        let rounds = 0;
        const fireworks = setInterval(() => {
            const x = Math.random() * W;
            const y = Math.random() * H * 0.6 + H * 0.1;
            burst(x, y, 80, 10);
            shockwave(x, y, 200, 3);
            Sound.tick();
            if (++rounds >= 12) {
                clearInterval(fireworks);
                document.body.classList.remove('party');
                partyActive = false;
            }
        }, 350);
    }

    window.addEventListener('keydown', (e) => {
        const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
        konamiPos = key === konami[konamiPos] ? konamiPos + 1 : (key === konami[0] ? 1 : 0);
        if (konamiPos === konami.length) {
            konamiPos = 0;
            party();
        }
    });

    let logoClicks = 0;
    let logoTimer = null;
    document.querySelector('.logo-container').addEventListener('click', () => {
        logoClicks++;
        Sound.blip();
        clearTimeout(logoTimer);
        logoTimer = setTimeout(() => { logoClicks = 0; }, 1500);
        if (logoClicks >= 5) {
            logoClicks = 0;
            party();
        }
    });
});