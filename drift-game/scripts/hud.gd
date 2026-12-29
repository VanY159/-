class_name Hud
extends CanvasLayer
## Весь інтерфейс: лічильники в заїзді, меню, пауза, результати. Розкладка підлаштовується під портрет.

signal start_pressed
signal resume_pressed
signal menu_pressed

const CREAM := Color("f6efe2")
const YELLOW := Color("ffc531")
const RED := Color("ff5a3c")
const PLUM := Color("2b1f31")

var _race := Control.new()
var _score: Label
var _best: Label
var _lap: Label
var _time: Label
var _chain: Label
var _chain_note: Label
var _speed: Label
var _speed_unit: Label
var _popup: Label
var _big: Label
var _gauge := AngleGauge.new()
var _map := MiniMap.new()

var _scrim := ColorRect.new()
var _panel := VBoxContainer.new()
var _title: Label
var _subtitle: Label
var _rows: Label
var _primary: Button
var _secondary: Button
var _help: Label

var _popup_tween: Tween
var _big_tween: Tween
var _shown_score := 0.0
var _portrait := false
var touch_mode := false
var _on_primary := Callable()


func _ready() -> void:
	layer = 10
	_race.set_anchors_preset(Control.PRESET_FULL_RECT)
	_race.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_race)
	_score = _label(_race, 54, CREAM)
	_best = _label(_race, 20, CREAM)
	_lap = _label(_race, 28, CREAM)
	_time = _label(_race, 28, CREAM)
	_chain = _label(_race, 60, YELLOW, HORIZONTAL_ALIGNMENT_CENTER)
	_chain_note = _label(_race, 24, CREAM, HORIZONTAL_ALIGNMENT_CENTER)
	_speed = _label(_race, 76, CREAM, HORIZONTAL_ALIGNMENT_RIGHT)
	_speed_unit = _label(_race, 22, CREAM, HORIZONTAL_ALIGNMENT_RIGHT)
	_speed_unit.text = "км/год"
	_popup = _label(_race, 40, YELLOW, HORIZONTAL_ALIGNMENT_CENTER)
	_big = _label(_race, 170, CREAM, HORIZONTAL_ALIGNMENT_CENTER)
	for c: Control in [_gauge, _map]:
		c.mouse_filter = Control.MOUSE_FILTER_IGNORE
		_race.add_child(c)
	_build_panel()
	get_viewport().size_changed.connect(_layout)
	_layout()


func _label(parent: Node, size: int, colour: Color, align := HORIZONTAL_ALIGNMENT_LEFT) -> Label:
	var l := Label.new()
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", colour)
	l.add_theme_color_override("font_outline_color", Color(PLUM, 0.85))
	l.add_theme_constant_override("outline_size", maxi(6, size / 6))
	l.horizontal_alignment = align
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	parent.add_child(l)
	return l


func _button(text: String, main: bool) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size = Vector2(300, 68 if main else 56)
	b.add_theme_font_size_override("font_size", 32 if main else 24)
	for state: String in ["normal", "hover", "pressed", "focus"]:
		var s := StyleBoxFlat.new()
		s.set_corner_radius_all(6)
		s.content_margin_left = 28
		s.content_margin_right = 28
		s.skew = Vector2(0.14, 0)
		if state == "focus":
			s.draw_center = false
			s.border_color = CREAM
			s.set_border_width_all(3)
		elif main:
			s.bg_color = {normal = YELLOW, hover = Color("ffd666"), pressed = Color("e5a91c")}[state]
		else:
			s.bg_color = {normal = Color(CREAM, 0.16), hover = Color(CREAM, 0.28), pressed = Color(CREAM, 0.1)}[state]
		b.add_theme_stylebox_override(state, s)
	var ink := PLUM if main else CREAM
	for state: String in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color", "font_hover_pressed_color"]:
		b.add_theme_color_override(state, ink)
	b.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	return b


