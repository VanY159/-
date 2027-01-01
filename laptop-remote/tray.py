"""Іконка біля годинника Windows (область прихованих піктограм). Лише стандартна бібліотека."""
import ctypes
import threading
from ctypes import wintypes

CLASS_NAME = "LaptopRemoteTray"
ICON_ID = 1
WM_DESTROY, WM_CLOSE, WM_NULL, WM_LBUTTONUP, WM_RBUTTONUP = 0x02, 0x10, 0x00, 0x202, 0x205
WM_ICON = 0x8001
NIM_ADD, NIM_DELETE = 0, 2
NIF_MESSAGE, NIF_ICON, NIF_TIP = 1, 2, 4
LRESULT = ctypes.c_ssize_t
HANDLE, UINT, INT, LPCWSTR = wintypes.HANDLE, wintypes.UINT, ctypes.c_int, wintypes.LPCWSTR


class NotifyIconData(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("hwnd", HANDLE), ("id", UINT), ("flags", UINT), ("message", UINT),
                ("icon", HANDLE), ("tip", wintypes.WCHAR * 128), ("state", wintypes.DWORD),
                ("state_mask", wintypes.DWORD), ("info", wintypes.WCHAR * 256), ("version", UINT),
                ("info_title", wintypes.WCHAR * 64), ("info_flags", wintypes.DWORD),
                ("guid", ctypes.c_byte * 16), ("balloon_icon", HANDLE)]


class Tray:
    """menu: список (текст, функція); перша дія спрацьовує і на клац лівою кнопкою."""

    def __init__(self, icon_path, tip, menu):
        self.icon_path, self.tip, self.menu = str(icon_path), tip, menu
        self.hwnd = None
        self.thread = threading.Thread(target=self._run, daemon=True)

    def start(self):
        self.thread.start()

    def close(self):
        if self.hwnd:
            self.user32.PostMessageW(self.hwnd, WM_CLOSE, 0, 0)
            self.thread.join(2)

    def _bind(self):
        self.user32 = u = ctypes.WinDLL("user32", use_last_error=True)
        self.shell32 = s = ctypes.WinDLL("shell32", use_last_error=True)
        self.WndProc = ctypes.WINFUNCTYPE(LRESULT, HANDLE, UINT, wintypes.WPARAM, wintypes.LPARAM)

        class WndClass(ctypes.Structure):
            _fields_ = [("style", UINT), ("proc", self.WndProc), ("cls_extra", INT), ("wnd_extra", INT),
                        ("instance", HANDLE), ("icon", HANDLE), ("cursor", HANDLE), ("background", HANDLE),
                        ("menu_name", LPCWSTR), ("class_name", LPCWSTR)]

        self.WndClass = WndClass
        message = (HANDLE, UINT, wintypes.WPARAM, wintypes.LPARAM)
        for func, restype, argtypes in (
            (u.RegisterClassW, wintypes.ATOM, [ctypes.POINTER(WndClass)]),
            (u.CreateWindowExW, HANDLE, [wintypes.DWORD, LPCWSTR, LPCWSTR, wintypes.DWORD, INT, INT, INT, INT,
                                         HANDLE, HANDLE, HANDLE, wintypes.LPVOID]),
            (u.DefWindowProcW, LRESULT, message),
            (u.PostMessageW, wintypes.BOOL, message),
            (u.DestroyWindow, wintypes.BOOL, [HANDLE]),
            (u.LoadImageW, HANDLE, [HANDLE, LPCWSTR, UINT, INT, INT, UINT]),
            (u.CreatePopupMenu, HANDLE, []),
            (u.AppendMenuW, wintypes.BOOL, [HANDLE, UINT, ctypes.c_size_t, LPCWSTR]),
            (u.DestroyMenu, wintypes.BOOL, [HANDLE]),
            (u.SetForegroundWindow, wintypes.BOOL, [HANDLE]),
            (u.TrackPopupMenu, INT, [HANDLE, UINT, INT, INT, INT, HANDLE, wintypes.LPVOID]),
            (u.GetMessageW, INT, [ctypes.POINTER(wintypes.MSG), HANDLE, UINT, UINT]),
            (u.DispatchMessageW, LRESULT, [ctypes.POINTER(wintypes.MSG)]),
            (s.Shell_NotifyIconW, wintypes.BOOL, [wintypes.DWORD, ctypes.POINTER(NotifyIconData)]),
        ):
            func.restype, func.argtypes = restype, argtypes

    def _run(self):
        self._bind()
        u = self.user32
        self.taskbar_created = u.RegisterWindowMessageW("TaskbarCreated")
        self.proc = self.WndProc(self._on_message)  # посилання тримаємо, інакше Python прибере функцію
        cls = self.WndClass(proc=self.proc, class_name=CLASS_NAME)
        u.RegisterClassW(ctypes.byref(cls))
        self.hwnd = u.CreateWindowExW(0, CLASS_NAME, self.tip, 0, 0, 0, 0, 0, None, None, None, None)
        side = u.GetSystemMetrics(49)
        icon = u.LoadImageW(None, self.icon_path, 1, side, side, 0x10)
        self.data = NotifyIconData(size=ctypes.sizeof(NotifyIconData), hwnd=self.hwnd, id=ICON_ID,
                                   flags=NIF_MESSAGE | NIF_ICON | NIF_TIP, message=WM_ICON, icon=icon, tip=self.tip)
        self._notify(NIM_ADD)
        msg = wintypes.MSG()
        while u.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            u.DispatchMessageW(ctypes.byref(msg))

    def _notify(self, action):
        return self.shell32.Shell_NotifyIconW(action, ctypes.byref(self.data))

    def _on_message(self, hwnd, message, wparam, lparam):
        if message == WM_ICON:
            if lparam == WM_LBUTTONUP:
                self.menu[0][1]()
            elif lparam == WM_RBUTTONUP:
                self._show_menu()
            return 0
        if message == self.taskbar_created:  # Провідник перезапустився: повертаємо іконку
            self._notify(NIM_ADD)
            return 0
        if message == WM_CLOSE:
            self._notify(NIM_DELETE)
            self.user32.DestroyWindow(hwnd)
            return 0
        if message == WM_DESTROY:
            self.user32.PostQuitMessage(0)
            return 0
        return self.user32.DefWindowProcW(hwnd, message, wparam, lparam)

    def _show_menu(self):
        u = self.user32
        menu = u.CreatePopupMenu()
        for number, (title, _) in enumerate(self.menu, 1):
            u.AppendMenuW(menu, 0, number, title)
        point = wintypes.POINT()
        u.GetCursorPos(ctypes.byref(point))
        u.SetForegroundWindow(self.hwnd)  # без цього меню не закривається клацом повз нього
        chosen = u.TrackPopupMenu(menu, 0x0100 | 0x0080 | 0x0002, point.x, point.y, 0, self.hwnd, None)
        u.PostMessageW(self.hwnd, WM_NULL, 0, 0)
        u.DestroyMenu(menu)
        if chosen:
            self.menu[chosen - 1][1]()
