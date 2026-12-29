class_name CarVisual
extends Node3D
## Кузов, колеса, фари. Меш зібрано кодом: купе в стилі 80-х, біле згори, чорне знизу.

@export var upper := Color("f4efe4")
@export var lower := Color("201d26")
@export var accent := Color("e8522c")

const WHEEL_R := 0.32
const AXLE_F := -1.28
const AXLE_R := 1.27

var _body := Node3D.new()
var _wheels: Array[Node3D] = []
var _spin := 0.0
var _roll := 0.0
var _pitch := 0.0
var _brake_mat := StandardMaterial3D.new()


func _ready() -> void:
	add_child(_body)
	_build_body()
	for z: float in [AXLE_F, AXLE_R]:
		for x: float in [-0.79, 0.79]:
			_wheels.append(_build_wheel(Vector3(x, WHEEL_R, z)))


func rear_wheel_position(side: float) -> Vector3:
	return to_global(Vector3(side * 0.79, 0.02, AXLE_R))


func _ring(z: float, w: float, lo: float, mid: float, hi: float) -> Array[Vector3]:
	return [Vector3(-w * 0.96, lo, z), Vector3(-w, mid, z), Vector3(-w * 0.88, hi, z),
			Vector3(w * 0.88, hi, z), Vector3(w, mid, z), Vector3(w * 0.96, lo, z)]


func _build_body() -> void:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var rings: Array = [
		_ring(-2.10, 0.74, 0.30, 0.50, 0.58),
		_ring(-1.96, 0.82, 0.20, 0.56, 0.69),
		_ring(-0.72, 0.85, 0.19, 0.64, 0.86),
		_ring(0.90, 0.86, 0.19, 0.67, 0.90),
		_ring(1.86, 0.84, 0.21, 0.68, 0.92),
		_ring(2.08, 0.78, 0.33, 0.64, 0.88),
	]
	var cols: Array[Color] = [lower, upper, upper, upper, lower, lower]
	for i in rings.size() - 1:
		var a: Array[Vector3] = rings[i]
		var b: Array[Vector3] = rings[i + 1]
		MeshKit.loft(st, a, b, cols)
	for e in 2:
		var r: Array[Vector3] = rings[0 if e == 0 else rings.size() - 1]
		for i in range(1, 5):
			if e == 0:
				MeshKit.tri(st, r[0], r[i + 1], r[i], lower)
			else:
				MeshKit.tri(st, r[0], r[i], r[i + 1], lower)

	# кабіна: скло, стійки, дах
	var base := [Vector3(-0.74, 0.86, -0.78), Vector3(0.74, 0.86, -0.78), Vector3(0.75, 0.90, 1.80), Vector3(-0.75, 0.90, 1.80)]
	var roof := [Vector3(-0.57, 1.29, -0.08), Vector3(0.57, 1.29, -0.08), Vector3(0.55, 1.27, 0.98), Vector3(-0.55, 1.27, 0.98)]
	for i in 4:
		var j := (i + 1) % 4
		_panel(st, base[j], roof[j], roof[i], base[i])
	MeshKit.quad(st, roof[3], roof[0], roof[1], roof[2], upper)
	# середня стійка
	for s: float in [-1.0, 1.0]:
		var pillar := Transform3D(Basis(Vector3.BACK, s * 0.42), Vector3(s * 0.665, 1.07, 0.62))
		MeshKit.box(st, pillar, Vector3(0.03, 0.44, 0.10), upper)
		MeshKit.box(st, Transform3D(Basis(), Vector3(s * 0.90, 0.92, -0.42)), Vector3(0.20, 0.12, 0.14), lower)
		# темні арки під колесами
		for z: float in [AXLE_F, AXLE_R]:
			MeshKit.wheel_disc(st, Transform3D(Basis(), Vector3(s * 0.80, 0.33, z)), 0.40, 0.125, 14, lower, Color("0d0c10"))
		# смуга вздовж борту
		MeshKit.box(st, Transform3D(Basis(), Vector3(s * 0.862, 0.60, 0.0)), Vector3(0.02, 0.05, 1.7), accent)
		# стійки спойлера
		MeshKit.box(st, Transform3D(Basis(), Vector3(s * 0.55, 0.99, 1.88)), Vector3(0.06, 0.18, 0.14), lower)
	MeshKit.box(st, Transform3D(Basis(Vector3.RIGHT, 0.10), Vector3(0, 1.10, 1.92)), Vector3(1.56, 0.04, 0.30), lower)
	# бампери, решітка, номер, вихлоп
	MeshKit.box(st, Transform3D(Basis(), Vector3(0, 0.30, -2.08)), Vector3(1.56, 0.20, 0.16), lower)
	MeshKit.box(st, Transform3D(Basis(), Vector3(0, 0.20, -2.14)), Vector3(1.50, 0.04, 0.22), accent)
	MeshKit.box(st, Transform3D(Basis(), Vector3(0, 0.36, 2.08)), Vector3(1.56, 0.22, 0.14), lower)
	MeshKit.box(st, Transform3D(Basis(), Vector3(0, 0.55, 2.13)), Vector3(0.46, 0.13, 0.02), Color("f6efe2"))
	MeshKit.wheel_disc(st, Transform3D(Basis(Vector3.UP, PI / 2), Vector3(0.48, 0.24, 2.14)), 0.055, 0.20, 8, Color("9a969a"), Color("15131a"))
	var paint := MeshKit.vertex_material(0.32)
	paint.metallic_specular = 0.6
	_add(st, paint)

	# фари (підняті "очі")
	st = SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for s: float in [-1.0, 1.0]:
		MeshKit.box(st, Transform3D(Basis(), Vector3(s * 0.56, 0.80, -1.70)), Vector3(0.34, 0.15, 0.04), Color("fff3cf"))
		MeshKit.box(st, Transform3D(Basis(), Vector3(s * 0.62, 0.47, -2.09)), Vector3(0.22, 0.09, 0.05), Color("ffb24a"))
	var lamp := MeshKit.vertex_material(0.3)
	lamp.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_add(st, lamp)
	st = SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for s: float in [-1.0, 1.0]:
		MeshKit.box(st, Transform3D(Basis(Vector3.RIGHT, -0.12), Vector3(s * 0.56, 0.79, -1.60)), Vector3(0.40, 0.19, 0.17), upper)
	_add(st, paint)

	st = SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for s: float in [-1.0, 1.0]:
		MeshKit.box(st, Transform3D(Basis(), Vector3(s * 0.52, 0.72, 2.06)), Vector3(0.44, 0.15, 0.10), Color.WHITE)
	_brake_mat.albedo_color = Color("8c1a14")
	_brake_mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	_add(st, _brake_mat)


