import "@thatopen/fragments/inline";
import * as OBC from "@thatopen/components";
import * as FRAGS from "@thatopen/fragments";
import * as THREE from "three";
import type { AnalyticalGeometry, FrameGeometry, StoreyRow } from "../types";
import { classColor, type ResponseScene } from "../response";

type ViewMode = "original" | "analytical";

export interface ViewerCallbacks {
  onSelect?: (globalId: string | null) => void;
  onStatus?: (message: string) => void;
  onError?: (message: string) => void;
  onResponseState?: (playing: boolean) => void;
}

const COLUMN_COLOR = "#7f9bbd";
const BEAM_COLOR = "#a8bed8";
const SLAB_COLOR = "#38bdf8";
const ACCENT_COLOR = "#fbbf24";

const UP = new THREE.Vector3(0, 1, 0);

interface FrameMember {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  a: THREE.Vector3;
  b: THREE.Vector3;
  levelA: number;
  levelB: number;
  baseLength: number;
  baseColor: THREE.Color;
}

interface FrameSlab {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  level: number;
  base: THREE.Vector3;
}

interface FrameMarker {
  mesh: THREE.Mesh;
  level: number;
  base: THREE.Vector3;
}

export class Viewer {
  readonly components = new OBC.Components();

  private container: HTMLElement;
  private callbacks: ViewerCallbacks;
  private worlds: OBC.Worlds;
  private world!: OBC.SimpleWorld<OBC.SimpleScene, OBC.SimpleCamera, OBC.SimpleRenderer>;
  private fragments!: OBC.FragmentsManager;
  private loader!: OBC.IfcLoader;
  private grid: THREE.GridHelper | null = null;
  private gridVisible = true;
  private gridKey = "";

  private ifcModel: FRAGS.FragmentsModel | null = null;
  private ifcModelId: string | null = null;
  private ifcObject: THREE.Object3D | null = null;
  private ifcBox: THREE.Box3 | null = null;
  private analyticalGroup: THREE.Group | null = null;
  private frameGroup: THREE.Group | null = null;
  private mode: ViewMode = "original";

  private frameMembers: FrameMember[] = [];
  private frameSlabs: FrameSlab[] = [];
  private frameMarkers: FrameMarker[] = [];
  private frameHeight = 3.6576;

  private response: ResponseScene | null = null;
  private responseIndex = 0;
  private responsePlaying = false;
  private responseSpeed = 1;
  private raf: number | null = null;
  private lastTick = 0;
  private hud: HTMLElement | null = null;
  private hudTime: HTMLElement | null = null;

