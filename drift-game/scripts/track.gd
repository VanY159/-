class_name Track
extends Node3D
## Траса: замкнена крива, її меш (асфальт, бордюри, відбійник) і геометричні запити.
## Фізичний рушій не потрібен: машина питає у траси, де вона відносно осьової лінії.

## Опорні точки (x, z) та висота (y). Перетягни точку - траса перебудується на старті.
const POINTS: Array[Vector3] = [
	Vector3(-60, 0, 0), Vector3(0, 0, 0), Vector3(60, 0, -2), Vector3(112, 1, -14),
	Vector3(132, 4, -52), Vector3(106, 7, -88), Vector3(62, 9, -84), Vector3(34, 12, -108),
	Vector3(48, 16, -150), Vector3(28, 19, -190), Vector3(-22, 21, -196), Vector3(-52, 20, -164),
	Vector3(-44, 17, -120), Vector3(-72, 13, -92), Vector3(-112, 11, -108), Vector3(-150, 8, -88),
	Vector3(-152, 4, -40), Vector3(-112, 1, -6),
]
const STEP := 2.0            ## крок між семплами, м
const HALF_WIDTH := 6.5      ## половина асфальту
const RAIL := 8.2            ## відстань від осі до відбійника
const START_INDEX := 22      ## де стоїть стартова арка

var samples: PackedVector3Array = []
var tangents: PackedVector3Array = []
var rights: PackedVector3Array = []
var curvature: PackedFloat32Array = []   ## 1/м, додатна = поворот праворуч
var length := 0.0
var count := 0
var spacing := STEP

const _ROAD_SHADER := preload("res://shaders/road.gdshader")


func _init() -> void:
	_build_samples()


func _ready() -> void:
	_build_road_mesh()
	_build_rails()
	_build_chevrons()
	_build_gate()


# --- геометрія -------------------------------------------------------------

func _build_samples() -> void:
	var n := POINTS.size()
	var dense: PackedVector3Array = []
	for i in n:
		for k in 20:
			dense.append(_catmull(POINTS[(i - 1 + n) % n], POINTS[i], POINTS[(i + 1) % n], POINTS[(i + 2) % n], k / 20.0))
	var pts := _resample(dense, STEP)
	for _pass in 12:
		var m := pts.size()
		var smoothed := pts.duplicate()
		for i in m:
			smoothed[i] = pts[(i - 1 + m) % m] * 0.25 + pts[i] * 0.5 + pts[(i + 1) % m] * 0.25
		pts = smoothed
	samples = _resample(pts, STEP)
	count = samples.size()
	spacing = length / count
	for i in count:
		var t := (samples[(i + 1) % count] - samples[(i - 1 + count) % count]).normalized()
		tangents.append(t)
		rights.append(Vector3(-t.z, 0, t.x).normalized())
	for i in count:
		var a := _flat(tangents[(i - 2 + count) % count])
		var b := _flat(tangents[(i + 2) % count])
		curvature.append(-a.signed_angle_to(b, Vector3.UP) / (4.0 * spacing))


static func _flat(v: Vector3) -> Vector3:
	return Vector3(v.x, 0, v.z).normalized()


static func _catmull(a: Vector3, b: Vector3, c: Vector3, d: Vector3, t: float) -> Vector3:
	return 0.5 * (2.0 * b + (c - a) * t + (2.0 * a - 5.0 * b + 4.0 * c - d) * t * t + (3.0 * b - a - 3.0 * c + d) * t * t * t)


func _resample(src: PackedVector3Array, step: float) -> PackedVector3Array:
	var n := src.size()
	var acc: PackedFloat32Array = [0.0]
	for i in n:
		acc.append(acc[i] + src[i].distance_to(src[(i + 1) % n]))
	length = acc[n]
	var m := roundi(length / step)
	var out: PackedVector3Array = []
	var j := 0
	for k in m:
		var s := length * k / m
		while acc[j + 1] < s:
			j += 1
		out.append(src[j].lerp(src[(j + 1) % n], (s - acc[j]) / (acc[j + 1] - acc[j])))
	return out


