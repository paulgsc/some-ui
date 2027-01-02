"""Lists the objects of a Blender scene that go through each other.

It draws nothing. For every picture of a range, and the moments between two, it takes the moved
shapes in world space and finds each pair that cuts, or lies one wholly inside the other. What may
touch is a short list, each with its reason; the README beside this folder says how to run it, what
it finds and what it can't.

    python pass_through.py SCENE --from A --to B --rules rules.json --out result.json [--between 1]
"""

import argparse
import collections
import itertools
import json
import re
import runpy
import sys
import traceback
from pathlib import Path

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector
from mathutils.bvhtree import BVHTree

SURFACES = {"MESH", "CURVE", "FONT", "SURFACE", "META"}
OTHER_SHAPES = {"CURVES", "POINTCLOUD", "VOLUME", "GREASEPENCIL"}
DIRECTIONS = [
    np.array(d) / np.linalg.norm(d) for d in itertools.product((-1, 0, 1), repeat=3) if any(d)
]
# Three directions no modelled edge is likely to lie along; two of the three decide.
RAYS = np.array([(0.3713, 0.2291, 0.8997), (-0.8127, 0.4019, 0.4222), (0.1871, -0.9427, 0.2763)])
SEEN_SAMPLES = 400
# How near counts as touching, as a part of a thing's own size.
HAIR = 1e-5


class CannotCheck(Exception):
    """The check could not run, which is not the same as finding nothing."""


# --- The rules -------------------------------------------------------------------------------


def read_rules(raw, scene):
    """The rules that apply to this scene, refusing a misspelt field or a missing reason."""
    fields = {"notSolid": {"name", "why"}, "allowed": {"a", "b", "by", "why", "scenes"}}
    if set(raw) - set(fields):
        raise CannotCheck(f"rules: unknown {sorted(set(raw) - set(fields))}")
    for kind, known in fields.items():
        for rule in raw.get(kind, []):
            if set(rule) - known or known - {"scenes"} - set(rule) or not rule["why"].strip():
                raise CannotCheck(f"rules: {kind} needs {sorted(known)} with a reason: {rule}")
    for rule in raw.get("allowed", []):
        if not rule["by"] > 0:
            raise CannotCheck(f"rules: an allowed distance is more than 0: {rule}")
    return {
        "notSolid": raw.get("notSolid", []),
        "allowed": [r for r in raw.get("allowed", []) if scene in r.get("scenes", [scene])],
    }


# --- The shapes ------------------------------------------------------------------------------


class Thing:
    """One object as it stands at the moment read: its triangles in world space."""

    def __init__(self, path, root, rules):
        self.path, self.root = path, root
        self.why_not_solid = next(
            (r["why"] for r in rules["notSolid"] if re.search(r["name"], path)), None
        )
        self.v = self.tri = self.before = None
        self.version = 0
        self.on = False

    def take(self, own, v, tri):
        """Sets the shape, `own` being its points before the object's own size; whether it changed."""
        same_faces = self.tri is not None and np.array_equal(self.tri, tri)
        if same_faces and np.array_equal(self.v, v):
            return False
        if not same_faces:
            self.parts, self.part_of, self.closed = pieces(own, tri)
            self.edges_ = None
        self.v, self.tri, self.tree_, self.boxes_ = v, tri, None, None
        self.lo, self.hi = v[tri].min((0, 1)), v[tri].max((0, 1))
        self.version += 1
        return True

    @property
    def tree(self):
        if self.tree_ is None:
            self.tree_ = BVHTree.FromPolygons(
                self.v.tolist(), self.tri.tolist(), all_triangles=True
            )
        return self.tree_

    @property
    def edges(self):
        if self.edges_ is None:
            pairs = self.tri[:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2)
            self.edges_ = np.unique(np.sort(pairs, axis=1), axis=0)
        return self.edges_

    @property
    def boxes(self):
        """The box of each separate piece."""
        if self.boxes_ is None:
            t, n = self.v[self.tri], self.parts
            lo, hi = np.full((n, 3), np.inf), np.full((n, 3), -np.inf)
            np.minimum.at(lo, self.part_of, t.min(1))
            np.maximum.at(hi, self.part_of, t.max(1))
            self.boxes_ = lo, hi
        return self.boxes_


