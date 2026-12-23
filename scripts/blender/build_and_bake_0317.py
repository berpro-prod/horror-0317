import math
import os
import time
import bmesh
import bpy
from mathutils import Matrix, Vector

T0 = time.time()

OUT_DIR = os.environ.get("OUT_DIR", "./public/models")
BAKE_RES = int(os.environ.get("BAKE_RES", "1024"))
BAKE_SAMPLES = int(os.environ.get("BAKE_SAMPLES", "24"))
PREVIEW_RES = int(os.environ.get("PREVIEW_RES", "1280"))
CYCLES_DEVICE = os.environ.get("CYCLES_DEVICE", "CPU").upper()
os.makedirs(OUT_DIR, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = scene.collection

# --- Cycles & Color Management ---
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
if CYCLES_DEVICE in ("CUDA", "OPTIX"):
    try:
        cprefs = bpy.context.preferences.addons["cycles"].preferences
        cprefs.compute_device_type = CYCLES_DEVICE
        cprefs.get_devices()
        enabled = False
        for dev in cprefs.devices:
            use = dev.type == CYCLES_DEVICE
            dev.use = use
            enabled = enabled or use
        if enabled:
            scene.cycles.device = "GPU"
    except Exception:
        scene.cycles.device = "CPU"

scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.03
scene.cycles.max_bounces = 6
scene.cycles.diffuse_bounces = 3
scene.cycles.glossy_bounces = 3
scene.cycles.transmission_bounces = 4
scene.cycles.transparent_max_bounces = 4
scene.cycles.sample_clamp_indirect = 6.0

try:
    denoisers = [i.identifier for i in scene.cycles.bl_rna.properties["denoiser"].enum_items]
    if "OPENIMAGEDENOISE" in denoisers:
        scene.cycles.use_denoising = True
        scene.cycles.denoiser = "OPENIMAGEDENOISE"
    else:
        scene.cycles.use_denoising = False
except Exception:
    scene.cycles.use_denoising = False

try:
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        scene.view_settings.look = "None"
except Exception:
    scene.view_settings.view_transform = "Filmic"
scene.view_settings.exposure = 0.15


# --- Helpers ---
def make_mat(name, color, rough=0.5, metal=0.0, coat=0.0, emission=None,
             emission_strength=0.0, spec=0.5, trans=0.0, ior=1.45):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color[:3], 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Specular IOR Level"].default_value = spec
    bsdf.inputs["Coat Weight"].default_value = coat
    if coat > 0.0:
        bsdf.inputs["Coat Roughness"].default_value = max(0.03, rough * 0.4)
    if trans > 0.0:
        bsdf.inputs["Transmission Weight"].default_value = trans
        bsdf.inputs["IOR"].default_value = ior
    if emission is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (*emission[:3], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def make_wood_floor_mat(name):
    mat = make_mat(name, (0.09, 0.052, 0.03), rough=0.34, coat=0.25)
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1.6, 5.5, 1.0)
    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.offset = 0.5
    brick.inputs["Color1"].default_value = (0.075, 0.042, 0.024, 1.0)
    brick.inputs["Color2"].default_value = (0.115, 0.068, 0.038, 1.0)
    brick.inputs["Mortar"].default_value = (0.022, 0.013, 0.008, 1.0)
    brick.inputs["Scale"].default_value = 1.6
    brick.inputs["Mortar Size"].default_value = 0.008
    brick.inputs["Brick Width"].default_value = 1.8
    brick.inputs["Row Height"].default_value = 0.35
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 28.0
    noise.inputs["Detail"].default_value = 6.0
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (0.26, 0.26, 0.26, 1.0)
    ramp.color_ramp.elements[1].position = 0.8
    ramp.color_ramp.elements[1].color = (0.44, 0.44, 0.44, 1.0)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], brick.inputs["Vector"])
    nt.links.new(mp.outputs["Vector"], noise.inputs["Vector"])
    nt.links.new(brick.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Roughness"])
    return mat


def make_tile_floor_mat(name):
    mat = make_mat(name, (0.32, 0.28, 0.24), rough=0.38, coat=0.15)
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    chk = nt.nodes.new("ShaderNodeTexChecker")
    chk.inputs["Scale"].default_value = 6.2
    chk.inputs["Color1"].default_value = (0.34, 0.31, 0.26, 1.0)
    chk.inputs["Color2"].default_value = (0.13, 0.16, 0.19, 1.0)
    nt.links.new(tc.outputs["Object"], chk.inputs["Vector"])
    nt.links.new(chk.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def _finish_mesh(name, bm, loc, rot, mat, parent=None, smooth=False, skip_bake=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    obj.location = loc
    obj.rotation_euler = rot
    if mat is not None:
        obj.data.materials.append(mat)
    if parent is not None:
        obj.parent = parent
    if skip_bake:
        obj["skip_bake"] = True
    col.objects.link(obj)
    return obj


def add_box(name, loc, scale, mat, rot=(0, 0, 0), bevel=0.0, parent=None, smooth=False, skip_bake=False):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts[:])
    if bevel > 0.0:
        off = min(bevel, min(scale) * 0.4)
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=off, segments=2, affect="EDGES", clamp_overlap=True)
    return _finish_mesh(name, bm, loc, rot, mat, parent=parent, smooth=smooth, skip_bake=skip_bake)


def add_span(name, x0, x1, y0, y1, z0, z1, mat, bevel=0.0, parent=None, skip_bake=False):
    loc = ((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5)
    sc = (abs(x1 - x0), abs(y1 - y0), abs(z1 - z0))
    return add_box(name, loc, sc, mat, bevel=bevel, parent=parent, skip_bake=skip_bake)


def add_cyl(name, loc, radius, depth, mat, rot=(0, 0, 0), segs=24, radius2=None,
            cap=True, parent=None, smooth=True, skip_bake=False):
    bm = bmesh.new()
    r2 = radius if radius2 is None else radius2
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=segs,
                          radius1=radius, radius2=r2, depth=depth)
    return _finish_mesh(name, bm, loc, rot, mat, parent=parent, smooth=smooth, skip_bake=skip_bake)


def aim_at(obj, target):
    d = Vector(target) - obj.location
    obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


# --- Materials ---
m_wall = make_mat("WallPlaster", (0.58, 0.54, 0.49), rough=0.82)
m_hall_wall = make_mat("HallPlaster", (0.46, 0.47, 0.45), rough=0.82)
m_ceil = make_mat("CeilingPlaster", (0.72, 0.70, 0.67), rough=0.88)
m_trim = make_mat("TrimWhite", (0.68, 0.65, 0.60), rough=0.45)
m_floor_bed = make_wood_floor_mat("DarkOakFloor")
m_floor_hall = make_tile_floor_mat("VintageHallTile")
m_walnut = make_mat("Walnut", (0.11, 0.058, 0.032), rough=0.32, coat=0.35)
m_walnut_varnish = make_mat("VarnishedWalnut", (0.095, 0.048, 0.025), rough=0.18, coat=0.9)
m_dark_wood = make_mat("DarkWoodFrame", (0.065, 0.036, 0.022), rough=0.35, coat=0.25)
m_persiana = make_mat("PersianaSlat", (0.16, 0.14, 0.12), rough=0.52)
m_radiator = make_mat("RadiatorPaint", (0.74, 0.72, 0.69), rough=0.36, metal=0.15)
m_brass = make_mat("AgedBrass", (0.76, 0.58, 0.24), rough=0.24, metal=0.95)
m_mattress = make_mat("Mattress", (0.78, 0.76, 0.72), rough=0.85)
m_duvet = make_mat("DuvetLinen", (0.52, 0.54, 0.57), rough=0.88)
m_pillow = make_mat("PillowCotton", (0.76, 0.74, 0.71), rough=0.84)
m_throw = make_mat("ThrowBlanket", (0.20, 0.09, 0.11), rough=0.92)
m_shade = make_mat("LampShade", (0.94, 0.80, 0.58), rough=0.72,
                   emission=(1.0, 0.66, 0.30), emission_strength=3.6)
m_clock_body = make_mat("ClockPlastic", (0.035, 0.035, 0.04), rough=0.32)
m_clock_face = make_mat("ClockFace", (0.02, 0.005, 0.006), rough=0.14, coat=0.5,
                        emission=(0.75, 0.03, 0.05), emission_strength=0.45)
m_clock_led = make_mat("ClockLED", (1.0, 0.04, 0.06), rough=0.1,
                       emission=(1.0, 0.05, 0.08), emission_strength=14.0)
m_glass = make_mat("CrystalGlass", (0.96, 0.98, 1.0), rough=0.04, spec=0.6, trans=0.95, ior=1.52)
m_mirror = make_mat("MirrorGlass", (0.92, 0.94, 0.96), rough=0.02, metal=1.0)
m_paper = make_mat("DiaryPaper", (0.82, 0.78, 0.69), rough=0.85)
m_leather = make_mat("BookLeather", (0.14, 0.05, 0.04), rough=0.55)
m_phone_body = make_mat("PhoneBody", (0.03, 0.032, 0.038), rough=0.22, metal=0.6)
m_phone_scr = make_mat("PhoneScreen", (0.04, 0.07, 0.12), rough=0.08, coat=0.6,
                       emission=(0.32, 0.52, 0.88), emission_strength=1.1)
m_art1 = make_mat("ArtCanvas1", (0.14, 0.16, 0.21), rough=0.78)
m_art2 = make_mat("ArtCanvas2", (0.28, 0.22, 0.17), rough=0.78)
m_cloth_dark = make_mat("WardrobeCloth", (0.08, 0.09, 0.12), rough=0.9)

# --- Architecture (Real Cutouts, No Booleans) ---
WT = 0.14
H = 2.75

# Floors & Ceilings
add_span("Floor_Bedroom", -2.3, 2.3, -2.6, 2.6, -0.10, 0.0, m_floor_bed)
add_span("Floor_Hallway", -0.85, 0.85, 2.6, 7.2, -0.10, 0.0, m_floor_hall)
add_span("Ceiling_Bedroom", -2.3 - WT, 2.3 + WT, -2.6 - WT, 2.6 + WT, H, H + 0.12, m_ceil)
add_span("Ceiling_Hallway", -0.85 - WT, 0.85 + WT, 2.6 + WT, 7.2 + WT, H, H + 0.12, m_ceil)

# Bedroom Left & Back Walls
add_span("Wall_Bed_Left", -2.3 - WT, -2.3, -2.6 - WT, 2.6 + WT, 0.0, H, m_wall)
add_span("Wall_Bed_Back", -2.3 - WT, 2.3 + WT, -2.6 - WT, -2.6, 0.0, H, m_wall)

# Bedroom Right Wall with Window Cutout: X=2.3, Y[-0.45, 0.95], Z[0.85, 2.25]
add_span("Wall_Bed_Right_S", 2.3, 2.3 + WT, -2.6 - WT, -0.45, 0.0, H, m_wall)
add_span("Wall_Bed_Right_N", 2.3, 2.3 + WT, 0.95, 2.6 + WT, 0.0, H, m_wall)
add_span("Wall_Bed_Right_Low", 2.3, 2.3 + WT, -0.45, 0.95, 0.0, 0.85, m_wall)
add_span("Wall_Bed_Right_High", 2.3, 2.3 + WT, -0.45, 0.95, 2.25, H, m_wall)

# Bedroom Front Wall with Doorway Cutout: Y=2.6, X[-0.48, 0.48], Z[0, 2.15]
add_span("Wall_Bed_Front_L", -2.3 - WT, -0.48, 2.6, 2.6 + WT, 0.0, H, m_wall)
add_span("Wall_Bed_Front_R", 0.48, 2.3 + WT, 2.6, 2.6 + WT, 0.0, H, m_wall)
add_span("Wall_Bed_Front_Head", -0.48, 0.48, 2.6, 2.6 + WT, 2.15, H, m_wall)

# Hallway Walls: X[-0.85, 0.85], Y[2.6, 7.2]
add_span("Wall_Hall_L", -0.85 - WT, -0.85, 2.6 + WT, 7.2 + WT, 0.0, H, m_hall_wall)
add_span("Wall_Hall_R", 0.85, 0.85 + WT, 2.6 + WT, 7.2 + WT, 0.0, H, m_hall_wall)
add_span("Wall_Hall_Far", -0.85 - WT, 0.85 + WT, 7.2, 7.2 + WT, 0.0, H, m_hall_wall)

# Baseboards & Crown Molding
for nm, x0, x1, y0, y1 in [
    ("Base_Back", -2.3, 2.3, -2.6, -2.58), ("Base_Left", -2.3, -2.28, -2.6, 2.6),
    ("Base_Right", 2.28, 2.3, -2.6, 2.6), ("Base_FrontL", -2.3, -0.48, 2.58, 2.6),
    ("Base_FrontR", 0.48, 2.3, 2.58, 2.6), ("Base_HallL", -0.85, -0.83, 2.74, 7.2),
    ("Base_HallR", 0.83, 0.85, 2.74, 7.2), ("Base_HallFar", -0.85, 0.85, 7.18, 7.2),
]:
    add_span(nm, x0, x1, y0, y1, 0.0, 0.11, m_trim)

for nm, x0, x1, y0, y1 in [
    ("Crown_Back", -2.3, 2.3, -2.6, -2.54), ("Crown_Front", -2.3, 2.3, 2.54, 2.6),
    ("Crown_Left", -2.3, -2.24, -2.6, 2.6), ("Crown_Right", 2.24, 2.3, -2.6, 2.6),
    ("Crown_HallL", -0.85, -0.80, 2.74, 7.2), ("Crown_HallR", 0.80, 0.85, 2.74, 7.2),
]:
    add_span(nm, x0, x1, y0, y1, H - 0.06, H, m_trim)

# Window Frame, 12 Real Persiana Slats & Radiator
add_span("Win_Sill", 2.24, 2.46, -0.50, 1.00, 0.81, 0.86, m_dark_wood, bevel=0.006)
add_span("Win_Head", 2.28, 2.45, -0.48, 0.98, 2.22, 2.27, m_dark_wood)
add_span("Win_JambS", 2.28, 2.45, -0.48, -0.43, 0.85, 2.25, m_dark_wood)
add_span("Win_JambN", 2.28, 2.45, 0.93, 0.98, 0.85, 2.25, m_dark_wood)
add_span("Win_Mullion", 2.31, 2.36, 0.23, 0.27, 0.86, 2.22, m_dark_wood)

for i in range(12):
    z_slat = 0.97 + i * 0.108
    add_box(f"Persiana_Slat_{i:02d}", (2.40, 0.25, z_slat), (0.058, 1.36, 0.008),
            m_persiana, rot=(0.0, math.radians(-16.0), 0.0))

add_cyl("Rad_PipeTop", (2.21, 0.25, 0.66), 0.016, 1.06, m_radiator, rot=(math.radians(90), 0, 0), segs=12)
add_cyl("Rad_PipeBot", (2.21, 0.25, 0.19), 0.016, 1.06, m_radiator, rot=(math.radians(90), 0, 0), segs=12)
for i in range(13):
    add_box(f"Rad_Fin_{i:02d}", (2.21, -0.24 + i * 0.082, 0.425), (0.085, 0.034, 0.56),
            m_radiator, bevel=0.008)

# Door Frame & Ajar Paneled Wooden Door (Hinge X=-0.48, Y=2.6, rotated -24 deg inward)
add_span("DoorFrame_L", -0.52, -0.46, 2.57, 2.77, 0.0, 2.19, m_dark_wood, bevel=0.004)
add_span("DoorFrame_R", 0.46, 0.52, 2.57, 2.77, 0.0, 2.19, m_dark_wood, bevel=0.004)
add_span("DoorFrame_Top", -0.52, 0.52, 2.57, 2.77, 2.14, 2.20, m_dark_wood, bevel=0.004)

door_pivot = bpy.data.objects.new("Door_HingePivot", None)
door_pivot.location = (-0.48, 2.60, 0.0)
door_pivot.rotation_euler = (0.0, 0.0, math.radians(-24.0))
col.objects.link(door_pivot)

add_box("Door_Slab", (0.47, 0.022, 1.065), (0.94, 0.044, 2.12), m_walnut, bevel=0.004, parent=door_pivot)
for pz, ph in [(0.52, 0.68), (1.46, 0.84)]:
    for side in (-0.024, 0.024):
        add_box(f"Door_Panel_{pz:.1f}_{side:.2f}", (0.47, 0.022 + side, pz),
                (0.66, 0.010, ph), m_dark_wood, bevel=0.003, parent=door_pivot)
add_cyl("Door_HandleStem", (0.85, 0.022, 1.02), 0.010, 0.12, m_brass,
        rot=(math.radians(90), 0, 0), segs=12, parent=door_pivot)
for side in (-0.06, 0.06):
    add_box(f"Door_Lever_{side:.2f}", (0.80, 0.022 + side, 1.02), (0.12, 0.014, 0.020),
            m_brass, bevel=0.004, parent=door_pivot)

# --- Bed at (0, -1.55, 0) ---
add_box("Bed_Headboard", (0.0, -2.50, 0.64), (1.62, 0.07, 1.18), m_walnut, bevel=0.01)
add_box("Bed_FrameBase", (0.0, -1.53, 0.25), (1.58, 1.98, 0.16), m_walnut, bevel=0.008)
for lx in (-0.74, 0.74):
    for ly in (-2.46, -0.59):
        add_box(f"Bed_Leg_{lx:.1f}_{ly:.1f}", (lx, ly, 0.10), (0.07, 0.07, 0.20), m_walnut, bevel=0.006)
add_box("Bed_Mattress", (0.0, -1.52, 0.44), (1.48, 1.92, 0.24), m_mattress, bevel=0.04, smooth=True)

# Subtly Displaced Duvet
bm_duv = bmesh.new()
bmesh.ops.create_cube(bm_duv, size=1.0)
bmesh.ops.subdivide_edges(bm_duv, edges=bm_duv.edges[:], cuts=14, use_grid_fill=True)
for v in bm_duv.verts:
    x, y, z = v.co.x * 1.56, v.co.y * 1.50, v.co.z * 0.11
    wrinkle = 0.016 * math.sin(x * 7.5 + y * 3.2) + 0.011 * math.cos(y * 9.0 - x * 4.0)
    edge_drop = -0.10 * max(0.0, abs(x) - 0.66) ** 1.3 * 6.0
    foot_drop = -0.09 * max(0.0, y - 0.65) ** 1.3 * 6.0
    v.co = Vector((x, y, z + (wrinkle if z > 0 else 0.0) + edge_drop + foot_drop))
_finish_mesh("Bed_Duvet", bm_duv, (0.0, -1.30, 0.58), (0, 0, 0), m_duvet, smooth=True)

for idx, (px, rz) in enumerate([(-0.36, 0.06), (0.36, -0.05)]):
    add_box(f"Bed_Pillow_{idx}", (px, -2.24, 0.62), (0.62, 0.40, 0.14), m_pillow,
            rot=(math.radians(10), 0.0, rz), bevel=0.05, smooth=True)

bm_th = bmesh.new()
bmesh.ops.create_cube(bm_th, size=1.0)
bmesh.ops.subdivide_edges(bm_th, edges=bm_th.edges[:], cuts=10, use_grid_fill=True)
for v in bm_th.verts:
    x, y, z = v.co.x * 1.60, v.co.y * 0.44, v.co.z * 0.045
    drop = -0.14 * max(0.0, abs(x) - 0.70) * 6.0
    fold = 0.012 * math.sin(x * 8.0 + y * 14.0)
    v.co = Vector((x, y, z + drop + fold))
_finish_mesh("Bed_ThrowBlanket", bm_th, (0.0, -0.78, 0.64), (0, 0, 0.03), m_throw, smooth=True)

# --- Varnished Walnut Nightstand at (-1.18, -1.25, 0) & Props ---
add_box("Nightstand_Body", (-1.18, -1.25, 0.36), (0.48, 0.42, 0.50), m_walnut_varnish, bevel=0.008)
add_box("Nightstand_Top", (-1.18, -1.25, 0.62), (0.52, 0.46, 0.028), m_walnut_varnish, bevel=0.006)
for lx in (-1.39, -0.97):
    for ly in (-1.43, -1.07):
        add_box(f"NS_Leg_{lx:.2f}_{ly:.2f}", (lx, ly, 0.055), (0.04, 0.04, 0.11), m_walnut_varnish)
for dz in (0.24, 0.47):
    add_box(f"NS_Drawer_{dz:.2f}", (-1.18, -1.035, dz), (0.43, 0.018, 0.19), m_walnut_varnish, bevel=0.004)
    add_box(f"NS_Handle_{dz:.2f}", (-1.18, -1.018, dz), (0.11, 0.018, 0.014), m_brass, bevel=0.004)

# Bedside Lamp
add_cyl("Lamp_Base", (-1.24, -1.28, 0.648), 0.075, 0.028, m_brass, segs=24)
add_cyl("Lamp_Stem", (-1.24, -1.28, 0.78), 0.012, 0.25, m_brass, segs=16)
lamp_shade = add_cyl("Lamp_Shade", (-1.24, -1.28, 0.96), 0.125, 0.21, m_shade,
                     segs=28, radius2=0.082, cap=False)
lamp_shade.visible_shadow = False

# Red LED Alarm Clock "03:17"
clk_root = add_box("AlarmClock_Body", (-1.04, -1.20, 0.668), (0.135, 0.058, 0.068),
                   m_clock_body, rot=(0.0, 0.0, math.radians(-38.0)), bevel=0.006)
add_box("AlarmClock_Face", (0.0, 0.030, 0.0), (0.118, 0.004, 0.050), m_clock_face, parent=clk_root)

SEG_MAP = {
    "0": "abcdef", "1": "bc", "3": "abcdg", "7": "abc",
}
SEG_DEF = {
    "a": (0.0, 0.013, 0.014, 0.003), "b": (0.007, 0.0065, 0.003, 0.012),
    "c": (0.007, -0.0065, 0.003, 0.012), "d": (0.0, -0.013, 0.014, 0.003),
    "e": (-0.007, -0.0065, 0.003, 0.012), "f": (-0.007, 0.0065, 0.003, 0.012),
    "g": (0.0, 0.0, 0.014, 0.003),
}
for d_idx, (ch, xoff) in enumerate([("0", -0.036), ("3", -0.014), ("1", 0.014), ("7", 0.036)]):
    for s in SEG_MAP[ch]:
        sx, sz, sw, sh = SEG_DEF[s]
        add_box(f"LED_{d_idx}_{s}", (xoff + sx, 0.033, sz), (sw, 0.002, sh), m_clock_led, parent=clk_root)
for cz in (-0.005, 0.005):
    add_box(f"LED_Colon_{cz:.3f}", (0.0, 0.033, cz), (0.003, 0.002, 0.003), m_clock_led, parent=clk_root)

# Crystal Glass Cup, Open Diary Book & Smartphone
add_cyl("Glass_Cup", (-1.11, -1.36, 0.682), 0.032, 0.095, m_glass, segs=24, radius2=0.038, skip_bake=True)
add_box("Diary_Cover", (-1.30, -1.11, 0.638), (0.24, 0.16, 0.006), m_leather, rot=(0, 0, 0.22))
add_box("Diary_PageL", (-1.355, -1.12, 0.646), (0.105, 0.145, 0.010), m_paper, rot=(0, -0.06, 0.22))
add_box("Diary_PageR", (-1.245, -1.10, 0.646), (0.105, 0.145, 0.010), m_paper, rot=(0, 0.06, 0.22))
add_box("Phone_Body", (-1.04, -1.08, 0.639), (0.072, 0.145, 0.008), m_phone_body, rot=(0, 0, -0.35), bevel=0.002)
add_box("Phone_Screen", (-1.04, -1.08, 0.644), (0.064, 0.132, 0.0015), m_phone_scr, rot=(0, 0, -0.35))

# --- Wardrobe, Mirror, Desk & Chair, Wall Art ---
# Half-open Walnut Wardrobe at (-1.92, 1.05, 0)
add_box("Wardrobe_Back", (-2.24, 1.05, 1.08), (0.03, 1.24, 2.16), m_walnut)
add_box("Wardrobe_SideS", (-1.92, 0.43, 1.08), (0.64, 0.035, 2.16), m_walnut)
add_box("Wardrobe_SideN", (-1.92, 1.67, 1.08), (0.64, 0.035, 2.16), m_walnut)
add_box("Wardrobe_Top", (-1.92, 1.05, 2.15), (0.68, 1.30, 0.05), m_walnut, bevel=0.006)
add_box("Wardrobe_Bot", (-1.92, 1.05, 0.06), (0.64, 1.24, 0.12), m_walnut)
add_box("Wardrobe_Shelf", (-1.93, 1.05, 1.66), (0.58, 1.20, 0.025), m_walnut)
add_cyl("Wardrobe_Rail", (-1.93, 1.05, 1.56), 0.012, 1.20, m_brass, rot=(math.radians(90), 0, 0), segs=12)
for gy in (0.72, 0.90, 1.12, 1.32):
    add_box(f"Wardrobe_Garment_{gy:.2f}", (-1.93, gy, 1.15), (0.38, 0.08, 0.78), m_cloth_dark, bevel=0.02)
add_box("Wardrobe_DoorClosed", (-1.60, 0.74, 1.12), (0.028, 0.60, 1.98), m_walnut, bevel=0.004)
add_box("Wardrobe_KnobL", (-1.57, 1.00, 1.08), (0.025, 0.025, 0.09), m_brass, bevel=0.004)
wd_pivot = bpy.data.objects.new("Wardrobe_OpenDoorPivot", None)
wd_pivot.location = (-1.60, 1.65, 0.0)
wd_pivot.rotation_euler = (0.0, 0.0, math.radians(-42.0))
col.objects.link(wd_pivot)
add_box("Wardrobe_DoorOpen", (0.0, -0.30, 1.12), (0.028, 0.60, 1.98), m_walnut, bevel=0.004, parent=wd_pivot)
add_box("Wardrobe_KnobR", (0.03, -0.56, 1.08), (0.025, 0.025, 0.09), m_brass, bevel=0.004, parent=wd_pivot)

# Tall Mirror on Left Wall (-2.26, -0.15, 1.42)
add_box("Mirror_Frame", (-2.26, -0.15, 1.42), (0.045, 0.64, 1.58), m_dark_wood, bevel=0.006)
add_box("Mirror_Pane", (-2.235, -0.15, 1.42), (0.008, 0.54, 1.48), m_mirror, skip_bake=True)

# Wooden Desk + Chair at (1.55, 1.55, 0)
add_box("Desk_Top", (1.55, 1.55, 0.75), (1.10, 0.58, 0.04), m_walnut, bevel=0.006)
add_box("Desk_DrawerBox", (1.88, 1.55, 0.54), (0.38, 0.52, 0.38), m_walnut, bevel=0.005)
add_box("Desk_Handle", (1.88, 1.28, 0.56), (0.12, 0.018, 0.015), m_brass, bevel=0.004)
for lx in (1.04, 2.04):
    for ly in (1.30, 1.80):
        add_box(f"Desk_Leg_{lx:.2f}_{ly:.2f}", (lx, ly, 0.365), (0.05, 0.05, 0.73), m_walnut, bevel=0.004)
add_box("Desk_Notebook", (1.42, 1.50, 0.78), (0.24, 0.18, 0.016), m_paper, rot=(0, 0, -0.18))

chair_root = bpy.data.objects.new("Chair_Pivot", None)
chair_root.location = (1.42, 1.12, 0.0)
chair_root.rotation_euler = (0.0, 0.0, math.radians(-16.0))
col.objects.link(chair_root)
add_box("Chair_Seat", (0.0, 0.0, 0.45), (0.44, 0.42, 0.036), m_walnut, bevel=0.006, parent=chair_root)
for lx in (-0.18, 0.18):
    add_box(f"Chair_LegF_{lx:.2f}", (lx, 0.17, 0.22), (0.038, 0.038, 0.44), m_walnut, parent=chair_root)
    add_box(f"Chair_PostB_{lx:.2f}", (lx, -0.18, 0.44), (0.038, 0.038, 0.88), m_walnut, parent=chair_root)
for bz in (0.64, 0.82):
    add_box(f"Chair_Rail_{bz:.2f}", (0.0, -0.18, bz), (0.36, 0.024, 0.075), m_walnut, bevel=0.004, parent=chair_root)

# Framed Wall Art
add_box("Art1_Frame", (0.0, -2.57, 1.72), (0.92, 0.04, 0.66), m_dark_wood, bevel=0.005)
add_box("Art1_Canvas", (0.0, -2.548, 1.72), (0.82, 0.01, 0.56), m_art1)
add_box("Art2_Frame", (2.27, 1.65, 1.62), (0.04, 0.58, 0.76), m_dark_wood, bevel=0.005)
add_box("Art2_Canvas", (2.248, 1.65, 1.62), (0.01, 0.48, 0.66), m_art2)

# --- Option B Hyper-Contrast Chiaroscuro Lighting ---
world = bpy.data.worlds.new("NightMadridWorld")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.018, 0.032, 0.065, 1.0)
bg.inputs["Strength"].default_value = 0.45


