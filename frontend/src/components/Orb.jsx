import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useEmotion } from "@/context/EmotionContext";

// Vanilla Three.js orb (avoids R3F + visual-edits babel plugin conflict on lowercase intrinsics)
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

  // Update target on emotion change
  useEffect(() => {
    stateRef.current.targetColor.set(palette.primary);
    stateRef.current.targetSecondary.set(palette.secondary);
    const speedMap = { neutral: 0.5, feliz: 1.1, romantica: 0.6, triste: 0.25, filosofica: 0.4, tecnica: 0.9, tensa: 1.4 };
    const ampMap = { neutral: 0.06, feliz: 0.12, romantica: 0.08, triste: 0.04, filosofica: 0.10, tecnica: 0.05, tensa: 0.14 };
    stateRef.current.speed = speedMap[emotion] ?? 0.5;
    stateRef.current.amp = ampMap[emotion] ?? 0.06;
    stateRef.current.emotion = emotion;
  }, [palette.primary, palette.secondary, emotion]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0, 3.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(size, size);
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    // Lights
    scene.add(new THREE.AmbientLight(0xffffff, 0.3));
    const light1 = new THREE.PointLight(0x00f0ff, 2, 100);
    light1.position.set(3, 3, 4);
    scene.add(light1);
    const light2 = new THREE.PointLight(0x0080ff, 1.4, 100);
    light2.position.set(-3, -2, 2);
    scene.add(light2);

    // Outer glow
    const glowGeo = new THREE.SphereGeometry(1, 32, 32);
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff, transparent: true, opacity: 0.18,
    });
    const glow = new THREE.Mesh(glowGeo, glowMat);
    glow.scale.setScalar(1.7);
    scene.add(glow);

    // Core orb
    const coreGeo = new THREE.IcosahedronGeometry(1, 6);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: 0x0080ff,
      emissiveIntensity: 0.9,
      roughness: 0.25,
      metalness: 0.4,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    scene.add(core);

    // Inner wireframe
    const wireGeo = new THREE.IcosahedronGeometry(0.78, 2);
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x00f0ff, wireframe: true, transparent: true, opacity: 0.45,
    });
    const wire = new THREE.Mesh(wireGeo, wireMat);
    scene.add(wire);

    let rafId;
    const clock = new THREE.Clock();
    const animate = () => {
      const t = clock.getElapsedTime();
      const { targetColor, targetSecondary, speed, amp } = stateRef.current;

      core.rotation.x = t * 0.15 * speed;
      core.rotation.y = t * 0.20 * speed;
      const breath = 1 + Math.sin(t * speed * 1.2) * amp;
      core.scale.setScalar(breath);

      coreMat.color.lerp(targetColor, 0.04);
      coreMat.emissive.lerp(targetSecondary, 0.04);
      wireMat.color.lerp(targetColor, 0.06);

      const pulse = 1.7 + Math.sin(t * speed * 1.5) * 0.15;
      glow.scale.setScalar(pulse);
      glowMat.color.lerp(targetColor, 0.05);
      glowMat.opacity = 0.18 + Math.sin(t * speed) * 0.05;

      light1.color.lerp(targetColor, 0.05);
      light2.color.lerp(targetSecondary, 0.05);

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      try { container.removeChild(renderer.domElement); } catch (e) { /* ignore */ }
      coreGeo.dispose(); coreMat.dispose();
      glowGeo.dispose(); glowMat.dispose();
      wireGeo.dispose(); wireMat.dispose();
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
