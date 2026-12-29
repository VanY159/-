class_name Scenery
extends Node3D
## Осінній перевал: рельєф, дерева, каміння, далекі гори. Усе генерується з одного зерна.

@export var world_seed := 7
@export var tree_count := 850

const CELL := 5.0
const MARGIN := 130.0
const FOLIAGE: Array[Color] = [
	Color("d9542b"), Color("e8822e"), Color("c23a2b"), Color("eaa53a"), Color("a8452f"), Color("8f8a3c"),
]

var _origin := Vector2.ZERO
var _w := 0
var _h := 0
var _heights: PackedFloat32Array = []
var _dist: PackedFloat32Array = []
var _noise := FastNoiseLite.new()


func build(track: Track) -> void:
	_noise.seed = world_seed
	_noise.frequency = 0.009
	_noise.fractal_octaves = 3
	_build_heightfield(track)
	_build_terrain()
	_build_mountains()
	_plant(track)


func _build_heightfield(track: Track) -> void:
	var lo := Vector2(INF, INF)
	var hi := -lo
	for s in track.samples:
		lo = lo.min(Vector2(s.x, s.z))
		hi = hi.max(Vector2(s.x, s.z))
	_origin = lo - Vector2.ONE * MARGIN
	var size := hi - lo + Vector2.ONE * MARGIN * 2.0
	_w = int(size.x / CELL) + 2
	_h = int(size.y / CELL) + 2
	var weight: PackedFloat32Array = []
	var road: PackedFloat32Array = []
	weight.resize(_w * _h)
	road.resize(_w * _h)
	_dist.resize(_w * _h)
	_dist.fill(1e6)
	_heights.resize(_w * _h)

	# Кожен шматок дороги "малює" свою висоту навколо себе.
	var reach := 65.0
	for i in range(0, track.count, 2):
		var s := track.samples[i]
		var x0 := maxi(0, int((s.x - reach - _origin.x) / CELL))
		var x1 := mini(_w - 1, int((s.x + reach - _origin.x) / CELL))
		var y0 := maxi(0, int((s.z - reach - _origin.y) / CELL))
		var y1 := mini(_h - 1, int((s.z + reach - _origin.y) / CELL))
		for y in range(y0, y1 + 1):
			for x in range(x0, x1 + 1):
				var dx := _origin.x + x * CELL - s.x
				var dz := _origin.y + y * CELL - s.z
				var d2 := dx * dx + dz * dz + 1.0
				var k := y * _w + x
				var wgt := 1.0 / (d2 * d2)
				weight[k] += wgt
				road[k] += wgt * s.y
				_dist[k] = minf(_dist[k], d2)

	for y in _h:
		for x in _w:
			var k := y * _w + x
			var px := _origin.x + x * CELL
			var pz := _origin.y + y * CELL
			var d := sqrt(_dist[k])
			_dist[k] = d
			var n := _noise.get_noise_2d(px, pz)
			var hill := remap(pz, 60.0, -240.0, -7.0, 30.0) + n * 26.0
			hill += smoothstep(55.0, 140.0, d) * (14.0 + 40.0 * absf(n))
			if weight[k] > 0.0:
				var road_y := road[k] / weight[k] - 0.6
				_heights[k] = lerpf(road_y, hill, smoothstep(14.0, 62.0, d))
			else:
				_heights[k] = hill


func _vertex(x: int, y: int) -> Vector3:
	return Vector3(_origin.x + x * CELL, _heights[y * _w + x], _origin.y + y * CELL)


func height_at(px: float, pz: float) -> float:
	var fx := clampf((px - _origin.x) / CELL, 0.0, _w - 1.001)
	var fy := clampf((pz - _origin.y) / CELL, 0.0, _h - 1.001)
	var x := int(fx)
	var y := int(fy)
	var a := lerpf(_heights[y * _w + x], _heights[y * _w + x + 1], fx - x)
	var b := lerpf(_heights[(y + 1) * _w + x], _heights[(y + 1) * _w + x + 1], fx - x)
	return lerpf(a, b, fy - y)