def pieces(v, tri):
    """The separate pieces of a mesh, and which are closed: every edge shared by exactly two faces.

    Tried on the mesh's own vertices first, then with vertices at one place counted as one, since a
    seam is often left open only in the numbering.
    """
    for weld in (False, True):
        t = tri
        if weld:
            scale = max(float(np.ptp(v, 0).max()), 1e-9)
            t = np.unique(np.round(v / scale, 6), axis=0, return_inverse=True)[1].reshape(-1)[tri]
        label = np.arange(t.max() + 1)
        while True:
            new = label.copy()
            np.minimum.at(new, t.ravel(), np.repeat(label[t].min(1), 3))
            new = new[new]
            if np.array_equal(new, label):
                break
            label = new
        names, part_of = np.unique(label[t[:, 0]], return_inverse=True)
        part_of = part_of.reshape(-1)
        real = (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 2] != t[:, 0])
        e = np.sort(t[real][:, [[0, 1], [1, 2], [2, 0]]].reshape(-1, 2), axis=1)
        _, which, count = np.unique(e, axis=0, return_inverse=True, return_counts=True)
        closed = np.ones(len(names), bool)
        closed[np.repeat(part_of[real], 3)[count[which.reshape(-1)] != 2]] = False
        if closed.all():
            break
    return len(names), part_of, closed


def path_of(o):
    names = [o.name_full]
    while o.parent:
        o = o.parent
        names.append(o.name_full)
    return "/".join(reversed(names))


def shown_in(c):
    """The names of the objects a collection, or a view layer's, shows in the render."""
    collection = getattr(c, "collection", c)
    if collection.hide_render or getattr(c, "exclude", False):
        return set()
    return {o.name_full for o in collection.objects}.union(*map(shown_in, c.children))


def hidden_in(collection):
    """The names of the objects an instanced collection holds, however deep, and doesn't draw."""
    inner = {o.instance_collection for o in collection.all_objects} - {None}
    return {o.name_full for o in collection.all_objects}.difference(shown_in(collection)).union(
        *map(hidden_in, inner)
    )


def as_rendered(scene):
    """Blender hands a script the viewport's shapes: make those the render's."""
    scene.render.simplify_subdivision = scene.render.simplify_subdivision_render
    layers = [bpy.context.view_layer.layer_collection]
    while layers:
        layer = layers.pop()
        layer.hide_viewport = False
        layers.extend(layer.children)
    for c in bpy.data.collections:
        c.hide_viewport = False
    for c in bpy.data.curves:
        c.resolution_u = c.render_resolution_u or c.resolution_u
        c.resolution_v = c.render_resolution_v or c.resolution_v
    for o in bpy.data.objects:
        o.hide_viewport = False
        o.show_instancer_for_viewport = o.show_instancer_for_render
        if o.name in bpy.context.view_layer.objects:
            o.hide_set(False)
        for m in o.modifiers:
            m.show_viewport = m.show_render
            if m.type in {"SUBSURF", "MULTIRES"}:
                m.levels = m.render_levels


