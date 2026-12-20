"""Formula 1 helmet, built from parametric cross sections in the portrait's drawing coordinates.

Every surface is a grid of rows (constant height) and columns (constant azimuth around the
helmet axis). The shell's rows and columns are also exported as loose edges: the website draws
them as the pulsing wireframe over the portrait.

Distances are drawing pixels. A point is (x, y, depth): x to the right, y down, depth toward
the viewer. `project` from build_portrait.py turns it into Blender coordinates.
"""

import math
import bmesh
import bpy
from mathutils import Vector

AXIS = 478  # Center line of the helmet.
CROWN, WIDEST = -54, 330  # Top of the shell, and where the dome meets the body.
COLUMNS = 96  # Around the shell. Column 0 is the back, FRONT is the front.
FRONT = COLUMNS // 2
STEP = math.tau / COLUMNS
PORT = (436, 540)  # Eye port, top and bottom.
PORT_HALF = 12  # Half the eye port's width, in columns.
SQUARE = 2.3  # Superellipse exponent of every horizontal cross section.
LIVERY = (CROWN, 920)  # Heights covered by the livery texture, top to bottom.
VISOR_END = 1.48  # Azimuth of the visor pivots, radians from the front.
VISOR_DEPTH = 226  # Visor height at the center line. Its V coordinate counts in these units.
CENTER = Vector((AXIS, 420, 0))  # A point inside the shell, for outward normals.

# Below the dome: height, half width, front depth, rear depth. The chin bar juts forward
# and the sides narrow toward the neck, as on a closed racing helmet.
BODY = [
    (330, 410, 358, 368), (400, 413, 362, 370), (470, 412, 366, 368),
    (540, 404, 376, 358), (620, 384, 396, 336), (700, 358, 404, 304),
    (780, 328, 394, 262), (850, 300, 360, 222), (910, 282, 300, 196),
]


def hermite(rows, y):
    """Smooth curve through the table rows, so the silhouette has no kinks."""
    keys = [row[0] for row in rows]
    y = min(max(y, keys[0]), keys[-1])
    i = min(len(keys) - 2, max(k for k in range(len(keys)) if keys[k] <= y))

    def slope(k, column):
        a, b = max(k - 1, 0), min(k + 1, len(keys) - 1)
        return (rows[b][column] - rows[a][column]) / (keys[b] - keys[a])

    h = keys[i + 1] - keys[i]
    t = (y - keys[i]) / h
    weights = (2*t**3 - 3*t**2 + 1, t**3 - 2*t**2 + t, -2*t**3 + 3*t**2, t**3 - t**2)
    return tuple(
        weights[0] * rows[i][c] + weights[1] * h * slope(i, c)
        + weights[2] * rows[i + 1][c] + weights[3] * h * slope(i + 1, c)
        for c in range(1, len(rows[0]))
    )


def section(y):
    """Half width, front depth and rear depth of the cross section at height y."""
    if y >= WIDEST:
        return hermite(BODY, y)
    lift = (WIDEST - y) / (WIDEST - CROWN)
    # A slightly boxy dome: flatter on top than a sphere.
    k = math.sqrt(max(0.0, 1 - lift * lift)) ** 0.82
    return tuple(value * k for value in BODY[0][1:])


def power(t, square=SQUARE):
    return math.copysign(abs(t) ** (2 / square), t)


def smoothstep(a, b, x):
    t = min(max((x - a) / (b - a), 0.0), 1.0)
    return t * t * (3 - 2 * t)


def surface(u, y):
    """Point on the shell. u is the azimuth: 0 at the front, positive toward +x."""
    width, front, rear = section(y)
    c = math.cos(u)
    if c > 0:
        depth = front
        # Seen from above, the chin bar narrows to a rounded point.
        square = SQUARE - 0.55 * smoothstep(560, 780, y)
    else:
        # The rear spoiler: a ridge across the back of the crown.
        depth = rear + 30 * math.exp(-((y - 190) / 30) ** 2) * (-c) ** 6
        square = SQUARE
    return Vector((AXIS + width * power(math.sin(u), square), y, depth * power(c, square)))


def outward(u, y):
    p = surface(u, y)
    normal = (surface(u + 1e-3, y) - surface(u - 1e-3, y)).cross(
        surface(u, y + 0.5) - surface(u, y - 0.5))
    if normal.length < 1e-9:
        return Vector((0, -1, 0))
    normal.normalize()
    return normal if normal.dot(p - CENTER) > 0 else -normal


def lift(u, y, distance):
    return surface(u, y) + outward(u, y) * distance


def port_closing(u):
    """How far the eye port's top and bottom edges close in toward its rounded ends."""
    a = abs(u) / (PORT_HALF * STEP)
    return 26 * a**6 if a <= 1 else 26 * math.exp(-((a - 1) * 4) ** 2)


