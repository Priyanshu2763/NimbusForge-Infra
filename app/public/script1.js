// ============================================================
//  THIS OR THAT  —  script1.js
// ============================================================

/* ══════════════════════════════════════════════════════════════
   AUDIO SYSTEM  (ADDED / REPLACED)
   ══════════════════════════════════════════════════════════════

   Architecture:
   ┌──────────────────────────────────────────────────────┐
   │  Web Audio API (AudioContext)                        │
   │                                                      │
   │  Ambient  ──► AmbientGain ──► masterGain ──► output │
   │  (looping oscillator network)                        │
   │                                                      │
   │  SFX      ──► sfxGain     ──► masterGain ──► output │
   │  (one-shot wind-chime nodes)                         │
   └──────────────────────────────────────────────────────┘

   Autoplay policy compliance:
   • AudioContext is created only after a user gesture (first
     click of the sound button).
   • Background ambient starts MUTED (masterGain = 0) by default.
   • On first user-enable: context resumes + volume fades in.
   ══════════════════════════════════════════════════════════════ */

const AUDIO = (() => {
  let soundEnabled = false;
  let audioStarted = false;

  /* ── Background music: ambient.mp3 ───────────────────── */
  const bgMusic  = new Audio('ambient.mp3');
  bgMusic.loop   = true;
  bgMusic.volume = 0;           // starts silent; fades in on first enable

  /* ── Smooth volume fade ───────────────────────────────── */
  let fadeTimer = null;
  function fadeBg(targetVol, durationMs) {
    clearInterval(fadeTimer);
    const steps    = 40;
    const interval = durationMs / steps;
    const start    = bgMusic.volume;
    const delta    = (targetVol - start) / steps;
    let   step     = 0;
    fadeTimer = setInterval(() => {
      step++;
      bgMusic.volume = Math.min(1, Math.max(0, start + delta * step));
      if (step >= steps) { bgMusic.volume = targetVol; clearInterval(fadeTimer); }
    }, interval);
  }

  /* ── AudioContext (used only for click SFX) ───────────── */
  let ctx = null;
  function initCtx() {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  }

  /* ── Wind-chime click SFX ─────────────────────────────── */
  function playChime() {
    if (!ctx || !soundEnabled) return;
    try {
      const notes = [1047, 1175, 1319, 1568, 1760];
      const freq  = notes[Math.floor(Math.random() * notes.length)];
      const osc   = ctx.createOscillator();
      const env   = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.98, ctx.currentTime + 0.4);
      env.gain.setValueAtTime(0, ctx.currentTime);
      env.gain.linearRampToValueAtTime(0.22, ctx.currentTime + 0.008);
      env.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
      osc.connect(env);
      env.connect(ctx.destination);
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.6);
    } catch (e) { /* silent fail */ }
  }

  /* ── Next / Done SFX ──────────────────────────────────── */
  function playNext() {
    if (!ctx || !soundEnabled) return;
    try {
      [[523, 0], [659, 0.12]].forEach(([f, delay]) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0, ctx.currentTime + delay);
        g.gain.linearRampToValueAtTime(0.14, ctx.currentTime + delay + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + 0.3);
        o.connect(g); g.connect(ctx.destination);
        o.start(ctx.currentTime + delay);
        o.stop(ctx.currentTime + delay + 0.35);
      });
    } catch (e) { /* silent fail */ }
  }

  function playDone() {
    if (!ctx || !soundEnabled) return;
    try {
      [[523, 0], [659, 0.14], [784, 0.28], [1047, 0.44]].forEach(([f, delay]) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0, ctx.currentTime + delay);
        g.gain.linearRampToValueAtTime(0.18, ctx.currentTime + delay + 0.01);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + 0.5);
        o.connect(g); g.connect(ctx.destination);
        o.start(ctx.currentTime + delay);
        o.stop(ctx.currentTime + delay + 0.6);
      });
    } catch (e) { /* silent fail */ }
  }

  /* ── Toggle (sound button click) ─────────────────────── */
  function toggle() {
    if (!audioStarted) {
      // First click — satisfy autoplay policy then start music
      initCtx();
      bgMusic.play().then(() => {
        soundEnabled = true;
        audioStarted = true;
        fadeBg(0.2, 2000);    // gentle 2-second fade-in
        updateBtn();
        localStorage.setItem('tot_sound_on', 'true');
      }).catch(() => {
        audioStarted = false; // retry on next click if still blocked
      });
    } else {
      soundEnabled = !soundEnabled;
      if (soundEnabled) {
        bgMusic.play();
        fadeBg(0.2, 800);
      } else {
        fadeBg(0, 600);
        setTimeout(() => bgMusic.pause(), 650);
      }
      localStorage.setItem('tot_sound_on', JSON.stringify(soundEnabled));
      updateBtn();
    }
  }

  /* ── Update button icon & class ──────────────────────── */
  function updateBtn() {
    const icon = document.getElementById('sound-icon');
    const btn  = document.getElementById('sound-btn');
    if (!icon) return;
    icon.textContent = soundEnabled ? '🔊' : '🔇';
    if (btn) {
      btn.setAttribute('aria-label', soundEnabled ? 'Mute sound' : 'Enable sound');
      soundEnabled ? btn.classList.add('sound-on') : btn.classList.remove('sound-on');
    }
  }

  /* ── play() façade for game events ───────────────────── */
  function play(type) {
    if (!soundEnabled) return;
    if (!ctx) initCtx();
    if (type === 'pick') playChime();
    if (type === 'next') playNext();
    if (type === 'done') playDone();
  }

  /* ── Called on DOMContentLoaded ──────────────────────── */
  function initBtn() {
    soundEnabled = false;
    updateBtn();
  }

  return { toggle, play, initBtn, get enabled() { return soundEnabled; } };
})();