def read(things, rules, not_read):
    """Reads every shape the render shows now; gives the paths that changed or appeared."""
    dg = bpy.context.evaluated_depsgraph_get()
    shown = shown_in(bpy.context.view_layer.layer_collection)
    seen, changed, present = set(), set(), set()
    for inst in dg.object_instances:
        o = inst.object
        owner = inst.parent if inst.is_instance else o
        present.add(owner.original.name_full)
        if owner.hide_render or owner.original.name_full not in shown or not inst.show_self:
            continue
        number = [str(n) for n in inst.persistent_id if n != 2**31 - 1]
        if inst.is_instance:
            if owner.instance_type == "COLLECTION":
                if o.hide_render or o.original.name_full in hidden_in(owner.instance_collection):
                    continue
            elif owner.type != "MESH" and o.name == owner.name and len(number) == 1:
                continue  # The curve or text itself once more, as a mesh.
        elif o.parent and o.parent.instance_type in {"VERTS", "FACES"}:
            continue  # Only its copies are drawn.
        path = path_of(owner.original)
        if inst.is_instance:
            path += f"/{o.original.name_full}#{'.'.join(number)}"
        while path in seen:
            path += "~"  # A name with a slash in it can spell another object's path.
        if o.type in OTHER_SHAPES:
            not_read.add(path)
        if o.type not in SURFACES:
            continue
        mesh = o.to_mesh()
        if mesh is None or not len(mesh.polygons):
            o.to_mesh_clear()
            continue
        mesh.calc_loop_triangles()
        v = np.empty(len(mesh.vertices) * 3, np.float32)
        mesh.vertices.foreach_get("co", v)
        tri = np.empty(len(mesh.loop_triangles) * 3, np.int32)
        mesh.loop_triangles.foreach_get("vertices", tri)
        o.to_mesh_clear()
        m = np.array(inst.matrix_world)
        own = v.reshape(-1, 3).astype(float)
        v = own @ m[:3, :3].T + m[:3, 3]
        if not np.isfinite(v).all():
            raise CannotCheck(f"{path} has a point that isn't a number")
        if not np.ptp(v, axis=0).any():
            continue  # Scaled to nothing, so not drawn.
        if path not in things:
            top = owner.original
            while top.parent:
                top = top.parent
            things[path] = Thing(path, top.name_full, rules)
        thing = things[path]
        thing.hides = o.visible_camera
        thing.before = (thing.v, thing.tri) if thing.on else None
        if thing.take(own, v, tri.reshape(-1, 3)) or not thing.on:
            changed.add(path)
        seen.add(path)
    for path, thing in things.items():
        thing.on = path in seen
    for o in bpy.context.scene.objects:
        if o.type in SURFACES and o.name_full in shown and not o.hide_render:
            if o.name_full not in present:
                not_read.add(path_of(o))
    return changed


# --- Two shapes ------------------------------------------------------------------------------


def crossings(p, q):
    """Where triangles p and q cut, pair by pair: the two ends of the line each pair shares."""
    ends = np.zeros((2, len(p), 3))
    low, high = np.full(len(p), np.inf), np.full(len(p), -np.inf)
    line = np.cross(*(np.cross(x[:, 1] - x[:, 0], x[:, 2] - x[:, 0]) for x in (p, q)))
    for s, t in ((p, q), (q, p)):
        e1, e2 = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]
        n = np.cross(e1, e2)
        for a, b in ((0, 1), (1, 2), (2, 0)):
            d = s[:, b] - s[:, a]
            den = (d * n).sum(1)
            ok = np.abs(den) > 1e-12 * np.linalg.norm(d, axis=1) * np.linalg.norm(n, axis=1)
            den = np.where(ok, den, 1)
            k = ((t[:, 0] - s[:, a]) * n).sum(1) / den
            at = s[:, a] + k[:, None] * d
            w, nn = at - t[:, 0], np.where(ok, (n * n).sum(1), 1)
            u = (np.cross(w, e2) * n).sum(1) / nn
            g = (np.cross(e1, w) * n).sum(1) / nn
            e = 1e-9
            ok &= (k >= -e) & (k <= 1 + e) & (u >= -e) & (g >= -e) & (u + g <= 1 + e)
            along = (at * line).sum(1)
            first, last = ok & (along < low), ok & (along > high)
            low[first], high[last] = along[first], along[last]
            ends[0][first], ends[1][last] = at[first], at[last]
    return ends[:, np.isfinite(low)]


