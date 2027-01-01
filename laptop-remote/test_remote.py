import base64
import http.client
import json
import os
import socket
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

    def post(self, path, body, kind="application/json"):
        c = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=5)
        c.request("POST", path, json.dumps(body), {"Content-Type": kind})
        reply = c.getresponse()
        data = json.loads(reply.read())
        c.close()
        return reply.status, data

    def ws(self, token, origin=None):
        host = f"127.0.0.1:{self.server.server_port}"
        sock = socket.create_connection(("127.0.0.1", self.server.server_port), timeout=5)
        self.addCleanup(sock.close)
        sock.sendall((f"GET /ws HTTP/1.1\r\nHost: {host}\r\nOrigin: {origin or 'http://' + host}\r\nUpgrade: websocket\r\n"
                      f"Connection: Upgrade\r\nSec-WebSocket-Key: {base64.b64encode(os.urandom(16)).decode()}\r\n"
                      "Sec-WebSocket-Version: 13\r\n\r\n").encode())
        stream = sock.makefile("rb")
        status = int(stream.readline().split()[1])
        while stream.readline().strip():
            pass

        def ask(message, pieces=1):
            raw, mask = json.dumps(message).encode(), os.urandom(4)
            cut = -(-len(raw) // pieces)
            for n in range(pieces):
                part = raw[n * cut:(n + 1) * cut]
                head = bytes([(0x80 if n == pieces - 1 else 0) | (0 if n else 1)])
                size = bytes([0x80 | len(part)]) if len(part) < 126 else b"\xfe" + len(part).to_bytes(2, "big")
                sock.sendall(head + size + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(part)))

        def hear():
            head = stream.read(2)
            return json.loads(stream.read(head[1]))

        if status == 101:
            ask({"token": token})
        return status, ask, hear, sock

    def test_pair_then_control(self):
        status, data = self.post("/pair", {"pin": "123456"})
        self.assertEqual(status, 200)
        _, ask, hear, _ = self.ws(data["token"])
        self.assertEqual(hear(), {"ready": True})
        ask({"ops": [["move", 5, -3], ["click", "left"], ["key", "volup"]]})
        ask({"ops": [["text", "Привіт " * 40], ["scroll", 0, 99999]]}, pieces=3)
        ask({"ping": 7})
        self.assertEqual(hear(), {"pong": 7})
        self.assertEqual(self.device.calls, [
            ("move", 5, -3), ("button", "left", True), ("button", "left", False),
            ("key", "volup"), ("text", "Привіт " * 40), ("scroll", 0, 3000)])

    def test_socket_requires_token_and_own_origin(self):
        _, ask, hear, _ = self.ws("wrong")
        self.assertEqual(hear(), {"error": "token"})
        self.assertEqual(self.ws(self.remote.token, "http://evil.example")[0], 403)
        self.assertEqual(self.device.calls, [])

    def test_bad_ops_are_rejected(self):
        _, ask, hear, _ = self.ws(self.remote.token)
        hear()
        for ops in (None, [["key", "nope"]], [["__init__"]], [["move", 1]], [["down", "middle"]], [["text", 5]], [[]], [7]):
            ask({"ops": ops})
            self.assertIn("error", hear(), ops)
        self.assertEqual(self.device.calls, [])

    def test_lost_connection_releases_button(self):
        _, ask, hear, sock = self.ws(self.remote.token)
        hear()
        ask({"ops": [["down", "left"]], "ping": 1})
        hear()
        sock.shutdown(socket.SHUT_RDWR)
        for _ in range(50):
            if len(self.device.calls) == 2:
                break
            time.sleep(0.02)
        self.assertEqual(self.device.calls, [("button", "left", True), ("button", "left", False)])

    def test_smoothing_keeps_total_and_lands_before_click(self):
        self.remote.smooth = True
        self.remote.run([["move", 100, -7]])
        self.remote.glide_step()
        self.assertEqual(self.device.calls, [("move", 45, -3)])
        self.remote.run([["click", "left"]])
        self.assertEqual(self.device.calls[1:3], [("move", 55, -4), ("button", "left", True)])
        self.device.calls.clear()
        self.remote.run([["move", -50, 13]])
        while self.remote.glide_step():
            pass
        self.assertEqual([sum(c[i] for c in self.device.calls) for i in (1, 2)], [-50, 13])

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
