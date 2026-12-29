class_name MeshKit
## Дрібні помічники для процедурних мешів із кольором у вершинах.


static func vertex_material(roughness := 0.9) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.vertex_color_use_as_albedo = true
	m.vertex_color_is_srgb = true
	m.roughness = roughness
	return m


static func tri(st: SurfaceTool, a: Vector3, b: Vector3, c: Vector3, colour: Color) -> void:
	# у Godot лицьова грань - за годинниковою стрілкою
	var n := (c - a).cross(b - a).normalized()
	for v: Vector3 in [a, b, c]:
		st.set_color(colour)
		st.set_normal(n)
		st.set_uv(Vector2.ZERO)
		st.add_vertex(v)


static func quad(st: SurfaceTool, a: Vector3, b: Vector3, c: Vector3, d: Vector3, colour: Color) -> void:
	tri(st, a, b, c, colour)
	tri(st, a, c, d, colour)


static func box(st: SurfaceTool, xf: Transform3D, size: Vector3, colour: Color) -> void:
	var h := size * 0.5
	var p: Array[Vector3] = []
	for i in 8:
		p.append(xf * Vector3(h.x if i & 1 else -h.x, h.y if i & 2 else -h.y, h.z if i & 4 else -h.z))
	quad(st, p[4], p[6], p[7], p[5], colour)  # +z
	quad(st, p[1], p[3], p[2], p[0], colour)  # -z
	quad(st, p[5], p[7], p[3], p[1], colour)  # +x
	quad(st, p[0], p[2], p[6], p[4], colour)  # -x
	quad(st, p[2], p[3], p[7], p[6], colour)  # +y
	quad(st, p[0], p[4], p[5], p[1], colour)  # -y


## Натягує поверхню між двома кільцями точок однакової довжини.
static func loft(st: SurfaceTool, front: Array[Vector3], back: Array[Vector3], colours: Array[Color]) -> void:
	var n := front.size()
	for i in n:
		var j := (i + 1) % n
		quad(st, front[i], front[j], back[j], back[i], colours[i])


## Циліндр уздовж осі X (колесо, диск).
static func wheel_disc(st: SurfaceTool, xf: Transform3D, radius: float, width: float, sides: int, side_col: Color, face_col: Color) -> void:
	var h := width * 0.5
	for i in sides:
		var a := TAU * i / sides
		var b := TAU * (i + 1) / sides
		var pa := Vector3(0, cos(a), sin(a)) * radius
		var pb := Vector3(0, cos(b), sin(b)) * radius
		var x := Vector3(h, 0, 0)
		quad(st, xf * (pa - x), xf * (pa + x), xf * (pb + x), xf * (pb - x), side_col)
		tri(st, xf * x, xf * (pb + x), xf * (pa + x), face_col)
		tri(st, xf * -x, xf * (pa - x), xf * (pb - x), face_col)
