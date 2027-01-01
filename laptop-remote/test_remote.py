import http.client
import json
import tempfile
import threading
import time
import unittest
from pathlib import Path

import remote as r


class Recorder:
    def __init__(self):
        self.calls = []

    def __getattr__(self, name):
        return lambda *args: self.calls.append((name, *args))


class RemoteTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.device = Recorder()
        self.remote = r.Remote(self.device, Path(self.dir.name) / "x" / "token.txt", pin="123456")
        self.server = r.Server(("127.0.0.1", 0), r.make_handler(self.remote))
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.dir.cleanup()

    def post(self, path, body, token="", kind="application/json"):
        c = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=5)
        c.request("POST", path, json.dumps(body), {"Content-Type": kind, "X-Token": token})
        reply = c.getresponse()
        data = json.loads(reply.read())
        c.close()
        return reply.status, data

    def test_pair_then_control(self):
        status, data = self.post("/pair", {"pin": "123456"})
        self.assertEqual(status, 200)
        ops = [["move", 5, -3], ["click", "left"], ["key", "volup"], ["text", "Привіт"], ["scroll", 0, 99999]]
        self.assertEqual(self.post("/do", {"ops": ops}, data["token"])[0], 200)
        self.assertEqual(self.device.calls, [
            ("move", 5, -3), ("button", "left", True), ("button", "left", False),
            ("key", "volup"), ("text", "Привіт"), ("scroll", 0, 3000)])

    def test_requires_token_and_json(self):
        self.assertEqual(self.post("/do", {"ops": [["lock"]]})[0], 401)
        self.assertEqual(self.post("/do", {"ops": [["lock"]]}, self.remote.token, "text/plain")[0], 415)
        self.assertEqual(self.device.calls, [])

    def test_bad_ops_are_rejected(self):
        for ops in (None, [["key", "nope"]], [["__init__"]], [["move", 1]], [["down", "middle"]], [["text", 5]], [[]], [7]):
            self.assertEqual(self.post("/do", {"ops": ops}, self.remote.token)[0], 400, ops)
        self.assertEqual(self.device.calls, [])

    def test_pin_lockout(self):
        codes = [self.post("/pair", {"pin": "000000"})[0] for _ in range(5)]
        self.assertEqual(codes, [403] * 4 + [429])
        self.assertEqual(self.post("/pair", {"pin": "123456"})[0], 429)
        self.remote.locked_until = 0
        self.assertEqual(self.post("/pair", {"pin": self.remote.pin})[0], 200)
        self.assertNotEqual(self.remote.pin, "123456")

    def get_pc(self, host):
        c = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=5)
        c.request("GET", "/pc", headers={"Host": host})
        reply = c.getresponse()
        body = reply.read().decode()
        c.close()
        return reply.status, body

    def test_pc_page_only_for_this_pc(self):
        status, body = self.get_pc("127.0.0.1:8765")
        self.assertEqual(status, 200)
        self.assertIn("123456", body)
        status, body = self.get_pc("evil.example:8765")
        self.assertEqual(status, 404)
        self.assertNotIn("123456", body)

    def test_stop(self):
        self.assertEqual(self.post("/stop", {}, kind="text/plain")[0], 415)
        self.assertTrue(r.is_running(self.server.server_port))
        self.assertEqual(self.post("/stop", {})[0], 200)

    def test_token_survives_restart(self):
        self.assertEqual(r.Remote(self.device, self.remote.token_file).token, self.remote.token)

    def test_up_without_down_is_ignored(self):
        self.remote.run([["up", "right"], ["down", "left"], ["up", "left"], ["up", "left"]])
        self.assertEqual(self.device.calls, [("button", "left", True), ("button", "left", False)])

    def test_held_button_released_when_phone_disappears(self):
        self.remote.run([["down", "left"]])
        self.remote.release_stale()
        self.assertEqual(self.device.calls, [("button", "left", True)])
        self.remote.last_seen = time.monotonic() - r.RELEASE_AFTER - 1
        self.remote.release_stale()
        self.assertEqual(self.device.calls[-1], ("button", "left", False))


if __name__ == "__main__":
    unittest.main()