def cut(a, b, by=None):
    """The lines along which a, moved by `by`, and b cut, and the pieces of each. None if none."""
    va, ta, tree, index = a.v, a.tri, None, None
    if by is not None:
        # Only the faces that can reach b are moved and tested.
        t = a.v[a.tri] + by
        index = np.where(((t.min(1) <= b.hi) & (t.max(1) >= b.lo)).all(1))[0]
        if not len(index):
            return None
        va, ta = a.v + by, a.tri[index]
        used, flat = np.unique(ta, return_inverse=True)
        tree = BVHTree.FromPolygons(
            va[used].tolist(), flat.reshape(-1, 3).tolist(), all_triangles=True
        )
    hits = (tree or a.tree).overlap(b.tree)
    if not hits:
        return None
    hits = np.array(sorted(hits))
    p, q = va[ta[hits[:, 0]]], b.v[b.tri[hits[:, 1]]]
    lines = crossings(p, q)
    if not lines.size:
        lines = np.array([p.mean(1)] * 2)  # They touch without an edge going through.
    mine = hits[:, 0] if index is None else index[hits[:, 0]]
    return lines, set(a.part_of[mine]), set(b.part_of[hits[:, 1]])


def within(point, t):
    """Whether a point is inside the closed surface made of triangles t, by counting crossings."""
    e1, e2, w = t[:, 1] - t[:, 0], t[:, 2] - t[:, 0], point - t[:, 0]
    votes = 0
    for d in RAYS:
        h = np.cross(d, e2)
        den = (e1 * h).sum(1)
        ok = np.abs(den) > 1e-18
        den = np.where(ok, den, 1)
        u = (w * h).sum(1) / den
        r = np.cross(w, e1)
        g, k = (r @ d) / den, (e2 * r).sum(1) / den
        hit = ok & (u >= 0) & (g >= 0) & (u + g <= 1) & (k > 0)
        # The turns count too, so that two closed pieces which overlap don't cancel out.
        votes += int(hit.sum() % 2 == 1 or np.sign(den[hit]).sum() != 0)
    return votes >= 2


def inside(a, b, by=0.0, skip=()):
    """Points of the pieces of a (moved by `by`) that lie wholly inside b, and whether an open b kept it from saying."""
    lo, hi = a.boxes[0] + by, a.boxes[1] + by
    unsure, points = False, []
    for shut in (True, False):
        faces = b.closed[b.part_of] == shut
        if not faces.any():
            continue
        t = b.v[b.tri[faces]]
        near = ((lo >= t.min((0, 1))) & (hi <= t.max((0, 1)))).all(1)
        for part in np.where(near)[0]:
            if part in skip:
                continue
            own = a.v[a.tri[a.part_of == part]].reshape(-1, 3) + by
            if not shut:
                unsure = True
            elif within(own[0], t):
                points.append(own)
    return (np.concatenate(points) if points else None), unsure


def meet(a, b, by=None):
    """`(kind, lines, unsure)`: how a, moved by `by`, and b go through each other, or kind None."""
    hit = cut(a, b, by)
    move = np.zeros(3) if by is None else by
    shared = np.minimum(a.hi + move, b.hi) - np.maximum(a.lo + move, b.lo)
    hair = HAIR * min((a.hi - a.lo).max(), (b.hi - b.lo).max())
    if hit is None and (shared > hair).all():
        # Blender sees no cut where faces lie exactly on each other, as in two copies at one place.
        hit = cut(a, b, move + hair * RAYS[0])
    lines, mine, theirs = hit or (None, (), ())
    in_b, unsure_b = inside(a, b, move, mine)
    # Moving a by `move` is moving b the other way.
    in_a, unsure_a = inside(b, a, -move, theirs)
    if in_b is None and in_a is not None:
        in_b = in_a + move
    if in_b is not None:
        return "inside", np.array([in_b, in_b]), False
    return ("cut" if hit else None), lines, unsure_a or unsure_b


