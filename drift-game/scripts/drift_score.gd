class_name DriftScore
extends RefCounted
## Очки: кут × швидкість. Ланцюжок росте, поки дрифтуєш; банкується, коли машина
## рівно проїхала GRACE секунд, і згорає від удару в відбійник.

signal banked(points: int, multiplier: int)
signal lost(points: int)
signal multiplier_up(multiplier: int)
signal near_wall

const GRACE := 1.6
const MAX_MULT := 8
const MIN_ANGLE := 9.0
const WALL_GAP := 1.3

var total := 0
var chain := 0.0
var multiplier := 1
var best_chain := 0
var grace_left := 0.0
var wall_bonus := false
var active := false

var _chain_time := 0.0
var _side := 0.0


func reset() -> void:
	total = 0
	best_chain = 0
	_clear()


func _clear() -> void:
	chain = 0.0
	multiplier = 1
	grace_left = 0.0
	wall_bonus = false
	active = false
	_chain_time = 0.0
	_side = 0.0


func update(car: Car, dt: float) -> void:
	var angle := car.slip_degrees()
	# рахується лише рух уперед по трасі, тож "пончики" на місці нічого не дають
	var ahead := car.velocity().dot(car.track.tangents[car.track_index])
	active = car.drifting and angle > MIN_ANGLE and ahead > 5.0
	if active:
		var was_near := wall_bonus
		wall_bonus = car.tail_gap < WALL_GAP and not car.on_gravel
		if wall_bonus and not was_near:
			near_wall.emit()
		chain += minf(angle, 65.0) * ahead * 0.45 * (2.0 if wall_bonus else 1.0) * dt
		grace_left = GRACE
		_chain_time += dt
		# перекладка з боку в бік одразу дає прискорення множника
		var side := signf(car.slip)
		if _side != 0.0 and side != _side:
			_chain_time += 1.5
		_side = side
		var m := mini(1 + int(_chain_time / 3.0), MAX_MULT)
		if m > multiplier:
			multiplier = m
			multiplier_up.emit(m)
	elif chain > 0.0:
		wall_bonus = false
		grace_left -= dt
		if grace_left <= 0.0:
			bank()


func bank() -> void:
	var points := int(chain) * multiplier
	var m := multiplier
	_clear()
	if points < 50:
		return
	total += points
	best_chain = maxi(best_chain, points)
	banked.emit(points, m)


func crash() -> void:
	var points := int(chain) * multiplier
	_clear()
	if points >= 50:
		lost.emit(points)