## Проєкція точки на вісь траси. `hint` - попередній індекс, щоб не шукати по всьому колу.
## Повертає {index, progress (м), lateral (м, + праворуч), height, tangent, right}.
func project(pos: Vector3, hint: int = -1) -> Dictionary:
	var best := 0
	var best_d := INF
	var from := 0
	var span := count
	if hint >= 0:
		from = hint - 12
		span = 25
	for k in span:
		var i := posmod(from + k, count)
		var d := Vector2(pos.x - samples[i].x, pos.z - samples[i].z).length_squared()
		if d < best_d:
			best_d = d
			best = i
	var tf := _flat(tangents[best])
	var along := (pos - samples[best]).dot(tf) / spacing
	var i0 := best if along >= 0.0 else posmod(best - 1, count)
	var i1 := (i0 + 1) % count
	var f := clampf(along if along >= 0.0 else along + 1.0, 0.0, 1.0)
	var centre := samples[i0].lerp(samples[i1], f)
	var right := rights[i0].lerp(rights[i1], f).normalized()
	return {
		index = best,
		progress = fposmod((i0 + f) * spacing, length),
		lateral = Vector3(pos.x - centre.x, 0, pos.z - centre.z).dot(right),
		height = centre.y,
		tangent = tangents[i0].lerp(tangents[i1], f).normalized(),
		right = right,
	}


func point_at(progress: float, lateral := 0.0) -> Vector3:
	var x := fposmod(progress / spacing, count)
	var i := int(x) % count
	var j := (i + 1) % count
	return samples[i].lerp(samples[j], x - int(x)) + rights[i].lerp(rights[j], x - int(x)) * lateral


func curvature_at(progress: float) -> float:
	return curvature[posmod(roundi(progress / spacing), count)]


func start_progress() -> float:
	return START_INDEX * spacing


# --- меші --------------------------------------------------------------------

func _strip(st: SurfaceTool, from_x: float, from_y: float, to_x: float, to_y: float, colour_fn := Callable()) -> void:
	for i in count:
		var j := (i + 1) % count
		var v0 := i * spacing
		var v1 := (i + 1) * spacing
		var a := samples[i] + rights[i] * from_x + Vector3.UP * from_y
		var b := samples[i] + rights[i] * to_x + Vector3.UP * to_y
		var c := samples[j] + rights[j] * to_x + Vector3.UP * to_y
		var d := samples[j] + rights[j] * from_x + Vector3.UP * from_y
		if colour_fn.is_valid():
			st.set_color(colour_fn.call(i))
		var nrm := (d - a).cross(b - a).normalized()
		for v: Array in [[a, from_x, v0], [d, from_x, v1], [c, to_x, v1], [a, from_x, v0], [c, to_x, v1], [b, to_x, v0]]:
			st.set_normal(-nrm)
			st.set_uv(Vector2(v[1], v[2]))
			st.add_vertex(v[0])


func _add_mesh(st: SurfaceTool, mat: Material, node_name: String, shadows := true) -> void:
	var mi := MeshInstance3D.new()
	mi.name = node_name
	mi.mesh = st.commit()
	mi.material_override = mat
	if not shadows:
		mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)


func _build_road_mesh() -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	_strip(st, -HALF_WIDTH, 0.0, HALF_WIDTH, 0.0)
	var mat := ShaderMaterial.new()
	mat.shader = _ROAD_SHADER
	mat.set_shader_parameter("half_width", HALF_WIDTH)
	mat.set_shader_parameter("start_v", start_progress())
	_add_mesh(st, mat, "Asphalt", false)

	# узбіччя та укіс, що ховає стик із рельєфом
	st = SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var gravel := func(i: int) -> Color:
		return Color("8a7560") if i % 2 == 0 else Color("826d59")
	_strip(st, HALF_WIDTH, -0.01, RAIL + 1.2, -0.06, gravel)
	_strip(st, -RAIL - 1.2, -0.06, -HALF_WIDTH, -0.01, gravel)
	_strip(st, RAIL + 1.2, -0.06, RAIL + 3.0, -2.5, gravel)
	_strip(st, -RAIL - 3.0, -2.5, -RAIL - 1.2, -0.06, gravel)
	# червоно-білі бордюри лише там, де є поворот
	for side: float in [-1.0, 1.0]:
		for i in count:
			if absf(curvature[i]) < 0.012:
				continue
			var j := (i + 1) % count
			st.set_color(Color("c9372c") if (i / 1) % 2 == 0 else Color("efe6d8"))
			st.set_normal(Vector3.UP)
			var a := samples[i] + rights[i] * side * (HALF_WIDTH - 0.1) + Vector3.UP * 0.03
			var b := samples[i] + rights[i] * side * (HALF_WIDTH + 0.6) + Vector3.UP * 0.07
			var c := samples[j] + rights[j] * side * (HALF_WIDTH + 0.6) + Vector3.UP * 0.07
			var d := samples[j] + rights[j] * side * (HALF_WIDTH - 0.1) + Vector3.UP * 0.03
			var quad := [a, d, c, a, c, b] if side > 0 else [a, c, d, a, b, c]
			for v: Vector3 in quad:
				st.add_vertex(v)
	_add_mesh(st, MeshKit.vertex_material(0.95), "Shoulder", false)


