#!/usr/bin/env python3
"""
Wi-Fi датчик руху.

Ідея: коли людина рухається в кімнаті, її тіло поглинає й відбиває радіохвилі Wi-Fi,
і сила сигналу між роутером і приймачем починає «тремтіти». У порожній кімнаті сигнал
рівний, лише з невеликим шумом. Програма вчиться, який шум у порожній кімнаті
(калібрування), і повідомляє про рух, коли тремтіння стає в кілька разів більшим.

Джерела сигналу:
  system   - сила сигналу Wi-Fi цього комп'ютера (Linux / Windows / macOS)
  esp32    - плата ESP32 з прошивкою esp32/wifi_csi_motion.ino (CSI, значно точніше)
  simulate - демо без заліза: віртуальна людина заходить і виходить

Запуск:  python3 wifi_motion.py            (джерело обирається автоматично)
         python3 wifi_motion.py --source simulate
         python3 wifi_motion.py --source esp32 --port COM3
Потім відкрий http://localhost:8765

Потрібен лише Python 3.8+. Для ESP32 додатково: pip install pyserial
"""

import argparse
import json
import math
import os
import platform
import queue
import random
import re
import shutil
import statistics
import subprocess
import sys
import threading
import time
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))


# ----------------------------------------------------------------------------
# Джерела сигналу. Кожне має read() -> float або None і поля name, unit, rate_hz.
# ----------------------------------------------------------------------------