func distance_at(px: float, pz: float) -> float:
	var x := clampi(roundi((px - _origin.x) / CELL), 0, _w - 1)
	var y := clampi(roundi((pz - _origin.y) / CELL), 0, _h - 1)
	return _dist[y * _w + x]


func _ground_colour(a: Vector3, b: Vector3, c: Vector3) -> Color:
	var n := (c - a).cross(b - a).normalized()
	var mid := (a + b + c) / 3.0
	var v := _noise.get_noise_2d(mid.x * 6.0, mid.z * 6.0) * 0.5 + 0.5
	var grass := Color("6f6c38").lerp(Color("96713a"), v)
	return grass.lerp(Color("6d5a55"), smoothstep(0.90, 0.76, n.y))


func _build_terrain() -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for y in _h - 1:
		for x in _w - 1:
			var a := _vertex(x, y)
			var b := _vertex(x + 1, y)
			var c := _vertex(x + 1, y + 1)
			var d := _vertex(x, y + 1)
			MeshKit.tri(st, a, b, c, _ground_colour(a, b, c))
			MeshKit.tri(st, a, c, d, _ground_colour(a, c, d))
	_add(st, MeshKit.vertex_material(1.0), "Terrain", false)


func _build_mountains() -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var centre := Vector3(0, 0, -95)
	for layer in 2:
		var radius := 400.0 + layer * 240.0
		var sides := 46
		var col := Color("7d5a66") if layer == 0 else Color("a77b7c")
		var tops: Array[Vector3] = []
		var bases: Array[Vector3] = []
		for i in sides:
			var a := TAU * i / sides
			var dir := Vector3(cos(a), 0, sin(a))
			var peak := 45.0 + 85.0 * absf(_noise.get_noise_2d(cos(a) * 260.0 + layer * 900.0, sin(a) * 260.0)) * 2.0 + layer * 55.0
			tops.append(centre + dir * (radius + 60.0) + Vector3.UP * (peak * (1.0 if i % 2 == 0 else 0.72)))
			bases.append(centre + dir * radius + Vector3.DOWN * 50.0)
		for i in sides:
			var j := (i + 1) % sides
			MeshKit.quad(st, bases[i], tops[i], tops[j], bases[j], col)
	var mat := MeshKit.vertex_material(1.0)
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	_add(st, mat, "Mountains", false)


func _add(st: SurfaceTool, mat: Material, node_name: String, shadows: bool) -> void:
	var mi := MeshInstance3D.new()
	mi.name = node_name
	mi.mesh = st.commit()
	mi.material_override = mat
	if not shadows:
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)


# --- рослинність -----------------------------------------------------------

func _blob(st: SurfaceTool, centre: Vector3, r: Vector3, rng: RandomNumberGenerator, col: Color) -> void:
	var sides := 7
	var rings: Array = []
	for ring in 5:
		var phi := PI * ring / 4.0
		var pts: Array[Vector3] = []
		for s in sides:
			var a := TAU * (s + (ring % 2) * 0.5) / sides
			var jitter := 1.0 if ring in [0, 4] else rng.randf_range(0.86, 1.12)
			pts.append(centre + Vector3(cos(a) * sin(phi), cos(phi), sin(a) * sin(phi)) * r * jitter)
		rings.append(pts)
	for ring in 4:
		var shade := col.darkened(ring * 0.09)
		for s in sides:
			var t := (s + 1) % sides
			var up: Array[Vector3] = rings[ring]
			var dn: Array[Vector3] = rings[ring + 1]
			if ring < 3:
				MeshKit.tri(st, up[s], dn[t], dn[s], shade)
			if ring > 0:
				MeshKit.tri(st, up[s], up[t], dn[t], shade)


func _cone(st: SurfaceTool, base_y: float, top_y: float, r: float, r_top: float, col: Color, sides := 7) -> void:
	for s in sides:
		var a := TAU * s / sides
		var b := TAU * (s + 1) / sides
		var pa := Vector3(cos(a), 0, sin(a))
		var pb := Vector3(cos(b), 0, sin(b))
		MeshKit.quad(st, pa * r + Vector3.UP * base_y, pa * r_top + Vector3.UP * top_y,
				pb * r_top + Vector3.UP * top_y, pb * r + Vector3.UP * base_y, col)


