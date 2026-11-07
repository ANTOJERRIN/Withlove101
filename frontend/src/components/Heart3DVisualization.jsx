import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";

const COLORS = { low: 0x24a585, moderate: 0xd6a236, high: 0xd56c65, neutral: 0x899f8d };

export default function Heart3DVisualization({ riskLevel }) {
  const host = useRef(null);
  const material = useRef(null);
  const risk = useRef(riskLevel);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  risk.current = riskLevel;
  useEffect(() => {
    if (material.current) {
      const color = COLORS[riskLevel] ?? COLORS.neutral;
      material.current.color.setHex(color);
      material.current.emissive.setHex(color);
    }
  }, [riskLevel]);

  useEffect(() => {
    const container = host.current;
    let renderer;
    try { renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" }); }
    catch { setFailed(true); setLoading(false); return; }
    let disposed = false, model, frame = null, visible = true, lastFrame = 0;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, .1, 100);
    camera.position.set(0, .15, 4.7);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.setAttribute("aria-label", "Illustrative interactive 3D heart");
    renderer.domElement.setAttribute("role", "img");
    container.appendChild(renderer.domElement);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableZoom = false; controls.enablePan = false;
    controls.enableDamping = true; controls.dampingFactor = .08;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    scene.add(new THREE.HemisphereLight(0xffffff, 0x708366, 2.5));
    const key = new THREE.DirectionalLight(0xffffff, 3.2);
    key.position.set(3, 5, 4); scene.add(key);
    const fill = new THREE.DirectionalLight(0xf1e8d5, 1.2);
    fill.position.set(-3, 0, -2); scene.add(fill);
    const resize = new ResizeObserver(() => {
      const width = container.clientWidth, height = container.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height); camera.aspect = width / height;
      camera.updateProjectionMatrix(); renderer.render(scene, camera);
    });
    resize.observe(container);
    function render(now) {
      if (disposed || !visible || document.hidden) { frame = null; return; }
      frame = requestAnimationFrame(render);
      if (now - lastFrame < 33) return;
      lastFrame = now;
      controls.autoRotate = !reducedMotion.matches;
      controls.autoRotateSpeed = .4;
      controls.update();
      renderer.render(scene, camera);
    }
    function resume() { if (!disposed && visible && !document.hidden && frame === null) frame = requestAnimationFrame(render); }
    const observer = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; resume(); });
    observer.observe(container);
    document.addEventListener("visibilitychange", resume);
    const loader = new GLTFLoader();
    loader.load((process.env.PUBLIC_URL || "") + "/Heart.glb", gltf => {
      if (disposed) {
        gltf.scene.traverse(child => { child.geometry?.dispose(); if (child.material) (Array.isArray(child.material) ? child.material : [child.material]).forEach(m => m.dispose()); });
        return;
      }
      const original = gltf.scene;
      const bounds = new THREE.Box3().setFromObject(original);
      const center = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      const scale = 2.25 / Math.max(size.x, size.y, size.z);
      original.position.copy(center).multiplyScalar(-scale);
      original.scale.setScalar(scale);
      const color = COLORS[risk.current] ?? COLORS.neutral;
      material.current = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: .08, roughness: .45, metalness: .08, side: THREE.DoubleSide });
      original.traverse(child => {
        if (child.isMesh) {
          (Array.isArray(child.material) ? child.material : [child.material]).forEach(m => m?.dispose());
          child.material = material.current;
        }
      });
      model = new THREE.Group(); model.add(original); scene.add(model);
      setLoading(false); resume();
    }, undefined, () => { if (!disposed) { setFailed(true); setLoading(false); } });
    resume();
    return () => {
      disposed = true; if (frame !== null) cancelAnimationFrame(frame);
      resize.disconnect(); observer.disconnect(); document.removeEventListener("visibilitychange", resume);
      controls.dispose();
      model?.traverse(child => child.geometry?.dispose());
      material.current?.dispose(); material.current = null;
      renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove();
    };
  }, []);

  return <div className="heart-canvas" ref={host} data-testid="heart-3d-container">
    {loading && <div className="heart-fallback">Loading 3D model…</div>}
    {failed && <div className="heart-fallback"><svg width="105" height="105" viewBox="0 0 24 24" fill={"#" + (COLORS[riskLevel] ?? COLORS.neutral).toString(16)} aria-label="Heart illustration"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" /></svg><span>3D unavailable · illustration shown</span></div>}
  </div>;
}
