class_name TyreFx
extends Node3D
## Дим із задніх коліс і чорні сліди на асфальті.

const MARKS := 1800
const MARK_WIDTH := 0.21
const MARK_STEP := 0.45

var _mm := MultiMesh.new()
var _next := 0
var _last: Array = [null, null]
var _smoke: Array[CPUParticles3D] = []


func _ready() -> void:
	var quad := PlaneMesh.new()
	quad.size = Vector2.ONE
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.vertex_color_use_as_albedo = true
	mat.albedo_color = Color("0b0a0d")
	quad.material = mat
	_mm.transform_format = MultiMesh.TRANSFORM_3D
	_mm.use_colors = true
	_mm.mesh = quad
	_mm.instance_count = MARKS
	var node := MultiMeshInstance3D.new()
	node.multimesh = _mm
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.custom_aabb = AABB(Vector3(-500, -100, -500), Vector3(1000, 300, 1000))
	add_child(node)
	clear()
	for i in 2:
		_smoke.append(_make_smoke())


func clear() -> void:
	for i in MARKS:
		_mm.set_instance_transform(i, Transform3D(Basis().scaled(Vector3.ZERO), Vector3(0, -50, 0)))
	_last = [null, null]


func _make_smoke() -> CPUParticles3D:
	var grad := Gradient.new()
	grad.colors = PackedColorArray([Color(1, 1, 1, 0.85), Color(1, 1, 1, 0.45), Color(1, 1, 1, 0)])
	grad.offsets = PackedFloat32Array([0.0, 0.45, 1.0])
	var tex := GradientTexture2D.new()
	tex.gradient = grad
	tex.fill = GradientTexture2D.FILL_RADIAL
	tex.fill_from = Vector2(0.5, 0.5)
	tex.fill_to = Vector2(1.0, 0.5)
	tex.width = 64
	tex.height = 64
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	mat.billboard_keep_scale = true
	mat.vertex_color_use_as_albedo = true
	mat.albedo_texture = tex
	# біля самої камери дим прозорішає, щоб не засліплювати
	mat.distance_fade_mode = BaseMaterial3D.DISTANCE_FADE_PIXEL_ALPHA
	mat.distance_fade_min_distance = 2.0
	mat.distance_fade_max_distance = 7.0
	var quad := QuadMesh.new()
	quad.size = Vector2(1.5, 1.5)
	quad.material = mat
	var p := CPUParticles3D.new()
	p.mesh = quad
	p.amount = 60
	p.lifetime = 1.5
	p.emitting = false
	p.local_coords = false
	p.emission_shape = CPUParticles3D.EMISSION_SHAPE_SPHERE
	p.emission_sphere_radius = 0.15
	p.direction = Vector3.UP
	p.spread = 50.0
	p.initial_velocity_min = 0.6
	p.initial_velocity_max = 2.0
	p.gravity = Vector3(0.5, 0.7, 0)
	p.damping_min = 0.5
	p.damping_max = 1.0
	p.angle_max = 360.0
	var curve := Curve.new()
	curve.max_value = 3.0
	curve.add_point(Vector2(0, 0.35))
	curve.add_point(Vector2(0.3, 1.2))
	curve.add_point(Vector2(1, 2.6))
	p.scale_amount_curve = curve
	var ramp := Gradient.new()
	ramp.colors = PackedColorArray([Color(1.0, 0.93, 0.86, 0.0), Color(1.0, 0.92, 0.85, 0.34), Color(0.93, 0.80, 0.76, 0.0)])
	ramp.offsets = PackedFloat32Array([0.0, 0.10, 1.0])
	p.color_ramp = ramp
	p.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(p)
	return p


func update(car: Car, visual: CarVisual) -> void:
	var sliding := (car.drifting and car.slip_degrees() > 8.0) or (car.handbrake and car.speed > 4.0)
	var burnout := car.throttle > 0.5 and car.speed > 0.2 and car.speed < 4.0
	for i in 2:
		var at := visual.rear_wheel_position(-1.0 if i == 0 else 1.0)
		_smoke[i].global_position = at + Vector3.UP * 0.15
		_smoke[i].color.a = clampf(car.speed / 13.0, 0.12, 1.0)   # повільно - дим не розноситься, тож робимо рідшим
		_smoke[i].emitting = (sliding and car.speed > 5.0) or burnout
		if not (sliding or burnout) or car.on_gravel:
			_last[i] = null
			continue
		if _last[i] == null:
			_last[i] = at
			continue
		var from: Vector3 = _last[i]
		var step := at - from
		if step.length() < MARK_STEP:
			continue
		if step.length() < 3.0:
			var z := step.normalized()
			var x := Vector3.UP.cross(z).normalized()
			var b := Basis(x * MARK_WIDTH, z.cross(x), z * (step.length() + 0.08))
			_mm.set_instance_transform(_next, Transform3D(b, (from + at) * 0.5 + Vector3.UP * 0.02))
			_mm.set_instance_color(_next, Color(1, 1, 1, clampf(0.25 + car.slip_degrees() * 0.009, 0.25, 0.62)))
			_next = (_next + 1) % MARKS
		_last[i] = at
