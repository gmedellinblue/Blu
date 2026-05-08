import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useEmotion } from "@/context/EmotionContext";

// Particle entity moving in spherical form. Vanilla Three.js (avoids R3F + visual-edits conflict).
export default function Orb({ size = 280 }) {
  const containerRef = useRef(null);
  const stateRef = useRef({
    targetColor: new THREE.Color("#00F0FF"),
    targetSecondary: new THREE.Color("#0080FF"),
    speed: 0.5,
    amp: 0.06,
    emotion: "neutral",
  });
  const { palette, emotion } = useEmotion();

  useEffect(() => {
    stateRef.current.targetColor.set(palette.primary);
    stateRef.current.targetSecondary.set(palette.secondary);
    const speedMap = { neutral: 0.5, feliz: 1.1, romantica: 0.6, triste: 0.25, filosofica: 0.4, tecnica: 0.9, tensa: 1.4 };
    const ampMap = { neutral: 0.06, feliz: 0.10, romantica: 0.07, triste: 0.04, filosofica: 0.09, tecnica: 0.05, tensa: 0.13 };
    stateRef.current.speed = speedMap[emotion] ?? 0.5;
    stateRef.current.amp = ampMap[emotion] ?? 0.06;
    stateRef.current.emotion = emotion;
  }, [palette.primary, palette.secondary, emotion]);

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

    // ----- Particle sphere -----
    const PARTICLE_COUNT = 1400;
    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const basePositions = new Float32Array(PARTICLE_COUNT * 3); // unit-sphere base direction
    const phases = new Float32Array(PARTICLE_COUNT); // per-particle phase offset
    const sizes = new Float32Array(PARTICLE_COUNT);

    // Fibonacci sphere distribution for even spacing
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const y = 1 - (i / (PARTICLE_COUNT - 1)) * 2;
      const radius = Math.sqrt(1 - y * y);
      const theta = golden * i;
      const x = Math.cos(theta) * radius;
      const z = Math.sin(theta) * radius;
      basePositions[i * 3] = x;
      basePositions[i * 3 + 1] = y;
      basePositions[i * 3 + 2] = z;
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      phases[i] = Math.random() * Math.PI * 2;
      sizes[i] = 0.6 + Math.random() * 1.4;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));

    // Soft circular sprite texture (radial gradient → smooth disc)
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

    // Inner core glow (small soft sphere for body presence)
    const coreGeo = new THREE.SphereGeometry(0.55, 32, 32);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff,
      transparent: true,
      opacity: 0.18,
      blending: THREE.AdditiveBlending,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    scene.add(core);

    // Outer halo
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

    const animate = () => {
      const t = clock.getElapsedTime();
      const { targetColor, targetSecondary, speed, amp } = stateRef.current;

      // Particle motion: noise-like radial breathing + slight orbital drift on sphere
      // Each particle stays near its base direction but radius oscillates -> "spherical entity"
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const i3 = i * 3;
        const bx = basePositions[i3];
        const by = basePositions[i3 + 1];
        const bz = basePositions[i3 + 2];
        const phase = phases[i];

        // Radial pulse (different frequencies per particle for organic feel)
        const pulse = Math.sin(t * speed * 1.8 + phase) * amp;
        // Tangential drift: rotate base direction slowly around its local axis
        const drift = t * speed * 0.15 + phase * 0.05;
        const cosD = Math.cos(drift * 0.5);
        const sinD = Math.sin(drift * 0.5);
        const dx = bx * cosD - bz * sinD;
        const dz = bx * sinD + bz * cosD;
        // Add a small per-axis ripple for liveliness
        const ripple = Math.sin(t * speed * 2.4 + phase * 1.7) * amp * 0.4;
        const r = 1 + pulse + ripple;

        positions[i3] = dx * r;
        positions[i3 + 1] = by * r;
        positions[i3 + 2] = dz * r;
      }
      posAttr.needsUpdate = true;

      // Smooth color transition
      material.color.lerp(targetColor, 0.05);
      coreMat.color.lerp(targetColor, 0.05);
      haloMat.color.lerp(targetSecondary, 0.05);

      // Global rotation
      points.rotation.y = t * 0.08 * speed;
      points.rotation.x = Math.sin(t * 0.15 * speed) * 0.15;

      // Halo breathing
      const haloPulse = 1 + Math.sin(t * speed * 1.1) * 0.05;
      halo.scale.setScalar(haloPulse);
      coreMat.opacity = 0.16 + Math.sin(t * speed * 1.5) * 0.04;

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      try { container.removeChild(renderer.domElement); } catch (e) { /* ignore */ }
      geometry.dispose();
      material.dispose();
      sprite.dispose();
      coreGeo.dispose(); coreMat.dispose();
      haloGeo.dispose(); haloMat.dispose();
      renderer.dispose();
    };
  }, [size]);

  return (
    <div
      ref={containerRef}
      style={{ width: size, height: size, pointerEvents: "none" }}
      data-testid="blue-orb"
    />
  );
}
