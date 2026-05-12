import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useEmotion } from "@/context/EmotionContext";

// Particle entity. Vanilla Three.js (avoids R3F + visual-edits conflict).
// Supports 4 shapes: orb (sphere), face, robot, eye. Touch triggers a ripple.
const PARTICLE_COUNT = 1600;

// Generate base unit positions (one per particle) for a given shape.
function generateBase(shape) {
  const base = new Float32Array(PARTICLE_COUNT * 3);
  const rnd = (s) => {
    // deterministic-ish small variation
    const x = Math.sin(s * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  };

  if (shape === "face") {
    // Face = circular face outline + eyes + smile.
    // Split: 50% face oval, 20% each eye (40% total), 10% smile.
    let i = 0;
    const oval = Math.floor(PARTICLE_COUNT * 0.5);
    for (let k = 0; k < oval; k++, i++) {
      const a = (k / oval) * Math.PI * 2;
      const r = 1.0 + (rnd(k) - 0.5) * 0.05;
      base[i * 3] = Math.cos(a) * r * 0.95;          // x
      base[i * 3 + 1] = Math.sin(a) * r * 1.05;      // y (slightly taller oval)
      base[i * 3 + 2] = (rnd(k + 9) - 0.5) * 0.15;   // z
    }
    const eye = Math.floor(PARTICLE_COUNT * 0.2);
    for (let side = -1; side <= 1; side += 2) {
      for (let k = 0; k < eye; k++, i++) {
        // disc cluster
        const r = Math.sqrt(rnd(k + (side + 1) * 100)) * 0.16;
        const a = rnd(k + (side + 1) * 200) * Math.PI * 2;
        base[i * 3] = side * 0.35 + Math.cos(a) * r;
        base[i * 3 + 1] = 0.25 + Math.sin(a) * r;
        base[i * 3 + 2] = 0.05;
      }
    }
    // Smile: arc from -0.45 to 0.45, y = -0.4 + (1 - cos)*0.15
    while (i < PARTICLE_COUNT) {
      const k = i;
      const t = (k % 200) / 200;
      const a = -Math.PI * 0.85 + t * Math.PI * 0.7;
      base[i * 3] = Math.cos(a) * 0.55;
      base[i * 3 + 1] = Math.sin(a) * 0.45 - 0.1;
      base[i * 3 + 2] = 0.05 + (rnd(k) - 0.5) * 0.04;
      i++;
    }
    return base;
  }

  if (shape === "robot") {
    // Robot = head (cube outline) + antenna + 2 eyes
    let i = 0;
    const cube = Math.floor(PARTICLE_COUNT * 0.6);
    // distribute particles on cube edges
    const edgesPerSide = 12;
    for (let k = 0; k < cube; k++, i++) {
      const edge = k % edgesPerSide;
      const t = (Math.floor(k / edgesPerSide) % 50) / 50 + (rnd(k) - 0.5) * 0.02;
      const u = -0.7 + t * 1.4;
      // 12 edges of a cube
      const v = 0.7, w = 0.7;
      const edges = [
        [u, v, v], [u, v, -v], [u, -v, v], [u, -v, -v],
        [v, u, v], [v, u, -v], [-v, u, v], [-v, u, -v],
        [v, v, u], [v, -v, u], [-v, v, u], [-v, -v, u],
      ];
      const e = edges[edge];
      base[i * 3] = e[0];
      base[i * 3 + 1] = e[1];
      base[i * 3 + 2] = e[2];
    }
    // Antenna line up
    const ant = Math.floor(PARTICLE_COUNT * 0.1);
    for (let k = 0; k < ant; k++, i++) {
      base[i * 3] = (rnd(k) - 0.5) * 0.04;
      base[i * 3 + 1] = 0.75 + (k / ant) * 0.35;
      base[i * 3 + 2] = 0;
    }
    // Antenna tip ball
    const tip = Math.floor(PARTICLE_COUNT * 0.05);
    for (let k = 0; k < tip; k++, i++) {
      const a = rnd(k) * Math.PI * 2;
      const b = (rnd(k + 50) - 0.5) * Math.PI;
      const r = 0.08;
      base[i * 3] = Math.cos(a) * Math.cos(b) * r;
      base[i * 3 + 1] = 1.1 + Math.sin(b) * r;
      base[i * 3 + 2] = Math.sin(a) * Math.cos(b) * r;
    }
    // Eyes (2 horizontal slits)
    while (i < PARTICLE_COUNT) {
      const k = i;
      const t = rnd(k);
      const side = rnd(k + 7) > 0.5 ? 1 : -1;
      base[i * 3] = side * 0.30 + (t - 0.5) * 0.25;
      base[i * 3 + 1] = 0.15 + (rnd(k + 13) - 0.5) * 0.08;
      base[i * 3 + 2] = 0.71 + (rnd(k + 19) - 0.5) * 0.02;
      i++;
    }
    return base;
  }

  if (shape === "eye") {
    // Eye = outer almond shape + iris ring + pupil
    let i = 0;
    const outer = Math.floor(PARTICLE_COUNT * 0.45);
    for (let k = 0; k < outer; k++, i++) {
      const a = (k / outer) * Math.PI * 2;
      // almond eye shape: wider on x, tighter on y
      const r = 1.0 + (rnd(k) - 0.5) * 0.04;
      base[i * 3] = Math.cos(a) * r * 1.2;
      base[i * 3 + 1] = Math.sin(a) * r * 0.55;
      base[i * 3 + 2] = (rnd(k + 7) - 0.5) * 0.08;
    }
    const iris = Math.floor(PARTICLE_COUNT * 0.35);
    for (let k = 0; k < iris; k++, i++) {
      const a = (k / iris) * Math.PI * 2;
      const r = 0.45 + (rnd(k) - 0.5) * 0.05;
      base[i * 3] = Math.cos(a) * r;
      base[i * 3 + 1] = Math.sin(a) * r;
      base[i * 3 + 2] = 0.12;
    }
    // pupil cluster
    while (i < PARTICLE_COUNT) {
      const k = i;
      const r = Math.sqrt(rnd(k)) * 0.18;
      const a = rnd(k + 50) * Math.PI * 2;
      base[i * 3] = Math.cos(a) * r;
      base[i * 3 + 1] = Math.sin(a) * r;
      base[i * 3 + 2] = 0.18;
      i++;
    }
    return base;
  }

  if (shape === "heart") {
    // Heart parametric curve (x = 16 sin³t, y = 13 cos t − 5 cos 2t − 2 cos 3t − cos 4t).
    // Mix outline (~50%) + interior fill (~50%) so it reads solid at small sizes.
    const SCALE = 1 / 17;
    let i = 0;
    const outline = Math.floor(PARTICLE_COUNT * 0.55);
    for (let k = 0; k < outline; k++, i++) {
      const a = (k / outline) * Math.PI * 2;
      const x = 16 * Math.pow(Math.sin(a), 3);
      const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
      base[i * 3]     = x * SCALE + (rnd(k) - 0.5) * 0.03;
      base[i * 3 + 1] = y * SCALE + (rnd(k + 9) - 0.5) * 0.03;
      base[i * 3 + 2] = (rnd(k + 17) - 0.5) * 0.12;
    }
    // Interior fill by rejection sampling
    while (i < PARTICLE_COUNT) {
      const u = (rnd(i * 0.97) - 0.5) * 2.2;       // x in [-1.1, 1.1]
      const v = (rnd(i * 1.31) - 0.4) * 2.0;        // y in [-0.8, 1.2]
      // Heart implicit eq: (x² + y² − 1)³ − x² y³ ≤ 0
      const lhs = Math.pow(u * u + v * v - 1, 3) - u * u * v * v * v;
      if (lhs <= 0) {
        base[i * 3]     = u;
        base[i * 3 + 1] = v;
        base[i * 3 + 2] = (rnd(i + 33) - 0.5) * 0.18;
        i++;
      } else {
        // No advance — try another sample; but cap to avoid infinite loop
        const fallbackA = rnd(i + 77) * Math.PI * 2;
        const fallbackR = rnd(i + 88) * 0.5;
        base[i * 3]     = Math.cos(fallbackA) * fallbackR;
        base[i * 3 + 1] = Math.sin(fallbackA) * fallbackR + 0.1;
        base[i * 3 + 2] = (rnd(i + 99) - 0.5) * 0.15;
        i++;
      }
    }
    return base;
  }

  if (shape === "flame") {
    // Flame = teardrop (wider at base, pointed top). Parametric: x = sin(t)·width, y = -cos(t)·height + taper
    let i = 0;
    const outline = Math.floor(PARTICLE_COUNT * 0.5);
    for (let k = 0; k < outline; k++, i++) {
      const t = (k / outline) * Math.PI * 2;
      // Width tapers from 1 at bottom to 0 at top via (1 − (y+1)/2)
      const yRaw = Math.cos(t);            // [-1, 1]
      const y = -yRaw;                      // flip so top is +y
      const taper = Math.pow(1 - (y + 1) / 2.2, 1.5); // narrower upward
      const x = Math.sin(t) * 0.7 * taper;
      base[i * 3]     = x + (rnd(k) - 0.5) * 0.04;
      base[i * 3 + 1] = y * 1.1 + (rnd(k + 5) - 0.5) * 0.04;
      base[i * 3 + 2] = (rnd(k + 19) - 0.5) * 0.18;
    }
    // Inner core particles (concentrated mass)
    while (i < PARTICLE_COUNT) {
      const k = i;
      const yR = -0.7 + rnd(k + 41) * 1.8;
      const taper = Math.pow(1 - (yR + 1) / 2.2, 1.5);
      const xR = (rnd(k + 73) - 0.5) * 1.4 * taper;
      base[i * 3]     = xR;
      base[i * 3 + 1] = yR;
      base[i * 3 + 2] = (rnd(k + 91) - 0.5) * 0.18;
      i++;
    }
    return base;
  }

  if (shape === "crystal") {
    // Crystal = octahedron (diamond) edges + sparse interior.
    // 6 vertices: (±1,0,0), (0,±1,0), (0,0,±1). 12 edges.
    const verts = [
      [ 1, 0, 0], [-1, 0, 0],
      [ 0, 1, 0], [ 0,-1, 0],
      [ 0, 0, 1], [ 0, 0,-1],
    ];
    // Edges connect each axis-pos vertex to all non-opposite vertices (forming faces)
    const edges = [
      [0,2],[0,3],[0,4],[0,5],
      [1,2],[1,3],[1,4],[1,5],
      [2,4],[2,5],[3,4],[3,5],
    ];
    let i = 0;
    const edgeQuota = Math.floor(PARTICLE_COUNT * 0.7);
    for (let k = 0; k < edgeQuota; k++, i++) {
      const e = edges[k % edges.length];
      const v0 = verts[e[0]];
      const v1 = verts[e[1]];
      const t = ((Math.floor(k / edges.length)) / Math.ceil(edgeQuota / edges.length)) + (rnd(k) - 0.5) * 0.04;
      const tt = Math.max(0, Math.min(1, t));
      base[i * 3]     = v0[0] * (1 - tt) + v1[0] * tt;
      base[i * 3 + 1] = v0[1] * (1 - tt) + v1[1] * tt;
      base[i * 3 + 2] = v0[2] * (1 - tt) + v1[2] * tt;
    }
    // Vertex glow clusters (highlight tips)
    const tipQuota = Math.floor(PARTICLE_COUNT * 0.15);
    for (let k = 0; k < tipQuota; k++, i++) {
      const v = verts[k % verts.length];
      const r = rnd(k + 5) * 0.08;
      const a = rnd(k + 11) * Math.PI * 2;
      base[i * 3]     = v[0] + Math.cos(a) * r * 0.5;
      base[i * 3 + 1] = v[1] + Math.sin(a) * r * 0.5;
      base[i * 3 + 2] = v[2] + (rnd(k + 17) - 0.5) * r;
    }
    // Sparse interior haze
    while (i < PARTICLE_COUNT) {
      const k = i;
      const a = rnd(k + 22) * Math.PI * 2;
      const b = (rnd(k + 33) - 0.5) * Math.PI;
      const r = rnd(k + 44) * 0.4;
      base[i * 3]     = Math.cos(a) * Math.cos(b) * r;
      base[i * 3 + 1] = Math.sin(b) * r;
      base[i * 3 + 2] = Math.sin(a) * Math.cos(b) * r;
      i++;
    }
    return base;
  }

  // Default: orb (Fibonacci sphere)
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let k = 0; k < PARTICLE_COUNT; k++) {
    const y = 1 - (k / (PARTICLE_COUNT - 1)) * 2;
    const radius = Math.sqrt(1 - y * y);
    const theta = golden * k;
    base[k * 3] = Math.cos(theta) * radius;
    base[k * 3 + 1] = y;
    base[k * 3 + 2] = Math.sin(theta) * radius;
  }
  return base;
}

