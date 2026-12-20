"""Build the DANIELOZA portrait in Blender 5.3 from one front-view illustration.

blender --background --factory-startup --python art/blender/build_portrait.py -- path/to/portrait.jpg

The editable .blend packs the source image. --use-packed rebuilds from that image.
"""

from pathlib import Path
import math
import random
import sys
import bpy
import bmesh
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE))
from helmet import build_helmet

PUBLIC = HERE.parents[1] / "assets" / "portrait"
SCENE_FILE = HERE / "danieloza.blend"
SCALE = 0.003
W, H = 976, 1088  # Projection coordinates on the half-resolution drawing.
RNG = random.Random(37)


def points(values):
    return [tuple(map(float, item.split(","))) for item in values.split()]


# The source is already faceted. Trace the individual swept locks, temples,
# jaw and collar so the portrait holds its silhouette without an alpha plane.
HEAD = points("""
  174,470 171,457 173,427 177,393 174,355 181,329 175,340
  180,313 185,297 176,311 181,287 192,272 179,282 175,274
  190,257 199,243 194,245 201,229 197,228 207,211 200,197
  220,204 211,197 232,195 246,174 246,164 251,170 254,150
  272,157 270,151 283,157 273,145 285,150 300,125 303,137
  316,105 316,119 337,76 343,68 344,97 354,65 355,85
  373,64 364,86 400,50 408,44 402,66 431,48 450,44
  485,29 459,52 499,25 504,21 496,39 523,30 508,46
  544,34 531,47 565,35 550,49 590,37 580,49 626,40
  613,51 642,36 628,61 648,47 628,77 649,65 640,82
  676,71 659,101 652,130 671,141 675,131 693,140 676,140
  717,158 706,157 737,174 731,175 750,185 739,187
  754,208 742,201 758,233 749,228 766,251 758,247
  769,263 766,271 774,296 768,292 778,314 773,315
  779,342 783,360 780,364 783,376 780,372 783,401
  781,422 787,455 784,493 773,534 761,567 749,616
  736,667 730,716 724,749 715,772 693,798 665,825
  643,850 633,858 614,874 593,888 571,898 549,910
  523,911 486,906 454,898 424,885 395,868 369,851
  344,838 323,824 302,798 278,768 269,744 261,690
  254,668 242,645 225,607 213,570 203,533 190,498
""")
EAR_L = points("""
  198,487 185,478 173,470 165,472 154,483 153,491 156,521
  157,548 163,569 166,590 171,605 180,624 194,645 201,658
  214,667 233,676 247,670 260,662 267,643 256,586 240,540
""")
EAR_R = points("""
  764,480 780,465 786,457 799,463 797,476 791,487 794,513
  794,534 792,549 789,569 788,591 784,605 778,617
  774,640 769,652 758,663 750,666 738,666 728,656 736,567
""")
COLLAR = points("""
  0,980 27,971 61,956 87,942 105,942 113,939 131,919
  152,924 176,929 211,912 242,897 263,887 270,854 276,820
  278,785 277,754 292,742 353,765 455,804 569,815 634,820
  644,843 638,879 632,916 628,946 635,962 644,967 655,998
  658,970 667,981 686,1004 710,1011 734,1023 774,1045
  813,1071 834,1088 0,1088
""")

# At each height: left edge, right edge, front & occipital radius,
# and the depth of the cross-section center. Distances are drawing pixels.
SKULL = [
    (22,463,513,10,9,-40),(52,369,638,94,105,-32),
    (105,311,668,158,166,-18),(165,246,714,198,211,-13),
    (250,195,759,221,248,-15),(345,176,779,239,264,-17),
    (442,176,781,231,275,-12),(515,201,770,238,265,-8),
    (595,224,752,243,235,-3),(670,254,738,231,191,8),
    (752,277,725,210,144,14),(823,320,669,181,96,39),
    (865,387,625,126,56,63),(895,454,579,72,29,78),
    (911,517,551,20,10,86),
]
SHOULDERS = [
    (742,277,644,90,160,-63),(825,277,644,125,179,-66),
    (895,260,641,144,174,-74),(945,115,650,151,154,-69),
    (984,0,668,159,142,-60),(1030,-47,747,175,145,-43),
    (1088,-75,834,182,154,-35),
]