func _build_rails() -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var steel := func(_i: int) -> Color: return Color("c9c6c0")
	for side: float in [-1.0, 1.0]:
		var x := side * (RAIL + 0.05)
		# гофрований профіль із трьох граней
		_strip(st, x, 0.42, x + side * 0.08, 0.55, steel)
		_strip(st, x + side * 0.08, 0.55, x, 0.68, steel)
		_strip(st, x, 0.68, x + side * 0.05, 0.80, steel)
	var mat := MeshKit.vertex_material(0.4)
	mat.metallic = 0.35
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	_add_mesh(st, mat, "Rails")

	var post := BoxMesh.new()
	post.size = Vector3(0.12, 1.1, 0.12)
	var post_mat := StandardMaterial3D.new()
	post_mat.albedo_color = Color("77736d")
	post.material = post_mat
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = post
	var step := 2
	var per_side := count / step
	mm.instance_count = per_side * 2
	for i in per_side:
		var s := i * step
		for k in 2:
			var side := -1.0 if k == 0 else 1.0
			var origin := samples[s] + rights[s] * side * (RAIL + 0.2) + Vector3.UP * 0.25
			mm.set_instance_transform(i * 2 + k, Transform3D(_basis_at(s), origin))
	var posts := MultiMeshInstance3D.new()
	posts.name = "RailPosts"
	posts.multimesh = mm
	add_child(posts)


func _basis_at(i: int) -> Basis:
	return Basis(rights[i], Vector3.UP, -_flat(tangents[i])).orthonormalized()


## Жовті знаки-стрілки на зовнішньому боці крутих поворотів: видно, куди кидати машину.
func _build_chevrons() -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var i := 0
	while i < count:
		if absf(curvature[i]) > 0.03:
			var turn := signf(curvature[i])
			var pos := samples[i] - rights[i] * turn * (RAIL + 0.9)
			# знак дивиться назустріч машині, що під'їжджає
			var facing := (-_flat(tangents[i]) * 0.75 + rights[i] * turn * 0.65).normalized()
			var b := Basis.looking_at(-facing, Vector3.UP)
			var xf := Transform3D(b, pos + Vector3.UP * 1.5)
			MeshKit.box(st, xf, Vector3(1.5, 1.0, 0.08), Color("ffc531"))
			MeshKit.box(st, xf.translated_local(Vector3(0, -1.0, -0.06)), Vector3(0.12, 1.4, 0.08), Color("5b5751"))
			for k in 2:
				for h: float in [-1.0, 1.0]:
					var arm := Transform3D(Basis(Vector3.BACK, h * turn * 0.75), Vector3((k * 0.55 - 0.22) * turn, h * 0.2, 0.05))
					MeshKit.box(st, xf * arm, Vector3(0.17, 0.56, 0.04), Color("1b1a22"))
			i += 5
		else:
			i += 1
	_add_mesh(st, MeshKit.vertex_material(0.7), "Chevrons")


func _build_gate() -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var xf := Transform3D(_basis_at(START_INDEX), samples[START_INDEX])
	for side: float in [-1.0, 1.0]:
		MeshKit.box(st, xf.translated_local(Vector3(side * (RAIL + 0.8), 3.0, 0)), Vector3(0.5, 6.4, 0.5), Color("c9372c"))
	MeshKit.box(st, xf.translated_local(Vector3(0, 6.0, 0)), Vector3(RAIL * 2 + 2.6, 1.5, 0.4), Color("f6efe2"))
	for x in 28:
		for y in 2:
			if (x + y) % 2 == 0:
				MeshKit.box(st, xf.translated_local(Vector3((x - 13.5) * 0.66, 5.4 + y * 0.33 - 0.33, 0)), Vector3(0.66, 0.33, 0.46), Color("1b1a22"))
	_add_mesh(st, MeshKit.vertex_material(0.8), "Gate")
	for face in 2:
		var label := Label3D.new()
		label.text = "ПЕРЕВАЛ"
		label.font = preload("res://assets/RussoOne-Regular.ttf")
		label.font_size = 128
		label.pixel_size = 0.0068
		label.modulate = Color("1b1a22")
		label.outline_size = 0
		label.transform = xf.translated_local(Vector3(0, 6.22, 0.22 if face == 0 else -0.22)).rotated_local(Vector3.UP, 0.0 if face == 0 else PI)
		add_child(label)
