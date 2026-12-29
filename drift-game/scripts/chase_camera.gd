class_name ChaseCamera
extends Camera3D
## Камера-переслідувач: дивиться туди, КУДИ ЇДЕ машина, тому занос видно збоку.

enum Mode { CHASE, FAR, HOOD }
const MODE_NAMES := ["Камера: близько", "Камера: далеко", "Камера: капот"]

var mode := Mode.CHASE
var orbiting := true     ## обліт машини в меню та на фініші
var scenery: Scenery

var _angle := 0.0
var _orbit := 0.6
var _shake := 0.0
var _height := 0.0


func snap(car: Car) -> void:
	_angle = car.course
	_height = car.position.y


func shake(amount: float) -> void:
	_shake = maxf(_shake, amount)


func next_mode() -> String:
	mode = (mode + 1) % 3 as Mode
	return MODE_NAMES[mode]


func update(car: Car, dt: float) -> void:
	var portrait := get_viewport().get_visible_rect().size.aspect() < 1.0
	var extra := 16.0 if portrait else 0.0
	_shake = move_toward(_shake, 0.0, dt * 1.6)
	_height = lerpf(_height, car.position.y, 1.0 - exp(-10.0 * dt))
	var jolt := Vector3(randf_range(-1, 1), randf_range(-1, 1), 0) * _shake * _shake * 0.35
	if orbiting:
		_orbit += dt * 0.16
		var centre := car.position + Vector3.UP * 0.8
		var from := centre + Vector3(sin(_orbit) * 8.5, 2.2 + sin(_orbit * 0.7) * 0.7, cos(_orbit) * 8.5)
		if scenery:
			from.y = maxf(from.y, scenery.height_at(from.x, from.z) + 1.0)
		look_at_from_position(from, centre, Vector3.UP)
		fov = 52.0 + extra
		# відсуваємо машину з-під меню
		h_offset = 0.0 if portrait else -2.3
		v_offset = 1.9 if portrait else 0.0
		_angle = car.course
		return
	h_offset = 0.0
	v_offset = -0.9 if portrait else 0.0   # у портреті машина вище кнопок
	if mode == Mode.HOOD:
		var fwd := Car.direction(car.heading())
		var eye := car.position + Vector3.UP * 1.15 + fwd * 0.15
		look_at_from_position(eye + jolt * 0.3, eye + fwd * 10.0 + Vector3.UP * (car.basis.z.y * -10.0 - 0.6), Vector3.UP)
		fov = 74.0 + extra
		return
	var want := lerp_angle(car.course, car.heading(), 0.28)
	_angle = lerp_angle(_angle, want, 1.0 - exp(-6.5 * dt))
	var back := 6.4 if mode == Mode.CHASE else 9.5
	var up := 2.35 if mode == Mode.CHASE else 3.9
	var dir := Car.direction(_angle)
	var ground := Vector3(car.position.x, _height, car.position.z)
	var pos := ground - dir * (back + clampf(car.speed, 0.0, 45.0) * 0.035) + Vector3.UP * up
	if scenery:
		pos.y = maxf(pos.y, scenery.height_at(pos.x, pos.z) + 1.2)
	look_at_from_position(pos + jolt, ground + dir * 4.0 + Vector3.UP * 0.9, Vector3.UP)
	fov = lerpf(fov, 58.0 + extra + clampf(car.speed, 0.0, 45.0) * 0.42, 1.0 - exp(-4.0 * dt))