def profile(rows, y):
    if y <= rows[0][0]:
        return rows[0][1:]
    for a, b in zip(rows, rows[1:]):
        if y <= b[0]:
            t = (y-a[0])/(b[0]-a[0])
            return tuple(i+(j-i)*t for i,j in zip(a[1:], b[1:]))
    return rows[-1][1:]


def gaussian(x, y, cx, cy, rx, ry):
    return math.exp(-((x-cx)/rx)**2 - ((y-cy)/ry)**2)


def skull_depth(x, y):
    lo, hi, front, rear, center = profile(SKULL, y)
    u = (2*x-lo-hi) / (hi-lo)
    radial = math.sqrt(max(0.005, 1-min(1, abs(u))**2))
    # Recess the sockets and temples. Raise the zygoma, chin, lips and brow.
    relief = 0.0
    for cx,cy,rx,ry,h in (
        (406,487,56,27,-29),(629,482,55,26,-32),
        (404,448,67,26,22),(635,440,64,26,22),
        (365,575,78,59,27),(657,565,64,55,24),
        (307,453,41,98,-29),(738,448,21,76,-18),
        (525,509,25,82,35),(531,552,32,55,61),(543,599,33,27,84),
        (491,604,27,23,36),(574,596,24,21,33),
        (532,638,38,22,-9),(519,666,90,23,22),
        (513,705,108,19,-18),(527,745,83,19,17),
        (530,816,82,46,26),(384,688,27,25,-20),(653,674,24,23,-23),
    ):
        relief += h*gaussian(x,y,cx,cy,rx,ry)
    return center + front*radial + relief, center - rear*radial


def collar_depth(x,y):
    lo, hi, front, rear, center = profile(SHOULDERS,y)
    radial = math.sqrt(max(.004,1-min(1,abs((2*x-lo-hi)/(hi-lo)))**2))
    return center+front*radial - 15*gaussian(x,y,459,944,80,74), center-rear*radial


def auricle(x,y, side):
    cx = 203 if side < 0 else 766
    cy = 569
    radial = max(0, 1-((x-cx)/(57 if side<0 else 34))**2-((y-cy)/109)**2)
    outer = 29 + radial*43 - 23*gaussian(x,y,cx,cy,23,57)
    return outer, -15-radial*25


def project(x,y,depth):
    # Front is -Y in Blender and +Z in the exported glTF.
    return ((x-462)*SCALE,-depth*SCALE,(554-y)*SCALE)


def create_material(name, color, metallic=.35, roughness=.36):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color,1)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    return mat


def photo_material(image):
    mat = create_material("Prismatic enamel | portrait projection",(.34,.38,.65),.14,.42)
    graph = mat.node_tree
    tex = graph.nodes.new("ShaderNodeTexImage")
    tex.name = "Front orthographic projection"
    tex.image = image
    shader = graph.nodes.get("Principled BSDF")
    graph.links.new(tex.outputs["Color"], shader.inputs["Base Color"])
    graph.links.new(tex.outputs["Color"], shader.inputs["Emission Color"])
    shader.inputs["Emission Strength"].default_value = .67
    shader.inputs["Specular IOR Level"].default_value = .12
    return mat


def inside(x,y,outline):
    result = False
    for (x0,y0),(x1,y1) in zip(outline,outline[1:]+outline[:1]):
        if (y0>y) != (y1>y) and x < x0+(y-y0)*(x1-x0)/(y1-y0):
            result = not result
    return result