  private highlighted: { modelId: string; localIds: number[] } | null = null;
  private pointerStart: { x: number; y: number } | null = null;
  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement, callbacks: ViewerCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.worlds = this.components.get(OBC.Worlds);
  }

  get isReady(): boolean {
    return Boolean(this.world);
  }

  get hasIfc(): boolean {
    return Boolean(this.ifcModel && this.ifcObject);
  }

  async init(): Promise<void> {
    this.world = this.worlds.create<OBC.SimpleScene, OBC.SimpleCamera, OBC.SimpleRenderer>();

    this.world.scene = new OBC.SimpleScene(this.components);
    this.world.scene.setup();
    this.world.scene.three.background = new THREE.Color("#08111d");

    const renderer = new OBC.SimpleRenderer(this.components, this.container);
    renderer.showLogo = false;
    // The SimpleCamera constructor creates camera controls as soon as it is
    // attached to a world, so the renderer must exist first.
    this.world.renderer = renderer;
    renderer.three.setClearColor(new THREE.Color("#08111d"), 1);

    this.world.camera = new OBC.SimpleCamera(this.components);
    const camera = this.world.camera.three;
    // The IFC fragments pipeline converts IFC Z-up geometry to Three.js Y-up,
    // so the whole viewer, grid and schematic frame use Y as the vertical axis.
    camera.up.set(0, 1, 0);
    this.world.camera.controls.setLookAt(16, 12, 20, 0, 4.5, 0, false);

    this.world.scene.three.add(this.buildLights());
    this.grid = this.makeGrid(60, 60);
    this.world.scene.three.add(this.grid);

    this.fragments = this.components.get(OBC.FragmentsManager);
    this.loader = this.components.get(OBC.IfcLoader);
    this.fragments.init(await OBC.FragmentsManager.getWorker());
    await this.loader.setup({
      autoSetWasm: false,
      wasm: {
        path: new URL(`${import.meta.env.BASE_URL}wasm/`, window.location.origin).href,
        absolute: true,
      },
    });

    this.components.init();
    this.bindPointerEvents();

    this.resizeObserver = new ResizeObserver(() => {
      this.world?.camera.updateAspect();
    });
    this.resizeObserver.observe(this.container);
    if (import.meta.env.DEV) {
      // Debug handle for inspecting the scene from the console / CDP.
      (window as unknown as { __viewer?: Viewer }).__viewer = this;
    }
    this.callbacks.onStatus?.("Viewer ready");
  }

  private buildLights(): THREE.Group {
    const group = new THREE.Group();
    group.name = "viewer-lights";

    const hemi = new THREE.HemisphereLight(0xbfd8ff, 0x0b1522, 1.15);
    hemi.position.set(0, 30, 0);
    group.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(24, 38, 22);
    group.add(key);

    const fill = new THREE.DirectionalLight(0x88bbff, 0.9);
    fill.position.set(-28, 22, -14);
    group.add(fill);

    const rim = new THREE.DirectionalLight(0x38bdf8, 0.55);
    rim.position.set(-10, 16, 30);
    group.add(rim);

    group.add(new THREE.AmbientLight(0xffffff, 0.35));
    return group;
  }

  private makeGrid(size: number, divisions: number): THREE.GridHelper {
    // GridHelper already lies in the XZ plane, which is the ground plane in a
    // Y-up world, so no rotation is applied.
    const grid = new THREE.GridHelper(size, divisions, 0x2f4d6e, 0x1a2a3e);
    const materials = Array.isArray(grid.material) ? grid.material : [grid.material];
    for (const material of materials) {
      material.transparent = true;
      material.opacity = 0.55;
      material.depthWrite = false;
    }
    return grid;
  }

  /** Rebuilds the grid so it sits under the visible content, not at the world origin. */
  private placeGrid(box: THREE.Box3): void {
    if (!this.world || box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const span = Math.max(size.x, size.z, 8) * 1.5;
    const cell = span <= 20 ? 0.5 : 1;
    const divisions = Math.min(200, Math.max(10, Math.round(span / cell)));
    const key = `${span.toFixed(2)}:${divisions}`;

    if (!this.grid || this.gridKey !== key) {
      if (this.grid) {
        this.world.scene.three.remove(this.grid);
        this.grid.geometry.dispose();
        const materials = Array.isArray(this.grid.material) ? this.grid.material : [this.grid.material];
        materials.forEach((material) => material.dispose());
      }
      this.grid = this.makeGrid(span, divisions);
      this.grid.visible = this.gridVisible;
      this.gridKey = key;
      this.world.scene.three.add(this.grid);
    }

    this.grid.position.set(center.x, box.min.y - 0.02, center.z);
  }

  toggleGrid(): boolean {
    this.gridVisible = !this.gridVisible;
    if (this.grid) this.grid.visible = this.gridVisible;
    return this.gridVisible;
  }

  setMode(mode: ViewMode): void {
    this.mode = mode;
    if (this.ifcObject) this.ifcObject.visible = mode === "original";
    if (this.analyticalGroup) this.analyticalGroup.visible = mode === "analytical";
    const box = this.activeBox();
    if (box) this.placeGrid(box);
    this.callbacks.onStatus?.(mode === "original" ? "Original IFC geometry" : "Analytical schematic");
  }

  getMode(): ViewMode {
    return this.mode;
  }

  async loadIfc(bytes: Uint8Array, modelId: string, name: string): Promise<void> {
    this.callbacks.onStatus?.("Parsing IFC with web-ifc…");
    if (this.ifcModel) {
      this.clearIfc();
    }

    const model = await this.loader.load(
      bytes,
      true,
      modelId,
      {
        instanceCallback: (importer) => {
          importer.addAllAttributes();
          importer.addAllRelations();
        },
      },
    );

    this.ifcModel = model;
    this.ifcModelId = modelId;
    this.ifcObject = model.object;
    // FragmentsModel.modelId is derived from object.name. Renaming the object
    // breaks worker lookups (highlight/raycast), so keep the loader-supplied
    // ID and store the display label separately.
    this.ifcObject.userData.displayName = name;
    model.useCamera(this.world.camera.three);
    this.ifcObject.visible = this.mode === "original";
    this.world.scene.three.add(this.ifcObject);

    // The fragments pipeline renders through the worker and exposes no THREE
    // meshes, so Box3.setFromObject() returns an empty box. The model publishes
    // its own bounds, which is the only reliable source for fit and grid.
    this.ifcBox = this.modelBox(model);
    if (this.ifcBox && !this.ifcBox.isEmpty()) {
      this.placeGrid(this.ifcBox);
    }
    this.callbacks.onStatus?.("IFC loaded");
    this.scheduleFit(0);
  }

  private modelBox(model: FRAGS.FragmentsModel): THREE.Box3 | null {
    const candidate = (model as unknown as { box?: THREE.Box3 }).box;
    if (candidate && candidate.isBox3 && !candidate.isEmpty()) return candidate.clone();
    if (!this.ifcObject) return null;
    const fallback = new THREE.Box3().setFromObject(this.ifcObject);
    return fallback.isEmpty() ? null : fallback;
  }

  /** The fragments geometry can stream in after load; retry the fit until it lands. */
  private scheduleFit(attempt: number): void {
    window.setTimeout(() => {
      const box = this.mode === "original" ? this.modelBoxOrCached() : this.activeBox();
      if (box && !box.isEmpty()) {
        this.fitBox(box);
        return;
      }
      if (attempt < 5) this.scheduleFit(attempt + 1);
    }, attempt === 0 ? 0 : 220 * attempt);
  }

  private modelBoxOrCached(): THREE.Box3 | null {
    if (this.ifcModel) {
      const live = this.modelBox(this.ifcModel);
      if (live) {
        this.ifcBox = live;
        return live.clone();
      }
    }
    return this.ifcBox && !this.ifcBox.isEmpty() ? this.ifcBox.clone() : null;
  }

  private activeBox(): THREE.Box3 | null {
    if (this.mode === "original") {
      const box = this.modelBoxOrCached();
      if (box) return box;
    }
    if (this.mode === "analytical" && this.analyticalGroup) {
      const box = new THREE.Box3().setFromObject(this.analyticalGroup);
      return box.isEmpty() ? null : box;
    }
    if (this.ifcObject) {
      const box = this.modelBoxOrCached();
      if (box) return box;
    }
    if (this.analyticalGroup) {
      const box = new THREE.Box3().setFromObject(this.analyticalGroup);
      return box.isEmpty() ? null : box;
    }
    return null;
  }

  clearIfc(): void {
    this.resetHighlight();
    if (this.ifcObject) {
      this.world.scene.three.remove(this.ifcObject);
    }
    if (this.ifcModel) {
      const manager = this.fragments;
      if (manager) manager.list.delete(this.ifcModel.modelId);
      try {
        void this.ifcModel.dispose();
      } catch {
        // Disposal failures should not block loading another file.
      }
    }
    this.ifcModel = null;
    this.ifcModelId = null;
    this.ifcObject = null;
    this.ifcBox = null;
  }

  showAnalytical(geometry: AnalyticalGeometry | null, storeys: StoreyRow[] = []): void {
    if (this.analyticalGroup) {
      this.world.scene.three.remove(this.analyticalGroup);
      this.disposeGroup(this.analyticalGroup);
      this.analyticalGroup = null;
      this.frameGroup = null;
      this.frameMembers = [];
      this.frameSlabs = [];
      this.frameMarkers = [];
    }
    if (!geometry) return;

    let group: THREE.Group | null = null;
    if (geometry.kind === "frame3d") {
      group = this.buildFrame(geometry);
    } else if (geometry.kind === "mesh_extent") {
      group = this.buildMeshExtent(storeys, geometry.note);
    }
    if (!group) return;

    this.analyticalGroup = group;
    group.visible = this.mode === "analytical";
    this.world.scene.three.add(group);

    if (this.mode === "analytical") {
      const box = new THREE.Box3().setFromObject(group);
      if (!box.isEmpty()) this.placeGrid(box);
    }
    if (this.response) this.applyResponseFrame(this.responseIndex);
  }

  private buildFrame(geometry: FrameGeometry): THREE.Group {
    const group = new THREE.Group();
    group.name = "analytical-frame";
    this.frameHeight = geometry.storey_height_m || 3.6576;

    const vectors = new Map<number, THREE.Vector3>();
    for (const [id, coords] of Object.entries(geometry.nodes)) {
      vectors.set(Number(id), new THREE.Vector3(coords[0], coords[1], coords[2]));
    }

    const levelOf = (z: number): number => {
      if (Math.abs(z) < 0.001) return 0;
      return Math.max(0, Math.round(z / this.frameHeight));
    };

    for (const [a, b] of geometry.columns) {
      const va = vectors.get(a);
      const vb = vectors.get(b);
      if (!va || !vb) continue;
      const mesh = this.member(va, vb, 0.36, COLUMN_COLOR);
      group.add(mesh);
      this.frameMembers.push({
        mesh,
        material: mesh.material as THREE.MeshStandardMaterial,
        a: va.clone(),
        b: vb.clone(),
        levelA: levelOf(va.z),
        levelB: levelOf(vb.z),
        baseLength: va.distanceTo(vb),
        baseColor: new THREE.Color(COLUMN_COLOR),
      });
    }
    for (const [a, b] of geometry.beams) {
      const va = vectors.get(a);
      const vb = vectors.get(b);
      if (!va || !vb) continue;
      const mesh = this.member(va, vb, 0.3, BEAM_COLOR);
      group.add(mesh);
      this.frameMembers.push({
        mesh,
        material: mesh.material as THREE.MeshStandardMaterial,
        a: va.clone(),
        b: vb.clone(),
        levelA: levelOf(va.z),
        levelB: levelOf(vb.z),
        baseLength: va.distanceTo(vb),
        baseColor: new THREE.Color(BEAM_COLOR),
      });
    }

    const levels = new Map<number, THREE.Vector3[]>();
    for (const vector of vectors.values()) {
      const key = Math.round(vector.z * 1000) / 1000;
      const list = levels.get(key) ?? [];
      list.push(vector);
      levels.set(key, list);
    }
    const sortedLevels = [...levels.entries()].sort((a, b) => a[0] - b[0]);
    for (const [z, nodes] of sortedLevels) {
      if (z <= 0.0001) continue;
      const xs = nodes.map((node) => node.x);
      const ys = nodes.map((node) => node.y);
      const width = Math.max(...xs) - Math.min(...xs);
      const depth = Math.max(...ys) - Math.min(...ys);
      if (width <= 0 || depth <= 0) continue;
      const material = new THREE.MeshStandardMaterial({
        color: SLAB_COLOR,
        transparent: true,
        opacity: 0.1,
        roughness: 0.9,
        metalness: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const slab = new THREE.Mesh(new THREE.BoxGeometry(width, depth, 0.1), material);
      slab.position.set((Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2, z);
      group.add(slab);
      this.frameSlabs.push({ mesh: slab, material, level: levelOf(z), base: slab.position.clone() });

      const label = this.makeLabel(
        `Level ${sortedLevels.findIndex(([level]) => level === z) + 1}  +${z.toFixed(2)} m`,
      );
      label.position.set(Math.min(...xs) - 1.1, Math.max(...ys), z + 0.35);
      group.add(label);
    }

    for (const nodeId of geometry.diaphragm_nodes) {
      const vector = vectors.get(nodeId);
      if (!vector) continue;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 18, 12),
        new THREE.MeshStandardMaterial({ color: ACCENT_COLOR, roughness: 0.35, metalness: 0.2 }),
      );
      mesh.position.copy(vector);
      group.add(mesh);
      this.frameMarkers.push({ mesh, level: levelOf(vector.z), base: vector.clone() });
    }

    const baseNodes = [...vectors.values()].filter((vector) => Math.abs(vector.z) < 0.001);
    for (const vector of baseNodes) {
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.55, 0.16, 20),
        new THREE.MeshStandardMaterial({ color: 0x50657d, roughness: 0.9 }),
      );
      pad.rotation.x = Math.PI / 2;
      pad.position.set(vector.x, vector.y, vector.z + 0.05);
      group.add(pad);
    }

    // The schematic is authored in the Tcl's Z-up frame. Rotating the group by
    // -90 degrees about X maps local (x, y, z) to world (x, z, -y), matching the
    // Y-up convention used by the IFC fragments and the ground grid.
    group.rotation.x = -Math.PI / 2;
    this.frameGroup = group;
    return group;
  }

  private buildMeshExtent(storeys: StoreyRow[], note: string): THREE.Group | null {
    if (!this.ifcBox || this.ifcBox.isEmpty()) {
      this.callbacks.onError?.("Load the IFC model to display its mesh extent.");
      return null;
    }
    const group = new THREE.Group();
    group.name = "analytical-mesh-extent";

    const box = this.ifcBox.clone();
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    const shell = new THREE.Mesh(
      new THREE.BoxGeometry(size.x, size.y, size.z),
      new THREE.MeshBasicMaterial({
        color: SLAB_COLOR,
        transparent: true,
        opacity: 0.045,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    shell.position.copy(center);
    group.add(shell);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(size.x, size.y, size.z)),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 }),
    );
    edges.position.copy(center);
    group.add(edges);

    // Storey elevations are IFC (Z-up) values. After the fragments conversion
    // the vertical axis is Y, and the model is re-centred, so map elevations
    // proportionally onto the model box height rather than using them directly.
    const elevations = storeys
      .map((storey) => storey.elevation_m)
      .filter((value): value is number => value !== null && Number.isFinite(value));
    const minElevation = Math.min(0, ...elevations);
    const maxElevation = Math.max(1, ...elevations);

    const lineMaterial = new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.55 });
    if (storeys.length) {
      for (const storey of storeys) {
        if (storey.elevation_m === null || !Number.isFinite(storey.elevation_m)) continue;
        const ratio = (storey.elevation_m - minElevation) / (maxElevation - minElevation);
        const y = box.min.y + ratio * size.y;
        const points = [
          new THREE.Vector3(box.min.x, y, box.min.z),
          new THREE.Vector3(box.max.x, y, box.min.z),
          new THREE.Vector3(box.max.x, y, box.max.z),
          new THREE.Vector3(box.min.x, y, box.max.z),
          new THREE.Vector3(box.min.x, y, box.min.z),
        ];
        group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), lineMaterial));
        const label = this.makeLabel(`${storey.name}  +${storey.elevation_m.toFixed(2)} m`);
        label.position.set(box.min.x - 0.8, y + 0.25, box.min.z);
        group.add(label);
      }
    }

    const caption = this.makeLabel("Schematic mesh extent — tetrahedral mesh not rendered", 34);
    caption.scale.set(8.5, 2.125, 1);
    caption.position.set(center.x, box.min.y - 1.4, box.max.z + 1.2);
    group.add(caption);

    if (note) group.userData.note = note;
    return group;
  }

  private member(a: THREE.Vector3, b: THREE.Vector3, thickness: number, color: string): THREE.Mesh {
    const direction = b.clone().sub(a);
    const length = direction.length();
    const geometry = new THREE.BoxGeometry(thickness, length, thickness);
    const material = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.52,
      metalness: 0.2,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(UP, direction.normalize());
    return mesh;
  }

  private makeLabel(text: string, fontSize = 42): THREE.Sprite {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    if (context) {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.font = `600 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
      const metrics = context.measureText(text);
      const padding = 26;
      const boxWidth = Math.min(canvas.width - 8, metrics.width + padding * 2);
      const boxHeight = fontSize + padding * 1.3;
      const x = 4;
      const y = (canvas.height - boxHeight) / 2;
      context.fillStyle = "rgba(8, 17, 29, 0.82)";
      context.strokeStyle = "rgba(56, 189, 248, 0.55)";
      context.lineWidth = 3;
      const radius = 18;
      context.beginPath();
      context.moveTo(x + radius, y);
      context.lineTo(x + boxWidth - radius, y);
      context.quadraticCurveTo(x + boxWidth, y, x + boxWidth, y + radius);
      context.lineTo(x + boxWidth, y + boxHeight - radius);
      context.quadraticCurveTo(x + boxWidth, y + boxHeight, x + boxWidth - radius, y + boxHeight);
      context.lineTo(x + radius, y + boxHeight);
      context.quadraticCurveTo(x, y + boxHeight, x, y + boxHeight - radius);
      context.lineTo(x, y + radius);
      context.quadraticCurveTo(x, y, x + radius, y);
      context.closePath();
      context.fill();
      context.stroke();
      context.fillStyle = "#dbeafe";
      context.textBaseline = "middle";
      context.fillText(text, x + padding, canvas.height / 2 + 2);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(4.2, 1.05, 1);
    return sprite;
  }

  // ------------------------------------------------------------------
  // Response view: sway animation + storey-level colouring
  // ------------------------------------------------------------------

  setResponse(scene: ResponseScene | null): void {
    this.pauseResponse();
    this.response = scene;
    if (!scene) {
      this.resetResponseFrame();
      this.hideHud();
      return;
    }
    this.responseIndex = this.peakIndex(scene);
    this.renderHud(scene);
    this.applyResponseFrame(this.responseIndex);
  }

  getResponse(): ResponseScene | null {
    return this.response;
  }

  private peakIndex(scene: ResponseScene): number {
    if (!scene.peak) return 0;
    const target = scene.peak.time;
    let best = 0;
    let bestDelta = Infinity;
    for (let i = 0; i < scene.time.length; i += 1) {
      const delta = Math.abs(scene.time[i] - target);
      if (delta < bestDelta) {
        bestDelta = delta;
        best = i;
      }
    }
    return best;
  }

  private resetResponseFrame(): void {
    for (const member of this.frameMembers) {
      this.placeMember(member, 0, 0);
      member.material.color.copy(member.baseColor);
      member.material.emissive.setRGB(0, 0, 0);
      member.material.opacity = 1;
      member.material.transparent = false;
    }
    for (const slab of this.frameSlabs) {
      slab.mesh.position.copy(slab.base);
      slab.material.color.set(SLAB_COLOR);
      slab.material.opacity = 0.1;
    }
    for (const marker of this.frameMarkers) {
      marker.mesh.position.copy(marker.base);
    }
  }

  applyResponseFrame(index: number): void {
    const scene = this.response;
    if (!scene) return;
    const clamped = Math.max(0, Math.min(scene.time.length - 1, Math.round(index)));
    this.responseIndex = clamped;

    const swayAt = (level: number): number => {
      if (level <= 0) return 0;
      const row = scene.levels[level - 1];
      return row ? row.sway[clamped] ?? 0 : 0;
    };
    const valueAt = (level: number): number => {
      if (level <= 0) return 0;
      const row = scene.levels[level - 1];
      return row ? row.values[clamped] ?? 0 : 0;
    };

    for (const member of this.frameMembers) {
      this.placeMember(member, swayAt(member.levelA), swayAt(member.levelB));
      const value = valueAt(Math.max(member.levelA, member.levelB));
      const color = classColor(scene.classes, value);
      member.material.color.set(color);
      member.material.emissive.set(color);
      member.material.emissiveIntensity = 0.22;
    }

    for (const slab of this.frameSlabs) {
      const sway = swayAt(slab.level);
      slab.mesh.position.copy(slab.base).setX(slab.base.x + sway);
      const color = classColor(scene.classes, valueAt(slab.level));
      slab.material.color.set(color);
      slab.material.opacity = 0.16;
    }

    for (const marker of this.frameMarkers) {
      marker.mesh.position.copy(marker.base).setX(marker.base.x + swayAt(marker.level));
    }

    this.updateHudTime(scene.time[clamped]);
  }

  private placeMember(member: FrameMember, swayA: number, swayB: number): void {
    const a = member.a.clone().setX(member.a.x + swayA);
    const b = member.b.clone().setX(member.b.x + swayB);
    const direction = b.clone().sub(a);
    const length = direction.length() || member.baseLength;
    member.mesh.position.copy(a).add(b).multiplyScalar(0.5);
    member.mesh.quaternion.setFromUnitVectors(UP, direction.normalize());
    member.mesh.scale.y = length / member.baseLength;
  }

  playResponse(): void {
    if (!this.response || this.responsePlaying) return;
    const scene = this.response;
    if (this.responseIndex >= scene.time.length - 1) this.responseIndex = 0;
    this.responsePlaying = true;
    this.lastTick = performance.now();
    this.callbacks.onResponseState?.(true);

    const tick = (now: number) => {
      if (!this.responsePlaying || !this.response) return;
      const elapsed = Math.min(0.25, (now - this.lastTick) / 1000);
      this.lastTick = now;
      const start = this.response.time[this.responseIndex] ?? 0;
      let nextTime = start + elapsed * this.responseSpeed;
      if (nextTime >= this.response.time[this.response.time.length - 1]) {
        this.applyResponseFrame(this.response.time.length - 1);
        this.pauseResponse();
        return;
      }
      let next = this.responseIndex;
      while (next < this.response.time.length - 1 && this.response.time[next] < nextTime) next += 1;
      this.applyResponseFrame(next);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  pauseResponse(): void {
    if (this.raf !== null) {
      cancelAnimationFrame(this.raf);
      this.raf = null;
    }
    if (this.responsePlaying) {
      this.responsePlaying = false;
      this.callbacks.onResponseState?.(false);
    }
  }

  isResponsePlaying(): boolean {
    return this.responsePlaying;
  }

  setResponseSpeed(speed: number): void {
    this.responseSpeed = Math.max(0.1, Math.min(8, speed));
  }

  setResponseProgress(fraction: number): void {
    if (!this.response) return;
    this.pauseResponse();
    const clamped = Math.max(0, Math.min(1, fraction));
    this.applyResponseFrame(clamped * (this.response.time.length - 1));
  }

  private renderHud(scene: ResponseScene): void {
    const hud = this.ensureHud();
    hud.hidden = false;
    hud.innerHTML = "";

    const title = document.createElement("div");
    title.className = "rh-title";
    title.textContent = `Sway · ${scene.title}`;
    hud.appendChild(title);

    const time = document.createElement("div");
    time.className = "rh-time";
    hud.appendChild(time);
    this.hudTime = time;

    const legend = document.createElement("div");
    legend.className = "rh-legend";
    for (const item of scene.classes) {
      const row = document.createElement("div");
      row.className = "rh-item";
      const swatch = document.createElement("span");
      swatch.className = "rh-swatch";
      swatch.style.background = item.color;
      const label = document.createElement("span");
      label.textContent = item.label;
      row.appendChild(swatch);
      row.appendChild(label);
      legend.appendChild(row);
    }
    hud.appendChild(legend);

    if (scene.peak) {
      const peak = document.createElement("div");
      peak.className = "rh-peak";
      peak.textContent = `peak ${scene.peak.value.toFixed(2)} ${scene.unit} · storey ${scene.peak.level} · t = ${scene.peak.time.toFixed(2)} s`;
      hud.appendChild(peak);
    }

    const note = document.createElement("div");
    note.className = "rh-note";
    note.textContent = scene.note;
    hud.appendChild(note);
  }

  private updateHudTime(time: number): void {
    if (!this.hudTime || !this.response) return;
    this.hudTime.textContent = `t = ${time.toFixed(2)} s`;
  }

  private ensureHud(): HTMLElement {
    if (this.hud) return this.hud;
    const hud = document.createElement("div");
    hud.className = "response-hud";
    hud.hidden = true;
    this.container.appendChild(hud);
    this.hud = hud;
    return hud;
  }

  private hideHud(): void {
    if (this.hud) this.hud.hidden = true;
    this.hudTime = null;
  }

  // ------------------------------------------------------------------
  // Picking and highlighting
  // ------------------------------------------------------------------

  private bindPointerEvents(): void {
    const dom = this.world.renderer?.three.domElement;
    if (!dom) return;

    dom.addEventListener("pointerdown", (event) => {
      this.pointerStart = { x: event.clientX, y: event.clientY };
    });

    dom.addEventListener("pointerup", (event) => {
      const start = this.pointerStart;
      this.pointerStart = null;
      if (!start) return;
      const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
      if (moved > 5 || this.mode !== "original" || !this.ifcModel) return;

      void this.pick(event).catch((error: unknown) => {
        this.callbacks.onError?.(error instanceof Error ? error.message : String(error));
      });
    });
  }

  private async pick(event: PointerEvent): Promise<void> {
    const dom = this.world.renderer?.three.domElement;
    if (!dom || !this.ifcModel) return;
    const bounds = dom.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const mouse = new THREE.Vector2(
      ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
      -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
    );
    const hit = await this.fragments.raycast({
      camera: this.world.camera.three,
      mouse,
      dom,
    });
    if (!hit) {
      this.callbacks.onSelect?.(null);
      return;
    }
    const guids = await hit.fragments.getGuidsByLocalIds([hit.localId]);
    const guid = guids.find((value): value is string => Boolean(value));
    if (!guid) {
      this.callbacks.onSelect?.(null);
      return;
    }
    this.callbacks.onSelect?.(guid);
  }

  async highlightGuid(guid: string | null): Promise<void> {
    await this.resetHighlight();
    if (!guid || !this.fragments) return;
    const map = await this.fragments.guidsToModelIdMap([guid]);
    const modelId = Object.keys(map)[0];
    if (!modelId) return;
    const model = this.fragments.list.get(modelId);
    const localIds = map[modelId] ? Array.from(map[modelId]) : [];
    if (!model || !localIds.length) return;
    await model.highlight(localIds, {
      color: new THREE.Color("#22d3ee"),
      renderedFaces: FRAGS.RenderedFaces.TWO,
      opacity: 1,
      transparent: false,
    });
    this.highlighted = { modelId, localIds };
  }

  async resetHighlight(): Promise<void> {
    if (!this.highlighted || !this.fragments) return;
    const model = this.fragments.list.get(this.highlighted.modelId);
    if (model) {
      try {
        await model.resetHighlight(this.highlighted.localIds);
      } catch {
        // The model may have been disposed with the previous file.
      }
    }
    this.highlighted = null;
  }

  fit(): void {
    if (!this.world) return;
    const box = this.activeBox();
    if (box && !box.isEmpty()) this.fitBox(box);
  }

  private fitBox(box: THREE.Box3): void {
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDimension = Math.max(size.x, size.y, size.z, 1);
    const camera = this.world.camera.three as THREE.PerspectiveCamera;
    const fov = ((camera.fov ?? 45) * Math.PI) / 180;
    const distance = (maxDimension / 2 / Math.tan(fov / 2)) * 1.55;
    const direction = new THREE.Vector3(1, 0.85, 1.15).normalize();
    const position = center.clone().add(direction.multiplyScalar(distance));
    this.world.camera.controls.setLookAt(
      position.x,
      position.y,
      position.z,
      center.x,
      center.y,
      center.z,
      false,
    );
  }

  private disposeGroup(group: THREE.Object3D): void {
    group.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = (mesh as unknown as { material?: THREE.Material | THREE.Material[] }).material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else material?.dispose();
      const sprite = object as THREE.Sprite;
      if (sprite.isSprite && sprite.material.map) sprite.material.map.dispose();
    });
  }

  dispose(): void {
    this.pauseResponse();
    this.resizeObserver?.disconnect();
    this.clearIfc();
    if (this.analyticalGroup) {
      this.world?.scene.three.remove(this.analyticalGroup);
      this.disposeGroup(this.analyticalGroup);
    }
    this.components.dispose();
  }
}
