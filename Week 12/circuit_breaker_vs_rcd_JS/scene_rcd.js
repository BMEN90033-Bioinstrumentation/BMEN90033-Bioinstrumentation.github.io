// Section 02 · Three.js model of a two-pole, two-module residual current
// device on a DIN rail, drawn with the faceplate up, and the circuit around
// it. The poles lie side by side across the width, as in a real device. The
// active and neutral conductors pass through one toroidal core. Equal and
// opposite currents leave the core without flux. A current that returns
// through earth bypasses the core, so the difference magnetises it; the
// sense winding then drives the trip relay, which withdraws the latch and
// lets both contacts open.
// The scene draws one half-cycle of the alternating currents, and the time
// scale is not physical.
import * as THREE from 'three';
import { V, col, solid, ease, stage, box, cyl, wire, housing, rail, terminal, DIN, beads, label } from './scene_kit.js';

const S = window.SAFE;
const st = stage(document.getElementById('scene-rcd'), {
    target: V(-0.4, -0.8, 0), az: 0.35, el: 0.35, azLim: [-1.7, 1.7], half: [8.0, 6.4], frame: frame
});
const scene = st.scene;

const cond = solid('--c-metal', { metalness: 0.35, roughness: 0.4 });
const mech = solid('--c-mech');
const pad = solid('--c-edge');

// ── Layout. Active at z = +ZP, neutral at z = -ZP; the core axis is x. ──
const YT = DIN.YT, ZP = 0.9, ZC = 0.3;    // conductor height, pole depth, depth through the core window
const XSUP = -6.6, XPIV = -1.3, XJ1 = -0.4, XJ2 = 2.2;   // supply end, contact pivots, the two jogs
const XSHORT = 4.9, XLOAD = 5.8, XFAULT = 6.9;
const XNE = -6.2, YE = -4.8, ZE = 1.2;    // neutral-earth link, earth surface and its half depth
const CX = 0.9, R = 1.1, RT = 0.3, RW = 0.42;            // core centre, ring radius, core and winding radii
const PHI = 0.6, TURNS = 9;               // half span of the sense winding around the ring, turns
const YBAR = 1.6, XYOKE = -1.8;           // latch bar height, yoke that couples the two arms
const TOG = V(-1.3, 2.6);
const FLOW = { normal: [2.5, 0.7], leak: [2.5, 0.7], overload: [5, 0.5], short: [13, 0.3] };

housing(scene, 3.6, false);
rail(scene, 4.2);

// ── Conductors: supply, contacts, core window, load ──
function pole(sz) {
    const z = sz * ZP, zc = sz * ZC;
    terminal(scene, -1, z, XSUP, cond, mech);
    terminal(scene, 1, z, XLOAD, cond, mech);
    scene.add(wire([V(-DIN.XT + 0.5, YT, z), V(XPIV - 1.05, YT, z)], 0.1, cond));
    scene.add(box(0.3, 0.16, 0.4, pad, V(XPIV - 0.9, YT - 0.15, z)));
    scene.add(wire([V(XPIV, YT, z), V(XJ1, YT, z), V(XJ1, YT, zc), V(XJ2, YT, zc), V(XJ2, YT, z), V(DIN.XT - 0.5, YT, z)], 0.1, cond));
    scene.add(wire([V(XLOAD, YT, z), V(XLOAD, YT, sz * 0.5)], 0.14, cond));
    const arm = new THREE.Group();
    arm.position.set(XPIV, YT, z);
    arm.add(box(1.0, 0.14, 0.4, cond, V(-0.5, 0)));
    scene.add(arm);
    return arm;
}
const arms = [pole(1), pole(-1)];
// An insulating yoke couples the two arms so that both poles open together.
// Its stem is held down by the latch bar.
const yoke = new THREE.Group();
const STEM = YBAR - 0.06 - (YT + 0.21);
yoke.add(box(0.14, 0.14, 2 * ZP + 0.4, mech, V(XYOKE, YT + 0.14)), box(0.14, STEM, 0.14, mech, V(XYOKE, YT + 0.21 + STEM / 2)));
const latchBar = box(2.4, 0.12, 0.25, mech);
scene.add(yoke, latchBar);

