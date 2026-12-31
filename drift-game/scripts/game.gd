class_name Game
extends Node3D
## Правила заїзду й перемикання станів. Тут видно весь цикл гри згори донизу.

enum State { MENU, COUNTDOWN, RACE, FINISH }

const LAPS := 3
const MEDALS := [["Золото", 110000], ["Срібло", 55000], ["Бронза", 20000]]
const SAVE_PATH := "user://save.cfg"
const SUBSTEP := 1.0 / 120.0

@onready var track: Track = $Track
@onready var scenery: Scenery = $Scenery
@onready var car: Car = $Car
@onready var visual: CarVisual = $Car/Visual
@onready var fx: TyreFx = $TyreFx
@onready var camera: ChaseCamera = $Camera
@onready var audio: GameAudio = $Audio
@onready var hud: Hud = $Hud
@onready var touch: TouchControls = $TouchLayer/Touch

var state := State.MENU
var score := DriftScore.new()
var best_score := 0
var demo := false   ## заїзд веде бот (для тестів і запису відео)

## Кермо з годинника, лише у веб-версії: web/wheel.js -> window.wheel
var _wheel: JavaScriptObject = null
var _wheel_race := false   ## заїзд почато з кермом: торкатись екрана не треба
var _stuck := 0.0
var _bot := Autopilot.new()
var _count := 0.0
var _count_shown := -1
var _travelled := 0.0
var _last_progress := 0.0
var _lap := 1
var _lap_time := 0.0
var _best_lap := INF
var _hits := 0
var _wrong_way := 0.0


func _ready() -> void:
	_bind_inputs()
	scenery.build(track)
	camera.scenery = scenery
	car.track = track
	hud.set_track(track)
	_load()

	if OS.has_feature("web"):
		_wheel = JavaScriptBridge.get_interface("wheel")
	car.wall_hit.connect(_on_wall_hit)
	car.drift_started.connect(func() -> void: _buzz(35))
	score.banked.connect(func(points: int, m: int) -> void:
		hud.popup("+%s" % Hud.spaced(points))
		audio.play("bank", 0.9 + 0.06 * m))
	score.lost.connect(func(points: int) -> void: hud.popup("Удар! Згоріло %s" % Hud.spaced(points), Hud.RED))
	score.multiplier_up.connect(func(m: int) -> void: audio.play("tick", 0.8 + 0.1 * m))
	hud.start_pressed.connect(start_race)
	hud.resume_pressed.connect(func() -> void: set_paused(false))
	hud.menu_pressed.connect(open_menu)
	touch.pause_pressed.connect(func() -> void: set_paused(true))
	touch.camera_pressed.connect(func() -> void: hud.popup(camera.next_mode()))
	if OS.has_feature("mobile") or OS.has_feature("web_android") or OS.has_feature("web_ios"):
		hud.set_touch(true)
		get_viewport().scaling_3d_scale = 0.7   # екрани телефонів щільні, різниці не видно
	open_menu()


func _bind_inputs() -> void:
	var keys := {
		gas = [KEY_W, KEY_UP], brake = [KEY_S, KEY_DOWN], left = [KEY_A, KEY_LEFT], right = [KEY_D, KEY_RIGHT],
		handbrake = [KEY_SPACE], reset = [KEY_R], camera = [KEY_C], music = [KEY_M], pause = [KEY_ESCAPE, KEY_P],
	}
	var pad := {handbrake = JOY_BUTTON_A, reset = JOY_BUTTON_Y, camera = JOY_BUTTON_X, pause = JOY_BUTTON_START}
	var axes := {gas = [JOY_AXIS_TRIGGER_RIGHT, 1.0], brake = [JOY_AXIS_TRIGGER_LEFT, 1.0], left = [JOY_AXIS_LEFT_X, -1.0], right = [JOY_AXIS_LEFT_X, 1.0]}
	for action: String in keys:
		InputMap.add_action(action, 0.15)
		for code: Key in keys[action]:
			var e := InputEventKey.new()
			e.physical_keycode = code
			InputMap.action_add_event(action, e)
		if action in pad:
			var e := InputEventJoypadButton.new()
			e.button_index = pad[action]
			InputMap.action_add_event(action, e)
		if action in axes:
			var e := InputEventJoypadMotion.new()
			e.axis = axes[action][0]
			e.axis_value = axes[action][1]
			InputMap.action_add_event(action, e)