def hem(u):
    """Bottom edge: lowest under the chin, highest at the back of the neck."""
    c = math.cos(u)
    return 862 + (38 * c * c if c > 0 else -42 * c * c)


def shell_rows():
    """Height of every grid row as a function of azimuth, from the crown to the hem."""
    crown = [
        lambda u, k=k: WIDEST - (WIDEST - CROWN) * math.cos(k / 26 * math.pi / 2)
        for k in range(26)
    ]
    above = [
        lambda u, i=i: WIDEST + (PORT[0] - WIDEST) * i / 5 + port_closing(u) * (i / 5) ** 2
        for i in range(5)
    ]
    port = [
        lambda u, i=i: PORT[0] + port_closing(u)
        + (PORT[1] - PORT[0] - 2 * port_closing(u)) * i / 5
        for i in range(5)
    ]
    below = [
        lambda u, i=i: PORT[1] - port_closing(u) + (hem(u) - PORT[1] + port_closing(u)) * i / 17
        for i in range(18)
    ]
    return crown + above + port + below


ROWS = shell_rows()
PORT_ROWS = (31, 36)  # Indices of the port's top and bottom rows.


def azimuth(column):
    return (column - FRONT) * STEP


def visor_edges(u):
    a = abs(u)
    # The lower edge dips a little in the middle, over the nose.
    bottom = 576 + 10 * (1 - smoothstep(0, 0.55, a)) - 106 * smoothstep(0.75, VISOR_END, a)
    return 360 + 58 * smoothstep(0.70, VISOR_END, a), bottom


def in_port(row, column):
    """Is the grid face below and right of this vertex part of the eye port?"""
    return PORT_ROWS[0] <= row < PORT_ROWS[1] and FRONT - PORT_HALF <= column < FRONT + PORT_HALF


class Builder:
    """Vertices in drawing space, faces with per-corner UVs, and loose edges."""

    def __init__(self):
        self.points, self.faces, self.uvs, self.edges = [], [], [], []

    def vertex(self, point):
        self.points.append(Vector(point))
        return len(self.points) - 1

    def face(self, corners, uvs=None):
        self.faces.append(tuple(corners))
        self.uvs.append(uvs or [(0.0, 0.0)] * len(corners))

    def grid(self, rows, uv=None):
        """Quads between rows of points. Each row is a list of equal length."""
        ids = [[self.vertex(p) for p in row] for row in rows]
        for r in range(len(rows) - 1):
            for c in range(len(rows[0]) - 1):
                corners = (ids[r][c], ids[r + 1][c], ids[r + 1][c + 1], ids[r][c + 1])
                spots = [(r, c), (r + 1, c), (r + 1, c + 1), (r, c + 1)]
                self.face(corners, [uv(*s) for s in spots] if uv else None)

    def build(self, name, project, material, collection):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([project(*p) for p in self.points], self.edges, self.faces)
        mesh.update()
        if self.faces:
            layer = mesh.uv_layers.new(name="Livery")
            for polygon, uvs in zip(mesh.polygons, self.uvs):
                for loop, value in zip(polygon.loop_indices, uvs):
                    layer.data[loop].uv = value
            mesh.shade_smooth()
            face_out(mesh, project)
        mesh.materials.append(material)
        obj = bpy.data.objects.new(name, mesh)
        collection.objects.link(obj)
        obj.display_type = "WIRE"
        return obj


def face_out(mesh, project):
    """Turn every face of the mesh outward, away from the inside of the helmet."""
    inside = Vector(project(*CENTER))
    votes = sum(
        1 if polygon.normal.dot(polygon.center - inside) > 0 else -1 for polygon in mesh.polygons)
    if votes < 0:
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()


def material(name, color, metallic=0.0, roughness=0.3, alpha=1.0, coat=0.0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, alpha)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    shader.inputs["Coat Weight"].default_value = coat
    if alpha < 1:
        shader.inputs["Alpha"].default_value = alpha
        mat.surface_render_method = "BLENDED"
    return mat


def shell(rows):
    """The painted shell, with the eye port left open."""
    out = Builder()
    pole = out.vertex(surface(0, CROWN))
    ids = {}
    for r in range(1, len(rows)):
        for c in range(COLUMNS):
            ids[r, c] = out.vertex(surface(azimuth(c), rows[r](azimuth(c))))

    def uv(r, c):
        y = CROWN if r == 0 else rows[r](azimuth(c))
        return (c / COLUMNS, 1 - (y - LIVERY[0]) / (LIVERY[1] - LIVERY[0]))

    for c in range(COLUMNS):
        out.face((pole, ids[1, c], ids[1, (c + 1) % COLUMNS]),
                 [((c + 0.5) / COLUMNS, 1.0), uv(1, c), uv(1, c + 1)])
    for r in range(1, len(rows) - 1):
        for c in range(COLUMNS):
            if in_port(r, c):
                continue
            n = (c + 1) % COLUMNS
            out.face((ids[r, c], ids[r + 1, c], ids[r + 1, n], ids[r, n]),
                     [uv(r, c), uv(r + 1, c), uv(r + 1, c + 1), uv(r, c + 1)])
    return out