def thickness(thing):
    """How thick it is where it is thinnest: across its largest faces, and its box."""
    t = thing.v[thing.tri]
    n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    size = np.linalg.norm(n, axis=1)
    largest = np.argsort(-size, kind="stable")[:64]
    n = n[largest][size[largest] > 0] / size[largest][size[largest] > 0][:, None]
    return float(
        min(np.ptp(t.reshape(-1, 3) @ n.T, axis=0).min(initial=np.inf), (thing.hi - thing.lo).min())
    )


def comes_free(a, b, distance):
    """Whether a, moved by `distance` in some direction, no longer goes through b at all.

    "unsure" when it only does where an open shape keeps the check from saying it isn't inside.
    """
    small, big = (a, b) if len(a.tri) <= len(b.tri) else (b, a)
    answer = None
    for d in DIRECTIONS:
        kind, _, unsure = meet(small, big, distance * d)
        if kind is None and not unsure:
            return "free"
        if kind is None:
            answer = "unsure"
    return answer


def rigid(old, new):
    """The turn and the shift that best carry the points `old` onto `new`."""
    a, b = old.mean(0), new.mean(0)
    u, _, w = np.linalg.svd((old - a).T @ (new - b))
    turn = u @ np.diag([1, 1, np.sign(np.linalg.det(u @ w))]) @ w
    return turn, b - a @ turn


