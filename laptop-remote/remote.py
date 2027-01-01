"""Пульт для ноутбука: телефон відкриває сторінку в браузері й керує Windows.

Без сторонніх бібліотек. Запуск: start.bat або `py remote.py`.
  --background  працювати без вікна; адресу й PIN показує сторінка на самому ноутбуці
  --quiet       разом із --background: не відкривати сторінку (для автозапуску)
  --port N      інший порт (типово 8765)
  --reset       забути всі спарені телефони
"""
import argparse
import base64
import hashlib
import hmac
import ipaddress
import json
import os
import secrets
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
MAX_BODY = 64 * 1024
MAX_OPS = 500
MAX_TEXT = 5000
PIN_TRIES = 5
PIN_LOCK_SECONDS = 60
SMOOTH_STEP = 0.007  # с між дрібними кроками курсора
RELEASE_AFTER = 8  # с без зв'язку, після яких відпускаємо затиснуту кнопку миші

# Назва -> послідовність віртуальних клавіш Windows (остання натискається з модифікаторами)
KEYS = {
    "playpause": [0xB3], "next": [0xB0], "prev": [0xB1], "mute": [0xAD],
    "volup": [0xAF], "voldown": [0xAE],
    "left": [0x25], "up": [0x26], "right": [0x27], "down": [0x28],
    "enter": [0x0D], "esc": [0x1B], "space": [0x20], "tab": [0x09], "backspace": [0x08],
    "f5": [0x74], "b": [0x42], "f": [0x46],
    "alttab": [0x12, 0x09], "desktop": [0x5B, 0x44],
}
EXTENDED = {0x25, 0x26, 0x27, 0x28, 0x5B, 0xAD, 0xAE, 0xAF, 0xB0, 0xB1, 0xB3}
BUTTONS = {"left": (0x0002, 0x0004), "right": (0x0008, 0x0010)}


class WindowsInput:
    """Миша й клавіатура через SendInput."""

    def __init__(self):
        import ctypes
        from ctypes import wintypes

        pointer = ctypes.c_size_t

        class Mouse(ctypes.Structure):
            _fields_ = [("dx", wintypes.LONG), ("dy", wintypes.LONG), ("data", wintypes.DWORD),
                        ("flags", wintypes.DWORD), ("time", wintypes.DWORD), ("extra", pointer)]

        class Keyboard(ctypes.Structure):
            _fields_ = [("vk", wintypes.WORD), ("scan", wintypes.WORD), ("flags", wintypes.DWORD),
                        ("time", wintypes.DWORD), ("extra", pointer)]

        class Payload(ctypes.Union):
            _fields_ = [("mi", Mouse), ("ki", Keyboard)]

        class Input(ctypes.Structure):
            _fields_ = [("type", wintypes.DWORD), ("u", Payload)]

        self.ctypes, self.Mouse, self.Keyboard = ctypes, Mouse, Keyboard
        self.Payload, self.Input = Payload, Input
        self.user32 = ctypes.WinDLL("user32", use_last_error=True)
        self.user32.SendInput.argtypes = [wintypes.UINT, ctypes.POINTER(Input), ctypes.c_int]
        self.user32.SendInput.restype = wintypes.UINT

    def _send(self, items):
        if items:
            array = (self.Input * len(items))(*items)
            self.user32.SendInput(len(items), array, self.ctypes.sizeof(self.Input))

    def _mouse(self, flags, dx=0, dy=0, data=0):
        return self.Input(0, self.Payload(mi=self.Mouse(dx, dy, data & 0xFFFFFFFF, flags, 0, 0)))

    def _key(self, vk, scan, flags):
        return self.Input(1, self.Payload(ki=self.Keyboard(vk, scan, flags, 0, 0)))

    def move(self, dx, dy):
        self._send([self._mouse(0x0001, dx, dy)])

    def scroll(self, dx, dy):
        if dy:
            self._send([self._mouse(0x0800, data=dy)])
        if dx:
            self._send([self._mouse(0x1000, data=dx)])

    def button(self, name, pressed):
        self._send([self._mouse(BUTTONS[name][0 if pressed else 1])])

    def key(self, name):
        codes = KEYS[name]
        ext = [1 if code in EXTENDED else 0 for code in codes]
        pairs = list(zip(codes, ext))
        self._send([self._key(vk, 0, e) for vk, e in pairs]
                   + [self._key(vk, 0, e | 2) for vk, e in reversed(pairs)])

    def text(self, value):
        items = []
        for char in value.replace("\r\n", "\n"):
            if char == "\n":
                items += [self._key(0x0D, 0, 0), self._key(0x0D, 0, 2)]
                continue
            raw = char.encode("utf-16-le", "ignore")
            for i in range(0, len(raw), 2):
                unit = int.from_bytes(raw[i:i + 2], "little")
                items += [self._key(0, unit, 4), self._key(0, unit, 4 | 2)]
        self._send(items)

    def lock(self):
        self.user32.LockWorkStation()