def add_light(name, ltype, loc, color, energy, soft=0.08):
    ldata = bpy.data.lights.new(name, type=ltype)
    ldata.color = color
    ldata.energy = energy
    ldata.shadow_soft_size = soft
    lobj = bpy.data.objects.new(name, ldata)
    lobj.location = loc
    col.objects.link(lobj)
    return lobj, ldata


moon_obj, moon_data = add_light("Light_Moonlight", "SPOT", (4.8, -0.25, 2.95),
                                (0.55, 0.78, 1.0), 1600.0, soft=0.05)
moon_data.spot_size = math.radians(55.0)
moon_data.spot_blend = 0.22
aim_at(moon_obj, (-0.2, -1.1, 0.55))

add_light("Light_BedsideLamp", "POINT", (-1.22, -1.28, 0.98), (1.0, 0.66, 0.34), 68.0, soft=0.08)
add_light("Light_AlarmClock", "POINT", (-1.04, -1.22, 0.70), (1.0, 0.08, 0.12), 3.2, soft=0.03)
add_light("Light_HallwayCold", "POINT", (0.0, 4.8, 2.35), (0.42, 0.72, 0.92), 45.0, soft=0.12)

# --- Camera & Beauty Preview Render ---
cam_data = bpy.data.cameras.new("Cam_0317")
cam_data.lens = 26.0
cam_obj = bpy.data.objects.new("Cam_0317", cam_data)
cam_obj.location = (1.42, 1.92, 1.62)
aim_at(cam_obj, (-0.28, -1.25, 0.72))
col.objects.link(cam_obj)
scene.camera = cam_obj

