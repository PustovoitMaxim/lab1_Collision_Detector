const W = 800, H = 600;
const COUNT = 2500;
const SPEED_MIN = 1, SPEED_MAX = 2;
const ANGULAR_SPEED_MIN = -0.03, ANGULAR_SPEED_MAX = 0.03;
const CIRCLE_RADIUS = 5;
const SQUARE_SIZE = 7;
const TRIANGLE_RADIUS = 5;

function dot(v1, v2) { return v1.x * v2.x + v1.y * v2.y; }
function normalize(v) {
    const len = Math.hypot(v.x, v.y);
    return len === 0 ? {x:0, y:0} : {x: v.x/len, y: v.y/len};
}
function rotatePoint(x, y, angle) {
    return {
        x: x * Math.cos(angle) - y * Math.sin(angle),
        y: x * Math.sin(angle) + y * Math.cos(angle)
    };
}

class Shape {
    constructor(x, y, vx, vy, type) {
        this.x = x; this.y = y;
        this.vx = vx; this.vy = vy;
        this.type = type;          
        this.angle = 0;
        this.angularVelocity = 0;
        this.color = `hsl(${Math.random() * 360}, 70%, 60%)`;
    }
    get radius() {
        if (this.type === 'circle') return CIRCLE_RADIUS;
        if (this.type === 'square') return Math.hypot(SQUARE_SIZE/2, SQUARE_SIZE/2);
        return TRIANGLE_RADIUS;
    }
    get obj() {
        const r = this.radius;
        return {
            minX: this.x - r,
            minY: this.y - r,
            maxX: this.x + r,
            maxY: this.y + r
        };
    }
    update() {
        this.x += this.vx;
        this.y += this.vy;
        if (this.type !== 'circle') this.angle += this.angularVelocity;
    }
    draw(ctx) {
        ctx.save();
        ctx.translate(this.x, this.y);
        if (this.type !== 'circle') ctx.rotate(this.angle);
        ctx.fillStyle = this.color;
        ctx.strokeStyle = 'black';
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (this.type === 'circle') {
            ctx.arc(0, 0, CIRCLE_RADIUS, 0, 2 * Math.PI);
        } else if (this.type === 'square') {
            ctx.rect(-SQUARE_SIZE/2, -SQUARE_SIZE/2, SQUARE_SIZE, SQUARE_SIZE);
        } else {
            const r = TRIANGLE_RADIUS;
            ctx.moveTo(0, -r);
            ctx.lineTo(r * Math.cos(Math.PI/6), r * Math.sin(Math.PI/6));
            ctx.lineTo(-r * Math.cos(Math.PI/6), r * Math.sin(Math.PI/6));
            ctx.closePath();
        }
        ctx.fill();
        ctx.stroke();
        ctx.restore();
    }
    getWorldVert() {
        if (this.type === 'circle') return [];
        let localVerts;
        if (this.type === 'square') {
            const s = SQUARE_SIZE/2;
            localVerts = [{x:-s,y:-s},{x:s,y:-s},{x:s,y:s},{x:-s,y:s}];
        } else {
            const r = TRIANGLE_RADIUS;
            localVerts = [{x:0,y:-r}, {x:r*Math.cos(Math.PI/6),y:r*Math.sin(Math.PI/6)}, {x:-r*Math.cos(Math.PI/6),y:r*Math.sin(Math.PI/6)}];
        }
        return localVerts.map(v => {
            const rot = rotatePoint(v.x, v.y, this.angle);
            return {x: this.x + rot.x, y: this.y + rot.y};
        });
    }
}

