// Shared Three.js helpers for the two device scenes on this page: the stage
// (renderer, camera, orbit controls, label layer, visibility-gated loop),
// the DIN-rail housing, rail and screw terminals common to both devices,
// conductors, moving current beads and labels with leader lines.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { guardWheel } from '../../components/orbit_wheel_guard.js';

export const V = (x, y, z) => new THREE.Vector3(x || 0, y || 0, z || 0);
export const col = (name) =>
    new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim());
export const solid = (name, o) =>
    new THREE.MeshStandardMaterial(Object.assign({ color: col(name), roughness: 0.55, metalness: 0.1 }, o));
// Smoothstep on [0, 1].
export const ease = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

// o.target: orbit centre. o.az, o.el: initial view angles in radians.
// o.azLim: azimuth limits. The labels are laid out for a view from the front
// and fade as the view turns towards an end or the top of the device.
// o.half: [width, height] half extents that must stay in view at any aspect.
// o.frame(dt): called once per rendered frame.
export function stage(host, o) {
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    host.appendChild(renderer.domElement);
    const labels = new CSS2DRenderer();
    Object.assign(labels.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
    host.appendChild(labels.domElement);

    const scene = new THREE.Scene();
    const WHITE = window.T.sceneBg;
    scene.background = new THREE.Color(WHITE);
    scene.add(new THREE.AmbientLight(WHITE, 1.2));
    const key = new THREE.DirectionalLight(WHITE, 2.4);
    key.position.set(6, 10, 14);
    const fill = new THREE.DirectionalLight(WHITE, 0.8);
    fill.position.set(-10, -4, 8);
    scene.add(key, fill);

    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 400);
    camera.position.set(Math.sin(o.az) * Math.cos(o.el), Math.sin(o.el), Math.cos(o.az) * Math.cos(o.el)).add(o.target);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(o.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minAzimuthAngle = o.azLim[0];
    controls.maxAzimuthAngle = o.azLim[1];
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = 1.6;
    guardWheel(controls, renderer.domElement, host.parentElement.querySelector('.hint'));

    // Leader lines and their end dots are drawn over the model.
    const INK = col('--c-edge');
    const lead = scene.userData.lead = new THREE.LineBasicMaterial({ color: INK, transparent: true, depthTest: false });
    const dot = scene.userData.dot = new THREE.PointsMaterial({ color: INK, size: 5, sizeAttenuation: false, transparent: true, depthTest: false });
    const ramp = (x, a, b) => Math.max(0, Math.min(1, (x - a) / (b - a)));
    const D = V();
    function draw() {
        // h: cosine of the elevation. D.z / h: cosine of the azimuth.
        D.copy(camera.position).sub(controls.target).normalize();
        const h = Math.hypot(D.x, D.z), k = Math.min(ramp(D.z / h, 0.74, 0.82), ramp(h, 0.86, 0.93));
        labels.domElement.style.opacity = k;
        lead.opacity = 0.5 * k;
        dot.opacity = k;
        renderer.render(scene, camera);
        labels.render(scene, camera);
    }

    // The camera distance is set so that o.half fits at the current aspect.
    function resize() {
        const r = host.getBoundingClientRect();
        if (!r.width || !r.height) return;
        renderer.setSize(r.width, r.height, false);
        labels.setSize(r.width, r.height);
        camera.aspect = r.width / r.height;
        const t = Math.tan(camera.fov * Math.PI / 360);
        const d = Math.max(o.half[0] / (t * camera.aspect), o.half[1] / t);
        camera.position.sub(controls.target).setLength(d).add(controls.target);
        controls.minDistance = 0.4 * d;
        controls.maxDistance = 1.25 * d;
        camera.updateProjectionMatrix();
        draw();
    }

    const clock = new THREE.Clock();
    let raf = 0;
    function frame() {
        raf = requestAnimationFrame(frame);
        controls.update();
        o.frame(Math.min(clock.getDelta(), 0.05));
        draw();
    }
    // Called once the scene is built. The loop runs only while the scene is in view.
    function run() {
        new ResizeObserver(resize).observe(host);
        resize();
        new IntersectionObserver(function (es) {
            es.forEach(function (e) {
                if (e.isIntersecting && !raf) { clock.getDelta(); raf = requestAnimationFrame(frame); }
                if (!e.isIntersecting && raf) { cancelAnimationFrame(raf); raf = 0; }
            });
        }, { threshold: 0.05 }).observe(host);
    }
    return { scene: scene, run: run };
}

export function box(w, h, d, mat, at) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    if (at) m.position.copy(at);
    return m;
}

