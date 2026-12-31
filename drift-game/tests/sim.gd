extends SceneTree
## godot --headless --path . --script tests/sim.gd
## Проганяє фізику без вікна: бот їде 3 кола, перевіряємо головні обіцянки гри.

var failed := 0


func check(ok: bool, what: String) -> void:
	print(("  ok   " if ok else "  FAIL ") + what)
	if not ok:
		failed += 1


func _init() -> void:
	const DT := 1.0 / 120.0
	var track := Track.new()
	var car := Car.new()
	car.track = track
	print("траса: %.0f м, %d семплів" % [track.length, track.count])

	# 1. розгін прямою
	car.place(track.start_progress())
	car.throttle = 1.0
	var t := 0.0
	while car.speed < 27.8 and t < 20.0:
		car.simulate(DT)
		car.place(track.start_progress(), 0.0, car.speed)
		t += DT
	print("0-100 км/год: %.1f с" % t)
	check(t > 2.0 and t < 6.0, "розгін у розумних межах")

	# 2. ручник з кермом зриває в занос, у правильний бік
	for dir: float in [-1.0, 1.0]:
		car.place(track.start_progress(), 0.0, 20.0)
		car.steer = dir
		car.handbrake = true
		for i in 60:
			car.simulate(DT)
		check(car.drifting and signf(car.slip) == dir and car.slip_degrees() > 20.0, "ручник починає дрифт, бік %d, кут %.0f°" % [dir, car.slip_degrees()])
		car.handbrake = false
	# 3. без керма занос затухає
	car.steer = 0.0
	car.throttle = 0.0
	for i in 150:
		car.simulate(DT)
	check(not car.drifting, "відпустив кермо і газ - машина вирівнялась")

	# 4. без ручника кермо не зриває
	car.place(track.start_progress(), 0.0, 20.0)
	car.steer = 1.0
	for i in 30:
		car.simulate(DT)
	check(not car.drifting, "саме кермо тримає зчеплення")

	# 5. удар спалює ланцюжок
	var score := DriftScore.new()
	score.chain = 900.0
	var burned := [0]
	score.lost.connect(func(p: int) -> void: burned[0] = p)
	score.crash()
	check(burned[0] == 900 and score.total == 0, "удар спалює ланцюжок")

	# "пончики": повне кермо й газ по колу не мають бути вигідніші за їзду
	car.place(track.start_progress(), 0.0, 14.0)
	score = DriftScore.new()
	for i in 3600:
		car.steer = 1.0
		car.throttle = 1.0
		car.handbrake = i % 240 < 40
		car.simulate(DT)
		score.update(car, DT)
	score.bank()
	print("30 с пончиків: %d очок" % score.total)
	check(score.total < 4000, "на пончиках очок не нафармиш")

	# 6. бот: три кола
	car = Car.new()
	car.track = track
	car.place(track.start_progress() - 8.0)
	score = DriftScore.new()
	var bot := Autopilot.new()
	var hits := [0]
	var live := [score]
	car.wall_hit.connect(func(_f: float) -> void: hits[0] += 1; live[0].crash())
	var travelled := 0.0
	var worst := 0.0
	var top := 0.0
	var drift_time := 0.0
	var last := car.progress
	var lap_t := 0.0
	var laps: Array = []
	t = 0.0
	while laps.size() < 3 and t < 400.0:
		bot.drive(car, DT)
		car.simulate(DT)
		score.update(car, DT)
		travelled += wrapf(car.progress - last, -track.length / 2.0, track.length / 2.0)
		last = car.progress
		worst = maxf(worst, absf(car.lateral))
		top = maxf(top, car.speed)
		if car.drifting:
			drift_time += DT
		t += DT
		if travelled >= track.length * (laps.size() + 1):
			laps.append(snappedf(t - lap_t, 0.1))
			lap_t = t
	score.bank()
	print("кола бота: %s, удари: %d, макс. швидкість %.0f км/год, у дрифті %.0f%%, очки %d, найкращий ланцюжок %d" % [laps, hits[0], top * 3.6, 100.0 * drift_time / t, score.total, score.best_chain])
	check(laps.size() == 3, "бот проїхав три кола")
	check(worst < Track.RAIL, "машина ніколи не опиняється за відбійником (макс. %.2f м)" % worst)
	check(drift_time / t > 0.3, "траса провокує дрифт")

	# 7. "людина з клавіатурою": кермо лише -1/0/1, рішення раз на 0.12 с, затримка 0.18 с
	# і "людина з кермом": поворот плавний, затримка 0.22 с, газ і гальмо сама машина
	for wheel: bool in [false, true]:
		car.place(track.start_progress() - 8.0)
		score = DriftScore.new()
		live[0] = score
		bot = Autopilot.new()
		hits[0] = 0
		var mind := Car.new()   # людина уявляє, де машина буде за час її реакції
		mind.track = track
		travelled = 0.0
		drift_time = 0.0
		last = car.progress
		t = 0.0
		var queue: Array = []
		var held: Array = [0.0, 0.0, 0.0, false]
		var tick := 0
		while travelled < track.length * 3.0 and t < 400.0:
			if tick % 14 == 0:
				for key: String in ["position", "course", "speed", "slip", "slip_rate", "turn_rate", "steer_smooth", "drifting", "track_index", "progress", "lateral", "throttle", "brake", "steer", "handbrake"]:
					mind.set(key, car.get(key))
				for i in 22:
					mind.simulate(DT)
				bot.drive(mind, DT * 14)
				var s := 0.0 if absf(mind.steer) < 0.3 else signf(mind.steer)
				if wheel:
					queue.append([t + 0.22, [mind.steer, 1.0, 0.0, mind.handbrake]])
				else:
					queue.append([t + 0.18, [s, roundf(mind.throttle + 0.2), roundf(mind.brake), mind.handbrake]])
			while queue.size() > 0 and queue[0][0] <= t:
				held = queue.pop_front()[1]
			car.steer = held[0]
			car.throttle = held[1]
			car.brake = held[2]
			car.handbrake = held[3]
			if wheel:
				Autopilot.pedals(car)
			car.simulate(DT)
			score.update(car, DT)
			travelled += wrapf(car.progress - last, -track.length / 2.0, track.length / 2.0)
			last = car.progress
			if car.drifting:
				drift_time += DT
			t += DT
			tick += 1
		score.bank()
		print(("гравець із кермом" if wheel else "клавіатурний гравець") + ": %.1f с, удари: %d, у дрифті %.0f%%, очки %d, найкращий ланцюжок %d" % [t, hits[0], 100.0 * drift_time / t, score.total, score.best_chain])
		check(travelled >= track.length * 3.0 and hits[0] <= 6, ("з кермом без педалей" if wheel else "з клавіатури й реакцією людини") + " керовано (до 2 ударів на коло)")
		mind.free()

	# 8. випадкове керування не ламає модель
	var rng := RandomNumberGenerator.new()
	rng.seed = 1
	worst = 0.0
	var finite := true
	for i in 60000:
		if i % 40 == 0:
			car.steer = [-1.0, 0.0, 1.0][rng.randi() % 3]
			car.throttle = float(rng.randf() < 0.8)
			car.brake = float(rng.randf() < 0.1)
			car.handbrake = rng.randf() < 0.25
		car.simulate(DT)
		worst = maxf(worst, absf(car.lateral))
		finite = finite and is_finite(car.speed) and car.position.is_finite() and absf(car.speed) < 60.0
	check(finite and worst < Track.RAIL, "500 с хаотичного керування: без NaN і без вильоту")

	track.free()
	car.free()
	print("ПРОВАЛЕНО: %d" % failed if failed else "УСЕ ДОБРЕ")
	quit(1 if failed else 0)