def wire(rows):
    """The shell's rows and columns as lines, floating just above the paint."""
    out = Builder()
    pole = out.vertex(surface(0, CROWN) + Vector((0, -2, 0)))
    ids = {(r, c): out.vertex(lift(azimuth(c), rows[r](azimuth(c)), 2))
           for r in range(1, len(rows)) for c in range(COLUMNS)}
    for r in range(2, len(rows)):
        for c in range(COLUMNS):
            inside = PORT_ROWS[0] < r < PORT_ROWS[1] and in_port(r, c)
            if not inside:
                out.edges.append((ids[r, c], ids[r, (c + 1) % COLUMNS]))
    for c in range(COLUMNS):
        # Fewer columns reach the crown, so the lines do not crowd into a star.
        first = 0 if c % 4 == 0 else 2 if c % 2 == 0 else 5
        for r in range(first, len(rows) - 1):
            top = pole if r == 0 else ids[r, c]
            inside = in_port(r, c) and in_port(r, c - 1)
            if not inside:
                out.edges.append((top, ids[r + 1, c]))
    return out


def port_loop(rows):
    """The eye port's rim, clockwise from its top left corner, as (azimuth, height) pairs."""
    left, right = FRONT - PORT_HALF, FRONT + PORT_HALF
    top, bottom = PORT_ROWS
    loop = [(c, top) for c in range(left, right + 1)]
    loop += [(right, r) for r in range(top + 1, bottom + 1)]
    loop += [(c, bottom) for c in range(right - 1, left - 1, -1)]
    loop += [(left, r) for r in range(bottom - 1, top, -1)]
    return [(azimuth(c), rows[r](azimuth(c))) for c, r in loop]


def visor():
    """Iridium visor over the port. Its top band carries the name strip."""
    out = Builder()
    columns, rows = 48, 10
    grid = []
    for i in range(rows + 1):
        line = []
        for k in range(columns + 1):
            u = VISOR_END * (2 * k / columns - 1)
            top, bottom = visor_edges(u)
            line.append(lift(u, top + (bottom - top) * i / rows, 10))
        grid.append(line)
    # V counts drawing pixels from the top edge, so the name strip keeps one height.
    def uv(i, k):
        top, bottom = visor_edges(VISOR_END * (2 * k / columns - 1))
        return (k / columns, 1 - (bottom - top) * i / rows / VISOR_DEPTH)

    out.grid(grid, uv)
    return out


def visor_outline():
    """The visor's rim and a second line just inside it, as (azimuth, height) loops."""
    loops = []
    for inset in (0, 8):
        loop = []
        end = VISOR_END - inset / 410
        for k in range(49):
            u = end * (2 * k / 48 - 1)
            loop.append((u, visor_edges(u)[0] + inset))
        for k in range(48, -1, -1):
            u = end * (2 * k / 48 - 1)
            loop.append((u, visor_edges(u)[1] - inset))
        loops.append(loop)
    return loops


def ribbon(out, points, normals, width, closed=False):
    """A narrow strip across the surface, so an outline keeps its width on screen."""
    left, right = [], []
    for i, (point, normal) in enumerate(zip(points, normals)):
        before = points[i - 1] if closed or i else point
        after = points[(i + 1) % len(points)] if closed or i + 1 < len(points) else point
        side = normal.cross(after - before).normalized() * width / 2
        left.append(out.vertex(point + side))
        right.append(out.vertex(point - side))
    for i in range(len(points) if closed else len(points) - 1):
        n = (i + 1) % len(points)
        out.face((left[i], right[i], right[n], left[n]))


def trace(out, samples, distance, width, closed=False):
    """Ribbon along (azimuth, height) samples on the shell."""
    ribbon(out, [lift(u, y, distance) for u, y in samples],
           [outward(u, y) for u, y in samples], width, closed)


def disc(out, u, y, radius, base, height, segments=32):
    """Visor pivot: a short bevelled cylinder standing on the shell."""
    center = surface(u, y)
    normal = outward(u, y)
    across = (surface(u + 1e-3, y) - surface(u - 1e-3, y)).normalized()
    up = normal.cross(across)
    rings = [(radius, base), (radius, base + height), (radius - 5, base + height + 4)]
    ids = []
    for size, offset in rings:
        ids.append([
            out.vertex(center + normal * offset
                       + (across * math.cos(a) + up * math.sin(a)) * size)
            for a in (math.tau * s / segments for s in range(segments))
        ])
    hub = out.vertex(center + normal * (base + height + 5))
    for r in range(len(rings) - 1):
        for s in range(segments):
            n = (s + 1) % segments
            out.face((ids[r][s], ids[r + 1][s], ids[r + 1][n], ids[r][n]))
    for s in range(segments):
        out.face((ids[-1][s], hub, ids[-1][(s + 1) % segments]))
    return center, normal, across, up


