// Landing page scroll choreography (GSAP + ScrollTrigger).
// Story: "Pointless" and the logo draw themselves -> the logo opens to say "(not really)" ->
// the tagline -> its brackets split into a frame -> a lecturer's sentence
// arrives -> the words that need eyes get flagged -> the brackets' contents open inside the
// sentence -> how it works (horizontal) -> playback that waits -> promises -> try it.
//
// Accessibility: everything here is decoration on top of a complete, readable page. The
// motion version only runs with no reduced-motion preference and a viewport big enough for
// pinned scenes (so 200%+ zoom and phones get the plain page). Screen readers get the real
// text from visually-hidden copies; animated text is aria-hidden. Nothing loops forever.
(function () {
  if (!window.gsap || !window.ScrollTrigger) return; // CDN blocked: the plain page still works
  const { gsap, ScrollTrigger } = window;
  gsap.registerPlugin(ScrollTrigger);
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  // Reading progress: tied to the reader's own scrolling, so it is kept in every mode.
  gsap.to('.progress span', {
    scaleX: 1, ease: 'none',
    scrollTrigger: { trigger: document.body, start: 'top top', end: 'bottom bottom', scrub: 0.3 },
  });

  const mm = gsap.matchMedia();
  mm.add('(prefers-reduced-motion: no-preference) and (min-width: 48em) and (min-height: 34em)', () => {
    document.documentElement.classList.add('motion');

    intro();
    scene();
    steps();
    playback();
    promises();
    cta();

    ScrollTrigger.refresh();
    return () => document.documentElement.classList.remove('motion');
  });

  /* ---------- 1. Page load: "Pointless", then the logo opens to say "(not really)" ---------- */
  // The one non-scroll moment. The name arrives and the logo draws itself; then the sound
  // and the point shrink away, the brackets move apart, and "not really" opens between
  // them. Then the tagline. Scrolling before it ends jumps straight to the end.
  function intro() {
    const parenL = $('.paren-l');
    const parenR = $('.paren-r');
    const mark = $('.mark');
    const text = $('.mark-text-in');
    // how far each bracket moves out so "not really" fits between them, with a little air
    const spread = () => {
      const inner = mark.offsetWidth - 2 * parenL.getBoundingClientRect().width;
      const need = text.offsetWidth + text.offsetHeight * 0.9;
      return Math.max(0, (need - inner) / 2);
    };

    // "not really" stays hidden until the brackets open (set now, so it never flashes)
    gsap.set(text, { opacity: 0 });

    // first the whole logo draws itself, then "Pointless" arrives underneath it
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
    $$('.paren path').forEach((p) => {
      const len = p.getTotalLength();
      gsap.set(p, { strokeDasharray: len, strokeDashoffset: len });
      tl.to(p, { strokeDashoffset: 0, duration: 1.2, ease: 'power2.inOut' }, 0);
    });
    tl.from('.dot', { scale: 0, transformOrigin: '50% 50%', duration: 0.6, ease: 'back.out(2.5)' }, 0.25)
      .from('.bars path', { scaleY: 0, transformOrigin: '50% 50%', duration: 0.7, stagger: { each: 0.05, from: 'center' } }, 0.45)
      .from('.hero-name-in', { yPercent: 40, opacity: 0, duration: 0.9 }, 1.3);

    // the logo opens quickly: sound and point out, brackets apart, "not really" in
    tl.addLabel('open', 1.7)
      .to('.bars path', { scaleY: 0, transformOrigin: '50% 50%', duration: 0.3, ease: 'power2.in', stagger: { each: 0.02, from: 'edges' } }, 'open')
      .to('.dot', { scale: 0, transformOrigin: '50% 50%', duration: 0.25, ease: 'power2.in' }, 'open+=0.15')
      .to(parenL, { x: () => -spread(), duration: 0.5, ease: 'power3.inOut' }, 'open+=0.25')
      .to(parenR, { x: () => spread(), duration: 0.5, ease: 'power3.inOut' }, 'open+=0.25')
      .fromTo(text, { opacity: 0, clipPath: 'inset(0 50% 0 50%)' }, { opacity: 1, clipPath: 'inset(0 0% 0 0%)', duration: 0.5, ease: 'power3.inOut' }, 'open+=0.3');

    // "not really" holds for 0.8 s, then the logo closes back to its full form and stays
    tl.addLabel('close', 'open+=1.6')
      .to(text, { opacity: 0, clipPath: 'inset(0 50% 0 50%)', duration: 0.45, ease: 'power3.inOut' }, 'close')
      .to([parenL, parenR], { x: 0, duration: 0.6, ease: 'power3.inOut' }, 'close+=0.1')
      .to('.dot', { scale: 1, duration: 0.4, ease: 'back.out(2.5)' }, 'close+=0.5')
      .to('.bars path', { scaleY: 1, duration: 0.5, stagger: { each: 0.03, from: 'center' } }, 'close+=0.55')
      .from('.intro-title .word', { yPercent: 60, opacity: 0, duration: 0.9, stagger: 0.08 }, 'close+=0.9')
      .from('.scroll-cue', { opacity: 0, duration: 0.6 }, 'close+=1.6');

    // The scroll scene moves the same brackets, so let the intro finish first.
    const finish = () => { if (tl.progress() < 1) tl.progress(1); };
    window.addEventListener('scroll', finish, { once: true, passive: true });
    window.addEventListener('keydown', finish, { once: true });
  }

  /* ---------- 2. The scene: brackets become a frame, the sentence gets repaired ---------- */
  function scene() {
    const parenL = $('.paren-l');
    const parenR = $('.paren-r');
    const mark = $('.mark');
    // Layout maths from untransformed sizes, so re-measuring on resize is always correct.
    const edge = () => window.innerWidth * 0.045;
    const parenW = () => mark.offsetHeight * 160 / 338;
    const frameScale = () => Math.min(2.5, (window.innerHeight * 0.8) / mark.offsetHeight);
    const toLeft = () => {
      const w = parenW(), s = frameScale();
      const natLeft = window.innerWidth / 2 - mark.offsetWidth / 2;
      return edge() - (natLeft + w / 2 - (w * s) / 2);
    };
    const toRight = () => {
      const w = parenW(), s = frameScale();
      const natRight = window.innerWidth / 2 + mark.offsetWidth / 2;
      return window.innerWidth - edge() - (natRight - w / 2 + (w * s) / 2);
    };

    gsap.set('.sentence .w', { opacity: 0, y: '0.35em' });
    gsap.set('.ul', { scaleX: 0 });
    gsap.set('.q', { scale: 0 });
    gsap.set('.ins', { width: 0 });
    gsap.set('.cap', { opacity: 0, y: 18 });

    const tl = gsap.timeline({
      defaults: { ease: 'power2.inOut' },
      scrollTrigger: { trigger: '#scene', start: 'top top', end: '+=420%', pin: true, scrub: 0.7, anticipatePin: 1, invalidateOnRefresh: true },
    });

    // the logo opens: the sound and the point fade, the brackets slide to the edges of the screen
    tl.to(['.hero-name', '.intro'], { opacity: 0, y: -50, duration: 1 }, 0)
      .to('.mark-text', { opacity: 0, duration: 0.6 }, 0)
      .to('.bars', { opacity: 0, scale: 0.4, duration: 0.9 }, 0)
      .to('.mark', { y: () => window.innerHeight / 2 - (mark.offsetTop + mark.offsetHeight / 2), duration: 1.4 }, 0.1)
      .to(parenL, { x: () => toLeft(), scale: () => frameScale(), duration: 1.4 }, 0.1)
      .to(parenR, { x: () => toRight(), scale: () => frameScale(), duration: 1.4 }, 0.1)
      .to('.paren path', { stroke: '#595959', duration: 1 }, 0.5);

    // the lecturer speaks, word by word
    tl.to('.sentence .w', { opacity: 1, y: 0, stagger: 0.22, duration: 0.5, ease: 'power3.out' }, 1.5)
      .to('.cap-1', { opacity: 1, y: 0, duration: 0.5 }, '>-0.1');

    // the words that need eyes get flagged
    tl.to('.sentence .w:not(.flag)', { opacity: 0.55, duration: 0.6 }, '+=0.5')
      .to('.ul', { scaleX: 1, duration: 0.6, stagger: 0.25 }, '<')
      .to('.q', { scale: 1, duration: 0.45, stagger: 0.25, ease: 'back.out(3)' }, '<0.25')
      .to('.cap-1', { opacity: 0, y: -18, duration: 0.4 }, '<')
      .to('.cap-2', { opacity: 1, y: 0, duration: 0.5 }, '>');

    // the brackets' contents open inside the sentence
    tl.to('.q', { scale: 0, duration: 0.3 }, '+=0.6')
      .to('.paren path', { stroke: '#8a8a8a', duration: 0.8 }, '<')
      .to('.ins', { width: 'auto', duration: 1.3, stagger: 0.6 }, '<0.1')
      .to('.ul', { opacity: 0, duration: 0.5 }, '<')
      .to('.sentence .w:not(.flag)', { opacity: 1, duration: 0.6 }, '<')
      .to('.cap-2', { opacity: 0, y: -18, duration: 0.4 }, '<')
      .to('.cap-3', { opacity: 1, y: 0, duration: 0.5 }, '>')
      .to({}, { duration: 1 }); // hold, so the repaired sentence can be read
  }

  /* ---------- 3. How it works: a horizontal walk through the four steps ---------- */
  function steps() {
    const section = $('.steps');
    const track = $('.steps-track');
    const dist = () => {
      const cs = getComputedStyle(section);
      const inner = section.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      return Math.max(0, track.scrollWidth - inner);
    };
    const move = gsap.to(track, {
      x: () => -dist(), ease: 'none',
      scrollTrigger: { trigger: section, start: 'top top', end: () => '+=' + dist() * 1.15, pin: true, scrub: 0.6, invalidateOnRefresh: true },
    });
    gsap.to('.steps-line span', {
      scaleX: 1, ease: 'none',
      scrollTrigger: { trigger: section, start: 'top top', end: () => '+=' + dist() * 1.15, scrub: 0.6, invalidateOnRefresh: true },
    });

    // each step comes forward as it reaches the middle of the screen
    $$('.step').forEach((step, i) => {
      if (i === 0) return;
      gsap.fromTo(step, { opacity: 0.6 }, {
        opacity: 1, ease: 'none',
        scrollTrigger: { trigger: step, containerAnimation: move, start: 'left 80%', end: 'left 45%', scrub: true },
      });
    });
    const at = (i) => ({ trigger: $$('.step')[i], containerAnimation: move, start: 'left 65%', toggleActions: 'play none none reverse' });
    gsap.from('.step:nth-child(1) .chip', { y: 20, opacity: 0, stagger: 0.12, duration: 0.5, scrollTrigger: { trigger: section, start: 'top 60%', toggleActions: 'play none none reverse' } });
    gsap.from('.mini u', { textDecorationColor: 'rgba(255,255,255,0)', stagger: 0.2, duration: 0.4, scrollTrigger: at(1) });
    gsap.from('.typed', { width: 0, duration: 1.2, ease: 'steps(19)', scrollTrigger: at(2) });
    gsap.from('.mini-head', { width: 0, duration: 1.4, ease: 'power1.inOut', scrollTrigger: at(3) });
  }

  /* ---------- 4. Playback that waits: a scrubbed timeline with three pauses ---------- */
  function playback() {
    gsap.set('.fill', { scaleX: 0 });
    gsap.set('.head', { left: '0%' });
    gsap.set('.ro', { opacity: 0, y: 14 });
    gsap.set('.ro-play', { opacity: 1, y: 0 });

    const tl = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: { trigger: '.playback', start: 'top top', end: '+=300%', pin: true, scrub: 0.6 },
    });
    const ticks = $$('.tick');
    const stops = [24, 55, 84];
    let from = 0;
    stops.forEach((pct, i) => {
      const run = (pct - from) / 30;
      tl.to('.fill', { scaleX: pct / 100, duration: run })
        .to('.head', { left: pct + '%', duration: run }, '<')
        // pause: the playhead stops on the tick and the clarification appears
        .to('.ro-play', { opacity: 0, y: -14, duration: 0.25, ease: 'power2.out' })
        .to(`.ro-${i + 1}`, { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out' }, '<0.1')
        .to(ticks[i], { scale: 1.8, background: '#ffffff', duration: 0.25, ease: 'power2.out' }, '<')
        .to({}, { duration: 0.9 }) // hold while it is "spoken"
        .to(`.ro-${i + 1}`, { opacity: 0, y: -14, duration: 0.25, ease: 'power2.in' })
        .to(ticks[i], { scale: 1, duration: 0.25 }, '<')
        .to('.ro-play', { opacity: 1, y: 0, duration: 0.25, ease: 'power2.out' });
      from = pct;
    });
    tl.to('.fill', { scaleX: 1, duration: (100 - from) / 30 })
      .to('.head', { left: '100%', duration: (100 - from) / 30 }, '<');
  }

  /* ---------- 5. Promises rise out of their own line, as you scroll ---------- */
  function promises() {
    $$('.promises li').forEach((li) => {
      gsap.fromTo($('.mask', li), { yPercent: 105 }, {
        yPercent: 0, ease: 'power2.out',
        scrollTrigger: { trigger: li, start: 'top 88%', end: 'top 55%', scrub: 0.5 },
      });
    });
  }

  /* ---------- 6. The call to action: the logo's sound plays once ---------- */
  function cta() {
    gsap.from('.cta-bars path', {
      scaleY: 0.08, transformOrigin: '50% 50%', duration: 0.7, ease: 'power3.out',
      stagger: { each: 0.045, from: 'center' },
      scrollTrigger: { trigger: '.cta', start: 'top 70%', toggleActions: 'play none none reverse' },
    });
    gsap.from('.cta h2, .cta p', { y: 24, opacity: 0, duration: 0.8, stagger: 0.1, ease: 'power3.out', scrollTrigger: { trigger: '.cta', start: 'top 65%', toggleActions: 'play none none reverse' } });
  }
})();
