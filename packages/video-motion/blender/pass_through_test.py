"""The cases the pass-through check must get right, on small made-up shapes.

No job on GitHub has Blender, so CI doesn't run this. By hand, with the Python that has bpy:

    python pass_through_test.py
"""

import json
import math
import sys
import tempfile
import unittest
from pathlib import Path

import bpy
from mathutils import Matrix

import pass_through

MOVED = (0, 0, 0)


def add(name, v, faces, at=MOVED, parent=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(v, [], faces)
    o = bpy.data.objects.new(name, mesh)
    o.location = at
    o.parent = parent
    bpy.context.scene.collection.objects.link(o)
    return o


def box(name, size, at=MOVED, **more):
    x, y, z = (s / 2 for s in size)
    v = [(a * x, b * y, c * z) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return add(name, v, faces, at, **more)


def grid(name, point, across, along, at=MOVED):
    """A surface from `point(u, v)`, each from 0 to 1. Its seams are left open in the numbering."""
    v = [point(i / (across - 1), j / (along - 1)) for j in range(along) for i in range(across)]
    faces = [
        (j * across + i, j * across + i + 1, (j + 1) * across + i + 1, (j + 1) * across + i)
        for j in range(along - 1)
        for i in range(across - 1)
    ]
    return add(name, v, faces, at)


def ball(name, r, at=MOVED):
    def point(u, v):
        ring = r * math.sin(math.pi * v)
        return (
            ring * math.cos(math.tau * u),
            ring * math.sin(math.tau * u),
            r * math.cos(math.pi * v),
        )

    return grid(name, point, 33, 17, at)


def tube(name, r, length, at=MOVED):
    return grid(
        name,
        lambda u, v: ((v - 0.5) * length, r * math.cos(math.tau * u), r * math.sin(math.tau * u)),
        17,
        40,
        at,
    )


def jar(name):
    """A glass with a wall and a floor .1 thick, 2 tall, open at the top."""
    outline = [(0, 0), (1, 0), (1, 2), (0.9, 2), (0.9, 0.1), (0, 0.1)]

    def point(u, v):
        r, z = outline[round(v * 5)]
        return r * math.cos(math.tau * u), r * math.sin(math.tau * u), z

    return grid(name, point, 33, 6)


def table():
    return box("table", (6, 6, 0.2), (0, 0, -0.1))


def allow(a, b, by):
    return {"allowed": [{"a": a, "b": b, "by": by, "why": "it stands there"}]}


class Cases(unittest.TestCase):
    def setUp(self):
        bpy.ops.wm.read_factory_settings(use_empty=True)

    def check(self, rules=None, put=None, last=4, **more):
        return pass_through.check(
            1, last, pass_through.read_rules(rules or {}, "scene"), put or (lambda i: None), **more
        )

    def found(self, *args, **more):
        r = self.check(*args, **more)
        return [(f["a"], f["b"], f["kind"], f["first"], f["last"]) for f in r["found"]]

    def excused(self, rules):
        r = self.check(rules)
        self.assertEqual(r["found"], [])
        self.assertEqual(r["unusedRules"], [])
        self.assertEqual([e["why"] for e in r["excused"]], ["it stands there"])

    # Must not be reported.

    def test_nothing_touches(self):
        cup = box("cup", (0.5, 0.5, 1), (0, 0, 2))

        def put(i):
            cup.location.x = i / 10

        r = self.check(allow("cup", "table", 0.01), put) if table() else None
        self.assertEqual((r["found"], r["notTestedFinelyEnough"]), ([], []))
        self.assertEqual(len(r["unusedRules"]), 1)

    def test_cup_stands_exactly_on_a_table(self):
        table()
        box("cup", (0.5, 0.5, 1), (0, 0, 0.5))
        self.excused(allow("cup", "table", 0.01))

    def test_plate_pressed_into_a_smaller_table(self):
        box("table", (1, 1, 1), (0, 0, -0.5))
        box("plate", (4, 4, 0.1), (0, 0, 0.048))
        self.excused(allow("plate", "table", 0.01))

    def test_soft_ball_pressed_into_a_table(self):
        table()
        ball("ball", 0.3, (0, 0, 0.292))
        self.excused(allow("ball", "table", 0.01))

    def test_box_lowered_into_an_open_jar(self):
        jar("jar")
        sugar = box("sugar", (0.5, 0.5, 0.5))

        def put(i):
            sugar.location.z = 3 - 0.5 * i

        r = self.check(None, put)
        self.assertEqual((r["found"], r["notTestedFinelyEnough"]), ([], []))

    # Must be reported.

    def test_box_ends_wholly_inside_a_closed_one(self):
        box("big", (2, 2, 2))
        small = box("small", (0.2, 0.2, 0.2))

        def put(i):
            small.location.z = 4 - i

        self.assertEqual(
            self.found(None, put),
            [("big", "small", "cut", 3, 3), ("big", "small", "inside", 3.5, 4)],
        )

    def test_tube_through_a_closed_round_body(self):
        ball("body", 0.5)
        tube("tube", 0.05, 3)
        self.assertEqual(self.found(), [("body", "tube", "cut", 1, 4)])

    def test_ball_deeper_in_a_table_than_allowed(self):
        table()
        ball("ball", 0.3, (0, 0, 0.25))
        self.assertEqual(len(self.found(allow("ball", "table", 0.01))), 1)

    def test_rod_through_a_thin_wall(self):
        box("wall", (0.02, 4, 4))
        box("rod", (3, 0.05, 0.05))
        self.assertEqual(len(self.found()), 1)
        self.assertEqual(len(self.found(allow("rod", "wall", 0.01))), 1)

    def test_tube_through_an_open_sheet(self):
        grid("sheet", lambda u, v: (0, u * 2 - 1, v * 2 - 1), 40, 40)
        tube("tube", 0.03, 2, (0, 0.013, 0.013))
        for by in (0.012, 0.05):
            self.assertEqual(len(self.found(allow("tube", "sheet", by))), 1)

    def test_two_standing_things_overlap_once(self):
        box("one", (1, 1, 1))
        box("two", (1, 1, 1), (0.5, 0.3, 0.2))
        self.assertEqual(self.found(), [("one", "two", "cut", 1, 4)])

    def test_same_size_and_lined_up(self):
        # Their faces lie exactly on each other, which Blender's own test doesn't count.
        for x in (0, 0.5):
            with self.subTest(x):
                self.setUp()
                box("one", (1, 1, 1))
                box("two", (1, 1, 1), (x, 0, 0))
                self.assertEqual(len(self.found()), 1)

    def test_allowance_says_when_it_is_too_large_to_trust(self):
        # Moved by .01, a nail shorter than that is out of the wall, though it goes right through.
        box("wall", (0.004, 2, 2))
        box("nail", (0.014, 0.003, 0.003))
        r = self.check(allow("nail", "wall", 0.01))
        self.assertTrue(r["excused"][0]["thinnerThanItsAllowance"])

    def test_bead_sunk_into_an_open_body_with_an_allowance(self):
        def point(u, v):
            a = math.pi * (0.05 + 0.95 * v)
            return (
                math.sin(a) * math.cos(math.tau * u),
                math.sin(a) * math.sin(math.tau * u),
                math.cos(a),
            )

        grid("body", point, 33, 17)
        box("bead", (0.05, 0.05, 0.05), (0.98, 0, 0))
        r = self.check(allow("bead", "body", 0.01))
        self.assertTrue(r["found"] or r["insideNotTested"])

    def test_names_with_a_slash_are_not_one_thing(self):
        box("cup/1", (1, 1, 1))
        box("cup/2", (1, 1, 1), (0.3, 0.2, 0.1))
        self.assertEqual(len(self.found()), 1)

    def test_bevelled_curve_is_read_once_and_as_finely_as_it_is_drawn(self):
        wire = bpy.data.curves.new("wire", "CURVE")
        wire.dimensions, wire.bevel_depth = "3D", 0.05
        wire.resolution_u, wire.render_resolution_u = 1, 32
        spline = wire.splines.new("BEZIER")
        spline.bezier_points.add(1)
        for p, x, out in ((spline.bezier_points[0], -1, -1), (spline.bezier_points[1], 1, 1)):
            p.co, p.handle_left, p.handle_right = (x, 0, 0), (x, 0, -out * 2), (x, 0, out * 2)
        spline.bezier_points[0].handle_right = (-1, 0, 2)
        spline.bezier_points[1].handle_left = (1, 0, 2)
        bpy.context.scene.collection.objects.link(bpy.data.objects.new("wire", wire))
        box("post", (0.2, 0.2, 0.2), (0, 0, 1.5))
        self.assertEqual(self.found(), [("post", "wire", "cut", 1, 4)])

    def test_thing_that_moves_into_a_table_and_stays(self):
        table()
        foot = box("foot", (0.5, 0.5, 0.5))

        def put(i):
            foot.location.z = max(0.2, 1.2 - 0.5 * i)

        self.assertEqual(self.found(None, put, last=6), [("foot", "table", "cut", 2, 6)])

    def test_thin_thing_an_allowance_would_push_wholly_under(self):
        # Shifted down by .01 a leaf .004 thick no longer cuts the table: it is inside it.
        table()
        box("leaf", (0.3, 0.3, 0.004), (0, 0, -0.05))
        self.assertEqual(self.found(allow("leaf", "table", 0.01))[0][2], "inside")

    # Must warn.

    def test_fast_box_past_a_thin_wall(self):
        for name, turn in (("wall", 0), ("slanted", math.pi / 4)):
            with self.subTest(name):
                self.setUp()
                box(name, (0.02, 4, 4)).rotation_euler.z = turn
                fast = box("fast", (0.2, 0.2, 0.2))

                def put(i):
                    fast.location.x = 2 * i - 4.5

                r = self.check(None, put)
                self.assertEqual(r["found"], [])
                self.assertEqual(
                    [(w["a"], w["b"]) for w in r["notTestedFinelyEnough"]], [("fast", name)]
                )
                self.assertTrue(self.check(None, put, between=99)["found"])

    def test_cup_falls_through_the_table_it_stood_on(self):
        table()
        cup = box("cup", (0.3, 0.3, 0.3))

        def put(i):
            cup.location = (i / 10, 0, 0.15 if i < 3 else -2)

        r = self.check(allow("cup", "table", 0.01), put)
        self.assertEqual(len(r["notTestedFinelyEnough"]), 1)

    def test_crossed_rods_jump_past_each_other(self):
        for rule, high in (({}, 0.75), (allow("one", "two", 0.01), 0.049)):
            bpy.ops.wm.read_factory_settings(use_empty=True)
            slant = 0.1 if high > 0.5 else 0
            one = box("one", (4, 0.05, 0.05))
            one.rotation_euler.y = slant
            box("two", (0.05, 4, 0.05)).rotation_euler.x = slant

            def put(i, high=high):
                one.location.z = high - (i >= 2)

            r = self.check(rule, put, between=0)
            self.assertEqual(len(r["notTestedFinelyEnough"]), 1)

    def test_held_thing_turns_with_what_holds_it(self):
        hand = box("hand", (1, 1, 0.2))
        cup = box("cup", (0.3, 0.3, 0.3))

        def put(i):
            turn = Matrix.Rotation(i * 0.7, 4, "X")
            hand.matrix_world = turn
            cup.matrix_world = turn @ Matrix.Translation((0.3, 0.3, 0.245))

        r = self.check(allow("cup", "hand", 0.01), put, between=0)
        self.assertEqual((r["found"], r["notTestedFinelyEnough"]), ([], []))

    def test_open_box_that_grows_from_nothing_stays_open(self):
        bowl = box("bowl", (2, 2, 2))
        bowl.data.clear_geometry()
        bowl.data.from_pydata(
            [(x, y, z) for z in (-1, 1) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))],
            [],
            [(0, 3, 2, 1), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)],
        )
        box("ball", (0.2, 0.2, 0.2), (0, 0, 0.5))

        def put(i):
            bowl.scale = [max(0, i - 1)] * 3

        r = self.check({}, put, between=0)
        self.assertEqual(r["found"], [])
        self.assertTrue(r["insideNotTested"])

    def test_collection_in_a_collection(self):
        inner, outer = (bpy.data.collections.new(n) for n in ("inner", "outer"))
        cube = box("cube", (1, 1, 1))
        bpy.context.scene.collection.objects.unlink(cube)
        inner.objects.link(cube)
        for name, of, into in (
            ("one", inner, outer),
            ("two", outer, bpy.context.scene.collection),
        ):
            o = bpy.data.objects.new(name, None)
            o.instance_type, o.instance_collection = "COLLECTION", of
            into.objects.link(o)
        box("wall", (3, 3, 0.1))
        box("other", (1, 1, 1), (9, 0, 0))
        self.assertEqual(len(self.found()), 1)
        cube.hide_render = True
        self.assertEqual(self.found(), [])

    def test_setting_a_cup_down_is_no_warning(self):
        table()
        cup = box("cup", (0.3, 0.3, 0.3))

        def put(i):
            cup.location = (i / 10, 0, max(0.145, 1.5 - i / 2))

        r = self.check(allow("cup", "table", 0.01), put)
        self.assertEqual((r["found"], r["notTestedFinelyEnough"]), ([], []))

    # What else it says.

    def test_camera_sees_a_cut_or_does_not(self):
        camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
        bpy.context.scene.collection.objects.link(camera)
        bpy.context.scene.camera = camera
        camera.location = (0, -5, 3)
        camera.rotation_euler.x = math.atan2(5, 3)
        table()
        box("post", (0.2, 0.2, 1))
        self.assertGreater(self.check()["found"][0]["seenPixels"], 20)
        r = self.check()["found"][0]
        self.assertLess(r["seenPixels"], 1000)
        box("screen", (8, 0.1, 8), (0, -4, 2))
        self.assertEqual(self.check()["found"][0]["seenPixels"], 0)

    def test_what_is_not_solid_is_named_and_left_out(self):
        table()
        box("steam", (1, 1, 1))
        box("cup", (0.2, 0.2, 0.2), (2, 0, 0.5))
        r = self.check({"notSolid": [{"name": "steam", "why": "steam is air"}]})
        self.assertEqual(r["found"], [])
        self.assertEqual(r["notSolid"], [{"name": "steam", "why": "steam is air"}])

    def test_one_topmost_parent_is_refused(self):
        root = box("room", (1, 1, 1))
        box("cup", (1, 1, 1), parent=root)
        with self.assertRaisesRegex(pass_through.CannotCheck, "room"):
            self.check()

    def test_hidden_from_the_render_is_left_out_and_appearing_is_tested(self):
        table()
        cup = box("cup", (0.5, 0.5, 0.5))

        def put(i):
            cup.hide_render = i < 3

        self.assertEqual(self.found(None, put), [("cup", "table", "cut", 3, 4)])