preview_path = os.path.join(OUT_DIR, "preview_0317_cycles.png")
scene.render.resolution_x = PREVIEW_RES
scene.render.resolution_y = int(PREVIEW_RES * 9 / 16)
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = preview_path
scene.cycles.samples = max(32, BAKE_SAMPLES)
print(f"[0317] Rendering beauty preview ({scene.render.resolution_x}x{scene.render.resolution_y}, "
      f"{scene.cycles.samples} spp, device={scene.cycles.device})...")
bpy.ops.render.render(write_still=True)

# --- LightmapUV Unwrap & Baking ---
bake_objs = [o for o in scene.objects if o.type == "MESH" and not o.get("skip_bake", False)]
for obj in bake_objs:
    uv = obj.data.uv_layers.get("LightmapUV") or obj.data.uv_layers.new(name="LightmapUV")
    obj.data.uv_layers.active = uv
    uv.active_render = True

bpy.ops.object.select_all(action="DESELECT")
for obj in bake_objs:
    obj.select_set(True)
bpy.context.view_layer.objects.active = bake_objs[0]

bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.015,
                         area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
bpy.ops.object.mode_set(mode="OBJECT")

lm_path = os.path.join(OUT_DIR, "lightmap_0317.png")
ao_path = os.path.join(OUT_DIR, "ao_0317.png")
lm_img = bpy.data.images.new("lightmap_0317", width=BAKE_RES, height=BAKE_RES, alpha=False)
lm_img.filepath_raw = lm_path
lm_img.file_format = "PNG"
ao_img = bpy.data.images.new("ao_0317", width=BAKE_RES, height=BAKE_RES, alpha=False)
ao_img.filepath_raw = ao_path
ao_img.file_format = "PNG"