class _WinWlan:
    """
    Пряме читання RSSI (дБм) через системну бібліотеку Windows wlanapi.dll.
    Швидше й точніше за «netsh wlan show interfaces»: там відсотки з кроком 1%,
    а Windows оновлює їх раз на кілька секунд.
    """

    OPCODE_RSSI = 0x10000102  # wlan_intf_opcode_rssi

    def __init__(self):
        import ctypes
        from ctypes import wintypes
        self.ct, self.wt = ctypes, wintypes

        class GUID(ctypes.Structure):
            _fields_ = [("d1", wintypes.DWORD), ("d2", wintypes.WORD), ("d3", wintypes.WORD),
                        ("d4", ctypes.c_ubyte * 8)]

        class INFO(ctypes.Structure):
            _fields_ = [("guid", GUID), ("desc", ctypes.c_wchar * 256), ("state", ctypes.c_int)]

        class LIST(ctypes.Structure):
            _fields_ = [("n", wintypes.DWORD), ("idx", wintypes.DWORD), ("items", INFO * 1)]

        self.api = ctypes.windll.wlanapi
        self.handle = wintypes.HANDLE()
        ver = wintypes.DWORD()
        if self.api.WlanOpenHandle(2, None, ctypes.byref(ver), ctypes.byref(self.handle)) != 0:
            raise OSError("WlanOpenHandle")
        plist = ctypes.POINTER(LIST)()
        if self.api.WlanEnumInterfaces(self.handle, None, ctypes.byref(plist)) != 0:
            raise OSError("WlanEnumInterfaces")
        n = plist.contents.n
        items = ctypes.cast(ctypes.addressof(plist.contents.items), ctypes.POINTER(INFO * n)).contents
        self.guid, self.desc = None, ""
        for it in items:
            if it.state == 1:  # wlan_interface_state_connected
                self.guid = GUID.from_buffer_copy(it.guid)
                self.desc = it.desc
                break
        self.api.WlanFreeMemory(plist)
        if self.guid is None:
            raise OSError("немає підключеного Wi-Fi адаптера")
        if self.rssi() is None:
            raise OSError("драйвер не віддає RSSI")

    def rssi(self):
        ct, wt = self.ct, self.wt
        size, data, opt = wt.DWORD(), ct.c_void_p(), ct.c_int()
        r = self.api.WlanQueryInterface(self.handle, ct.byref(self.guid), self.OPCODE_RSSI, None,
                                        ct.byref(size), ct.byref(data), ct.byref(opt))
        if r != 0 or not data.value:
            return None
        v = ct.cast(data, ct.POINTER(ct.c_long)).contents.value
        self.api.WlanFreeMemory(data)
        return float(v) if -110 < v < 0 else None

    # --- Сканування: свіжий замір маячків роутера кожні ~2 с ---------------------
    # Багато драйверів (напр. Intel) майже не оновлюють RSSI з'єднання, а результат
    # сканування міряється заново щоразу.

    def _bss_types(self):
        ct = self.ct
        if hasattr(self, "_BSSLIST"):
            return self._BSSLIST

        class SSID(ct.Structure):
            _fields_ = [("len", ct.c_ulong), ("ssid", ct.c_ubyte * 32)]

        class RATES(ct.Structure):
            _fields_ = [("len", ct.c_ulong), ("rates", ct.c_ushort * 126)]

        class BSS(ct.Structure):
            _fields_ = [("ssid", SSID), ("phy", ct.c_ulong), ("bssid", ct.c_ubyte * 6),
                        ("bsstype", ct.c_int), ("phytype", ct.c_int), ("rssi", ct.c_long),
                        ("quality", ct.c_ulong), ("inreg", ct.c_ubyte), ("beacon", ct.c_ushort),
                        ("ts", ct.c_ulonglong), ("hostts", ct.c_ulonglong), ("cap", ct.c_ushort),
                        ("freq", ct.c_ulong), ("rates", RATES), ("ieoff", ct.c_ulong),
                        ("iesize", ct.c_ulong)]

        class BSSLIST(ct.Structure):
            _fields_ = [("size", self.wt.DWORD), ("n", self.wt.DWORD), ("items", BSS * 1)]

        self._BSS, self._BSSLIST = BSS, BSSLIST
        return BSSLIST

    def scan(self):
        self.api.WlanScan(self.handle, self.ct.byref(self.guid), None, None, None)

    def bss_rssi(self, bssid):
        """(rssi, час заміру) роутера з останнього сканування або None."""
        ct = self.ct
        p = ct.POINTER(self._bss_types())()
        if self.api.WlanGetNetworkBssList(self.handle, ct.byref(self.guid), None, 0, False, None,
                                          ct.byref(p)) != 0:
            return None
        try:
            n = p.contents.n
            items = ct.cast(ct.addressof(p.contents.items), ct.POINTER(self._BSS * n)).contents
            for b in items:
                if ":".join(f"{x:02x}" for x in b.bssid) == bssid:
                    return b.rssi, b.hostts
        finally:
            self.api.WlanFreeMemory(p)
        return None


def _default_gateway():
    """IP роутера (шлюзу за замовчуванням)."""
    system = platform.system()
    if system == "Windows":
        out = _run(["route", "print", "-4", "0.0.0.0"])
        m = re.search(r"^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d+\.\d+\.\d+\.\d+)", out, re.M)
        return m.group(1) if m else None
    if system == "Linux":
        try:
            import socket
            import struct
            with open("/proc/net/route") as f:
                for line in f.readlines()[1:]:
                    parts = line.split()
                    if parts[1] == "00000000" and int(parts[3], 16) & 2:
                        return socket.inet_ntoa(struct.pack("<L", int(parts[2], 16)))
        except (OSError, ValueError, IndexError):
            pass
    if system == "Darwin":
        m = re.search(r"gateway:\s*(\S+)", _run(["route", "-n", "get", "default"]))
        return m.group(1) if m else None
    return None


def _keep_router_talking(gateway, rate=30):
    """
    Шле роутеру крихітні UDP-пакети. На кожен він відповідає службовим кадром (ACK),
    і Wi-Fi адаптер оновлює силу сигналу десятки разів на секунду, а не лише з рідкісних
    кадрів-маячків. Без цього на «тихому» з'єднанні сигнал майже не оновлюється.
    """
    import socket
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    while True:
        try:
            sock.sendto(b"\0", (gateway, 9))  # порт 9 - «discard», роутер просто ігнорує дані
        except OSError:
            time.sleep(1)
        time.sleep(1.0 / rate)