func _build_panel() -> void:
	_scrim.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_scrim.set_anchors_preset(Control.PRESET_FULL_RECT)
	var mat := ShaderMaterial.new()
	mat.shader = Shader.new()
	mat.shader.code = """shader_type canvas_item;
uniform float portrait = 0.0;
void fragment() {
	float side = 1.0 - smoothstep(0.15, 0.75, UV.x);
	float a = mix(side, 0.72, portrait);
	COLOR = vec4(0.13, 0.085, 0.15, a * 0.86);
}"""
	_scrim.material = mat
	add_child(_scrim)
	_panel.add_theme_constant_override("separation", 14)
	add_child(_panel)
	_title = _label(_panel, 92, CREAM)
	_subtitle = _label(_panel, 26, YELLOW)
	_rows = _label(_panel, 25, CREAM)
	_primary = _button("Їхати", true)
	_secondary = _button("У меню", false)
	_panel.add_child(_primary)
	_panel.add_child(_secondary)
	_help = _label(_panel, 19, Color(CREAM, 0.9))
	for l: Label in [_title, _subtitle, _rows, _help]:
		l.add_theme_constant_override("outline_size", 0)
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_help.add_theme_constant_override("line_spacing", 6)
	_primary.pressed.connect(func() -> void: _on_primary.call())
	_secondary.pressed.connect(func() -> void: menu_pressed.emit())


func _layout() -> void:
	var win := get_window()
	_portrait = win.size.x < win.size.y
	var base := Vector2i(600, 1067) if _portrait else Vector2i(1280, 720)
	if win.content_scale_size != base:
		win.content_scale_size = base
	_apply_layout.call_deferred()


func _place(c: Control, pos: Vector2, size: Vector2) -> void:
	c.position = pos
	c.size = size


func _apply_layout() -> void:
	var v := get_viewport().get_visible_rect().size
	var m := 28.0
	_place(_score, Vector2(m, 14), Vector2(420, 66))
	_place(_best, Vector2(m + 2, 78), Vector2(420, 26))
	_place(_lap, Vector2(m, 112), Vector2(260, 36))
	_place(_time, Vector2(m, 146), Vector2(260, 36))
	var map_size := 150.0 if _portrait else 180.0
	_place(_map, Vector2(v.x - map_size - m, 84 if touch_mode else 24), Vector2(map_size, map_size))
	var cy := 250.0 if _portrait else 96.0
	_place(_chain, Vector2(0, cy), Vector2(v.x, 72))
	_place(_chain_note, Vector2(0, cy + 70), Vector2(v.x, 32))
	_place(_popup, Vector2(0, cy + 122), Vector2(v.x, 50))
	_place(_big, Vector2(0, v.y * 0.30), Vector2(v.x, 210))
	if touch_mode:
		var lift := 330.0 if _portrait else 120.0
		_gauge.visible = not _portrait
		_place(_speed, Vector2(v.x * 0.5 - 170, v.y - lift), Vector2(180, 90))
		_place(_speed_unit, Vector2(v.x * 0.5 + 16, v.y - lift + 48), Vector2(90, 28))
		_place(_gauge, Vector2(v.x * 0.5 - 110, v.y - lift - 96), Vector2(220, 96))
	else:
		_gauge.visible = true
		_place(_speed, Vector2(v.x - 330 - m, v.y - 126), Vector2(230, 90))
		_place(_speed_unit, Vector2(v.x - 96 - m, v.y - 78), Vector2(96, 28))
		_place(_gauge, Vector2(v.x * 0.5 - 130, v.y - 128), Vector2(260, 110))
	var pw := minf(v.x - 2.0 * m - 24.0, 600.0)
	var small := touch_mode or _portrait   # на телефоні пікселі дрібні, текст більший
	_title.add_theme_font_size_override("font_size", 82 if _portrait else 92)
	_help.add_theme_font_size_override("font_size", 26 if small else 19)
	_rows.add_theme_font_size_override("font_size", 28 if small else 25)
	_best.add_theme_font_size_override("font_size", 24 if small else 20)
	_panel.reset_size()
	_panel.custom_minimum_size.x = pw
	_panel.size = Vector2(pw, 0)
	_panel.position = Vector2(m + 24.0, maxf(24.0, (v.y - _panel.get_combined_minimum_size().y) * 0.5))
	(_scrim.material as ShaderMaterial).set_shader_parameter("portrait", 1.0 if _portrait else 0.0)


func set_touch(on: bool) -> void:
	if touch_mode != on:
		touch_mode = on
		_apply_layout.call_deferred()


