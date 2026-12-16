# Моделі для гри «Мобільна оптика»: бус, легкові авто, пішоходи.
# Запуск:  python models.py <out.glb>   (потрібен модуль bpy, напр. `pip install bpy`)
# Координати задаються як (x, f, u): f — вперед, u — вгору; у Blender це (x, -f, u),
# після експорту в glTF «вперед» стає +Z у three.js.
import bpy, bmesh, math, sys

bpy.ops.wm.read_factory_settings(use_empty=True)
OUT = sys.argv[-1] if sys.argv[-1].endswith('.glb') else 'models.glb'


def lin(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def mat(name, hexc, rough=0.5, metal=0.0, emit=None):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*lin(hexc), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*lin(emit), 1)
        b.inputs['Emission Strength'].default_value = 1.0
    return m


M = dict(
    paint=mat('Paint', '#f4f5f5', 0.3), trim=mat('Trim', '#1c1d20', 0.75), glass=mat('Glass', '#26313b', 0.05, 0.2),
    chrome=mat('Chrome', '#d8dce0', 0.15, 1.0), tire=mat('Tire', '#151617', 0.9), rim=mat('Rim', '#8c939a', 0.35, 0.8),
    head=mat('HeadLight', '#f2f4f5', 0.1, 0.3, '#ffffff'), tail=mat('TailLight', '#b0141c', 0.2, 0.0, '#ff2a2a'),
    amber=mat('Amber', '#e8901c', 0.3), grille=mat('Grille', '#111214', 0.6), plate=mat('PlateBase', '#ffffff', 0.5),
    coat=mat('Coat', '#2f4b7c', 0.85), pants=mat('Pants', '#2a2d33', 0.85), skin=mat('Skin', '#e8bf9a', 0.6),
    hat=mat('Hat', '#a23b3b', 0.9), shoe=mat('Shoe', '#1d1b1a', 0.6), scarf=mat('Scarf', '#c98a2b', 0.9),
    eye=mat('Eye', '#151515', 0.3), hair=mat('Hair', '#4a3426', 0.8),
)

col = bpy.context.collection


def link(ob):
    col.objects.link(ob)
    return ob


def select_only(ob):
    bpy.context.view_layer.update()
    for o in list(bpy.context.scene.objects):
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def apply_mods(ob):
    select_only(ob)
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def smooth(ob, ang=35):
    select_only(ob)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(ang))


def setmat(ob, m):
    ob.data.materials.clear()
    ob.data.materials.append(m)


def bevel(ob, w, seg=3, ang=30, verts=False):
    md = ob.modifiers.new('bev', 'BEVEL')
    md.width = w
    md.segments = seg
    md.limit_method = 'ANGLE'
    md.angle_limit = math.radians(ang)
    if verts:
        md.affect = 'VERTICES'
    return md


def B(x, f, u):
    return (x, -f, u)


def profile(name, pts, width, m, bw=0.1, seg=4):
    """Видавлений бічний профіль (f,u) на ширину width — основа кузова."""
    bm = bmesh.new()
    L = [bm.verts.new(B(-width / 2, f, u)) for f, u in pts]
    R = [bm.verts.new(B(width / 2, f, u)) for f, u in pts]
    bm.faces.new(L)
    bm.faces.new(list(reversed(R)))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([L[i], L[j], R[j], R[i]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = link(bpy.data.objects.new(name, me))
    setmat(ob, m)
    bevel(ob, bw, seg)
    return ob


def box(name, x, f, u, sx, sf, su, m, bw=0.03, seg=3, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=B(x, f, u), rotation=rot)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = (sx, sf, su)
    select_only(ob)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    setmat(ob, m)
    if bw:
        bevel(ob, bw, seg, 40)
    return ob


def cyl(name, x, f, u, r, depth, m, verts=32, axis='x', bw=0.0, seg=3):
    rot = {'x': (0, math.pi / 2, 0), 'f': (math.pi / 2, 0, 0), 'u': (0, 0, 0)}[axis]
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=B(x, f, u), rotation=rot)
    ob = bpy.context.active_object
    ob.name = name
    setmat(ob, m)
    if bw:
        bevel(ob, bw, seg, 40)
    return ob


def sphere(name, x, f, u, r, m, scale=(1, 1, 1), seg=20):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, radius=r, location=B(x, f, u))
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = scale
    setmat(ob, m)
    select_only(ob)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bpy.ops.object.shade_smooth()
    return ob