## Скляна панель у білій рамці.
func _panel(st: SurfaceTool, a: Vector3, b: Vector3, c: Vector3, d: Vector3) -> void:
	MeshKit.quad(st, a, b, c, d, upper)
	var n := (c - a).cross(b - a).normalized() * 0.012
	var mid := (a + b + c + d) * 0.25
	var g: Array[Vector3] = []
	for p: Vector3 in [a, b, c, d]:
		var q := p.lerp(mid, 0.10)
		g.append(Vector3(q.x, lerpf(p.y, mid.y, 0.16), q.z) + n)
	MeshKit.quad(st, g[0], g[1], g[2], g[3], Color("2a2f42"))


func _add(st: SurfaceTool, mat: Material) -> void:
	var mi := MeshInstance3D.new()
	mi.mesh = st.commit()
	mi.material_override = mat
	_body.add_child(mi)


func _build_wheel(at: Vector3) -> Node3D:
	var pivot := Node3D.new()
	pivot.position = at
	add_child(pivot)
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	MeshKit.wheel_disc(st, Transform3D(), WHEEL_R, 0.22, 16, Color("17151b"), Color("1d1b21"))
	MeshKit.wheel_disc(st, Transform3D(), 0.205, 0.235, 12, Color("cfc8bb"), Color("3a363d"))
	for k in 4:
		var spoke := Transform3D(Basis(Vector3.RIGHT, PI * k / 4.0), Vector3.ZERO)
		MeshKit.box(st, spoke, Vector3(0.25, 0.39, 0.055), Color("e6dfd0"))
	var mi := MeshInstance3D.new()
	mi.mesh = st.commit()
	mi.material_override = MeshKit.vertex_material(0.6)
	pivot.add_child(mi)
	return pivot


func animate(car: Car, dt: float) -> void:
	var k := 1.0 - exp(-8.0 * dt)
	var side_g := car.turn_rate * car.speed
	_roll = lerpf(_roll, clampf(side_g * 0.0052, -0.11, 0.11), k)
	_pitch = lerpf(_pitch, clampf(car.accel_feel * 0.0040, -0.07, 0.05), k)
	_body.rotation = Vector3(_pitch, 0, _roll)
	_body.position.y = absf(_roll) * 0.25
	# у заносі передні колеса дивляться туди, куди їде машина (контркермо)
	var wheel_angle := -car.steer_smooth * 0.42
	if car.drifting:
		wheel_angle = clampf(car.slip * 0.85, -0.62, 0.62)
	_spin = fmod(_spin - car.speed / WHEEL_R * dt, TAU)
	for i in 4:
		var front := i < 2
		var w := _wheels[i]
		w.rotation.y = lerp_angle(w.rotation.y, wheel_angle if front else 0.0, 1.0 - exp(-14.0 * dt))
		var locked := car.handbrake and not front
		if not locked:
			(w.get_child(0) as Node3D).rotation.x = _spin
	_brake_mat.albedo_color = Color("ff3b24") if car.brake > 0.1 or car.handbrake else Color("8c1a14")
