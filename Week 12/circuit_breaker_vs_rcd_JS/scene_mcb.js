// Section 01 · Three.js cutaway of a one-module miniature circuit breaker on
// a DIN rail, drawn with the faceplate up. The parts sit where they do in a
// real device: the solenoid above the arc chute at the line end, the
// contacts and the mechanism under the toggle, the bimetal strip at the load
// end. The load current runs from the line terminal through the solenoid
// coil, the fixed and moving contacts, a flexible braid and the bimetal
// strip to the load terminal. Two elements can rotate the latch and release
// the contact arm:
//     thermal    the heated bimetal bends and its trip bar pushes the latch
//     magnetic   the solenoid drives its plunger and striker into the latch
// The linkage is reduced to one rocker, and the time scale is not physical.
import * as THREE from 'three';
import { V, col, solid, ease, stage, box, cyl, wire, housing, rail, terminal, DIN, beads, label } from './scene_kit.js';

const S = window.SAFE;
const st = stage(document.getElementById('scene-mcb'), {
    target: V(0, 0.15, 0), az: 0.3, el: 0.12, azLim: [-1.7, 1.7], half: [7.4, 5.7], frame: frame
});
const scene = st.scene;

const cond = solid('--c-metal', { metalness: 0.35, roughness: 0.4 });
const mech = solid('--c-mech');
const pad = solid('--c-edge');

// ── Layout, all parts in the plane z = 0 ──
const YT = DIN.YT, XW = 6.2;                  // terminal height, outer end of the external wires
const AX = 0.3, CXL = -2.4, CXR = -0.8, CR = 0.5, TURNS = 8.5;   // solenoid axis height, ends, radius
const LATCH = V(1.0, 0.75), ARM = V(1.25, -1.25), TOG = V(-1.0, 2.6);
const ROD = 0.45, BAR = 0.7;                  // lever arms on the latch: striker below the pivot, trip bar above
const TH_ON = 2.871, TH_OFF = 3.534;          // contact arm angle, closed and open
const PADL = 1.65;                            // arm pivot to contact pad
const X0 = 1.95, Y0 = -2.3, LEN = LATCH.y + BAR - Y0;            // bimetal anchor and free length
const YTIP = Y0 + LEN;
const GAP = 0.15;                             // trip bar to latch with the strip cold
const BARL = X0 - 0.05 - (LATCH.x + 0.09 + GAP);
const XPMAX = 0.36;                           // plunger travel
// Bead speed and spacing for each condition.
const FLOW = { normal: [2.5, 0.8], leak: [2.5, 0.8], overload: [5, 0.5], short: [13, 0.3] };
const ARC = 0.55;                             // arc duration, s

housing(scene, 1.8, true);
rail(scene, 2.2);
terminal(scene, -1, 0, -XW, cond, mech);
terminal(scene, 1, 0, XW, cond, mech);

// ── Bimetal strip: two bonded layers, bent as a cantilever towards the latch ──
scene.add(wire([V(DIN.XT, YT - 0.45), V(DIN.XT, Y0), V(X0, Y0)], 0.09, cond));
scene.add(box(0.5, 0.3, 0.6, mech, V(X0, Y0 - 0.1)));
const NSEG = 16, SEG = LEN / NSEG;
const segGeo = new THREE.BoxGeometry(0.07, SEG * 1.04, 0.5);
const matA = solid('--c-metal'), matB = solid('--c-mech');
const coldA = matA.color.clone(), coldB = matB.color.clone(), HOT = col('--c-heat');
const layA = new THREE.InstancedMesh(segGeo, matA, NSEG), layB = new THREE.InstancedMesh(segGeo, matB, NSEG);
scene.add(layA, layB);
const bar = box(BARL, 0.12, 0.3, mech);
scene.add(bar);
// x of the strip centreline at arc length s for tip deflection d.
function stripX(s, d) { return X0 - d * (s / LEN) * (s / LEN); }
const Q = new THREE.Quaternion(), ZAX = V(0, 0, 1), M = new THREE.Matrix4(), ONE = V(1, 1, 1), P = V();
function setStrip(d, heat) {
    for (let i = 0; i < NSEG; i++) {
        const s = (i + 0.5) * SEG, a = Math.atan(2 * d * s / (LEN * LEN));
        const ox = 0.035 * Math.cos(a), oy = 0.035 * Math.sin(a);
        Q.setFromAxisAngle(ZAX, a);
        layA.setMatrixAt(i, M.compose(P.set(stripX(s, d) - ox, Y0 + s - oy, 0), Q, ONE));
        layB.setMatrixAt(i, M.compose(P.set(stripX(s, d) + ox, Y0 + s + oy, 0), Q, ONE));
    }
    layA.instanceMatrix.needsUpdate = layB.instanceMatrix.needsUpdate = true;
    matA.color.copy(coldA).lerp(HOT, heat);
    matB.color.copy(coldB).lerp(HOT, heat);
    bar.position.set(X0 - d - 0.05 - BARL / 2, YTIP, 0);
}

