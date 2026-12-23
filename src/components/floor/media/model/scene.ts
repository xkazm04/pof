/**
 * One 3D model drawn in a canvas: neutral light, a ground that counts in metres, a camera that orbits. It draws only
 * when something changed (the camera, a turning model, an animation) and only while it is shown, and it gives back
 * everything it took from the graphics card. No React here: `ModelViewer` owns the words and the buttons.
 */
import {
  AnimationMixer, Box3, BufferAttribute, BufferGeometry, CapsuleGeometry, DirectionalLight, DoubleSide, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShadowMaterial, SphereGeometry, Spherical, Vector3, WebGLRenderer,
  type AnimationAction, type Material, type Object3D,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CLAY, type LoadedModel } from './load';
import type { Stand, ViewLink } from './link';
import { boxOf, isMesh, materialsOf, measureModel, setAside, texturesOf, type ModelFacts } from './measure';

export type Look = 'made' | 'clay' | 'wire';
export type Side = 'start' | 'front' | 'side' | 'back' | 'top';
/** What the camera frames, when two models are drawn to one scale. */
export interface Frame { radius: number; height: number }

const FOV = 32;
const PERSON_M = 1.8;
const START = { theta: 0.62, phi: 1.2 };
const SIDES: Readonly<Record<Side, { theta: number; phi: number }>> = {
  start: START, front: { theta: 0, phi: Math.PI / 2 }, side: { theta: Math.PI / 2, phi: Math.PI / 2 }, back: { theta: Math.PI, phi: Math.PI / 2 }, top: { theta: 0, phi: 0.001 },
};
/** Mid greys: they read on the light and on the dark paper alike. */
const GREY = 0.5;

/** The side of one ground square: the largest power of ten that the model spans at least once. */
export const squareOf = (longest: number): number => 10 ** (Math.ceil(Math.log10(Math.max(longest, 1e-6)) - 1e-9) - 1);

/** Ground lines that fade out from the middle. */
function groundOf(square: number): LineSegments {
  const HALF = 12, at: number[] = [], tint: number[] = [];
  const fade = (x: number, z: number) => Math.max(0, 1 - Math.hypot(x, z) / HALF) ** 1.4 * 0.55;
  for (let i = -HALF; i <= HALF; i++) for (let j = -HALF; j < HALF; j++) for (const [a, b, c, d] of [[i, j, i, j + 1], [j, i, j + 1, i]]) {
    at.push(a * square, 0, b * square, c * square, 0, d * square);
    tint.push(GREY, GREY, GREY, fade(a, b), GREY, GREY, GREY, fade(c, d));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(tint), 4));
  const lines = new LineSegments(g, new LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
  lines.renderOrder = -1;
  return lines;
}

/** A plain figure 1.8 m tall, to judge a size by. */
function personOf(): Group {
  const stuff = new MeshBasicMaterial({ transparent: true, opacity: 0.32, depthWrite: false });
  stuff.color.setRGB(GREY, GREY, GREY);
  const g = new Group();
  const part = (from: number, to: number, r: number, x = 0) => { const m = new Mesh(new CapsuleGeometry(r, to - from - r * 2, 6, 20), stuff); m.position.set(x, (from + to) / 2, 0); g.add(m); };
  part(0, 0.86, 0.075, -0.09);
  part(0, 0.86, 0.075, 0.09);
  part(0.82, 1.48, 0.17);
  part(0.78, 1.42, 0.05, -0.24);
  part(0.78, 1.42, 0.05, 0.24);
  const head = new Mesh(new SphereGeometry(0.13, 20, 14), stuff);
  head.position.y = PERSON_M - 0.13;
  g.add(head);
  return g;
}

function release(root: Object3D): void {
  root.traverse((o) => {
    if (!isMesh(o) && !(o as LineSegments).isLineSegments) return;
    const m = o as Mesh;
    m.geometry.dispose();
    for (const x of materialsOf(m)) { for (const t of texturesOf(x)) t.dispose(); x.dispose(); }
  });
}