class Command(unittest.TestCase):
    """The command itself: both kinds of scene, the file it writes and its exit codes."""

    def test_python_scene_twice_and_a_blend_file(self):
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            (folder / "rules.json").write_text("{}")
            (folder / "dip.py").write_text(
                f"import sys\nsys.path.insert(0, {str(Path(__file__).parent)!r})\n"
                "from pass_through_test import box, table\n"
                "table()\nfoot = box('foot', (.5, .5, .5), (0, 0, 2))\n"
                "def put(i):\n    foot.location.z = 2 - i / 2\n"
            )

            def run(scene, out, last="4"):
                code = pass_through.main(
                    [str(folder / scene), "--from", "1", "--to", last]
                    + ["--rules", str(folder / "rules.json"), "--out", str(folder / out)]
                )
                return code, (folder / out).read_bytes() if code < 2 else None

            first = run("dip.py", "1.json")
            self.assertEqual(first[0], 1)
            self.assertEqual(run("dip.py", "2.json"), first)
            self.assertEqual(run("dip.py", "3.json", "2")[0], 0)

            foot = bpy.data.objects["foot"]
            for picture, z in ((1, 1.5), (4, 0)):
                foot.location.z = z
                foot.keyframe_insert("location", frame=picture)
            bpy.ops.wm.save_as_mainfile(filepath=str(folder / "dip.blend"))
            code, out = run("dip.blend", "4.json")
            self.assertEqual(code, 1)
            self.assertEqual(json.loads(out)["found"][0]["last"], 4)

            for broken in ('{"alowed": []}', "{"):
                (folder / "rules.json").write_text(broken)
                self.assertEqual(run("dip.py", "5.json")[0], 2)


if __name__ == "__main__":
    sys.exit(unittest.main(verbosity=2))