// ── Latch rocker and toggle ──
const latch = new THREE.Group();
latch.position.copy(LATCH);
latch.add(box(0.18, 1.85, 0.35, mech, V(0, 0.025)), cyl(0.12, 0.5, 'z', pad));
const toggle = new THREE.Group();
toggle.position.copy(TOG);
toggle.add(cyl(0.42, 0.9, 'z', mech), box(0.3, 1.4, 0.8, mech, V(0, 0.7)));
scene.add(latch, toggle);

// ── Contact arm, fixed contact, arc chute ──
// Arm frame: l along the arm from the pivot, w across it. The fixed contact
// lies on the side w < 0, and the arm opens towards w > 0.
function armPoint(l, w, th) {
    return V(ARM.x + l * Math.cos(th) - w * Math.sin(th), ARM.y + l * Math.sin(th) + w * Math.cos(th));
}
const arm = new THREE.Group();
arm.position.copy(ARM);
// The tail stands upright under the latch while the contacts are closed.
const tail = box(0.14, 1.0, 0.3, mech, V(0.5 * Math.sin(TH_ON), 0.5 * Math.cos(TH_ON)));
tail.rotation.z = -TH_ON;
arm.add(box(2.2, 0.16, 0.4, cond, V(0.7, 0)), box(0.24, 0.1, 0.42, pad, V(PADL, -0.13)), tail, cyl(0.12, 0.5, 'z', pad));
scene.add(arm);
const FIXED = armPoint(PADL, -0.23, TH_ON), CARRIER = armPoint(PADL, -0.43, TH_ON);
const fixedPad = box(0.24, 0.1, 0.42, pad, FIXED);
const carrier = box(0.3, 0.3, 0.42, cond, CARRIER);
fixedPad.rotation.z = carrier.rotation.z = TH_ON;
scene.add(fixedPad, carrier, wire([V(CXR, AX - CR), V(CARRIER.x, AX - CR), CARRIER], 0.09, cond));

// The arc runs between the pads and is driven sideways into the chute, whose
// plates lie across it.
const OPEN_PAD = armPoint(PADL, -0.13, TH_OFF);
const ARC_DIR = OPEN_PAD.clone().sub(FIXED).normalize();
const BLOW = V(ARC_DIR.y, -ARC_DIR.x);
const chute = new THREE.Group();
chute.position.copy(FIXED).lerp(OPEN_PAD, 0.5).addScaledVector(BLOW, 1.35);
chute.rotation.z = Math.atan2(ARC_DIR.y, ARC_DIR.x);
for (let i = -3; i <= 3; i++) chute.add(box(0.05, 1.3, 0.7, cond, V(i * 0.2, 0)));
scene.add(chute);

const arcMat = new THREE.MeshBasicMaterial({ color: col('--c-fault') });
let arc = null;
// k in (0, 1): progress from ignition to extinction. Any other value removes the arc.
function setArc(k, th) {
    if (arc) { scene.remove(arc); arc.geometry.dispose(); arc = null; }
    if (!(k > 0 && k < 1)) return;
    const b = armPoint(PADL, -0.13, th), pts = [];
    for (let i = 0; i <= 8; i++) {
        const u = i / 8, j = i % 8 ? 0.07 : 0;
        pts.push(FIXED.clone().lerp(b, u).addScaledVector(BLOW, 1.15 * k * Math.sin(Math.PI * u))
            .add(V((Math.random() - 0.5) * j, (Math.random() - 0.5) * j)));
    }
    arc = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.045, 6), arcMat);
    scene.add(arc);
}

// ── Solenoid: coil in series with the contacts, plunger and striker ──
// The helix starts on top at the line end and finishes underneath, beside
// the fixed contact.
class Helix extends THREE.Curve {
    getPoint(u, target) {
        const a = Math.PI / 2 + 2 * Math.PI * TURNS * u;
        return (target || V()).set(CXL + (CXR - CXL) * u, AX + CR * Math.sin(a), CR * Math.cos(a));
    }
}
const helix = new Helix();
scene.add(new THREE.Mesh(new THREE.TubeGeometry(helix, 240, 0.055, 8), cond));
const coilIn = [V(-DIN.XT + 0.5, YT), V(-2.75, YT), V(-2.75, AX + CR), V(CXL, AX + CR)];
scene.add(wire(coilIn, 0.09, cond));
const helixPts = helix.getPoints(136);
const plunger = new THREE.Group();
plunger.add(cyl(0.3, 1.6, 'x', mech, V((CXL + CXR) / 2 - 0.05, AX)));
const XROD = LATCH.x - 0.09 - 0.2;            // striker tip at rest, 0.2 short of the latch
plunger.add(cyl(0.06, XROD - CXR, 'x', cond, V((XROD + CXR) / 2, AX)));
scene.add(plunger);

