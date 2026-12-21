import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import type { CalibrationMapDefinition } from '../types/ecu';

type SurfaceMode = 'original' | 'comparison' | 'delta';

interface CalibrationSurface3DProps {
  map: CalibrationMapDefinition;
  mode: SurfaceMode;
  onModeChange: (mode: SurfaceMode) => void;
}

function getThermalColor(t: number, isDelta: boolean): THREE.Color {
  const c = new THREE.Color();
  const clamped = Math.max(0, Math.min(1, t));
  if (isDelta) {
    if (clamped < 0.5) {
      const k = clamped * 2;
      c.setRGB(0.08 + 0.16 * k, 0.30 + 0.06 * k, 0.72 - 0.36 * k);
    } else {
      const k = (clamped - 0.5) * 2;
      c.setRGB(0.24 + 0.62 * k, 0.36 - 0.22 * k, 0.36 - 0.22 * k);
    }
    return c;
  }
  // High-contrast engineering thermal ramp: deep cobalt -> steel teal -> amber -> crimson
  if (clamped < 0.33) {
    const k = clamped / 0.33;
    c.setRGB(0.07 + 0.05 * k, 0.16 + 0.28 * k, 0.42 + 0.18 * k);
  } else if (clamped < 0.68) {
    const k = (clamped - 0.33) / 0.35;
    c.setRGB(0.12 + 0.68 * k, 0.44 + 0.06 * k, 0.60 - 0.48 * k);
  } else {
    const k = (clamped - 0.68) / 0.32;
    c.setRGB(0.80 + 0.04 * k, 0.50 - 0.34 * k, 0.12 - 0.04 * k);
  }
  return c;
}

