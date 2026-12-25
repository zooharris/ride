"""Tests of make_pictures.py with a stand-in for OpenAI on this computer. Run: python3 -B tools/pictures-kit/test_make_pictures.py <kit folder>"""
import base64, http.server, json, os, shutil, subprocess, sys, tempfile, threading, unittest
KIT = sys.argv.pop(1)
KEY = "sk-test-NOT-A-KEY-123"


class StandIn(http.server.BaseHTTPRequestHandler):
    seen, script = [], []

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        StandIn.seen.append((self.headers["Authorization"], body))
        code = StandIn.script.pop(0) if StandIn.script else 200
        if code == 200:
            answer = {"data": [{"b64_json": body["images"][0]["image_url"].split(",", 1)[1]}], "usage": {"input_tokens": 3400, "input_tokens_details": {"image_tokens": 2600, "text_tokens": 800}, "output_tokens": 1756, "total_tokens": 5156}}
        elif code == 402:
            code, answer = 429, {"error": {"code": "insufficient_quota", "message": "You exceeded your current quota"}}
        else:
            answer = {"error": {"code": "x", "message": "refused, key %s" % KEY}}
        raw = json.dumps(answer).encode()
        self.send_response(code); self.send_header("Content-Length", str(len(raw))); self.end_headers(); self.wfile.write(raw)

    def log_message(self, *a):
        pass


class Kit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), StandIn)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()

    def setUp(self):
        StandIn.seen, StandIn.script = [], []
        self.d = tempfile.mkdtemp(); self.addCleanup(shutil.rmtree, self.d)
        for n in ("pose", "sheet"):
            shutil.copytree(os.path.join(KIT, n), os.path.join(self.d, n), ignore=shutil.ignore_patterns("landscape"))
        for n in ("make_pictures.py", "manifest.json"):
            shutil.copy(os.path.join(KIT, n), self.d)

    def go(self, *args, say="", key=KEY):
        env = dict(os.environ, ANTOGO_PICTURES_TEST_ADDRESS="http://127.0.0.1:%d/v1/images/edits" % self.server.server_port, ANTOGO_PICTURES_TEST_PATIENCE="0.001", OPENAI_API_KEY=key, NO_PROXY="127.0.0.1", no_proxy="127.0.0.1")
        r = subprocess.run([sys.executable, "-B", os.path.join(self.d, "make_pictures.py"), *args], input=say, capture_output=True, text=True, env=env)
        self.assertNotIn(KEY, r.stdout + r.stderr); self.assertNotIn("Traceback", r.stderr)
        return r.stdout

    def files(self, folder):
        return sorted(f for f in os.listdir(os.path.join(self.d, folder)) if f.endswith(".png"))

    def text(self):
        out = ""
        for root, _, fs in os.walk(self.d):
            for f in fs:
                if f.endswith((".csv", ".json")): out += open(os.path.join(root, f), encoding="utf-8").read()
        return out

    def test_whole_way(self):
        self.assertIn("Nothing was sent", self.go(say="no\n")); self.assertEqual(StandIn.seen, [])
        out = self.go(say="yes\n2\n1\nyes\n")
        self.assertIn("Expected cost: about $", out); self.assertIn("real cost of this picture: $0.0", out)
        self.assertEqual(self.files("accepted"), ["sheet-man.png", "sheet-woman.png"])
        self.assertEqual(len(self.files("returned")), 4 + 10); self.assertEqual(len(StandIn.seen), 6 + 10)
        auth, first = StandIn.seen[0]
        self.assertEqual(auth, "Bearer " + KEY); self.assertEqual((first["size"], first["background"], first["quality"]), ("1536x1024", "opaque", "max"))
        start = StandIn.seen[6][1]
        self.assertEqual((start["size"], start["background"], len(start["images"]), start["model"]), ("1024x1024", "transparent", 2, "gpt-image-2.6-sunburst"))
        self.assertIn("fully transparent", start["prompt"]); self.assertNotIn("{BACKGROUND}", start["prompt"]); self.assertNotIn("magenta", start["prompt"])
        # Nothing is made twice, and the later pictures wait for the accepted start.
        n = len(StandIn.seen); self.assertIn("Accept the good ones", self.go()); self.assertEqual(len(StandIn.seen), n)
        self.go("redo", "bw-squat-a", "the heels are lifted"); self.assertEqual(self.files("rejected"), ["bw-squat-a-1.png"])
        self.go(say="yes\n"); self.assertIn("the heels are lifted", StandIn.seen[-1][1]["prompt"])
        self.go("accept", "all"); before = {f: open(os.path.join(self.d, "accepted", f), "rb").read() for f in self.files("accepted")}
        self.assertIn("never replace", self.go("redo", "bw-squat-a"))
        n = len(StandIn.seen); out = self.go(say="yes\n"); self.assertIn("ready to be checked", out); self.assertEqual(len(StandIn.seen), n + 18); self.assertEqual(len(StandIn.seen[-1][1]["images"]), 3)
        self.go("accept", "all"); self.assertIn("Everything is made", self.go())
        for f, b in before.items(): self.assertEqual(open(os.path.join(self.d, "accepted", f), "rb").read(), b)
        self.assertNotIn(KEY, self.text())
        # What was accepted is what the stand-in returned: the pose guide itself.
        self.assertEqual(open(os.path.join(self.d, "accepted", "pushup-b.png"), "rb").read(), open(os.path.join(self.d, "pose", "pushup-finish.png"), "rb").read())

    def test_stops_and_goes_on(self):
        StandIn.script = [200, 200, 402]
        self.assertIn("no credit left", self.go(say="yes\n")); self.assertEqual(len(self.files("returned")), 2)
        self.assertIn("To make now: 4 pictures", self.go(say="yes\n"))

    def test_tries_again_when_busy(self):
        StandIn.script = [429, 500]; self.assertIn("trying again", self.go(say="yes\n")); self.assertEqual(len(self.files("returned")), 6)

    def test_bad_key_and_no_key(self):
        StandIn.script = [401]; self.assertIn("did not accept the key", self.go(say="yes\n")); self.assertEqual(len(StandIn.seen), 1)
        self.assertIn("could not find your OpenAI key", self.go(say="yes\n", key=""))

    def test_three_refusals_in_a_row(self):
        StandIn.script = [400, 400, 400]; self.assertIn("Three pictures in a row", self.go(say="yes\n")); self.assertEqual(self.files("returned"), [])

    def test_a_picture_made_by_hand_counts(self):
        self.go("status"); [shutil.copy(os.path.join(self.d, "sheet", "today-%s.png" % w), os.path.join(self.d, "accepted", "sheet-%s.png" % w)) for w in ("woman", "man")]
        shutil.copy(os.path.join(self.d, "pose", "plank-start.png"), os.path.join(self.d, "returned", "plank-a.png"))
        self.assertIn("To make now: 9 pictures", self.go(say="no\n"))

    def test_practice_sends_nothing(self):
        out = self.go("practice", say="yes\n1\n1\nyes\nyes\nyes\n", key=""); self.assertEqual(StandIn.seen, []); self.assertIn("nothing is charged", out)
        self.assertEqual(len(self.files("practice/returned")), 4 + 18); self.assertFalse(os.path.exists(os.path.join(self.d, "accepted")))


unittest.main()