def cut_arches(body, wheels, r, width):
    for i, (f, u) in enumerate(wheels):
        c = cyl('cut%d' % i, 0, f, u, r, width + 1, M['trim'], 48)
        md = body.modifiers.new('arch%d' % i, 'BOOLEAN')
        md.operation = 'DIFFERENCE'
        md.solver = 'EXACT'
        md.object = c
        apply_mods(body)
        bpy.data.objects.remove(c, do_unlink=True)


def poly_plane(name, pts3, m, thick=0.008, round_r=0.05):
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in pts3]
    bm.faces.new(vs)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = link(bpy.data.objects.new(name, me))
    setmat(ob, m)
    if round_r:
        bevel(ob, round_r, 4, 30, verts=True)
    md = ob.modifiers.new('sol', 'SOLIDIFY')
    md.thickness = thick
    md.offset = 1
    return ob


def side_windows(name, pts_fu, half, m):
    obs = []
    for s in (1, -1):
        pts = [B(s * half, f, u) for f, u in pts_fu]
        if s < 0:
            pts = list(reversed(pts))
        obs.append(poly_plane(f'{name}_{s}', pts, m))
    return obs


def slope_glass(name, A, Bp, half, t0, t1, m, out=0.012):
    """Скло на похилій грані профілю між точками A,B (f,u)."""
    df, du = Bp[0] - A[0], Bp[1] - A[1]
    L = math.hypot(df, du)
    nf, nu = du / L, -df / L
    if nu < 0:
        nf, nu = -nf, -nu
    p0 = (A[0] + df * t0 + nf * out, A[1] + du * t0 + nu * out)
    p1 = (A[0] + df * t1 + nf * out, A[1] + du * t1 + nu * out)
    pts = [B(-half, *p0), B(half, *p0), B(half, *p1), B(-half, *p1)]
    ob = poly_plane(name, pts, m, round_r=0.07)
    return ob


def wheel(name, x, f, u, r, w, hub_m):
    parts = []
    t = cyl(name + '_t', 0, 0, 0, r, w, M['tire'], 40, bw=w * 0.28, seg=4)
    parts.append(t)
    parts.append(cyl(name + '_r', 0, 0, 0, r * 0.64, w + 0.02, hub_m, 32, bw=0.015, seg=2))
    parts.append(cyl(name + '_h', 0, 0, 0, r * 0.26, w + 0.05, M['chrome'], 24, bw=0.01, seg=2))
    for k in range(6):
        a = k / 6 * math.pi * 2
        parts.append(cyl(name + '_o%d' % k, 0, math.cos(a) * r * 0.45, math.sin(a) * r * 0.45, r * 0.07, w + 0.035, M['trim'], 12))
    for p in parts:
        apply_mods(p)
    for o in list(bpy.context.scene.objects):
        o.select_set(False)
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = t
    bpy.ops.object.join()
    ob = bpy.context.active_object
    ob.name = name
    smooth(ob, 40)
    ob.location = B(x, f, u)
    return ob


def group(name, objs):
    e = link(bpy.data.objects.new(name, None))
    for o in objs:
        if o.modifiers:
            apply_mods(o)
        o.parent = e
    return e