// ── Braid from the contact arm to the free end of the strip; it follows both ──
const SB = LEN - 0.45;                        // attachment point along the strip
let braid = null, braidPts = [], braidKey = '';
function setBraid(d, th) {
    const key = d.toFixed(3) + th.toFixed(3);
    if (key === braidKey) return;
    braidKey = key;
    if (braid) { scene.remove(braid); braid.geometry.dispose(); }
    const curve = new THREE.CatmullRomCurve3([
        armPoint(-0.3, 0, th), V(1.6, -0.5), V(1.62, 0.4), V(stripX(SB, d) - 0.07, Y0 + SB)
    ]);
    braid = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.07, 8), cond);
    braidPts = curve.getPoints(12);
    scene.add(braid);
}

// ── Load current ──
const flow = beads(scene, '--c-i', 0.13, 220);
function currentPath(d) {
    const p = [V(-XW, YT)].concat(coilIn, helixPts,
        [V(CARRIER.x, AX - CR), FIXED, armPoint(PADL, 0, TH_ON), armPoint(-0.3, 0, TH_ON)], braidPts);
    for (let s = SB - 0.4; s > 0; s -= 0.4) p.push(V(stripX(s, d), Y0 + s));
    return p.concat([V(X0, Y0), V(DIN.XT, Y0), V(DIN.XT, YT), V(XW, YT)]);
}

// ── Labels. The leaders are drawn over the model. The contacts leader runs
// through the open position of the moving contact to the fixed contact. ──
label(scene, 'line', V(-5.4, YT + 0.2), 't');
label(scene, 'load', V(5.4, YT + 0.2), 't');
label(scene, 'solenoid coil', V(-3.6, 4.35), 't', V(-2.3, AX + CR + 0.06));
label(scene, 'toggle', V(TOG.x, 4.35), 't');
label(scene, 'latch', V(0.9, 4.35), 't', V(LATCH.x - 0.05, LATCH.y + 0.4));
label(scene, 'trip bar', V(2.7, 4.35), 't', V(1.6, YTIP + 0.06));
label(scene, 'plunger', V(-0.5, 1.3), 't', V(-0.4, AX + 0.06));
label(scene, 'bimetal strip', V(4.65, 2.3), 'r', V(X0 + 0.07, 1.2));
label(scene, 'arc chute', V(-3.3, -4.2), 'b', V(-2.25, -1.8));
label(scene, 'contacts', V(-0.3, -4.2), 'b', V(FIXED.x, FIXED.y));
label(scene, 'DIN rail', V(4.65, -3.9), 'r', V(1.4, -3.5));

// ── Timeline ──
let t = 0, heat = 0.1, xp = 0, tTrip = -1, cause = '', dist = 0;
function status() {
    S.out({
        'm-state': tTrip >= 0 ? 'open, tripped by the ' + cause
            : { normal: 'closed', leak: 'closed', overload: 'closed, bimetal heating', short: 'closed, fault current in the coil' }[S.p.mode]
    });
}
function restart() {
    t = 0; heat = 0.1; xp = 0; tTrip = -1; dist = 0;
    status();
}

function frame(dt) {
    const mode = S.p.mode;
    let live = tTrip < 0;
    t += dt;
    // Thermal element: an overload heats the strip. Otherwise it settles at
    // its running temperature, or cools to ambient once the contacts are open.
    if (live && mode === 'overload') heat = Math.min(1, heat + dt / 4.2);
    else heat += ((live ? 0.1 : 0) - heat) * Math.min(1, 0.8 * dt);
    const d = 0.3 * heat;
    // Magnetic element: the plunger is thrown while the fault current flows,
    // which lasts until the arc is extinguished. Its spring then returns it.
    const fire = mode === 'short' && t > 0.8 && (live || t - tTrip < ARC);
    xp = Math.max(0, Math.min(XPMAX, xp + (fire ? 2.5 : -1.5) * dt));
    // Latch rotation from whichever element pushes it further.
    const aBar = (d - GAP) / BAR, aRod = (xp - 0.2) / ROD, a = Math.max(0, aBar, aRod);
    if (live && a > 0.18) {
        tTrip = t; live = false;
        cause = aBar > aRod ? 'bimetal strip' : 'solenoid';
        status();
    }
    const since = t - tTrip;
    const th = TH_ON + (live ? 0 : (TH_OFF - TH_ON) * ease(since / 0.16));

    setStrip(d, heat);
    setBraid(d, th);
    plunger.position.x = xp;
    latch.rotation.z = live ? a : 0.18 + 0.12 * ease(since / 0.1);
    arm.rotation.z = th;
    // The toggle leans towards the line terminal when on.
    toggle.rotation.z = 0.4 - (live ? 0 : 0.8 * ease(since / 0.25));
    setArc(live ? 0 : since / ARC, th);

    if (live) {
        dist += FLOW[mode][0] * dt;
        flow.path(currentPath(d));
    }
    flow.draw(dist, live ? FLOW[mode][1] : 0);
}

window.addEventListener('safechange', restart);
restart();
st.run();