def way_of(b):
    """How b moved since the moment before, as one turn and one shift."""
    w0, tri0 = b.before
    if np.array_equal(w0, b.v):
        return np.eye(3), np.zeros(3)
    if np.array_equal(tri0, b.tri):
        some = b.tri[:: len(b.tri) // 500 + 1]
        return rigid(w0[some].reshape(-1, 3), b.v[some].reshape(-1, 3))
    was = w0[tri0].reshape(-1, 3)
    return np.eye(3), (b.lo + b.hi - was.min(0) - was.max(0)) / 2


def on_the_way(things, touching):
    """The pairs of different things of which one's way since the moment before came near the other."""
    things = [t for t in things if t.before]
    if not things:
        return
    was = [t.before[0][t.before[1]].reshape(-1, 3) for t in things]
    c0 = np.array([(w.min(0) + w.max(0)) / 2 for w in was])
    c1 = np.array([(t.lo + t.hi) / 2 for t in things])
    far = [
        max(np.ptp(w, 0) @ np.ptp(w, 0), (t.hi - t.lo) @ (t.hi - t.lo)) for w, t in zip(was, things)
    ]
    reach = np.sqrt(far)[:, None] / 2 * 1.01 + touching
    for b in things:
        turn, shift = way_of(b)
        start = c0 @ turn + shift
        near = (np.minimum(start, c1) - reach <= b.hi) & (np.maximum(start, c1) + reach >= b.lo)
        for n in np.where(near.all(1))[0]:
            if things[n].root != b.root:
                yield things[n], b


def may_have_passed(a, b, touching):
    """Whether an edge of a went through b since the moment before, with no cut at either moment.

    Each edge sweeps a surface on its way, straight, as b sees it: it went through where that
    surface cuts b. `touching` is how deep they may touch, when one of the moments has an allowed
    touch: then the way is clear if it is so when moved by that in one direction.
    """
    (v0, tri0), (turn, shift) = a.before, way_of(b)
    if np.array_equal(tri0, a.tri):
        start = v0 @ turn + shift
    else:
        # Its faces are others now: today's shape is taken from where it was.
        was = v0[tri0].reshape(-1, 3) @ turn + shift
        start = a.v + (was.min(0) + was.max(0) - a.lo - a.hi) / 2
    p, q = a.edges.T
    swept = np.stack([start[p], start[q], a.v[q], a.v[p]], axis=1)
    hair = HAIR * min((a.hi - a.lo).max(), (b.hi - b.lo).max())
    room = touching + hair
    swept = swept[((swept.min(1) <= b.hi + room) & (swept.max(1) >= b.lo - room)).all(1)]
    if np.abs(start - a.v).max() <= hair or not len(swept):
        return False
    faces = np.arange(len(swept) * 4).reshape(-1, 4)
    faces = np.concatenate([faces[:, :3], faces[:, [0, 2, 3]]]).tolist()
    return all(
        BVHTree.FromPolygons(
            (swept.reshape(-1, 3) + by).tolist(), faces, all_triangles=True
        ).overlap(b.tree)
        for by in ([touching * d for d in DIRECTIONS] if touching else [np.zeros(3)])
    )


# --- The camera ------------------------------------------------------------------------------


def size_seen(lines, things):
    """About how large, in pixels, the part of the cut the camera sees is; None without a camera."""
    scene = bpy.context.scene
    if scene.camera is None:
        return None
    cam = scene.camera.evaluated_get(bpy.context.evaluated_depsgraph_get())
    eye, ahead = np.array(cam.matrix_world.translation), -np.array(cam.matrix_world.col[2][:3])
    ahead /= np.linalg.norm(ahead)
    r, seen = scene.render, []
    scale = r.resolution_percentage / 100
    # Points at equal steps along all the lines together.
    lines = lines[:, np.lexsort(np.concatenate([lines[0], lines[1]], axis=1).T)]
    ends = np.cumsum(np.linalg.norm(lines[1] - lines[0], axis=1) + 1e-12)
    places = np.linspace(0, ends[-1], SEEN_SAMPLES)
    n = np.minimum(np.searchsorted(ends, places), len(ends) - 1)
    begins = np.concatenate([[0], ends[:-1]])
    part = np.clip((places - begins[n]) / (ends[n] - begins[n]), 0, 1)[:, None]
    for p in lines[0][n] * (1 - part) + lines[1][n] * part:
        x, y, z = world_to_camera_view(scene, cam, Vector(p))
        if not (0 <= x <= 1 and 0 <= y <= 1 and cam.data.clip_start < z < cam.data.clip_end):
            continue
        start = p - ahead * z if cam.data.type == "ORTHO" else eye
        way = np.linalg.norm(p - start)
        # Stop just short: the point itself lies on both surfaces.
        reach, d = way * (1 - 1e-5), (p - start) / way
        lo, hi = np.minimum(start, p), np.maximum(start, p)
        if not any(
            t.hides
            and (t.lo <= hi).all()
            and (t.hi >= lo).all()
            and t.tree.ray_cast(Vector(start), Vector(d), reach)[0] is not None
            for t in things
        ):
            seen.append((x * r.resolution_x * scale, y * r.resolution_y * scale))
    if not seen:
        return 0
    return max(1, round(float(np.linalg.norm(np.ptp(np.array(seen), axis=0)))))


# --- The whole range -------------------------------------------------------------------------


def allowance(a, b, rules):
    """The first rule that allows the touch, and whether an open shape leaves it unsure."""
    for n, r in enumerate(rules["allowed"]):
        for p, q in ((a.path, b.path), (b.path, a.path)):
            if re.search(r["a"], p) and re.search(r["b"], q):
                free = comes_free(a, b, r["by"])
                if free:
                    return n, free == "unsure"
    return None, False


def runs(hits):
    """Splits hits, each starting with the number of its moment, where a moment is missing."""
    for _, run in itertools.groupby(enumerate(hits), lambda h: h[1][0] - h[0]):
        yield [hit for _, hit in run]


def check(first, last, rules, put=None, between=1):
    """Goes through the pictures `first` to `last` of the open scene and gives the result."""
    scene = bpy.context.scene
    if last < first or between < 0:
        raise CannotCheck("the range is empty")
    as_rendered(scene)
    steps = range((last - first) * (between + 1) + 1)
    moments = [
        first + n / (between + 1) if n % (between + 1) else first + n // (between + 1)
        for n in steps
    ]
    things, not_read, kept, before = {}, set(), {}, {}
    found, excused, unsure, passed = {}, {}, set(), {}

    for at, moment in enumerate(moments):
        if put:
            put(moment)
        else:
            scene.frame_set(int(moment // 1), subframe=moment % 1)
        bpy.context.view_layer.update()
        changed = read(things, rules, not_read)
        solid = [t for _, t in sorted(things.items()) if t.on and t.why_not_solid is None]
        lo = np.array([t.lo for t in solid]).reshape(-1, 3)
        hi = np.array([t.hi for t in solid]).reshape(-1, 3)
        now = {}  # How deep each pair that touches at this moment may: None for not at all.
        for i, a in enumerate(solid):
            for j in np.where(((lo[i + 1 :] <= a.hi) & (hi[i + 1 :] >= a.lo)).all(1))[0]:
                b = solid[i + 1 + j]
                if a.root == b.root:
                    continue
                key, state = (a.path, b.path), (a.version, b.version)
                if key not in kept or kept[key][0] != state:
                    kind, lines, open_ = meet(a, b)
                    rule, open_too = allowance(a, b, rules) if kind == "cut" else (None, False)
                    kept[key] = state, kind, lines, open_ or open_too, rule
                _, kind, lines, open_, rule = kept[key]
                if open_:
                    unsure.add(key)
                if kind is None:
                    continue
                if rule is not None:
                    by = rules["allowed"][rule]["by"]
                    now[key] = by
                    thin = min(thickness(a), thickness(b)) < 2 * by
                    excused.setdefault((*key, rule), []).append((at, bool(thin)))
                    continue
                now[key] = None
                length = float(np.linalg.norm(np.ptp(lines.reshape(-1, 3), axis=0)))
                found.setdefault((*key, kind), []).append((at, length, size_seen(lines, solid)))
        largest = max((r["by"] for r in rules["allowed"]), default=0)
        for a, b in on_the_way(solid, largest) if at else ():
            key = tuple(sorted((a.path, b.path)))
            if key in passed or not {a.path, b.path} & changed:
                continue
            touching = now.get(key, 0), before.get(key, 0)
            if None not in touching and may_have_passed(a, b, max(touching)):
                passed[key] = [moments[at - 1], moments[at]]
        before = now

    solids = [t for t in things.values() if t.why_not_solid is None]
    if not solids:
        raise CannotCheck("the render shows nothing solid in this range")
    roots = collections.Counter(t.root for t in solids)
    if len(roots) == 1:
        raise CannotCheck(
            f"everything solid is under one topmost parent, {next(iter(roots))}, and parts of one "
            "thing aren't tested against each other: nothing was checked"
        )

    rows = []
    for (a, b, kind), hits in found.items():
        for run in runs(hits):
            worst = max(run, key=lambda h: (h[2] or 0, h[1]))
            rows.append(
                {
                    "a": a,
                    "b": b,
                    "kind": kind,
                    "first": moments[run[0][0]],
                    "last": moments[run[-1][0]],
                    "length": round(max(h[1] for h in run), 4),
                    "seenPixels": worst[2],
                    "worst": moments[worst[0]],
                }
            )
    not_solid = [t for _, t in sorted(things.items()) if t.why_not_solid is not None]
    return {
        "pictures": [first, last],
        "between": between,
        "found": sorted(rows, key=lambda r: (-(r["seenPixels"] or 0), r["a"], r["b"], r["first"])),
        "notTestedFinelyEnough": [
            {"a": a, "b": b, "between": m} for (a, b), m in sorted(passed.items())
        ],
        "excused": [
            {
                "a": a,
                "b": b,
                "why": rules["allowed"][rule]["why"],
                "first": moments[run[0][0]],
                "last": moments[run[-1][0]],
                "thinnerThanItsAllowance": any(h[1] for h in run),
            }
            for (a, b, rule), hits in sorted(excused.items())
            for run in runs(hits)
        ],
        "notSolid": [{"name": t.path, "why": t.why_not_solid} for t in not_solid],
        "unusedRules": [
            *(r for n, r in enumerate(rules["allowed"]) if n not in {k[2] for k in excused}),
            *(
                r
                for r in rules["notSolid"]
                if not any(re.search(r["name"], t.path) for t in not_solid)
            ),
        ],
        "insideNotTested": [list(k) for k in sorted(unsure)],
        "notRead": sorted(not_read),
        "oneThing": {root: n for root, n in sorted(roots.items()) if n > 1},
    }


def say(result):
    """The result as lines to read."""
    for r in result["found"]:
        seen = {None: "no camera", 0: "hidden"}.get(r["seenPixels"], f"{r['seenPixels']} px seen")
        yield (
            f"FOUND {r['a']} x {r['b']}: {r['kind']}, pictures {r['first']} to {r['last']}, "
            f"length {r['length']}, {seen}, worst {r['worst']}"
        )
    for r in result["notTestedFinelyEnough"]:
        yield f"WARNING not tested finely enough: {r['a']} x {r['b']}, {r['between']} (raise --between)"
    for r in result["excused"]:
        thin = (
            " (LOOK: one is thinner than twice the allowance)"
            if r["thinnerThanItsAllowance"]
            else ""
        )
        yield f"excused {r['a']} x {r['b']}, pictures {r['first']} to {r['last']}: {r['why']}{thin}"
    for r in result["notSolid"]:
        yield f"not solid {r['name']}: {r['why']}"
    for r in result["unusedRules"]:
        yield f"rule never used: {json.dumps(r)}"
    for a, b in result["insideNotTested"]:
        yield f"inside not tested (an open shape): {a} x {b}"
    for name in result["notRead"]:
        yield f"WARNING not read: {name}"
    for name, count in result["oneThing"].items():
        yield f"not tested against each other: the {count} parts of {name}"
    yield f"{len(result['found'])} found"


def main(argv=None):
    ask = argparse.ArgumentParser(
        description="Lists objects of a Blender scene that go through each other."
    )
    ask.add_argument(
        "scene", type=Path, help="a .blend file, or a Python file that builds the scene"
    )
    ask.add_argument("--from", dest="first", type=int, required=True)
    ask.add_argument("--to", dest="last", type=int, required=True)
    ask.add_argument("--rules", type=Path, required=True)
    ask.add_argument("--out", type=Path, required=True)
    ask.add_argument("--between", type=int, default=1, help="moments tested between two pictures")
    args = ask.parse_args(argv)
    try:
        rules = read_rules(json.loads(args.rules.read_text()), args.scene.stem)
        put = None
        if args.scene.suffix == ".blend":
            # Its drivers may be Python, and without them the shapes are wrong.
            bpy.ops.wm.open_mainfile(filepath=str(args.scene.resolve()), use_scripts=True)
        else:
            bpy.ops.wm.read_factory_settings(use_empty=True)
            sys.path.insert(0, str(args.scene.resolve().parent))
            put = runpy.run_path(str(args.scene)).get("put")
        result = check(args.first, args.last, rules, put, args.between)
    except CannotCheck as why:
        print(f"CANNOT CHECK: {why}", file=sys.stderr)
        return 2
    except Exception:
        # Python's own exit code for an error is 1, which here means "something was found".
        traceback.print_exc()
        return 2
    args.out.write_text(json.dumps({"scene": args.scene.stem, **result}, indent=2) + "\n")
    print("\n".join(say(result)))
    return 1 if result["found"] else 0


if __name__ == "__main__":
    sys.exit(main())