// Cylinder of radius r with its axis along +x, +y or +z.
export function cyl(r, len, axis, mat, at) {
    const g = new THREE.CylinderGeometry(r, r, len, 20);
    if (axis === 'x') g.rotateZ(Math.PI / 2);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, mat);
    if (at) m.position.copy(at);
    return m;
}

// Round conductor through the points, with a sphere at every vertex.
const UP = V(0, 1, 0);
export function wire(pts, r, mat) {
    const g = new THREE.Group();
    const ball = new THREE.SphereGeometry(r, 14, 10), rod = new THREE.CylinderGeometry(r, r, 1, 14);
    pts.forEach(function (p, i) {
        const s = new THREE.Mesh(ball, mat);
        s.position.copy(p);
        g.add(s);
        if (!i) return;
        const d = p.clone().sub(pts[i - 1]), m = new THREE.Mesh(rod, mat);
        m.scale.set(1, d.length(), 1);
        m.position.copy(pts[i - 1]).addScaledVector(d, 0.5);
        m.quaternion.setFromUnitVectors(UP, d.normalize());
        g.add(m);
    });
    return g;
}

// ── DIN-rail modular device, 1 unit = 10 mm ──
// Both devices are drawn with the faceplate up and the rail underneath:
// x runs from the line terminals to the load terminals, y from the rail to
// the faceplate, z across the width (18 mm per module).
// YT: height of the terminals and the conductors that enter them.
export const DIN = { YT: -0.9, XT: 3.5 };
// Side profile: terminal shoulders at both ends, the nose that carries the
// toggle, and the notch that seats on the rail.
const PROFILE = [[-4.25, -3.2], [-4.25, 1.1], [-2.25, 1.1], [-2.25, 3], [2.25, 3], [2.25, 1.1], [4.25, 1.1],
    [4.25, -3.2], [1.75, -3.2], [1.75, -2.7], [-1.75, -2.7], [-1.75, -3.2]];
const WALL = 0.12;

// Housing of width w. cut = false: translucent volume with outlined edges.
// cut = true: the half behind the plane z = 0 as an open moulding, with the
// removed half shown by its outline only.
export function housing(scene, w, cut) {
    const shape = new THREE.Shape(PROFILE.map(function (p) { return new THREE.Vector2(p[0], p[1]); }));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2);
    scene.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo),
        new THREE.LineBasicMaterial({ color: col('--c-edge'), transparent: true, opacity: 0.3 })));
    if (!cut) {
        scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
            color: col('--c-case'), transparent: true, opacity: 0.55, side: THREE.BackSide, depthWrite: false
        })));
        return;
    }
    const mat = solid('--c-shell', { roughness: 0.9, metalness: 0 });
    scene.add(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: WALL, bevelEnabled: false }).translate(0, 0, -w / 2), mat));
    PROFILE.forEach(function (a, i) {
        const b = PROFILE[(i + 1) % PROFILE.length];
        scene.add(box(Math.abs(b[0] - a[0]) + WALL, Math.abs(b[1] - a[1]) + WALL, w / 2, mat,
            V((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -w / 4)));
    });
}

