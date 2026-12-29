class_name GameAudio
extends Node
## Двигун із передачами, вереск шин, ефекти й музика. Файли синтезує tools/make_audio.py.

const GEARS: Array[float] = [0.0, 10.0, 17.0, 25.0, 33.0, 46.0]

var music_on := true

var _engine := AudioStreamPlayer.new()
var _skid := AudioStreamPlayer.new()
var _music := AudioStreamPlayer.new()
var _sfx := {}
var _gear := 1
var _pitch := 0.6
var _skid_level := 0.0


func _ready() -> void:
	_engine.stream = _looped("engine")
	_skid.stream = _looped("skid")
	var ogg: AudioStreamOggVorbis = preload("res://assets/music.ogg")
	ogg.loop = true
	_music.stream = ogg
	_music.volume_db = -11.0
	_music.process_mode = Node.PROCESS_MODE_ALWAYS
	_engine.volume_db = -60.0
	_skid.volume_db = -60.0
	for p: AudioStreamPlayer in [_engine, _skid, _music]:
		add_child(p)
	for key: String in ["hit", "bank", "tick", "beep", "go"]:
		var p := AudioStreamPlayer.new()
		p.stream = load("res://assets/%s.wav" % key)
		p.process_mode = Node.PROCESS_MODE_ALWAYS
		p.volume_db = {hit = -3.0, bank = -9.0, tick = -14.0, beep = -8.0, go = -7.0}[key]
		add_child(p)
		_sfx[key] = p


static func _looped(key: String) -> AudioStreamWAV:
	var s: AudioStreamWAV = load("res://assets/%s.wav" % key)
	s.loop_mode = AudioStreamWAV.LOOP_FORWARD
	s.loop_begin = 0
	s.loop_end = int(round(s.get_length() * s.mix_rate))
	return s


## Браузери дозволяють звук лише після першого натискання, тож стартуємо звідси.
func start() -> void:
	if not _engine.playing:
		_engine.play()
		_skid.play()
	if music_on and not _music.playing:
		_music.play()


func toggle_music() -> bool:
	music_on = not music_on
	if music_on:
		_music.play()
	else:
		_music.stop()
	return music_on


func play(key: String, pitch := 1.0) -> void:
	var p: AudioStreamPlayer = _sfx[key]
	p.pitch_scale = pitch
	p.play()


func update(car: Car, dt: float, volume := 1.0) -> void:
	var v := absf(car.speed)
	while _gear < 5 and v > GEARS[_gear] + 0.6:
		_gear += 1
	while _gear > 1 and v < GEARS[_gear - 1] - 1.2:
		_gear -= 1
	var lo := GEARS[_gear - 1] * 0.45
	var rpm := clampf(inverse_lerp(lo, GEARS[_gear], v), 0.0, 1.1)
	if car.drifting:
		rpm = minf(rpm + 0.28 * car.throttle, 1.15)   # колеса прокручуються
	_pitch = lerpf(_pitch, 0.75 + rpm * 1.75, 1.0 - exp(-11.0 * dt))
	_engine.pitch_scale = _pitch
	_engine.volume_db = linear_to_db(maxf((0.20 + 0.26 * car.throttle) * volume, 0.001))
	var want := 0.0
	if car.drifting:
		want = clampf(car.slip_degrees() / 40.0, 0.0, 1.0) * clampf(v / 14.0, 0.0, 1.0)
	_skid_level = lerpf(_skid_level, want, 1.0 - exp(-12.0 * dt))
	_skid.volume_db = linear_to_db(maxf(_skid_level * 0.34 * volume, 0.001))
	_skid.pitch_scale = 0.82 + clampf(v / 45.0, 0.0, 1.0) * 0.32