class PrintInput:
    """Заглушка для не-Windows: друкує дії, щоб можна було тестувати."""

    def __getattr__(self, name):
        return lambda *args: print("input", name, *args, flush=True)


def new_pin():
    return f"{secrets.randbelow(10**6):06d}"


class Remote:
    def __init__(self, device, token_file, pin=None):
        self.device = device
        self.token_file = token_file
        self.pin = pin or new_pin()
        self.lock = threading.Lock()
        self.held = set()
        self.smooth = False  # True, коли працює потік glide
        self.pending = [0, 0]  # рух курсора, який ще не виконано
        self.moved = threading.Event()
        self.last_seen = time.monotonic()
        self.failures = 0
        self.locked_until = 0.0
        if token_file.exists():
            self.token = token_file.read_text("ascii").strip()
        else:
            self.token = ""
        if len(self.token) < 32:
            self.token = secrets.token_urlsafe(32)
            token_file.parent.mkdir(parents=True, exist_ok=True)
            token_file.write_text(self.token, "ascii")

    def authorized(self, token):
        return hmac.compare_digest(token.encode(), self.token.encode())

    def pair(self, pin):
        """Повертає (код HTTP, відповідь)."""
        with self.lock:
            wait = self.locked_until - time.monotonic()
            if wait > 0:
                return 429, {"error": "locked", "wait": int(wait) + 1}
            if hmac.compare_digest(str(pin).encode(), self.pin.encode()):
                self.failures = 0
                return 200, {"token": self.token}
            self.failures += 1
            if self.failures >= PIN_TRIES:
                self.failures = 0
                self.pin = new_pin()  # пульт може працювати днями, тож не даємо перебирати той самий код
                self.locked_until = time.monotonic() + PIN_LOCK_SECONDS
                return 429, {"error": "locked", "wait": PIN_LOCK_SECONDS}
            return 403, {"error": "pin", "left": PIN_TRIES - self.failures}

    def run(self, ops):
        if not isinstance(ops, list) or len(ops) > MAX_OPS:
            raise ValueError("ops")
        with self.lock:
            for op in ops:
                self._one(*op)

    def touch(self):
        """Телефон на зв'язку."""
        with self.lock:
            self.last_seen = time.monotonic()

    def glide(self):
        """Згладжує рух: пакети з Wi-Fi приходять нерівно, а курсор має пливти рівно."""
        self.smooth = True
        while True:
            self.moved.wait()
            with self.lock:
                if not self.glide_step():
                    self.moved.clear()
            time.sleep(SMOOTH_STEP)

    def glide_step(self):
        """Проходить частину шляху, що лишився. Повертає False, якщо рухатися нікуди."""
        if self.pending == [0, 0]:
            return False
        step = [int(p * 0.45) or (p > 0) - (p < 0) for p in self.pending]
        self.pending = [p - s for p, s in zip(self.pending, step)]
        self.device.move(*step)
        return True

    def _arrive(self):
        """Доводить курсор до місця, щоб клац потрапив куди треба."""
        if self.pending != [0, 0]:
            self.device.move(*self.pending)
            self.pending = [0, 0]

    def _one(self, kind, *args):
        if kind != "move":
            self._arrive()
        if kind in ("move", "scroll"):
            dx, dy = (max(-3000, min(3000, int(v))) for v in args)
            if kind == "move" and self.smooth:
                self.pending = [self.pending[0] + dx, self.pending[1] + dy]
                self.moved.set()
            else:
                getattr(self.device, kind)(dx, dy)
        elif kind in ("down", "up"):
            (name,) = args
            if name not in BUTTONS:
                raise ValueError(name)
            if kind == "down":
                self.held.add(name)
                self.device.button(name, True)
            elif name in self.held:  # зайве відпускання могло б відкрити контекстне меню
                self.held.discard(name)
                self.device.button(name, False)
        elif kind == "click":
            (name,) = args
            if name not in BUTTONS:
                raise ValueError(name)
            self.device.button(name, True)
            self.device.button(name, False)
        elif kind == "key":
            (name,) = args
            if name not in KEYS:
                raise ValueError(name)
            self.device.key(name)
        elif kind == "text":
            (value,) = args
            if not isinstance(value, str) or len(value) > MAX_TEXT:
                raise ValueError("text")
            self.device.text(value)
        elif kind == "lock" and not args:
            self.device.lock()
        else:
            raise ValueError(kind)

    def watchdog(self):
        """Якщо телефон зник із затиснутою кнопкою миші, відпускає її."""
        while True:
            time.sleep(1)
            self.release_stale()

    def release_stale(self):
        with self.lock:
            if time.monotonic() - self.last_seen > RELEASE_AFTER:
                self._release()

    def release_all(self):
        with self.lock:
            self._release()

    def _release(self):
        for name in self.held:
            self.device.button(name, False)
        self.held.clear()