func _maple_mesh() -> ArrayMesh:
	var rng := RandomNumberGenerator.new()
	rng.seed = 3
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	_cone(st, -1.0, 2.6, 0.28, 0.16, Color("5a4638"), 5)
	_blob(st, Vector3(0, 3.9, 0), Vector3(2.1, 1.8, 2.1), rng, Color.WHITE)
	_blob(st, Vector3(1.0, 5.1, 0.4), Vector3(1.4, 1.25, 1.4), rng, Color("fff2dc"))
	_blob(st, Vector3(-0.9, 5.0, -0.5), Vector3(1.3, 1.1, 1.3), rng, Color("ffe9d0"))
	return st.commit()


func _pine_mesh() -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	_cone(st, -1.0, 1.6, 0.26, 0.2, Color("8a6a55"), 5)
	_cone(st, 1.2, 4.0, 1.9, 0.5, Color("d8d8d8"))
	_cone(st, 2.9, 5.8, 1.5, 0.3, Color("ececec"))
	_cone(st, 4.7, 7.8, 1.05, 0.0, Color.WHITE)
	return st.commit()


func _rock_mesh() -> ArrayMesh:
	var rng := RandomNumberGenerator.new()
	rng.seed = 11
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	_blob(st, Vector3.ZERO, Vector3(1.0, 0.7, 0.85), rng, Color.WHITE)
	return st.commit()


func _plant(track: Track) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = world_seed
	var lists := {maple = [], pine = [], rock = []}
	var tries := 0
	while lists.maple.size() + lists.pine.size() < tree_count and tries < tree_count * 6:
		tries += 1
		var side := -1.0 if rng.randf() < 0.5 else 1.0
		var p := track.point_at(rng.randf() * track.length, side * (13.5 + 62.0 * pow(rng.randf(), 1.5)))
		if distance_at(p.x, p.z) < 14.5:
			continue
		var grove := _noise.get_noise_2d(p.x * 2.5 + 500.0, p.z * 2.5)
		if rng.randf() > 0.55 + grove:
			continue
		p.y = height_at(p.x, p.z) - 0.15
		var scale_by := rng.randf_range(0.8, 1.45)
		var xf := Transform3D(Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3(scale_by, scale_by * rng.randf_range(0.9, 1.2), scale_by)), p)
		if _noise.get_noise_2d(p.x * 1.4, p.z * 1.4 + 900.0) > 0.08:
			lists.pine.append([xf, Color("3f5a3c").lerp(Color("5c6b38"), rng.randf())])
		else:
			lists.maple.append([xf, FOLIAGE[rng.randi() % FOLIAGE.size()].lerp(Color("e8822e"), rng.randf() * 0.35)])
	for i in 130:
		var side := -1.0 if rng.randf() < 0.5 else 1.0
		var p := track.point_at(rng.randf() * track.length, side * rng.randf_range(12.5, 45.0))
		if distance_at(p.x, p.z) < 12.0:
			continue
		p.y = height_at(p.x, p.z)
		var xf := Transform3D(Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3.ONE * rng.randf_range(0.5, 1.9)), p)
		lists.rock.append([xf, Color("8c7f7c").lerp(Color("6f6266"), rng.randf())])
	_scatter(_maple_mesh(), lists.maple, "Maples")
	_scatter(_pine_mesh(), lists.pine, "Pines")
	_scatter(_rock_mesh(), lists.rock, "Rocks")


func _scatter(mesh: ArrayMesh, items: Array, node_name: String) -> void:
	mesh.surface_set_material(0, MeshKit.vertex_material(1.0))
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.use_colors = true
	mm.mesh = mesh
	mm.instance_count = items.size()
	for i in items.size():
		mm.set_instance_transform(i, items[i][0])
		mm.set_instance_color(i, items[i][1])
	var node := MultiMeshInstance3D.new()
	node.name = node_name
	node.multimesh = mm
	add_child(node)