class SystemWifiSource:
    """Сила сигналу (RSSI, дБм) підключеної мережі Wi-Fi цього комп'ютера."""

    unit = "дБм"

    def __init__(self, interface=None):
        self.os = platform.system()
        self.interface = interface
        self.name = f"Wi-Fi цього комп'ютера ({self.os})"
        self.rate_hz = 10 if self.os == "Linux" else 4
        if self.os == "Darwin":
            self.rate_hz = 1
        self._airport = "/System/Library/PrivateFrameworks/Apple80211.framework/Versions/Current/Resources/airport"
        self._wlan = None
        self._wlan_retry = 0.0
        self.scan_mode = False
        if self.os == "Windows":
            self._open_wlan()

    def _open_wlan(self):
        try:
            self._wlan = _WinWlan()
            m = re.search(r"BSSID\s*:\s*([0-9a-f]{2}(?::[0-9a-f]{2}){5})",
                          _run(["netsh", "wlan", "show", "interfaces"]), re.I)
            self._bssid = m.group(1).lower() if m else None
            self._last_ts = None
            self.scan_mode = bool(self._bssid)
            # У режимі сканування свіжий замір приходить раз на ~2 с
            self.rate_hz = 2 if self.scan_mode else 10
            self.name = (f"Wi-Fi цього ноутбука: {self._wlan.desc} "
                         + ("(сканування маячків роутера, дБм)" if self.scan_mode else "(RSSI у дБм)"))
        except Exception as e:
            self._wlan = None
            self.rate_hz = 4
            self.name = "Wi-Fi цього ноутбука (через netsh, грубо)"
            self._wlan_error = str(e)

    def start_traffic(self):
        gw = _default_gateway()
        if gw:
            threading.Thread(target=_keep_router_talking, args=(gw,), daemon=True).start()
        return gw

    def available(self):
        try:
            return self.read() is not None
        except Exception:
            return False

    def read(self):
        if self.os == "Linux":
            return self._linux()
        if self.os == "Windows":
            return self._windows()
        if self.os == "Darwin":
            return self._mac()
        return None

    def _linux(self):
        try:
            with open("/proc/net/wireless") as f:
                lines = f.readlines()[2:]
            for line in lines:
                parts = line.split()
                iface = parts[0].rstrip(":")
                if self.interface and iface != self.interface:
                    continue
                level = float(parts[3].rstrip("."))
                if level > 0:  # деякі драйвери віддають беззнакове значення
                    level -= 256
                return level
        except (OSError, IndexError, ValueError):
            pass
        if shutil.which("iw"):
            ifaces = [self.interface] if self.interface else self._linux_ifaces()
            for iface in ifaces:
                out = _run(["iw", "dev", iface, "link"])
                m = re.search(r"signal:\s*(-?\d+)", out)
                if m:
                    return float(m.group(1))
        return None

    @staticmethod
    def _linux_ifaces():
        try:
            return [d for d in os.listdir("/sys/class/net")
                    if os.path.isdir(f"/sys/class/net/{d}/wireless")]
        except OSError:
            return []

    def diagnose(self):
        """Пояснення людською мовою, чому сигнал Wi-Fi не читається."""
        if self.os != "Windows":
            return "Перевір, що комп'ютер підключений саме до Wi-Fi (не лише кабелем)."
        out = _run(["netsh", "wlan", "show", "interfaces"])
        low = out.lower()
        if not out.strip():
            return ("Команда «netsh wlan show interfaces» нічого не повернула. "
                    "Можливо, на цьому комп'ютері немає Wi-Fi адаптера або він вимкнений.")
        if "privacy-location" in low or ("location" in low and "permission" in low):
            return ("Windows не дає програмам дані Wi-Fi без дозволу на геолокацію.\n"
                    "  Відкрий: Параметри -> Конфіденційність і захист -> Розташування\n"
                    "  і увімкни «Служби визначення розташування» та «Дозволити класичним програмам доступ».\n"
                    "  Відкриваю це вікно...")
        if "wlansvc" in low or "not running" in low:
            return ("Служба бездротової мережі (WLAN AutoConfig) не запущена. "
                    "Перезавантаж комп'ютер або увімкни Wi-Fi.")
        if "%" not in out and "rssi" not in low:
            return ("Wi-Fi адаптер є, але ноутбук не підключений до жодної мережі Wi-Fi. "
                    "Підключись до свого роутера по Wi-Fi.")
        return "Незрозуміла відповідь Windows. Ось вона, скинь її мені:\n" + out[:1500]

    def _windows(self):
        if self._wlan and self.scan_mode:
            r = self._wlan.bss_rssi(self._bssid)
            self._wlan.scan()  # замовляємо наступний замір
            if r is None:
                return None
            rssi, ts = r
            if ts == self._last_ts or rssi <= -95:  # ще той самий замір або збій
                return None
            self._last_ts = ts
            return float(rssi)
        if self._wlan:
            v = self._wlan.rssi()
            if v is not None:
                return v
            self._wlan = None  # Wi-Fi перепідключився - відкриємо заново
            self._wlan_retry = time.time() + 3
        elif self._wlan_retry and time.time() > self._wlan_retry:
            self._wlan_retry = 0.0
            self._open_wlan()
            if self._wlan:
                return self._wlan.rssi()
        out = _run(["netsh", "wlan", "show", "interfaces"])
        m = re.search(r"Rssi\s*:\s*(-\d+)", out, re.I)
        if m:
            return float(m.group(1))
        # Рядок «Signal : 87%» (у локалізованій Windows: «Сигнал : 87%»)
        m = re.search(r":\s*(\d{1,3})\s*%", out)
        if m:
            return int(m.group(1)) / 2.0 - 100.0  # приблизний перевід % -> дБм
        return None

    def _mac(self):
        if os.path.exists(self._airport):
            out = _run([self._airport, "-I"])
            m = re.search(r"agrCtlRSSI:\s*(-?\d+)", out)
            if m:
                return float(m.group(1))
        out = _run(["system_profiler", "SPAirPortDataType"], timeout=8)
        m = re.search(r"Signal / Noise:\s*(-?\d+)\s*dBm", out)
        if m:
            return float(m.group(1))
        return None


