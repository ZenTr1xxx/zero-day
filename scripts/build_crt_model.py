"""
Headless Blender 4.0 script to model, UV-unwrap, Cycles-bake Ambient Occlusion,
and export the photorealistic 1980s Zero Day CRT Mainframe Terminal (.glb)
matching the approved VT100/IBM 3278 reference silhouette.

Coordinate convention:
- Built in real-world meters where 1.0 m = 1000 Three.js CSS px.
- Blender +X -> Three.js +X (right)
- Blender +Z -> Three.js +Y (up)
- Blender -Y -> Three.js +Z (front / toward viewer)
- Screen center: Blender (0.0, 0.0, 0.108) -> Three.js (0, 108, 0)
- Screen inner aperture: 0.674 m x 0.504 m (tucks 680x510 CSS3D screen 3px behind lip)
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, ".."))
OUT_DIR = os.path.join(REPO_ROOT, "public", "models")
SCRATCH_DIR = os.path.join(REPO_ROOT, ".tmp_blender_bake")
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(SCRATCH_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def rounded_rect_points(w, h, r, segs_per_corner=6):
    """Returns 2D (x, z) points CCW around a rounded rectangle centered at (0, 0)."""
    hw = w * 0.5
    hh = h * 0.5
    r = min(r, hw * 0.95, hh * 0.95)
    corners = [
        (hw - r, hh - r, 0.0, math.pi * 0.5),
        (-hw + r, hh - r, math.pi * 0.5, math.pi),
        (-hw + r, -hh + r, math.pi, math.pi * 1.5),
        (hw - r, -hh + r, math.pi * 1.5, math.pi * 2.0),
    ]
    pts = []
    for cx, cz, a0, a1 in corners:
        for i in range(segs_per_corner + 1):
            t = i / segs_per_corner
            ang = a0 + (a1 - a0) * t
            pts.append((cx + math.cos(ang) * r, cz + math.sin(ang) * r))
    return pts


def create_mesh_obj(name, bm, mat=None, smooth=True):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if smooth:
        for poly in mesh.polygons:
            poly.use_smooth = True
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


def add_weighted_normals(obj):
    if hasattr(obj.data, "use_auto_smooth"):
        obj.data.use_auto_smooth = True
        obj.data.auto_smooth_angle = math.radians(42)
    mod = obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
    mod.keep_sharp = True


def build_lofted_ring_shell(name, rings, close_start=False, close_end=False, mat=None):
    """
    Lofts a sequence of rounded-rectangle stations along Y.
    Each ring tuple: (y, w, h, r, cz)
    """
    bm = bmesh.new()
    segs = 6
    vert_rings = []
    for y, w, h, r, cz in rings:
        pts = rounded_rect_points(w, h, r, segs_per_corner=segs)
        ring_verts = [bm.verts.new((x, y, z + cz)) for (x, z) in pts]
        vert_rings.append(ring_verts)

    n = len(vert_rings[0])
    for ri in range(len(vert_rings) - 1):
        r0 = vert_rings[ri]
        r1 = vert_rings[ri + 1]
        for i in range(n):
            j = (i + 1) % n
            try:
                bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            except ValueError:
                pass

    if close_start:
        bm.faces.new(list(reversed(vert_rings[0])))
    if close_end:
        bm.faces.new(vert_rings[-1])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return create_mesh_obj(name, bm, mat=mat, smooth=True)


def build_front_bezel_and_shroud(mat_shell, mat_inner, mat_seam):
    """
    Builds the sculpted DEC VT100 / IBM 3278 front monitor bezel with:
    - Rounded outer bevel rim (catches crisp studio rim highlights)
    - Secondary recessed inner lip molding
    - Smooth 6-station curved concave inner bezel tunnel wrapping down to 0.674x0.504 aperture
    """
    segs = 6
    # Outer perimeter around screen center (Z=0.108), chin slightly taller (bezel center Z=0.088)
    # Rings progress from rear seam edge -> front outer face -> raised lip -> deep inner CRT tunnel
    # We use ONE continuous watertight manifold ring loop around the screen opening!
    bezel_rings = [
        # (y, w, h, r, cz) — starts at rear parting seam outer edge
        (0.016, 0.840, 0.684, 0.036, 0.088),
        (-0.044, 0.840, 0.684, 0.036, 0.088),
        (-0.056, 0.832, 0.676, 0.035, 0.088),
        (-0.065, 0.816, 0.660, 0.032, 0.088),
        (-0.068, 0.794, 0.638, 0.030, 0.088),
        # Flat front faceplate transitioning toward screen opening (centered at Z=0.108)
        (-0.069, 0.754, 0.584, 0.036, 0.108),
        # Subtle crisp inner bezel molding ridge (like VT100 reference photo)
        (-0.072, 0.742, 0.572, 0.036, 0.108),
        (-0.068, 0.730, 0.560, 0.036, 0.108),
        # Deep concave inner CRT funnel curving back to catch emerald phosphor bounce light
        (-0.052, 0.714, 0.544, 0.035, 0.108),
        (-0.032, 0.696, 0.526, 0.034, 0.108),
        (-0.012, 0.682, 0.512, 0.032, 0.108),
        (0.004, 0.674, 0.504, 0.030, 0.108),
        # Short inner collar return behind screen plane z=0 (y=0)
        (0.022, 0.674, 0.504, 0.030, 0.108),
    ]

    bm = bmesh.new()
    vert_rings = []
    for y, w, h, r, cz in bezel_rings:
        pts = rounded_rect_points(w, h, r, segs_per_corner=segs)
        vert_rings.append([bm.verts.new((x, y, z + cz)) for (x, z) in pts])

    n = len(vert_rings[0])
    inner_start_ring = 7  # inner funnel starts at ring 7
    for ri in range(len(vert_rings) - 1):
        r0 = vert_rings[ri]
        r1 = vert_rings[ri + 1]
        mat_idx = 1 if ri >= inner_start_ring else 0
        for i in range(n):
            j = (i + 1) % n
            f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            f.material_index = mat_idx

    # Close back ring between outer seam (ring 0) and inner collar return (ring -1)
    r_out = vert_rings[0]
    r_in = vert_rings[-1]
    for i in range(n):
        j = (i + 1) % n
        f = bm.faces.new((r_in[i], r_in[j], r_out[j], r_out[i]))
        f.material_index = 0

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = create_mesh_obj("CRT_FrontBezel", bm, smooth=True)
    obj.data.materials.append(mat_shell)
    obj.data.materials.append(mat_inner)
    add_weighted_normals(obj)

    # Dark recessed parting seam band sitting between FrontBezel (y=0.016) and RearShell (y=0.022)
    seam_rings = [
        (0.014, 0.830, 0.674, 0.034, 0.088),
        (0.024, 0.830, 0.674, 0.034, 0.088),
    ]
    seam_obj = build_lofted_ring_shell("CRT_PartingSeam", seam_rings, mat=mat_seam)
    return [obj, seam_obj]


def build_rear_crt_cowling(mat_shell, mat_dark, mat_vent):
    """
    Sculpted DEC VT100 bulky rear CRT housing ('пузо') with:
    - Smooth side cheeks
    - Iconic angled upper-rear shoulder taper (matching reference render)
    - Domed rear tube housing
    - Recessed side louver grilles (upper sloped bank + lower side bank)
    """
    # Main rear shell lofted along +Y (back into scene)
    # Center Z drops gently on the upper shoulder step so the top tapers downward gracefully
    rear_rings = [
        (0.022, 0.838, 0.682, 0.035, 0.088),
        (0.032, 0.842, 0.686, 0.036, 0.088),
        (0.145, 0.830, 0.674, 0.034, 0.084),
        (0.172, 0.810, 0.646, 0.032, 0.074),
        # Sculpted angled upper-rear CRT shoulder step (iconic VT100 silhouette!)
        (0.228, 0.742, 0.562, 0.030, 0.056),
        (0.260, 0.722, 0.542, 0.028, 0.054),
        (0.358, 0.686, 0.506, 0.026, 0.052),
        (0.388, 0.652, 0.474, 0.026, 0.052),
        # Rear cathode-ray tube back housing
        (0.448, 0.560, 0.402, 0.024, 0.054),
        (0.468, 0.510, 0.360, 0.022, 0.054),
    ]
    rear_obj = build_lofted_ring_shell(
        "CRT_RearCowling", rear_rings, close_start=True, close_end=True, mat=mat_shell
    )
    add_weighted_normals(rear_obj)

    objs = [rear_obj]

    # Build carved recessed louver grilles on both left (-X) and right (+X) flanks
    bm_vents = bmesh.new()
    bm_fins = bmesh.new()

    for side in (-1.0, 1.0):
        # 1) Lower rectangular recessed louver vent bank sitting flush inside flank wall
        # Wall x at y=0.095 is ~0.417 -> recess backplate at 0.416, fins flush at 0.4185
        x_wall = side * 0.417
        m_pocket = (
            Matrix.Translation((x_wall, 0.092, -0.095))
            @ Matrix.Diagonal((0.005, 0.118, 0.142, 1.0))
        )
        bmesh.ops.create_cube(bm_vents, size=1.0, matrix=m_pocket)

        # Crisp molded perimeter frame bars + flush horizontal louver slats
        num_slats = 8
        for i in range(num_slats):
            z_slat = -0.150 + i * 0.0155
            m_slat = (
                Matrix.Translation((x_wall + side * 0.0015, 0.092, z_slat))
                @ Matrix.Diagonal((0.0045, 0.114, 0.006, 1.0))
            )
            bmesh.ops.create_cube(bm_fins, size=1.0, matrix=m_slat)

        # 2) Upper angled shoulder louver slots recessed cleanly along the sloped rear taper
        for i in range(10):
            t = i / 9.0
            y_pos = 0.168 + t * 0.105
            x_pos = side * (0.400 - t * 0.044)
            z_pos = 0.252 - t * 0.044
            m_upper = (
                Matrix.Translation((x_pos, y_pos, z_pos))
                @ Matrix.Rotation(side * math.radians(-22), 4, 'Z')
                @ Matrix.Diagonal((0.008, 0.0055, 0.082, 1.0))
            )
            bmesh.ops.create_cube(bm_vents, size=1.0, matrix=m_upper)

    # 3) Tiny lower-right chin vent slits beneath the brightness dial
    for i in range(7):
        x_slit = 0.240 + i * 0.012
        m_chin = Matrix.Translation((x_slit, -0.048, -0.246)) @ Matrix.Diagonal((0.004, 0.022, 0.010, 1.0))
        bmesh.ops.create_cube(bm_vents, size=1.0, matrix=m_chin)

    bmesh.ops.recalc_face_normals(bm_vents, faces=bm_vents.faces)
    bmesh.ops.recalc_face_normals(bm_fins, faces=bm_fins.faces)
    objs.append(create_mesh_obj("CRT_VentRecesses", bm_vents, mat=mat_vent, smooth=False))
    fins_obj = create_mesh_obj("CRT_VentFins", bm_fins, mat=mat_dark, smooth=True)
    add_weighted_normals(fins_obj)
    objs.append(fins_obj)

    return objs


def build_chin_hardware(mat_dark, mat_metal, mat_led, mat_badge):
    """
    Lower front chin hardware matching crt_archetype_mainframe_1798661367466.jpg:
    - Sculpted recessed nameplate surround + inset badge plate (bottom-left)
    - Recessed LED bezel cup + domed translucent emerald power LED (bottom-right)
    - Recessed socket + 20-flute knurled rotary brightness knob with chamfered cap
    """
    objs = []
    chin_z = -0.214
    face_y = -0.068

    # 1. Nameplate recessed bezel frame (bottom-left)
    bm_np = bmesh.new()
    m_frame = Matrix.Translation((-0.268, face_y - 0.003, chin_z)) @ Matrix.Diagonal((0.146, 0.008, 0.032, 1.0))
    bmesh.ops.create_cube(bm_np, size=1.0, matrix=m_frame)
    bmesh.ops.bevel(bm_np, geom=bm_np.edges[:], offset=0.0025, segments=2, affect='EDGES')
    bmesh.ops.recalc_face_normals(bm_np, faces=bm_np.faces)
    objs.append(create_mesh_obj("CRT_NameplateFrame", bm_np, mat=mat_dark, smooth=True))

    # Flat UV-mapped badge plate sitting cleanly on front of frame
    bm_plate = bmesh.new()
    uv_layer = bm_plate.loops.layers.uv.new("UVMap")
    pw, ph = 0.134, 0.024
    cx, cy, cz = -0.268, face_y - 0.0076, chin_z
    v0 = bm_plate.verts.new((cx - pw * 0.5, cy, cz - ph * 0.5))
    v1 = bm_plate.verts.new((cx + pw * 0.5, cy, cz - ph * 0.5))
    v2 = bm_plate.verts.new((cx + pw * 0.5, cy, cz + ph * 0.5))
    v3 = bm_plate.verts.new((cx - pw * 0.5, cy, cz + ph * 0.5))
    f = bm_plate.faces.new((v0, v1, v2, v3))
    uvs = [(0, 0), (1, 0), (1, 1), (0, 1)]
    for loop, uv in zip(f.loops, uvs):
        loop[uv_layer].uv = uv
    bmesh.ops.recalc_face_normals(bm_plate, faces=bm_plate.faces)
    objs.append(create_mesh_obj("CRT_NameplatePlate", bm_plate, mat=mat_badge, smooth=False))

    # 2. Power LED recessed collar + domed emerald jewel
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=20, radius=0.0085, depth=0.008,
        location=(0.258, face_y - 0.003, chin_z),
        rotation=(math.pi * 0.5, 0, 0),
    )
    led_collar = bpy.context.active_object
    led_collar.name = "CRT_PowerLedCollar"
    led_collar.data.materials.append(mat_dark)
    for p in led_collar.data.polygons:
        p.use_smooth = True
    objs.append(led_collar)

    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=16, ring_count=10, radius=0.0052,
        location=(0.258, face_y - 0.0065, chin_z),
    )
    led_jewel = bpy.context.active_object
    led_jewel.name = "CRT_PowerLed"
    led_jewel.scale = (1.0, 0.72, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    led_jewel.data.materials.append(mat_led)
    for p in led_jewel.data.polygons:
        p.use_smooth = True
    objs.append(led_jewel)

    # 3. Sculpted Knurled Rotary Brightness Knob (20 real fluted ridges + recessed socket + chamfer cap)
    kx, kz = 0.312, chin_z
    # Outer socket ring
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=28, radius=0.0225, depth=0.006,
        location=(kx, face_y - 0.002, kz),
        rotation=(math.pi * 0.5, 0, 0),
    )
    socket = bpy.context.active_object
    socket.name = "CRT_KnobSocket"
    socket.data.materials.append(mat_dark)
    for p in socket.data.polygons:
        p.use_smooth = True
    objs.append(socket)

    # Fluted knurled barrel (alternating radii around 40 vertices = 20 tactile grip flutes!)
    bm_knob = bmesh.new()
    flutes = 20
    n_verts = flutes * 2
    r_outer_back = 0.0185
    r_inner_back = 0.0172
    r_outer_front = 0.0165
    r_inner_front = 0.0153
    y_back = face_y - 0.003
    y_front = face_y - 0.024
    y_cap = face_y - 0.027

    ring_b = []
    ring_f = []
    ring_c = []
    for i in range(n_verts):
        ang = (i / n_verts) * math.pi * 2.0
        rb = r_outer_back if i % 2 == 0 else r_inner_back
        rf = r_outer_front if i % 2 == 0 else r_inner_front
        rc = 0.0128
        ring_b.append(bm_knob.verts.new((kx + math.cos(ang) * rb, y_back, kz + math.sin(ang) * rb)))
        ring_f.append(bm_knob.verts.new((kx + math.cos(ang) * rf, y_front, kz + math.sin(ang) * rf)))
        ring_c.append(bm_knob.verts.new((kx + math.cos(ang) * rc, y_cap, kz + math.sin(ang) * rc)))

    for i in range(n_verts):
        j = (i + 1) % n_verts
        bm_knob.faces.new((ring_b[i], ring_b[j], ring_f[j], ring_f[i]))
        bm_knob.faces.new((ring_f[i], ring_f[j], ring_c[j], ring_c[i]))
    bm_knob.faces.new(ring_c)
    bmesh.ops.recalc_face_normals(bm_knob, faces=bm_knob.faces)
    knob_obj = create_mesh_obj("CRT_BrightnessKnob", bm_knob, mat=mat_metal, smooth=True)
    add_weighted_normals(knob_obj)
    objs.append(knob_obj)

    return objs


def build_neck_and_keyboard_console(mat_shell, mat_dark, mat_vent, mat_led):
    """
    Sculpted DEC VT100 two-part integrated keyboard console base + monitor neck plinth,
    matching crt_archetype_mainframe_1798661367466.jpg:
    - Recessed heavy monitor support neck (casts real Cycles AO contact shadow on console top)
    - Wide two-part clamshell console base with crisp horizontal molded waist seam
    - Rounded vertical corners + smooth chamfered top & front wrist bevel
    - Sloped side cooling vent louvers on left & right shoulders
    - Deep recessed key-well cavity for our sculpted labeled keycaps
    """
    objs = []

    # 1. Monitor support plinth / swivel neck collar (connects monitor bottom Z=-0.252 to keyboard top Z=-0.278)
    neck_rings = [
        (-0.048, 0.724, 0.044, 0.014, -0.264),
        (0.245, 0.710, 0.044, 0.014, -0.264),
    ]
    neck_obj = build_lofted_ring_shell(
        "CRT_NeckPlinth", neck_rings, close_start=True, close_end=True, mat=mat_dark
    )
    add_weighted_normals(neck_obj)
    objs.append(neck_obj)

    # 2. Sculpted Two-Part Mainframe Keyboard Console Base
    # Built as a smooth lofted side profile (X from -0.485 to +0.485) with rounded front/back/top transitions
    kb_half_w = 0.480
    # Upper shell profile (Y, Z) — from rear (+0.280) to front wrist lip (-0.348)
    # Bottom of upper clamshell sits cleanly at Z = -0.340 (waist seam line!)
    upper_profile = [
        (0.276, -0.338),   # rear waist seam
        (0.282, -0.286),   # rear back wall
        (0.272, -0.274),   # rear top bevel
        (-0.018, -0.274),  # flat top deck under monitor
        (-0.036, -0.278),  # front keyboard shoulder break
        (-0.296, -0.324),  # angled keyboard deck surface (slope ~10 deg)
        (-0.338, -0.328),  # front wrist lip top
        (-0.348, -0.334),  # front nose bevel
        (-0.348, -0.342),  # front waist seam
    ]

    bm_kb = bmesh.new()
    # Loft profile along X with rounded beveled side shoulders!
    x_stations = [
        (-kb_half_w, 0.94, -0.008),
        (-kb_half_w + 0.009, 0.985, -0.002),
        (-kb_half_w + 0.022, 1.0, 0.0),
        (kb_half_w - 0.022, 1.0, 0.0),
        (kb_half_w - 0.009, 0.985, -0.002),
        (kb_half_w, 0.94, -0.008),
    ]
    # Midpoint of profile for gentle edge inset on outer side cheeks
    cy_mid = -0.035
    cz_mid = -0.308
    kb_rings = []
    for x, scale_yz, z_drop in x_stations:
        ring = []
        for py, pz in upper_profile:
            y_val = cy_mid + (py - cy_mid) * scale_yz
            z_val = cz_mid + (pz - cz_mid) * scale_yz + z_drop
            ring.append(bm_kb.verts.new((x, y_val, z_val)))
        kb_rings.append(ring)

    np = len(upper_profile)
    for si in range(len(kb_rings) - 1):
        r0 = kb_rings[si]
        r1 = kb_rings[si + 1]
        for i in range(np):
            j = (i + 1) % np
            bm_kb.faces.new((r0[i], r0[j], r1[j], r1[i]))
    bm_kb.faces.new(list(reversed(kb_rings[0])))
    bm_kb.faces.new(kb_rings[-1])
    bmesh.ops.recalc_face_normals(bm_kb, faces=bm_kb.faces)
    kb_upper = create_mesh_obj("KB_UpperShell", bm_kb, mat=mat_shell, smooth=True)
    add_weighted_normals(kb_upper)
    objs.append(kb_upper)

    # Lower clamshell pan beneath the crisp waist seam (recessed slightly inward like reference photo!)
    bm_low = bmesh.new()
    low_profile = [
        (0.268, -0.342),
        (-0.342, -0.342),
        (-0.336, -0.362),
        (-0.312, -0.376),
        (0.246, -0.376),
        (0.268, -0.360),
    ]
    low_stations = [
        (-kb_half_w + 0.008, 0.96),
        (-kb_half_w + 0.022, 1.0),
        (kb_half_w - 0.022, 1.0),
        (kb_half_w - 0.008, 0.96),
    ]
    low_rings = []
    for x, s in low_stations:
        ring = []
        for py, pz in low_profile:
            ring.append(bm_low.verts.new((x, cy_mid + (py - cy_mid) * s, -0.358 + (pz + 0.358) * s)))
        low_rings.append(ring)
    nl = len(low_profile)
    for si in range(len(low_rings) - 1):
        r0 = low_rings[si]
        r1 = low_rings[si + 1]
        for i in range(nl):
            j = (i + 1) % nl
            bm_low.faces.new((r0[i], r0[j], r1[j], r1[i]))
    bm_low.faces.new(list(reversed(low_rings[0])))
    bm_low.faces.new(low_rings[-1])
    bmesh.ops.recalc_face_normals(bm_low, faces=bm_low.faces)
    kb_lower = create_mesh_obj("KB_LowerBase", bm_low, mat=mat_dark, smooth=True)
    add_weighted_normals(kb_lower)
    objs.append(kb_lower)

    # 3. Recessed dark switch-well tray + molded perimeter rim flush on the angled keyboard deck
    # Note: Deck goes from (y=-0.036, z=-0.278) forward-down to (y=-0.296, z=-0.324).
    # Rotating +slope_angle around +X sends -Y toward -Z (matching the forward downward slope!).
    slope_angle = math.atan2(0.324 - 0.278, 0.296 - 0.036)  # ~10.03 deg
    well_y = -0.172
    # Exact deck Z at well_y:
    deck_t = (-well_y - 0.036) / (0.296 - 0.036)
    well_z = -0.278 - deck_t * (0.324 - 0.278)  # ~ -0.3020

    # Dark switch-plate sitting flush with the sloped keyboard deck
    bm_well = bmesh.new()
    m_plate = (
        Matrix.Translation((-0.012, well_y, well_z + 0.0015))
        @ Matrix.Rotation(slope_angle, 4, 'X')
        @ Matrix.Diagonal((0.808, 0.206, 0.006, 1.0))
    )
    bmesh.ops.create_cube(bm_well, size=1.0, matrix=m_plate)
    bmesh.ops.recalc_face_normals(bm_well, faces=bm_well.faces)
    objs.append(create_mesh_obj("KB_SwitchPlate", bm_well, mat=mat_vent, smooth=False))

    # Crisp molded bezel lip strips framing the recessed keyboard well + divider before numpad
    bm_trim = bmesh.new()
    rot_m = Matrix.Rotation(slope_angle, 4, 'X')
    base_m = Matrix.Translation((-0.012, well_y, well_z + 0.004)) @ rot_m
    trim_bars = [
        # (local_x, local_y, local_z, sx, sy, sz)
        (0.0, 0.106, 0.002, 0.824, 0.012, 0.008),    # top rim
        (0.0, -0.106, 0.002, 0.824, 0.012, 0.008),   # front wrist rim
        (-0.408, 0.0, 0.002, 0.012, 0.220, 0.008),   # left rim
        (0.408, 0.0, 0.002, 0.012, 0.220, 0.008),    # right rim
        (0.180, 0.0, 0.002, 0.022, 0.206, 0.008),    # divider between main block and numpad
    ]
    for lx, ly, lz, sx, sy, sz in trim_bars:
        m_bar = base_m @ Matrix.Translation((lx, ly, lz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
        bmesh.ops.create_cube(bm_trim, size=1.0, matrix=m_bar)
    bmesh.ops.bevel(bm_trim, geom=bm_trim.edges[:], offset=0.0018, segments=2, affect='EDGES')
    bmesh.ops.recalc_face_normals(bm_trim, faces=bm_trim.faces)
    trim_obj = create_mesh_obj("KB_WellTrim", bm_trim, mat=mat_shell, smooth=True)
    add_weighted_normals(trim_obj)
    objs.append(trim_obj)

    # 4. Side shoulder vent louvers on keyboard console left & right flanks (matches reference photo!)
    bm_kb_vents = bmesh.new()
    for side in (-1.0, 1.0):
        # Upper sloped shoulder grooves (7 crisp slots hugging the sloped shoulder)
        for i in range(7):
            y_v = -0.044 - i * 0.014
            t_v = (-y_v - 0.036) / (0.296 - 0.036)
            z_v = -0.278 - t_v * (0.324 - 0.278)
            m_v = (
                Matrix.Translation((side * 0.448, y_v, z_v + 0.001))
                @ Matrix.Rotation(slope_angle, 4, 'X')
                @ Matrix.Diagonal((0.032, 0.005, 0.007, 1.0))
            )
            bmesh.ops.create_cube(bm_kb_vents, size=1.0, matrix=m_v)
        # Lower flank vent slots
        for i in range(6):
            y_v = -0.055 - i * 0.016
            m_s = Matrix.Translation((side * 0.474, y_v, -0.324)) @ Matrix.Diagonal((0.008, 0.005, 0.022, 1.0))
            bmesh.ops.create_cube(bm_kb_vents, size=1.0, matrix=m_s)
    bmesh.ops.recalc_face_normals(bm_kb_vents, faces=bm_kb_vents.faces)
    objs.append(create_mesh_obj("KB_SideVents", bm_kb_vents, mat=mat_vent, smooth=False))

    # 5. Tiny subtle green status indicator on top-left keyboard bezel (matches photo!)
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=14, radius=0.0052, depth=0.004,
        location=(-0.402, -0.056, -0.281),
        rotation=(slope_angle, 0, 0),
    )
    kb_led = bpy.context.active_object
    kb_led.name = "KB_StatusLed"
    kb_led.data.materials.append(mat_led)
    objs.append(kb_led)

    return objs


def build_sculpted_keycap_asset(mat_key):
    """
    Exports a single standalone unit-sized sculpted mechanical keycap mesh ('UnitKeycap')
    with authentic tapered skirt, beveled shoulder, and concave spherical-cylindrical
    finger scoop on top + clean 0..1 top-face UVs for crisp legend atlas mapping!
    """
    bm = bmesh.new()
    # Unit keycap: bottom 1.0 x 1.0 at Z=0, top 0.78 x 0.78 at Z=1.0 (scaled per key in Three.js)
    grid_n = 4
    skirt_h = 0.78
    top_w = 0.78
    top_d = 0.78
    dish_depth = 0.14

    # Create top dished grid (5x5 vertices)
    top_grid = []
    for iy in range(grid_n + 1):
        row = []
        v_coord = iy / grid_n  # 0..1 (front to back)
        y = (v_coord - 0.5) * top_d
        for ix in range(grid_n + 1):
            u_coord = ix / grid_n  # 0..1 (left to right)
            x = (u_coord - 0.5) * top_w
            # Smooth concave finger dish centered slightly back-center
            nx = (u_coord - 0.5) * 2.0
            ny = (v_coord - 0.5) * 2.0
            r2 = min(1.0, nx * nx * 0.85 + ny * ny * 0.75)
            z = 1.0 - dish_depth * (1.0 - r2)
            row.append(bm.verts.new((x, y, z)))
        top_grid.append(row)

    # Top faces with clean 0..1 UVs
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for iy in range(grid_n):
        for ix in range(grid_n):
            v00 = top_grid[iy][ix]
            v10 = top_grid[iy][ix + 1]
            v11 = top_grid[iy + 1][ix + 1]
            v01 = top_grid[iy + 1][ix]
            f = bm.faces.new((v00, v10, v11, v01))
            # Flip V so text reads right-side up when viewing from front (-Y)
            u0, u1 = ix / grid_n, (ix + 1) / grid_n
            v0, v1 = 1.0 - iy / grid_n, 1.0 - (iy + 1) / grid_n
            for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                loop[uv_layer].uv = uv

    # Extract perimeter ring of top grid in CCW order
    top_ring = []
    for ix in range(grid_n):
        top_ring.append(top_grid[0][ix])
    for iy in range(grid_n):
        top_ring.append(top_grid[iy][grid_n])
    for ix in range(grid_n, 0, -1):
        top_ring.append(top_grid[grid_n][ix])
    for iy in range(grid_n, 0, -1):
        top_ring.append(top_grid[iy][0])

    # Mid shoulder ring (smooth rounded rim around top dish)
    mid_ring = []
    bot_ring = []
    for v in top_ring:
        mid_ring.append(bm.verts.new((v.co.x * 1.09, v.co.y * 1.09, skirt_h)))
        bot_ring.append(bm.verts.new((v.co.x * (1.0 / top_w), v.co.y * (1.0 / top_d), 0.0)))

    n = len(top_ring)
    for i in range(n):
        j = (i + 1) % n
        # Shoulder bevel quad
        f1 = bm.faces.new((mid_ring[i], mid_ring[j], top_ring[j], top_ring[i]))
        for loop in f1.loops:
            loop[uv_layer].uv = (0.02, 0.02)  # skirt uses neutral unprinted margin corner
        # Tapered key skirt quad
        f2 = bm.faces.new((bot_ring[i], bot_ring[j], mid_ring[j], mid_ring[i]))
        for loop in f2.loops:
            loop[uv_layer].uv = (0.02, 0.02)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = create_mesh_obj("UnitKeycap", bm, mat=mat_key, smooth=True)
    # Hide far below origin or export separately — we'll export it as its own clean node & hide in Three.js!
    obj.location = (0.0, 0.0, -5.0)
    return obj


def bake_chassis_ao_and_textures(chassis_objs):
    """
    UV-unwraps all joined chassis meshes onto one clean 1024x1024 atlas and
    uses Blender Cycles CPU raytracing to bake genuine soft Ambient Occlusion
    contact shadows (crevices, vents, deep CRT hood, under-monitor keyboard shadow!).
    """
    # Select all chassis meshes (everything except UnitKeycap, PowerLed, NameplatePlate)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in chassis_objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = chassis_objs[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = "CRT_ChassisBody"

    # Smart UV Project cleanly for baking
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=0.015)
    bpy.ops.object.mode_set(mode='OBJECT')

    # Configure lightweight Cycles CPU AO bake (64 samples + gentle 3x3 smooth -> silky contact shadows)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 64
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.use_denoising = False
    scene.world = bpy.data.worlds.new("BakeWorld")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (1.0, 1.0, 1.0, 1.0)
        bg.inputs[1].default_value = 1.0

    # Create AO bake target image (1024x1024)
    ao_img = bpy.data.images.new("BakedAO", width=1024, height=1024, alpha=False)
    ao_img.colorspace_settings.name = 'Non-Color'

    # Attach an active Image Texture node pointing to BakedAO in every material slot on joined chassis
    temp_nodes = []
    for slot in joined.material_slots:
        mat = slot.material
        if not mat:
            continue
        mat.use_nodes = True
        nt = mat.node_tree
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.image = ao_img
        nt.nodes.active = tex_node
        temp_nodes.append((nt, tex_node))

    # Bake Ambient Occlusion!
    bpy.ops.object.select_all(action='DESELECT')
    joined.select_set(True)
    bpy.context.view_layer.objects.active = joined
    scene.cycles.bake_type = 'AO'
    scene.render.bake.margin = 10
    bpy.ops.object.bake(type='AO')

    # Fast 3x3 Gaussian smooth via numpy to eliminate any Cycles sample grain while preserving crisp AO creases
    import numpy as np
    arr = np.array(ao_img.pixels[:], dtype=np.float32).reshape(1024, 1024, 4)
    padded = np.pad(arr[:, :, :3], ((1, 1), (1, 1), (0, 0)), mode='edge')
    smooth_rgb = (
        padded[1:-1, 1:-1] * 4.0
        + (padded[:-2, 1:-1] + padded[2:, 1:-1] + padded[1:-1, :-2] + padded[1:-1, 2:]) * 2.0
        + (padded[:-2, :-2] + padded[:-2, 2:] + padded[2:, :-2] + padded[2:, 2:]) * 1.0
    ) / 16.0
    arr[:, :, :3] = smooth_rgb
    ao_img.pixels[:] = arr.ravel().tolist()

    ao_path = os.path.join(SCRATCH_DIR, "chassis_ao.png")
    ao_img.filepath_raw = ao_path
    ao_img.file_format = 'PNG'
    ao_img.save()

    # Remove temporary bake target nodes
    for nt, node in temp_nodes:
        nt.nodes.remove(node)

    # Wire the baked AO cleanly into each chassis material's glTF Occlusion / BaseColor
    # Note: In Blender glTF export, connecting AO to a glTF Settings node OR multiplying BaseColor
    # ensures 100% compatible crisp occlusion in Three.js MeshStandardMaterial!
    # We'll ALSO attach ao_img as the packed image on BaseColor multiply AND glTF Occlusion.
    ao_packed = bpy.data.images.load(ao_path)
    ao_packed.colorspace_settings.name = 'Non-Color'
    ao_packed.pack()

    for slot in joined.material_slots:
        mat = slot.material
        if not mat or not mat.use_nodes:
            continue
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if not bsdf:
            continue
        base_col = tuple(bsdf.inputs['Base Color'].default_value)

        tex_ao = nt.nodes.new("ShaderNodeTexImage")
        tex_ao.image = ao_packed

        # Boost contrast slightly on AO so deep crevices pop realistically without crushing midtones
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.08
        ramp.color_ramp.elements[0].color = (0.14, 0.14, 0.14, 1.0)
        ramp.color_ramp.elements[1].position = 0.96
        ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)

        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 0.92
        mix.inputs[6].default_value = base_col

        nt.links.new(tex_ao.outputs['Color'], ramp.inputs['Fac'])
        nt.links.new(ramp.outputs['Color'], mix.inputs[7])
        nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])

    return joined


def make_pbr_mat(name, rgba, roughness, metallic=0.06):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def main():
    clear_scene()

    # Materials matched closely to crt_archetype_mainframe_1798661367466.jpg
    # (charcoal-graphite injection molded ABS plastic — will also receive runtime PBR normal/roughness maps in Three.js!)
    mat_shell = make_pbr_mat("Mat_ChassisShell", (0.115, 0.128, 0.120, 1.0), roughness=0.54, metallic=0.06)
    mat_dark = make_pbr_mat("Mat_ChassisDark", (0.062, 0.070, 0.065, 1.0), roughness=0.62, metallic=0.08)
    mat_inner = make_pbr_mat("Mat_InnerBezel", (0.075, 0.095, 0.082, 1.0), roughness=0.40, metallic=0.10)
    mat_vent = make_pbr_mat("Mat_VentBlack", (0.015, 0.018, 0.016, 1.0), roughness=0.88, metallic=0.02)
    mat_metal = make_pbr_mat("Mat_KnobMetal", (0.145, 0.155, 0.150, 1.0), roughness=0.38, metallic=0.38)
    mat_badge = make_pbr_mat("Mat_Nameplate", (0.08, 0.09, 0.085, 1.0), roughness=0.52, metallic=0.15)
    mat_key = make_pbr_mat("Mat_KeycapUnit", (0.20, 0.21, 0.20, 1.0), roughness=0.48, metallic=0.04)

    mat_led = bpy.data.materials.new("Mat_PowerLed")
    mat_led.use_nodes = True
    bsdf_led = mat_led.node_tree.nodes.get("Principled BSDF")
    bsdf_led.inputs["Base Color"].default_value = (0.35, 1.0, 0.58, 1.0)
    bsdf_led.inputs["Roughness"].default_value = 0.18
    if "Emission Color" in bsdf_led.inputs:
        bsdf_led.inputs["Emission Color"].default_value = (0.30, 0.95, 0.52, 1.0)
        bsdf_led.inputs["Emission Strength"].default_value = 2.8

    # Build all sculpted hardware assemblies
    bezel_objs = build_front_bezel_and_shroud(mat_shell, mat_inner, mat_vent)
    rear_objs = build_rear_crt_cowling(mat_shell, mat_dark, mat_vent)
    chin_objs = build_chin_hardware(mat_dark, mat_metal, mat_led, mat_badge)
    kb_objs = build_neck_and_keyboard_console(mat_shell, mat_dark, mat_vent, mat_led)
    keycap_obj = build_sculpted_keycap_asset(mat_key)

    # Separate non-baked dynamic/textured meshes (LEDs, NameplatePlate, UnitKeycap) from baked chassis body
    keep_separate = {"CRT_PowerLed", "KB_StatusLed", "CRT_NameplatePlate", "UnitKeycap"}
    all_built = bezel_objs + rear_objs + chin_objs + kb_objs
    chassis_to_bake = [o for o in all_built if o.name not in keep_separate]

    print(f"Baking Cycles AO across {len(chassis_to_bake)} chassis parts...")
    joined_chassis = bake_chassis_ao_and_textures(chassis_to_bake)

    # Report triangle count
    total_tris = 0
    for o in bpy.data.objects:
        if o.type == 'MESH':
            o.data.calc_loop_triangles()
            total_tris += len(o.data.loop_triangles)
            print(f"  Mesh {o.name}: {len(o.data.loop_triangles)} tris")
    print(f"Total GLB triangles: {total_tris}")

    # Export clean binary GLB to public/models/zeroday-crt.glb
    glb_path = os.path.join(OUT_DIR, "zeroday-crt.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_materials='EXPORT',
        export_image_format='JPEG',
        export_jpeg_quality=86,
        export_normals=True,
        export_texcoords=True,
    )
    size_kb = os.path.getsize(glb_path) / 1024.0
    print(f"Exported {glb_path} ({size_kb:.1f} KB)")

    if "--preview" in sys.argv:
        # Render quick 3/4 studio check image to inspect silhouette, bevels, vents, and AO
        scene = bpy.context.scene
        cam_data = bpy.data.cameras.new("PreviewCam")
        cam_data.lens = 50
        cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
        bpy.context.collection.objects.link(cam_obj)
        cam_obj.location = (-0.65, -1.65, 0.28)
        direction = Vector((0.0, 0.0, -0.02)) - cam_obj.location
        cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        scene.camera = cam_obj

        # Studio dark background + rim lights
        bg = scene.world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs[0].default_value = (0.008, 0.014, 0.010, 1.0)
            bg.inputs[1].default_value = 0.6

        for lname, ltype, energy, loc, col, size in [
            ("Key", 'AREA', 85, (-1.1, -1.2, 1.4), (0.95, 0.98, 0.96), 0.9),
            ("RimL", 'AREA', 65, (-1.3, 0.8, 0.9), (0.82, 0.96, 0.88), 0.8),
            ("RimR", 'AREA', 55, (1.4, 0.3, 0.6), (0.85, 0.95, 0.88), 0.7),
            ("ScreenGlow", 'POINT', 18, (0.0, -0.14, 0.11), (0.15, 0.95, 0.42), 0.18),
        ]:
            ld = bpy.data.lights.new(lname, type=ltype)
            ld.energy = energy
            ld.color = col
            if ltype == 'AREA':
                ld.size = size
            elif ltype == 'POINT':
                ld.shadow_soft_size = size
            lo = bpy.data.objects.new(lname, ld)
            bpy.context.collection.objects.link(lo)
            lo.location = loc
            if ltype == 'AREA':
                d = Vector((0.0, 0.0, 0.0)) - lo.location
                lo.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

        scene.render.resolution_x = 960
        scene.render.resolution_y = 720
        scene.cycles.samples = 24
        scene.render.filepath = os.path.join(SCRATCH_DIR, "preview_34.png")
        bpy.ops.render.render(write_still=True)
        print("Saved preview:", scene.render.filepath)


if __name__ == "__main__":
    main()
