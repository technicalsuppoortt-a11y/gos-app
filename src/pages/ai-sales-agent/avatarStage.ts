import {
  DirectionalLight, DoubleSide, HemisphereLight, Mesh, NoToneMapping, PerspectiveCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderer,
  type Material, type Object3D, type Texture,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { FaceStage, Mood } from './faceStage';
import { ease, SHUT, type Mouth, type MouthSource } from './lips';

type Moving = { mesh: Mesh; names: Record<string, number> };
const PICTURE_MS = 1000 / 40, MOST_DOTS = 2;
/** The mouth shapes of the file, and how far each may go. Open mouths look wrong when they are as wide as the file allows. */
const REACH: Record<keyof Mouth, [shape: string, most: number]> = { aa: ['aa', 0.8], E: ['E', 0.75], I: ['I', 0.75], O: ['O', 0.85], U: ['U', 0.85], SS: ['SS', 0.8], PP: ['PP', 0.9], jaw: ['jaw', 0.55] };

/**
 * One 3D person on a canvas: loads the file, looks at the visitor, breathes, blinks, nods while it listens, and moves its
 * lips to the sound. Three.js comes with this file, so a page loads it only when there is a 3D person to show.
 */
export class AvatarStage implements FaceStage {
  private readonly canvas: HTMLCanvasElement;
  private readonly drawer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(20, 1, 0.1, 20);
  private readonly bones: Record<string, Object3D> = {};
  private readonly rest = new Map<Object3D, { x: number; y: number; z: number }>();
  private moving: Moving[] = [];
  private lips: MouthSource | null = null;
  private mouth: Mouth = SHUT;
  private mood: Mood = 'listening';
  private frame = 0;
  private last = 0;
  private blinkAt = 1.6;
  private look = { x: 0, y: 0, toX: 0, toY: 0, at: 2 };
  private lively = 0;
  private smile = 1.1;
  private seen = true;
  private closed = false;
  private readonly watchers: { disconnect: () => void }[] = [];
  /** No wandering and no swaying for people who asked their device for less movement. The lips still move: they carry meaning. */
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly head = new Vector3();

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.drawer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    this.drawer.outputColorSpace = SRGBColorSpace;
    this.drawer.toneMapping = NoToneMapping;
    const front = new DirectionalLight(0xfff1e0, 1.9), back = new DirectionalLight(0xa78bfa, 1.3);
    front.position.set(1.2, 1.6, 2.5);
    back.position.set(-2, 1.5, -2);
    this.scene.add(new HemisphereLight(0xffffff, 0xb9a8f3, 2.1), front, back);
  }

  async load(file: string) {
    const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(file);
    if (this.closed) return clean(scene);
    this.scene.add(scene);
    scene.traverse(part => {
      this.bones[part.name] ??= part;
      if (!(part instanceof Mesh)) return;
      part.frustumCulled = false;
      const material = part.material as Material;
      // Hair and lashes are thin sheets with see-through edges.
      if (material.name === 'opacity') { Object.assign(material, { transparent: true, depthWrite: false, side: DoubleSide }); part.renderOrder = 2; }
      if (part.morphTargetDictionary && part.morphTargetInfluences) this.moving.push({ mesh: part, names: part.morphTargetDictionary });
    });
    for (const name of ['Head', 'Neck', 'Chest', 'EyeL', 'EyeR']) if (this.bones[name]) { const { x, y, z } = this.bones[name].rotation; this.rest.set(this.bones[name], { x, y, z }); }
    this.scene.updateMatrixWorld(true);
    this.bones.Head?.getWorldPosition(this.head);
    const sizes = new ResizeObserver(() => this.fit()), sight = new IntersectionObserver(([entry]) => { this.seen = entry.isIntersecting; });
    sizes.observe(this.canvas);
    sight.observe(this.canvas);
    this.watchers.push(sizes, sight);
    this.fit();
    this.draw(0);
    this.frame = requestAnimationFrame(this.tick);
  }

  /** What its lips follow. */
  follow(lips: MouthSource | null) { this.lips?.stop(); this.lips = lips; }
  be(mood: Mood) { this.mood = mood; }
  /** Its picture as a film, for the recording of the call. */
  film(): MediaStream | null { try { return this.canvas.captureStream(12); } catch { return null; } }
  close() {
    this.closed = true;
    cancelAnimationFrame(this.frame);
    this.watchers.forEach(watcher => watcher.disconnect());
    this.lips?.stop();
    clean(this.scene);
    this.drawer.dispose();
    // A phone allows only a few of these at the same time.
    this.drawer.forceContextLoss();
  }

  private fit() {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (!width || !height) return;
    this.drawer.setPixelRatio(Math.min(MOST_DOTS, window.devicePixelRatio || 1));
    this.drawer.setSize(width, height, false);
    const { camera, head } = this, shape = width / height;
    camera.aspect = shape;
    // Always the whole head: a wide room shows more air beside the shoulders, and a narrow one, such as a phone, cuts them
    // off a little and keeps the face in its upper half, above the words.
    const narrow = Math.max(0, 0.86 / shape - 1), away = 1.75 * (1 + narrow * 0.42);
    camera.position.set(0, head.y + 0.05 - narrow * 0.07, head.z + away);
    camera.lookAt(0, head.y - 0.02 - narrow * 0.07, head.z);
    camera.updateProjectionMatrix();
  }

  private readonly tick = (now: number) => {
    if (this.closed) return;
    this.frame = requestAnimationFrame(this.tick);
    if (!this.seen || document.hidden || now - this.last < PICTURE_MS) return;
    const passed = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.draw(passed);
  };

  private draw(passed: number) {
    const time = this.last / 1000;
    this.mouth = ease(this.mouth, this.lips?.now() ?? SHUT, passed);
    const loud = Math.min(1, this.mouth.jaw * 2 + this.mouth.SS * 0.3), speaking = this.mood === 'speaking' || loud > 0.08;
    this.lively += (loud - this.lively) * (1 - Math.exp(-passed * 4));
    this.setFace(time, speaking, passed);
    this.setHead(time, speaking, passed);
    this.drawer.render(this.scene, this.camera);
  }

  private setFace(time: number, speaking: boolean, passed: number) {
    for (const [name, [shape, most]] of Object.entries(REACH) as [keyof Mouth, [string, number]][]) this.shape(shape, this.mouth[name] * most);
    // A blink takes a fifth of a second. Now and then two come right after each other.
    if (time > this.blinkAt + 0.2) this.blinkAt = time + (Math.random() < 0.15 ? 0.12 : 2 + Math.random() * 3.6);
    const shut = Math.max(0, 1 - Math.abs(time - this.blinkAt - 0.1) / 0.1);
    // The lids rest a little low: wide open eyes look startled.
    const lids = Math.max(0.16, shut); this.shape('blinkL', lids); this.shape('blinkR', lids);
    this.smile += ((speaking ? 0.95 : this.mood === 'waiting' ? 1.1 : 1.4) - this.smile) * (1 - Math.exp(-passed * 5));
    this.shape('smileL', this.smile); this.shape('smileR', this.smile);
    this.shape('brow', this.lively * 0.15);
  }

  private setHead(time: number, speaking: boolean, passed: number) {
    const { look } = this, sway = this.calm ? 0 : 1, much = (speaking ? 1.5 : 1) * sway;
    if (time > look.at) { look.at = time + 0.8 + Math.random() * 2.6; const away = Math.random() < (speaking ? 0.35 : 0.2) * sway; look.toX = away ? (Math.random() - 0.5) * 0.26 : 0; look.toY = away ? (Math.random() - 0.5) * 0.14 : 0; }
    const quick = 1 - Math.exp(-passed * 18);
    look.x += (look.toX - look.x) * quick; look.y += (look.toY - look.y) * quick;
    for (const eye of ['EyeL', 'EyeR']) this.turn(eye, look.y, look.x, 0);
    // Somebody who listens nods a little now and then.
    const nod = !speaking && this.mood === 'listening' ? Math.max(0, Math.sin(time * 0.9) - 0.86) * Math.sin(time * 7) * 0.35 * sway : 0;
    this.turn('Head', Math.sin(time * 0.83) * 0.014 * much + nod + this.lively * 0.05, Math.sin(time * 0.47) * 0.034 * much + look.x * 0.18, Math.sin(time * 0.61) * 0.018 * much);
    this.turn('Neck', Math.sin(time * 0.57) * 0.008 * much, Math.sin(time * 0.39) * 0.015 * much, 0);
    this.turn('Chest', Math.sin(time * 1.5) * 0.006 * sway, Math.sin(time * 0.31) * 0.008 * much, 0);
  }

  private shape(name: string, value: number) { for (const { mesh, names } of this.moving) if (names[name] !== undefined) mesh.morphTargetInfluences![names[name]] = value; }
  private turn(name: string, x: number, y: number, z: number) { const bone = this.bones[name], rest = bone && this.rest.get(bone); if (rest) bone.rotation.set(rest.x + x, rest.y + y, rest.z + z); }
}

function clean(scene: Object3D) {
  scene.traverse(part => {
    if (!(part instanceof Mesh)) return;
    part.geometry.dispose();
    for (const material of [part.material].flat() as (Material & { map?: Texture | null })[]) { material.map?.dispose(); material.dispose(); }
  });
}
