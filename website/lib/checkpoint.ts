import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

// A short foreground pass over the paused stadium approach. Keep this scene
// separate so the transparent lane wings can rotate without re-drawing the bowl.
export function checkpoint(
  canvas: HTMLCanvasElement,
  qr: HTMLCanvasElement | null,
  match: string,
  gate: string,
  seat: string,
  approved: () => boolean,
) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!gl) throw Error("Use accessible reader");
  const renderer = new T.WebGLRenderer({
    canvas,
    context: gl,
    alpha: true,
    antialias: true,
  });
  const env = new RoomEnvironment(),
    pm = new T.PMREMGenerator(renderer);
  const probe = pm.fromScene(env, 0.04);
  env.dispose();
  pm.dispose();
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(42, 1, 0.01, 12);
  scene.environment = probe.texture;
  const key = new T.DirectionalLight(0xffead4, 2.1);
  key.position.set(-2, 3, 2);
  scene.add(key);
  const steel = new T.MeshStandardMaterial({
    color: 0x798795,
    metalness: 0.92,
    roughness: 0.27,
  });
  const edge = new T.MeshStandardMaterial({
    color: 0xd1d3d5,
    metalness: 1,
    roughness: 0.17,
  });
  const obsidian = new T.MeshStandardMaterial({
    color: 0x121820,
    metalness: 0.62,
    roughness: 0.31,
  });
  const black = new T.MeshStandardMaterial({
    color: 0x050608,
    roughness: 0.22,
  });
  const lens = new T.MeshStandardMaterial({
    color: 0x17305f,
    metalness: 0.6,
    roughness: 0.09,
  });
  const led = new T.MeshBasicMaterial({ color: 0x67d5ff });
  const glass = new T.MeshPhysicalMaterial({
    color: 0x93b4c4,
    transparent: true,
    opacity: 0.35,
    roughness: 0.08,
    metalness: 0.29,
    depthWrite: false,
  });
  function box(
    parent: T.Object3D,
    material: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    r = 0.005,
  ) {
    const m = new T.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), material);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  const wings = [-1, 1].map((s) => {
    const wing = new T.Group();
    scene.add(wing);
    wing.position.set(s * 0.59, -0.7, -0.9);
    box(wing, glass, -s * 0.28, 0, 0, 0.56, 1.11, 0.026, 0.012);
    box(wing, edge, -s * 0.28, 0.55, 0, 0.56, 0.024, 0.038);
    box(wing, led, -s * 0.28, 0.532, 0.016, 0.54, 0.008, 0.005);
    for (let i = 0; i < 5; i++)
      box(wing, steel, -s * 0.28, 0.27 - i * 0.028, 0, 0.55, 0.005, 0.029);
    box(scene, steel, 0.68 * s, -0.9, -0.88, 0.21, 1.45, 0.69, 0.052);
    box(scene, black, 0.68 * s, -0.185, -0.88, 0.211, 0.059, 0.69, 0.029);
    box(scene, led, 0.68 * s, -0.255, -0.535, 0.129, 0.013, 0.006);
    return wing;
  });
  const arm = new T.Group();
  scene.add(arm);
  const side = qr ? 1 : -1;
  box(arm, steel, side * 0.49, -0.68, -0.04, 0.093, 1.45, 0.086, 0.019);
  box(arm, obsidian, side * 0.25, 0, -0.04, 0.49, 0.068, 0.065, 0.016);
  function texture(
    width: number,
    height: number,
    paint: (c: CanvasRenderingContext2D) => void,
  ) {
    const sheet = document.createElement("canvas");
    sheet.width = width;
    sheet.height = height;
    paint(sheet.getContext("2d")!);
    const t = new T.CanvasTexture(sheet);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return new T.MeshBasicMaterial({ map: t });
  }
  function screen(
    parent: T.Object3D,
    mat: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
  ) {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  const tablet = new T.Group();
  arm.add(tablet);
  box(tablet, steel, 0, 0, 0, 0.353, 0.462, 0.064, 0.027);
  box(tablet, black, 0, 0, 0.031, 0.344, 0.451, 0.019, 0.019);
  const panel = texture(600, 740, (c) => {
    const g = c.createLinearGradient(0, 0, 520, 740);
    g.addColorStop(0, "#2b4353");
    g.addColorStop(0.42, "#101d2a");
    g.addColorStop(1, "#05101c");
    c.fillStyle = g;
    c.fillRect(0, 0, 600, 740);
    c.textAlign = "center";
    c.font = "bold 24px Arial";
    c.fillStyle = "#b7cfdf";
    c.fillText("W C   2 0 3 0    /    M O R O C C O", 300, 69);
    c.fillStyle = "#69d7ff";
    c.fillRect(45, 107, 510, 2);
    c.font = "bold 29px Arial";
    c.fillText("GATE   " + gate, 300, 680);
    c.fillStyle = "white";
    c.font = "bold 38px Arial";
    c.fillText(qr ? "TICKET READER" : "FAN ACCESS", 300, 192);
    if (qr) {
      c.fillStyle = "#97cee2";
      c.font = "26px Arial";
      c.fillText("OPTICAL SCAN     /     01", 300, 246);
    }
  });
  screen(tablet, panel, 0, -0.006, 0.041, 0.309, 0.381);
  for (const [x, r] of [
    [0, 0.009],
    [-0.027, 0.004],
    [0.027, 0.004],
  ]) {
    const m = new T.Mesh(
      new T.CylinderGeometry(r, r, 0.005, 24).rotateX(Math.PI / 2),
      x === 0 ? lens : led,
    );
    m.position.set(x, 0.204, 0.041);
    tablet.add(m);
  }
  const phone = new T.Group();
  scene.add(phone);
  const laser = new T.MeshBasicMaterial({
    color: 0xff4938,
    transparent: true,
    opacity: 0.88,
  });
  if (qr) {
    box(tablet, obsidian, 0, -0.027, 0.071, 0.218, 0.12, 0.093, 0.021);
    box(tablet, lens, 0, -0.033, 0.119, 0.18, 0.075, 0.009);
    box(tablet, laser, 0, -0.031, 0.125, 0.147, 0.006, 0.002);
    box(phone, edge, 0, 0, 0, 0.162, 0.328, 0.019, 0.009);
    box(phone, black, 0, 0, 0.008, 0.16, 0.326, 0.012, 0.006);
    box(phone, edge, 0.081, 0.047, 0, 0.003, 0.042, 0.006);
    const display = texture(480, 996, (c) => {
      c.fillStyle = "#071526";
      c.fillRect(0, 0, 480, 996);
      c.fillStyle = "#dde2ea";
      c.font = "bold 18px Arial";
      c.fillText("19:34", 26, 34);
      c.fillText("5G   ▰", 394, 34);
      c.fillStyle = "#151a21";
      c.fillRect(158, 7, 164, 34);
      c.fillStyle = "#961f33";
      c.beginPath();
      c.roundRect(20, 88, 440, 826, 28);
      c.fill();
      c.textAlign = "center";
      c.fillStyle = "#ffdfa2";
      c.font = "bold 22px Arial";
      c.fillText("W C   2 0 3 0    M O R O C C O", 240, 144);
      c.fillStyle = "#fff";
      c.font = "bold 35px Arial";
      c.fillText(match, 240, 217, 407);
      c.font = "25px Arial";
      c.fillText(seat, 240, 268, 400);
      c.drawImage(qr, 48, 318, 384, 384);
      c.font = "bold 38px Arial";
      c.fillText("GATE  " + gate, 240, 789);
      c.font = "20px Arial";
      c.fillText("D E M O   T I C K E T", 240, 858);
      c.fillRect(162, 968, 156, 6);
    });
    screen(phone, display, 0, 0, 0.0145, 0.151, 0.31);
    box(phone, laser, 0, 0, 0.016, 0.146, 0.002, 0.001);
  }
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const start = performance.now();
  let frame = 0,
    lastWidth = 0,
    lastHeight = 0,
    granted = 0;
  const ease = T.MathUtils.smootherstep;
  function draw(now: number) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w && h) {
      if (lastWidth !== w || lastHeight !== h) {
        renderer.setPixelRatio(Math.min(1.6, devicePixelRatio));
        renderer.setSize(w, h, false);
        lastWidth = w;
        lastHeight = h;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      }
      const t = reduced ? 1.7 : (now - start) / 1000;
      if (approved() && !granted) granted = now;
      const exit = granted ? (now - granted) / 1000 : 0;
      const open = ease(exit, 0.35, 1.42),
        arrive = ease(t, 0, 0.72);
      const small = T.MathUtils.clamp((1 - camera.aspect) * 1.5, 0, 1);
      camera.position.z = 1.04 + 0.31 * small + 1.55 * (1 - arrive);
      arm.position.x =
        side * ((qr ? 0.245 : 0.0) * (1 - 0.82 * small) + 0.95 * open);
      arm.position.y = qr ? 0.09 + 0.09 * small : 0;
      arm.rotation.y = -side * open * 0.74;
      wings.forEach((wing, i) => (wing.rotation.y = (i ? 1 : -1) * open * 1.5));
      if (qr) {
        const up = ease(t, 0.42, 1.53);
        phone.position.set(
          -0.097 * (1 - small),
          -0.57 + 0.54 * up - 0.07 * small - 0.62 * open,
          camera.position.z - 0.56 - 0.04 * small - 0.075 * up,
        );
        phone.rotation.set(
          -0.25 + 0.14 * up,
          0.34 - 0.17 * up,
          0.18 - 0.12 * up,
        );
        phone.children[phone.children.length - 1].position.y =
          0.069 * Math.sin(6 * t);
        laser.opacity = granted ? 0 : 0.95;
      }
      if (granted) led.color.setHex(0x49ffae);
      renderer.render(scene, camera);
    }
    frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);
  return () => {
    cancelAnimationFrame(frame);
    scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.geometry.dispose();
        o.material.map?.dispose();
        o.material.dispose();
      }
    });
    probe.dispose();
    renderer.dispose();
  };
}