class QuadTree {
    constructor(x, y, w, h, capacity = 10, maxDepth = 8) {
        this.x = x;
        this.y = y;
        this.w = w;
        this.h = h;
        this.capacity = capacity;
        this.maxDepth = maxDepth;
        this.depth = 0;
        this.shapes = [];
        this.children = null;
    }
    insert(shape) {
        if (!this.contains(shape.obj)) return false;
        if (this.children) {
            for (let child of this.children) {
                if (child.insert(shape)) return true;
            }
            return false;
        }
        this.shapes.push(shape);
        if (this.shapes.length > this.capacity && this.depth < this.maxDepth) {
            this.subdivide();
        }
        return true;
    }
    contains(obj) {
        return !(obj.maxX < this.x || obj.minX > this.x + this.w ||
                 obj.maxY < this.y || obj.minY > this.y + this.h);
    }
    subdivide() {
        const halfW = this.w / 2;
        const halfH = this.h / 2;
        this.children = [
            new QuadTree(this.x, this.y, halfW, halfH, this.capacity, this.maxDepth),
            new QuadTree(this.x + halfW, this.y, halfW, halfH, this.capacity, this.maxDepth),
            new QuadTree(this.x, this.y + halfH, halfW, halfH, this.capacity, this.maxDepth),
            new QuadTree(this.x + halfW, this.y + halfH, halfW, halfH, this.capacity, this.maxDepth)
        ];
        for (let child of this.children) child.depth = this.depth + 1;
        for (let shape of this.shapes) {
            for (let child of this.children) {
                if (child.insert(shape)) break;
            }
        }
        this.shapes = [];
    }
    query(obj, result = []) {
        if (!this.intersects(obj)) return result;
        if (this.children) {
            for (let child of this.children) {
                child.query(obj, result);
            }
        } else {
            result.push(...this.shapes);
        }
        return result;
    }
    intersects(obj) {
        return !(obj.maxX < this.x || obj.minX > this.x + this.w ||
                 obj.maxY < this.y || obj.minY > this.y + this.h);
    }
    clear() {
        this.shapes = [];
        this.children = null;
    }
}

function circleVsCircle(c1, c2) {
    const dx = c1.x - c2.x, dy = c1.y - c2.y, dist = Math.hypot(dx, dy);
    const rSum = CIRCLE_RADIUS * 2;
    if (dist < rSum) {
        const overlap = rSum - dist;
        const nx = dx / dist || 1, ny = dy / dist || 0;
        return { collision: true, normal: {x: nx, y: ny}, depth: overlap };
    }
    return { collision: false };
}
function closestPointOnPolygon(center, vertices) {
    let minDist = Infinity, closest = null;
    const n = vertices.length;
    for (let i = 0; i < n; i++) {
        const a = vertices[i], b = vertices[(i+1)%n];
        const ab = {x: b.x - a.x, y: b.y - a.y};
        const lenSq = ab.x*ab.x + ab.y*ab.y;
        if (lenSq === 0) continue;
        const t = ((center.x - a.x)*ab.x + (center.y - a.y)*ab.y) / lenSq;
        const tClamped = Math.max(0, Math.min(1, t));
        const proj = {x: a.x + tClamped*ab.x, y: a.y + tClamped*ab.y};
        const dist = Math.hypot(center.x - proj.x, center.y - proj.y);
        if (dist < minDist) { minDist = dist; closest = proj; }
    }
    return { point: closest, distance: minDist };
}
function circleVsPolygon(circle, poly) {
    const vertices = poly.getWorldVert();
    const { point, distance } = closestPointOnPolygon({x: circle.x, y: circle.y}, vertices);
    if (distance < CIRCLE_RADIUS) {
        const dx = circle.x - point.x, dy = circle.y - point.y, len = Math.hypot(dx, dy);
        if (len === 0) return { collision: true, normal: {x:0, y:-1}, depth: CIRCLE_RADIUS };
        const normal = {x: dx/len, y: dy/len};
        const depth = CIRCLE_RADIUS - distance;
        return { collision: true, normal, depth };
    }
    return { collision: false };
}
function getAxes(vertices) {
    const axes = [];
    for (let i = 0; i < vertices.length; i++) {
        const a = vertices[i], b = vertices[(i+1)%vertices.length];
        const edge = {x: b.x - a.x, y: b.y - a.y};
        let nx = -edge.y, ny = edge.x;
        const len = Math.hypot(nx, ny);
        if (len > 0) axes.push({x: nx/len, y: ny/len});
    }
    return axes;
}
function projectPolygon(vertices, axis) {
    let min = Infinity, max = -Infinity;
    for (let v of vertices) {
        const proj = v.x*axis.x + v.y*axis.y;
        min = Math.min(min, proj); max = Math.max(max, proj);
    }
    return { min, max };
}
function polygonVsPolygon(p1, p2) {
    const verts1 = p1.getWorldVert(), verts2 = p2.getWorldVert();
    const axes = [...getAxes(verts1), ...getAxes(verts2)];
    let minOverlap = Infinity, bestAxis = null;
    for (let axis of axes) {
        const proj1 = projectPolygon(verts1, axis), proj2 = projectPolygon(verts2, axis);
        const overlap = Math.min(proj1.max, proj2.max) - Math.max(proj1.min, proj2.min);
        if (overlap < 0) return { collision: false };
        if (overlap < minOverlap) { minOverlap = overlap; bestAxis = axis; }
    }
    if (bestAxis) {
        const center1 = {x: p1.x, y: p1.y}, center2 = {x: p2.x, y: p2.y};
        const dir = {x: center2.x - center1.x, y: center2.y - center1.y};
        if (dot(dir, bestAxis) < 0) { bestAxis.x = -bestAxis.x; bestAxis.y = -bestAxis.y; }
        return { collision: true, normal: bestAxis, depth: minOverlap };
    }
    return { collision: false };
}
function checkCollision(a, b) {
    if (a.type === 'circle' && b.type === 'circle') return circleVsCircle(a, b);
    if (a.type === 'circle' && b.type !== 'circle') return circleVsPolygon(a, b);
    if (a.type !== 'circle' && b.type === 'circle') {
        const res = circleVsPolygon(b, a);
        if (res.collision) { res.normal.x = -res.normal.x; res.normal.y = -res.normal.y; }
        return res;
    }
    return polygonVsPolygon(a, b);
}