# ============================================================ БУС
def build_van():
    W = 2.06
    pts = [(-2.78, 0.42), (2.70, 0.42), (2.88, 0.55), (2.95, 0.80), (2.94, 1.05), (2.84, 1.22), (2.55, 1.34), (2.22, 1.46),
           (1.62, 2.66), (1.45, 2.83), (1.1, 2.91), (-2.6, 2.91), (-2.76, 2.85), (-2.81, 2.70), (-2.81, 0.6)]
    body = profile('Van_Body', pts, W, M['paint'], 0.1, 4)
    apply_mods(body)
    WH = [(1.95, 0.42), (-1.85, 0.42)]
    cut_arches(body, WH, 0.5, W)
    smooth(body, 32)
    o = [body]
    # скло
    o.append(slope_glass('Van_Windshield', (2.22, 1.46), (1.62, 2.66), 0.93, 0.07, 0.95, M['glass']))
    o += side_windows('Van_SideWin', [(1.0, 1.62), (2.02, 1.62), (1.66, 2.45), (1.0, 2.45)], W / 2 + 0.002, M['glass'])
    # шви дверей кабіни, ручки
    for s in (1, -1):
        o.append(box(f'Van_Seam_{s}a', s * (W / 2 + 0.003), 0.97, 1.6, 0.006, 0.018, 2.2, M['trim'], 0))
        o.append(box(f'Van_Seam_{s}b', s * (W / 2 + 0.003), 2.1, 1.05, 0.006, 0.018, 0.75, M['trim'], 0))
        o.append(box(f'Van_Handle_{s}', s * (W / 2 + 0.02), 1.18, 1.48, 0.03, 0.2, 0.05, M['trim'], 0.01))
        # молдинги (поміж арками)
        for f0, f1 in ((-2.72, -2.42), (-1.28, 1.38), (2.52, 2.82)):
            o.append(box(f'Van_Rub_{s}_{f0}', s * (W / 2 + 0.012), (f0 + f1) / 2, 0.86, 0.03, f1 - f0, 0.2, M['trim'], 0.01))
        # дзеркала
        o.append(box(f'Van_MirArm_{s}', s * 1.12, 1.9, 1.98, 0.2, 0.06, 0.05, M['trim'], 0.01))
        o.append(box(f'Van_Mirror_{s}', s * 1.24, 1.88, 2.0, 0.1, 0.22, 0.42, M['trim'], 0.04))
        # задні ліхтарі
        o.append(box(f'Van_Tail_{s}', s * 0.97, -2.8, 1.25, 0.14, 0.08, 0.62, M['tail'], 0.025))
        # фари (сірий корпус + скло), поворотники
        o.append(box(f'Van_Head_{s}', s * 0.74, 2.885, 1.02, 0.46, 0.14, 0.27, M['head'], 0.05, rot=(0.25, 0, 0)))
        o.append(box(f'Van_Turn_{s}', s * 0.98, 2.84, 1.06, 0.07, 0.12, 0.2, M['amber'], 0.02))
        o.append(cyl(f'Van_Fog_{s}', s * 0.78, 2.98, 0.5, 0.06, 0.04, M['head'], 16, 'f'))
    # решітка
    o.append(box('Van_Grille', 0, 2.93, 0.84, 1.06, 0.1, 0.44, M['grille'], 0.05))
    for k in range(4):
        o.append(box(f'Van_Slat{k}', 0, 2.975, 0.7 + k * 0.1, 0.98, 0.03, 0.025, M['trim'], 0))
    o.append(box('Van_ChromeBar', 0, 2.955, 1.08, 1.12, 0.05, 0.05, M['chrome'], 0.02))
    o.append(cyl('Van_Badge', 0, 3.0, 0.84, 0.09, 0.03, M['chrome'], 24, 'f'))
    # бампери
    o.append(box('Van_BumperF', 0, 2.88, 0.5, 2.14, 0.3, 0.36, M['trim'], 0.08, 4))
    o.append(box('Van_BumperR', 0, -2.82, 0.5, 2.14, 0.22, 0.3, M['trim'], 0.07, 4))
    o.append(box('Van_Step', -1.0, -0.6, 0.38, 0.18, 1.3, 0.06, M['trim'], 0.02))
    # номерні знаки (основа) та антена
    o.append(box('Van_PlateF', 0, 3.035, 0.5, 0.56, 0.01, 0.13, M['plate'], 0))
    o.append(box('Van_PlateR', 0.45, -2.825, 0.86, 0.56, 0.01, 0.13, M['plate'], 0))
    o.append(cyl('Van_Antenna', 0.25, 1.3, 3.2, 0.008, 0.6, M['trim'], 8, 'u'))
    # колеса
    o.append(wheel('Van_WheelFL', 0.94, 1.95, 0.4, 0.4, 0.27, M['rim']))
    o.append(wheel('Van_WheelFR', -0.94, 1.95, 0.4, 0.4, 0.27, M['rim']))
    o.append(wheel('Van_WheelRL', 0.94, -1.85, 0.4, 0.4, 0.27, M['rim']))
    o.append(wheel('Van_WheelRR', -0.94, -1.85, 0.4, 0.4, 0.27, M['rim']))
    for ob in o:
        if ob.modifiers:
            apply_mods(ob)
        if not ob.name.startswith('Van_Wheel') and ob.name != 'Van_Body':
            smooth(ob, 40)
    group('Van', o)