class Esp32Source:
    """Читає рядки 'CSI,<rssi>,<амплітуда>,<розкид>' з плати ESP32 по USB."""

    unit = "CSI"

    def __init__(self, port=None, baud=921600):
        try:
            import serial  # type: ignore
            import serial.tools.list_ports  # type: ignore
        except ImportError:
            sys.exit("Для ESP32 потрібен pyserial:  pip install pyserial")
        if not port:
            ports = [p.device for p in serial.tools.list_ports.comports()
                     if any(k in (p.description or "") + (p.manufacturer or "")
                            for k in ("CP210", "CH340", "CH910", "USB", "Silicon", "wch", "Espressif"))]
            if not ports:
                sys.exit("Не знайшов ESP32. Вкажи порт: --port COM3 або --port /dev/ttyUSB0")
            port = ports[0]
        self.ser = serial.Serial(port, baud, timeout=1)
        self.name = f"ESP32 CSI ({port})"
        self.rate_hz = 0  # плата сама задає темп
        self.last_rssi = None

    def read(self):
        while True:
            line = self.ser.readline().decode("ascii", "ignore").strip()
            if not line:
                return None
            if line.startswith("CSI,"):
                try:
                    _, rssi, amp, spread = line.split(",")[:4]
                    self.last_rssi = float(rssi)
                    # Розкид амплітуд по підносіях дуже чутливий до руху поруч
                    return float(amp) + float(spread)
                except ValueError:
                    continue
            elif line:
                print("[ESP32]", line)


