class_name Car
extends Node3D
## Аркадна модель дрифту.
##
## Стан - це курс (куди їде), кут заносу (куди дивиться відносно курсу) і швидкість.
## У зчепленні кермо крутить курс. У дрифті кермо задає КУТ заносу, а вже кут
## тягне машину в поворот: більше кута - крутіша дуга, але менша швидкість.

signal wall_hit(strength: float)
signal drift_started
signal drift_ended

@export_group("Двигун і гальма")
@export var engine_accel := 11.5        ## м/с²
@export var top_speed := 43.0           ## м/с
@export var brake_accel := 19.0
@export var handbrake_drag := 6.5
@export_group("Зчеплення")
@export var grip_accel := 12.0          ## бічне прискорення без заносу; менше = гірше повертає
@export var min_radius := 8.0
@export_group("Дрифт")
@export var drift_accel := 18.5         ## як сильно занос тягне в поворот
@export var full_pull_angle := 46.0     ## кут, з якого тяга в поворот максимальна
@export var hold_angle := 13.0          ## кут без керма, з натиснутим газом
@export var max_angle := 52.0           ## кут при повному кермі
@export var handbrake_angle := 14.0     ## скільки додає ручник
@export var counter_angle := 34.0       ## кермо в інший бік - перекладка
@export var angle_response := 6.5       ## швидкість зміни кута
@export var scrub := 9.0                ## скільки швидкості з'їдає боком
@export var min_drift_speed := 8.5

const HALF_LENGTH := 2.05
const HALF_BODY := 0.88

# керування, заповнює Game або Autopilot
var throttle := 0.0
var brake := 0.0
var steer := 0.0       ## -1 ліворуч .. 1 праворуч
var handbrake := false

var track: Track
var course := 0.0
var speed := 0.0
var slip := 0.0        ## рад, додатний = ніс правіше за курс
var slip_rate := 0.0
var turn_rate := 0.0
var drifting := false
var on_gravel := false
var lateral := 0.0
var progress := 0.0
var track_index := -1
var tail_gap := 9.0    ## від заднього кута до відбійника, м
var steer_smooth := 0.0
var accel_feel := 0.0  ## для нахилу кузова

var _calm := 0.0
var _wall_cooldown := 0.0


func place(at_progress: float, at_lateral := 0.0, at_speed := 0.0) -> void:
	position = track.point_at(at_progress, at_lateral)
	track_index = -1
	var info := track.project(position)
	track_index = info.index
	course = atan2(-info.tangent.x, -info.tangent.z)
	speed = at_speed
	slip = 0.0
	slip_rate = 0.0
	turn_rate = 0.0
	steer_smooth = 0.0
	drifting = false
	_sync(info)


func heading() -> float:
	return course - slip


static func direction(angle: float) -> Vector3:
	return Vector3(-sin(angle), 0, -cos(angle))


func velocity() -> Vector3:
	return direction(course) * speed


func slip_degrees() -> float:
	return absf(rad_to_deg(slip))


func simulate(dt: float) -> void:
	_wall_cooldown -= dt
	var rate := 9.0 if signf(steer) != signf(steer_smooth) or steer == 0.0 else 6.0
	steer_smooth = move_toward(steer_smooth, steer, rate * dt)
	if drifting:
		_steer_drift(dt)
	else:
		_steer_grip(dt)
	_longitudinal(dt)
	course -= turn_rate * dt
	position += velocity() * dt
	var info := track.project(position, track_index)
	_collide(info)
	_sync(info)


func _steer_grip(dt: float) -> void:
	var v := absf(speed)
	turn_rate = steer_smooth * minf(v / min_radius, grip_accel / maxf(v, 1.0)) * signf(speed)
	_follow_slip(steer_smooth * deg_to_rad(4.0) * clampf(v / 15.0, 0.0, 1.0), 9.0, dt)
	var kick := handbrake or (brake > 0.5 and absf(steer) > 0.7 and speed > 17.0)
	if kick and absf(steer) > 0.25 and speed > min_drift_speed:
		drifting = true
		_calm = 0.0
		slip_rate += signf(steer) * 1.5
		drift_started.emit()


