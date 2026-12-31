"""
Headless Blender 4.0 script to model, UV-unwrap, Cycles-bake Ambient Occlusion,
and export the razor-sharp CAD-precision 1980s Zero Day CRT Mainframe Terminal (.glb).

Design strategy (v3 hard-surface upgrade):
- Front-heavy precision detail: multi-step chamfered VT100/IBM 3278 monitor bezel,
  recessed molding groove, deep concave inner CRT tunnel with matte rubber gasket,
  brushed anodized nameplate frame, recessed 3.5" security/data cartridge slot,
  horizontal acoustic slits, machined 24-flute knurled brightness knob with indicator
  notch, emerald power LED jewel collar, side ventilation louvers, and a sculpted
  rounded-bevel mechanical keyboard console.
- Ultra-low-poly rear shell: minimal 3-station chamfered prism cap (~56 triangles)
  providing crisp side-profile depth on ±16 deg yaw with zero wasted back-panel topology.
- Zero plasticine waviness: explicit edge sharpness + WeightedNormal preserves
  dead-flat architectural faces and knife-sharp bevel highlights in glTF export.

Coordinate convention:
- 1.0 m in Blender = 1000 Three.js CSS px.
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


def mark_sharp_edges(bm, angle_deg=34.0):
    """Marks creases sharper than angle_deg so flat faces stay dead flat in glTF."""
    thresh = math.radians(angle_deg)
    for e in bm.edges:
        if len(e.link_faces) == 2:
            ang = e.calc_face_angle(0.0)
            e.smooth = ang < thresh
        else:
            e.smooth = False


def create_mesh_obj(name, bm, mat=None, smooth=True, sharp_angle=34.0):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    if smooth:
        mark_sharp_edges(bm, sharp_angle)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    for poly in mesh.polygons:
        poly.use_smooth = smooth
    if mat is not None:
        obj.data.materials.append(mat)
    if smooth:
        if hasattr(mesh, "use_auto_smooth"):
            mesh.use_auto_smooth = True
            mesh.auto_smooth_angle = math.radians(sharp_angle)
        mod = obj.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
        mod.keep_sharp = True
    return obj


def build_lofted_ring_shell(
    name, rings, segs_per_corner=6, close_start=False, close_end=False, mat=None, sharp_angle=34.0
):
    """Lofts a sequence of rounded-rectangle stations along Y: (y, w, h, r, cz)."""
    bm = bmesh.new()
    vert_rings = []
    for y, w, h, r, cz in rings:
        pts = rounded_rect_points(w, h, r, segs_per_corner=segs_per_corner)
        vert_rings.append([bm.verts.new((x, y, z + cz)) for (x, z) in pts])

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
    return create_mesh_obj(name, bm, mat=mat, smooth=True, sharp_angle=sharp_angle)


def build_front_bezel_and_shroud(mat_shell, mat_inner, mat_gasket, mat_vent):
    """
    Precision-machined VT100 / IBM 3278 front monitor bezel (hero detail):
    - Tight knife-edge outer bevels catching crisp rim highlights
    - Dead-flat brushed faceplate surrounding a recessed perimeter reveal groove
    - Sculpted stepped CRT hood frame jutting forward to Y=-0.074
    - Deep concave 6-station inner tunnel catching emerald phosphor bounce
    - Matte dark rubber CRT tube gasket sealing the 0.674 x 0.504 aperture cleanly
    """
    segs = 7
    bezel_rings = [
        # Outer body rim from parting seam (Y=0.016) to front outer bevel
        (0.016, 0.858, 0.706, 0.032, 0.082),
        (-0.048, 0.858, 0.706, 0.032, 0.082),
        (-0.060, 0.850, 0.698, 0.030, 0.082),
        (-0.068, 0.836, 0.684, 0.028, 0.082),
        # Dead-flat front faceplate frame leading toward recessed screen reveal
        (-0.068, 0.774, 0.598, 0.032, 0.106),
        # Crisp recessed shadow groove (step inward 3.5mm)
        (-0.0645, 0.768, 0.592, 0.032, 0.106),
        (-0.0645, 0.760, 0.584, 0.032, 0.108),
        # Raised crisp sculpted CRT hood lip jutting subtly forward
        (-0.074, 0.752, 0.576, 0.032, 0.108),
        (-0.074, 0.740, 0.564, 0.032, 0.108),
        # Crisp chamfer into concave phosphor-catching CRT funnel
        (-0.066, 0.728, 0.552, 0.032, 0.108),
        (-0.048, 0.712, 0.538, 0.031, 0.108),
        (-0.028, 0.696, 0.524, 0.030, 0.108),
        (-0.010, 0.682, 0.512, 0.029, 0.108),
        # Inner rubber gasket collar meeting screen aperture (0.674 x 0.504)
        (-0.002, 0.675, 0.505, 0.028, 0.108),
        (0.004, 0.674, 0.504, 0.028, 0.108),
        (0.020, 0.674, 0.504, 0.028, 0.108),
    ]

    bm = bmesh.new()
    vert_rings = []
    for y, w, h, r, cz in bezel_rings:
        pts = rounded_rect_points(w, h, r, segs_per_corner=segs)
        vert_rings.append([bm.verts.new((x, y, z + cz)) for (x, z) in pts])

    n = len(vert_rings[0])
    inner_start = 9   # concave CRT tunnel material
    gasket_start = 13 # matte dark rubber gasket hugging the glass edge

    for ri in range(len(vert_rings) - 1):
        r0 = vert_rings[ri]
        r1 = vert_rings[ri + 1]
        if ri >= gasket_start:
            mat_idx = 2
        elif ri >= inner_start:
            mat_idx = 1
        else:
            mat_idx = 0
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
    bezel_obj = create_mesh_obj("CRT_FrontBezel", bm, smooth=True, sharp_angle=32.0)
    bezel_obj.data.materials.append(mat_shell)
    bezel_obj.data.materials.append(mat_inner)
    bezel_obj.data.materials.append(mat_gasket)

    # Dark crisp recessed parting seam ring separating front bezel from rear shell
    seam_rings = [
        (0.014, 0.846, 0.694, 0.030, 0.082),
        (0.025, 0.846, 0.694, 0.030, 0.082),
    ]
    seam_obj = build_lofted_ring_shell(
        "CRT_PartingSeam", seam_rings, segs_per_corner=5, mat=mat_vent, sharp_angle=32.0
    )

    # Subtle outer molded top-brow accent groove trim strip along upper hood forehead
    bm_brow = bmesh.new()
    m_brow = Matrix.Translation((0.0, -0.0685, 0.402)) @ Matrix.Diagonal((0.764, 0.004, 0.005, 1.0))
    bmesh.ops.create_cube(bm_brow, size=1.0, matrix=m_brow)
    bmesh.ops.recalc_face_normals(bm_brow, faces=bm_brow.faces)
    brow_obj = create_mesh_obj("CRT_BrowLine", bm_brow, mat=mat_vent, smooth=False)

    return [bezel_obj, seam_obj, brow_obj]


def build_rear_crt_cowling_lowpoly(mat_shell, mat_dark, mat_vent):
    """
    Ultra-low-poly rear CRT housing honoring user optimization request:
    - Front flank band (Y=0.022..0.165): crisp chamfered profile mating cleanly to
      the front parting seam and carrying visible left/right cooling louver fins.
    - Ultra-lean rear cap (Y=0.165..0.420): minimal 2-step tapered chamfered octagonal
      prism (~56 triangles total!) — zero unseen rear vents, ports, or high-poly back.
    """
    objs = []

    # 1. Front-visible side flank collar (mated cleanly behind parting seam)
    flank_rings = [
        (0.022, 0.854, 0.702, 0.031, 0.082),
        (0.030, 0.858, 0.706, 0.032, 0.082),
        (0.155, 0.844, 0.692, 0.030, 0.078),
    ]
    flank_obj = build_lofted_ring_shell(
        "CRT_SideFlanks",
        flank_rings,
        segs_per_corner=3,
        close_start=True,
        close_end=True,
        mat=mat_shell,
        sharp_angle=34.0,
    )
    objs.append(flank_obj)

    # 2. ULTRA-LOW-POLY tapered rear cover (segs_per_corner=1 -> just 8 vertices per ring!)
    # 3 stations total: seam collar -> angled shoulder taper -> flat closed rear cap
    rear_rings = [
        (0.152, 0.838, 0.686, 0.042, 0.076),
        (0.245, 0.736, 0.564, 0.044, 0.056),
        (0.410, 0.540, 0.398, 0.038, 0.052),
    ]
    rear_cap = build_lofted_ring_shell(
        "CRT_RearShellLowPoly",
        rear_rings,
        segs_per_corner=1,
        close_start=False,
        close_end=True,
        mat=mat_shell,
        sharp_angle=25.0,
    )
    objs.append(rear_cap)

    # 3. Crisp side ventilation louver banks on left (-X) and right (+X) flanks (visible on ±16 deg yaw)
    bm_vents = bmesh.new()
    bm_fins = bmesh.new()
    bm_frames = bmesh.new()

    for side in (-1.0, 1.0):
        x_wall = side * 0.4255
        # Dark recessed vent cavity pocket
        m_pocket = (
            Matrix.Translation((x_wall, 0.094, -0.090))
            @ Matrix.Diagonal((0.006, 0.112, 0.148, 1.0))
        )
        bmesh.ops.create_cube(bm_vents, size=1.0, matrix=m_pocket)

        # Thin molded surround rails framing top & bottom of side vent bay
        for z_rail in (-0.167, -0.013):
            m_rail = (
                Matrix.Translation((x_wall + side * 0.0018, 0.094, z_rail))
                @ Matrix.Diagonal((0.004, 0.118, 0.008, 1.0))
            )
            bmesh.ops.create_cube(bm_frames, size=1.0, matrix=m_rail)

        # 8 crisp angled horizontal louver slats
        for i in range(8):
            z_slat = -0.146 + i * 0.016
            m_slat = (
                Matrix.Translation((x_wall + side * 0.0022, 0.094, z_slat))
                @ Matrix.Diagonal((0.0045, 0.108, 0.0055, 1.0))
            )
            bmesh.ops.create_cube(bm_fins, size=1.0, matrix=m_slat)

        # Subtle upper flank accent groove bar aligned with monitor mid-line
        m_upper_slot = (
            Matrix.Translation((x_wall + side * 0.0005, 0.094, 0.190))
            @ Matrix.Diagonal((0.004, 0.106, 0.012, 1.0))
        )
        bmesh.ops.create_cube(bm_vents, size=1.0, matrix=m_upper_slot)

    bmesh.ops.recalc_face_normals(bm_vents, faces=bm_vents.faces)
    bmesh.ops.recalc_face_normals(bm_fins, faces=bm_fins.faces)
    bmesh.ops.recalc_face_normals(bm_frames, faces=bm_frames.faces)

    objs.append(create_mesh_obj("CRT_VentRecesses", bm_vents, mat=mat_vent, smooth=False))
    objs.append(create_mesh_obj("CRT_VentFins", bm_fins, mat=mat_dark, smooth=False))
    objs.append(create_mesh_obj("CRT_VentFrames", bm_frames, mat=mat_dark, smooth=False))

    return objs


def build_chin_hardware(mat_dark, mat_metal, mat_led, mat_badge, mat_vent, mat_indicator):
    """
    Balanced, restrained industrial lower-chin hardware (centered Z = -0.218, face Y = -0.068):
    - Lower-left outer: crisp chamfered dark frame + brushed anodized 'ZERO DAY // OPS-84' badge
    - Lower-left inner: subtle recessed 3.5" smartcard/floppy bay slit + eject latch tab
    - Lower-right inner: 4 thin stacked horizontal speaker/acoustic slits
    - Lower-right outer: machined LED collar + glowing emerald power jewel
      and precision 24-flute knurled metallic brightness knob with subtle indicator tick
    """
    objs = []
    chin_z = -0.218
    face_y = -0.068

    # 1. Brushed anodized nameplate frame (lower-left outer)
    bm_np = bmesh.new()
    m_frame = (
        Matrix.Translation((-0.296, face_y - 0.0028, chin_z))
        @ Matrix.Diagonal((0.156, 0.007, 0.036, 1.0))
    )
    bmesh.ops.create_cube(bm_np, size=1.0, matrix=m_frame)
    bmesh.ops.bevel(bm_np, geom=bm_np.edges[:], offset=0.0022, segments=2, affect='EDGES')
    bmesh.ops.recalc_face_normals(bm_np, faces=bm_np.faces)
    objs.append(create_mesh_obj("CRT_NameplateFrame", bm_np, mat=mat_dark, smooth=True, sharp_angle=35.0))

    bm_plate = bmesh.new()
    uv_layer = bm_plate.loops.layers.uv.new("UVMap")
    pw, ph = 0.144, 0.027
    cx, cy, cz = -0.296, face_y - 0.0068, chin_z
    v0 = bm_plate.verts.new((cx - pw * 0.5, cy, cz - ph * 0.5))
    v1 = bm_plate.verts.new((cx + pw * 0.5, cy, cz - ph * 0.5))
    v2 = bm_plate.verts.new((cx + pw * 0.5, cy, cz + ph * 0.5))
    v3 = bm_plate.verts.new((cx - pw * 0.5, cy, cz + ph * 0.5))
    f = bm_plate.faces.new((v0, v1, v2, v3))
    for loop, uv in zip(f.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        loop[uv_layer].uv = uv
    bmesh.ops.recalc_face_normals(bm_plate, faces=bm_plate.faces)
    objs.append(create_mesh_obj("CRT_NameplatePlate", bm_plate, mat=mat_badge, smooth=False))

    # 2. Subtle recessed 3.5" floppy / data-cartridge slot (lower-left inner)
    bay_x = -0.118
    bm_bay = bmesh.new()
    m_bay = (
        Matrix.Translation((bay_x, face_y - 0.0018, chin_z))
        @ Matrix.Diagonal((0.146, 0.0055, 0.030, 1.0))
    )
    bmesh.ops.create_cube(bm_bay, size=1.0, matrix=m_bay)
    bmesh.ops.bevel(bm_bay, geom=bm_bay.edges[:], offset=0.0018, segments=1, affect='EDGES')
    bmesh.ops.recalc_face_normals(bm_bay, faces=bm_bay.faces)
    objs.append(create_mesh_obj("CRT_DriveBayFrame", bm_bay, mat=mat_dark, smooth=False))

    bm_slot = bmesh.new()
    # Razor-thin horizontal cartridge opening
    m_slit = (
        Matrix.Translation((bay_x, face_y - 0.0046, chin_z + 0.0025))
        @ Matrix.Diagonal((0.124, 0.003, 0.0068, 1.0))
    )
    bmesh.ops.create_cube(bm_slot, size=1.0, matrix=m_slit)
    # Tiny central finger-notch cutout
    m_notch = (
        Matrix.Translation((bay_x, face_y - 0.0046, chin_z - 0.002))
        @ Matrix.Diagonal((0.028, 0.003, 0.0085, 1.0))
    )
    bmesh.ops.create_cube(bm_slot, size=1.0, matrix=m_notch)
    bmesh.ops.recalc_face_normals(bm_slot, faces=bm_slot.faces)
    objs.append(create_mesh_obj("CRT_DriveSlot", bm_slot, mat=mat_vent, smooth=False))

    # Crisp small dark-metallic eject latch tab beneath right corner of slot
    bm_eject = bmesh.new()
    m_eject = (
        Matrix.Translation((bay_x + 0.048, face_y - 0.0052, chin_z - 0.0085))
        @ Matrix.Diagonal((0.017, 0.0038, 0.006, 1.0))
    )
    bmesh.ops.create_cube(bm_eject, size=1.0, matrix=m_eject)
    bmesh.ops.recalc_face_normals(bm_eject, faces=bm_eject.faces)
    objs.append(create_mesh_obj("CRT_DriveEject", bm_eject, mat=mat_metal, smooth=False))

    # 3. Horizontal acoustic / speaker micro-slits (lower-right inner)
    bm_spk = bmesh.new()
    for i in range(4):
        z_s = chin_z - 0.011 + i * 0.0073
        m_s = (
            Matrix.Translation((0.168, face_y - 0.0007, z_s))
            @ Matrix.Diagonal((0.082, 0.0022, 0.0034, 1.0))
        )
        bmesh.ops.create_cube(bm_spk, size=1.0, matrix=m_s)
    bmesh.ops.recalc_face_normals(bm_spk, faces=bm_spk.faces)
    objs.append(create_mesh_obj("CRT_SpeakerSlits", bm_spk, mat=mat_vent, smooth=False))

    # 4. Machined LED bezel collar + domed emerald power jewel
    led_x = 0.268
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=24, radius=0.0102, depth=0.007,
        location=(led_x, face_y - 0.0028, chin_z),
        rotation=(math.pi * 0.5, 0, 0),
    )
    led_collar = bpy.context.active_object
    led_collar.name = "CRT_PowerLedCollar"
    led_collar.data.materials.append(mat_metal)
    for p in led_collar.data.polygons:
        p.use_smooth = True
    objs.append(led_collar)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=20, radius=0.0072, depth=0.0075,
        location=(led_x, face_y - 0.0035, chin_z),
        rotation=(math.pi * 0.5, 0, 0),
    )
    led_well = bpy.context.active_object
    led_well.name = "CRT_PowerLedWell"
    led_well.data.materials.append(mat_vent)
    objs.append(led_well)

    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=16, ring_count=10, radius=0.0056,
        location=(led_x, face_y - 0.0068, chin_z),
    )
    led_jewel = bpy.context.active_object
    led_jewel.name = "CRT_PowerLed"
    led_jewel.scale = (1.0, 0.72, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    led_jewel.data.materials.append(mat_led)
    for p in led_jewel.data.polygons:
        p.use_smooth = True
    objs.append(led_jewel)

    # 5. Precision 24-flute knurled rotary brightness knob + recessed dark collar + indicator notch
    kx, kz = 0.328, chin_z
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=32, radius=0.025, depth=0.0065,
        location=(kx, face_y - 0.0022, kz),
        rotation=(math.pi * 0.5, 0, 0),
    )
    socket = bpy.context.active_object
    socket.name = "CRT_KnobSocket"
    socket.data.materials.append(mat_dark)
    for p in socket.data.polygons:
        p.use_smooth = True
    objs.append(socket)

    bm_knob = bmesh.new()
    flutes = 24
    n_verts = flutes * 2
    r_outer_back = 0.0196
    r_inner_back = 0.0182
    r_outer_front = 0.0176
    r_inner_front = 0.0163
    y_back = face_y - 0.003
    y_front = face_y - 0.024
    y_cap = face_y - 0.0275

    ring_b, ring_f, ring_c = [], [], []
    for i in range(n_verts):
        ang = (i / n_verts) * math.pi * 2.0
        rb = r_outer_back if i % 2 == 0 else r_inner_back
        rf = r_outer_front if i % 2 == 0 else r_inner_front
        rc = 0.0138
        ring_b.append(bm_knob.verts.new((kx + math.cos(ang) * rb, y_back, kz + math.sin(ang) * rb)))
        ring_f.append(bm_knob.verts.new((kx + math.cos(ang) * rf, y_front, kz + math.sin(ang) * rf)))
        ring_c.append(bm_knob.verts.new((kx + math.cos(ang) * rc, y_cap, kz + math.sin(ang) * rc)))

    for i in range(n_verts):
        j = (i + 1) % n_verts
        bm_knob.faces.new((ring_b[i], ring_b[j], ring_f[j], ring_f[i]))
        bm_knob.faces.new((ring_f[i], ring_f[j], ring_c[j], ring_c[i]))
    bm_knob.faces.new(ring_c)
    bmesh.ops.recalc_face_normals(bm_knob, faces=bm_knob.faces)
    knob_obj = create_mesh_obj("CRT_BrightnessKnob", bm_knob, mat=mat_metal, smooth=True, sharp_angle=28.0)
    objs.append(knob_obj)

    # Crisp indicator tick inlaid on front cap of knob (angled ~50 deg up-right)
    tick_ang = math.radians(50)
    bm_tick = bmesh.new()
    m_tick = (
        Matrix.Translation((
            kx + math.cos(tick_ang) * 0.0072,
            y_cap - 0.0007,
            kz + math.sin(tick_ang) * 0.0072,
        ))
        @ Matrix.Rotation(-tick_ang, 4, 'Y')
        @ Matrix.Diagonal((0.0082, 0.0014, 0.0022, 1.0))
    )
    bmesh.ops.create_cube(bm_tick, size=1.0, matrix=m_tick)
    bmesh.ops.recalc_face_normals(bm_tick, faces=bm_tick.faces)
    objs.append(create_mesh_obj("CRT_KnobTick", bm_tick, mat=mat_indicator, smooth=False))

    return objs


def build_neck_and_keyboard_console(mat_shell, mat_dark, mat_vent, mat_led, mat_metal):
    """
    Razor-sharp two-part DEC VT100 / IBM 3278 angled mechanical keyboard console base:
    - Solid monitor plinth neck sealing monitor bottom (-0.271) cleanly onto console (-0.274)
    - Wide crisp chamfered clamshell upper shell + recessed darker lower pan
    - Deep dark switch-well tray + sharp beveled perimeter surround + cluster divider
    - Clean sloped flank vent louvers
    - Tiny machined collar + glowing emerald KB_StatusLed jewel
    """
    objs = []

    # 1. Monitor support neck plinth (low-poly rear depth, zero air gap)
    neck_rings = [
        (-0.044, 0.742, 0.030, 0.012, -0.270),
        (0.220, 0.690, 0.030, 0.012, -0.270),
    ]
    objs.append(
        build_lofted_ring_shell(
            "CRT_NeckPlinth",
            neck_rings,
            segs_per_corner=2,
            close_start=True,
            close_end=True,
            mat=mat_dark,
            sharp_angle=30.0,
        )
    )

    # 2. Upper clamshell console deck (sharp architectural chamfers, zero blobby curves)
    kb_half_w = 0.486
    upper_profile = [
        (0.258, -0.338),   # rear waist seam
        (0.264, -0.285),   # rear vertical wall
        (0.254, -0.274),   # rear top chamfer
        (-0.018, -0.274),  # flat top deck beneath monitor
        (-0.036, -0.278),  # front keyboard slope break
        (-0.296, -0.324),  # angled keyboard deck surface (~10.03 deg)
        (-0.338, -0.329),  # flat crisp wrist lip top
        (-0.348, -0.335),  # crisp nose bevel
        (-0.348, -0.343),  # front waist seam
    ]

    bm_kb = bmesh.new()
    x_stations = [
        (-kb_half_w, 0.945, -0.006),
        (-kb_half_w + 0.008, 0.985, -0.0015),
        (-kb_half_w + 0.018, 1.0, 0.0),
        (kb_half_w - 0.018, 1.0, 0.0),
        (kb_half_w - 0.008, 0.985, -0.0015),
        (kb_half_w, 0.945, -0.006),
    ]
    cy_mid = -0.045
    cz_mid = -0.308
    kb_rings = []
    for x, scale_yz, z_drop in x_stations:
        ring = []
        for py, pz in upper_profile:
            y_val = cy_mid + (py - cy_mid) * scale_yz
            z_val = cz_mid + (pz - cz_mid) * scale_yz + z_drop
            ring.append(bm_kb.verts.new((x, y_val, z_val)))
        kb_rings.append(ring)

    np_len = len(upper_profile)
    for si in range(len(kb_rings) - 1):
        r0 = kb_rings[si]
        r1 = kb_rings[si + 1]
        for i in range(np_len):
            j = (i + 1) % np_len
            bm_kb.faces.new((r0[i], r0[j], r1[j], r1[i]))
    bm_kb.faces.new(list(reversed(kb_rings[0])))
    bm_kb.faces.new(kb_rings[-1])
    bmesh.ops.recalc_face_normals(bm_kb, faces=bm_kb.faces)
    objs.append(create_mesh_obj("KB_UpperShell", bm_kb, mat=mat_shell, smooth=True, sharp_angle=28.0))

    # 3. Recessed darker lower clamshell pan
    bm_low = bmesh.new()
    low_profile = [
        (0.252, -0.343),
        (-0.342, -0.343),
        (-0.336, -0.362),
        (-0.314, -0.376),
        (0.232, -0.376),
        (0.252, -0.360),
    ]
    low_stations = [
        (-kb_half_w + 0.009, 0.96),
        (-kb_half_w + 0.020, 1.0),
        (kb_half_w - 0.020, 1.0),
        (kb_half_w - 0.009, 0.96),
    ]
    low_rings = []
    for x, s in low_stations:
        ring = []
        for py, pz in low_profile:
            ring.append(bm_low.verts.new((x, cy_mid + (py - cy_mid) * s, -0.359 + (pz + 0.359) * s)))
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
    objs.append(create_mesh_obj("KB_LowerBase", bm_low, mat=mat_dark, smooth=True, sharp_angle=30.0))

    # 4. Recessed dark switch-well tray + crisp molded bezel rim & cluster divider
    slope_angle = math.atan2(0.324 - 0.278, 0.296 - 0.036)  # ~10.03 deg
    well_y = -0.172
    deck_t = (-well_y - 0.036) / (0.296 - 0.036)
    well_z = -0.278 - deck_t * (0.324 - 0.278)

    bm_well = bmesh.new()
    m_plate = (
        Matrix.Translation((-0.012, well_y, well_z + 0.001))
        @ Matrix.Rotation(slope_angle, 4, 'X')
        @ Matrix.Diagonal((0.808, 0.208, 0.004, 1.0))
    )
    bmesh.ops.create_cube(bm_well, size=1.0, matrix=m_plate)
    bmesh.ops.recalc_face_normals(bm_well, faces=bm_well.faces)
    objs.append(create_mesh_obj("KB_SwitchPlate", bm_well, mat=mat_vent, smooth=False))

    bm_trim = bmesh.new()
    rot_m = Matrix.Rotation(slope_angle, 4, 'X')
    base_m = Matrix.Translation((-0.012, well_y, well_z + 0.0042)) @ rot_m
    trim_bars = [
        (0.0, 0.107, 0.0022, 0.826, 0.012, 0.0085),    # top rim
        (0.0, -0.107, 0.0022, 0.826, 0.012, 0.0085),   # front wrist rim
        (-0.408, 0.0, 0.0022, 0.012, 0.226, 0.0085),   # left rim
        (0.408, 0.0, 0.0022, 0.012, 0.226, 0.0085),    # right rim
        (0.180, 0.0, 0.0020, 0.022, 0.208, 0.0082),    # divider between main block & numpad
    ]
    for lx, ly, lz, sx, sy, sz in trim_bars:
        m_bar = base_m @ Matrix.Translation((lx, ly, lz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
        bmesh.ops.create_cube(bm_trim, size=1.0, matrix=m_bar)
    bmesh.ops.bevel(bm_trim, geom=bm_trim.edges[:], offset=0.0014, segments=1, affect='EDGES')
    bmesh.ops.recalc_face_normals(bm_trim, faces=bm_trim.faces)
    objs.append(create_mesh_obj("KB_WellTrim", bm_trim, mat=mat_shell, smooth=False))

    # 5. Side shoulder cooling vents on keyboard flanks
    bm_kb_vents = bmesh.new()
    for side in (-1.0, 1.0):
        for i in range(7):
            y_v = -0.048 - i * 0.015
            t_v = (-y_v - 0.036) / (0.296 - 0.036)
            z_v = -0.278 - t_v * (0.324 - 0.278)
            m_v = (
                Matrix.Translation((side * 0.454, y_v, z_v + 0.001))
                @ Matrix.Rotation(slope_angle, 4, 'X')
                @ Matrix.Diagonal((0.030, 0.0045, 0.007, 1.0))
            )
            bmesh.ops.create_cube(bm_kb_vents, size=1.0, matrix=m_v)
        for i in range(6):
            y_v = -0.060 - i * 0.016
            m_s = Matrix.Translation((side * 0.480, y_v, -0.323)) @ Matrix.Diagonal((0.008, 0.0045, 0.020, 1.0))
            bmesh.ops.create_cube(bm_kb_vents, size=1.0, matrix=m_s)
    bmesh.ops.recalc_face_normals(bm_kb_vents, faces=bm_kb_vents.faces)
    objs.append(create_mesh_obj("KB_SideVents", bm_kb_vents, mat=mat_vent, smooth=False))

    # 6. Top-left keyboard status indicator collar + tiny glowing emerald jewel
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=16, radius=0.0072, depth=0.0045,
        location=(-0.402, -0.056, -0.2805),
        rotation=(slope_angle, 0, 0),
    )
    kb_collar = bpy.context.active_object
    kb_collar.name = "KB_StatusCollar"
    kb_collar.data.materials.append(mat_metal)
    objs.append(kb_collar)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=14, radius=0.0044, depth=0.0055,
        location=(-0.402, -0.056, -0.2800),
        rotation=(slope_angle, 0, 0),
    )
    kb_led = bpy.context.active_object
    kb_led.name = "KB_StatusLed"
    kb_led.data.materials.append(mat_led)
    objs.append(kb_led)

    # Two subtle unlit secondary status pinholes (LOCK / AUX) next to power jewel
    bm_pins = bmesh.new()
    for dx in (0.019, 0.036):
        m_p = (
            Matrix.Translation((-0.402 + dx, -0.056, -0.2802))
            @ Matrix.Rotation(slope_angle, 4, 'X')
            @ Matrix.Diagonal((0.006, 0.006, 0.004, 1.0))
        )
        bmesh.ops.create_cube(bm_pins, size=1.0, matrix=m_p)
    bmesh.ops.recalc_face_normals(bm_pins, faces=bm_pins.faces)
    objs.append(create_mesh_obj("KB_StatusPinholes", bm_pins, mat=mat_vent, smooth=False))

    return objs


def build_sculpted_keycap_asset(mat_key):
    """
    Precision-sculpted Cherry/IBM unit mechanical keycap ('UnitKeycap'):
    - Crisp tapered skirt (bottom 1.0x1.0 -> shoulder 0.86x0.86 -> rounded top lip 0.77x0.77)
    - Chamfered upper bevel rim catching studio rim highlights on EVERY single cap
    - Smooth concave spherical-cylindrical finger dish + clean 0..1 top-face UVs
    - Corner pull-in prevents sharp needle corners when scaled on wide keys
    """
    bm = bmesh.new()
    grid_n = 4
    top_w = 0.78
    top_d = 0.78
    shoulder_z = 0.86
    dish_depth = 0.13

    def soften_corner(x, y, max_x, max_y, pull=0.055):
        nx = abs(x) / max_x if max_x > 0 else 0.0
        ny = abs(y) / max_y if max_y > 0 else 0.0
        c = max(0.0, nx + ny - 1.55) / 0.45
        scale = 1.0 - pull * c * c
        return x * scale, y * scale

    top_grid = []
    for iy in range(grid_n + 1):
        row = []
        v_coord = iy / grid_n  # 0 (front -Y in Blender -> +Z in Three.js) .. 1 (back)
        y_raw = (v_coord - 0.5) * top_d
        for ix in range(grid_n + 1):
            u_coord = ix / grid_n
            x_raw = (u_coord - 0.5) * top_w
            x, y = soften_corner(x_raw, y_raw, top_w * 0.5, top_d * 0.5, pull=0.05)
            nx = (u_coord - 0.5) * 2.0
            ny = (v_coord - 0.5) * 2.0
            r2 = min(1.0, nx * nx * 0.82 + ny * ny * 0.68)
            z = 1.0 - dish_depth * (1.0 - r2)
            row.append(bm.verts.new((x, y, z)))
        top_grid.append(row)

    uv_layer = bm.loops.layers.uv.new("UVMap")
    for iy in range(grid_n):
        for ix in range(grid_n):
            v00 = top_grid[iy][ix]
            v10 = top_grid[iy][ix + 1]
            v11 = top_grid[iy + 1][ix + 1]
            v01 = top_grid[iy + 1][ix]
            f = bm.faces.new((v00, v10, v11, v01))
            u0, u1 = ix / grid_n, (ix + 1) / grid_n
            v0, v1 = 1.0 - iy / grid_n, 1.0 - (iy + 1) / grid_n
            for loop, uv in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                loop[uv_layer].uv = uv

    # Extract perimeter ring CCW
    top_ring = []
    for ix in range(grid_n):
        top_ring.append(top_grid[0][ix])
    for iy in range(grid_n):
        top_ring.append(top_grid[iy][grid_n])
    for ix in range(grid_n, 0, -1):
        top_ring.append(top_grid[grid_n][ix])
    for iy in range(grid_n, 0, -1):
        top_ring.append(top_grid[iy][0])

    # Beveled shoulder lip -> tapered mid skirt -> rounded base
    lip_ring = []
    mid_ring = []
    bot_ring = []
    for v in top_ring:
        lip_ring.append(bm.verts.new((v.co.x * 1.11, v.co.y * 1.11, shoulder_z)))
        mid_ring.append(bm.verts.new((v.co.x * 1.21, v.co.y * 1.21, 0.36)))
        bx, by = soften_corner(v.co.x * (1.0 / top_w), v.co.y * (1.0 / top_d), 0.5, 0.5, pull=0.04)
        bot_ring.append(bm.verts.new((bx, by, 0.0)))

    n = len(top_ring)
    for i in range(n):
        j = (i + 1) % n
        for r0, r1 in ((lip_ring, top_ring), (mid_ring, lip_ring), (bot_ring, mid_ring)):
            f = bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
            for loop in f.loops:
                loop[uv_layer].uv = (0.015, 0.015)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    obj = create_mesh_obj("UnitKeycap", bm, mat=mat_key, smooth=True, sharp_angle=38.0)
    obj.location = (0.0, 0.0, -5.0)
    return obj


def bake_chassis_ao_and_textures(chassis_objs):
    """
    UV-unwraps joined chassis meshes onto one clean 1024x1024 atlas and bakes
    Cycles CPU Ambient Occlusion contact shadows (deep hood, vents, under-monitor deck).
    """
    bpy.ops.object.select_all(action='DESELECT')
    for obj in chassis_objs:
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        if obj.modifiers:
            bpy.ops.object.convert(target='MESH')
    bpy.ops.object.select_all(action='DESELECT')
    for obj in chassis_objs:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = chassis_objs[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = "CRT_ChassisBody"

    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=0.012)
    bpy.ops.object.mode_set(mode='OBJECT')

    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 48
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.use_denoising = False
    scene.world = bpy.data.worlds.new("BakeWorld")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (1.0, 1.0, 1.0, 1.0)
        bg.inputs[1].default_value = 1.0

    ao_img = bpy.data.images.new("BakedAO", width=1024, height=1024, alpha=False)
    ao_img.colorspace_settings.name = 'Non-Color'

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

    bpy.ops.object.select_all(action='DESELECT')
    joined.select_set(True)
    bpy.context.view_layer.objects.active = joined
    scene.cycles.bake_type = 'AO'
    scene.render.bake.margin = 10
    bpy.ops.object.bake(type='AO')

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

    for nt, node in temp_nodes:
        nt.nodes.remove(node)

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

        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.08
        ramp.color_ramp.elements[0].color = (0.24, 0.24, 0.24, 1.0)
        ramp.color_ramp.elements[1].position = 0.94
        ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)

        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 0.88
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

    # Cool industrial graphite-gunmetal powder-coated ABS (matte satin, zero plasticine sheen)
    mat_shell = make_pbr_mat("Mat_ChassisShell", (0.140, 0.152, 0.146, 1.0), roughness=0.84, metallic=0.06)
    mat_dark = make_pbr_mat("Mat_ChassisDark", (0.072, 0.080, 0.076, 1.0), roughness=0.86, metallic=0.08)
    mat_inner = make_pbr_mat("Mat_InnerBezel", (0.088, 0.106, 0.095, 1.0), roughness=0.72, metallic=0.08)
    mat_gasket = make_pbr_mat("Mat_RubberGasket", (0.018, 0.022, 0.020, 1.0), roughness=0.95, metallic=0.02)
    mat_vent = make_pbr_mat("Mat_VentBlack", (0.012, 0.015, 0.013, 1.0), roughness=0.95, metallic=0.02)
    mat_metal = make_pbr_mat("Mat_KnobMetal", (0.240, 0.258, 0.250, 1.0), roughness=0.30, metallic=0.64)
    mat_indicator = make_pbr_mat("Mat_KnobIndicator", (0.72, 0.86, 0.78, 1.0), roughness=0.35, metallic=0.10)
    mat_badge = make_pbr_mat("Mat_Nameplate", (0.08, 0.09, 0.085, 1.0), roughness=0.45, metallic=0.22)
    mat_key = make_pbr_mat("Mat_KeycapUnit", (0.20, 0.21, 0.20, 1.0), roughness=0.74, metallic=0.03)

    mat_led = bpy.data.materials.new("Mat_PowerLed")
    mat_led.use_nodes = True
    bsdf_led = mat_led.node_tree.nodes.get("Principled BSDF")
    bsdf_led.inputs["Base Color"].default_value = (0.35, 1.0, 0.58, 1.0)
    bsdf_led.inputs["Roughness"].default_value = 0.18
    if "Emission Color" in bsdf_led.inputs:
        bsdf_led.inputs["Emission Color"].default_value = (0.30, 0.95, 0.52, 1.0)
        bsdf_led.inputs["Emission Strength"].default_value = 2.8

    bezel_objs = build_front_bezel_and_shroud(mat_shell, mat_inner, mat_gasket, mat_vent)
    rear_objs = build_rear_crt_cowling_lowpoly(mat_shell, mat_dark, mat_vent)
    chin_objs = build_chin_hardware(mat_dark, mat_metal, mat_led, mat_badge, mat_vent, mat_indicator)
    kb_objs = build_neck_and_keyboard_console(mat_shell, mat_dark, mat_vent, mat_led, mat_metal)
    keycap_obj = build_sculpted_keycap_asset(mat_key)

    # Report per-assembly triangle breakdown BEFORE join
    print("=== Pre-join triangle breakdown ===")
    for label, group in [
        ("Front Bezel/Shroud", bezel_objs),
        ("Rear/Flanks/Vents", rear_objs),
        ("Chin Hardware", chin_objs),
        ("Keyboard Console", kb_objs),
        ("UnitKeycap", [keycap_obj]),
    ]:
        g_tris = 0
        for o in group:
            o.data.calc_loop_triangles()
            t = len(o.data.loop_triangles)
            g_tris += t
            print(f"  {o.name}: {t} tris, {len(o.data.vertices)} verts")
        print(f"  [{label} subtotal: {g_tris} tris]")

    keep_separate = {"CRT_PowerLed", "KB_StatusLed", "CRT_NameplatePlate", "UnitKeycap"}
    all_built = bezel_objs + rear_objs + chin_objs + kb_objs
    chassis_to_bake = [o for o in all_built if o.name not in keep_separate]

    print(f"Baking Cycles AO across {len(chassis_to_bake)} chassis parts...")
    bake_chassis_ao_and_textures(chassis_to_bake)

    # Report final triangle count
    total_tris = 0
    for o in bpy.data.objects:
        if o.type == 'MESH':
            o.data.calc_loop_triangles()
            total_tris += len(o.data.loop_triangles)
            print(f"  Final Mesh {o.name}: {len(o.data.loop_triangles)} tris, {len(o.data.vertices)} verts")
    print(f"Total GLB triangles: {total_tris}")

    glb_path = os.path.join(OUT_DIR, "zeroday-crt.glb")
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_materials='EXPORT',
        export_image_format='JPEG',
        export_jpeg_quality=88,
        export_normals=True,
        export_texcoords=True,
    )
    size_kb = os.path.getsize(glb_path) / 1024.0
    print(f"Exported {glb_path} ({size_kb:.1f} KB)")

    if "--preview" in sys.argv:
        scene = bpy.context.scene
        cam_data = bpy.data.cameras.new("PreviewCam")
        cam_data.lens = 50
        cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
        bpy.context.collection.objects.link(cam_obj)
        cam_obj.location = (-0.65, -1.65, 0.28)
        direction = Vector((0.0, 0.0, -0.02)) - cam_obj.location
        cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        scene.camera = cam_obj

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