class SimulatedSource:
    """Демо: рівний сигнал із шумом, а коли «людина» в кімнаті - сигнал тремтить."""

    unit = "дБм"
    name = "Симуляція (демо без заліза)"
    rate_hz = 10

    def __init__(self):
        self.t0 = time.time()
        self.person = False
        self.auto = True
        self.drift = 0.0
        self._next_switch = time.time() + 25

    def set_person(self, present):
        self.auto = False
        self.person = present

    def read(self):
        now = time.time()
        if self.auto and now > self._next_switch:
            self.person = not self.person
            self._next_switch = now + (random.uniform(12, 20) if self.person else random.uniform(20, 35))
        self.drift += random.gauss(0, 0.02)
        self.drift *= 0.995
        value = -52.0 + self.drift + random.gauss(0, 0.35)
        if self.person:
            t = now - self.t0
            value += 3.0 * math.sin(t * 2.1) * math.sin(t * 0.37) + random.gauss(0, 1.6)
        return round(value, 2)


# ----------------------------------------------------------------------------
# Детектор руху
# ----------------------------------------------------------------------------

class MotionDetector:
    """
    Рахує ковзне стандартне відхилення сигналу за останні `window` секунд
    і порівнює його з рівнем шуму порожньої кімнати (baseline).
      score = поточне тремтіння / тремтіння порожньої кімнати
    score > threshold  -> РУХ
    рух був за останні `hold` секунд -> у приміщенні є людина
    """

    def __init__(self, window=3.0, threshold=2.5, hold=30.0, calib_seconds=12.0, min_noise=0.25):
        self.window = window
        self.threshold = threshold
        self.hold = hold
        self.calib_seconds = calib_seconds
        self.min_noise = min_noise
        self.samples = deque()
        self.baseline = None
        self.calib_values = []
        self.calib_until = 0.0
        self.motion = False
        self.last_motion = 0.0
        self.score = 0.0
        self.std = 0.0
        self.events = deque(maxlen=50)
        self.lock = threading.Lock()

    def calibrate(self):
        with self.lock:
            self.baseline = None
            self.calib_values = []
            self.calib_until = time.time() + self.calib_seconds
            self.motion = False
            self.last_motion = 0.0
            self._event("Калібрування: вийди з кімнати або не рухайся")

    def _event(self, text):
        self.events.appendleft({"t": time.time(), "text": text})

    def add(self, value, now=None):
        now = now or time.time()
        with self.lock:
            self.samples.append((now, value))
            while self.samples and now - self.samples[0][0] > self.window:
                self.samples.popleft()
            values = [v for _, v in self.samples]
            if len(values) < 3:
                return
            self.std = statistics.pstdev(values)

            if self.calib_until:
                self.calib_values.append(self.std)
                if now < self.calib_until:
                    return
                self.calib_until = 0.0
                med = statistics.median(self.calib_values) if self.calib_values else self.min_noise
                self.baseline = max(med, self.min_noise)
                self._event(f"Калібрування завершено. Шум порожньої кімнати: {self.baseline:.2f}")
            if self.baseline is None:
                return

            self.score = self.std / self.baseline
            was = self.motion
            if not self.motion and self.score > self.threshold:
                self.motion = True
            elif self.motion and self.score < self.threshold * 0.7:
                self.motion = False
            if self.motion:
                self.last_motion = now
            if self.motion and not was:
                self._event("Виявлено рух")
            # Повільно підлаштовуємось під зміни, коли в кімнаті тихо
            if not self.motion and self.score < 1.3 and now - self.last_motion > self.hold:
                self.baseline = max(self.min_noise, self.baseline * 0.998 + self.std * 0.002)

    def state(self):
        now = time.time()
        with self.lock:
            calibrating = bool(self.calib_until)
            present = self.last_motion > 0 and now - self.last_motion < self.hold
            return {
                "calibrating": calibrating,
                "calib_left": max(0.0, self.calib_until - now) if calibrating else 0.0,
                "baseline": self.baseline,
                "std": round(self.std, 3),
                "score": round(self.score, 2),
                "motion": self.motion and not calibrating,
                "present": present and not calibrating,
                "since_motion": round(now - self.last_motion, 1) if self.last_motion else None,
                "threshold": self.threshold,
                "hold": self.hold,
                "window": self.window,
            }