# ============================================================ ЛЕГКОВІ
def build_car(name, pts, W, wheels, r, glass):
    body = profile(name + '_Body', pts, W, M['paint'], 0.12, 4)
    apply_mods(body)
    cut_arches(body, [(f, r) for f in wheels], r + 0.06, W)
    smooth(body, 32)
    o = [body]
    ws, rg, side = glass
    o.append(slope_glass(name + '_Windshield', ws[0], ws[1], W / 2 - 0.1, 0.06, 0.94, M['glass']))
    o.append(slope_glass(name + '_RearGlass', rg[0], rg[1], W / 2 - 0.12, 0.08, 0.92, M['glass']))
    o += side_windows(name + '_SideWin', side, W / 2 + 0.002, M['glass'])
    front = max(p[0] for p in pts)
    back = min(p[0] for p in pts)
    for s in (1, -1):
        o.append(box(f'{name}_Head_{s}', s * (W / 2 - 0.25), front - 0.08, 0.7, 0.38, 0.12, 0.13, M['head'], 0.04))
        o.append(box(f'{name}_Tail_{s}', s * (W / 2 - 0.2), back + 0.03, 0.78, 0.32, 0.08, 0.12, M['tail'], 0.03))
        o.append(box(f'{name}_Mirror_{s}', s * (W / 2 + 0.08), ws[0][0] - 0.1, ws[0][1] + 0.05, 0.14, 0.1, 0.1, M['paint'], 0.03))
        o.append(box(f'{name}_Handle_{s}', s * (W / 2 + 0.005), 0.1, 0.9, 0.02, 0.14, 0.03, M['chrome'], 0.008))
    o.append(box(name + '_BumperF', 0, front - 0.02, 0.42, W - 0.02, 0.18, 0.2, M['trim'], 0.06))
    o.append(box(name + '_BumperR', 0, back + 0.02, 0.42, W - 0.02, 0.16, 0.2, M['trim'], 0.06))
    o.append(box(name + '_Grille', 0, front + 0.01, 0.62, 0.7, 0.04, 0.12, M['grille'], 0.02))
    for k, f in enumerate(wheels):
        for s in (1, -1):
            o.append(wheel(f'{name}_W{k}{s}', s * (W / 2 - 0.12), f, r, r, 0.2, M['rim']))
    for ob in o:
        if ob.modifiers:
            apply_mods(ob)
        if '_W' not in ob.name and not ob.name.endswith('_Body'):
            smooth(ob, 40)
    group(name, o)


# ============================================================ ЛЮДИ
def revolve(name, prof, m, sx=1.0, sy=1.0, seg=18, x=0, f=0, cap=True, sub=1):
    """Тіло обертання: prof = [(u, r)], еліптичний переріз sx×sy."""
    bm = bmesh.new()
    rings = []
    for u, r in prof:
        rings.append([bm.verts.new(B(x + r * sx * math.cos(2 * math.pi * k / seg), f + r * sy * math.sin(2 * math.pi * k / seg), u)) for k in range(seg)])
    for a, b in zip(rings, rings[1:]):
        for k in range(seg):
            bm.faces.new([a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]])
    if cap:
        for ring, rev in ((rings[0], True), (rings[-1], False)):
            u = ring[0].co.z
            c = bm.verts.new((x, -f, u))
            for k in range(seg):
                vs = [ring[k], ring[(k + 1) % seg], c]
                bm.faces.new(list(reversed(vs)) if rev else vs)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = link(bpy.data.objects.new(name, me))
    setmat(ob, m)
    if sub:
        md = ob.modifiers.new('sub', 'SUBSURF')
        md.levels = sub
    apply_mods(ob)
    select_only(ob)
    bpy.ops.object.shade_smooth()
    return ob


def join(name, parts):
    for o in list(bpy.context.scene.objects):
        o.select_set(False)
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    ob = bpy.context.active_object
    ob.name = name
    return ob


def limb(name, pivot, prof, m, end_parts):
    """Кінцівка з початком координат у суглобі (для анімації ходьби)."""
    px, pu = pivot
    parts = [revolve(name + '_s', [(pu + u, r) for u, r in prof], m, x=px, seg=14)]
    parts += end_parts
    ob = join(name, parts)
    select_only(ob)
    bpy.context.scene.cursor.location = (px, 0, pu)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    bpy.context.scene.cursor.location = (0, 0, 0)
    return ob