bake_mats = set()
for obj in bake_objs:
    for slot in obj.material_slots:
        if slot.material and slot.material.use_nodes:
            bake_mats.add(slot.material)

tmp_nodes = []
for mat in bake_mats:
    nt = mat.node_tree
    for n in nt.nodes:
        n.select = False
    img_node = nt.nodes.new("ShaderNodeTexImage")
    img_node.name = "__BAKE_TMP__"
    img_node.image = lm_img
    img_node.select = True
    nt.nodes.active = img_node
    tmp_nodes.append((nt, img_node))

scene.cycles.samples = BAKE_SAMPLES
scene.render.bake.margin = 4
scene.render.bake.use_clear = True
scene.render.bake.use_pass_direct = True
scene.render.bake.use_pass_indirect = True
scene.render.bake.use_pass_color = False

print(f"[0317] Baking DIFFUSE lightmap ({BAKE_RES}x{BAKE_RES}, {BAKE_SAMPLES} spp)...")
bpy.ops.object.bake(type="DIFFUSE")
lm_img.save()

for nt, img_node in tmp_nodes:
    img_node.image = ao_img
    nt.nodes.active = img_node

print(f"[0317] Baking AO map ({BAKE_RES}x{BAKE_RES}, {BAKE_SAMPLES} spp)...")
bpy.ops.object.bake(type="AO")
ao_img.save()

# Clean up temporary bake nodes
for nt, img_node in tmp_nodes:
    nt.nodes.remove(img_node)

# --- Export GLB ---
glb_path = os.path.join(OUT_DIR, "bedroom_0317_baked.glb")
bpy.ops.object.select_all(action="DESELECT")
bpy.ops.export_scene.gltf(
    filepath=glb_path,
    export_format="GLB",
    export_yup=True,
    export_apply=True,
    export_lights=True,
    export_cameras=True,
)

# --- Summary ---
elapsed = time.time() - T0
print("\n[0317] Build & Bake Complete:")
for p in (preview_path, lm_path, ao_path, glb_path):
    sz = os.path.getsize(p) / (1024.0 * 1024.0) if os.path.exists(p) else 0.0
    print(f"  - {p}: {sz:.2f} MB")
print(f"[0317] Total elapsed time: {elapsed:.1f}s")