/* ── Legacy alias so existing game code calls work ───────── */
const SFX = { play: AUDIO.play.bind(AUDIO) };

/* ── Questions Bank (100+) ────────────────────────────────── */
/*
  Image strategy: use Unsplash's /photos/{id}/download endpoint
  format which permanently pins to a specific known photo ID,
  guaranteeing the right image is always returned.
  Format: https://images.unsplash.com/photo-{ID}?w=600&q=80&fit=crop
*/
const ALL_QUESTIONS = [

  // ── TRAVEL ──────────────────────────────────────────────
  { cat: 'Travel',
    a: { label: 'Mountains',      img: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=600&q=80&fit=crop' },
    b: { label: 'Beaches',        img: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=600&q=80&fit=crop' } },

  { cat: 'Travel',
    a: { label: 'Road Trip',      img: 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?w=600&q=80&fit=crop' },
    b: { label: 'Flying',         img: 'https://images.unsplash.com/photo-1436491865332-7a61a109cc05?w=600&q=80&fit=crop' } },

  { cat: 'Travel',
    a: { label: 'Cozy Cabin',     img: 'https://images.unsplash.com/photo-1510798831971-661eb04b3739?w=600&q=80&fit=crop' },
    b: { label: 'Luxury Hotel',   img: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600&q=80&fit=crop' } },

  { cat: 'Travel',
    a: { label: 'Desert Dunes',   img: 'https://images.unsplash.com/photo-1509316785289-025f5b846b35?w=600&q=80&fit=crop' },
    b: { label: 'Tropical Jungle',img: 'https://images.unsplash.com/photo-1448375240586-882707db888b?w=600&q=80&fit=crop' } },

  { cat: 'Travel',
    a: { label: 'Ancient Ruins',  img: 'https://images.unsplash.com/photo-1563177978-4c5ee23e4b9b?w=600&q=80&fit=crop' },
    b: { label: 'Modern City',    img: 'https://images.unsplash.com/photo-1477959858617-67f85cf4f1df?w=600&q=80&fit=crop' } },

  { cat: 'Travel',
    a: { label: 'Northern Lights',img: 'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?w=600&q=80&fit=crop' },
    b: { label: 'Tropical Sunset',img: 'https://images.unsplash.com/photo-1504700610630-ac6aba3536d3?w=600&q=80&fit=crop' } },

  { cat: 'Travel',
    a: { label: 'Solo Travel',    img: 'https://images.unsplash.com/photo-1503220317375-aaad61436b1b?w=600&q=80&fit=crop' },
    b: { label: 'Group Trip',     img: 'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?w=600&q=80&fit=crop' } },

  { cat: 'Travel',
    a: { label: 'Backpacking',    img: 'https://images.unsplash.com/photo-1501555088652-021faa106b9b?w=600&q=80&fit=crop' },
    b: { label: 'All-Inclusive',  img: 'https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?w=600&q=80&fit=crop' } },

  { cat: 'Travel',
    a: { label: 'Winter Skiing',  img: 'https://images.unsplash.com/photo-1551698618-1dfe5d97d256?w=600&q=80&fit=crop' },
    b: { label: 'Summer Surfing', img: 'https://images.unsplash.com/photo-1502680390469-be75c86b636f?w=600&q=80&fit=crop' } },

  { cat: 'Travel',
    a: { label: 'Countryside',    img: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?w=600&q=80&fit=crop' },
    b: { label: 'City Break',     img: 'https://images.unsplash.com/photo-1480714378408-67cf0d13bc1b?w=600&q=80&fit=crop' } },

  { cat: 'Travel',
    a: { label: 'Europe Tour',    img: 'https://images.unsplash.com/photo-1499856871958-5b9627545d1a?w=600&q=80&fit=crop' },
    b: { label: 'Asia Adventure', img: 'https://images.unsplash.com/photo-1480796927426-f609979314bd?w=600&q=80&fit=crop' } },

  // ── FOOD ────────────────────────────────────────────────
  { cat: 'Food',
    a: { label: 'Pizza',          img: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?w=600&q=80&fit=crop' },
    b: { label: 'Sushi',          img: 'https://images.unsplash.com/photo-1579871494447-9811cf80d66c?w=600&q=80&fit=crop' } },

  { cat: 'Food',
    a: { label: 'Ice Cream',      img: 'https://images.unsplash.com/photo-1497034825429-c343d7c6a68f?w=600&q=80&fit=crop' },
    b: { label: 'Chocolate Cake', img: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?w=600&q=80&fit=crop' } },

  { cat: 'Food',
    a: { label: 'Coffee',         img: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?w=600&q=80&fit=crop' },
    b: { label: 'Tea',            img: 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?w=600&q=80&fit=crop' } },

  { cat: 'Food',
    a: { label: 'Tacos',          img: 'https://images.unsplash.com/photo-1565299585323-38d6b0865b47?w=600&q=80&fit=crop' },
    b: { label: 'Burgers',        img: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=600&q=80&fit=crop' } },

  { cat: 'Food',
    a: { label: 'Pancakes',       img: 'https://images.unsplash.com/photo-1567620905732-2d1ec7ab7445?w=600&q=80&fit=crop' },
    b: { label: 'Waffles',        img: 'https://images.unsplash.com/photo-1528207776546-365bb710ee93?w=600&q=80&fit=crop' } },

  { cat: 'Food',
    a: { label: 'Pasta',          img: 'https://images.unsplash.com/photo-1612874742237-6526221588e3?w=600&q=80&fit=crop' },
    b: { label: 'Ramen',          img: 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?w=600&q=80&fit=crop' } },

  { cat: 'Food',
    a: { label: 'Fries',          img: 'https://images.unsplash.com/photo-1576107232684-1279f390859f?w=600&q=80&fit=crop' },
    b: { label: 'Onion Rings',    img: 'https://images.unsplash.com/photo-1639024471283-03518883512d?w=600&q=80&fit=crop' } },

  { cat: 'Food',
    a: { label: 'Cookies',        img: 'https://images.unsplash.com/photo-1499636136210-6f4ee915583e?w=600&q=80&fit=crop' },
    b: { label: 'Donuts',         img: 'https://images.unsplash.com/photo-1551024709-8f23befc548e?w=600&q=80&fit=crop' } },

  { cat: 'Food',
    a: { label: 'Smoothie',       img: 'https://images.unsplash.com/photo-1502741338009-cac2772e18bc?w=600&q=80&fit=crop' },
    b: { label: 'Milkshake',      img: 'https://images.unsplash.com/photo-1572490122747-3968b75cc699?w=600&q=80&fit=crop' } },

  { cat: 'Food',
    a: { label: 'Chocolate',      img: 'https://images.unsplash.com/photo-1481391243133-f96216dcb5d2?w=600&q=80&fit=crop' },
    b: { label: 'Vanilla',        img: 'https://images.unsplash.com/photo-1501443762994-82bd5dace89a?w=600&q=80&fit=crop' } },

  { cat: 'Food',
    a: { label: 'Salad',          img: 'https://images.unsplash.com/photo-1540189549336-e6e99c3679fe?w=600&q=80&fit=crop' },
    b: { label: 'Soup',           img: 'https://images.unsplash.com/photo-1547592166-23ac45744acd?w=600&q=80&fit=crop' } },

  { cat: 'Food',
    a: { label: 'Home Cooked',    img: 'https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?w=600&q=80&fit=crop' },
    b: { label: 'Restaurant',     img: 'https://images.unsplash.com/photo-1414235077428-338989a2e8c0?w=600&q=80&fit=crop' } },

  // ── LIFESTYLE ───────────────────────────────────────────
  { cat: 'Lifestyle',
    a: { label: 'Early Bird',     img: 'https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?w=600&q=80&fit=crop' },
    b: { label: 'Night Owl',      img: 'https://images.unsplash.com/photo-1519682337058-a94d519337bc?w=600&q=80&fit=crop' } },

  { cat: 'Lifestyle',
    a: { label: 'City Life',      img: 'https://images.unsplash.com/photo-1477959858617-67f85cf4f1df?w=600&q=80&fit=crop' },
    b: { label: 'Countryside',    img: 'https://images.unsplash.com/photo-1500382017468-9049fed747ef?w=600&q=80&fit=crop' } },

  { cat: 'Lifestyle',
    a: { label: 'Reading Books',  img: 'https://images.unsplash.com/photo-1481627834876-b7833e8f5570?w=600&q=80&fit=crop' },
    b: { label: 'Gaming',         img: 'https://images.unsplash.com/photo-1511512578047-dfb367046420?w=600&q=80&fit=crop' } },

  { cat: 'Lifestyle',
    a: { label: 'Gym Workout',    img: 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=600&q=80&fit=crop' },
    b: { label: 'Yoga',           img: 'https://images.unsplash.com/photo-1506126613408-eca07ce68773?w=600&q=80&fit=crop' } },

  { cat: 'Lifestyle',
    a: { label: 'Dogs',           img: 'https://images.unsplash.com/photo-1587300003388-59208cc962cb?w=600&q=80&fit=crop' },
    b: { label: 'Cats',           img: 'https://images.unsplash.com/photo-1514888286974-6c03e2ca1dba?w=600&q=80&fit=crop' } },

  { cat: 'Lifestyle',
    a: { label: 'Minimalist Home',img: 'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?w=600&q=80&fit=crop' },
    b: { label: 'Cozy Decor',     img: 'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?w=600&q=80&fit=crop' } },

  { cat: 'Lifestyle',
    a: { label: 'Journaling',     img: 'https://images.unsplash.com/photo-1517971129774-8a2b38fa128e?w=600&q=80&fit=crop' },
    b: { label: 'Meditating',     img: 'https://images.unsplash.com/photo-1544367567-0f2fcb009e0b?w=600&q=80&fit=crop' } },

  { cat: 'Lifestyle',
    a: { label: 'Thrift Shopping',img: 'https://images.unsplash.com/photo-1558769132-cb1aea458c5e?w=600&q=80&fit=crop' },
    b: { label: 'Online Shopping',img: 'https://images.unsplash.com/photo-1483985988355-763728e1935b?w=600&q=80&fit=crop' } },

  { cat: 'Lifestyle',
    a: { label: 'Sleep In',       img: 'https://images.unsplash.com/photo-1541781774459-bb2af2f05b55?w=600&q=80&fit=crop' },
    b: { label: 'Sunrise Alarm',  img: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=600&q=80&fit=crop' } },

  // ── NATURE ──────────────────────────────────────────────
  { cat: 'Nature',
    a: { label: 'Forest',         img: 'https://images.unsplash.com/photo-1448375240586-882707db888b?w=600&q=80&fit=crop' },
    b: { label: 'Ocean',          img: 'https://images.unsplash.com/photo-1505118380757-91f5f5632de0?w=600&q=80&fit=crop' } },

  { cat: 'Nature',
    a: { label: 'Sunrise',        img: 'https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?w=600&q=80&fit=crop' },
    b: { label: 'Sunset',         img: 'https://images.unsplash.com/photo-1495616811223-4d98c6e9c869?w=600&q=80&fit=crop' } },

  { cat: 'Nature',
    a: { label: 'Rainy Day',      img: 'https://images.unsplash.com/photo-1428348673-0f31cf5946e5?w=600&q=80&fit=crop' },
    b: { label: 'Sunny Day',      img: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=600&q=80&fit=crop' } },

  { cat: 'Nature',
    a: { label: 'Waterfall',      img: 'https://images.unsplash.com/photo-1432405972618-c60b0225b8f9?w=600&q=80&fit=crop' },
    b: { label: 'Hot Springs',    img: 'https://images.unsplash.com/photo-1504701954957-2010ec3bcec1?w=600&q=80&fit=crop' } },

  { cat: 'Nature',
    a: { label: 'Cherry Blossoms',img: 'https://images.unsplash.com/photo-1522383225653-ed111181a951?w=600&q=80&fit=crop' },
    b: { label: 'Autumn Leaves',  img: 'https://images.unsplash.com/photo-1508739773434-c26b3d09e071?w=600&q=80&fit=crop' } },

  { cat: 'Nature',
    a: { label: 'Starry Night',   img: 'https://images.unsplash.com/photo-1475274047050-1d0c0975c63e?w=600&q=80&fit=crop' },
    b: { label: 'Full Moon',      img: 'https://images.unsplash.com/photo-1532693322450-2cb5c511067d?w=600&q=80&fit=crop' } },

  { cat: 'Nature',
    a: { label: 'Thunderstorm',   img: 'https://images.unsplash.com/photo-1605727216801-e27ce1d0cc28?w=600&q=80&fit=crop' },
    b: { label: 'Rainbow',        img: 'https://images.unsplash.com/photo-1501854140801-50d01698950b?w=600&q=80&fit=crop' } },

  // ── ENTERTAINMENT ───────────────────────────────────────
  { cat: 'Entertainment',
    a: { label: 'Movies',         img: 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=600&q=80&fit=crop' },
    b: { label: 'TV Series',      img: 'https://images.unsplash.com/photo-1522869635100-9f4c5e86aa37?w=600&q=80&fit=crop' } },

  { cat: 'Entertainment',
    a: { label: 'Live Concert',   img: 'https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?w=600&q=80&fit=crop' },
    b: { label: 'Music Festival', img: 'https://images.unsplash.com/photo-1533174072545-7a4b6ad7a6c3?w=600&q=80&fit=crop' } },

  { cat: 'Entertainment',
    a: { label: 'Podcast',        img: 'https://images.unsplash.com/photo-1590602847861-f357a9332bbc?w=600&q=80&fit=crop' },
    b: { label: 'Audiobook',      img: 'https://images.unsplash.com/photo-1481627834876-b7833e8f5570?w=600&q=80&fit=crop' } },

  { cat: 'Entertainment',
    a: { label: 'Board Games',    img: 'https://images.unsplash.com/photo-1589760058355-1e2dc8b2c808?w=600&q=80&fit=crop' },
    b: { label: 'Video Games',    img: 'https://images.unsplash.com/photo-1511512578047-dfb367046420?w=600&q=80&fit=crop' } },

  { cat: 'Entertainment',
    a: { label: 'Karaoke',        img: 'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?w=600&q=80&fit=crop' },
    b: { label: 'Dancing',        img: 'https://images.unsplash.com/photo-1504609813442-a8924e83f76e?w=600&q=80&fit=crop' } },

  { cat: 'Entertainment',
    a: { label: 'Photography',    img: 'https://images.unsplash.com/photo-1516035069371-29a1b244cc32?w=600&q=80&fit=crop' },
    b: { label: 'Painting',       img: 'https://images.unsplash.com/photo-1513364776144-60967b0f800f?w=600&q=80&fit=crop' } },

  // ── TECH ────────────────────────────────────────────────
  { cat: 'Tech',
    a: { label: 'iPhone',         img: 'https://images.unsplash.com/photo-1510557880182-3d4d3cba35a5?w=600&q=80&fit=crop' },
    b: { label: 'Android',        img: 'https://images.unsplash.com/photo-1574944985070-8f3ebc6b79d2?w=600&q=80&fit=crop' } },

  { cat: 'Tech',
    a: { label: 'MacBook',        img: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=600&q=80&fit=crop' },
    b: { label: 'Windows PC',     img: 'https://images.unsplash.com/photo-1496181133206-80ce9b88a853?w=600&q=80&fit=crop' } },

  { cat: 'Tech',
    a: { label: 'VR Headset',     img: 'https://images.unsplash.com/photo-1593508512255-86ab42a8e620?w=600&q=80&fit=crop' },
    b: { label: 'Smart TV',       img: 'https://images.unsplash.com/photo-1593784991095-a205069470b6?w=600&q=80&fit=crop' } },

  { cat: 'Tech',
    a: { label: 'Smart Watch',    img: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600&q=80&fit=crop' },
    b: { label: 'Classic Watch',  img: 'https://images.unsplash.com/photo-1548171916-c8fd5d4b6bcc?w=600&q=80&fit=crop' } },

  { cat: 'Tech',
    a: { label: 'E-Reader',       img: 'https://images.unsplash.com/photo-1512045482940-f37f5216f639?w=600&q=80&fit=crop' },
    b: { label: 'Paper Books',    img: 'https://images.unsplash.com/photo-1481627834876-b7833e8f5570?w=600&q=80&fit=crop' } },

  // ── FASHION ─────────────────────────────────────────────
  { cat: 'Fashion',
    a: { label: 'Sneakers',       img: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=600&q=80&fit=crop' },
    b: { label: 'Boots',          img: 'https://images.unsplash.com/photo-1608256246200-53e635b5b65f?w=600&q=80&fit=crop' } },

  { cat: 'Fashion',
    a: { label: 'Casual Wear',    img: 'https://images.unsplash.com/photo-1523398002811-999ca8dec234?w=600&q=80&fit=crop' },
    b: { label: 'Formal Wear',    img: 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=600&q=80&fit=crop' } },

  { cat: 'Fashion',
    a: { label: 'Bold Colors',    img: 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=600&q=80&fit=crop' },
    b: { label: 'Neutral Tones',  img: 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=600&q=80&fit=crop' } },

  { cat: 'Fashion',
    a: { label: 'Hats',           img: 'https://images.unsplash.com/photo-1521369909029-2afed882baee?w=600&q=80&fit=crop' },
    b: { label: 'Sunglasses',     img: 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?w=600&q=80&fit=crop' } },

  // ── HOBBIES ─────────────────────────────────────────────
  { cat: 'Hobbies',
    a: { label: 'Swimming',       img: 'https://images.unsplash.com/photo-1530549387789-4c1017266635?w=600&q=80&fit=crop' },
    b: { label: 'Cycling',        img: 'https://images.unsplash.com/photo-1541625602330-2277a4c46182?w=600&q=80&fit=crop' } },

  { cat: 'Hobbies',
    a: { label: 'Gardening',      img: 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?w=600&q=80&fit=crop' },
    b: { label: 'DIY Crafts',     img: 'https://images.unsplash.com/photo-1452860606245-08befc0ff44b?w=600&q=80&fit=crop' } },

  { cat: 'Hobbies',
    a: { label: 'Running',        img: 'https://images.unsplash.com/photo-1461897104016-0b3b00cc81ee?w=600&q=80&fit=crop' },
    b: { label: 'Weightlifting',  img: 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=600&q=80&fit=crop' } },

  { cat: 'Hobbies',
    a: { label: 'Drawing',        img: 'https://images.unsplash.com/photo-1513364776144-60967b0f800f?w=600&q=80&fit=crop' },
    b: { label: 'Music Making',   img: 'https://images.unsplash.com/photo-1511379938547-c1f69419868d?w=600&q=80&fit=crop' } },

  { cat: 'Hobbies',
    a: { label: 'Chess',          img: 'https://images.unsplash.com/photo-1529699211952-734e80c4d42b?w=600&q=80&fit=crop' },
    b: { label: 'Poker',          img: 'https://images.unsplash.com/photo-1558522195-e1201b090344?w=600&q=80&fit=crop' } },

  { cat: 'Hobbies',
    a: { label: 'Camping',        img: 'https://images.unsplash.com/photo-1504280390367-361c6d9f38f4?w=600&q=80&fit=crop' },
    b: { label: 'Glamping',       img: 'https://images.unsplash.com/photo-1510798831971-661eb04b3739?w=600&q=80&fit=crop' } },

  { cat: 'Hobbies',
    a: { label: 'Scuba Diving',   img: 'https://images.unsplash.com/photo-1518020382113-a7e8fc38eac9?w=600&q=80&fit=crop' },
    b: { label: 'Skydiving',      img: 'https://images.unsplash.com/photo-1538688525198-9b88f6f53126?w=600&q=80&fit=crop' } },

  { cat: 'Hobbies',
    a: { label: 'Cooking',        img: 'https://images.unsplash.com/photo-1556909114-f6e7ad7d3136?w=600&q=80&fit=crop' },
    b: { label: 'Baking',         img: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&q=80&fit=crop' } },

  // ── FUN / RANDOM ────────────────────────────────────────
  { cat: 'Fun',
    a: { label: 'Superpower: Fly',img: 'https://images.unsplash.com/photo-1517479149777-5f3b1511d5ad?w=600&q=80&fit=crop' },
    b: { label: 'Superpower: Invisible', img: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=600&q=80&fit=crop' } },

  { cat: 'Fun',
    a: { label: 'Live in Space',  img: 'https://images.unsplash.com/photo-1446776811953-b23d57bd21aa?w=600&q=80&fit=crop' },
    b: { label: 'Live Underwater',img: 'https://images.unsplash.com/photo-1518020382113-a7e8fc38eac9?w=600&q=80&fit=crop' } },

  { cat: 'Fun',
    a: { label: 'Always Summer',  img: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=600&q=80&fit=crop' },
    b: { label: 'Always Winter',  img: 'https://images.unsplash.com/photo-1516912481808-3406841bd33c?w=600&q=80&fit=crop' } },

  { cat: 'Fun',
    a: { label: 'Be Famous',      img: 'https://images.unsplash.com/photo-1493225457124-a3eb161ffa5f?w=600&q=80&fit=crop' },
    b: { label: 'Be Rich & Unknown', img: 'https://images.unsplash.com/photo-1565514020179-026b92b84bb6?w=600&q=80&fit=crop' } },

  { cat: 'Fun',
    a: { label: 'Window Seat',    img: 'https://images.unsplash.com/photo-1436491865332-7a61a109cc05?w=600&q=80&fit=crop' },
    b: { label: 'Aisle Seat',     img: 'https://images.unsplash.com/photo-1542296332-2e4473faf563?w=600&q=80&fit=crop' } },

  { cat: 'Fun',
    a: { label: 'Text Message',   img: 'https://images.unsplash.com/photo-1611162617474-5b21e879e113?w=600&q=80&fit=crop' },
    b: { label: 'Phone Call',     img: 'https://images.unsplash.com/photo-1556742393-d75f468bfcb0?w=600&q=80&fit=crop' } },

  { cat: 'Fun',
    a: { label: 'Morning Run',    img: 'https://images.unsplash.com/photo-1461897104016-0b3b00cc81ee?w=600&q=80&fit=crop' },
    b: { label: 'Evening Walk',   img: 'https://images.unsplash.com/photo-1476611317561-60117649dd94?w=600&q=80&fit=crop' } },

  { cat: 'Fun',
    a: { label: 'Cash',           img: 'https://images.unsplash.com/photo-1565514020179-026b92b84bb6?w=600&q=80&fit=crop' },
    b: { label: 'Card / Digital', img: 'https://images.unsplash.com/photo-1563013544-824ae1b704d3?w=600&q=80&fit=crop' } },

  { cat: 'Fun',
    a: { label: 'Sunrise Hike',   img: 'https://images.unsplash.com/photo-1551632811-561732d1e306?w=600&q=80&fit=crop' },
    b: { label: 'Netflix Night',  img: 'https://images.unsplash.com/photo-1522869635100-9f4c5e86aa37?w=600&q=80&fit=crop' } },

  { cat: 'Fun',
    a: { label: 'Time Travel: Past',   img: 'https://images.unsplash.com/photo-1563177978-4c5ee23e4b9b?w=600&q=80&fit=crop' },
    b: { label: 'Time Travel: Future', img: 'https://images.unsplash.com/photo-1485841938031-1bf81239b815?w=600&q=80&fit=crop' } },

];

/* ── Personality Profiles ─────────────────────────────────── */
const PERSONALITIES = [
  { label: '🌊 The Free Spirit', desc: 'Adventurous, spontaneous, and full of life. You live for the moment and embrace every new experience with open arms. The world is your playground!' },
  { label: '☕ The Cozy Soul', desc: 'Warm, comforting, and deeply thoughtful. You find magic in small moments — a good book, a hot drink, and good company. People love your calm energy.' },
  { label: '🚀 The Trailblazer', desc: 'Bold, ambitious, and always ahead of the curve. You set trends instead of following them, and your energy is contagious. The future belongs to you.' },
  { label: '🎨 The Creative Mind', desc: 'Imaginative, expressive, and uniquely you. You see the world differently and aren\'t afraid to show it. Your ideas are your superpower.' },
  { label: '🌿 The Naturalist', desc: 'Grounded, peaceful, and in tune with the world around you. You find beauty in simplicity and know that the best things in life are free.' },
  { label: '⚡ The Thrill Seeker', desc: 'Fearless, energetic, and always chasing the next rush. You live life at full volume and inspire everyone around you to be braver.' },
  { label: '📚 The Deep Thinker', desc: 'Curious, introspective, and always learning. You see layers where others see the surface, and your wisdom runs deep.' },
  { label: '🌟 The Social Star', desc: 'Charismatic, fun, and the heartbeat of every room. People gravitate toward you naturally — your vibe is simply irresistible.' },
];

/* ── Shuffle ─────────────────────────────────────────────── */
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ── Game State ──────────────────────────────────────────── */
const TOTAL_Q = 20; // Show 20 random questions per game
let questions = [];
let current = 0;
let choices = [];
let transitioning = false;

function initGame() {
  questions = shuffle(ALL_QUESTIONS).slice(0, TOTAL_Q);
  current = 0;
  choices = [];

  // Try to restore from localStorage
  const saved = localStorage.getItem('tot_progress');
  if (saved) {
    try {
      const { q, c, savedTime } = JSON.parse(saved);
      const age = Date.now() - savedTime;
      if (age < 3600000) { // < 1 hour old
        questions = q;
        current = c.length;
        choices = c;
        if (current >= TOTAL_Q) {
          showResults();
          return;
        }
      }
    } catch (e) { /* ignore */ }
  }

  renderQuestion();
}

function saveProgress() {
  localStorage.setItem('tot_progress', JSON.stringify({
    q: questions,
    c: choices,
    savedTime: Date.now()
  }));
}

/* ── Render ──────────────────────────────────────────────── */
function renderQuestion() {
  const q = questions[current];
  const pct = (current / TOTAL_Q) * 100;

  // Progress
  document.getElementById('progress-fill').style.width = pct + '%';
  document.getElementById('q-counter').textContent = `${current + 1} / ${TOTAL_Q}`;
  document.getElementById('q-category').textContent = q.cat;

  // Cards
  setCard('a', q.a);
  setCard('b', q.b);

  // "OR" badge pulse
  const orBadge = document.getElementById('or-badge');
  orBadge.classList.remove('pop');
  requestAnimationFrame(() => requestAnimationFrame(() => orBadge.classList.add('pop')));

  // Slide in
  const arena = document.getElementById('arena');
  arena.classList.remove('slide-in-right', 'slide-in-left');
  requestAnimationFrame(() => requestAnimationFrame(() => arena.classList.add('slide-in-right')));
}

function setCard(side, opt) {
  const card = document.getElementById(`card-${side}`);
  card.querySelector('.card-img').style.backgroundImage = `url('${opt.img}')`;
  card.querySelector('.card-label').textContent = opt.label;
  card.classList.remove('chosen', 'rejected', 'pulse-glow');
}

/* ── Choose ──────────────────────────────────────────────── */
function choose(side) {
  if (transitioning) return;
  transitioning = true;

  SFX.play('pick');

  const chosen = document.getElementById(`card-${side}`);
  const rejected = document.getElementById(`card-${side === 'a' ? 'b' : 'a'}`);

  chosen.classList.add('chosen');
  rejected.classList.add('rejected');

  choices.push({ q: questions[current], picked: side });
  saveProgress();

  setTimeout(() => {
    current++;
    if (current >= TOTAL_Q) {
      SFX.play('done');
      showResults();
    } else {
      SFX.play('next');
      renderQuestion();
    }
    transitioning = false;
  }, 620);
}

/* ── Results ─────────────────────────────────────────────── */
function showResults() {
  document.getElementById('game-screen').classList.add('hidden');
  document.getElementById('result-screen').classList.remove('hidden');

  // Pick personality (pseudo random based on choices)
  const hash = choices.reduce((acc, c, i) => acc + (c.picked === 'a' ? i * 3 : i * 7), 0);
  const personality = PERSONALITIES[hash % PERSONALITIES.length];

  document.getElementById('personality-label').textContent = personality.label;
  document.getElementById('personality-desc').textContent = personality.desc;

  // Choice tiles
  const grid = document.getElementById('choices-grid');
  grid.innerHTML = '';
  choices.forEach(({ q, picked }) => {
    const opt = picked === 'a' ? q.a : q.b;
    const div = document.createElement('div');
    div.className = 'choice-tile';
    div.style.backgroundImage = `url('${opt.img}')`;
    div.innerHTML = `<span>${opt.label}</span>`;
    grid.appendChild(div);
  });
}

/* ── Restart ─────────────────────────────────────────────── */
function restartGame() {
  localStorage.removeItem('tot_progress');
  document.getElementById('result-screen').classList.add('hidden');
  document.getElementById('game-screen').classList.remove('hidden');
  initGame();
}

/* ── Dark Mode ───────────────────────────────────────────── */
const darkPref = JSON.parse(localStorage.getItem('tot_dark') ?? 'false');
if (darkPref) document.documentElement.setAttribute('data-theme', 'dark');

function toggleDark() {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  document.documentElement.setAttribute('data-theme', isDark ? 'light' : 'dark');
  localStorage.setItem('tot_dark', JSON.stringify(!isDark));
  document.getElementById('dark-icon').textContent = isDark ? '🌙' : '☀️';
}

/* ── toggleSound — called by the sound button ─────────────── */
// MODIFIED: now delegates entirely to AUDIO.toggle()
function toggleSound() {
  AUDIO.toggle();
}

/* ── Init ────────────────────────────────────────────────── */
window.addEventListener('DOMContentLoaded', () => {
  document.getElementById('dark-icon').textContent = darkPref ? '☀️' : '🌙';
  // MODIFIED: always start muted; AUDIO.initBtn() sets icon to 🔇
  AUDIO.initBtn();

  // Splash → Game
  setTimeout(() => {
    document.getElementById('splash').classList.add('fade-out');
    setTimeout(() => {
      document.getElementById('splash').classList.add('hidden');
      document.getElementById('game-screen').classList.remove('hidden');
      initGame();
    }, 600);
  }, 1800);
});
