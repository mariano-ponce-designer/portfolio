/* ==========================================================================
   Mariano Ponce — portfolio interactions
   1. Fluid gradient (WebGL) on hero banners, "up next" and footer
   2. Hero load sequence (masked words, typing caret on home)
   3. Scroll reveals, counters, parallax, drag-to-scroll, page transitions
   ========================================================================== */
(() => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Missing images: hide broken icons until assets are downloaded ---------- */
  document.querySelectorAll('img').forEach(img => {
    const mark = () => {
      img.classList.add('missing');
      const logo = img.closest('.logo');
      if (logo) logo.classList.add('missing-assets');
    };
    if (img.complete && img.naturalWidth === 0) mark();
    img.addEventListener('error', mark);
  });

  /* ======================================================================
     1. FLUID GRADIENT
     Domain-warped noise mapped onto the Figma gradient stops
     (#4C5979 → #8C969B → #7D839E → #8B819D). The cursor stirs the flow.
     ====================================================================== */
  const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`;
  const FRAG = `
    precision highp float;
    uniform vec2 uRes; uniform float uTime; uniform vec2 uMouse; uniform float uHover; uniform float uSeed;
    const vec3 C1 = vec3(0.298, 0.349, 0.475);
    const vec3 C2 = vec3(0.549, 0.588, 0.608);
    const vec3 C3 = vec3(0.490, 0.514, 0.620);
    const vec3 C4 = vec3(0.545, 0.506, 0.616);

    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p){
      vec2 i = floor(p), f = fract(p);
      vec2 u = f * f * (3. - 2. * f);
      return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x),
                 mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y);
    }
    float fbm(vec2 p){
      float v = 0., a = .5;
      mat2 r = mat2(.8, .6, -.6, .8);
      for (int i = 0; i < 5; i++){ v += a * noise(p); p = r * p * 2.03; a *= .5; }
      return v;
    }
    vec3 ramp(float x){
      x = clamp(x, 0., 1.);
      if (x < .0769) return C1;
      if (x < .3846) return mix(C1, C2, (x - .0769) / .3077);
      if (x < .6308) return mix(C2, C3, (x - .3846) / .2462);
      if (x < .8462) return mix(C3, C4, (x - .6308) / .2154);
      return C4;
    }
    void main(){
      vec2 uv = gl_FragCoord.xy / uRes;
      uv.y = 1. - uv.y;
      float asp = uRes.x / uRes.y;
      vec2 p = vec2(uv.x * asp, uv.y);
      vec2 m = vec2(uMouse.x * asp, uMouse.y);
      float t = uTime + uSeed;

      // cursor stir: a soft swirl around the pointer
      vec2 dm = p - m;
      float fall = exp(-dot(dm, dm) * 5.) * uHover;
      p += vec2(-dm.y, dm.x) * fall * .35;

      vec2 q = vec2(fbm(p * 1.3 + vec2(0., t * .06)), fbm(p * 1.3 + vec2(5.2, 1.3) - t * .05));
      vec2 w = vec2(fbm(p * 1.2 + 2.2 * q + vec2(1.7, 9.2) + t * .08),
                    fbm(p * 1.2 + 2.2 * q + vec2(8.3, 2.8) - t * .07));

      float diag = dot(uv, normalize(vec2(1., .72)));
      float x = diag * .8 + (w.x - .5) * .7 + (q.y - .5) * .3;
      vec3 col = ramp(x);

      // the two soft radial glows from the Figma fill, set drifting
      vec2 g1 = vec2(.07, .12) + (w - .5) * .25;
      vec2 g2 = vec2(.58, .40) + (q - .5) * .35;
      col = mix(col, C4, .55 * smoothstep(.75, 0., length((uv - g1) * vec2(1.4, 1.6))));
      col = mix(col, C1, .5  * smoothstep(.6,  0., length((uv - g2) * vec2(1., 1.3))));

      // light catching the crest of the flow
      col += .06 * smoothstep(.55, .8, w.y) * (1. - fall * .5);
      col += fall * .05;

      col += (hash(gl_FragCoord.xy + fract(t)) - .5) * .022; // fine grain, avoids banding
      gl_FragColor = vec4(col, 1.);
    }`;

  function makeFluid(canvas, seed) {
    const gl = canvas.getContext('webgl', { antialias: false, premultipliedAlpha: false, powerPreference: 'low-power' });
    if (!gl) return null;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = n => gl.getUniformLocation(prog, n);
    const U = { res: u('uRes'), time: u('uTime'), mouse: u('uMouse'), hover: u('uHover'), seed: u('uSeed') };
    gl.uniform1f(U.seed, seed);

    const host = canvas.closest('[data-fluid-host]') || canvas.parentElement;
    const st = { mx: .55, my: .45, tx: .55, ty: .45, h: 0, th: 0, visible: true, t0: performance.now() };

    function draw(t) {
      gl.uniform1f(U.time, t);
      gl.uniform2f(U.mouse, st.mx, st.my);
      gl.uniform1f(U.hover, st.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5) * .75; // soft gradient: render below native res
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(U.res, canvas.width, canvas.height);
      draw((performance.now() - st.t0) / 1000);
    };
    const ro = new ResizeObserver(resize); ro.observe(canvas);
    const onMove = e => {
      const r = host.getBoundingClientRect();
      st.tx = (e.clientX - r.left) / r.width; st.ty = (e.clientY - r.top) / r.height; st.th = 1;
    };
    const onLeave = () => { st.th = 0; };
    host.addEventListener('pointermove', onMove);
    host.addEventListener('pointerleave', onLeave);
    const vo = new IntersectionObserver(([en]) => { st.visible = en.isIntersecting; }, { rootMargin: '100px' });
    vo.observe(canvas);
    canvas.classList.add('is-live');

    return {
      tick(now) {
        if (!st.visible) return;
        st.mx += (st.tx - st.mx) * .05; st.my += (st.ty - st.my) * .05; st.h += (st.th - st.h) * .04;
        draw((now - st.t0) / 1000);
      },
      destroy() {
        ro.disconnect(); vo.disconnect();
        host.removeEventListener('pointermove', onMove);
        host.removeEventListener('pointerleave', onLeave);
        const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext();
        const fresh = canvas.cloneNode(false); fresh.classList.remove('is-live');
        canvas.replaceWith(fresh);
      }
    };
  }

  // Only canvases on screen-able (non-hidden) views hold a WebGL context.
  const live = new Map();
  let seedN = 0;
  function syncFluids() {
    live.forEach((f, c) => { if (!c.isConnected || !c.getClientRects().length) { f.destroy(); live.delete(c); } });
    document.querySelectorAll('canvas.fluid').forEach(c => {
      if (live.has(c) || !c.getClientRects().length) return;
      const f = makeFluid(c, (seedN++ % 7) * 17.3);
      if (f) live.set(c, f);
    });
  }
  syncFluids();
  if (!reduced) {
    const loop = now => { live.forEach(f => f.tick(now)); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  /* ======================================================================
     2. HERO LOAD SEQUENCE
     ====================================================================== */
  // Split [data-split] text into masked words
  document.querySelectorAll('[data-split]').forEach(el => {
    const base = parseFloat(el.dataset.split) || 0;
    const words = el.textContent.trim().split(/\s+/);
    el.textContent = '';
    words.forEach((w, i) => {
      const m = document.createElement('span');
      m.className = 'mask';
      const s = document.createElement('span');
      s.textContent = w;
      s.style.setProperty('--d', `${base + i * 0.07}s`);
      m.appendChild(s);
      el.appendChild(m);
      if (i < words.length - 1) el.appendChild(document.createTextNode(' '));
    });
  });

  // Typing headline on home ("crafting clear digital experiences|")
  function startTyping(el) {
    const text = el.dataset.type, out = el.querySelector('.typed');
    const run = (el._run || 0) + 1; el._run = run;
    if (reduced) { out.textContent = text; return; }
    out.textContent = '';
    let i = 0;
    const step = () => {
      if (el._run !== run) return;
      out.textContent = text.slice(0, ++i);
      if (i < text.length) setTimeout(step, text[i - 1] === ' ' ? 110 : 45 + Math.random() * 45);
    };
    setTimeout(step, 700);
  }
  document.querySelectorAll('[data-type]').forEach(el => { if (el.getClientRects().length) startTyping(el); });

  // Called by the in-page router (artifact build) whenever a view becomes visible
  window.onViewShown = view => {
    syncFluids();
    view.querySelectorAll('[data-type]').forEach(startTyping);
  };

  requestAnimationFrame(() => document.documentElement.classList.add('is-loaded'));

  /* ======================================================================
     3. SCROLL BEHAVIOUR
     ====================================================================== */
  // Reveal on scroll; children of [data-stagger] get cascading delays
  document.querySelectorAll('[data-stagger]').forEach(group => {
    [...group.children].forEach((c, i) => {
      c.classList.add('reveal');
      c.style.setProperty('--d', `${i * 0.09}s`);
    });
  });
  const io = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      if (e.target.matches('[data-count]')) countUp(e.target);
      io.unobserve(e.target);
    });
  }, { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.reveal, [data-count], .rule-grow').forEach(el => io.observe(el));
  document.querySelectorAll('[data-split]').forEach(el => { if (!el.closest('.hero, .reveal')) io.observe(el); });

  // Counters: "80%", "500+", "11+", "6"
  function countUp(el) {
    const raw = el.textContent.trim();
    const m = raw.match(/^([\d.]+)(.*)$/);
    if (!m || reduced) return;
    const target = parseFloat(m[1]), suffix = m[2], dec = (m[1].split('.')[1] || '').length;
    const dur = 1600, t0 = performance.now();
    const frame = now => {
      const p = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - p, 4);
      el.textContent = (target * e).toFixed(dec) + suffix;
      if (p < 1) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  // Gentle parallax on screenshots inside gallery panels
  const para = [...document.querySelectorAll('.panel > .preview, .panel > .crop, .panel > div > .preview')];
  if (para.length && !reduced) {
    let ticking = false;
    const update = () => {
      const vh = window.innerHeight;
      para.forEach(el => {
        const r = el.closest('.panel').getBoundingClientRect();
        if (r.bottom < 0 || r.top > vh) return;
        const p = (r.top + r.height / 2 - vh / 2) / vh; // -1 … 1
        el.style.transform = `translate3d(0, ${(p * -16).toFixed(2)}px, 0)`;
      });
      ticking = false;
    };
    window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    update();
  }

  // Drag-to-scroll for the horizontal process / quote tracks
  document.querySelectorAll('.h-scroll').forEach(sc => {
    let down = false, sx = 0, sl = 0, moved = false;
    sc.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse') return;
      down = true; moved = false; sx = e.clientX; sl = sc.scrollLeft;
    });
    window.addEventListener('pointermove', e => {
      if (!down || sc.scrollWidth <= sc.clientWidth + 1) return;
      const dx = e.clientX - sx;
      if (Math.abs(dx) > 4) { moved = true; sc.classList.add('dragging'); }
      sc.scrollLeft = sl - dx;
    });
    window.addEventListener('pointerup', () => { down = false; sc.classList.remove('dragging'); });
    sc.addEventListener('click', e => { if (moved) e.preventDefault(); }, true);
  });

  // Magnetic "about me" pill
  document.querySelectorAll('[data-magnetic]').forEach(btn => {
    if (reduced || !window.matchMedia('(hover: hover)').matches) return;
    btn.addEventListener('pointermove', e => {
      const r = btn.getBoundingClientRect();
      const x = (e.clientX - r.left - r.width / 2) * .18;
      const y = (e.clientY - r.top - r.height / 2) * .25;
      btn.style.transform = `translate(${x}px, ${y}px)`;
    });
    btn.addEventListener('pointerleave', () => { btn.style.transform = ''; });
  });

  // Soft fade between pages
  document.querySelectorAll('a[href$=".html"], a[href*=".html#"]').forEach(a => {
    a.addEventListener('click', e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || a.target === '_blank' || reduced) return;
      const url = new URL(a.href, location.href);
      if (url.pathname === location.pathname) return;
      e.preventDefault();
      document.body.classList.add('leaving');
      setTimeout(() => { location.href = a.href; }, 320);
    });
  });
  window.addEventListener('pageshow', e => { if (e.persisted) document.body.classList.remove('leaving'); });
})();
