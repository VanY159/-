shader_type spatial;
// UV.x - метри від осі, UV.y - метри вздовж траси.
uniform float half_width = 6.5;
uniform float start_v = 44.0;

float hash(vec2 p) {
	p = fract(p * vec2(0.1031, 0.1030));
	p += dot(p, p.yx + 33.33);
	return fract((p.x + p.y) * p.x);
}

float noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
			mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

float line(float d, float w, float aa) {
	return 1.0 - smoothstep(w - aa, w + aa, d);
}

void fragment() {
	float x = UV.x;
	float v = UV.y;
	float aa = fwidth(x) + 0.004;
	float far_fade = 1.0 - smoothstep(0.05, 0.5, fwidth(v));
	float grain = mix(0.5, noise(UV * 9.0), far_fade);
	float patches = noise(vec2(x * 0.35, v * 0.08));
	vec3 col = mix(vec3(0.052, 0.050, 0.060), vec3(0.095, 0.088, 0.092), patches * 0.7 + grain * 0.3);
	// темніші накатані смуги
	float lane = abs(abs(x) - 2.6);
	col *= 1.0 - 0.22 * (1.0 - smoothstep(0.3, 1.5, lane));

	float wear = 0.62 + 0.38 * noise(UV * vec2(5.0, 2.5));
	float edge = line(abs(abs(x) - (half_width - 0.45)), 0.08, aa);
	col = mix(col, vec3(0.72, 0.69, 0.62), edge * wear);
	float dash = step(fract(v / 8.0), 0.55);
	float centre = line(abs(x), 0.08, aa) * dash;
	col = mix(col, vec3(0.85, 0.50, 0.06), centre * wear);

	// шахова смуга старту
	float sv = v - start_v;
	if (sv > 0.0 && sv < 1.8) {
		float c = mod(floor(x / 0.6) + floor(sv / 0.6), 2.0);
		col = mix(vec3(0.03), vec3(0.75, 0.73, 0.68), c);
	}
	ALBEDO = col;
	ROUGHNESS = 0.82 - 0.15 * patches;
	SPECULAR = 0.35;
}