// ── Faceplate: toggle across both modules, test button ──
const toggle = new THREE.Group();
toggle.position.copy(TOG);
toggle.add(cyl(0.38, 1.1, 'z', mech), box(0.3, 1.4, 1.0, mech, V(0, 0.7)));
const TEST = V(1.3, 3.1, -ZP);
scene.add(toggle, box(0.5, 0.3, 0.5, solid('--c-shell'), TEST));

scene.add(box(0.9, 0.9, 1.0, solid('--c-load'), V(XLOAD, YT, 0)));

// ── Core, sense winding, trip relay ──
const coreMat = solid('--c-mech', { transparent: true, opacity: 0.5, depthWrite: false });
const core = new THREE.Mesh(new THREE.TorusGeometry(R, RT, 20, 72), coreMat);
core.rotation.y = Math.PI / 2;
core.position.set(CX, YT, 0);
scene.add(core);
const FLUX = col('--c-flux');

// Point on the ring at angle phi from the top, at radial offset rho from
// the core centreline and axial offset x.
function ring(phi, rho, x) { return V(CX + x, YT + (R + rho) * Math.cos(phi), (R + rho) * Math.sin(phi)); }
class Winding extends THREE.Curve {
    getPoint(u, target) {
        const th = 2 * Math.PI * TURNS * u;
        return (target || V()).copy(ring(PHI * (2 * u - 1), RW * Math.cos(th), RW * Math.sin(th)));
    }
}
const winding = new Winding();
scene.add(new THREE.Mesh(new THREE.TubeGeometry(winding, 300, 0.04, 8), cond));
const E0 = ring(-PHI, RW, 0), E1 = ring(PHI, RW, 0);
const Y1 = YBAR - 0.65, Y2 = YBAR - 0.3;  // lead height above the winding, and inside the relay
const leads = [E1, V(CX, Y1, E1.z), V(CX, Y1, 0.25), V(CX, Y2, 0.25), V(CX, Y2, -0.25), V(CX, Y1, -0.25), V(CX, Y1, E0.z), E0];
scene.add(wire(leads.slice(0, 4), 0.04, cond), wire(leads.slice(4), 0.04, cond));
scene.add(box(1.2, 0.7, 0.9, mech, V(CX, YBAR)));

// ── Earth, the neutral-earth link at the supply, and the two faults ──
scene.add(box(XFAULT - XSUP + 0.8, 0.2, 2 * ZE, solid('--c-earth'), V((XFAULT + XSUP) / 2, YE - 0.1)));
scene.add(wire([V(XNE, YT, -ZP), V(XNE, YE, -ZP)], 0.06, cond));
const faultMat = solid('--c-fault');
const shortLink = wire([V(XSHORT, YT, ZP), V(XSHORT, YT, -ZP)], 0.1, faultMat);
const fault = new THREE.Group();
fault.add(wire([V(XLOAD, YT, ZP), V(XFAULT, YT, ZP), V(XFAULT, YE, ZP)], 0.06, faultMat),
    box(0.6, 1.5, 0.6, solid('--c-body'), V(XFAULT, -2.9, ZP)));
scene.add(shortLink, fault);

// ── Currents ──
const loadI = beads(scene, '--c-i', 0.13, 260);
const leakI = beads(scene, '--c-fault', 0.13, 40);
const fluxB = beads(scene, '--c-flux', 0.12, 40, true);
const senseI = beads(scene, '--c-sense', 0.09, 60);
// Active from the supply to x, and neutral from x back to the supply.
function out(x) { return [V(XSUP, YT, ZP), V(XJ1, YT, ZP), V(XJ1, YT, ZC), V(XJ2, YT, ZC), V(XJ2, YT, ZP), V(x, YT, ZP)]; }
function back(x) { return [V(x, YT, -ZP), V(XJ2, YT, -ZP), V(XJ2, YT, -ZC), V(XJ1, YT, -ZC), V(XJ1, YT, -ZP), V(XSUP, YT, -ZP)]; }
const viaLoad = out(XLOAD).concat(back(XLOAD));
const viaShort = out(XSHORT).concat(back(XSHORT));
// The leakage current leaves on the active and returns through the body,
// the earth and the neutral-earth link, outside the core.
leakI.path(out(XFAULT).concat([V(XFAULT, YE + 0.13, ZP), V(XNE, YE + 0.13, ZP), V(XNE, YE + 0.13, -ZP), V(XNE, YT, -ZP), V(XSUP, YT, -ZP)]));
const circle = [];
for (let i = 0; i <= 48; i++) circle.push(ring(2 * Math.PI * i / 48, 0, 0));
fluxB.path(circle);
senseI.path(leads.concat(winding.getPoints(180)));

