extends SceneTree
## godot --headless --fixed-fps 60 --path . --script tests/flow.gd
## Справжня сцена гри від меню до фінішу: відлік, пауза, скидання, три кола, результат.

var game: Node
var frame := 0
var paused_at := Vector3.ZERO
var failed := 0


func check(ok: bool, what: String) -> void:
	print(("  ok   " if ok else "  FAIL ") + what)
	failed += 0 if ok else 1


func press(action: String) -> void:
	var e := InputEventAction.new()
	e.action = action
	e.pressed = true
	Input.parse_input_event(e)


func _initialize() -> void:
	game = load("res://main.tscn").instantiate()
	root.add_child(game)


func _process(_delta: float) -> bool:
	frame += 1
	match frame:
		5:
			check(game.state == Game.State.MENU and game.car.speed > 5.0, "у меню машину веде бот")
			game.best_score = 0
			game.demo = true
			game.hud.start_pressed.emit()
		60:
			check(game.state == Game.State.COUNTDOWN and game.car.speed == 0.0, "на відліку машина стоїть")
		600:
			check(game.state == Game.State.RACE and game.car.speed > 10.0, "після відліку їдемо")
			press("pause")
		602:
			paused_at = game.car.position
		630:
			check(paused and game.car.position == paused_at, "пауза зупиняє все")
			press("pause")
		640:
			check(not paused, "пауза знімається")
			press("reset")
		642:
			check(absf(game.car.lateral) < 0.5 and game.car.speed < 2.0, "R ставить на середину траси")
	if game.state == Game.State.FINISH or frame > 60 * 240:
		check(game.state == Game.State.FINISH, "три кола завершуються фінішем (%.0f с)" % (frame / 60.0))
		check(game.score.total > 0 and game.best_score == game.score.total, "рахунок %d записано як рекорд" % game.score.total)
		check(is_finite(game._best_lap) and game._best_lap > 20.0, "найкраще коло %s" % Hud.clock(game._best_lap))
		print("ПРОВАЛЕНО: %d" % failed if failed else "УСЕ ДОБРЕ")
		quit(1 if failed else 0)
		return true
	return false
