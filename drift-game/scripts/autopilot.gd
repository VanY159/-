class_name Autopilot
extends RefCounted
## Водій-бот: дрифтує в меню і проганяє трасу в тестах.

var _kick := 0.0


func drive(car: Car, dt: float) -> void:
	var track := car.track
	var v := maxf(car.speed, 4.0)
	# скільки треба повернути, щоб за пів секунди з гаком бути на осі
	var look := clampf(v * 0.75, 8.0, 24.0)
	var to := track.point_at(car.progress + look) - car.position
	var want_course := atan2(-to.x, -to.z)
	var err := -wrapf(want_course - car.course, -PI, PI)   # + = праворуч
	var want_rate := 2.0 * v * sin(err) / maxf(to.length(), 1.0)

	pedals(car)
	car.handbrake = false
	_kick -= dt

	if car.drifting:
		var angle := want_rate * v / car.drift_accel * car.full_pull_angle
		var side := signf(car.slip) if car.slip != 0.0 else signf(angle)
		var into := angle * side
		var rest := car.hold_angle * car.throttle
		if into >= rest:
			car.steer = side * clampf((into - rest) / (car.max_angle - rest), 0.0, 1.0)
		else:
			car.steer = -side * clampf((rest - into) / (rest + car.counter_angle), 0.0, 1.0)
	else:
		car.steer = clampf(want_rate / (car.grip_accel / v), -1.0, 1.0)
		if absf(want_rate) * v > car.grip_accel * 0.62 and v > car.min_drift_speed + 1.0 and _kick < -0.4:
			_kick = 0.22
		if _kick > 0.0:
			car.handbrake = true
			car.steer = signf(want_rate)


## Газ і гальмо перед поворотом. Ними ж їде гравець із кермом-годинником: педалей у нього немає.
static func pedals(car: Car) -> void:
	var track := car.track
	var v := maxf(car.speed, 4.0)
	var sharpest := 0.0
	var s := 0.0
	while s < v * 1.5:
		sharpest = maxf(sharpest, absf(track.curvature_at(car.progress + s)))
		s += 3.0
	var safe := sqrt(car.drift_accel * 0.82 / maxf(sharpest, 0.002))
	car.throttle = 1.0 if v < safe else (0.35 if v < safe * 1.12 else 0.0)
	car.brake = 0.8 if v > safe * 1.25 else 0.0
