extends SceneTree
## Знімки для перевірки вигляду, заїзд веде бот:
## xvfb-run godot --path . --script tests/shots.gd -- <папка> [menu|race|finish]

var game: Node
var frame := 0
var dir := "user://"
var what := "race"


func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() > 0:
		dir = args[0]
	if args.size() > 1:
		what = args[1]
	game = load("res://main.tscn").instantiate()
	root.add_child(game)


func _shot(name: String) -> void:
	root.get_texture().get_image().save_png(dir.path_join(name + ".png"))


func _process(_delta: float) -> bool:
	frame += 1
	if what == "menu":
		if frame == 12:
			_shot("menu")
		return frame > 12
	if frame == 3:
		game.demo = true
		game.start_race()
		game._count = 0.01
	if what == "finish" and frame == 20:
		game.score.total = 61234
		game._best_lap = 38.42
		game.finish()
	if what == "finish" and frame == 28:
		_shot("finish")
		return true
	if what == "race" and frame > 60 and frame % 20 == 0:
		_shot("race_%03d" % frame)
	return frame >= 240