export const CalibrationSurface3D: React.FC<CalibrationSurface3DProps> = ({
  map,
  mode,
  onModeChange,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [wireframe, setWireframe] = useState(true);
  const [dockOpen, setDockOpen] = useState(true);
  const [webglError, setWebglError] = useState<string | null>(null);

  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const updateSurfaceRef = useRef<((m: CalibrationMapDefinition, md: SurfaceMode, wf: boolean) => void) | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL context could not be initialized on this device.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth || 800, container.clientHeight || 460);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0f14);
    scene.fog = new THREE.Fog(0x0c0f14, 22, 42);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 460;
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(12.2, 10.2, 13.8);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 7;
    controls.maxDistance = 30;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.target.set(0, 0.9, 0);
    controls.update();
    controlsRef.current = controls;

    // Restrained warm key + cool hemisphere lighting rig (preserves thermal saturation)
    const hemi = new THREE.HemisphereLight(0x88a4c7, 0x151920, 0.65);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.05);
    keyLight.position.set(9, 14, 8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x6c92c2, 0.45);
    rimLight.position.set(-10, 7, -9);
    scene.add(rimLight);

    // Base plinth & grid floor (composite engineering rig)
    const rigGroup = new THREE.Group();
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(10.0, 0.24, 8.6),
      new THREE.MeshStandardMaterial({ color: 0x12161d, metalness: 0.25, roughness: 0.72 })
    );
    plinth.position.set(0, -0.14, 0);
    rigGroup.add(plinth);

    const trimRing = new THREE.Mesh(
      new THREE.BoxGeometry(10.14, 0.035, 8.74),
      new THREE.MeshStandardMaterial({ color: 0x2f3a4a, metalness: 0.55, roughness: 0.4 })
    );
    trimRing.position.set(0, -0.02, 0);
    rigGroup.add(trimRing);

    const grid = new THREE.GridHelper(9.6, 10, 0x2d3848, 0x1c2430);
    grid.position.y = 0.01;
    rigGroup.add(grid);
    scene.add(rigGroup);

    const surfaceGroup = new THREE.Group();
    scene.add(surfaceGroup);

    let activeSurfaceMesh: THREE.Mesh | null = null;
    let activeWireMesh: THREE.LineSegments | null = null;

    let rafId = 0;
    let timeoutId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext | null;
      if (!gl || gl.isContextLost()) {
        timeoutId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      if (!sync) {
        timeoutId = window.setTimeout(cb, 80);
        return;
      }
      const poll = () => {
        if (disposed || gl.isContextLost()) {
          gl.deleteSync(sync);
          return;
        }
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          timeoutId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          timeoutId = window.setTimeout(cb, 80);
        }
      };
      timeoutId = window.setTimeout(poll, 5);
    };

    const requestRender = () => {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      rafId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;
        if (!renderer.getContext()?.isContextLost()) {
          controls.update();
          renderer.render(scene, camera);
        }
        const done = () => {
          renderBusy = false;
          if (renderDirty && !disposed) requestRender();
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    };
    requestRenderRef.current = requestRender;

    const buildSurface = (
      currentMap: CalibrationMapDefinition,
      surfaceMode: SurfaceMode,
      showWireframe: boolean
    ) => {
      if (activeSurfaceMesh) {
        activeSurfaceMesh.geometry.dispose();
        (activeSurfaceMesh.material as THREE.Material).dispose();
        surfaceGroup.remove(activeSurfaceMesh);
        activeSurfaceMesh = null;
      }
      if (activeWireMesh) {
        activeWireMesh.geometry.dispose();
        (activeWireMesh.material as THREE.Material).dispose();
        surfaceGroup.remove(activeWireMesh);
        activeWireMesh = null;
      }

      const rows = currentMap.originalValues.length;
      const cols = currentMap.originalValues[0]?.length || 0;
      if (rows < 2 || cols < 2) return;

      const matrix: number[][] = [];
      let minVal = Infinity;
      let maxVal = -Infinity;

      for (let r = 0; r < rows; r++) {
        const rowVals: number[] = [];
        for (let c = 0; c < cols; c++) {
          const ov = currentMap.originalValues[r][c];
          const cv = currentMap.comparisonValues[r]?.[c] ?? ov;
          const v = surfaceMode === 'original' ? ov : surfaceMode === 'comparison' ? cv : cv - ov;
          rowVals.push(v);
          if (v < minVal) minVal = v;
          if (v > maxVal) maxVal = v;
        }
        matrix.push(rowVals);
      }

      const range = Math.max(maxVal - minVal, 1e-6);
      const planeW = 8.8;
      const planeD = 7.4;
      const geom = new THREE.PlaneGeometry(planeW, planeD, cols - 1, rows - 1);
      geom.rotateX(-Math.PI / 2);

      const pos = geom.attributes.position as THREE.BufferAttribute;
      const colors = new Float32Array(pos.count * 3);

      for (let i = 0; i < pos.count; i++) {
        const r = Math.floor(i / cols);
        const c = i % cols;
        const val = matrix[r]?.[c] ?? 0;
        const normalized = surfaceMode === 'delta'
          ? (val + Math.max(Math.abs(minVal), Math.abs(maxVal), 1e-6)) / (2 * Math.max(Math.abs(minVal), Math.abs(maxVal), 1e-6))
          : (val - minVal) / range;
        const heightY = surfaceMode === 'delta'
          ? 1.2 + (normalized - 0.5) * 2.4
          : 0.2 + normalized * 2.9;
        pos.setY(i, heightY);
        const color = getThermalColor(normalized, surfaceMode === 'delta');
        colors[i * 3] = color.r;
        colors[i * 3 + 1] = color.g;
        colors[i * 3 + 2] = color.b;
      }

      geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geom.computeVertexNormals();

      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        metalness: 0.04,
        roughness: 0.82,
      });
      activeSurfaceMesh = new THREE.Mesh(geom, mat);
      surfaceGroup.add(activeSurfaceMesh);

      if (showWireframe) {
        const wireGeom = new THREE.WireframeGeometry(geom);
        const wireMat = new THREE.LineBasicMaterial({
          color: 0x0c0f14,
          transparent: true,
          opacity: 0.42,
        });
        activeWireMesh = new THREE.LineSegments(wireGeom, wireMat);
        activeWireMesh.position.y = 0.012;
        surfaceGroup.add(activeWireMesh);
      }

      requestRender();
    };

    updateSurfaceRef.current = buildSurface;
    buildSurface(map, mode, wireframe);

    controls.addEventListener('change', requestRender);

    const onResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 460;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timeoutId);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      plinth.geometry.dispose();
      (plinth.material as THREE.Material).dispose();
      trimRing.geometry.dispose();
      (trimRing.material as THREE.Material).dispose();
      grid.dispose();
      scene.environment?.dispose();
      if (activeSurfaceMesh) {
        activeSurfaceMesh.geometry.dispose();
        (activeSurfaceMesh.material as THREE.Material).dispose();
      }
      if (activeWireMesh) {
        activeWireMesh.geometry.dispose();
        (activeWireMesh.material as THREE.Material).dispose();
      }
      renderer.dispose();
    };
    // Mount WebGL renderer once; state updates go through updateSurfaceRef
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    updateSurfaceRef.current?.(map, mode, wireframe);
  }, [map, mode, wireframe]);

  const setCameraPreset = (preset: 'iso' | 'top' | 'side') => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    if (preset === 'iso') cam.position.set(12.2, 10.2, 13.8);
    if (preset === 'top') cam.position.set(0, 16.5, 0.8);
    if (preset === 'side') cam.position.set(14.5, 3.4, 0.1);
    ctrl.target.set(0, 0.9, 0);
    ctrl.update();
    requestRenderRef.current?.();
  };

  if (webglError) {
    return (
      <div className="instrument-well flex h-[440px] items-center justify-center p-6 text-center">
        <div>
          <p className="text-sm font-medium text-[#E8EDF4]">3D Surface Unavailable</p>
          <p className="mt-1 text-xs text-[#98A4B8]">{webglError} Use the 2D table view to inspect cell values.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="instrument-panel relative h-[460px] w-full overflow-hidden bg-[#080B0F]">
      <div ref={mountRef} data-testid="calibration-3d-canvas" className="h-full w-full" />

      {/* Minimal top-left metadata overlay (solid rgba, no backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute top-3 left-3 rounded-[2px] border border-white/10 bg-[#0D1117]/95 px-3 py-1.5 text-xs text-[#98A4B8]">
        <span className="font-semibold text-[#E8EDF4]">{map.category}</span>
        <span className="mx-2 text-white/25">·</span>
        <span className="font-mono tabular-nums">
          {map.xAxisUnit} × {map.yAxisUnit} → {map.zUnit}
        </span>
      </div>

      {/* Collapsible bottom dock */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex flex-col items-center max-w-[94%]">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="mb-1 inline-flex items-center gap-1.5 rounded-[2px] border border-white/12 bg-[#0D1117]/95 px-3 py-1 text-[11px] font-mono text-[#98A4B8] hover:text-white transition-colors"
        >
          {dockOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
          {dockOpen ? 'Hide Controls' : 'Show Controls'}
        </button>

        {dockOpen && (
          <div className="flex flex-wrap items-center justify-center gap-2 rounded-[2px] border border-white/12 bg-[#0D1117]/95 px-3 py-2">
            <div className="flex items-center gap-1 rounded-[2px] bg-[#080B0F] p-0.5">
              {(['original', 'comparison', 'delta'] as SurfaceMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onModeChange(m)}
                  className={`rounded-[2px] px-2.5 py-1 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                    mode === m ? 'bg-[#C83333] text-white' : 'text-[#98A4B8] hover:text-white'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setWireframe((w) => !w)}
              className={`rounded-[2px] border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                wireframe
                  ? 'border-white/25 bg-[#18202C] text-white'
                  : 'border-white/10 bg-[#080B0F] text-[#98A4B8] hover:text-white'
              }`}
            >
              Mesh Grid
            </button>

            <div className="flex items-center gap-1 border-l border-white/10 pl-2">
              <button
                type="button"
                onClick={() => setCameraPreset('iso')}
                className="rounded-[2px] px-2 py-1 text-xs font-mono text-[#98A4B8] hover:bg-[#18202C] hover:text-white whitespace-nowrap"
              >
                Iso
              </button>
              <button
                type="button"
                onClick={() => setCameraPreset('top')}
                className="rounded-[2px] px-2 py-1 text-xs font-mono text-[#98A4B8] hover:bg-[#18202C] hover:text-white whitespace-nowrap"
              >
                Top
              </button>
              <button
                type="button"
                onClick={() => setCameraPreset('side')}
                className="rounded-[2px] px-2 py-1 text-xs font-mono text-[#98A4B8] hover:bg-[#18202C] hover:text-white whitespace-nowrap"
              >
                Side
              </button>
              <button
                type="button"
                onClick={() => setCameraPreset('iso')}
                aria-label="Reset 3D camera"
                className="rounded-[2px] p-1 text-[#98A4B8] hover:bg-[#18202C] hover:text-white"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
