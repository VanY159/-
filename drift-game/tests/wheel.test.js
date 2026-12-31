// node --test tests/wheel.test.js
const test = require('node:test');
const assert = require('node:assert');
const W = require('../web/wheel.js');

const rad = (d) => d * Math.PI / 180;
// обертання вектора навколо осі (Родріг)
const spin = (v, axis, a) => {
	const k = W.norm(axis), c = Math.cos(a), s = Math.sin(a), d = v[0] * k[0] + v[1] * k[1] + v[2] * k[2];
	const x = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]];
	return v.map((e, i) => e * c + x[i] * s + k[i] * d * (1 - c));
};
// годинник, прикріплений до керма під довільним кутом; кермо повернуте на deg
const watch = (deg, mount, tilt = 25) => {
	const inWheel = spin([0, 0, -1], [1, 0, 0], rad(tilt));     // тяжіння в осях керма, вісь керма = Y
	return spin(spin(inWheel, [0, 1, 0], -rad(deg)), mount.axis, mount.angle);
};

test('кермо читається за будь-якого положення годинника на руці', () => {
	for (let i = 0; i < 300; i++) {
		const mount = { axis: W.norm([Math.random() - .5, Math.random() - .5, Math.random() - .5]), angle: Math.random() * 6 };
		const cal = W.calibrate(watch(4, mount), watch(64, mount), watch(-46, mount));
		assert.ok(cal);
		assert.ok(Math.abs(W.steer(cal, watch(4, mount))) < 1e-6);
		assert.ok(W.steer(cal, watch(64, mount)) > 0.99);
		assert.ok(W.steer(cal, watch(-46, mount)) < -0.99);
		assert.ok(Math.abs(W.steer(cal, watch(34, mount)) - 0.474) < 0.02);
		assert.strictEqual(W.steer(cal, watch(100, mount)), 1);
	}
});

test('погане калібрування відхиляється', () => {
	const m = { axis: [0, 1, 0], angle: 0.4 };
	assert.strictEqual(W.calibrate(watch(0, m), watch(5, m), watch(-5, m)), null, 'майже не повертав');
	assert.strictEqual(W.calibrate(watch(0, m), watch(50, m), watch(30, m)), null, 'обидві пози в один бік');
	assert.strictEqual(W.calibrate(watch(0, m, 88), watch(50, m, 88), watch(-50, m, 88)), null, 'кермо лежить горизонтально');
});

test('ручник: кидок так, плавний поворот і повернення в центр ні', () => {
	const run = (points) => { const f = new W.Flick(); return points.some(([s, t]) => f.push(s, t)); };
	const ramp = (from, to, ms) => Array.from({ length: 41 }, (_, i) => [from + (to - from) * Math.min(1, i * 25 / ms), 1000 + i * 25]);
	assert.ok(run(ramp(0, 0.9, 150)));
	assert.ok(run(ramp(0, -0.9, 150)));
	assert.ok(run(ramp(0.6, -0.8, 200)), 'перекладка');
	assert.ok(!run(ramp(0, 0.9, 700)));
	assert.ok(!run(ramp(0.9, 0, 120)));
});