PC_PAGE = """<!doctype html><html lang="uk"><meta charset="utf-8"><title>Пульт для ноутбука</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#14211f;color:#eef3ea;font:18px/1.5 system-ui,sans-serif}
main{max-width:34rem;padding:2rem}h1{font-size:2rem;margin:0 0 1.5rem}dt{color:#9fb5ae}dd{margin:0 0 1.2rem;font-size:2rem;font-weight:600}
p{color:#9fb5ae}button{font:inherit;background:#294340;color:inherit;border:0;border-radius:12px;padding:.8rem 1.4rem;cursor:pointer}</style>
<main><h1>Пульт працює</h1><dl><dt>Відкрий на телефоні</dt><dd>http://%s:%d</dd><dt>PIN-код для нового телефона</dt><dd>%s</dd></dl>
<p>Цю сторінку можна закрити, пульт працюватиме далі. Телефон і ноутбук мають бути в одному Wi-Fi.</p>
<button onclick="fetch('/stop',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}).then(()=>{document.querySelector('main').innerHTML='<h1>Пульт вимкнено</h1><p>Щоб увімкнути знову, запусти start.bat.</p>'})">Вимкнути пульт</button></main></html>"""


def make_handler(remote):
    page = (HERE / "index.html").read_bytes()

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        disable_nagle_algorithm = True
        timeout = 60

        def reply(self, status, body, kind="application/json"):
            data = body if isinstance(body, bytes) else json.dumps(body).encode()
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("X-Frame-Options", "DENY")
            self.end_headers()
            self.wfile.write(data)

        def local(self):
            if ipaddress.ip_address(self.client_address[0]).is_private:
                return True
            self.close_connection = True
            self.reply(403, {"error": "local network only"})
            return False

        def on_this_pc(self):
            """Запит із самого ноутбука; Host перевіряємо, щоб чужий сайт не видав себе за нас."""
            host = self.headers.get("Host", "").rsplit(":", 1)[0]
            return ipaddress.ip_address(self.client_address[0]).is_loopback and host in ("127.0.0.1", "localhost")

        def do_GET(self):
            if not self.local():
                return
            if self.path == "/pc" and self.on_this_pc():
                body = PC_PAGE % (lan_address(), self.server.server_port, remote.pin)
                self.reply(200, body.encode(), "text/html; charset=utf-8")
                return
            if self.path == "/ws":
                self.websocket()
            elif self.path.split("?")[0] == "/":
                self.reply(200, page, "text/html; charset=utf-8")
            else:
                self.reply(404, {"error": "not found"})

        def websocket(self):
            """Постійне з'єднання з телефоном: рухи йдуть потоком, без очікування відповіді."""
            key = self.headers.get("Sec-WebSocket-Key")
            origin = self.headers.get("Origin", "")
            self.close_connection = True
            if not key or self.headers.get("Upgrade", "").lower() != "websocket":
                self.reply(400, {"error": "websocket only"})
                return
            if origin != "http://" + self.headers.get("Host", ""):
                self.reply(403, {"error": "origin"})
                return
            digest = hashlib.sha1((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()
            self.send_response(101)
            self.send_header("Upgrade", "websocket")
            self.send_header("Connection", "Upgrade")
            self.send_header("Sec-WebSocket-Accept", base64.b64encode(digest).decode())
            self.end_headers()
            hello = self.receive()
            if not hello or not remote.authorized(str(hello.get("token", ""))):
                self.transmit({"error": "token"})
                return
            self.transmit({"ready": True})
            try:
                while (message := self.receive()) is not None:
                    remote.touch()
                    if "ping" in message:
                        self.transmit({"pong": message["ping"]})
                    if "ops" in message:
                        try:
                            remote.run(message["ops"])
                        except (ValueError, TypeError, OverflowError) as error:
                            self.transmit({"error": str(error)[:100]})
            except (ValueError, OSError):
                pass  # зв'язок обірвався або прийшло щось не те: телефон під'єднається знову
            finally:
                remote.release_all()

        def transmit(self, data, opcode=1):
            raw = data if isinstance(data, bytes) else json.dumps(data).encode()
            size = bytes([len(raw)]) if len(raw) < 126 else b"\x7e" + len(raw).to_bytes(2, "big")
            self.wfile.write(bytes([0x80 | opcode]) + size + raw)

        def exactly(self, count):
            data = self.rfile.read(count)
            if len(data) < count:
                raise ConnectionResetError
            return data

        def receive(self):
            """Наступне JSON-повідомлення або None, якщо телефон закрив з'єднання."""
            whole = b""
            while True:
                first, second = self.exactly(2)
                size = second & 0x7F
                if size > 125:
                    size = int.from_bytes(self.exactly(2 if size == 126 else 8), "big")
                if not second & 0x80 or len(whole) + size > MAX_BODY:
                    raise ValueError("frame")
                mask = self.exactly(4)
                data = bytes(b ^ mask[i % 4] for i, b in enumerate(self.exactly(size)))
                opcode = first & 0x0F
                if opcode == 8:
                    self.transmit(b"", 8)
                    return None
                if opcode == 9:
                    self.transmit(data[:125], 10)
                if opcode > 2:
                    continue
                whole += data
                if first & 0x80:
                    message = json.loads(whole)
                    if not isinstance(message, dict):
                        raise ValueError("object expected")
                    return message

        def do_POST(self):
            if not self.local():
                return
            try:
                size = int(self.headers.get("Content-Length", ""))
            except ValueError:
                size = -1
            if not 0 <= size <= MAX_BODY:
                self.close_connection = True
                self.reply(413, {"error": "size"})
                return
            raw = self.rfile.read(size)
            # application/json змушує браузер питати дозвіл для чужих сайтів (CORS), а ми його не даємо
            if self.headers.get_content_type() != "application/json":
                self.reply(415, {"error": "json only"})
                return
            try:
                data = json.loads(raw)
                if not isinstance(data, dict):
                    raise ValueError("object expected")
                if self.path == "/pair":
                    status, body = remote.pair(data.get("pin", ""))
                    if status == 200:
                        print(f"Телефон {self.client_address[0]} підключено.", flush=True)
                    self.reply(status, body)
                elif self.path == "/stop" and self.on_this_pc():
                    self.reply(200, {"ok": True})
                    threading.Thread(target=self.server.shutdown).start()
                else:
                    self.reply(404, {"error": "not found"})
            except (ValueError, TypeError, OverflowError) as error:
                self.reply(400, {"error": str(error)[:100]})

        def log_message(self, *args):
            pass

    return Handler


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = os.name != "nt"  # на Windows це дозволило б двом копіям сидіти на одному порту

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)):
            super().handle_error(request, client_address)


