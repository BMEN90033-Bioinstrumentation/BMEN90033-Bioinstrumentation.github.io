// Scene 1, quarter-car suspension.
// Left pane: a Three.js model of one front corner (tube frame, double
// wishbones, coilover, upright, brake and wheel). The wheel follows the road
// profile u(t); the frame follows the sprung-mass response z(t); the linkage
// pose between them is solved each frame, so the arms swing, the wheel gains
// camber and the spring compresses by the true motion ratio.
// Right pane: the road input u(t) and the chassis displacement z(t).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

{
  const canvas = document.getElementById('carCanvas');
  const host = document.getElementById('carScene');
  const labels = document.getElementById('carLabels');
  const sub = document.getElementById('carSub');
  let mode = 'good';
  const params = {
    good: { zeta: 0.75, wn: 4.8, label: 'Well damped (ζ = 0.75)' },
    ring: { zeta: 0.12, wn: 5.0, label: 'Underdamped (ζ = 0.12)' },
    bad:  { zeta: -0.05, wn: 4.8, label: 'Unstable (ζ = −0.05)' },
  };

  // Time offset so we can rewind the animation to t=0 when the design changes.
  let lastTAnim = 0;
  let tReset = 0;

  function updateSub() {
    sub.textContent = params[mode].label;
    sub.className = 'sub ' + (mode === 'bad' ? 'bad' : mode === 'ring' ? 'warn' : 'ok');
  }
  updateSub();

  document.querySelectorAll('#carSeg button').forEach(b => {
    b.addEventListener('click', () => {
      document.querySelectorAll('#carSeg button').forEach(x => x.classList.remove('on'));
      b.classList.add('on');
      mode = b.getAttribute('data-v');
      cache.mode = null;
      updateSub();
      // Restart the animation so the bump enters fresh from the right.
      tReset = lastTAnim;
    });
  });

  // --- world/time constants ---
  const LOOP = 8.0;
  const ROAD_SPEED = 3.4;
  const BUMP_POS_WORLD = 2.8;
  const BUMP_HALFW = 0.35;
  const Y_RANGE = 1.5;            // plot range, in bump heights

  // Road profile u(t): vertical road height at the wheel's contact at time t.
  // Bump is a smooth cosine hump.
  function travelled(t) { return ROAD_SPEED * t; }
  function roadU(t) {
    const s = travelled(t);
    const d = s - BUMP_POS_WORLD;
    if (Math.abs(d) > BUMP_HALFW) return 0;
    return 0.5 * (1 + Math.cos(Math.PI * d / BUMP_HALFW));
  }

  // Road slope du/dt, needed because the damper acts on relative velocity.
  function roadUdot(t) {
    const d = travelled(t) - BUMP_POS_WORLD;
    if (Math.abs(d) > BUMP_HALFW) return 0;
    return -0.5 * Math.sin(Math.PI * d / BUMP_HALFW) * (Math.PI / BUMP_HALFW) * ROAD_SPEED;
  }

  // Chassis response z(t) to the road input u(t): a sprung mass on a spring
  // and damper whose lower end follows the road (rigid tyre), so both forces
  // act on the relative motion z - u:
  //   z'' + 2ζωₙ (z' - u') + ωₙ² (z - u) = 0
  // Integrated with semi-implicit Euler and cached across the loop window.
  let cache = { mode: null, z: null, dt: 0.01, tMax: 0 };
  function computeChassis() {
    if (cache.mode === mode) return;
    const p = params[mode];
    const dt = 0.005;
    const N = Math.ceil(LOOP / dt) + 2;
    const z = new Float32Array(N);
    let zv = 0, zp = 0;
    for (let i = 1; i < N; i++) {
      const t = i * dt;
      const u = roadU(t);
      const za = p.wn * p.wn * (u - zp) - 2 * p.zeta * p.wn * (zv - roadUdot(t));
      zv += za * dt;
      zp += zv * dt;
      z[i] = zp;
    }
    cache = { mode, z, dt, tMax: (N - 1) * dt };
  }
  function chassisZ(t) {
    computeChassis();
    if (t <= 0) return 0;
    const idx = t / cache.dt;
    const i0 = Math.floor(idx), i1 = Math.min(cache.z.length - 1, i0 + 1);
    const frac = idx - i0;
    return cache.z[i0] * (1 - frac) + cache.z[i1] * frac;
  }

  // ---------------------------------------------------------------
  // 3D model. Units are metres; x is outboard, y is up, z is the direction
  // of travel. The camera sits ahead of the car on the inboard side.
  // ---------------------------------------------------------------
  const BUMP_H = 0.065;      // bump height (m); u and z are in units of this
  const TYRE_R = 0.32;
  const v3 = (x, y, z = 0) => new THREE.Vector3(x, y, z);

  // Linkage hard points in the chassis frame at rest (front view, x-y plane).
  const P1 = { x: 0.24, y: 0.20 }, L0 = { x: 0.60, y: 0.185 };    // lower arm: inner pivot, ball joint
  const P2 = { x: 0.30, y: 0.47 }, U0 = { x: 0.57, y: 0.475 };    // upper arm: inner pivot, ball joint
  const W0 = { x: 0.72, y: TYRE_R };                              // wheel centre
  const TOP = { x: 0.40, y: 0.67 };                               // coilover top mount
  const ARM_Z = 0.19;                                             // half spread of the arm legs
  const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  const L1 = dist(P1, L0), L2 = dist(P2, U0), KP = dist(L0, U0);
  const TH0 = Math.atan2(L0.y - P1.y, L0.x - P1.x);
  const PHI0 = Math.atan2(U0.y - L0.y, U0.x - L0.x);
  const WREL = { x: W0.x - L0.x, y: W0.y - L0.y };                // wheel centre in the upright frame
  const MNT = { x: 0.62 * L1, y: 0.03 };                          // coilover lower mount in the arm frame

  // Four-bar pose for a lower-arm angle th: ball joints, upright rotation
  // (camber change) and wheel-centre height, all in the chassis frame.
  function pose(th) {
    const L = { x: P1.x + L1 * Math.cos(th), y: P1.y + L1 * Math.sin(th) };
    const d = dist(P2, L), ex = (L.x - P2.x) / d, ey = (L.y - P2.y) / d;
    const a = (L2 * L2 - KP * KP + d * d) / (2 * d);
    const hh = Math.sqrt(Math.max(0, L2 * L2 - a * a));
    const U = { x: P2.x + a * ex - hh * ey, y: P2.y + a * ey + hh * ex };
    const phi = Math.atan2(U.y - L.y, U.x - L.x) - PHI0;
    const wy = L.y + Math.sin(phi) * WREL.x + Math.cos(phi) * WREL.y;
    return { th, L, U, phi, wy };
  }
  // Lower-arm angle that puts the wheel centre at height wy (bisection; wy rises with th).
  function solve(wy) {
    let lo = TH0 - 0.7, hi = TH0 + 0.7;
    for (let i = 0; i < 28; i++) {
      const mid = (lo + hi) / 2;
      if (pose(mid).wy < wy) lo = mid; else hi = mid;
    }
    return pose((lo + hi) / 2);
  }
  console.assert(Math.abs(solve(W0.y).th - TH0) < 1e-4, 'suspension rest pose');

  // --- renderer, camera, lights ---
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  host.insertBefore(renderer.domElement, labels);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(window.T.sceneBg);
  scene.fog = new THREE.Fog(window.T.sceneBg, 3.5, 9);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 40);
  camera.position.set(-0.22, 0.72, 2.3);
  const CAM_TARGET = v3(0.42, 0.36, 0);
  const H_FOV = 26 * Math.PI / 180;       // the model is fitted to the pane width

  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(-1.2, 3.2, 2.4);
  key.target.position.set(0.45, 0.2, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -1.4, right: 1.4, top: 1.4, bottom: -1.4, near: 0.5, far: 9 });
  key.shadow.bias = -0.0004; key.shadow.normalBias = 0.015;
  scene.add(key, key.target);

  // --- materials ---
  const std = (color, metalness, roughness, extra) =>
    new THREE.MeshStandardMaterial(Object.assign({ color, metalness, roughness }, extra));
  const M = {
    frame: std(window.T.hex('slate'), 0.35, 0.45),
    arm: std(window.T.hex('grey'), 0.9, 0.32),
    cast: std(window.T.hex('grey'), 0.75, 0.55),
    dark: std(window.T.hex('ink'), 0.5, 0.4),
    spring: std(window.T.hex('ink'), 0.55, 0.28, { side: THREE.DoubleSide }),
    chrome: std(0xffffff, 1, 0.08),
    alloy: std(0xffffff, 1, 0.28, { side: THREE.DoubleSide }),
    disc: std(0xffffff, 1, 0.38),
    rubber: std(window.T.hex('ink'), 0, 0.85, { side: THREE.DoubleSide }),
    bump: std(0xffffff, 0, 0.8),
  };

  // --- small builders ---
  const UP = v3(0, 1, 0);
  const CYL = new THREE.CylinderGeometry(1, 1, 1, 24);
  const BALL = new THREE.SphereGeometry(1, 24, 16);
  function add(parent, geo, mat, pos) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    if (pos) m.position.copy(pos);
    parent.add(m);
    return m;
  }
  // Straight tube of radius r from a to b; setTube re-aims an existing one.
  function setTube(m, a, b) {
    const d = v3().subVectors(b, a), len = d.length();
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(UP, d.divideScalar(len));
    m.scale.set(m.userData.r, len, m.userData.r);
    return m;
  }
  function tube(parent, a, b, r, mat, ends) {
    const m = add(parent, CYL, mat);
    m.userData.r = r;
    if (ends) for (const p of [a, b]) add(parent, BALL, mat, p).scale.setScalar(r);
    return setTube(m, a, b);
  }
  // Solid of revolution about the x axis from a profile of [radius, axial] points.
  function lathe(parent, pts, mat, seg = 72) {
    const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg);
    g.rotateZ(-Math.PI / 2);
    return add(parent, g, mat);
  }
  // Disc or sleeve of radius r and length len, axis along 'x' or 'z'.
  function drum(parent, r, len, axis, mat, pos) {
    const m = add(parent, CYL, mat, pos);
    m.scale.set(r, len, r);
    if (axis === 'x') m.rotation.z = Math.PI / 2; else if (axis === 'z') m.rotation.x = Math.PI / 2;
    return m;
  }
  function canvasTexture(size, paint) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    paint(c.getContext('2d'), size);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  }

  // --- road: concrete slabs with a joint every ROAD_TILE metres, and the bump ---
  const ROAD_TILE = 2;
  const roadTex = canvasTexture(512, (g, n) => {
    g.fillStyle = CFG.colors().line; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = Math.random() < 0.5 ? CFG.ink(0.04 + Math.random() * 0.1) : 'rgba(255,255,255,0.25)';
      g.fillRect(Math.random() * n, Math.random() * n, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    g.fillStyle = CFG.ink(0.3); g.fillRect(0, 0, n, 3);          // slab joint
  });
  roadTex.repeat.set(40 / ROAD_TILE, 40 / ROAD_TILE);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), std(0xffffff, 0, 0.95, { map: roadTex }));
  road.receiveShadow = true;
  scene.add(road);

  const bumpShape = new THREE.Shape();
  for (let i = 0; i <= 40; i++) {
    const x = (i / 20 - 1) * BUMP_HALFW;
    bumpShape[i ? 'lineTo' : 'moveTo'](x, BUMP_H * 0.5 * (1 + Math.cos(Math.PI * x / BUMP_HALFW)));
  }
  const bump = add(scene, new THREE.ExtrudeGeometry(bumpShape, { depth: 2.4, bevelEnabled: false })
    .rotateY(Math.PI / 2).translate(-0.6, 0, 0), M.bump);
  bump.receiveShadow = true;

  // --- chassis: tube frame with the coilover tower (moves with z) ---
  const chassis = new THREE.Group();
  scene.add(chassis);
  {
    const ZB = 0.34, RAIL = 0.016, BRACE = 0.012;
    const A = P1, B = P2, Cc = { x: -0.02, y: 0.18 }, D = { x: -0.02, y: 0.50 };
    const f = (p, z) => v3(p.x, p.y, z);
    for (const p of [A, B, Cc, D]) tube(chassis, f(p, -ZB), f(p, ZB), RAIL, M.frame, true);
    for (const z of [-ZB, ZB]) {
      tube(chassis, f(A, z), f(B, z), RAIL, M.frame);
      tube(chassis, f(B, z), f(D, z), RAIL, M.frame);
      tube(chassis, f(D, z), f(Cc, z), RAIL, M.frame);
      tube(chassis, f(Cc, z), f(A, z), RAIL, M.frame);
      tube(chassis, f(A, z), f(D, z), BRACE, M.frame);
    }
    for (const s of [-1, 1]) {
      tube(chassis, f(B, s * 0.27), f(TOP, s * 0.07), BRACE, M.frame, true);
      tube(chassis, f(D, s * 0.27), f(TOP, s * 0.07), BRACE, M.frame);
    }
    tube(chassis, f(TOP, -0.07), f(TOP, 0.07), BRACE, M.frame);
    // steering rack, behind the axle line
    tube(chassis, v3(-0.02, 0.285, -0.11), v3(0.20, 0.285, -0.11), 0.019, M.dark, true);
    tube(chassis, f(Cc, -0.11), v3(-0.02, 0.285, -0.11), BRACE, M.frame);
  }
  const RACK_END = v3(0.20, 0.285, -0.11);

  // --- wishbones: A-arms pivoting on the frame rails ---
  function wishbone(pivot, len, r, withMount) {
    const g = new THREE.Group();
    g.position.set(pivot.x, pivot.y, 0);
    chassis.add(g);
    for (const s of [-1, 1]) {
      tube(g, v3(0, 0, s * ARM_Z), v3(len, 0, 0), r, M.arm);
      drum(g, 0.026, 0.06, 'z', M.dark, v3(0, 0, s * ARM_Z));         // rubber bush
    }
    add(g, BALL, M.arm, v3(len, 0, 0)).scale.setScalar(0.024);       // ball joint housing
    if (withMount) {
      const zb = ARM_Z * (1 - MNT.x / len);
      tube(g, v3(MNT.x, 0, -zb), v3(MNT.x, 0, zb), r, M.arm);
      for (const s of [-1, 1]) add(g, new THREE.BoxGeometry(0.034, 0.06, 0.006), M.arm, v3(MNT.x, 0.02, s * 0.026));
    }
    return g;
  }
  const lowerArm = wishbone(P1, L1, 0.014, true);
  const upperArm = wishbone(P2, L2, 0.011, false);

  // --- carrier: upright, hub, caliper and the spinning wheel (origin at the lower ball joint) ---
  const carrier = new THREE.Group();
  chassis.add(carrier);
  const spin = new THREE.Group();
  spin.position.set(WREL.x, WREL.y, 0);
  carrier.add(spin);
  const TIE_OUT = v3(0.03, 0.09, -0.11);            // tie-rod end on the steering arm
  {
    const s = new THREE.Shape();
    [[-0.022, -0.02], [0.026, -0.02], [0.06, 0.07], [0.07, 0.135], [0.06, 0.2], [0.0, 0.31], [-0.05, 0.31], [-0.05, 0.275],
      [0.012, 0.2], [0.02, 0.135], [0.012, 0.07]]
      .forEach((p, i) => s[i ? 'lineTo' : 'moveTo'](p[0], p[1]));
    add(carrier, new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.007, bevelThickness: 0.007, bevelSegments: 3 })
      .translate(0, 0, -0.025), M.cast);
    drum(carrier, 0.048, 0.08, 'x', M.cast, v3(0.095, WREL.y, 0));                       // hub bearing
    add(carrier, new THREE.BoxGeometry(0.03, 0.026, 0.1), M.cast, v3(0.03, 0.09, -0.065)); // steering arm
    add(carrier, BALL, M.dark, TIE_OUT).scale.setScalar(0.016);
    add(carrier, new RoundedBoxGeometry(0.075, 0.13, 0.062, 4, 0.014), M.dark, v3(0.1, WREL.y, 0.122)); // caliper

    // brake disc with cross-drilled holes
    drum(spin, 0.15, 0.022, 'x', M.disc, v3(-0.02, 0, 0));
    drum(spin, 0.078, 0.05, 'x', M.disc, v3(0, 0, 0));
    for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 12, r = i % 2 ? 0.128 : 0.104;
      drum(spin, 0.0055, 0.024, 'x', M.dark, v3(-0.02, r * Math.cos(a), r * Math.sin(a)));
    }

    // rim: barrel with flanges, ten spokes and a centre cap on the outboard face
    lathe(spin, [[0.216, -0.094], [0.204, -0.088], [0.2, -0.06], [0.188, -0.03], [0.188, 0.03], [0.2, 0.06], [0.204, 0.088], [0.216, 0.094]], M.alloy);
    for (let i = 0; i < 10; i++) {
      const sp = add(spin, new THREE.BoxGeometry(0.018, 0.15, 0.02), M.alloy);
      const a = Math.floor(i / 2) * 2 * Math.PI / 5 + (i % 2 ? 0.16 : -0.16);
      sp.position.set(0.06, 0.12 * Math.cos(a), 0.12 * Math.sin(a));
      sp.rotation.x = a;
    }
    drum(spin, 0.06, 0.03, 'x', M.alloy, v3(0.055, 0, 0));

    // tyre: carcass of revolution plus a textured tread band
    const half = new THREE.SplineCurve([[0.203, -0.086], [0.214, -0.101], [0.25, -0.112], [0.292, -0.107], [0.313, -0.094], [0.319, -0.078]]
      .map(p => new THREE.Vector2(p[0], p[1]))).getPoints(18).map(p => [p.x, p.y]);
    lathe(spin, half.concat(half.map(p => [p[0], -p[1]]).reverse()), M.rubber, 96);
    const tread = canvasTexture(128, (g, n) => {
      g.fillStyle = '#fff'; g.fillRect(0, 0, n, n);
      g.strokeStyle = '#000';
      g.lineWidth = 7;                                   // three circumferential grooves
      for (const y of [0.27, 0.5, 0.73]) { g.beginPath(); g.moveTo(0, y * n); g.lineTo(n, y * n); g.stroke(); }
      g.lineWidth = 9;                                   // angled shoulder and centre sipes
      for (const [y0, y1, dx] of [[0, 0.24, 0.3], [0.3, 0.47, -0.2], [0.53, 0.7, 0.2], [0.76, 1, -0.3]]) {
        g.beginPath(); g.moveTo(n * 0.5, y0 * n); g.lineTo(n * (0.5 + dx), y1 * n); g.stroke();
      }
    });
    tread.repeat.set(44, 1);
    const band = add(spin, new THREE.CylinderGeometry(TYRE_R, TYRE_R, 0.158, 96, 1, true).rotateZ(Math.PI / 2),
      std(0xffffff, 0, 0.85, { map: tread, bumpMap: tread, bumpScale: 2, color: window.T.hex('ink') }));
    band.material.color.multiplyScalar(1.6);             // tread blocks a shade lighter than the grooves
  }
  const tieRod = tube(chassis, RACK_END, v3(L0.x + TIE_OUT.x, L0.y + TIE_OUT.y, TIE_OUT.z), 0.008, M.chrome);

  // --- coilover: origin at the top mount, local -y towards the lower mount ---
  const coil = new THREE.Group();
  coil.position.set(TOP.x, TOP.y, 0);
  chassis.add(coil);
  const ROD_LEN = 0.33, BODY_LEN = 0.26, SEAT_TOP = 0.04, SEAT_BOT = 0.16;   // seats measured from each end
  const SPR_R = 0.043, WIRE_R = 0.0065, TURNS = 7;
  drum(coil, 0.02, 0.05, 'z', M.dark);                                         // top eye
  tube(coil, v3(0, 0, 0), v3(0, -ROD_LEN, 0), 0.008, M.chrome);                // piston rod
  drum(coil, 0.056, 0.008, 'y', M.dark, v3(0, -SEAT_TOP + 0.004, 0));          // upper spring seat
  drum(coil, 0.03, 0.03, 'y', M.dark, v3(0, -SEAT_TOP - 0.015, 0));            // bump stop
  const damper = new THREE.Group();                                            // body, rides on the lower mount
  coil.add(damper);
  drum(damper, 0.018, 0.04, 'z', M.dark);                                      // lower eye
  tube(damper, v3(0, 0.012, 0), v3(0, BODY_LEN, 0), 0.025, M.chrome);          // damper body
  drum(damper, 0.028, 0.012, 'y', M.dark, v3(0, BODY_LEN, 0));                 // seal cap
  drum(damper, 0.056, 0.008, 'y', M.dark, v3(0, SEAT_BOT - 0.004, 0));         // lower spring seat (adjuster collar)
  drum(damper, 0.04, 0.012, 'y', M.dark, v3(0, SEAT_BOT - 0.016, 0));          // lock ring

  // Coil spring as a tube swept along a helix. The end coils are closed
  // (pitch of one wire diameter) and the active coils share the remaining
  // length, so compression changes the pitch and leaves the wire round.
  const SEG = TURNS * 30, RAD = 10;
  const sPos = new Float32Array((SEG + 1) * (RAD + 1) * 3), sNor = new Float32Array(sPos.length);
  const springGeo = new THREE.BufferGeometry();
  springGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  springGeo.setAttribute('normal', new THREE.BufferAttribute(sNor, 3));
  {
    const idx = [];
    for (let i = 0; i < SEG; i++) for (let j = 0; j < RAD; j++) {
      const a = i * (RAD + 1) + j, b = a + RAD + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    springGeo.setIndex(idx);
  }
  const spring = add(coil, springGeo, M.spring, v3(0, -SEAT_TOP, 0));
  spring.frustumCulled = false;
  function setSpring(len) {
    const closed = 2 * WIRE_R, pitch = (len - 2 * WIRE_R - 2 * closed) / (TURNS - 2);
    const T = v3(), N = v3(), B = v3();
    let k = 0;
    for (let i = 0; i <= SEG; i++) {
      const tau = i / SEG * TURNS, a = tau * 2 * Math.PI;
      const active = CFG.clamp(tau - 1, 0, TURNS - 2), end = tau - active;       // turns spent in each zone
      const y = WIRE_R + end * closed + active * pitch;
      const dy = (tau > 1 && tau < TURNS - 1 ? pitch : closed) / (2 * Math.PI);
      N.set(Math.cos(a), 0, Math.sin(a));
      T.set(-SPR_R * Math.sin(a), -dy, SPR_R * Math.cos(a)).normalize();
      B.crossVectors(T, N);
      for (let j = 0; j <= RAD; j++, k += 3) {
        const p = j / RAD * 2 * Math.PI, c = Math.cos(p), s = Math.sin(p);
        const nx = c * N.x + s * B.x, ny = s * B.y, nz = c * N.z + s * B.z;
        sNor[k] = nx; sNor[k + 1] = ny; sNor[k + 2] = nz;
        sPos[k] = SPR_R * N.x + WIRE_R * nx; sPos[k + 1] = -y + WIRE_R * ny; sPos[k + 2] = SPR_R * N.z + WIRE_R * nz;
      }
    }
    springGeo.attributes.position.needsUpdate = true;
    springGeo.attributes.normal.needsUpdate = true;
  }

  function applyColors() {
    M.bump.color.set(CFG.colors().accent);
  }
  applyColors();

  // Pose the model for road input u and chassis displacement z (both in bump heights).
  const DOWN = v3(0, -1, 0), tmp = v3(), tmp2 = v3();
  function poseModel(u, z, s) {
    chassis.position.y = z * BUMP_H;
    const k = solve(TYRE_R + (u - z) * BUMP_H);
    lowerArm.rotation.z = k.th;
    upperArm.rotation.z = Math.atan2(k.U.y - P2.y, k.U.x - P2.x);
    carrier.position.set(k.L.x, k.L.y, 0);
    carrier.rotation.z = k.phi;
    spin.rotation.x = s / TYRE_R;

    // coilover between the tower and the mount on the lower arm
    const c = Math.cos(k.th), sn = Math.sin(k.th);
    tmp.set(P1.x + c * MNT.x - sn * MNT.y - TOP.x, P1.y + sn * MNT.x + c * MNT.y - TOP.y, 0);
    const len = tmp.length();
    coil.quaternion.setFromUnitVectors(DOWN, tmp.divideScalar(len));
    damper.position.y = -len;
    setSpring(len - SEAT_TOP - SEAT_BOT);

    // tie rod from the rack to the steering arm
    tmp2.copy(TIE_OUT).applyAxisAngle(v3(0, 0, 1), k.phi).add(carrier.position);
    setTube(tieRod, RACK_END, tmp2);

    bump.position.z = BUMP_POS_WORLD - s;
    road.position.z = -(s % ROAD_TILE);
    return k;
  }

  // --- labels: fixed positions at the pane edges, leaders to the moving parts ---
  function drawLabels(u, zTrue, k, C) {
    const { ctx, w, h } = CFG.setupCanvas(labels);
    const at = (p, local) => {
      (local ? chassis.localToWorld(p) : p).project(camera);
      return [(p.x + 1) / 2 * w, (1 - p.y) / 2 * h];
    };
    const leader = (x, y, [ax, ay]) => {
      ctx.strokeStyle = CFG.ink(0.45); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ax, ay); ctx.stroke();
      ctx.fillStyle = C.fg;
      ctx.beginPath(); ctx.arc(ax, ay, 2.5, 0, Math.PI * 2); ctx.fill();
    };
    const fmt = x => `${x >= 0 ? '+' : '−'}${Math.abs(x).toFixed(2)}`;
    const zShow = Math.abs(zTrue) < 0.005 ? 0 : zTrue;

    // chassis, top left
    leader(20, 56, at(v3(-0.02, 0.50, 0.34), true));
    CFG.label(ctx, 'chassis (sprung mass)', 14, 12, C.fg);
    CFG.label(ctx, `$z$ = ${fmt(zShow)}`, 14, 32, C.time);

    // coilover, top right; drops below the chassis label on a narrow pane
    const y2 = w < 350 ? 62 : 12;
    leader(w - 70, y2 + 20, at(coil.localToWorld(v3(0, -0.14, 0.05))));
    CFG.label(ctx, 'spring and damper', w - 14, y2, C.fg, { align: 'right' });

    // road input, bottom right
    leader(w - 70, h - 36, at(v3(W0.x, u * BUMP_H, 0.16)));
    CFG.label(ctx, `road $u$ = ${fmt(u)}`, w - 14, h - 32, C.accent, { align: 'right', halo: true });
  }

  let sizeKey = '';
  function fit() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h || sizeKey === w + 'x' + h) return;
    sizeKey = w + 'x' + h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = 2 * Math.atan(Math.tan(H_FOV / 2) / camera.aspect) * 180 / Math.PI;
    camera.updateProjectionMatrix();
    camera.lookAt(CAM_TARGET);
  }

  function draw(tAnim) {
    lastTAnim = tAnim;
    const tNow = Math.max(0, tAnim - tReset) % LOOP;
    const C = CFG.colors();
    const u = roadU(tNow), zTrue = chassisZ(tNow);

    fit();
    // drawn travel is limited to the plot range
    const k = poseModel(u, CFG.clamp(zTrue, -Y_RANGE, Y_RANGE), travelled(tNow));
    renderer.render(scene, camera);
    drawLabels(u, zTrue, k, C);

    const { ctx, w, h } = CFG.setupCanvas(canvas);
    CFG.clear(ctx, w, h);
    drawPlot(ctx, 0, 0, w, h, tNow, C);
  }

  // Road input u(t) and chassis response z(t) against time since the start
  // of the run, both in units of the bump height. The traces are drawn up to
  // the present time, where the pen sits.
  function drawPlot(ctx, px, py, pw, ph, tAnim, C) {
    const padL = 58, padR = 16, padT = 48, padB = 50;
    const x0 = px + padL, x1 = px + pw - padR;
    const yTop = py + padT, yBot = py + ph - padB;
    const midY = (yTop + yBot) / 2;
    const tNow = tAnim % LOOP;
    const xOf = t => x0 + (t / LOOP) * (x1 - x0);
    const yOf = v => midY - (v / Y_RANGE) * (yBot - yTop) / 2;

    ctx.lineWidth = 1;
    ctx.strokeStyle = C.grid;
    for (let t = 1; t <= LOOP; t++) {
      ctx.beginPath(); ctx.moveTo(xOf(t), yTop); ctx.lineTo(xOf(t), yBot); ctx.stroke();
    }
    for (const v of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(x0, yOf(v)); ctx.lineTo(x1, yOf(v)); ctx.stroke();
    }
    ctx.strokeStyle = C.gridStrong;
    ctx.beginPath(); ctx.moveTo(x0, midY); ctx.lineTo(x1, midY); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x0, yTop); ctx.lineTo(x0, yBot); ctx.lineTo(x1, yBot); ctx.stroke();

    CFG.ticks(ctx, 'bottom', [0, 2, 4, 6, 8], xOf, yBot, C.muted);
    CFG.ticks(ctx, 'left', [-1, 0, 1], yOf, x0, C.muted);
    CFG.label(ctx, '$t$ (s)', (x0 + x1) / 2, yBot + 26, C.muted, { align: 'center' });
    CFG.label(ctx, 'displacement / bump height', px + 14, midY, C.muted, { rotate: true, align: 'center', baseline: 'middle' });
    CFG.legend(ctx, x0, py + 24, [
      { mark: 'dash', text: 'road $u(t)$', color: C.accent },
      { mark: 'line', text: 'chassis $z(t)$', color: C.time },
    ]);

    // Traces, clipped to the frame so a growing response leaves the axes
    // instead of flattening against them.
    ctx.save();
    ctx.beginPath(); ctx.rect(x0, yTop, x1 - x0, yBot - yTop); ctx.clip();
    const N = Math.max(2, Math.ceil(tNow / LOOP * 480));
    const trace = (fn, color, lw, dash) => {
      ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.setLineDash(dash);
      ctx.beginPath();
      for (let i = 0; i <= N; i++) {
        const t = (i / N) * tNow;
        if (i === 0) ctx.moveTo(xOf(t), yOf(fn(t))); else ctx.lineTo(xOf(t), yOf(fn(t)));
      }
      ctx.stroke();
    };
    trace(roadU, C.accent, 1.6, [3, 3]);
    trace(chassisZ, C.time, 2.2, []);
    ctx.restore();
    ctx.setLineDash([]);

    // Pen at the present time, held at the frame edge when off scale.
    const yNow = CFG.clamp(yOf(chassisZ(tNow)), yTop, yBot);
    ctx.fillStyle = C.time;
    ctx.beginPath(); ctx.arc(xOf(tNow), yNow, 5, 0, Math.PI * 2); ctx.fill();
  }

  CFG.registerLoop(canvas, draw);
  window.addEventListener('theme-change', () => { applyColors(); draw(lastTAnim); });
  window.addEventListener('resize', () => draw(lastTAnim));
}