def circle(center, normal, across, up, radius, offset, segments=40):
    return [center + normal * offset + (across * math.cos(a) + up * math.sin(a)) * radius
            for a in (math.tau * s / segments for s in range(segments))]


def scoop(clear, dark, u0, y0, length=52, width=28, height=13):
    """Clear air intake on the forehead, open toward the front."""
    radius = section(y0)[0]
    rows = []
    for b in range(9):
        t = b / 8
        rows.append([
            lift(u0 + a * width / 2 / radius, y0 + length * (0.5 - t),
                 height * math.sqrt(max(0.0, 1 - a * a)) * (1 - t) ** 0.7)
            for a in (2 * s / 10 - 1 for s in range(11))
        ])
    clear.grid(rows)
    # The dark mouth of the intake.
    mouth = [dark.vertex(p) for p in rows[0]]
    base = dark.vertex(surface(u0, y0 + length / 2))
    for s in range(len(mouth) - 1):
        dark.face((base, mouth[s + 1], mouth[s]))


def build_helmet(project):
    collection = bpy.context.collection
    rows = ROWS
    paint = material("Helmet | pearl white", (0.92, 0.93, 0.96), roughness=0.22, coat=1.0)
    iridium = material("Helmet | iridium visor", (0.05, 0.12, 0.42), metallic=1.0, roughness=0.08)
    rubber = material("Helmet | rubber trim", (0.02, 0.02, 0.026), roughness=0.62)
    clear = material("Helmet | clear polycarbonate", (0.78, 0.88, 1.0), roughness=0.05, alpha=0.45)
    glow = material("Helmet | wireframe", (0.82, 0.78, 1.0))

    trim = Builder()
    for c in range(COLUMNS + 1):
        u = azimuth(c)
        edge = surface(u, hem(u))
        radial = Vector((edge.x - AXIS, 0, edge.z))
        inner = edge - radial.normalized() * 22 + Vector((0, 3, 0))
        outer = lift(u, hem(u), 3) + Vector((0, 5, 0))
        trim.vertex(outer)
        trim.vertex(inner)
    for c in range(COLUMNS):
        a, b = 2 * c, 2 * c + 2
        trim.face((a, a + 1, b + 1, b))
    rim = port_loop(rows)
    first = len(trim.points)
    for u, y in rim:
        trim.vertex(surface(u, y))
        trim.vertex(surface(u, y) - outward(u, y) * 22)
    for k in range(len(rim)):
        a, b = first + 2 * k, first + 2 * ((k + 1) % len(rim))
        trim.face((a, a + 1, b + 1, b))

    intakes = Builder()
    for side in (-1, 1):
        for u0, y0 in ((0.10, 70), (0.24, 122)):
            scoop(intakes, trim, side * u0, y0)
    # Visor lift tab, at the bottom of the visor.
    tab = [[lift(u, 578 + 36 * t, 12 + 14 * t) for u in (-0.075, -0.0375, 0, 0.0375, 0.075)]
           for t in (0, 0.25, 0.5, 0.75, 1)]
    intakes.grid(tab)

    pods = Builder()
    outline = Builder()
    for loop, width in zip(visor_outline(), (6, 3)):
        trace(outline, loop, 13, width, closed=True)
    trace(outline, rim, 3, 4, closed=True)
    trace(outline, [(azimuth(c), hem(azimuth(c))) for c in range(COLUMNS)], 3, 4, closed=True)
    strip = [(u / 20 * 1.1, visor_edges(u / 20 * 1.1)[0] + 46) for u in range(-20, 21)]
    trace(outline, strip, 13, 3)
    for side in (-1, 1):
        frame = disc(pods, side * 1.50, 444, 42, 6, 13)
        for size, width in ((42, 4), (30, 3)):
            ring = circle(*frame, size, 25)
            ribbon(outline, ring, [frame[1]] * len(ring), width, closed=True)

    return [
        shell(rows).build("Helmet_Shell", project, paint, collection),
        visor().build("Helmet_Visor", project, iridium, collection),
        trim.build("Helmet_Trim", project, rubber, collection),
        pods.build("Helmet_Pods", project, rubber, collection),
        intakes.build("Helmet_Intakes", project, clear, collection),
        wire(rows).build("Helmet_Grid", project, glow, collection),
        outline.build("Helmet_Outline", project, glow, collection),
    ]