# ----------------------------------------------------------------------------
# Сервер: панель у браузері + потік подій (Server-Sent Events)
# ----------------------------------------------------------------------------

class App:
    def __init__(self, source, detector):
        self.source = source
        self.detector = detector
        self.clients = []
        self.clients_lock = threading.Lock()
        self.last_value = None
        self.was_present = False

    def sampler(self):
        period = 1.0 / self.source.rate_hz if self.source.rate_hz else 0
        while True:
            t = time.time()
            try:
                v = self.source.read()
            except Exception as e:  # не падаємо через один невдалий замір
                print("Помилка читання сигналу:", e)
                v = None
            if v is not None:
                self.last_value = v
                self.detector.add(v)
            if period:
                time.sleep(max(0.0, period - (time.time() - t)))

    def broadcaster(self):
        while True:
            st = self.detector.state()
            if st["present"] != self.was_present:
                with self.detector.lock:
                    self.detector._event("Людина в приміщенні" if st["present"]
                                         else "Приміщення порожнє (руху не було "
                                              f"{int(self.detector.hold)} с)")
                self.was_present = st["present"]
            msg = dict(st)
            msg["value"] = self.last_value
            msg["t"] = time.time()
            msg["source"] = self.source.name
            msg["unit"] = self.source.unit
            msg["events"] = list(self.detector.events)[:15]
            if isinstance(self.source, SimulatedSource):
                msg["sim_person"] = self.source.person
            data = ("data: " + json.dumps(msg, ensure_ascii=False) + "\n\n").encode()
            with self.clients_lock:
                for q in list(self.clients):
                    try:
                        q.put_nowait(data)
                    except queue.Full:
                        pass
            time.sleep(0.1)


def make_handler(app):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _send(self, code, body, ctype="application/json; charset=utf-8"):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path in ("/", "/index.html"):
                with open(os.path.join(HERE, "dashboard.html"), "rb") as f:
                    self._send(200, f.read(), "text/html; charset=utf-8")
            elif self.path == "/events":
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                q = queue.Queue(maxsize=50)
                with app.clients_lock:
                    app.clients.append(q)
                try:
                    while True:
                        self.wfile.write(q.get())
                        self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError, OSError):
                    pass
                finally:
                    with app.clients_lock:
                        app.clients.remove(q)
            else:
                self._send(404, b'{"error":"not found"}')

        def do_POST(self):
            length = int(self.headers.get("Content-Length") or 0)
            try:
                body = json.loads(self.rfile.read(length) or b"{}")
            except ValueError:
                body = {}
            d = app.detector
            if self.path == "/api/calibrate":
                d.calibrate()
            elif self.path == "/api/config":
                with d.lock:
                    if "threshold" in body:
                        d.threshold = min(10.0, max(1.2, float(body["threshold"])))
                    if "hold" in body:
                        d.hold = min(600.0, max(3.0, float(body["hold"])))
                    if "window" in body:
                        d.window = min(10.0, max(1.0, float(body["window"])))
            elif self.path == "/api/sim" and isinstance(app.source, SimulatedSource):
                if body.get("auto"):
                    app.source.auto = True
                else:
                    app.source.set_person(bool(body.get("person")))
            else:
                return self._send(404, b'{"error":"not found"}')
            self._send(200, b'{"ok":true}')

    return Handler