def make_shell(name, outline, depth, texture, shell_materials, stride, landmarks=()):
    # Constrained Delaunay triangulation keeps the silhouettes and gives the
    # interior samples enough density for narrow features such as the nose.
    poly = list(outline)
    area = sum(x*y1-x1*y for (x,y),(x1,y1) in zip(poly,poly[1:]+poly[:1]))
    if area < 0:
        poly.reverse()
    coords = list(poly)
    xmin,ymin = map(int,map(min,zip(*poly)))
    xmax,ymax = map(int,map(max,zip(*poly)))
    for row,y0 in enumerate(range(ymin,ymax+1,stride)):
        for x0 in range(xmin,xmax+1,stride):
            x = x0+stride*(row%2)*.5+RNG.uniform(-.17,.17)*stride
            y = y0+RNG.uniform(-.17,.17)*stride
            if inside(x,y,poly):
                coords.append((x,y))
    coords.extend(landmarks)
    p,_,triangles,*_ = delaunay_2d_cdt(
        [Vector(v) for v in coords],[],[list(range(len(poly)))],1,.0001,False)
    front_back = [depth(v.x,v.y) for v in p]
    verts = [project(v.x,v.y,d[0]) for v,d in zip(p, front_back)]
    verts += [project(v.x,v.y,d[1]) for v,d in zip(p, front_back)]
    count = len(p)
    faces = [tuple(reversed(t)) for t in triangles]
    # The rear is an authored enamel shell. Its facets catch the studio rim
    # lights as the camera moves away from the single photographed view.
    faces.extend(tuple(i+count for i in t) for t in triangles)
    edges = {}
    for tri in triangles:
        for i,j in zip(tri,tri[1:]+tri[:1]):
            key = tuple(sorted((i,j)))
            if key in edges:
                edges[key] = None
            else:
                edges[key] = (i,j)
    for edge in edges.values():
        if edge:
            i,j = edge
            faces.append((i,j,j+count,i+count))

    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    obj = bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(texture)
    for mat in shell_materials:
        mesh.materials.append(mat)
    uv = mesh.uv_layers.new(name="Orthographic portrait UV")
    for face in mesh.polygons:
        if face.index >= len(triangles):
            face.material_index = 1+RNG.choices(range(len(shell_materials)),weights=[8,3,1])[0]
        for li in face.loop_indices:
            v = p[mesh.loops[li].vertex_index%count]
            uv.data[li].uv = (v.x/W,1-v.y/H)
    # Consistent outward normals, including bridge faces at the silhouette.
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    return obj


def aim(obj,location):
    obj.rotation_euler = (Vector(location)-obj.location).to_track_quat("-Z","Y").to_euler()


def softbox(name, xyz, energy, color, size):
    lamp = bpy.data.lights.new(name,"AREA")
    lamp.energy, lamp.color, lamp.shape, lamp.size = energy,color,"DISK",size
    obj = bpy.data.objects.new(name,lamp)
    bpy.context.collection.objects.link(obj)
    obj.location = xyz
    aim(obj,(0,0,.2))


def load_reference():
    args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    if args == ["--use-packed"]:
        bpy.ops.wm.open_mainfile(filepath=str(SCENE_FILE))
        image = bpy.data.images["DANIELOZA | original portrait"]
    elif len(args) == 1 and Path(args[0]).is_file():
        image = bpy.data.images.load(str(Path(args[0]).resolve()))
    else:
        raise ValueError("Supply the original portrait.jpg after -- or use --use-packed.")
    if abs(image.size[0]/image.size[1] - W/H)>.002:
        raise ValueError("Use the original uncropped 1952 x 2176 illustration.")
    image.name = "DANIELOZA | original portrait"
    if not image.packed_file:
        image.pack()
    image.filepath = "//portrait-reference.jpg"
    return image