# --- стани -----------------------------------------------------------------------

func open_menu() -> void:
	get_tree().paused = false
	state = State.MENU
	score.reset()
	fx.clear()
	car.place(track.start_progress() + 40.0, 0.0, 18.0)
	camera.orbiting = true
	touch.visible = false
	hud.show_menu(best_score)
	_tell_wheel("menu")


func start_race() -> void:
	get_tree().paused = false
	audio.start()
	state = State.COUNTDOWN
	_tell_wheel("count")
	_wheel_race = _wheel_on()
	_stuck = 0.0
	if _wheel_race:
		hud.set_touch(true)   # газ сам, кнопки на екрані лишаються
	score.reset()
	fx.clear()
	car.place(track.start_progress() - 9.0)
	_release_controls()
	_last_progress = car.progress
	_travelled = -9.0
	_lap = 1
	_lap_time = 0.0
	_best_lap = INF
	_hits = 0
	_wrong_way = 0.0
	_count = 3.0
	_count_shown = 4
	camera.orbiting = false
	camera.snap(car)
	hud.show_race()
	touch.visible = hud.touch_mode


func finish() -> void:
	score.bank()
	state = State.FINISH
	_tell_wheel("menu")
	touch.visible = false
	camera.orbiting = true
	var medal := "Фініш"
	var next := ""
	for m: Array in MEDALS:
		if score.total >= m[1]:
			medal = m[0]
			break
		next = "До наступної медалі (%s) бракує %s" % [m[0].to_lower(), Hud.spaced(m[1] - score.total)]
	var record := score.total > best_score
	if record:
		best_score = score.total
		_save()
	hud.show_result({score = score.total, best = best_score, record = record, medal = medal, next_medal = next,
			best_chain = score.best_chain, best_lap = _best_lap, hits = _hits})


## by_hand: гравець сам натиснув паузу, тож кермо її не зніме.
func set_paused(on: bool, by_hand := true) -> void:
	if on == get_tree().paused or not state in [State.COUNTDOWN, State.RACE]:
		return
	get_tree().paused = on
	touch.visible = hud.touch_mode and not on
	if on:
		hud.show_pause()
		_tell_wheel("hold" if _wheel_race and not by_hand else "pause")
	else:
		hud.show_race()
		_tell_wheel("count" if state == State.COUNTDOWN else "race")


func _notification(what: int) -> void:
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT and is_node_ready():
		set_paused(true, false)


# --- введення --------------------------------------------------------------------

func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("pause"):
		set_paused(not get_tree().paused)
	elif event.is_action_pressed("music"):
		audio.toggle_music()
	elif event.is_action_pressed("camera") and state == State.RACE:
		hud.popup(camera.next_mode())
	elif event.is_action_pressed("reset") and state == State.RACE and not get_tree().paused:
		_back_to_track()


func _back_to_track() -> void:
	score.crash()
	car.place(car.progress)
	camera.snap(car)
	_stuck = 0.0
	_wrong_way = 0.0


func _input(event: InputEvent) -> void:
	# перший дотик вмикає сенсорні кнопки, перша клавіша ховає
	if event is InputEventScreenTouch and not hud.touch_mode:
		hud.set_touch(true)
		hud.refresh_help()
	elif event is InputEventKey and hud.touch_mode:
		hud.set_touch(false)
		hud.refresh_help()
	else:
		return
	touch.visible = hud.touch_mode and state in [State.COUNTDOWN, State.RACE] and not get_tree().paused


func _release_controls() -> void:
	car.throttle = 0.0
	car.brake = 0.0
	car.steer = 0.0
	car.handbrake = false


func _read_controls() -> void:
	car.steer = Input.get_axis("left", "right")
	car.throttle = Input.get_action_strength("gas")
	car.brake = Input.get_action_strength("brake")
	car.handbrake = Input.is_action_pressed("handbrake")
	if hud.touch_mode:
		if touch.steer != 0.0:
			car.steer = touch.steer
		car.handbrake = car.handbrake or touch.handbrake
		if touch.brake:
			car.brake = 1.0
		car.throttle = 0.0 if car.brake > 0.0 else 1.0
	touch.wheel_steer = NAN
	if _wheel_on() and touch.steer == 0.0:
		car.steer = clampf(float(_wheel.steer), -1.0, 1.0)
		if not touch.brake:
			Autopilot.pedals(car)
		car.handbrake = car.handbrake or bool(_wheel.hand)
		touch.wheel_steer = car.steer