# --- екрани --------------------------------------------------------------------

func _show_panel(title: String, subtitle: String, rows: String, help: String, primary: String, with_menu: bool, action: Callable) -> void:
	_title.text = title
	_subtitle.text = subtitle
	_subtitle.visible = subtitle != ""
	_rows.text = rows
	_rows.visible = rows != ""
	_help.text = help
	_help.visible = help != ""
	_primary.text = primary
	_secondary.visible = with_menu
	_on_primary = action
	_panel.visible = true
	_scrim.visible = true
	_race.visible = false
	_primary.grab_focus()
	_apply_layout.call_deferred()


func _help_text() -> String:
	if touch_mode:
		return "Ліва смуга: кермо\nДРИФТ: ручник, тримай разом із кермом\nГаз натискається сам"
	return "W A S D або стрілки: газ, гальмо, кермо\nПробіл: ручник, він зриває машину в занос\nC: камера    R: на трасу    M: музика    Esc: пауза"


func show_menu(best: int) -> void:
	_show_panel("Перевал", "Три кола дрифту. Більший кут, більше очок.",
			"Рекорд: %s" % spaced(best) if best > 0 else "", _help_text(), "Їхати", false,
			func() -> void: start_pressed.emit())


func show_pause() -> void:
	_show_panel("Пауза", "", "", _help_text(), "Далі", true, func() -> void: resume_pressed.emit())


func show_result(r: Dictionary) -> void:
	var rows := "Очки: %s\nНайкращий ланцюжок: %s\nНайкраще коло: %s\nУдарів: %d" % [
		spaced(r.score), spaced(r.best_chain), clock(r.best_lap), r.hits]
	if r.next_medal != "":
		rows += "\n\n" + r.next_medal
	_show_panel(r.medal, "Новий рекорд!" if r.record else "Рекорд: %s" % spaced(r.best), rows, "", "Ще раз", true,
			func() -> void: start_pressed.emit())


func show_race() -> void:
	_panel.visible = false
	_scrim.visible = false
	_race.visible = true
	_popup.text = ""
	_big.text = ""
	_shown_score = 0.0


func refresh_help() -> void:
	if _help.visible:
		_help.text = _help_text()


# --- заїзд -----------------------------------------------------------------------

func update(car: Car, score: DriftScore, lap: int, laps: int, lap_time: float, best: int, dt: float) -> void:
	_shown_score = lerpf(_shown_score, score.total, 1.0 - exp(-9.0 * dt))
	if absf(_shown_score - score.total) < 2.0:
		_shown_score = score.total
	_score.text = spaced(int(_shown_score))
	_best.text = "Рекорд %s" % spaced(best) if best > 0 else ""
	_lap.text = "Коло %d/%d" % [lap, laps]
	_time.text = clock(lap_time)
	_speed.text = str(roundi(absf(car.speed) * 3.6))
	_gauge.set_state(car.slip, score.active, score.wall_bonus)
	_map.set_car(car.position, car.course)
	var live := score.chain > 20.0
	_chain.visible = live
	_chain_note.visible = live
	if live:
		_chain.text = "%s ×%d" % [spaced(int(score.chain)), score.multiplier]
		var fade := 1.0 if score.active else clampf(score.grace_left / DriftScore.GRACE, 0.0, 1.0)
		_chain.modulate.a = 0.35 + 0.65 * fade
		_chain_note.modulate.a = _chain.modulate.a
		if score.wall_bonus:
			_chain_note.text = "Впритул до відбійника, очки ×2"
		elif score.active:
			_chain_note.text = "%d°" % roundi(car.slip_degrees())
		else:
			_chain_note.text = "Лови наступний занос"


func popup(text: String, colour := YELLOW) -> void:
	_popup.text = text
	_popup.add_theme_color_override("font_color", colour)
	_popup.modulate.a = 1.0
	_popup.pivot_offset = _popup.size * 0.5
	_popup.scale = Vector2.ONE * 1.35
	if _popup_tween:
		_popup_tween.kill()
	_popup_tween = create_tween()
	_popup_tween.tween_property(_popup, "scale", Vector2.ONE, 0.18).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_BACK)
	_popup_tween.tween_interval(0.9)
	_popup_tween.tween_property(_popup, "modulate:a", 0.0, 0.35)