// TS 35 top-hat rail of the given length along z: base, two webs and the
// two flanges that the housing notch clips onto.
export function rail(scene, len) {
    const mat = solid('--c-shell', { metalness: 0.3, roughness: 0.4 });
    [[0, -3.5, 2.8, 0.1], [-1.35, -3.15, 0.1, 0.8], [1.35, -3.15, 0.1, 0.8], [-1.55, -2.8, 0.5, 0.1], [1.55, -2.8, 0.5, 0.1]]
        .forEach(function (q) { scene.add(box(q[2], q[3], len, mat, V(q[0], q[1]))); });
}

// Screw terminal at the line end (dir = -1) or load end (dir = +1) of the
// housing at depth z: cage clamp, clamp screw with its head under the
// shoulder, and the external wire out to x = xWire.
export function terminal(scene, dir, z, xWire, mat, screwMat) {
    const x = DIN.XT * dir, y = DIN.YT;
    scene.add(box(1.0, 0.9, 0.9, mat, V(x, y, z)));
    scene.add(cyl(0.15, 1.3, 'y', screwMat, V(x, y + 1.1, z)));
    scene.add(cyl(0.27, 0.16, 'y', screwMat, V(x, y + 1.83, z)));
    scene.add(wire([V(x + 0.5 * dir, y, z), V(xWire, y, z)], 0.14, mat));
}

// Beads that travel along a polyline to show a current. path(pts) sets the
// route. draw(s, gap, closed) places one bead every gap along it, shifted by
// the distance travelled s; gap = 0 hides the beads. A closed route takes
// the nearest spacing that divides its length. onTop draws the beads over
// whatever encloses them, for a quantity that lives inside a solid.
export function beads(scene, colorVar, r, max, onTop) {
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(r, 14, 10),
        new THREE.MeshBasicMaterial({ color: col(colorVar) }), max);
    mesh.frustumCulled = false;
    mesh.count = 0;
    if (onTop) { Object.assign(mesh.material, { depthTest: false, transparent: true }); mesh.renderOrder = 3; }
    scene.add(mesh);
    const M = new THREE.Matrix4(), P = V();
    let pts = [], cum = [0];
    return {
        path: function (p) {
            pts = p;
            cum = [0];
            for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + p[i].distanceTo(p[i - 1]));
        },
        draw: function (s, gap, closed) {
            const L = cum[cum.length - 1];
            let n = 0;
            if (gap > 0 && L > 0) {
                if (closed) gap = L / Math.max(1, Math.round(L / gap));
                let k = 1;
                for (let d = ((s % gap) + gap) % gap; d < L && n < max; d += gap) {
                    while (cum[k] < d) k++;
                    P.lerpVectors(pts[k - 1], pts[k], (d - cum[k - 1]) / (cum[k] - cum[k - 1] || 1));
                    mesh.setMatrixAt(n++, M.makeTranslation(P.x, P.y, P.z));
                }
                mesh.instanceMatrix.needsUpdate = true;
            }
            mesh.count = n;
        }
    };
}

// Label at a point, with an optional leader line that ends in a dot on the
// part it names.
// side: where the text sits relative to the point (t, b, l, r or c).
const CENTRE = { t: [0.5, 1], b: [0.5, 0], l: [1, 0.5], r: [0, 0.5], c: [0.5, 0.5] };
export function label(scene, text, at, side, to) {
    const div = document.createElement('div');
    div.className = 's3-label';
    div.textContent = text;
    const o = new CSS2DObject(div);
    o.position.copy(at);
    o.center.set(CENTRE[side][0], CENTRE[side][1]);
    scene.add(o);
    if (to) {
        o.leader = new THREE.Group();
        o.leader.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([to, at]), scene.userData.lead),
            new THREE.Points(new THREE.BufferGeometry().setFromPoints([to]), scene.userData.dot));
        o.leader.children.forEach(function (c) { c.renderOrder = 4; });
        scene.add(o.leader);
    }
    return o;
}