func _wheel_on() -> bool:
	return _wheel != null and bool(_wheel.on)


func _tell_wheel(what: String) -> void:
	if _wheel != null:
		_wheel.setState(what)


## Віддача в руку: годинник вібрує на зриві в занос і на ударі.
func _buzz(ms: int) -> void:
	if state == State.RACE and _wheel_on():
		_wheel.buzz(ms)


# --- цикл ------------------------------------------------------------------------

## Старт, повтор і пауза без рук на екрані.
func _wheel_commands() -> void:
	if _wheel == null:
		return
	if bool(_wheel.take()):
		if get_tree().paused:
			set_paused(false)
		elif state in [State.MENU, State.FINISH]:
			start_race()
	elif _wheel_race and state == State.RACE and not get_tree().paused and bool(_wheel.lost):
		set_paused(true, false)


func _process(delta: float) -> void:
	_wheel_commands()
	if get_tree().paused:
		return
	delta = minf(delta, 0.1)
	if state == State.COUNTDOWN:
		_tick_countdown(delta)
	elif state == State.RACE and not demo:
		_read_controls()

	if state != State.COUNTDOWN:
		var steps := maxi(1, ceili(delta / SUBSTEP - 0.01))
		var dt := delta / steps
		for i in steps:
			if demo or state != State.RACE:
				_bot.drive(car, dt)
			car.simulate(dt)
			if state == State.RACE:
				score.update(car, dt)
	if state == State.RACE:
		_track_laps(delta)

	visual.animate(car, delta)
	fx.update(car, visual)
	camera.update(car, delta)
	audio.update(car, delta, 0.35 if state in [State.MENU, State.FINISH] else 1.0)
	if state in [State.COUNTDOWN, State.RACE]:
		hud.update(car, score, _lap, LAPS, _lap_time, best_score, delta)


func _tick_countdown(delta: float) -> void:
	car.throttle = Input.get_action_strength("gas") * 0.6   # можна погазувати на місці
	_count -= delta
	var n := ceili(_count)
	if n != _count_shown and n > 0:
		_count_shown = n
		hud.big(str(n))
		audio.play("beep")
	if _count <= 0.0:
		state = State.RACE
		_tell_wheel("race")
		hud.big("Газ!")
		audio.play("go")


func _track_laps(delta: float) -> void:
	_lap_time += delta
	_travelled += wrapf(car.progress - _last_progress, -track.length * 0.5, track.length * 0.5)
	_last_progress = car.progress
	if _travelled >= track.length * _lap:
		_best_lap = minf(_best_lap, _lap_time)
		if _lap >= LAPS:
			finish()
			return
		hud.popup("Коло %d: %s" % [_lap, Hud.clock(_lap_time)], Hud.CREAM)
		_lap += 1
		_lap_time = 0.0
	var along := car.velocity().dot(track.tangents[car.track_index])
	_wrong_way = _wrong_way + delta if along < -3.0 and car.speed > 0.0 else 0.0
	if _wheel_race:   # задньої передачі на кермі немає, тож вертаємо самі
		_stuck = _stuck + delta if absf(car.speed) < 2.5 else 0.0
		if _stuck > 2.0 or _wrong_way > 2.0:
			_back_to_track()
			hud.popup("Повертаю на трасу", Hud.CREAM)
	elif _wrong_way > 1.2:
		_wrong_way = 0.0
		hud.popup("Не туди! R повертає на трасу" if not hud.touch_mode else "Не туди!", Hud.RED)


func _on_wall_hit(strength: float) -> void:
	if state != State.RACE:
		return
	_hits += 1
	camera.shake(clampf(strength * 0.09, 0.3, 1.0))
	audio.play("hit", randf_range(0.9, 1.1))
	_buzz(180)
	score.crash()


# --- збереження ------------------------------------------------------------------

func _load() -> void:
	var cfg := ConfigFile.new()
	if cfg.load(SAVE_PATH) == OK:
		best_score = int(cfg.get_value("best", "score", 0))


func _save() -> void:
	var cfg := ConfigFile.new()
	cfg.set_value("best", "score", best_score)
	cfg.save(SAVE_PATH)