def main():
    PUBLIC.mkdir(parents=True,exist_ok=True)
    ref = load_reference()
    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj,do_unlink=True)
    for collection in (bpy.data.meshes, bpy.data.cameras, bpy.data.lights):
        for data in list(collection):
            if not data.users:
                collection.remove(data)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat, do_unlink=True)
    front = photo_material(ref)
    enamel = [
        create_material("Graphite titanium",(.025,.034,.075)),
        create_material("Indigo steel",(.038,.044,.107)),
        create_material("Violet edge",(.055,.058,.143)),
    ]
    keypoints = points("""
      465,603 482,617 511,617 537,630 561,625 580,608 599,602
      494,544 509,504 527,460 543,515 563,561 542,590
      340,477 380,463 414,462 447,473 477,489 452,501 415,504 373,495
      568,489 602,470 630,463 659,471 690,486 660,495 627,500 591,500
      385,678 413,691 475,689 527,696 581,689 645,675
      412,707 467,735 520,745 574,739 617,713 528,771
    """)
    bust = [
        make_shell("01 | Faceted portrait and crown",HEAD,skull_depth,front,enamel,12,keypoints),
        make_shell("02 | Left auricle",EAR_L,lambda x,y:auricle(x,y,-1),front,enamel,8),
        make_shell("03 | Right auricle",EAR_R,lambda x,y:auricle(x,y,1),front,enamel,8),
        make_shell("04 | High collar and shoulders",COLLAR,collar_depth,front,enamel,18),
    ]
    helmet = build_helmet(project)
    scene = bpy.context.scene
    camera = bpy.data.cameras.new("Portrait | orthographic")
    cam = bpy.data.objects.new(camera.name,camera)
    bpy.context.collection.objects.link(cam)
    # Frame the helmet crown and center the visor on the portrait.
    cx,_,cz = project(478,510,0)
    cam.location = (cx,-7,cz)
    aim(cam,(cx,0,cz))
    camera.type = "ORTHO"
    camera.ortho_scale = 1160*SCALE
    scene.camera = cam
    softbox("Soft frontal key",(-2.2,-4,3.8),145,(.88,.92,1),4.8)
    softbox("Cyan left rim",(-3.1,.6,1.3),52,(.13,.48,1),2.3)
    softbox("Violet right rim",(3.4,.8,1.4),70,(.50,.24,1),2.7)
    if not scene.world:
        scene.world = bpy.data.worlds.new("Studio")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    bg.inputs[0].default_value = (.20,.24,.31,1)
    bg.inputs[1].default_value = .64
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 8
    scene.cycles.use_denoising = False
    scene.render.film_transparent = True
    scene.render.resolution_x = 1196
    scene.render.resolution_y = 1360
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.render.image_settings.file_format = "WEBP"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.quality = 89
    scene.render.filepath = "//../../assets/portrait/danieloza.webp"
    bpy.ops.object.select_all(action="DESELECT")
    for obj in bust + helmet:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = bust[0]
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type == "VIEW_3D":
                area.spaces.active.region_3d.view_perspective = "CAMERA"
                area.spaces.active.shading.color_type = "TEXTURE"
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(SCENE_FILE),compress=True)
    # glTF has no procedural wire shader. Keep the face visible in generic
    # viewers. The website supplies the interactive livery and visor shader.
    glass = create_material("Ghost shell | web preview", (.39, .24, .65), .15)
    glass.node_tree.nodes["Principled BSDF"].inputs["Alpha"].default_value = .065
    glass.surface_render_method = "BLENDED"
    for obj in helmet:
        # The wireframe and its outline keep their own line material.
        if obj.name not in ("Helmet_Grid", "Helmet_Outline"):
            obj.data.materials[0] = glass
    bpy.ops.export_scene.gltf(
        filepath=str(PUBLIC/"danieloza.glb"),export_format="GLB",
        use_selection=True,export_yup=True,export_texcoords=True,
        export_normals=True,export_materials="EXPORT",export_cameras=False,
        export_lights=False,export_animations=False,use_mesh_edges=True)
    for obj in helmet:
        obj.hide_render = True
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    main()
