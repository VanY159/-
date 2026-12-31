class_name TouchControls
extends Control
## Сенсорне керування: ліворуч плавна смуга керма, праворуч ручник і гальмо. Газ автоматичний.

signal pause_pressed
signal camera_pressed

const CREAM := Color("f6efe2")
const YELLOW := Color("ffc531")
var _reach := 105.0    ## скільки тягнути до повного керма, px

var steer := 0.0
var handbrake := false
var brake := false
var wheel_steer := NAN:   ## кермо з годинника: повзунок лише показує його
	set(v):
		wheel_steer = v
		queue_redraw()

var _roles := {}       ## індекс пальця -> "steer" | "hand" | "brake"
var _pad := Rect2()
var _hand := Vector2.ZERO
var _brake := Vector2.ZERO
var _pause := Vector2.ZERO
var _camera := Vector2.ZERO


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	resized.connect(_layout)
	visibility_changed.connect(release)
	_layout()


func release() -> void:
	_roles.clear()
	steer = 0.0
	handbrake = false
	brake = false


func _layout() -> void:
	var lift := 40.0 if size.x > size.y else 90.0
	var narrow := size.x < size.y
	_pad = Rect2(24, size.y - lift - 130, 280 if narrow else 330, 130)
	_reach = 85.0 if narrow else 105.0
	_hand = Vector2(size.x - 120, size.y - lift - 80)
	_brake = Vector2(size.x - 262, size.y - lift - 45)
	if narrow:
		_brake = Vector2(size.x - 100, size.y - lift - 232)
	_pause = Vector2(size.x - 54, 46)
	_camera = Vector2(size.x - 126, 46)
	queue_redraw()


func _input(event: InputEvent) -> void:
	if not is_visible_in_tree():
		return
	if event is InputEventScreenTouch:
		var at: Vector2 = event.position
		if event.pressed:
			if at.distance_to(_pause) < 38.0:
				pause_pressed.emit()
			elif at.distance_to(_camera) < 38.0:
				camera_pressed.emit()
			elif at.distance_to(_hand) < 100.0:
				_roles[event.index] = "hand"
			elif at.distance_to(_brake) < 66.0:
				_roles[event.index] = "brake"
			elif at.x < size.x * 0.5 and at.y > size.y * 0.35:
				_roles[event.index] = "steer"
				_steer_to(at)
		else:
			if _roles.get(event.index) == "steer":
				steer = 0.0
			_roles.erase(event.index)
	elif event is InputEventScreenDrag and _roles.get(event.index) == "steer":
		_steer_to(event.position)
	else:
		return
	handbrake = "hand" in _roles.values()
	brake = "brake" in _roles.values()
	queue_redraw()


func _steer_to(at: Vector2) -> void:
	steer = clampf((at.x - _pad.get_center().x) / _reach, -1.0, 1.0)


func _draw() -> void:
	var font := get_theme_default_font()
	var dark := Color(0.17, 0.12, 0.19, 0.6)
	var pad := StyleBoxFlat.new()
	pad.bg_color = dark
	pad.set_corner_radius_all(65)
	draw_style_box(pad, _pad)
	var c := _pad.get_center()
	for s: float in [-1.0, 1.0]:
		var tip := c + Vector2(s * (_pad.size.x * 0.5 - 25.0), 0)
		draw_colored_polygon(PackedVector2Array([tip, tip + Vector2(-s * 24, -18), tip + Vector2(-s * 24, 18)]), Color(CREAM, 0.7))
	var shown := steer if is_nan(wheel_steer) else wheel_steer
	draw_circle(c + Vector2(shown * _reach * 0.85, 0), 46.0, Color(CREAM if is_nan(wheel_steer) else YELLOW, 0.9 if shown != 0.0 else 0.55))
	draw_circle(_hand, 88.0, Color(YELLOW, 0.95 if handbrake else 0.62))
	draw_string(font, _hand + Vector2(-88, 10), "ДРИФТ", HORIZONTAL_ALIGNMENT_CENTER, 176, 32, Color("2b1f31"))
	draw_circle(_brake, 52.0, Color(CREAM, 0.6) if brake else dark)
	draw_string(font, _brake + Vector2(-52, 7), "СТОП", HORIZONTAL_ALIGNMENT_CENTER, 104, 21, CREAM)
	for p: Vector2 in [_pause, _camera]:
		draw_circle(p, 30.0, dark)
	draw_rect(Rect2(_pause + Vector2(-10, -12), Vector2(7, 24)), CREAM)
	draw_rect(Rect2(_pause + Vector2(3, -12), Vector2(7, 24)), CREAM)
	draw_rect(Rect2(_camera + Vector2(-15, -8), Vector2(20, 17)), CREAM)
	draw_colored_polygon(PackedVector2Array([_camera + Vector2(6, 0), _camera + Vector2(16, -8), _camera + Vector2(16, 9)]), CREAM)
