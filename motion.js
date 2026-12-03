/* Movimento progressivo: nenhum controle ou dado do catálogo é alterado. */
(() => {
  'use strict';
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const style = document.createElement('style');
  style.textContent = `
    .chapter-nav a.active { font-weight: 700; text-decoration: underline; text-underline-offset: 0.2em; }
    .chapter-nav a:focus-visible { outline: 3px solid currentColor; outline-offset: 3px; }
    @media (prefers-reduced-motion: no-preference) {
      .hero-cta, .source-link, .model-card, .pagination-button, .retry {
        transition: transform 180ms ease, box-shadow 180ms ease, background-color 180ms ease, border-color 180ms ease, color 180ms ease;
      }
      @media (hover: hover) and (pointer: fine) {
        .hero-cta:hover, .source-link:hover, .pagination-button:hover:not(:disabled), .retry:hover { transform: translateY(-2px); }
        .model-card:hover { transform: translateY(-3px); box-shadow: 0 12px 28px #4c6b3314; }
      }
      .hero-cta:active, .source-link:active, .pagination-button:active:not(:disabled) { transform: translateY(0); }
      .editorial-copy a, .ink-scroll a, .ink-faq summary, .chapter-nav a { transition: color 220ms ease, text-decoration-color 220ms ease; }
      @media (hover: hover) and (pointer: fine) {
        .editorial-copy a:hover, .chapter-nav a:hover { color: #ffc4cc; text-decoration-color: currentColor; }
        .ink-scroll a:hover, .ink-faq summary:hover { color: #aa3445; }
      }
    }
  `;
  document.head.append(style);

  const active = new Set();
  function animate(element, frames, options) {
    if (reduce.matches || !element || typeof element.animate !== 'function') return;
    const animation = element.animate(frames, options);
    active.add(animation);
    animation.addEventListener('finish', () => active.delete(animation), { once: true });
    animation.addEventListener('cancel', () => active.delete(animation), { once: true });
  }
  const stop = () => { if (reduce.matches) { active.forEach(animation => animation.cancel()); active.clear(); } };
  if (reduce.addEventListener) reduce.addEventListener('change', stop);
  else if (reduce.addListener) reduce.addListener(stop);

  // Os componentes são opcionais: não interferir em páginas sem estes elementos.
  const progressBars = Array.from(document.querySelectorAll('.reading-progress'));
  const chapters = Array.from(document.querySelectorAll('.chapter-nav a')).map(link => {
    const href = link.getAttribute('href');
    if (!href || href[0] !== '#' || href.length < 2) return null;
    try {
      const section = document.getElementById(decodeURIComponent(href.slice(1)));
      return section ? { link, section } : null;
    } catch (_) { return null; }
  }).filter(Boolean);
  const illustrations = Array.from(document.querySelectorAll('.editorial-image img, .ink-scroll-art img'))
    .map((el, index) => ({ el, original: el.style.translate, depth: el.closest('.ink-scroll-art') ? (index % 2 ? 0.035 : -0.025) : 0.055 }));
  let scrollFrame = 0;

  progressBars.forEach(bar => {
    if (bar.tagName !== 'PROGRESS') {
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-valuemin', '0');
      bar.setAttribute('aria-valuemax', '100');
    } else bar.max = 100;
    if (!bar.hasAttribute('aria-label') && !bar.hasAttribute('aria-labelledby')) {
      bar.setAttribute('aria-label', 'Progresso de leitura');
    }
  });

  function updateReading() {
    scrollFrame = 0;
    const root = document.documentElement;
    const height = Math.max(root.scrollHeight, document.body.scrollHeight) - root.clientHeight;
    const y = Math.max(0, window.scrollY || root.scrollTop || 0);
    const percent = height > 0 ? Math.max(0, Math.min(100, y / height * 100)) : 100;
    progressBars.forEach(bar => {
      if (bar.tagName === 'PROGRESS') bar.value = percent;
      else {
        bar.style.width = percent + '%';
        bar.setAttribute('aria-valuenow', String(Math.round(percent)));
      }
    });
    if (chapters.length) {
      const line = Math.min(window.innerHeight * 0.3, 160);
      let current = null, nearest = Infinity;
      chapters.forEach(item => {
        const top = item.section.getBoundingClientRect().top;
        if (top <= line && line - top < nearest) { current = item; nearest = line - top; }
      });
      if (!current) current = chapters.reduce((first, item) =>
        item.section.getBoundingClientRect().top < first.section.getBoundingClientRect().top ? item : first);
      if (height > 0 && y >= height - 2) current = chapters[chapters.length - 1];
      chapters.forEach(item => {
        const selected = item === current;
        item.link.classList.toggle('active', selected);
        if (selected) item.link.setAttribute('aria-current', 'location');
        else item.link.removeAttribute('aria-current');
      });
    }
    illustrations.forEach(({ el, original, depth }) => {
      // Respeita valores inline preexistentes e restaura o estado ao reduzir movimento.
      if (reduce.matches) { el.style.translate = original; return; }
      if (original) return;
      const rect = el.parentElement.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) return;
      const offset = Math.max(-18, Math.min(18, (window.innerHeight / 2 - (rect.top + rect.height / 2)) * depth));
      el.style.translate = '0 ' + offset.toFixed(2) + 'px';
    });
  }
  function scheduleReading() {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(updateReading);
  }
  if (progressBars.length || chapters.length || illustrations.length) {
    window.addEventListener('scroll', scheduleReading, { passive: true });
    window.addEventListener('resize', scheduleReading, { passive: true });
    window.addEventListener('load', scheduleReading, { once: true });
    if (reduce.addEventListener) reduce.addEventListener('change', scheduleReading);
    else if (reduce.addListener) reduce.addListener(scheduleReading);
    if ('ResizeObserver' in window) new ResizeObserver(scheduleReading).observe(document.body);
    updateReading();
  }

  // A inventora acompanha apenas ponteiros com hover; translate continua reservado ao parallax.
  document.querySelectorAll('.editorial-image img[src$="wren.webp"]').forEach(image => {
    const originalTransform = image.style.transform;
    let frame = 0, previous = 0, pointer = null;
    let x = 0, y = 0, targetX = 0, targetY = 0;

    function reset() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0; previous = 0; pointer = null;
      x = y = targetX = targetY = 0;
      image.style.transform = originalTransform;
    }
    function draw(now) {
      frame = 0;
      if (reduce.matches) { reset(); return; }
      const dt = previous ? Math.min(now - previous, 64) : 16;
      previous = now;
      const ease = 1 - Math.exp(-dt / 110);
      x += (targetX - x) * ease;
      y += (targetY - y) * ease;
      if (Math.abs(targetX - x) < 0.001 && Math.abs(targetY - y) < 0.001) {
        x = targetX; y = targetY;
      }
      if (x === 0 && y === 0) { image.style.transform = originalTransform; previous = 0; return; }
      image.style.transform = (originalTransform ? originalTransform + ' ' : '') +
        'translate(' + (x * 8).toFixed(2) + 'px, ' + (y * 6).toFixed(2) + 'px) rotate(' + (x * 3).toFixed(2) + 'deg)';
      if (x !== targetX || y !== targetY) frame = requestAnimationFrame(draw);
      else previous = 0;
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(draw); }
    image.addEventListener('pointermove', event => {
      if (reduce.matches || event.pointerType === 'touch' || event.buttons) return;
      const rect = image.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer = event.pointerId;
      targetX = Math.max(-1, Math.min(1, (event.clientX - rect.left) / rect.width * 2 - 1));
      targetY = Math.max(-1, Math.min(1, (event.clientY - rect.top) / rect.height * 2 - 1));
      schedule();
    }, { passive: true });
    image.addEventListener('pointerleave', event => {
      if (event.pointerType === 'touch' || event.pointerId !== pointer) return;
      pointer = null; targetX = targetY = 0; schedule();
    }, { passive: true });
    if (reduce.addEventListener) reduce.addEventListener('change', reset);
    else if (reduce.addListener) reduce.addListener(reset);
  });

  // Cada bloco continua visível antes do JS e durante o intervalo entre entradas.
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        observer.unobserve(entry.target);
        const block = entry.target;
        const pieces = block.matches('.editorial-section')
          ? block.querySelectorAll('.editorial-image, .editorial-copy > *')
          : block.matches('.ink-scroll')
            ? block.querySelectorAll('.ink-scroll-grid > div:first-child > *, .ink-scroll-art, .ink-faq > *')
            : [block];
        Array.from(pieces).forEach((piece, index) => {
          animate(piece, [{ opacity: 0.88, transform: 'translateY(18px)' }, { opacity: 1, transform: 'translateY(0)' }],
            { duration: 650, delay: Math.min(index * 75, 450), easing: 'cubic-bezier(.22,1,.36,1)' });
        });
      });
    }, { threshold: 0.08 });
    document.querySelectorAll('.metrics, .section-heading, .filter-panel, .about, .editorial-section, .ink-scroll').forEach(el => observer.observe(el));
  }

  // Resposta breve ao uso, sem som ou bloqueio de cliques.
  document.addEventListener('click', event => {
    const target = event.target instanceof Element && event.target.closest('.hero-cta, .pagination-button, .retry');
    if (!target || target.disabled) return;
    animate(target, [{ filter: 'brightness(1)' }, { filter: 'brightness(1.07)' }, { filter: 'brightness(1)' }],
      { duration: 260, easing: 'ease-out' });
  });

  // Pétalas leves no rastro do ponteiro, independentes dos controles existentes.
  const petals = [];
  const maxPetals = 32;
  const colors = ['#c8102e', '#e8a0a8', '#f2c4c9'];
  let canvas, ctx, frameId = 0, previousTime = 0, lastEmit = 0, lastPointer;

  function clearPetals() {
    if (frameId) cancelAnimationFrame(frameId);
    frameId = 0;
    previousTime = 0;
    lastPointer = null;
    petals.length = 0;
    if (ctx) ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }

  function sizePetals() {
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawPetals(now) {
    frameId = 0;
    if (document.hidden || reduce.matches) { clearPetals(); return; }
    const dt = previousTime ? Math.min((now - previousTime) / 16.67, 3) : 1;
    previousTime = now;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (let i = petals.length - 1; i >= 0; i--) {
      const p = petals[i];
      p.phase += 0.05 * dt;
      p.x += (p.vx + Math.sin(p.phase) * 0.6) * dt;
      p.y += p.vy * dt;
      p.vy = Math.min(1.1, p.vy + 0.012 * dt);
      p.vx *= Math.pow(0.99, dt);
      p.rotation += p.spin * dt;
      p.life -= p.decay * dt;
      if (p.life <= 0 || p.y > window.innerHeight + 20) { petals.splice(i, 1); continue; }
      ctx.save();
      ctx.globalAlpha = Math.min(1, p.life * 1.6) * 0.8;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, p.width, p.width * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (petals.length) frameId = requestAnimationFrame(drawPetals);
    else previousTime = 0;
  }

  document.addEventListener('pointermove', event => {
    if (reduce.matches || document.hidden || event.pointerType === 'touch') return;
    const now = performance.now();
    const speed = lastPointer ? Math.hypot(event.clientX - lastPointer.x, event.clientY - lastPointer.y) / Math.max(1, now - lastPointer.time) : 0;
    lastPointer = { x: event.clientX, y: event.clientY, time: now };
    if (speed <= 0.5 || now - lastEmit < 70 || petals.length >= maxPetals) return;
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2147483647';
      ctx = canvas.getContext('2d');
      if (!ctx) { canvas = null; return; }
      document.body.append(canvas);
      sizePetals();
    }
    lastEmit = now;
    const angle = Math.random() * Math.PI * 2;
    const velocity = (0.6 + Math.random() * 2.4) * 0.8;
    petals.push({ x: event.clientX, y: event.clientY, vx: Math.cos(angle) * velocity * 0.6,
      vy: Math.sin(angle) * velocity * 0.4 - 0.2, life: 1, decay: 0.004 + Math.random() * 0.006,
      color: colors[Math.floor(Math.random() * colors.length)], width: 3 + Math.random() * 3.5,
      rotation: Math.random() * Math.PI * 2, spin: (Math.random() - 0.5) * 0.08, phase: Math.random() * Math.PI * 2 });
    if (!frameId) frameId = requestAnimationFrame(drawPetals);
  }, { passive: true });
  window.addEventListener('resize', sizePetals, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearPetals(); });
  if (reduce.addEventListener) reduce.addEventListener('change', () => { if (reduce.matches) clearPetals(); });
  else if (reduce.addListener) reduce.addListener(() => { if (reduce.matches) clearPetals(); });
})();