def build_ped(name, long_coat, hat_kind):
    o = []
    if long_coat:
        torso = [(0.5, 0.235), (0.56, 0.245), (0.8, 0.215), (1.0, 0.18), (1.12, 0.172), (1.3, 0.195), (1.43, 0.205), (1.5, 0.18), (1.55, 0.11), (1.58, 0.05)]
    else:
        torso = [(0.8, 0.175), (0.84, 0.205), (0.96, 0.2), (1.1, 0.188), (1.28, 0.205), (1.43, 0.215), (1.5, 0.188), (1.55, 0.115), (1.58, 0.05)]
    parts = [revolve(name + '_torso', torso, M['coat'], 1.12, 0.72, 22)]
    parts.append(revolve(name + '_neck', [(1.54, 0.05), (1.68, 0.048)], M['skin'], seg=12, sub=0))
    parts.append(sphere(name + '_head', 0, 0, 1.75, 0.115, M['skin'], (0.9, 0.98, 1.12)))
    parts.append(sphere(name + '_nose', 0, 0.105, 1.735, 0.02, M['skin'], (1, 1, 1.2), 10))
    for s in (1, -1):
        parts.append(sphere(name + f'_eye{s}', s * 0.038, 0.097, 1.765, 0.012, M['eye'], (1, 1, 1), 8))
        parts.append(sphere(name + f'_ear{s}', s * 0.104, 0, 1.745, 0.025, M['skin'], (0.5, 1, 1.2), 8))
    if hat_kind == 'beanie':
        parts.append(revolve(name + '_hat', [(1.765, 0.124), (1.8, 0.126), (1.86, 0.105), (1.9, 0.06), (1.915, 0.0)], M['hat'], 0.95, 1.02, 18))
        parts.append(revolve(name + '_band', [(1.75, 0.128), (1.795, 0.13)], M['hat'], 0.95, 1.02, 18, cap=False))
        parts.append(sphere(name + '_pom', 0, 0, 1.93, 0.035, M['hat'], (1, 1, 1), 10))
    else:
        parts.append(revolve(name + '_hair', [(1.72, 0.118), (1.79, 0.124), (1.85, 0.105), (1.89, 0.06), (1.905, 0.0)], M['hair'], 0.96, 1.04, 18))
        parts.append(sphere(name + '_bun', 0, -0.11, 1.78, 0.055, M['hair'], (1, 1, 1), 12))
        parts.append(sphere(name + '_hairback', 0, -0.03, 1.68, 0.1, M['hair'], (0.95, 0.8, 0.9), 14))
    sc = bpy.ops.mesh.primitive_torus_add(major_radius=0.078, minor_radius=0.034, location=(0, 0, 1.575))
    parts.append(bpy.context.active_object)
    setmat(parts[-1], M['scarf'])
    bpy.ops.object.shade_smooth()
    o.append(join(name + '_body', parts))
    for s, side in ((1, 'L'), (-1, 'R')):
        hand = sphere(name + f'_hand{s}', s * 0.255, 0, 1.47 - 0.62, 0.048, M['skin'], (0.8, 1, 1.15), 12)
        o.append(limb(f'{name}_Arm{side}', (s * 0.255, 1.47), [(0.02, 0.064), (-0.04, 0.07), (-0.3, 0.06), (-0.52, 0.053), (-0.57, 0.045)], M['coat'], [hand]))
        shoe = box(name + f'_shoe{s}', s * 0.1, 0.04, 0.05, 0.12, 0.26, 0.1, M['shoe'], 0.04, 3)
        apply_mods(shoe)
        select_only(shoe)
        bpy.ops.object.shade_smooth()
        o.append(limb(f'{name}_Leg{side}', (s * 0.1, 0.9), [(0.02, 0.086), (-0.1, 0.09), (-0.45, 0.072), (-0.78, 0.058), (-0.84, 0.052)], M['pants'], [shoe]))
    group(name, o)


build_van()
build_car('Sedan', [(-2.25, 0.3), (2.2, 0.3), (2.32, 0.46), (2.3, 0.72), (2.18, 0.84), (1.2, 0.98), (0.35, 1.42), (-0.75, 1.45), (-1.55, 1.05), (-2.15, 0.98), (-2.3, 0.75), (-2.3, 0.45)],
          1.78, [1.42, -1.42], 0.33, (((1.2, 0.98), (0.35, 1.42)), ((-0.75, 1.45), (-1.55, 1.05)), [(1.05, 1.02), (0.4, 1.36), (-0.7, 1.39), (-1.42, 1.06)]))
build_car('Hatch', [(-1.95, 0.3), (1.9, 0.3), (2.02, 0.46), (2.0, 0.72), (1.88, 0.84), (1.05, 0.98), (0.3, 1.42), (-1.5, 1.43), (-1.85, 1.2), (-1.98, 0.8), (-1.98, 0.45)],
          1.72, [1.25, -1.25], 0.31, (((1.05, 0.98), (0.3, 1.42)), ((-1.5, 1.43), (-1.85, 1.2)), [(0.92, 1.02), (0.35, 1.36), (-1.4, 1.38), (-1.62, 1.05)]))
build_ped('PedA', False, 'beanie')
build_ped('PedB', True, 'hair')

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_apply=True, export_yup=True)
print('saved', OUT)