export default function Orb({ size = 280, shape = "orb", interactive = true }) {
  const containerRef = useRef(null);
  const stateRef = useRef({
    targetColor: new THREE.Color("#00F0FF"),
    targetSecondary: new THREE.Color("#0080FF"),
    speed: 0.5,
    amp: 0.06,
    emotion: "neutral",
    rippleStart: -10,
    rippleStrength: 0,
    shape: shape,
    morphProgress: 1, // 0 -> from -> to | 1 -> at target
    fromBase: null,
    toBase: null,
  });
  const { palette, emotion } = useEmotion();

  useEffect(() => {
    stateRef.current.targetColor.set(palette.primary);
    stateRef.current.targetSecondary.set(palette.secondary);
    // Per-emotion rhythm profile:
    //   speed       = global motion factor (rotation + drift)
    //   amp         = base radial breathing amplitude
    //   breathHz    = base breathing frequency multiplier
    //   heartbeat   = adds a sharp double-thump (true) on top of the breath
    //   vibrate     = adds high-freq low-amp tremor (excited / nervous look)
    //   heartHz     = heart beat rate (only used when heartbeat=true)
    const profile = {
      neutral:    { speed: 0.5,  amp: 0.06, breathHz: 1.0, heartbeat: false, vibrate: false, heartHz: 1.0 },
      feliz:      { speed: 1.1,  amp: 0.10, breathHz: 1.6, heartbeat: false, vibrate: true,  heartHz: 1.2 },
      romantica:  { speed: 0.6,  amp: 0.08, breathHz: 1.0, heartbeat: true,  vibrate: false, heartHz: 1.2 }, // latido suave
      triste:     { speed: 0.25, amp: 0.05, breathHz: 0.35, heartbeat: false, vibrate: false, heartHz: 0.8 }, // respiración lenta y profunda
      filosofica: { speed: 0.4,  amp: 0.09, breathHz: 0.55, heartbeat: false, vibrate: false, heartHz: 1.0 },
      tecnica:    { speed: 0.9,  amp: 0.04, breathHz: 1.1, heartbeat: false, vibrate: false, heartHz: 1.0 }, // estable / preciso
      tensa:      { speed: 1.4,  amp: 0.13, breathHz: 2.4, heartbeat: true,  vibrate: true,  heartHz: 2.4 }, // latido rápido + tremor
    };
    const p = profile[emotion] || profile.neutral;
    stateRef.current.speed = p.speed;
    stateRef.current.amp = p.amp;
    stateRef.current.breathHz = p.breathHz;
    stateRef.current.heartbeat = p.heartbeat;
    stateRef.current.vibrate = p.vibrate;
    stateRef.current.heartHz = p.heartHz;
    stateRef.current.emotion = emotion;
  }, [palette.primary, palette.secondary, emotion]);

  // Trigger morph when shape changes
  useEffect(() => {
    const s = stateRef.current;
    if (s.shape !== shape) {
      s.fromBase = s.toBase ? s.toBase.slice() : generateBase(s.shape);
      s.toBase = generateBase(shape);
      s.morphProgress = 0;
      s.shape = shape;
    }
  }, [shape]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0, 3.4);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(size, size);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    // ----- Particle positions -----
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const phases = new Float32Array(PARTICLE_COUNT);
    const sizes = new Float32Array(PARTICLE_COUNT);
    const initialBase = generateBase(stateRef.current.shape);
    stateRef.current.toBase = initialBase;
    stateRef.current.fromBase = initialBase.slice();
    stateRef.current.morphProgress = 1;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      positions[i * 3] = initialBase[i * 3];
      positions[i * 3 + 1] = initialBase[i * 3 + 1];
      positions[i * 3 + 2] = initialBase[i * 3 + 2];
      phases[i] = Math.random() * Math.PI * 2;
      sizes[i] = 0.6 + Math.random() * 1.4;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));

    const makeSprite = () => {
      const c = document.createElement("canvas");
      c.width = c.height = 64;
      const ctx = c.getContext("2d");
      const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, "rgba(255,255,255,1)");
      grad.addColorStop(0.4, "rgba(255,255,255,0.6)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(c);
      tex.needsUpdate = true;
      return tex;
    };
    const sprite = makeSprite();

    const material = new THREE.PointsMaterial({
      size: 0.045,
      map: sprite,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: new THREE.Color(0x00f0ff),
      sizeAttenuation: true,
    });

    const points = new THREE.Points(geometry, material);
    scene.add(points);

    const coreGeo = new THREE.SphereGeometry(0.55, 32, 32);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    scene.add(core);

    const haloGeo = new THREE.SphereGeometry(1.25, 32, 32);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x0080ff,
      transparent: true,
      opacity: 0.06,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    scene.add(halo);

    let rafId;
    const clock = new THREE.Clock();
    const posAttr = geometry.getAttribute("position");

    // Touch / click → ripple
    const triggerRipple = () => {
      const t = clock.getElapsedTime();
      stateRef.current.rippleStart = t;
      stateRef.current.rippleStrength = 1;
    };

    if (interactive) {
      renderer.domElement.style.cursor = "pointer";
      renderer.domElement.addEventListener("pointerdown", triggerRipple);
    }

    const animate = () => {
      const t = clock.getElapsedTime();
      const s = stateRef.current;
      const { targetColor, targetSecondary, speed, amp, breathHz, heartbeat, vibrate, heartHz, rippleStart } = s;

      // Morph progress (~1.8s to interpolate between shapes)
      if (s.morphProgress < 1) {
        s.morphProgress = Math.min(1, s.morphProgress + 0.011);
      }
      const mp = s.morphProgress;
      const eased = mp < 0.5 ? 2 * mp * mp : 1 - Math.pow(-2 * mp + 2, 2) / 2;

      // Ripple: short-lived shockwave (≈1.5s)
      const rt = t - rippleStart;
      const ripActive = rt >= 0 && rt < 1.5;
      const ripple = ripActive ? Math.sin(rt * 9) * Math.exp(-rt * 2.4) * 0.25 : 0;

      // Heartbeat: short double-thump every (1 / heartHz) seconds.
      // beatPhase: 0..1 within each cycle. Add an exponential burst at 0 and at 0.2.
      let heart = 0;
      if (heartbeat) {
        const cycle = 1 / Math.max(0.1, heartHz);
        const beatPhase = (t % cycle) / cycle;          // 0..1
        const thump1 = Math.exp(-beatPhase * 22) * 1.0;
        const thump2 = Math.exp(-Math.abs(beatPhase - 0.18) * 26) * 0.6;
        heart = (thump1 + thump2) * amp * 0.9;
      }

      // Vibrate: high-freq tremor (small radial jitter)
      const tremorAmp = vibrate ? amp * 0.35 : 0;

      const fromBase = s.fromBase;
      const toBase = s.toBase;
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const i3 = i * 3;
        const bx = fromBase[i3]     * (1 - eased) + toBase[i3]     * eased;
        const by = fromBase[i3 + 1] * (1 - eased) + toBase[i3 + 1] * eased;
        const bz = fromBase[i3 + 2] * (1 - eased) + toBase[i3 + 2] * eased;
        const phase = phases[i];

        // Base radial breathing — frequency from breathHz, amplitude from amp
        const pulse = Math.sin(t * breathHz * 1.8 + phase) * amp;
        // Tangential drift (rotation around local axis)
        const drift = t * speed * 0.15 + phase * 0.05;
        const cosD = Math.cos(drift * 0.5);
        const sinD = Math.sin(drift * 0.5);
        const dx = bx * cosD - bz * sinD;
        const dz = bx * sinD + bz * cosD;
        // Secondary ripple for liveliness
        const wave = Math.sin(t * breathHz * 2.4 + phase * 1.7) * amp * 0.4;
        // Per-particle tremor (deterministic via phase so it's smooth)
        const tremor = tremorAmp ? Math.sin(t * 28 + phase * 9.7) * tremorAmp : 0;

        const r = 1 + pulse + wave + heart + ripple + tremor;

        positions[i3]     = dx * r;
        positions[i3 + 1] = by * r;
        positions[i3 + 2] = dz * r;
      }
      posAttr.needsUpdate = true;

      // Slow color transition (~4-5s)
      material.color.lerp(targetColor, 0.008);
      coreMat.color.lerp(targetColor, 0.008);
      haloMat.color.lerp(targetSecondary, 0.008);

      // Global rotation (gentler for non-orb shapes)
      const rotMul = s.shape === "orb" ? 1 : 0.25;
      points.rotation.y = t * 0.08 * speed * rotMul;
      points.rotation.x = Math.sin(t * 0.15 * speed) * 0.15 * rotMul;

      // Halo breathing + heart + ripple
      const haloPulse = 1 + Math.sin(t * breathHz * 1.1) * 0.05 + heart * 0.6
        + (ripActive ? Math.exp(-rt * 2.2) * 0.18 : 0);
      halo.scale.setScalar(haloPulse);
      coreMat.opacity = 0.16 + Math.sin(t * breathHz * 1.5) * 0.04 + heart * 0.5
        + (ripActive ? Math.exp(-rt * 2.5) * 0.15 : 0);

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      if (interactive) renderer.domElement.removeEventListener("pointerdown", triggerRipple);
      try { container.removeChild(renderer.domElement); } catch (e) { /* ignore */ }
      geometry.dispose();
      material.dispose();
      sprite.dispose();
      coreGeo.dispose(); coreMat.dispose();
      haloGeo.dispose(); haloMat.dispose();
      renderer.dispose();
    };
  }, [size, interactive]);

  return (
    <div
      ref={containerRef}
      style={{ width: size, height: size, pointerEvents: interactive ? "auto" : "none", touchAction: "manipulation" }}
      data-testid="blue-orb"
      data-shape={shape}
    />
  );
}