// ── Labels. The two poles coincide in a view from the side, so the neutral
// is named above the level of the conductors and the active below it. ──
label(scene, 'neutral', V(XSUP - 0.15, YT + 0.35, -ZP), 'l');
label(scene, 'active', V(XSUP - 0.15, YT - 0.35, ZP), 'l');
label(scene, 'earthed\nneutral', V(XNE - 0.15, -3.6, -ZP), 'l');
label(scene, 'earth', V(2.5, YE - 0.3, ZE), 'b');
label(scene, 'contacts', V(-2.9, -2.1), 'b', V(XPIV - 0.9, YT - 0.25, ZP));
label(scene, 'latch', V(-4.6, 2.2), 'l', V(-2.0, YBAR + 0.06));
label(scene, 'toggle', V(TOG.x, 4.45), 't');
label(scene, 'trip relay', V(1.5, 4.45), 't', V(CX + 0.2, YBAR + 0.35));
label(scene, 'test button', V(4.6, 3.6), 'r', V(TEST.x + 0.25, TEST.y + 0.1, TEST.z));
label(scene, 'sense winding', V(4.6, 2.6), 'r', ring(0.3, RW, RW));
label(scene, 'core', V(-0.05, -2.0), 'l', V(CX - RT, YT - R, 0));
label(scene, 'load', V(XLOAD, YT - 0.6, 0.5), 'b');
const faultLabel = label(scene, 'body', V(XFAULT - 0.45, -2.9, ZP), 'l');
const shortLabel = label(scene, 'short circuit', V(5.9, 1.5), 't', V(XSHORT, YT + 0.12, 0));

// ── Timeline ──
let t = 0, tTrip = -1, dist = 0, flux = 0;
function status() {
    S.out({
        'r-state': tTrip >= 0 ? 'open, tripped by the residual current'
            : S.p.mode === 'leak' ? 'closed, residual current in the core' : 'closed, no flux in the core'
    });
}
function restart() {
    const mode = S.p.mode;
    t = 0; tTrip = -1; dist = 0;
    fault.visible = faultLabel.visible = mode === 'leak';
    shortLink.visible = shortLabel.visible = shortLabel.leader.visible = mode === 'short';
    loadI.path(mode === 'short' ? viaShort : viaLoad);
    status();
}

function frame(dt) {
    const mode = S.p.mode, leak = mode === 'leak';
    t += dt;
    if (tTrip < 0 && leak && t > 2.4) { tTrip = t; status(); }
    const since = t - tTrip, tripped = tTrip >= 0;
    // The relay withdraws the latch bar, then the spring lifts both arms
    // and the toggle falls to off.
    const lift = tripped ? 0.5 * ease((since - 0.08) / 0.16) : 0;
    latchBar.position.set(CX - 0.6 - 1.2 + (tripped ? 0.45 * ease(since / 0.1) : 0), YBAR, 0);
    arms.forEach(function (a) { a.rotation.z = -lift; });
    yoke.position.y = (XPIV - XYOKE) * Math.sin(lift);
    toggle.rotation.z = 0.4 - (tripped ? 0.8 * ease((since - 0.08) / 0.25) : 0);

    const closed = !tripped || since < 0.08;
    flux += ((closed && leak ? 1 : 0) - flux) * Math.min(1, 6 * dt);
    coreMat.emissive.copy(FLUX).multiplyScalar(0.45 * flux);
    if (closed) dist += FLOW[mode][0] * dt;
    loadI.draw(dist, closed ? FLOW[mode][1] : 0);
    // Three times the load spacing, shifted by half of it, so a leakage bead
    // always sits midway between two load beads on the shared conductor.
    leakI.draw(dist + 0.35, closed && leak ? 2.1 : 0);
    fluxB.draw(0.6 * dist, flux > 0.5 ? 0.55 : 0, true);
    senseI.draw(0.6 * dist, flux > 0.5 ? 0.5 : 0, true);
}

window.addEventListener('safechange', restart);
restart();
st.run();