def lan_address():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        try:
            probe.connect(("192.0.2.1", 9))  # пакет не надсилається, лише вибирається інтерфейс
            return probe.getsockname()[0]
        except OSError:
            return "127.0.0.1"


def is_running(port):
    try:
        direct = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with direct.open(f"http://127.0.0.1:{port}/pc", timeout=2) as reply:
            return "Пульт працює" in reply.read().decode("utf-8", "replace")
    except (OSError, ValueError):
        return False


def start_background(port, quiet=False):
    """Запускає другу копію без вікна й відкриває сторінку з адресою та PIN."""
    if not is_running(port):
        flags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
        # Автозапуск іде через pythonw.exe, щоб не блимало вікно, але сам пульт завжди працює через
        # python.exe: для іншого файлу брандмауер питав би дозвіл знову
        python = Path(sys.executable)
        if python.name.lower() == "pythonw.exe":
            python = python.with_name("python.exe")
        child = subprocess.Popen([str(python), str(HERE / "remote.py"), "--port", str(port)], creationflags=flags,
                                 cwd=HERE, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(40):
            if is_running(port):
                break
            if child.poll() is not None:
                sys.exit(f"Пульт не запустився. Можливо, порт {port} зайнятий іншою програмою.")
            time.sleep(0.25)
        else:
            sys.exit("Пульт не відповідає.")
    if not quiet:
        webbrowser.open(f"http://127.0.0.1:{port}/pc")


def main():
    parser = argparse.ArgumentParser(description="Пульт для ноутбука")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--reset", action="store_true", help="забути спарені телефони")
    parser.add_argument("--background", action="store_true", help="працювати без вікна")
    parser.add_argument("--quiet", action="store_true", help="не відкривати сторінку на ноутбуці")
    args = parser.parse_args()

    base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".local" / "share")
    token_file = base / "laptop-remote" / "token.txt"
    if args.reset:
        token_file.unlink(missing_ok=True)

    if args.background:
        start_background(args.port, args.quiet)
        return

    remote = Remote(WindowsInput() if os.name == "nt" else PrintInput(), token_file)
    try:
        server = Server(("0.0.0.0", args.port), make_handler(remote))
    except OSError as error:
        sys.exit(f"Порт {args.port} зайнятий, можливо, пульт уже запущено ({error}).")
    threading.Thread(target=remote.watchdog, daemon=True).start()
    threading.Thread(target=remote.glide, daemon=True).start()
    print("\n  ПУЛЬТ ДЛЯ НОУТБУКА\n")
    print(f"  Відкрий на телефоні:  http://{lan_address()}:{args.port}")
    print(f"  PIN-код:              {remote.pin}\n")
    print("  Телефон і ноутбук мають бути в одному Wi-Fi.")
    print("  Щоб вимкнути пульт, закрий це вікно.\n", flush=True)
    icon = None
    if os.name == "nt":
        from tray import Tray
        icon = Tray(HERE / "pult.ico", "Пульт для ноутбука", [
            ("Показати адресу і PIN", lambda: webbrowser.open(f"http://127.0.0.1:{args.port}/pc")),
            ("Вимкнути пульт", lambda: threading.Thread(target=server.shutdown).start()),
        ])
        icon.start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        if icon:
            icon.close()
        remote.release_all()
        server.server_close()


if __name__ == "__main__":
    main()