def _run(cmd, timeout=4):
    try:
        kw = {}
        if platform.system() == "Windows":
            kw["creationflags"] = 0x08000000  # без миготіння консолі
        return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout,
                              errors="ignore", **kw).stdout
    except (OSError, subprocess.SubprocessError):
        return ""


def main():
    ap = argparse.ArgumentParser(description="Wi-Fi датчик руху")
    ap.add_argument("--source", choices=["auto", "system", "esp32", "simulate"], default="auto")
    ap.add_argument("--interface", help="мережевий інтерфейс Wi-Fi (Linux), напр. wlan0")
    ap.add_argument("--port", help="послідовний порт ESP32, напр. COM3 або /dev/ttyUSB0")
    ap.add_argument("--threshold", type=float, default=2.5, help="у скільки разів тремтіння має перевищити шум")
    ap.add_argument("--hold", type=float, default=30, help="скільки секунд після руху вважати, що людина в кімнаті")
    ap.add_argument("--host", default="127.0.0.1", help="0.0.0.0, щоб відкрити панель з телефона в тій же мережі")
    ap.add_argument("--http-port", type=int, default=8765)
    args = ap.parse_args()

    if args.source == "esp32":
        source = Esp32Source(args.port)
    elif args.source == "simulate":
        source = SimulatedSource()
    else:
        source = SystemWifiSource(args.interface)
        if not source.available():
            if args.source == "system":
                reason = source.diagnose()
                print("Не вдалося прочитати силу сигналу Wi-Fi.\nПричина: " + reason)
                if "privacy-location" in _run(["netsh", "wlan", "show", "interfaces"]).lower():
                    try:
                        os.startfile("ms-settings:privacy-location")  # лише Windows
                    except (AttributeError, OSError):
                        pass
                sys.exit(1)
            print("Wi-Fi сигнал недоступний, запускаю симуляцію.")
            source = SimulatedSource()

    scan_mode = isinstance(source, SystemWifiSource) and source.scan_mode
    if isinstance(source, SystemWifiSource):
        if source.os == "Windows" and source._wlan is None:
            print("Пряме читання RSSI недоступне (" + getattr(source, "_wlan_error", "?") +
                  "), читаю через netsh: оновлюється рідко, датчик буде грубим.")
        if scan_mode:
            print("Режим сканування: свіжий замір сигналу роутера приблизно кожні 2 секунди.")
        else:
            gw = source.start_traffic()
            print(f"Підтримую обмін із роутером {gw}, щоб сигнал оновлювався часто." if gw
                  else "Не знайшов IP роутера: сигнал оновлюватиметься рідше.")

    if scan_mode:
        # Заміри рідкі й цілі (дБм), тому дивимось на довше вікно
        detector = MotionDetector(window=10.0, threshold=args.threshold, hold=args.hold,
                                  calib_seconds=20.0, min_noise=0.5)
    else:
        # Для ESP32 CSI шум має інший масштаб, тому нижня межа шуму менша
        detector = MotionDetector(threshold=args.threshold, hold=args.hold,
                                  min_noise=0.05 if isinstance(source, Esp32Source) else 0.25)
    app = App(source, detector)
    detector.calibrate()

    threading.Thread(target=app.sampler, daemon=True).start()
    threading.Thread(target=app.broadcaster, daemon=True).start()

    server = ThreadingHTTPServer((args.host, args.http_port), make_handler(app))
    server.daemon_threads = True
    shown = "localhost" if args.host in ("127.0.0.1", "0.0.0.0") else args.host
    print(f"Джерело: {source.name}")
    print(f"Панель: http://{shown}:{args.http_port}   (Ctrl+C - вихід)")
    print(f"Перші {int(detector.calib_seconds)} секунд - калібрування: не рухайся біля комп'ютера.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nЗупинено.")


if __name__ == "__main__":
    main()