func _steer_drift(dt: float) -> void:
	var side := signf(slip) if absf(slip) > 0.01 else signf(steer_smooth)
	var into := steer_smooth * side
	var rest := hold_angle * throttle
	var target := 0.0
	if into >= 0.0:
		target = lerpf(rest, max_angle, into)
		if handbrake:
			target += handbrake_angle * into
	else:
		target = lerpf(rest, -counter_angle, -into)
	_follow_slip(deg_to_rad(target) * side, angle_response, dt)

	var pull := clampf(slip / deg_to_rad(full_pull_angle), -1.0, 1.0)
	turn_rate = pull * minf(drift_accel / maxf(speed, 5.0), 1.9) + steer_smooth * 0.12

	if slip_degrees() < 7.0 and absf(slip_rate) < 0.7 and not handbrake:
		_calm += dt
	else:
		_calm = 0.0
	if _calm > 0.12 or speed < 5.0:
		drifting = false
		drift_ended.emit()


## Критично загасена пружина: кут набирається з вагою, без ривків і коливань.
func _follow_slip(target: float, omega: float, dt: float) -> void:
	slip_rate += (omega * omega * (target - slip) - 2.0 * omega * slip_rate) * dt
	slip += slip_rate * dt


func _longitudinal(dt: float) -> void:
	var before := speed
	var ratio := speed / top_speed
	var a := engine_accel * throttle * (1.0 - ratio * ratio) * cos(slip)
	a -= 0.35 + 0.012 * speed if speed > 0.1 else 0.0
	a += -9.8 * 0.7 * direction(course).dot(_slope())
	if drifting:
		a -= scrub * absf(sin(slip))
	if handbrake and speed > 0.0:
		a -= handbrake_drag
	if on_gravel:
		a -= 0.25 * maxf(speed - 8.0, 0.0)
	if brake > 0.0:
		if speed > 0.5:
			a -= brake_accel * brake * (0.6 if drifting else 1.0)
		elif speed > -6.0:
			a = -6.0 * brake
	elif speed < 0.0:
		a += 8.0
	speed += a * dt
	if before > 0.0 and speed < 0.0 and brake == 0.0:
		speed = 0.0
	if before < 0.0 and speed > 0.0 and throttle == 0.0:
		speed = 0.0
	accel_feel = lerpf(accel_feel, (speed - before) / dt, 1.0 - exp(-7.0 * dt))


func _slope() -> Vector3:
	if track_index < 0:
		return Vector3.ZERO
	var t := track.tangents[track_index]
	return Vector3(t.x, 0, t.z).normalized() * t.y


## Відбійник: беремо найвіддаленіший кут кузова, виштовхуємо і гасимо швидкість.
func _collide(info: Dictionary) -> void:
	var fwd := direction(heading())
	var right := Vector3(-fwd.z, 0, fwd.x)
	var lat: float = info.lateral
	var worst := 0.0
	var tail := 0.0
	for end: float in [1.0, -1.0]:
		for s: float in [1.0, -1.0]:
			var corner := lat + (fwd * HALF_LENGTH * end + right * HALF_BODY * s).dot(info.right)
			if absf(corner) > absf(worst):
				worst = corner
			if end < 0.0 and absf(corner) > absf(tail):
				tail = corner
	tail_gap = Track.RAIL - absf(tail)
	var over := absf(worst) - Track.RAIL
	if over <= 0.0:
		return
	var out: Vector3 = info.right * signf(worst)
	position -= out * over
	info.lateral -= signf(worst) * over
	var vel := velocity()
	var into := vel.dot(out)
	if into <= 0.0:
		return
	vel -= out * into * 1.25
	vel *= clampf(1.0 - into * 0.045, 0.4, 0.995)
	var backwards := speed < 0.0
	speed = vel.length() * (-1.0 if backwards else 1.0)
	if vel.length() > 0.5:
		var new_course := atan2(-vel.x, -vel.z) + (PI if backwards else 0.0)
		# ніс лишається, де був: зміна курсу переходить у кут заносу
		slip = clampf(slip + wrapf(new_course - course, -PI, PI), -1.2, 1.2)
		course = new_course
	slip_rate *= 0.4
	if into > 2.2 and _wall_cooldown <= 0.0:
		_wall_cooldown = 0.5
		wall_hit.emit(into)


func _sync(info: Dictionary) -> void:
	track_index = info.index
	progress = info.progress
	lateral = info.lateral
	on_gravel = absf(lateral) > Track.HALF_WIDTH + 0.5
	position.y = info.height
	var fwd := direction(heading())
	var slope := _slope()
	fwd.y = fwd.dot(slope)
	basis = Basis.looking_at(fwd.normalized(), Vector3.UP)