func big(text: String) -> void:
	_big.text = text
	_big.modulate.a = 1.0
	_big.pivot_offset = _big.size * 0.5
	_big.scale = Vector2.ONE * 1.3
	if _big_tween:
		_big_tween.kill()
	_big_tween = create_tween()
	_big_tween.tween_property(_big, "scale", Vector2.ONE, 0.25).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_CUBIC)
	_big_tween.parallel().tween_property(_big, "modulate:a", 0.0, 0.3).set_delay(0.55)


func set_track(track: Track) -> void:
	_map.set_track(track)


static func spaced(n: int) -> String:
	var s := str(absi(n))
	var out := ""
	while s.length() > 3:
		out = " " + s.right(3) + out
		s = s.left(-3)
	return ("-" if n < 0 else "") + s + out


static func clock(t: float) -> String:
	if t <= 0.0 or not is_finite(t):
		return "--"
	return "%d:%05.2f" % [int(t / 60.0), fmod(t, 60.0)]


## Дуга під машиною: видно кут заносу. Жовта зона - де очок найбільше.
class AngleGauge extends Control:
	var _slip := 0.0
	var _hot := false
	var _near := false

	func set_state(slip: float, hot: bool, near: bool) -> void:
		_slip = slip
		_hot = hot
		_near = near
		queue_redraw()

	func _draw() -> void:
		var c := Vector2(size.x * 0.5, size.y + 40.0)
		var r := size.y + 14.0
		var up := -PI / 2.0
		draw_arc(c, r, up - 1.0, up + 1.0, 40, Color(0.17, 0.12, 0.19, 0.65), 16.0, true)
		for s: float in [-1.0, 1.0]:
			draw_arc(c, r, up + s * deg_to_rad(30.0), up + s * deg_to_rad(55.0), 14, Color(1.0, 0.77, 0.19, 0.55), 6.0, true)
		var a := up + clampf(_slip, -1.0, 1.0)
		var col := Color("f6efe2")
		if _near:
			col = Color("ff5a3c")
		elif _hot:
			col = Color("ffc531")
		draw_line(c + Vector2.from_angle(a) * (r - 20.0), c + Vector2.from_angle(a) * (r + 14.0), col, 7.0, true)


class MiniMap extends Control:
	var _track: Track
	var _lo := Vector2.ZERO
	var _span := 1.0
	var _car := Vector3.ZERO
	var _course := 0.0

	func set_track(t: Track) -> void:
		_track = t
		var lo := Vector2(INF, INF)
		var hi := -lo
		for s in t.samples:
			lo = lo.min(Vector2(s.x, s.z))
			hi = hi.max(Vector2(s.x, s.z))
		_span = maxf(hi.x - lo.x, hi.y - lo.y)
		_lo = (lo + hi) * 0.5 - Vector2.ONE * _span * 0.5

	func set_car(pos: Vector3, course: float) -> void:
		_car = pos
		_course = course
		queue_redraw()

	func _to_map(p: Vector3) -> Vector2:
		return (Vector2(p.x, p.z) - _lo) / _span * (size - Vector2.ONE * 20.0) + Vector2.ONE * 10.0

	func _draw() -> void:
		if _track == null:
			return
		var pts: PackedVector2Array = []
		for i in range(0, _track.count + 3, 3):
			pts.append(_to_map(_track.samples[i % _track.count]))
		draw_polyline(pts, Color(0.17, 0.12, 0.19, 0.8), 12.0, true)
		draw_polyline(pts, Color("f6efe2"), 5.0, true)
		var s := _to_map(_track.samples[Track.START_INDEX])
		draw_line(s + Vector2(0, -9), s + Vector2(0, 9), Color("ff5a3c"), 4.0)
		var f := Vector2(-sin(_course), -cos(_course))
		var n := f.orthogonal()
		var c := _to_map(_car)
		draw_colored_polygon(PackedVector2Array([c + f * 13.0, c - f * 9.0 + n * 9.0, c - f * 9.0 - n * 9.0]), Color("2b1f31"))
		draw_colored_polygon(PackedVector2Array([c + f * 10.0, c - f * 6.5 + n * 6.5, c - f * 6.5 - n * 6.5]), Color("ffc531"))