class Simulation {
    constructor(canvas, shapes, options = {}) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.shapes = shapes; 
        this.W = canvas.width;
        this.H = canvas.height;
        this.showFPS = options.showFPS || false;
        this.useQuadTree = options.useQuadTree !== false;
        this.fps = 0;
        this.frameCount = 0;
        this.lastTime = performance.now();
        this.quadTree = null;
    }
    rebuildQuadTree() {
        this.quadTree = new QuadTree(0, 0, this.W, this.H, 8, 10);
        for (let shape of this.shapes) {
            this.quadTree.insert(shape);
        }
    }
    handleWallCollisions(shape) {
        const r = shape.radius;
        if (shape.x - r < 0) { shape.x = r; shape.vx = -shape.vx; }
        else if (shape.x + r > this.W) { shape.x = this.W - r; shape.vx = -shape.vx; }
        if (shape.y - r < 0) { shape.y = r; shape.vy = -shape.vy; }
        else if (shape.y + r > this.H) { shape.y = this.H - r; shape.vy = -shape.vy; }
    }
    resolveCollisionsNaive() {
        const shapes = this.shapes;
        for (let i = 0; i < shapes.length; i++) {
            for (let j = i + 1; j < shapes.length; j++) {
                this.processPair(shapes[i], shapes[j]);
            }
        }
    }
    resolveCollisionsQuadTree() {
        this.rebuildQuadTree();
        const processed = new Set();
        for (let i = 0; i < this.shapes.length; i++) {
            const a = this.shapes[i];
            const candidates = this.quadTree.query(a.obj);
            for (let b of candidates) {
                if (a === b) continue;
                const id = Math.abs(a.id-b.id);
                if (processed.has(id)) continue;
                processed.add(id);
                this.processPair(a, b);
            }
        }
    }
    processPair(a, b) {
        const result = checkCollision(a, b);
        if (result.collision) {
            const n = result.normal, d = result.depth;
            a.x -= n.x * d / 2;
            a.y -= n.y * d / 2;
            b.x += n.x * d / 2;
            b.y += n.y * d / 2;
            const vrel = (a.vx - b.vx) * n.x + (a.vy - b.vy) * n.y;
            if (vrel < 0) {
                a.vx -= vrel * n.x;
                a.vy -= vrel * n.y;
                b.vx += vrel * n.x;
                b.vy += vrel * n.y;
            }
        }
    }
    update() {
        for (const s of this.shapes) s.update();
        for (const s of this.shapes) this.handleWallCollisions(s);
        if (this.useQuadTree) {
            this.resolveCollisionsQuadTree();
        } else {
            this.resolveCollisionsNaive();
        }
    }
    draw() {
        this.ctx.clearRect(0, 0, this.W, this.H);
        for (const s of this.shapes) s.draw(this.ctx);
        if (this.showFPS) {
            this.ctx.save();
            this.ctx.font = '16px Arial';
            this.ctx.fillStyle = 'black';
            this.ctx.fillText(`FPS: ${this.fps}`, this.W - 80, 30);
            this.ctx.fillText(`QuadTree: ${this.useQuadTree ? 'вкл' : 'выкл'}`, this.W - 200, 30);
            this.ctx.restore();
        }
    }
    animate() {
        this.frameCount++;
        const now = performance.now();
        const delta = now - this.lastTime;
        if (delta >= 1000) {
            this.fps = Math.round((this.frameCount * 1000) / delta);
            this.frameCount = 0;
            this.lastTime = now;
        }
        this.update();
        this.draw();
        requestAnimationFrame(() => this.animate());
    }
    start() { 
        this.shapes.forEach((s, idx) => s.id = idx);
        this.animate(); 
    }
}

