"""Parametric open racing helmet. Coordinates match the portrait drawing."""

import math
import bpy


def build_helmet(project):
    # Each cross section gives height, width-radius, front/back depth and
    # the extra drop at the center of the face. The visor leaves the eyes open.
    crown = [
        (-49, 4, 4, 4, 0), (-45, 59, 63, 63, 0),
        (-28, 135, 120, 139, 0), (0, 195, 175, 202, 0),
        (45, 253, 232, 253, 0), (102, 300, 270, 291, 0),
        (178, 341, 313, 324, 0), (260, 363, 338, 348, 0),
        (325, 376, 354, 356, -28), (361, 380, 363, 357, -27),
        (376, 380, 368, 357, -25),
    ]
    jaw = [
        (586, 381, 404, 332, 174), (598, 381, 405, 332, 177),
        (652, 374, 400, 314, 160), (711, 354, 392, 293, 141),
        (760, 334, 372, 264, 125), (808, 304, 345, 222, 113),
        (837, 273, 310, 184, 104), (844, 265, 300, 166, 103),
    ]
    sides = [crown[-1], (448, 387, 382, 350, 0),
             (522, 388, 390, 345, 72), jaw[0]]
    visor = [
        crown[-1], (397, 382, 378, 357, -27), (452, 387, 395, 350, -10),
        (488, 389, 411, 348, 36), (527, 389, 416, 345, 90),
        (560, 387, 411, 340, 139), jaw[0],
    ]
    center = 478
    segments = 96
    material = bpy.data.materials.new("Helmet | luminous filaments")
    material.diffuse_color = (.46, .33, .85, .3)
    material.use_nodes = True
    tree = material.node_tree
    wire = tree.nodes.new("ShaderNodeWireframe")
    wire.inputs["Size"].default_value = .0017
    transparent = tree.nodes.new("ShaderNodeBsdfTransparent")
    colored = tree.nodes.new("ShaderNodeEmission")
    colored.inputs[0].default_value = (.31, .23, .62, 1)
    mix = tree.nodes.new("ShaderNodeMixShader")
    tree.links.new(wire.outputs[0], mix.inputs[0])
    tree.links.new(transparent.outputs[0], mix.inputs[1])
    tree.links.new(colored.outputs[0], mix.inputs[2])
    tree.links.new(mix.outputs[0], tree.nodes["Material Output"].inputs[0])

    def shell(name, rows, first=0, last=segments):
        vertices = []
        faces = []
        uvs = []
        width = last - first + 1
        for row, (a, b) in enumerate(zip(rows, rows[1:])):
            steps = max(1, round((b[0] - a[0]) / 26))
            for step in range(steps + 1):
                if row and step == 0:
                    continue
                y, radius, front, rear, drop = (
                    start + (end - start) * step / steps for start, end in zip(a, b)
                )
                for index in range(first, last + 1):
                    theta = index * math.tau / segments
                    face = math.cos(theta)
                    x = center + radius * math.sin(theta)
                    z = face * (front if face > 0 else rear)
                    level = y + max(0, face) ** 2 * drop
                    vertices.append(project(x, level, z))
                    # An unwrapped dome and a separate visor parameterization
                    # let painted stripes follow the curved face opening.
                    height = (level + 49) / 1000
                    if name == "Helmet_Visor":
                        height = (y - rows[0][0]) / (rows[-1][0] - rows[0][0])
                    uvs.append((index / segments - 0.5, 1 - height))
                    v = len(vertices) - 1
                    if v >= width and index > first:
                        faces.append((v - width - 1, v - 1, v, v - width))
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(vertices, [], faces)
        mesh.update()
        uv = mesh.uv_layers.new(name="Livery")
        for poly in mesh.polygons:
            poly.use_smooth = True
            for loop in poly.loop_indices:
                uv.data[loop].uv = uvs[mesh.loops[loop].vertex_index]
        # Align the front of the wrap with U=0.5.
        for point in uv.data:
            if point.uv.x < 0:
                point.uv.x += 1
        for poly in mesh.polygons:
            if max(uv.data[loop].uv.x for loop in poly.loop_indices) > .95:
                for loop in poly.loop_indices:
                    if uv.data[loop].uv.x < .05:
                        uv.data[loop].uv.x += 1
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        obj.display_type = "WIRE"
        mesh.materials.append(material)
        return obj

    return [
        shell("Helmet_Crown", crown),
        shell("Helmet_Jaw", jaw),
        shell("Helmet_Temples", sides, 18, segments - 18),
        shell("Helmet_Visor", visor, -18, 18),
    ]