export class ModelScene {
  readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.01, 1000);
  private readonly controls: OrbitControls;
  private readonly sun = new DirectionalLight(undefined, 1.7);
  private model?: LoadedModel;
  private box = new Box3();
  private radius = 1;
  private frame?: Frame;
  private asked?: Frame;
  private ground?: LineSegments;
  private shade?: Mesh;
  private person?: Group;
  private mixer?: AnimationMixer;
  private action?: AnimationAction;
  private made = new Map<Mesh, Mesh['material']>();
  private plain: Material[] = [];
  private raf = 0;
  private at = 0;
  private shown = true;
  private following = false;
  private leave?: () => void;

  /** Throws when the browser gives no WebGL. `roomy`: the wheel zooms and a finger moves the model, never the page. */
  constructor(private readonly canvas: HTMLCanvasElement, opts: { roomy: boolean; link?: ViewLink }) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    const light = new PMREMGenerator(this.renderer), room = new RoomEnvironment();
    this.scene.environment = light.fromScene(room, 0.04).texture;
    this.scene.environmentIntensity = 0.8;
    room.dispose();
    light.dispose();
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.radius = 5;
    this.scene.add(this.sun, this.sun.target);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.enableZoom = opts.roomy;
    this.controls.enablePan = opts.roomy;
    this.controls.autoRotateSpeed = 3;
    if (!opts.roomy) canvas.style.touchAction = 'pan-y';
    this.controls.addEventListener('change', () => {
      this.ask();
      if (!this.following) opts.link?.move(this.follow, this.stand());
    });
    this.leave = opts.link?.join(this.follow);
  }

  private readonly follow = (s: Stand): void => {
    if (!this.model) return;
    this.following = true;
    this.place(s);
    this.following = false;
  };

  /** Puts the model on its ground and frames it. Returns what it measured. */
  show(model: LoadedModel, link?: ViewLink): ModelFacts {
    this.model = model;
    if (model.metresPerUnit !== undefined) model.root.scale.multiplyScalar(model.metresPerUnit);
    const aside = setAside(model.root), facts = measureModel(model.root, model.clips, model.metresPerUnit !== undefined, aside);
    model.root.traverse((o) => { if (isMesh(o)) { o.castShadow = true; o.receiveShadow = true; this.made.set(o, o.material); } });
    this.scene.add(model.root);
    this.box = boxOf(model.root);
    if (this.box.isEmpty()) this.box.set(new Vector3(-0.5, 0, -0.5), new Vector3(0.5, 1, 0.5));
    if (model.clips.length) this.mixer = new AnimationMixer(model.root);
    this.stage();
    this.place(link?.last ?? { ...START, reach: 1, shift: [0, 0, 0] });
    return facts;
  }

  /** The ground, the light and the reach of the camera, for the model as large as it is. */
  private stage(): void {
    const { box } = this, size = box.getSize(new Vector3()), mid = box.getCenter(new Vector3()), longest = Math.max(size.x, size.y, size.z);
    this.radius = Math.max(size.length() / 2, 1e-6);
    this.ground = groundOf(squareOf(longest));
    this.ground.position.set(mid.x, box.min.y, mid.z);
    this.shade = new Mesh(new PlaneGeometry(longest * 8, longest * 8), new ShadowMaterial({ opacity: 0.22, side: DoubleSide }));
    this.shade.rotation.x = -Math.PI / 2;
    this.shade.position.set(mid.x, box.min.y - longest * 0.0005, mid.z);
    this.shade.receiveShadow = true;
    this.sun.target.position.copy(mid);
    this.sun.position.copy(mid).add(new Vector3(0.8, 1.7, 1.1).multiplyScalar(this.radius * 2));
    const cam = this.sun.shadow.camera, r = this.radius * 1.5;
    Object.assign(cam, { left: -r, right: r, top: r, bottom: -r, near: this.radius * 0.1, far: this.radius * 8 });
    cam.updateProjectionMatrix();
    this.sun.shadow.normalBias = this.radius * 0.004;
    this.scene.add(this.ground, this.shade);
  }

  private aim(): Vector3 {
    const mid = this.box.getCenter(new Vector3());
    if (this.frame) mid.y = this.box.min.y + this.frame.height / 2;
    return mid;
  }
  /** How far the camera stands to see the whole of what it frames. */
  private away(): number {
    const v = Math.tan((FOV * Math.PI) / 360), h = v * this.camera.aspect;
    return ((this.frame?.radius ?? this.radius) / Math.min(v, h)) * 1.02;
  }

  private stand(): Stand {
    const s = new Spherical().setFromVector3(this.camera.position.clone().sub(this.controls.target)), base = this.away(), off = this.controls.target.clone().sub(this.aim()).divideScalar(base);
    return { theta: s.theta, phi: s.phi, reach: s.radius / base, shift: [off.x, off.y, off.z] };
  }

  private place(s: Stand): void {
    const base = this.away(), r = this.frame?.radius ?? this.radius;
    this.controls.minDistance = base * 0.12;
    this.controls.maxDistance = base * 6;
    this.camera.near = r / 200;
    this.camera.far = base * 6 + r * 40;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(this.aim()).add(new Vector3(...s.shift).multiplyScalar(base));
    this.camera.position.setFromSpherical(new Spherical(s.reach * base, s.phi, s.theta)).add(this.controls.target);
    this.controls.update();
    this.ask();
  }

  /** Two models to one scale, or each filling its own picture. */
  setFrame(frame: Frame | undefined): void {
    this.asked = frame;
    this.reframe();
  }
  private reframe(): void {
    const s = this.model ? this.stand() : undefined, base = this.asked ?? this.own, half = (this.box.max.x - this.box.min.x) / 2;
    // The figure may be far larger than the model: what is framed holds both.
    const height = Math.max(base.height, PERSON_M);
    this.frame = this.person ? { radius: Math.max(base.radius, Math.hypot(half + 0.61, height / 2)), height } : this.asked;
    if (s) this.place(s);
  }
  get own(): Frame { return { radius: this.radius, height: this.box.max.y - this.box.min.y }; }

  look(at: Side): void { this.place({ ...SIDES[at], reach: at === 'start' ? 1 : this.stand().reach, shift: [0, 0, 0] }); }
  zoom(closer: boolean): void { const s = this.stand(); this.place({ ...s, reach: Math.min(6, Math.max(0.12, s.reach * (closer ? 0.8 : 1.25))) }); }
  turn(on: boolean): void { this.controls.autoRotate = on; this.ask(); }

  draw(look: Look): void {
    for (const m of this.plain) m.dispose();
    this.plain = [];
    if (look !== 'made') {
      const m = look === 'clay' ? new MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: DoubleSide }) : new MeshBasicMaterial({ wireframe: true });
      if (look === 'clay') m.color.setRGB(...CLAY); else m.color.setRGB(GREY * 0.7, GREY * 0.8, GREY);
      this.plain = [m];
    }
    for (const [mesh, own] of this.made) { mesh.material = look === 'made' ? own : this.plain[0]; mesh.castShadow = look !== 'wire'; }
    this.ask();
  }

  beside(on: boolean): void {
    if (this.person) { this.scene.remove(this.person); release(this.person); this.person = undefined; }
    if (on) {
      this.person = personOf();
      this.person.position.set(this.box.min.x - 0.42, this.box.min.y, this.box.getCenter(new Vector3()).z);
      this.scene.add(this.person);
    }
    this.reframe();
    this.ask();
  }

  /** Plays the animation at `clip` (it starts at its beginning when another one was on), or holds it where it is. */
  play(clip: number, on: boolean): void {
    const c = this.model?.clips[clip];
    if (!this.mixer || !c) return;
    const next = this.mixer.clipAction(c);
    if (next !== this.action) { this.action?.stop(); this.action = next; next.play(); }
    next.paused = !on;
    this.ask();
  }

  resize(w: number, h: number): void {
    if (!w || !h) return;
    const s = this.model ? this.stand() : undefined;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (s) { this.following = true; this.place(s); this.following = false; }
  }
  /** Stops drawing while nobody sees it. */
  setShown(on: boolean): void { this.shown = on; if (on) this.ask(); }

  /** Draws soon, once, however often it is asked. */
  ask(): void {
    if (!this.raf && this.shown) this.raf = requestAnimationFrame(this.tick);
  }
  private readonly tick = (now: number): void => {
    this.raf = 0;
    if (!this.shown) { this.at = 0; return; }
    const dt = this.at ? Math.min(0.1, (now - this.at) / 1000) : 0, plays = !!this.action && !this.action.paused;
    if (plays) this.mixer?.update(dt);
    const moved = this.controls.update(dt);
    this.renderer.render(this.scene, this.camera);
    const on = plays || moved || this.controls.autoRotate;
    this.at = on ? now : 0;
    if (on) this.ask();
  };

  /** Takes the model away, so the next one can stand there without new graphics. */
  clear(): void {
    this.mixer?.stopAllAction();
    for (const o of [this.model?.root, this.ground, this.shade]) if (o) { this.scene.remove(o); release(o); }
    this.made.clear();
    this.model?.dispose();
    this.model = this.mixer = this.action = this.ground = this.shade = undefined;
  }

  /** It from the front corner, as large as the picture holds, without the squares on the ground: for a list. */
  picture(): Promise<Blob | null> {
    if (this.ground) this.ground.visible = false;
    this.place({ ...START, reach: 1, shift: [0, 0, 0] });
    this.camera.updateMatrixWorld();
    const { min, max } = this.box, edge = [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => { const p = new Vector3(x, y, z).project(this.camera); return Math.max(Math.abs(p.x), Math.abs(p.y)); })));
    this.place({ ...START, reach: Math.min(1, Math.max(0.4, Math.max(...edge) * 1.12)), shift: [0, 0, 0] });
    this.renderer.render(this.scene, this.camera);
    return new Promise((done) => { this.canvas.toBlob(done, 'image/webp', 0.86); });
  }

  dispose(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.shown = false;
    this.leave?.();
    this.controls.dispose();
    this.mixer?.stopAllAction();
    for (const [mesh, own] of this.made) mesh.material = own;
    for (const m of this.plain) m.dispose();
    this.scene.environment?.dispose();
    release(this.scene);
    this.sun.dispose();
    this.model?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