function random(min, max) { return Math.random() * (max - min) + min; }
function createShapesForSimulation(count, types, canvasWidth, canvasHeight) {
    const shapes = [];
    for (let i = 0; i < count; i++) {
        const type = types[Math.floor(Math.random() * types.length)];
        let radius;
        if (type === 'circle') radius = CIRCLE_RADIUS;
        else if (type === 'square') radius = Math.hypot(SQUARE_SIZE/2, SQUARE_SIZE/2);
        else radius = TRIANGLE_RADIUS;
        const x = random(radius, canvasWidth - radius);
        const y = random(radius, canvasHeight - radius);
        const vx = random(SPEED_MIN, SPEED_MAX) * (Math.random() > 0.5 ? 1 : -1);
        const vy = random(SPEED_MIN, SPEED_MAX) * (Math.random() > 0.5 ? 1 : -1);
        const shape = new Shape(x, y, vx, vy, type);
        if (type !== 'circle') {
            shape.angle = random(0, 2 * Math.PI);
            shape.angularVelocity = random(ANGULAR_SPEED_MIN, ANGULAR_SPEED_MAX);
        }
        shapes.push(shape);
    }
    return shapes;
}

function runUnitTests() {
    console.log('=== Юнит тесты ===');
    function assert(condition, message) {
        if (condition) {
            console.log(`Success: ${message}`);
        } else {
            console.error(`Error: ${message}`);
        }
    }

    const c1 = new Shape(100, 100, 0, 0, 'circle');
    const c2 = new Shape(105, 100, 0, 0, 'circle');
    const resCC = circleVsCircle(c1, c2);
    assert(resCC.collision === true, 'Круг-круг должны столкнуться');
    assert(Math.abs(resCC.depth - (CIRCLE_RADIUS*2 - 5)) < 0.001, 'Глубина нормальная');

    const c3 = new Shape(100, 100, 0, 0, 'circle');
    const c4 = new Shape(130, 100, 0, 0, 'circle');
    assert(circleVsCircle(c3, c4).collision === false, 'Круг-круг не должны столкнуться');

    const circle = new Shape(100, 100, 0, 0, 'circle');
    const square = new Shape(102, 100, 0, 0, 'square');
    square.angle = 0;
    const resCirkSq = circleVsPolygon(circle, square);
    assert(resCirkSq.collision === true, 'Круг-квадрат должны столкнуться');

    const sq1 = new Shape(100, 100, 0, 0, 'square');
    const sq2 = new Shape(103, 100, 0, 0, 'square');
    sq1.angle = 0; sq2.angle = 0;
    const resSqSq = polygonVsPolygon(sq1, sq2);
    assert(resSqSq.collision === true, 'Квадрат-квадрат должны столкнуться');

    const tri = new Shape(102, 100, 0, 0, 'triangle');
    tri.angle = 0;
    const resCirkTri = circleVsPolygon(circle, tri);
    assert(resCirkTri.collision === true, 'Круг-треугольник должны столкнуться');

    const wallTestShape = new Shape(3, 100, -1, 0, 'circle');
    const fakeCanvas = { getContext: () => null, width: 800, height: 600 };
    const sim = new Simulation(fakeCanvas, [wallTestShape]);
    sim.handleWallCollisions(wallTestShape);
    assert(wallTestShape.x === CIRCLE_RADIUS, 'Столкновение с левой стенкой корректирует позицию');
    assert(wallTestShape.vx === 1, 'Скорость меняет знак при ударе о стену');

    const shapes = createShapesForSimulation(10, ['circle','square','triangle'], 800, 600);
    shapes.forEach((s, idx) => s.id = idx);
    const sim2 = new Simulation(fakeCanvas, shapes, { useQuadTree: true });
    try {
        sim2.resolveCollisionsQuadTree();
        assert(true, 'QuadTree отработал без ошибок');
    } catch (e) {
        assert(false, 'QuadTree выбросил исключение: ' + e);
    }
}

const mainCanvas = document.getElementById('mainCanvas');
const mainShapes = createShapesForSimulation(COUNT, ['circle','square','triangle'], 800, 600);
const mainSim = new Simulation(mainCanvas, mainShapes, { showFPS: true, useQuadTree: true });
mainSim.start();

runUnitTests();