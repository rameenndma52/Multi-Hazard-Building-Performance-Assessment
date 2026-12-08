import "@thatopen/fragments/inline";
import * as OBC from "@thatopen/components";
import * as FRAGS from "@thatopen/fragments";
import * as THREE from "three";
import type { AnalyticalGeometry, FrameGeometry, StoreyRow } from "../types";

type ViewMode = "original" | "analytical";

export interface ViewerCallbacks {
  onSelect?: (globalId: string | null) => void;
  onStatus?: (message: string) => void;
  onError?: (message: string) => void;
}

const COLUMN_COLOR = "#7f9bbd";
const BEAM_COLOR = "#a8bed8";
const SLAB_COLOR = "#38bdf8";
const ACCENT_COLOR = "#fbbf24";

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

  private ifcModel: FRAGS.FragmentsModel | null = null;
  private ifcModelId: string | null = null;
  private ifcObject: THREE.Object3D | null = null;
  private ifcBox: THREE.Box3 | null = null;
  private analyticalGroup: THREE.Group | null = null;
  private mode: ViewMode = "original";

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
    camera.up.set(0, 0, 1);
    this.world.camera.controls.setLookAt(18, -22, 16, 0, 0, 4.5, false);

    this.world.scene.three.add(this.buildLights());
    this.grid = this.makeGrid();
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
    this.callbacks.onStatus?.("Viewer ready");
  }

  private buildLights(): THREE.Group {
    const group = new THREE.Group();
    group.name = "viewer-lights";

    const hemi = new THREE.HemisphereLight(0xbfd8ff, 0x0b1522, 1.15);
    hemi.position.set(0, 0, 30);
    group.add(hemi);

    const key = new THREE.DirectionalLight(0xffffff, 2.4);
    key.position.set(24, -26, 42);
    group.add(key);

    const fill = new THREE.DirectionalLight(0x88bbff, 0.9);
    fill.position.set(-28, 14, 18);
    group.add(fill);

    const rim = new THREE.DirectionalLight(0x38bdf8, 0.55);
    rim.position.set(-10, 30, 6);
    group.add(rim);

    group.add(new THREE.AmbientLight(0xffffff, 0.35));
    return group;
  }

  private makeGrid(): THREE.GridHelper {
    const grid = new THREE.GridHelper(80, 80, 0x2f4d6e, 0x1a2a3e);
    grid.rotation.x = Math.PI / 2;
    grid.position.z = -0.02;
    const materials = Array.isArray(grid.material) ? grid.material : [grid.material];
    for (const material of materials) {
      material.transparent = true;
      material.opacity = 0.55;
      material.depthWrite = false;
    }
    return grid;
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

    this.ifcBox = new THREE.Box3().setFromObject(this.ifcObject);
    this.callbacks.onStatus?.("IFC loaded");
    this.fit();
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
  }

  private buildFrame(geometry: FrameGeometry): THREE.Group {
    const group = new THREE.Group();
    group.name = "analytical-frame";

    const vectors = new Map<number, THREE.Vector3>();
    for (const [id, coords] of Object.entries(geometry.nodes)) {
      vectors.set(Number(id), new THREE.Vector3(coords[0], coords[1], coords[2]));
    }

    const columnMaterial = new THREE.MeshStandardMaterial({
      color: COLUMN_COLOR,
      roughness: 0.55,
      metalness: 0.18,
    });
    const beamMaterial = new THREE.MeshStandardMaterial({
      color: BEAM_COLOR,
      roughness: 0.48,
      metalness: 0.22,
    });
    const slabMaterial = new THREE.MeshStandardMaterial({
      color: SLAB_COLOR,
      transparent: true,
      opacity: 0.1,
      roughness: 0.9,
      metalness: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    for (const [a, b] of geometry.columns) {
      const va = vectors.get(a);
      const vb = vectors.get(b);
      if (va && vb) group.add(this.member(va, vb, 0.36, columnMaterial));
    }
    for (const [a, b] of geometry.beams) {
      const va = vectors.get(a);
      const vb = vectors.get(b);
      if (va && vb) group.add(this.member(va, vb, 0.3, beamMaterial));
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
      const slab = new THREE.Mesh(new THREE.BoxGeometry(width, depth, 0.1), slabMaterial);
      slab.position.set((Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2, z);
      group.add(slab);
      const label = this.makeLabel(`Level ${sortedLevels.findIndex(([level]) => level === z) + 1}  +${z.toFixed(2)} m`);
      label.position.set(Math.min(...xs) - 1.1, Math.max(...ys), z + 0.35);
      group.add(label);
    }

    for (const nodeId of geometry.diaphragm_nodes) {
      const vector = vectors.get(nodeId);
      if (!vector) continue;
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 18, 12),
        new THREE.MeshStandardMaterial({ color: ACCENT_COLOR, roughness: 0.35, metalness: 0.2 }),
      );
      marker.position.copy(vector);
      group.add(marker);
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

    const lineMaterial = new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.55 });
    for (const storey of storeys) {
      if (storey.elevation_m === null || !Number.isFinite(storey.elevation_m)) continue;
      const z = storey.elevation_m;
      const points = [
        new THREE.Vector3(box.min.x, box.min.y, z),
        new THREE.Vector3(box.max.x, box.min.y, z),
        new THREE.Vector3(box.max.x, box.max.y, z),
        new THREE.Vector3(box.min.x, box.max.y, z),
        new THREE.Vector3(box.min.x, box.min.y, z),
      ];
      group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), lineMaterial));
      const label = this.makeLabel(`${storey.name}  +${z.toFixed(2)} m`);
      label.position.set(box.min.x - 0.8, box.min.y, z + 0.25);
      group.add(label);
    }

    const caption = this.makeLabel("Schematic mesh extent — tetrahedral mesh not rendered", 34);
    caption.scale.set(8.5, 2.125, 1);
    caption.position.set(center.x, box.min.y - 1.4, box.max.z + 1.2);
    group.add(caption);

    if (note) group.userData.note = note;
    return group;
  }

  private member(a: THREE.Vector3, b: THREE.Vector3, thickness: number, material: THREE.Material): THREE.Mesh {
    const direction = b.clone().sub(a);
    const length = direction.length();
    const geometry = new THREE.BoxGeometry(thickness, length, thickness);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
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
    if (this.mode === "analytical" && this.analyticalGroup) {
      const box = new THREE.Box3().setFromObject(this.analyticalGroup);
      if (!box.isEmpty()) this.fitBox(box);
      return;
    }
    if (this.ifcObject) {
      const box = new THREE.Box3().setFromObject(this.ifcObject);
      if (!box.isEmpty()) this.fitBox(box);
      return;
    }
    if (this.analyticalGroup) {
      const box = new THREE.Box3().setFromObject(this.analyticalGroup);
      if (!box.isEmpty()) this.fitBox(box);
    }
  }

  private fitBox(box: THREE.Box3): void {
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const maxDimension = Math.max(size.x, size.y, size.z, 1);
    const camera = this.world.camera.three as THREE.PerspectiveCamera;
    const fov = ((camera.fov ?? 45) * Math.PI) / 180;
    const distance = (maxDimension / 2 / Math.tan(fov / 2)) * 1.75;
    const direction = new THREE.Vector3(1, -1.15, 0.8).normalize();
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
    this.resizeObserver?.disconnect();
    this.clearIfc();
    if (this.analyticalGroup) {
      this.world?.scene.three.remove(this.analyticalGroup);
      this.disposeGroup(this.analyticalGroup);
    }
    this.components.dispose();
  }
}
